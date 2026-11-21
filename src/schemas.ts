export const idSchema = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }
export const idParams = { type: 'object', required: ['id'], properties: { id: idSchema } }
export const moneySchema = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
export const categoryTypeSchema = { type: 'string', enum: ['need', 'want', 'saving'] }
export const transactionTypeSchema = { type: 'string', enum: ['expense', 'income'] }

export function object(properties: Record<string, unknown>) {
  return { type: 'object', required: Object.keys(properties), properties }
}

export function array(items: object) {
  return { type: 'array', items }
}
