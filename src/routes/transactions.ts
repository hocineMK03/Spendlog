import type { FastifyPluginAsync } from 'fastify'
import { dateSchema, isCalendarDate, localDate, monthBounds, monthQuerySchema } from '../dates'

interface ExpenseBody {
  amount: number
  category_id: number
  date?: string
  note?: string
}

const expenseBodySchema = {
  type: 'object',
  required: ['amount', 'category_id'],
  properties: {
    amount: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    category_id: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    date: dateSchema,
    note: { type: 'string', maxLength: 500 },
  },
}

const transactions: FastifyPluginAsync = async (app) => {
  const findCategory = app.db.prepare('SELECT id FROM categories WHERE id = ?')
  const addExpense = app.db.prepare(`
    INSERT INTO transactions (amount, type, category_id, date, note)
    VALUES (?, 'expense', ?, ?, ?)
    RETURNING id, amount, type, category_id, date, note
  `)
  const list = app.db.prepare(`
    SELECT t.id, t.amount, t.type, t.category_id, c.name AS category, t.date, t.note
    FROM transactions AS t
    JOIN categories AS c ON c.id = t.category_id
    WHERE t.date BETWEEN ? AND ?
    ORDER BY t.date DESC, t.id DESC
  `)

  app.post<{ Body: ExpenseBody }>('/transactions', {
    schema: { body: expenseBodySchema },
  }, async (request, reply) => {
    const { amount, category_id, date = localDate(), note } = request.body

    if (!isCalendarDate(date)) {
      return reply.code(400).send({ message: 'Enter a valid calendar date.' })
    }

    if (!findCategory.get(category_id)) {
      return reply.code(400).send({ message: 'Choose an existing category.' })
    }

    const transaction = addExpense.get(amount, category_id, date, note?.trim() || null)
    return reply.code(201).send(transaction)
  })

  app.get<{ Querystring: { month: string } }>('/transactions', {
    schema: { querystring: monthQuerySchema },
  }, async (request) => list.all(...monthBounds(request.query.month)))
}

export default transactions
