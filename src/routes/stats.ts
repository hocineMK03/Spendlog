import type { FastifyPluginAsync } from 'fastify'
import { localDate, monthBounds, monthQuerySchema } from '../dates'
import { array, categoryTypeSchema, idSchema, object } from '../schemas'
import { transactionSchema } from './transactions'

const number = { type: 'number' }
const text = { type: 'string' }
const monthField = monthQuerySchema.properties.month
const summaryFields = { month: monthField, income: number, expenses: number, balance: number, savings_rate: number }
const categoryFields = { category_id: idSchema, category: text, total: number }
const budgetFields = { type: categoryTypeSchema, actual: number, target: number }
const comparisonFields = {
  category_id: idSchema, category: text, current: number, previous: number,
  difference: number, percent_change: { type: ['number', 'null'] },
}

interface MonthQuery { month: string }
interface Summary { month: string; income: number; expenses: number; balance: number; savings_rate: number }
interface Spending { category_id: number; category: string; type: string; total: number; percent: number }
interface Budget { type: string; actual: number; target: number }
interface Comparison {
  category_id: number; category: string; current: number; previous: number; difference: number; percent_change: number | null
}

function response(schema: object) {
  return { response: { 200: schema } }
}

function monthResponse(schema: object) {
  return { querystring: monthQuerySchema, ...response(schema) }
}

