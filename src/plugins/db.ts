import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'
import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'

declare module 'fastify' {
  interface FastifyInstance {
    db: Database.Database
  }
}

const dbPlugin: FastifyPluginAsync<{ filename: string }> = async (app, { filename }) => {
  if (filename !== ':memory:') {
    mkdirSync(dirname(filename), { recursive: true })
  }

  const db = new Database(filename)
  try {
    db.pragma('foreign_keys = ON')
    db.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY,
        amount INTEGER NOT NULL CHECK (amount > 0),
        type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
        category_id INTEGER NOT NULL REFERENCES categories(id),
        date TEXT NOT NULL,
        note TEXT
      );

      CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date);

      INSERT OR IGNORE INTO categories (name) VALUES
        ('Food'), ('Transport'), ('Housing'), ('Shopping'), ('Other');
    `)
  } catch (error) {
    db.close()
    throw error
  }

  app.decorate('db', db)
  app.addHook('onClose', async () => { db.close() })
}

export default fp(dbPlugin, { name: 'db' })
