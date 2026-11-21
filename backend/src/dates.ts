const dateSchema = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }

export const monthQuerySchema = {
  type: 'object',
  required: ['month'],
  properties: {
    month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
  },
}

export { dateSchema }

export function localDate(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isCalendarDate(value: string) {
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function monthBounds(month: string) {
  return [`${month}-01`, `${month}-31`] as const
}
