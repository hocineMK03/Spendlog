const currency = new Intl.NumberFormat('en-DZ', { style: 'currency', currency: 'DZD', currencyDisplay: 'code' })
const shortMonth = new Intl.DateTimeFormat('en-DZ', { month: 'short', timeZone: 'UTC' })
const longMonth = new Intl.DateTimeFormat('en-DZ', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('en-DZ', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export const money = (minor: number) => currency.format(minor / 100)
export const monthLabel = (month: string, full = false) =>
  (full ? longMonth : shortMonth).format(new Date(month + '-01T00:00:00Z'))
export const dateLabel = (date: string) => shortDate.format(new Date(date + 'T00:00:00Z'))
export const signed = (value: number, format: (number: number) => string) => (value > 0 ? '+' : '') + format(value)
export const percentage = (value: number) => new Intl.NumberFormat('en-DZ', { maximumFractionDigits: 2 }).format(value) + '%'

export function today(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

export function minorUnits(value: number | null, allowNegative = false) {
  if (value === null || !Number.isFinite(value)) throw new Error('Enter an amount.')
  const minor = Math.round(value * 100)
  if (!Number.isSafeInteger(minor) || (!allowNegative && minor < 0)) throw new Error('Enter a valid amount.')
  return minor
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.'
}
