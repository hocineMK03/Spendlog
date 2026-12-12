import { randomUUID } from 'node:crypto'
import type { FastifyPluginAsync } from 'fastify'
import { isCalendarDate, localDate } from '../dates'
import { array, idSchema, object } from '../schemas'
import { goalFields, goalId, goalSchema, savings, type GoalInput } from '../savings'

const params = object({ id: goalId })
const goals: FastifyPluginAsync = async (app) => {
  const repository = savings(app.db)
  const complete = app.db.prepare('UPDATE savings_goals SET achieved = 1 WHERE id = ?')
  const change = app.db.transaction((id: string, amount?: number) => {
    const goal = repository.get(id)
    if (!goal) return { status: 404, message: 'Savings goal not found.' } as const
    if (amount === undefined) {
      if (goal.saved < goal.target) return { status: 409, message: 'Reach the target before marking the goal achieved.' } as const
      complete.run(id)
      return
    }
    if (goal.achieved) return { status: 409, message: 'This goal is already achieved.' } as const
    const balance = goal.saved + amount
    if (balance < 0 || !Number.isSafeInteger(balance)) {
      return { status: 409, message: balance < 0 ? 'You cannot take out more than you saved.' : 'The balance is too large.' } as const
    }
    repository.saveEntry.run(randomUUID(), id, amount, localDate())
  })

  app.get('/goals', { schema: { response: { 200: array(goalSchema) } } }, async () => repository.list())
  app.post<{ Body: GoalInput }>('/goals', { schema: { body: object(goalFields) } }, async ({ body }, reply) => {
    const name = body.name.trim()
    if (!name || (body.target_date && !isCalendarDate(body.target_date))) {
      return reply.code(400).send({ message: 'Enter a goal name and a valid target date.' })
    }
    const id = randomUUID()
    repository.saveGoal.run(id, name, body.target, body.target_date, 0)
    return reply.code(201).send({ id })
  })

  app.post<{ Params: { id: string }; Body: { amount: number; kind: 'deposit' | 'withdrawal' } }>('/goals/:id/entries', {
    schema: { params, body: object({ amount: idSchema, kind: { type: 'string', enum: ['deposit', 'withdrawal'] } }) },
  }, async ({ params: { id }, body }, reply) => {
    const error = change.immediate(id, body.kind === 'deposit' ? body.amount : -body.amount)
    if (error) return reply.code(error.status).send({ message: error.message })
    return reply.code(204).send()
  })

  app.post<{ Params: { id: string } }>('/goals/:id/achieve', { schema: { params } }, async ({ params: { id } }, reply) => {
    const error = change.immediate(id)
    if (error) return reply.code(error.status).send({ message: error.message })
    return reply.code(204).send()
  })
}

export default goals
