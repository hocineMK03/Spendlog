import type { FastifyPluginAsync } from 'fastify'

const categories: FastifyPluginAsync = async (app) => {
  const list = app.db.prepare('SELECT id, name FROM categories ORDER BY name')

  app.get('/categories', async () => list.all())
}

export default categories
