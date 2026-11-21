import type { FastifyPluginAsync } from 'fastify'
import { dateSchema, isCalendarDate, localDate, monthBounds, monthQuerySchema } from '../dates'
import { array, idParams, idSchema, object, transactionTypeSchema } from '../schemas'

interface TransactionBody {
  amount: number
  type?: 'expense' | 'income'
  category_id: number
  date?: string
  note?: string
}

const bodySchema = {
  type: 'object',
  required: ['amount', 'category_id'],
  properties: { amount: idSchema, type: transactionTypeSchema, category_id: idSchema, date: dateSchema,
    note: { type: 'string', maxLength: 500 } },
}
const storedFields = { id: idSchema, amount: idSchema, type: transactionTypeSchema, category_id: idSchema,
  date: dateSchema, note: { type: ['string', 'null'] } }
const storedSchema = object(storedFields)
export const transactionSchema = object({ ...storedFields, category: { type: 'string' } })

interface Filter {
  month: string
  type?: TransactionBody['type']
  category_id?: number
}

const transactions: FastifyPluginAsync = async (app) => {
  const findCategory = app.db.prepare('SELECT id FROM categories WHERE id = ? AND kind = ?')
  const find = app.db.prepare('SELECT date, type FROM transactions WHERE id = ?')
  const add = app.db.prepare(`
    INSERT INTO transactions (amount, type, category_id, date, note)
    VALUES (?, ?, ?, ?, ?) RETURNING *
  `)
  const update = app.db.prepare(`
    UPDATE transactions SET amount = ?, type = ?, category_id = ?, date = ?, note = ?
    WHERE id = ? RETURNING *
  `)
  const remove = app.db.prepare('DELETE FROM transactions WHERE id = ?')
  const list = app.db.prepare(`
    SELECT t.*, c.name AS category FROM transactions AS t
    JOIN categories AS c ON c.id = t.category_id
    WHERE t.date BETWEEN @start AND @end
      AND (@category IS NULL OR t.category_id = @category)
      AND (@type IS NULL OR t.type = @type)
    ORDER BY t.date DESC, t.id DESC
  `)

  function validate(date: string, category: number, type: string) {
    if (!isCalendarDate(date)) return 'Enter a valid calendar date.'
    if (!findCategory.get(category, type)) return `Choose a category for ${type === 'income' ? 'income' : 'expenses'}.`
  }

  app.post<{ Body: TransactionBody }>('/transactions', {
    schema: { body: bodySchema, response: { 201: storedSchema } },
  }, async ({ body }, reply) => {
    const { amount, type = 'expense', category_id, date = localDate(), note } = body
    const error = validate(date, category_id, type)
    if (error) return reply.code(400).send({ message: error })
    return reply.code(201).send(add.get(amount, type, category_id, date, note?.trim() || null))
  })

  app.put<{ Body: TransactionBody; Params: { id: number } }>('/transactions/:id', {
    schema: { params: idParams, body: bodySchema, response: { 200: storedSchema } },
  }, async ({ body, params: { id } }, reply) => {
    const existing = find.get(id) as { date: string; type: string } | undefined
    if (!existing) return reply.code(404).send({ message: 'Transaction not found.' })
    const { amount, type = existing.type, category_id, date = existing.date, note } = body
    const error = validate(date, category_id, type)
    if (error) return reply.code(400).send({ message: error })
    return update.get(amount, type, category_id, date, note?.trim() || null, id)
  })

  app.delete<{ Params: { id: number } }>('/transactions/:id', {
    schema: { params: idParams, response: { 204: { type: 'null' } } },
  }, async ({ params: { id } }, reply) => {
    if (!remove.run(id).changes) return reply.code(404).send({ message: 'Transaction not found.' })
    return reply.code(204).send()
  })

  app.get<{ Querystring: Filter }>('/transactions', {
    schema: {
      querystring: { ...monthQuerySchema, properties: {
        ...monthQuerySchema.properties, category_id: idSchema, type: transactionTypeSchema,
      } },
      response: { 200: array(transactionSchema) },
    },
  }, async ({ query }) => {
    const [start, end] = monthBounds(query.month)
    return list.all({ start, end, category: query.category_id ?? null, type: query.type ?? null })
  })
}

export default transactions
