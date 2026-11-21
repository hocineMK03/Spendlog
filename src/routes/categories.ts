import type { FastifyPluginAsync } from 'fastify'
import { array, categoryTypeSchema, idParams, idSchema, object } from '../schemas'

interface CategoryBody {
  name: string
  description?: string
  type?: 'need' | 'want' | 'saving'
}

const bodySchema = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 80 },
    description: { type: 'string', maxLength: 300 },
    type: categoryTypeSchema,
  },
}
const categorySchema = object({
  id: idSchema, name: { type: 'string' }, description: { type: ['string', 'null'] }, type: categoryTypeSchema,
})

const categories: FastifyPluginAsync = async (app) => {
  const list = app.db.prepare('SELECT id, name, description, type FROM categories ORDER BY name COLLATE NOCASE')
  const find = app.db.prepare('SELECT type FROM categories WHERE id = ?')
  const duplicate = app.db.prepare('SELECT id FROM categories WHERE name = ? COLLATE NOCASE AND id != ?')
  const create = app.db.prepare(`
    INSERT INTO categories (name, description, type) VALUES (?, ?, ?)
    RETURNING id, name, description, type
  `)
  const update = app.db.prepare(`
    UPDATE categories SET name = ?, description = ?, type = ? WHERE id = ?
    RETURNING id, name, description, type
  `)
  const usage = app.db.prepare('SELECT 1 FROM transactions WHERE category_id = ?')
  const remove = app.db.prepare('DELETE FROM categories WHERE id = ?')

  app.get('/categories', { schema: { response: { 200: array(categorySchema) } } }, async () => list.all())

  app.post<{ Body: CategoryBody }>('/categories', {
    schema: { body: bodySchema, response: { 201: categorySchema } },
  }, async ({ body }, reply) => {
    const name = body.name.trim()
    if (!name) return reply.code(400).send({ message: 'Enter a category name.' })
    if (duplicate.get(name, 0)) return reply.code(409).send({ message: 'A category with this name already exists.' })
    return reply.code(201).send(create.get(name, body.description?.trim() || null, body.type ?? 'want'))
  })

  app.put<{ Body: CategoryBody; Params: { id: number } }>('/categories/:id', {
    schema: { params: idParams, body: bodySchema, response: { 200: categorySchema } },
  }, async ({ body, params: { id } }, reply) => {
    const existing = find.get(id) as { type: string } | undefined
    if (!existing) return reply.code(404).send({ message: 'Category not found.' })
    const name = body.name.trim()
    if (!name) return reply.code(400).send({ message: 'Enter a category name.' })
    if (duplicate.get(name, id)) return reply.code(409).send({ message: 'A category with this name already exists.' })
    return update.get(name, body.description?.trim() || null, body.type ?? existing.type, id)
  })

  app.delete<{ Params: { id: number } }>('/categories/:id', {
    schema: { params: idParams, response: { 204: { type: 'null' } } },
  }, async ({ params: { id } }, reply) => {
    if (usage.get(id)) return reply.code(409).send({ message: 'This category is used by transactions.' })
    if (!remove.run(id).changes) return reply.code(404).send({ message: 'Category not found.' })
    return reply.code(204).send()
  })
}

export default categories
