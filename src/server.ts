import { buildApp } from './app'

async function start() {
  const app = buildApp({ databasePath: process.env.SPENDLOG_DB_PATH ?? 'data/spendlog.sqlite' })

  try {
    await app.listen({ host: '127.0.0.1', port: Number(process.env.SPENDLOG_PORT ?? 3002) })
  } catch (error) {
    app.log.error(error)
    await app.close()
    process.exitCode = 1
  }
}

void start()
