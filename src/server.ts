import { buildApp } from './app'

async function start() {
  const app = buildApp()

  try {
    await app.listen({ host: '127.0.0.1', port: 3002 })
  } catch (error) {
    app.log.error(error)
    await app.close()
    process.exitCode = 1
  }
}

void start()
