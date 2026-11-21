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
    db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS categories (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          description TEXT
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
      `)

      const columns = db.pragma('table_info(categories)') as { name: string }[]
      if (!columns.some(({ name }) => name === 'description')) {
        db.exec('ALTER TABLE categories ADD COLUMN description TEXT')
      }

      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS categories_name_nocase_idx
          ON categories(name COLLATE NOCASE);

        INSERT OR IGNORE INTO categories (name, description) VALUES
          ('Food', 'Groceries, meals, and drinks'),
          ('Transport', 'Fuel, fares, and rides'),
          ('Housing', 'Rent, utilities, and home maintenance'),
          ('Shopping', 'Clothing, electronics, and household purchases'),
          ('Other', 'Expenses that do not fit another category');
      `)
    }).immediate()
  } catch (error) {
    db.close()
    throw error
  }

  app.decorate('db', db)
  app.addHook('onClose', async () => { db.close() })
}

export default fp(dbPlugin, { name: 'db' })
