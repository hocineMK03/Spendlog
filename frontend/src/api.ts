export type CategoryType = 'need' | 'want' | 'saving'
export type TransactionType = 'expense' | 'income'
export interface CategoryInput { name: string; description?: string; kind: TransactionType; type?: CategoryType }
export interface Category extends Omit<CategoryInput, 'description' | 'type'> { id: number; description: string | null; type: CategoryType | null }
export interface TransactionInput { amount: number; category_id: number; date: string; type: TransactionType; note?: string }
export interface Transaction extends Omit<TransactionInput, 'note'> { id: number; category: string; note: string | null }
export interface Summary { month: string; income: number; expenses: number; balance: number; savings_rate: number }
export interface Monthly extends Summary {
  categories: { category_id: number; category: string; type: CategoryType; total: number; percent: number }[]
  budget: { type: CategoryType; actual: number; target: number }[]
}
export interface Health { status: 'good' | 'warning' | 'bad'; score: number; reasons: string[] }
export interface Comparison {
  current: Summary
  previous: Summary | null
  categories: { category_id: number; category: string; current: number; previous: number; difference: number; percent_change: number | null }[]
}
export interface OpeningBalance { opening_balance: number; opening_date: string }
export interface Account { opening_balance: number | null; opening_date: string | null; balance: number | null; as_of: string }
export interface ImportPreview {
  revision: string
  replaced_dates: string[]
  replaced_transactions: number
  imported_transactions: number
  imported_goals: number
  opening_balance_conflict: boolean
  local_account: OpeningBalance | null
  imported_account: OpeningBalance | null
}
export interface ImportResult { backup: string; imported_transactions: number; imported_goals: number; replaced_transactions: number }
export interface GoalInput { name: string; target: number; target_date: string | null }
export interface Goal extends GoalInput {
  id: string
  achieved: 0 | 1
  entries: { id: string; amount: number; date: string }[]
}
export interface Filters { category_id?: number; type?: TransactionType }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, init)
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(error?.message ?? 'The request failed. Check that the Fastify server is running.')
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

function write<T>(path: string, method: 'POST' | 'PUT', body: unknown) {
  return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

function query(path: string, values: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) search.set(key, String(value))
  }
  return path + '?' + search
}

export const api = {
  goals: () => request<Goal[]>('/goals'),
  createGoal: (body: GoalInput) => write<{ id: string }>('/goals', 'POST', body),
  addGoalEntry: (id: string, body: { amount: number; kind: 'deposit' | 'withdrawal' }) =>
    write<void>('/goals/' + id + '/entries', 'POST', body),
  achieveGoal: (id: string) => request<void>('/goals/' + id + '/achieve', { method: 'POST' }),
  previewImport: (data: unknown) => write<ImportPreview>('/data/import/preview', 'POST', data),
  importData: (data: unknown, revision: string, opening_balance?: 'local' | 'imported') =>
    write<ImportResult>('/data/import', 'POST', { data, revision, opening_balance }),
  account: (signal?: AbortSignal) => request<Account>('/account', { signal }),
  saveOpeningBalance: (body: OpeningBalance) => write<OpeningBalance>('/account', 'PUT', body),
  categories: () => request<Category[]>('/categories'),
  saveCategory: (body: CategoryInput, id?: number) =>
    id === undefined ? write<Category>('/categories', 'POST', body) : write<Category>('/categories/' + id, 'PUT', body),
  deleteCategory: (id: number) => request<void>('/categories/' + id, { method: 'DELETE' }),
  transactions: (month: string, filters: Filters = {}, signal?: AbortSignal) =>
    request<Transaction[]>(query('/transactions', { month, ...filters }), { signal }),
  saveTransaction: (body: TransactionInput, id?: number) =>
    id === undefined ? write<Omit<Transaction, 'category'>>('/transactions', 'POST', body)
      : write<Omit<Transaction, 'category'>>('/transactions/' + id, 'PUT', body),
  deleteTransaction: (id: number) => request<void>('/transactions/' + id, { method: 'DELETE' }),
  monthly: (month: string, signal: AbortSignal) => request<Monthly>(query('/stats/monthly', { month }), { signal }),
  history: (month: string, signal: AbortSignal) => request<Summary[]>(query('/stats/history', { month, months: 6 }), { signal }),
  compare: (month: string, signal: AbortSignal) => request<Comparison>(query('/stats/compare', { month }), { signal }),
  daily: (month: string, signal: AbortSignal) => request<{ date: string; total: number }[]>(query('/stats/daily', { month }), { signal }),
  top: (month: string, signal: AbortSignal) => request<Transaction[]>(query('/stats/top', { month }), { signal }),
  health: (month: string, signal: AbortSignal) => request<Health>(query('/stats/health', { month }), { signal }),
}
