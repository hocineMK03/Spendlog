import type { FastifyPluginAsync } from 'fastify'
import { dateSchema, isCalendarDate, localDate } from '../dates'
import { object } from '../schemas'

interface OpeningBalance {
  opening_balance: number
  opening_date: string
}

const openingSchema = object({
  opening_balance: { type: 'integer', minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
  opening_date: dateSchema,
})

const accountSchema = object({
  opening_balance: { type: ['integer', 'null'] },
  opening_date: { type: ['string', 'null'] },
  balance: { type: ['integer', 'null'] },
  as_of: dateSchema,
})

const account: FastifyPluginAsync = async (app) => {
  const read = app.db.prepare(`
    SELECT a.opening_balance, a.opening_date,
      a.opening_balance + COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END), 0) AS balance
    FROM account AS a
    LEFT JOIN transactions AS t ON t.date BETWEEN a.opening_date AND ?
    WHERE a.id = 1
    GROUP BY a.id
  `)
  const save = app.db.prepare(`
    INSERT INTO account (id, opening_balance, opening_date) VALUES (1, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      opening_balance = excluded.opening_balance, opening_date = excluded.opening_date
    RETURNING opening_balance, opening_date
  `)

  app.get('/account', { schema: { response: { 200: accountSchema } } }, async () => {
    const as_of = localDate()
    const account = read.get(as_of) ?? { opening_balance: null, opening_date: null, balance: null }
    return { ...account, as_of }
  })

  app.put<{ Body: OpeningBalance }>('/account', {
    schema: { body: openingSchema, response: { 200: openingSchema } },
  }, async ({ body }, reply) => {
    if (!isCalendarDate(body.opening_date) || body.opening_date > localDate()) {
      return reply.code(400).send({ message: 'Choose a valid opening date that is today or earlier.' })
    }
    return save.get(body.opening_balance, body.opening_date)
  })
}

export default account
