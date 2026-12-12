import { dirname, join } from 'node:path'
import Fastify from 'fastify'
import db from './plugins/db'
import categories from './routes/categories'
import transactions from './routes/transactions'
import stats from './routes/stats'
import account from './routes/account'
import data from './routes/data'
import goals from './routes/goals'

export function buildApp({
  databasePath = 'data/spendlog.sqlite',
  logger = true,
  backupDirectory = join(dirname(databasePath === ':memory:' ? 'data/spendlog.sqlite' : databasePath), 'backups'),
} = {}) {
  const app = Fastify({ logger })

  app.register(db, { filename: databasePath })
  app.register(categories)
  app.register(transactions)
  app.register(stats)
  app.register(account)
  app.register(data, { backupDirectory })
  app.register(goals)
  app.get('/health', async () => ({ status: 'ok' }))

  return app
}
