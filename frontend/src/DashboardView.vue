<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Activity, ArrowDownLeft, ArrowUpRight, Coins, Gauge, HeartPulse, Wallet } from 'lucide-vue-next'
import type { ChartData, ChartOptions } from 'chart.js'
import Button from 'primevue/button'
import MonthPicker from './components/MonthPicker.vue'
import ProgressBar from 'primevue/progressbar'
import FinanceChart from './components/FinanceChart.vue'
import ActivityTable from './components/ActivityTable.vue'
import MonthlyInsights from './components/MonthlyInsights.vue'
import { useSpendlog } from './store'
import { dateLabel, money, monthLabel, percentage, signed } from './format'

const props = defineProps<{ dark: boolean }>()
const store = useSpendlog()
watch(() => store.month, (month) => { void store.loadDashboard(month) }, { immediate: true })

const metrics = computed(() => {
  const data = store.dashboard
  if (!data) return []
  const { monthly, compare } = data
  const previous = compare.previous
  return [
    { label: 'Income', value: money(monthly.income), change: previous ? signed(monthly.income - previous.income, money) : '', icon: ArrowDownLeft },
    { label: 'Expenses', value: money(monthly.expenses), change: previous ? signed(monthly.expenses - previous.expenses, money) : '', icon: ArrowUpRight },
    { label: 'Monthly balance', value: money(monthly.balance), change: previous ? signed(monthly.balance - previous.balance, money) : '', icon: Wallet },
    { label: 'Savings rate', value: percentage(monthly.savings_rate), change: previous ? signed(monthly.savings_rate - previous.savings_rate, value => value.toFixed(2) + ' pp') : '', icon: Gauge },
  ]
})
const categories = computed(() => store.dashboard?.monthly.categories ?? [])
const palette = ['#1d9277', '#e4a347', '#597ecc', '#a577d1', '#dc736b', '#6292a5', '#80a54f', '#be8c67']
const donut = computed<ChartData<'doughnut', number[], string>>(() => ({
  labels: categories.value.map((row) => row.category),
  datasets: [{ data: categories.value.map((row) => row.total / 100),
    backgroundColor: categories.value.map((_, i) => palette[i % palette.length]!), borderWidth: 0, hoverOffset: 5 }],
}))
const trend = computed<ChartData<'bar', number[], string>>(() => {
  const history = store.dashboard?.history ?? []
  return {
    labels: history.map((row) => monthLabel(row.month)),
    datasets: [
      { label: 'Income', data: history.map((row) => row.income / 100), backgroundColor: '#1d9277', borderRadius: 5, maxBarThickness: 26 },
      { label: 'Expenses', data: history.map((row) => row.expenses / 100), backgroundColor: '#e4a347', borderRadius: 5, maxBarThickness: 26 },
    ],
  }
})
const spendingView = ref<'daily' | 'cumulative'>('daily')
const daily = computed<ChartData<'line', number[], string>>(() => {
  const days = store.dashboard?.daily ?? []
  let runningTotal = 0
  const values = days.map((row) => {
    runningTotal += row.total
    return (spendingView.value === 'daily' ? row.total : runningTotal) / 100
  })
  return { labels: days.map((row) => String(Number(row.date.slice(-2)))), datasets: [{
    label: spendingView.value === 'daily' ? 'Expenses' : 'Total so far', data: values, borderColor: '#1d9277',
    backgroundColor: '#1d927722', fill: true, tension: 0, pointRadius: 2, pointHoverRadius: 5,
  }] }
})

const compact = new Intl.NumberFormat('en-DZ', { notation: 'compact', maximumFractionDigits: 1 })
const chartColor = computed(() => props.dark ? '#b6c7c0' : '#526761')
const gridColor = computed(() => props.dark ? '#344741' : '#e5ece8')
const axisOptions = computed<ChartOptions<'bar' | 'line' | 'doughnut'>>(() => ({
  interaction: { mode: 'index', intersect: false },
  scales: {
    x: { ticks: { color: chartColor.value, maxTicksLimit: 12 }, grid: { display: false } },
    y: { beginAtZero: true, ticks: { color: chartColor.value, callback: (value) => compact.format(Number(value)) },
      grid: { color: gridColor.value } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (item) => item.dataset.label + ' · ' + money(Number(item.raw) * 100) } },
  },
}))
const donutOptions: ChartOptions<'bar' | 'line' | 'doughnut'> = { cutout: '73%', plugins: {
  legend: { display: false },
  tooltip: { callbacks: { label: (item) => item.label + ' · ' + money(Number(item.raw) * 100) } },
} }
const labels = { need: 'Needs', want: 'Wants', saving: 'Savings' }
const verdict = { good: 'On track', warning: 'Needs attention', bad: 'Off track' }
</script>