const stats: FastifyPluginAsync = async (app) => {
  const spending = app.db.prepare(`
    SELECT c.id AS category_id, c.name AS category, c.type, SUM(t.amount) AS total,
      ROUND(100.0 * SUM(t.amount) / SUM(SUM(t.amount)) OVER (), 2) AS percent
    FROM transactions AS t JOIN categories AS c ON c.id = t.category_id
    WHERE t.type = 'expense' AND t.date BETWEEN ? AND ?
    GROUP BY c.id ORDER BY total DESC, c.name
  `)
  const summaries = app.db.prepare(`
    WITH RECURSIVE months(month, offset) AS (
      SELECT @month, 0
      UNION ALL
      SELECT strftime('%Y-%m', month || '-01', '-1 month'), offset + 1
      FROM months WHERE offset + 1 < @count AND month > '0000-01'
    ), totals AS (
      SELECT m.month,
        COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'income'), 0) AS income,
        COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'expense'), 0) AS expenses,
        COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'expense' AND c.type = 'saving'), 0) AS allocated_savings
      FROM months AS m
      LEFT JOIN transactions AS t ON t.date BETWEEN m.month || '-01' AND m.month || '-31'
      LEFT JOIN categories AS c ON c.id = t.category_id
      GROUP BY m.month
    )
    SELECT *, income - expenses AS balance,
      CASE WHEN income > 0 THEN ROUND(100.0 * (income - expenses + allocated_savings) / income, 2) ELSE 0 END AS savings_rate
    FROM totals ORDER BY month
  `)
  const comparison = app.db.prepare(`
    WITH amounts AS (
      SELECT c.id AS category_id, c.name AS category,
        COALESCE(SUM(t.amount) FILTER (WHERE t.date >= @start), 0) AS current,
        COALESCE(SUM(t.amount) FILTER (WHERE t.date < @start), 0) AS previous
      FROM transactions AS t JOIN categories AS c ON c.id = t.category_id
      WHERE t.type = 'expense' AND t.date BETWEEN @previous AND @end
      GROUP BY c.id
    )
    SELECT *, current - previous AS difference,
      ROUND(100.0 * (current - previous) / NULLIF(previous, 0), 2) AS percent_change
    FROM amounts ORDER BY current DESC, previous DESC, category
  `)
  const budget = app.db.prepare(`
    WITH targets(type, target) AS (VALUES ('need', 50), ('want', 30), ('saving', 20)),
    allocations AS (
      SELECT c.type, SUM(t.amount) AS amount FROM transactions AS t
      JOIN categories AS c ON c.id = t.category_id
      WHERE t.type = 'expense' AND t.date BETWEEN @start AND @end GROUP BY c.type
    )
    SELECT targets.type, target,
      CASE WHEN @income = 0 THEN 0 ELSE ROUND(100.0 *
        (COALESCE(amount, 0) + CASE WHEN targets.type = 'saving' THEN @balance ELSE 0 END) / @income, 2)
      END AS actual
    FROM targets LEFT JOIN allocations USING (type)
  `)
  const daily = app.db.prepare(`
    WITH RECURSIVE days(date) AS (
      SELECT @start UNION ALL
      SELECT date(date, '+1 day') FROM days WHERE substr(date(date, '+1 day'), 1, 7) = @month
    )
    SELECT d.date, COALESCE(SUM(t.amount), 0) AS total
    FROM days AS d LEFT JOIN transactions AS t ON t.date = d.date AND t.type = 'expense'
    GROUP BY d.date ORDER BY d.date
  `)
  const top = app.db.prepare(`
    SELECT t.*, c.name AS category FROM transactions AS t
    JOIN categories AS c ON c.id = t.category_id
    WHERE t.type = 'expense' AND t.date BETWEEN ? AND ?
    ORDER BY t.amount DESC, t.date DESC, t.id DESC LIMIT 5
  `)

  function getHistory(month: string, count: number) {
    return summaries.all({ month, count }) as Summary[]
  }

  function getComparison(month: string, previous: string) {
    const [start, end] = monthBounds(month)
    return comparison.all({ start, end, previous: `${previous}-01` }) as Comparison[]
  }

  app.get<{ Querystring: MonthQuery }>('/stats/by-category', {
    schema: monthResponse(array(object(categoryFields))),
  }, async ({ query }) => spending.all(...monthBounds(query.month)))

  app.get<{ Querystring: MonthQuery }>('/stats/monthly', {
    schema: monthResponse(object({ ...summaryFields,
      categories: array(object({ ...categoryFields, type: categoryTypeSchema, percent: number })),
      budget: array(object(budgetFields)),
    })),
  }, async ({ query }) => {
    const [summary] = getHistory(query.month, 1) as [Summary]
    const [start, end] = monthBounds(query.month)
    return {
      ...summary,
      categories: spending.all(start, end) as Spending[],
      budget: budget.all({ start, end, income: summary.income, balance: summary.balance }) as Budget[],
    }
  })

  app.get<{ Querystring: { months?: number; month?: string } }>('/stats/history', {
    schema: {
      querystring: { type: 'object', properties: {
        month: monthField, months: { type: 'integer', minimum: 1, maximum: 60, default: 6 },
      } },
      ...response(array(object(summaryFields))),
    },
  }, async ({ query }) => getHistory(query.month ?? localDate().slice(0, 7), query.months ?? 6))

  app.get<{ Querystring: MonthQuery }>('/stats/compare', {
    schema: monthResponse(object({
      current: object(summaryFields), previous: { ...object(summaryFields), type: ['object', 'null'] },
      categories: array(object(comparisonFields)),
    })),
  }, async ({ query }) => {
    const history = getHistory(query.month, 2)
    const current = history.at(-1)!
    const previous = history.at(-2) ?? null
    return { current, previous, categories: getComparison(current.month, previous?.month ?? current.month) }
  })

  app.get<{ Querystring: MonthQuery }>('/stats/daily', {
    schema: monthResponse(array(object({ date: text, total: number }))),
  }, async ({ query }) => daily.all({ start: `${query.month}-01`, month: query.month }))

  app.get<{ Querystring: MonthQuery }>('/stats/top', {
    schema: monthResponse(array(transactionSchema)),
  }, async ({ query }) => top.all(...monthBounds(query.month)))

  app.get<{ Querystring: MonthQuery }>('/stats/health', {
    schema: monthResponse(object({
      status: { type: 'string', enum: ['good', 'warning', 'bad'] }, score: number, reasons: array(text),
    })),
  }, async ({ query }) => {
    const history = getHistory(query.month, 2)
    const current = history.at(-1)!
    const previous = history.at(-2)
    const [start, end] = monthBounds(query.month)
    const allocations = budget.all({ start, end, income: current.income, balance: current.balance }) as Budget[]
    const savings = current.savings_rate
    const reasons = [current.income > 0
      ? `Savings are ${savings}% of income, with a 20% target.`
      : 'No income has been recorded for this month.']
    const overBudget = allocations.filter(({ type, actual, target }) => type !== 'saving' && actual > target)
    for (const item of overBudget) reasons.push(`${item.type === 'need' ? 'Needs' : 'Wants'} are ${item.actual}% of income, above the ${item.target}% target.`)
    if (current.balance < 0) reasons.push('Expenses exceed income.')
    if (previous) {
      for (const item of getComparison(current.month, previous.month)) {
        if (item.previous > 0 && item.difference / item.previous > 0.3) {
          reasons.push(`${item.category} spending grew ${item.percent_change}% compared with the previous month.`)
        }
      }
    }

    const status = current.income === 0 && current.expenses === 0
      ? 'warning'
      : current.balance < 0 || savings < 10 ? 'bad'
      : savings < 20 || overBudget.length ? 'warning' : 'good'
    const savingsPoints = Math.min(50, Math.max(0, savings * 2.5))
    const score = current.income === 0 || current.balance < 0 ? 0 : Math.round(savingsPoints + 25 * (2 - overBudget.length))
    return { status, score, reasons }
  })
}

export default stats
