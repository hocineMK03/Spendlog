import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { api, type Account, type Category, type Comparison, type Health, type Monthly, type Summary, type Transaction } from './api'
import { errorMessage, today } from './format'

interface DashboardData {
  account: Account
  monthly: Monthly
  history: Summary[]
  compare: Comparison
  daily: { date: string; total: number }[]
  top: Transaction[]
  recent: Transaction[]
  health: Health
}

export const useSpendlog = defineStore('spendlog', () => {
  const month = ref(today().slice(0, 7))
  const dashboard = shallowRef<DashboardData | null>(null)
  const loading = ref(false)
  const error = ref('')
  const categories = ref<Category[]>([])
  let controller: AbortController | undefined

  async function loadDashboard(selectedMonth: string) {
    controller?.abort()
    const active = new AbortController()
    controller = active
    const signal = active.signal
    loading.value = true
    error.value = ''
    dashboard.value = null
    try {
      const [monthly, history, compare, daily, top, recent, health, account] = await Promise.all([
        api.monthly(selectedMonth, signal), api.history(selectedMonth, signal), api.compare(selectedMonth, signal),
        api.daily(selectedMonth, signal), api.top(selectedMonth, signal), api.transactions(selectedMonth, {}, signal),
        api.health(selectedMonth, signal), api.account(signal),
      ])
      if (!signal.aborted) dashboard.value = { account, monthly, history, compare, daily, top, recent: recent.slice(0, 5), health }
    } catch (failure) {
      if (!signal.aborted) error.value = errorMessage(failure)
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  async function loadCategories() {
    categories.value = await api.categories()
  }

  return { month, dashboard, loading, error, categories, loadDashboard, loadCategories }
})