<template>
  <header class="page-heading dashboard-heading">
    <div><h1>Dashboard</h1><p>{{ monthLabel(store.month, true) }} overview</p></div>
    <MonthPicker id="dashboard-month" v-model="store.month" />
  </header>
  <div v-if="store.loading" class="panel empty" role="status">Loading your overview…</div>
  <div v-else-if="store.error" class="panel empty" role="alert">
    <p>{{ store.error }}</p><Button label="Try again" outlined @click="store.loadDashboard(store.month)" />
  </div>
  <template v-else-if="store.dashboard">
    <section class="panel account-summary dashboard-account" aria-labelledby="account-title">
      <div>
        <h2 id="account-title"><Wallet :size="19" aria-hidden="true" /> Current account balance</h2>
        <p v-if="store.dashboard.account.balance !== null" class="muted">As of {{ dateLabel(store.dashboard.account.as_of) }}</p>
        <p v-else class="muted">Set your opening balance to track how much money you have.</p>
      </div>
      <strong v-if="store.dashboard.account.balance !== null" class="account-value">{{ money(store.dashboard.account.balance) }}</strong>
      <a v-else class="account-link" href="#settings">Set opening balance</a>
    </section>
    <section class="metric-grid" aria-label="Monthly figures">
      <article v-for="(metric, index) in metrics" :key="metric.label" class="panel metric" :data-metric="index">
        <div class="metric-head"><span>{{ metric.label }}</span><component :is="metric.icon" :size="18" /></div>
        <strong class="metric-value">{{ metric.value }}</strong>
        <small v-if="metric.change">{{ metric.change }} vs last month</small>
      </article>
    </section>

    <section class="health" :data-status="store.dashboard.health.status" aria-labelledby="health-title">
      <div class="health-icon"><HeartPulse :size="26" /></div>
      <div class="health-copy">
        <h2 id="health-title">Financial health · {{ verdict[store.dashboard.health.status] }}</h2>
        <ul><li v-for="reason in store.dashboard.health.reasons" :key="reason">{{ reason }}</li></ul>
      </div>
      <div class="health-score"><strong>{{ store.dashboard.health.score }}</strong><span> / 100</span></div>
    </section>

    <div class="chart-grid">
      <section class="panel">
        <div class="panel-heading"><h2>Spending by category</h2></div>
        <div v-if="categories.length" class="donut-content">
          <div class="donut-wrap">
            <FinanceChart type="doughnut" :data="donut" :options="donutOptions" label="Share of spending by category" />
            <div class="donut-total"><small>Total spent</small><strong>{{ money(store.dashboard.monthly.expenses) }}</strong></div>
          </div>
          <ul class="legend-list">
            <li v-for="(row, index) in categories" :key="row.category_id">
              <span class="legend-dot" :style="{ background: palette[index % palette.length] }"></span>
              <span>{{ row.category }}<small>{{ money(row.total) }}</small></span><strong>{{ percentage(row.percent) }}</strong>
            </li>
          </ul>
        </div>
        <p v-else class="empty">No expenses in this month.</p>
      </section>

      <section class="panel">
        <div class="panel-heading"><h2>Income &amp; expenses</h2><span>Last 6 months</span></div>
        <div class="inline-legend"><span class="legend-dot income-dot"></span>Income <span class="legend-dot expense-dot"></span>Expenses</div>
        <FinanceChart type="bar" :data="trend" :options="axisOptions" label="Income and expenses over six months in DZD" />
      </section>

      <section class="panel">
        <div class="panel-heading spending-chart-heading">
          <h2>Spending over the month</h2>
          <div v-if="store.dashboard.monthly.expenses" class="chart-switch" role="group" aria-label="Spending chart view">
            <button type="button" :aria-pressed="spendingView === 'daily'" @click="spendingView = 'daily'">Daily</button>
            <button type="button" :aria-pressed="spendingView === 'cumulative'" @click="spendingView = 'cumulative'">Cumulative</button>
          </div>
          <Activity v-else :size="19" aria-hidden="true" />
        </div>
        <FinanceChart v-if="store.dashboard.monthly.expenses" type="line" :data="daily" :options="axisOptions" :label="spendingView === 'daily' ? 'Daily spending in DZD' : 'Cumulative spending in DZD'" />
        <p v-else class="empty">Daily spending appears after you add an expense.</p>
      </section>

      <section class="panel">
        <div class="panel-heading"><h2>50 / 30 / 20 budget</h2></div>
        <div v-for="item in store.dashboard.monthly.budget" :key="item.type" class="budget-row" :data-type="item.type">
          <div><strong>{{ labels[item.type] }}</strong><span>{{ percentage(item.actual) }} / {{ item.target }}% target</span></div>
          <ProgressBar :value="Math.max(0, Math.min(100, item.actual))" :show-value="false" :aria-label="labels[item.type] + ' share of income'" />
        </div>
      </section>
    </div>

    <MonthlyInsights :comparison="store.dashboard.compare" :daily="store.dashboard.daily"
      :transactions="store.dashboard.transactions" />
    <div class="chart-grid activity-grid">
      <section class="panel"><div class="panel-heading"><h2>Top expenses</h2><Coins :size="19" /></div>
        <ActivityTable :rows="store.dashboard.top" empty="No expenses in this month." />
      </section>
      <section class="panel"><div class="panel-heading"><h2>Recent transactions</h2></div>
        <ActivityTable :rows="store.dashboard.transactions.slice(0, 5)" empty="No transactions in this month." />
      </section>
    </div>
  </template>
</template>
