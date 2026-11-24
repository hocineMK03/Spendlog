<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDownLeft, CalendarDays, ChartNoAxesColumnIncreasing, ReceiptText } from 'lucide-vue-next'
import type { Comparison, Transaction } from '../api'
import { dateLabel, money, percentage, signed } from '../format'

const props = defineProps<{
  comparison: Comparison
  daily: { date: string; total: number }[]
  transactions: Transaction[]
}>()

const spendingDays = computed(() => props.daily.filter((day) => day.total > 0))
const biggestDay = computed(() =>
  spendingDays.value.reduce<(typeof props.daily)[number] | null>(
    (largest, day) => !largest || day.total > largest.total ? day : largest, null,
  ),
)
const expenseCount = computed(() => props.transactions.filter((row) => row.type === 'expense').length)
const incomeSources = computed(() => {
  const sources = new Map<number, { id: number; name: string; amount: number; count: number }>()
  for (const row of props.transactions) {
    if (row.type !== 'income') continue
    const entry = sources.get(row.category_id) ?? { id: row.category_id, name: row.category, amount: 0, count: 0 }
    entry.amount += row.amount
    entry.count++
    sources.set(row.category_id, entry)
  }
  const sorted = [...sources.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
  const totalIncome = sorted.reduce((total, source) => total + source.amount, 0)
  return sorted.map((source) => ({ ...source, share: source.amount / totalIncome * 100 }))
})

const changes = computed(() =>
  [...props.comparison.categories].sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference)),
)
</script>

<template>
  <section class="monthly-insights" aria-labelledby="insights-heading">
    <div class="insights-heading"><h2 id="insights-heading">Monthly insights</h2></div>
    <div class="insight-metrics">
      <article class="panel insight-stat">
        <ReceiptText :size="19" aria-hidden="true" />
        <div><h3>Expense entries</h3><strong>{{ expenseCount }}</strong></div>
      </article>
      <article class="panel insight-stat">
        <ChartNoAxesColumnIncreasing :size="19" aria-hidden="true" />
        <div>
          <h3>Average per spending day</h3>
          <strong>{{ spendingDays.length ? money(comparison.current.expenses / spendingDays.length) : '—' }}</strong>
          <small v-if="spendingDays.length">{{ spendingDays.length }} {{ spendingDays.length === 1 ? 'day' : 'days' }} with expenses</small>
        </div>
      </article>
      <article class="panel insight-stat">
        <CalendarDays :size="19" aria-hidden="true" />
        <div>
          <h3>Highest-spend day</h3>
          <strong>{{ biggestDay ? money(biggestDay.total) : '—' }}</strong>
          <small v-if="biggestDay">{{ dateLabel(biggestDay.date) }}</small>
        </div>
      </article>
    </div>
    <div class="chart-grid insight-panels">
      <section class="panel">
        <div class="panel-heading"><h2>What changed?</h2><span>vs previous month</span></div>
        <div v-if="changes.length && comparison.previous" class="table-scroll">
          <table class="activity comparison-table">
            <thead><tr><th scope="col">Category</th><th scope="col">This month</th><th scope="col">Change</th></tr></thead>
            <tbody>
              <tr v-for="row in changes" :key="row.category_id">
                <td><strong>{{ row.category }}</strong></td>
                <td>{{ money(row.current) }}<small>Was {{ money(row.previous) }}</small></td>
                <td :class="{ 'spend-up': row.difference > 0, positive: row.difference < 0 }">
                  {{ signed(row.difference, money) }}
                  <small v-if="row.percent_change !== null">{{ signed(row.percent_change, percentage) }}</small>
                  <small v-else>New spending</small>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="empty">No spending to compare.</p>
      </section>
      <section class="panel">
        <div class="panel-heading"><h2>Income sources</h2><ArrowDownLeft :size="19" aria-hidden="true" /></div>
        <ul v-if="incomeSources.length" class="source-list">
          <li v-for="source in incomeSources" :key="source.id">
            <div class="source-row">
              <span><strong>{{ source.name }}</strong><small>{{ source.count }} {{ source.count === 1 ? 'payment' : 'payments' }}</small></span>
              <span><strong>{{ money(source.amount) }}</strong><small>{{ percentage(source.share) }}</small></span>
            </div>
            <div class="source-track" aria-hidden="true"><span :style="{ width: source.share + '%' }"></span></div>
          </li>
        </ul>
        <p v-else class="empty">No income recorded for this month.</p>
      </section>
    </div>
  </section>
</template>
