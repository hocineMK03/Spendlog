import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyPluginAsync } from 'fastify'
import { dateSchema, isCalendarDate, localDate } from '../dates'
import { array, idSchema, nullableCategoryTypeSchema, object, transactionTypeSchema } from '../schemas'
import { goalSchema, savings, SavingsImportError, type Goal } from '../savings'

type TransactionType = 'income' | 'expense'

interface Category {
  id: number
  name: string
  description: string | null
  kind?: TransactionType
  type: 'need' | 'want' | 'saving' | null
}
interface Transaction {
  amount: number
  type: TransactionType
  category_id: number
  date: string
  note: string | null
}
interface OpeningBalance {
  opening_balance: number
  opening_date: string
}
interface ExportData {
  version: 1 | 2 | 3
  categories: Category[]
  transactions: Transaction[]
  account: OpeningBalance | null
  goals?: Goal[]
}
interface ImportRequest {
  data: ExportData
  revision: string
  opening_balance?: 'local' | 'imported'
}

const exportFields = {
  version: { type: 'integer', enum: [1, 2, 3] },
  categories: array({
    type: 'object',
    required: ['id', 'name', 'description', 'type'],
    properties: {
      id: idSchema,
      name: { type: 'string', minLength: 1, maxLength: 80 },
      description: { type: ['string', 'null'], maxLength: 300 },
      kind: transactionTypeSchema,
      type: nullableCategoryTypeSchema,
    },
  }),
  transactions: array(object({
    amount: idSchema,
    type: transactionTypeSchema,
    category_id: idSchema,
    date: dateSchema,
    note: { type: ['string', 'null'], maxLength: 500 },
  })),
  account: {
    ...object({
      opening_balance: { type: 'integer', minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
      opening_date: dateSchema,
    }),
    type: ['object', 'null'],
  },
}
const exportSchema = {
  ...object(exportFields),
  properties: { ...exportFields, goals: array(goalSchema) },
}
const bodyLimit = 10 * 1024 * 1024
const importFields = { data: exportSchema, revision: { type: 'string', pattern: '^[0-9a-f]{64}$' } }

function validationError(data: ExportData) {
  const categories = new Map<number, Category>()
  const names = new Set<string>()
  for (const category of data.categories) {
    const { id, name, kind, type } = category
    const key = (kind ?? '') + ':' + name.replace(/[A-Z]/g, (character) => character.toLowerCase())
    if (!name || name !== name.trim() || categories.has(id) || names.has(key)) {
      return 'The backup contains a blank or duplicate category, or an invalid category name.'
    }
    const valid = data.version === 1
      ? kind === undefined && type !== null
      : kind !== undefined && (kind === 'income' ? type === null : type !== null)
    if (!valid) return 'The backup contains a category with an invalid transaction or budget type.'
    categories.set(id, category)
    names.add(key)
  }
  for (const transaction of data.transactions) {
    const category = categories.get(transaction.category_id)
    if (!category || (category.kind && category.kind !== transaction.type) || !isCalendarDate(transaction.date)) {
      return 'The backup contains a transaction with an invalid date or category.'
    }
  }
  if (data.account && (!isCalendarDate(data.account.opening_date) || data.account.opening_date > localDate())) {
    return 'The backup contains an invalid or future opening date.'
  }
  if (data.version === 3 && !data.goals) return 'The backup is missing its savings goals list.'
  const goalIds = new Set<string>()
  const entryIds = new Set<string>()
  for (const goal of data.goals ?? []) {
    if (goalIds.has(goal.id) || !goal.name.trim() || (goal.target_date && !isCalendarDate(goal.target_date))) {
      return 'The backup contains an invalid or duplicate savings goal.'
    }
    goalIds.add(goal.id)
    let saved = 0n
    for (const entry of goal.entries) {
      if (entryIds.has(entry.id) || !entry.amount || !isCalendarDate(entry.date)) {
        return 'The backup contains an invalid or duplicate savings entry.'
      }
      entryIds.add(entry.id)
      saved += BigInt(entry.amount)
    }
    if (saved < 0n || saved > BigInt(Number.MAX_SAFE_INTEGER) || (goal.achieved && saved < BigInt(goal.target))) {
      return 'The backup contains an invalid savings balance.'
    }
  }
}

function categoryKinds(data: ExportData) {
  const usage = new Map<number, Set<TransactionType>>()
  for (const transaction of data.transactions) {
    const kinds = usage.get(transaction.category_id) ?? new Set<TransactionType>()
    kinds.add(transaction.type)
    usage.set(transaction.category_id, kinds)
  }
  return usage
}

function preview(local: ExportData, incoming: ExportData) {
  const incomingDates = new Set(incoming.transactions.map(({ date }) => date))
  const replacedDates = new Set<string>()
  let replacedTransactions = 0
  for (const { date } of local.transactions) {
    if (incomingDates.has(date)) {
      replacedDates.add(date)
      replacedTransactions++
    }
  }
  const balanceConflict = Boolean(local.account && incoming.account &&
    (local.account.opening_balance !== incoming.account.opening_balance ||
      local.account.opening_date !== incoming.account.opening_date))
  const revision = createHash('sha256').update(JSON.stringify([local, incoming])).digest('hex')
  return {
    revision,
    replaced_dates: [...replacedDates],
    replaced_transactions: replacedTransactions,
    imported_transactions: incoming.transactions.length,
    imported_goals: incoming.goals?.length ?? 0,
    opening_balance_conflict: balanceConflict,
    local_account: local.account,
    imported_account: incoming.account,
  }
}

const data: FastifyPluginAsync<{ backupDirectory: string }> = async (app, { backupDirectory }) => {
  const goals = savings(app.db)
  const categories = app.db.prepare('SELECT id, name, description, kind, type FROM categories ORDER BY id')
  const transactions = app.db.prepare('SELECT amount, type, category_id, date, note FROM transactions ORDER BY date, id')
  const account = app.db.prepare('SELECT opening_balance, opening_date FROM account WHERE id = 1')
  const removeDate = app.db.prepare('DELETE FROM transactions WHERE date = ?')
  const saveCategory = app.db.prepare(`
    INSERT INTO categories (name, description, kind, type) VALUES (?, ?, ?, ?)
    ON CONFLICT(kind, name) DO UPDATE SET description = excluded.description, type = excluded.type
    RETURNING id
  `)
  const saveTransaction = app.db.prepare('INSERT INTO transactions (amount, type, category_id, date, note) VALUES (?, ?, ?, ?, ?)')
  const saveAccount = app.db.prepare(`
    INSERT INTO account (id, opening_balance, opening_date) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET opening_balance = excluded.opening_balance, opening_date = excluded.opening_date
  `)

  function snapshot(): ExportData {
    return {
      version: 3,
      categories: categories.all() as Category[],
      transactions: transactions.all() as Transaction[],
      account: (account.get() as OpeningBalance | undefined) ?? null,
      goals: goals.list(),
    }
  }

  const readSnapshot = app.db.transaction(snapshot)
  const applyImport = app.db.transaction((request: ImportRequest) => {
    const local = snapshot()
    const incoming = request.data
    const plan = preview(local, incoming)
    if (plan.revision !== request.revision) return { error: 'Local data changed. Preview the import again.' }
    if (plan.opening_balance_conflict && !request.opening_balance) {
      return { error: 'Choose which opening balance to keep.' }
    }

    mkdirSync(backupDirectory, { recursive: true })
    const backup = `spendlog-before-import-${localDate()}-${randomUUID()}.json`
    writeFileSync(join(backupDirectory, backup), JSON.stringify(local, null, 2), { flag: 'wx', mode: 0o600 })

    const usedKinds = categoryKinds(incoming)
    const categoryIds = new Map<string, number>()
    for (const category of incoming.categories) {
      const kinds = category.kind ? [category.kind] : usedKinds.get(category.id) ?? ['expense']
      for (const kind of kinds) {
        const type = kind === 'income' ? null : category.type
        const result = saveCategory.get(category.name, category.description, kind, type) as { id: number }
        categoryIds.set(`${category.id}:${kind}`, result.id)
      }
    }
    for (const date of plan.replaced_dates) removeDate.run(date)
    for (const row of incoming.transactions) {
      saveTransaction.run(row.amount, row.type, categoryIds.get(`${row.category_id}:${row.type}`), row.date, row.note)
    }

    if (incoming.account && (!plan.opening_balance_conflict || request.opening_balance === 'imported')) {
      saveAccount.run(incoming.account.opening_balance, incoming.account.opening_date)
    }
    goals.merge(incoming.goals ?? [])

    return {
      backup,
      imported_transactions: plan.imported_transactions,
      imported_goals: plan.imported_goals,
      replaced_transactions: plan.replaced_transactions,
    }
  })

  app.get('/data/export', { schema: { response: { 200: exportSchema } } }, async (_, reply) => {
    return reply.header('Cache-Control', 'no-store')
      .header('Content-Disposition', `attachment; filename="spendlog-${localDate()}.json"`)
      .send(readSnapshot())
  })

  app.post<{ Body: ExportData }>('/data/import/preview', {
    bodyLimit,
    schema: { body: exportSchema },
  }, async ({ body }, reply) => {
    const error = validationError(body)
    if (error) return reply.code(400).send({ message: error })
    return preview(readSnapshot(), body)
  })

  app.post<{ Body: ImportRequest }>('/data/import', {
    bodyLimit: bodyLimit + 1024,
    schema: { body: {
      ...object(importFields),
      properties: { ...importFields,
        opening_balance: { type: 'string', enum: ['local', 'imported'] } },
    } },
  }, async ({ body }, reply) => {
    const error = validationError(body.data)
    if (error) return reply.code(400).send({ message: error })
    try {
      const result = applyImport.immediate(body)
      if ('error' in result) return reply.code(409).send({ message: result.error })
      return result
    } catch (error) {
      if (error instanceof SavingsImportError) return reply.code(409).send({ message: error.message })
      throw error
    }
  })
}

export default data
