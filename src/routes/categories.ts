import type { FastifyPluginAsync } from 'fastify'

interface CategoryBody {
  name: string
  description?: string
}

const categoryBodySchema = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 80 },
    description: { type: 'string', maxLength: 300 },
  },
}

const categories: FastifyPluginAsync = async (app) => {
  const list = app.db.prepare('SELECT id, name, description FROM categories ORDER BY name COLLATE NOCASE')
  const create = app.db.prepare(`
    INSERT INTO categories (name, description)
    VALUES (?, ?)
    ON CONFLICT DO NOTHING
    RETURNING id, name, description
  `)

  app.get('/categories', async () => list.all())

  app.post<{ Body: CategoryBody }>('/categories', {
    schema: { body: categoryBodySchema },
  }, async (request, reply) => {
    const name = request.body.name.trim()
    const description = request.body.description?.trim() || null

    if (!name) {
      return reply.code(400).send({ message: 'Enter a category name.' })
    }

    const category = create.get(name, description)
    if (!category) {
      return reply.code(409).send({ message: 'A category with this name already exists.' })
    }

    return reply.code(201).send(category)
  })
}

export default categories
