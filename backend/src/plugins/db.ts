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

        CREATE TABLE IF NOT EXISTS account (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          opening_balance INTEGER NOT NULL,
          opening_date TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS savings_goals (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          target INTEGER NOT NULL CHECK (target > 0),
          target_date TEXT,
          achieved INTEGER NOT NULL DEFAULT 0 CHECK (achieved IN (0, 1))
        );
        CREATE TABLE IF NOT EXISTS savings_entries (
          id TEXT PRIMARY KEY NOT NULL,
          goal_id TEXT NOT NULL REFERENCES savings_goals(id),
          amount INTEGER NOT NULL CHECK (amount != 0),
          date TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS savings_entries_goal ON savings_entries(goal_id);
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

      const needsCategoryMigration = !columns.some(({ name }) => name === 'kind')
      if (needsCategoryMigration) {
        db.exec(`
          CREATE TABLE categories_next (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL COLLATE NOCASE,
            description TEXT,
            kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
            type TEXT,
            CHECK ((kind = 'income' AND type IS NULL) OR
              (kind = 'expense' AND type IS NOT NULL AND type IN ('need', 'want', 'saving'))),
            UNIQUE (kind, name),
            UNIQUE (id, kind)
          );
          CREATE TABLE transactions_next (
            id INTEGER PRIMARY KEY,
            amount INTEGER NOT NULL CHECK (amount > 0),
            type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
            category_id INTEGER NOT NULL,
            date TEXT NOT NULL,
            note TEXT,
            FOREIGN KEY (category_id, type) REFERENCES categories_next(id, kind)
          );
          WITH used_categories AS (
            SELECT category_id,
              MAX(type = 'income') AS has_income, MAX(type = 'expense') AS has_expenses
            FROM transactions GROUP BY category_id
          )
          INSERT INTO categories_next (id, name, description, kind, type)
          SELECT c.id, c.name, c.description,
            CASE WHEN u.has_income AND NOT u.has_expenses THEN 'income' ELSE 'expense' END,
            CASE WHEN u.has_income AND NOT u.has_expenses THEN NULL ELSE c.type END
          FROM categories AS c LEFT JOIN used_categories AS u ON u.category_id = c.id;

          INSERT INTO categories_next (name, description, kind)
          SELECT c.name, c.description, 'income'
          FROM categories_next AS c
          WHERE c.kind = 'expense' AND EXISTS (
            SELECT 1 FROM transactions WHERE category_id = c.id AND type = 'income'
          );
          INSERT INTO transactions_next (id, amount, type, category_id, date, note)
          SELECT t.id, t.amount, t.type, mapped.id, t.date, t.note
          FROM transactions AS t LEFT JOIN categories AS original ON original.id = t.category_id
          LEFT JOIN categories_next AS mapped ON mapped.kind = t.type AND mapped.name = original.name COLLATE NOCASE;

          DROP TABLE transactions;
          DROP TABLE categories;
          ALTER TABLE categories_next RENAME TO categories;
          ALTER TABLE transactions_next RENAME TO transactions;
          CREATE INDEX transactions_date_idx ON transactions(date);
          CREATE INDEX transactions_category_idx ON transactions(category_id, type);
        `)
      }
      if (newDatabase) db.exec(`
        INSERT INTO categories (name, description, kind, type) VALUES
          ('Food', 'Groceries, meals, and drinks', 'expense', 'need'),
          ('Transport', 'Fuel, fares, and rides', 'expense', 'need'),
          ('Housing', 'Rent, utilities, and home maintenance', 'expense', 'need'),
          ('Shopping', 'Clothing, electronics, and household purchases', 'expense', 'want'),
          ('Other', 'Expenses that do not fit another category', 'expense', 'want');
      `)
      if (needsCategoryMigration) db.exec(`
        INSERT OR IGNORE INTO categories (name, description, kind) VALUES
          ('Job', 'Salary and wages', 'income'),
          ('Freelance', 'Client work and independent projects', 'income'),
          ('Other', 'Other money received', 'income');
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
