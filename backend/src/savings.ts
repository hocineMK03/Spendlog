import type Database from 'better-sqlite3'
import { dateSchema } from './dates'
import { array, idSchema, object } from './schemas'

export interface GoalInput {
  name: string
  target: number
  target_date: string | null
}
export interface GoalEntry { id: string; amount: number; date: string }
export interface Goal extends GoalInput { id: string; achieved: number; entries: GoalEntry[] }

export const goalId = { type: 'string', pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' }
export const goalFields = {
  name: { type: 'string', minLength: 1, maxLength: 80 },
  target: idSchema,
  target_date: { ...dateSchema, type: ['string', 'null'] },
}
export const goalSchema = object({
  ...goalFields,
  id: goalId,
  achieved: { type: 'integer', enum: [0, 1] },
  entries: array(object({
    id: goalId,
    amount: { type: 'integer', minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
    date: dateSchema,
  })),
})

export function savings(db: Database.Database) {
  const goals = db.prepare('SELECT id, name, target, target_date, achieved FROM savings_goals ORDER BY rowid DESC')
  const entries = db.prepare('SELECT id, amount, date, goal_id FROM savings_entries ORDER BY date DESC, rowid DESC')
  const saveGoal = db.prepare(`
    INSERT INTO savings_goals (id, name, target, target_date, achieved) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET achieved = MAX(savings_goals.achieved, excluded.achieved)
  `)
  const saveEntry = db.prepare('INSERT INTO savings_entries (id, goal_id, amount, date) VALUES (?, ?, ?, ?)')
  const findEntry = db.prepare('SELECT goal_id, amount, date FROM savings_entries WHERE id = ?')
  const findGoal = db.prepare('SELECT target, achieved FROM savings_goals WHERE id = ?')
  const amounts = db.prepare('SELECT amount FROM savings_entries WHERE goal_id = ?')

  function list(): Goal[] {
    const byGoal = new Map<string, GoalEntry[]>()
    for (const { goal_id, ...entry } of entries.all() as (GoalEntry & { goal_id: string })[]) {
      const group = byGoal.get(goal_id) ?? []
      group.push(entry)
      byGoal.set(goal_id, group)
    }
    return (goals.all() as Omit<Goal, 'entries'>[]).map((goal) => ({ ...goal, entries: byGoal.get(goal.id) ?? [] }))
  }

  function merge(incoming: Goal[]) {
    for (const goal of incoming) {
      saveGoal.run(goal.id, goal.name, goal.target, goal.target_date, goal.achieved)
      const current = get(goal.id)!
      let saved = BigInt(current.saved)
      for (const entry of [...goal.entries].reverse()) {
        const existing = findEntry.get(entry.id) as (Omit<GoalEntry, 'id'> & { goal_id: string }) | undefined
        if (existing) {
          if (existing.goal_id !== goal.id || existing.amount !== entry.amount || existing.date !== entry.date) {
            throw new SavingsImportError('A savings entry in the file conflicts with an existing entry.')
          }
        } else {
          saved += BigInt(entry.amount)
          saveEntry.run(entry.id, goal.id, entry.amount, entry.date)
        }
      }
      if (saved < 0n || saved > BigInt(Number.MAX_SAFE_INTEGER) || (current.achieved && saved < BigInt(current.target))) {
        throw new SavingsImportError('The combined history would leave a savings goal with an invalid balance.')
      }
    }
  }

  function get(id: string) {
    const goal = findGoal.get(id) as { target: number; achieved: number } | undefined
    if (!goal) return
    const total = (amounts.all(id) as { amount: number }[]).reduce((sum, row) => sum + BigInt(row.amount), 0n)
    return { ...goal, saved: Number(total) }
  }

  return { list, get, saveGoal, saveEntry, merge }
}

export class SavingsImportError extends Error {}
