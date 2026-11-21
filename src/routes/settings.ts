import type { FastifyPluginAsync } from 'fastify'
import { moneySchema, object } from '../schemas'

interface SettingsBody {
  monthly_income: number
}

const schema = object({ monthly_income: moneySchema })

const settings: FastifyPluginAsync = async (app) => {
  const read = app.db.prepare('SELECT monthly_income FROM settings WHERE id = 1')
  const update = app.db.prepare('UPDATE settings SET monthly_income = ? WHERE id = 1 RETURNING monthly_income')

  app.get('/settings', { schema: { response: { 200: schema } } }, async () => read.get())
  app.put<{ Body: SettingsBody }>('/settings', {
    schema: { body: schema, response: { 200: schema } },
  }, async ({ body }) => update.get(body.monthly_income))
}

export default settings
