import type { FastifyPluginAsync } from 'fastify'
import { monthBounds, monthQuerySchema } from '../dates'

const stats: FastifyPluginAsync = async (app) => {
  const totals = app.db.prepare(`
    SELECT c.id AS category_id, c.name AS category, SUM(t.amount) AS total
    FROM transactions AS t
    JOIN categories AS c ON c.id = t.category_id
    WHERE t.type = 'expense' AND t.date BETWEEN ? AND ?
    GROUP BY c.id, c.name
    ORDER BY total DESC, c.name
  `)

  app.get<{ Querystring: { month: string } }>('/stats/by-category', {
    schema: { querystring: monthQuerySchema },
  }, async (request) => totals.all(...monthBounds(request.query.month)))
}

export default stats
