import Fastify from 'fastify'
import db from './plugins/db'
import categories from './routes/categories'
import transactions from './routes/transactions'

export function buildApp({ databasePath = 'data/spendlog.sqlite', logger = true } = {}) {
  const app = Fastify({ logger })

  app.register(db, { filename: databasePath })
  app.register(categories)
  app.register(transactions)
  app.get('/health', async () => ({ status: 'ok' }))

  return app
}
