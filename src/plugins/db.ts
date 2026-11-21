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
      const newDatabase = !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'categories'").get()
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

        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          monthly_income INTEGER NOT NULL CHECK (monthly_income >= 0)
        );
        INSERT OR IGNORE INTO settings VALUES (1, 7000000);

        CREATE TABLE IF NOT EXISTS account (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          opening_balance INTEGER NOT NULL,
          opening_date TEXT NOT NULL
        );
      `)

      const columns = db.pragma('table_info(categories)') as { name: string }[]
      if (!columns.some(({ name }) => name === 'description')) {
        db.exec('ALTER TABLE categories ADD COLUMN description TEXT')
      }
      if (!columns.some(({ name }) => name === 'type')) {
        db.exec(`
          ALTER TABLE categories ADD COLUMN type TEXT NOT NULL DEFAULT 'want'
            CHECK (type IN ('need', 'want', 'saving'));
          UPDATE categories SET type = 'need' WHERE name IN ('Food', 'Transport', 'Housing');
        `)
      }

      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS categories_name_nocase_idx
          ON categories(name COLLATE NOCASE);
      `)

      if (newDatabase) db.exec(`
        INSERT OR IGNORE INTO categories (name, description, type) VALUES
          ('Food', 'Groceries, meals, and drinks', 'need'),
          ('Transport', 'Fuel, fares, and rides', 'need'),
          ('Housing', 'Rent, utilities, and home maintenance', 'need'),
          ('Shopping', 'Clothing, electronics, and household purchases', 'want'),
          ('Other', 'Expenses that do not fit another category', 'want');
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
