import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyPluginAsync } from 'fastify'
import { dateSchema, isCalendarDate, localDate } from '../dates'
import { array, categoryTypeSchema, idSchema, object, transactionTypeSchema } from '../schemas'

interface Category {
  id: number
  name: string
  description: string | null
  type: 'need' | 'want' | 'saving'
}
interface Transaction {
  amount: number
  type: 'income' | 'expense'
  category_id: number
  date: string
  note: string | null
}
interface OpeningBalance {
  opening_balance: number
  opening_date: string
}
interface ExportData {
  version: 1
  categories: Category[]
  transactions: Transaction[]
  account: OpeningBalance | null
}
interface ImportRequest {
  data: ExportData
  revision: string
  opening_balance?: 'local' | 'imported'
}

const exportSchema = object({
  version: { type: 'integer', const: 1 },
  categories: array(object({
    id: idSchema,
    name: { type: 'string', minLength: 1, maxLength: 80 },
    description: { type: ['string', 'null'], maxLength: 300 },
    type: categoryTypeSchema,
  })),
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
})
const bodyLimit = 10 * 1024 * 1024
const importFields = { data: exportSchema, revision: { type: 'string', pattern: '^[0-9a-f]{64}$' } }

function categoryKey(name: string) {
  return name.replace(/[A-Z]/g, (character) => character.toLowerCase())
}

function validationError(data: ExportData) {
  const ids = new Set<number>()
  const names = new Set<string>()
  for (const { id, name } of data.categories) {
    const key = categoryKey(name)
    if (!name || name !== name.trim() || ids.has(id) || names.has(key)) {
      return 'The backup contains a blank or duplicate category, or an invalid category name.'
    }
    ids.add(id)
    names.add(key)
  }
  for (const transaction of data.transactions) {
    if (!ids.has(transaction.category_id) || !isCalendarDate(transaction.date)) {
      return 'The backup contains a transaction with an invalid date or category.'
    }
  }
  if (data.account && (!isCalendarDate(data.account.opening_date) || data.account.opening_date > localDate())) {
    return 'The backup contains an invalid or future opening date.'
  }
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
    opening_balance_conflict: balanceConflict,
    local_account: local.account,
    imported_account: incoming.account,
  }
}

const data: FastifyPluginAsync<{ backupDirectory: string }> = async (app, { backupDirectory }) => {
  const categories = app.db.prepare('SELECT id, name, description, type FROM categories ORDER BY id')
  const transactions = app.db.prepare('SELECT amount, type, category_id, date, note FROM transactions ORDER BY date, id')
  const account = app.db.prepare('SELECT opening_balance, opening_date FROM account WHERE id = 1')
  const removeDate = app.db.prepare('DELETE FROM transactions WHERE date = ?')
  const saveCategory = app.db.prepare(`
    INSERT INTO categories (name, description, type) VALUES (?, ?, ?)
    ON CONFLICT(name COLLATE NOCASE) DO UPDATE SET description = excluded.description, type = excluded.type
    RETURNING id
  `)
  const saveTransaction = app.db.prepare('INSERT INTO transactions (amount, type, category_id, date, note) VALUES (?, ?, ?, ?, ?)')
  const saveAccount = app.db.prepare(`
    INSERT INTO account (id, opening_balance, opening_date) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET opening_balance = excluded.opening_balance, opening_date = excluded.opening_date
  `)

  function snapshot(): ExportData {
    return {
      version: 1,
      categories: categories.all() as Category[],
      transactions: transactions.all() as Transaction[],
      account: (account.get() as OpeningBalance | undefined) ?? null,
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

    const categoryIds = new Map<number, number>()
    for (const category of incoming.categories) {
      const result = saveCategory.get(category.name, category.description, category.type) as { id: number }
      categoryIds.set(category.id, result.id)
    }
    for (const date of plan.replaced_dates) removeDate.run(date)
    for (const row of incoming.transactions) {
      saveTransaction.run(row.amount, row.type, categoryIds.get(row.category_id), row.date, row.note)
    }

    if (incoming.account && (!plan.opening_balance_conflict || request.opening_balance === 'imported')) {
      saveAccount.run(incoming.account.opening_balance, incoming.account.opening_date)
    }

    return {
      backup,
      imported_transactions: plan.imported_transactions,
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
    const result = applyImport.immediate(body)
    if ('error' in result) return reply.code(409).send({ message: result.error })
    return result
  })
}

export default data
