import { localDate } from './dates'
import { buildApp } from './app'

const databasePath = 'data/demo.sqlite'
const app = buildApp({ databasePath, logger: false })

const expenses = [
  ['Housing', 1, 22000, 'Monthly rent'],
  ['Food', 3, 3800, 'Groceries'],
  ['Transport', 5, 2600, 'Fuel'],
  ['Housing', 8, 2300, 'Internet bill'],
  ['Shopping', 9, 5900, 'Clothing'],
  ['Food', 11, 2700, 'Market groceries'],
  ['Other', 12, 4800, 'Dinner out'],
  ['Transport', 14, 2600, 'Fuel'],
  ['Food', 16, 3150, 'Groceries and supplies'],
  ['Other', 17, 3600, 'Cinema and café'],
  ['Housing', 18, 1850, 'Electricity'],
  ['Shopping', 19, 2550, 'Home supplies'],
] as const

function seedExpenses() {
  if (app.db.prepare('SELECT 1 FROM transactions LIMIT 1').get()) return

  const category = app.db.prepare('SELECT id FROM categories WHERE name = ? AND kind = ?')
  const insert = app.db.prepare(
    'INSERT INTO transactions (amount, type, category_id, date, note) VALUES (?, ?, ?, ?, ?)',
  )
  const now = new Date()
  for (const [offset, factor] of [[2, 0.91], [1, 1.08], [0, 1]] as const) {
    const month = new Date(now.getFullYear(), now.getMonth() - offset, 1)
    for (const [name, day, amount, note] of expenses) {
      const row = category.get(name, 'expense') as { id: number }
      const date = new Date(month.getFullYear(), month.getMonth(), offset ? day : Math.min(day, now.getDate()))
      insert.run(Math.round(amount * (day === 1 ? 1 : factor) * 100), 'expense', row.id, localDate(date), note)
    }
    if (offset === 1) {
      const row = category.get('Freelance', 'income') as { id: number }
      month.setDate(10)
      insert.run(850000, 'income', row.id, localDate(month), 'Freelance work')
    }
  }
}

async function seed() {
  try {
    await app.ready()
    app.db.transaction(() => {
      seedExpenses()
      app.db.exec(`
        WITH demo_months AS (
          SELECT substr(date, 1, 7) AS month, ROW_NUMBER() OVER (ORDER BY substr(date, 1, 7)) AS position
          FROM transactions WHERE type = 'expense' AND note = 'Monthly rent'
          GROUP BY substr(date, 1, 7)
        )
        INSERT INTO transactions (amount, type, category_id, date, note)
        SELECT CASE position WHEN 1 THEN 6500000 WHEN 2 THEN 7800000 ELSE 7200000 END,
          'income', c.id, month || '-01', 'Demo salary'
        FROM demo_months CROSS JOIN categories AS c
        WHERE c.name = 'Job' AND c.kind = 'income' AND NOT EXISTS (
          SELECT 1 FROM transactions AS t
          WHERE t.type = 'income' AND t.note = 'Demo salary' AND substr(t.date, 1, 7) = month
        );
      `)
    }).immediate()
    console.log(`Demo database ready at ${databasePath}`)
  } finally {
    await app.close()
  }
}

seed().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
