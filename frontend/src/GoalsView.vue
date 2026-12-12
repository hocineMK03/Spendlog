<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Flag, Plus, Target, Trophy } from 'lucide-vue-next'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import { api, type Goal } from './api'
import { dateLabel, errorMessage, minorUnits, money } from './format'

const milestones = [25, 50, 75, 100]
const goals = ref<Goal[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const busy = ref(false)
const celebration = ref('')
const editor = ref<'create' | 'deposit' | 'withdrawal' | 'complete' | null>(null)
const selected = ref<Goal | null>(null)
const name = ref('')
const amount = ref<number | null>(null)
const targetDate = ref('')
const title = computed(() => ({
  create: 'New savings goal', deposit: 'Add money', withdrawal: 'Take money out', complete: 'Mark as achieved',
})[editor.value ?? 'create'])

const balance = (goal: Goal) => Number(goal.entries.reduce((sum, row) => sum + BigInt(row.amount), 0n))
const threshold = (target: number, percent: number) => Number((BigInt(target) * BigInt(percent) + 99n) / 100n)
const cards = computed(() => goals.value.map((goal) => {
  const saved = balance(goal)
  const next = milestones.find((milestone) => saved < threshold(goal.target, milestone))
  return { ...goal, saved, next, percent: Math.min(100, (saved / goal.target) * 100) }
}))

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    goals.value = await api.goals()
  } catch (error) {
    loadError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

function open(action: NonNullable<typeof editor.value>, goal: Goal | null = null) {
  selected.value = goal
  amount.value = null
  name.value = ''
  targetDate.value = ''
  actionError.value = ''
  editor.value = action
}

async function submit() {
  const action = editor.value
  const goal = selected.value
  if (!action || busy.value) return
  busy.value = true
  actionError.value = ''
  celebration.value = ''
  try {
    if (action === 'complete' && goal) {
      await api.achieveGoal(goal.id)
      celebration.value = goal.name + ' achieved!'
    } else {
      const value = minorUnits(amount.value)
      if (value < 1) throw new Error('Enter an amount greater than zero.')
      if (action === 'create') {
        if (!name.value.trim()) throw new Error('Enter a goal name.')
        await api.createGoal({ name: name.value.trim(), target: value, target_date: targetDate.value || null })
      } else if (goal && (action === 'deposit' || action === 'withdrawal')) {
        await api.addGoalEntry(goal.id, { amount: value, kind: action })
        if (action === 'deposit') {
          const saved = balance(goal)
          const reached = [...milestones].reverse().find((step) => {
            const mark = threshold(goal.target, step)
            return saved < mark && saved + value >= mark
          })
          if (reached) celebration.value = reached === 100
            ? goal.name + ' is fully funded!'
            : 'You reached ' + reached + '% of your ' + goal.name + ' goal!'
        }
      }
    }
    editor.value = null
    await load()
  } catch (error) {
    actionError.value = errorMessage(error)
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <header class="page-heading">
    <div><h1>Savings goals</h1><p>Track cash you’ve set aside for the things you want.</p></div>
    <Button @click="open('create')"><Plus :size="18" /> New goal</Button>
  </header>
  <div v-if="celebration" class="goal-celebration" role="status">
    <Trophy :size="22" aria-hidden="true" /><strong>{{ celebration }}</strong>
    <button type="button" aria-label="Dismiss celebration" @click="celebration = ''">×</button>
  </div>
  <p v-if="loading" class="panel empty" role="status">Loading goals…</p>
  <div v-else-if="loadError" class="panel empty" role="alert">
    <p>{{ loadError }}</p><Button label="Try again" outlined @click="load" />
  </div>
  <div v-else-if="!cards.length" class="panel empty">Create a goal and add money when you put cash aside.</div>
  <div v-else class="goal-grid">
    <article v-for="goal in cards" :key="goal.id" class="panel goal-card">
      <div class="goal-header">
        <div class="goal-symbol"><Trophy v-if="goal.achieved" :size="22" /><Target v-else :size="22" /></div>
        <div class="goal-title"><h2>{{ goal.name }}</h2><p v-if="goal.target_date">Target date {{ goal.target_date }}</p></div>
        <span v-if="goal.achieved || !goal.next" class="goal-badge">{{ goal.achieved ? 'Achieved' : 'Fully funded' }}</span>
      </div>
      <div class="goal-amount"><strong>{{ money(goal.saved) }}</strong><span>of {{ money(goal.target) }}</span></div>
      <div class="goal-track" role="progressbar" :aria-label="goal.name + ' savings progress'" :aria-valuenow="Math.floor(goal.percent)">
        <div class="goal-fill" :style="{ width: goal.percent + '%' }"></div>
        <span v-for="step in milestones.slice(0, 3)" :key="step" class="goal-mark" :style="{ left: step + '%' }"></span>
      </div>
      <div class="goal-steps" aria-label="Milestones">
        <span v-for="step in milestones" :key="step" :class="{ reached: goal.saved >= threshold(goal.target, step) }">
          <Flag :size="13" aria-hidden="true" /> {{ step }}%
        </span>
      </div>
      <p v-if="goal.next" class="goal-next"><strong>{{ money(threshold(goal.target, goal.next) - goal.saved) }}</strong> to your {{ goal.next }}% milestone</p>
      <p v-if="goal.saved < goal.target" class="muted">{{ money(goal.target - goal.saved) }} left to reach your goal</p>
      <div v-if="!goal.achieved" class="page-actions goal-actions">
        <Button label="Add money" size="small" @click="open('deposit', goal)" />
        <Button label="Take money out" size="small" text :disabled="goal.saved === 0" @click="open('withdrawal', goal)" />
        <Button v-if="!goal.next" label="Mark as achieved" size="small" outlined @click="open('complete', goal)" />
      </div>
      <details v-if="goal.entries.length" class="goal-history">
        <summary>Cash history ({{ goal.entries.length }})</summary>
        <ul>
          <li v-for="row in goal.entries" :key="row.id">
            <span>{{ row.amount > 0 ? 'Added' : 'Taken out' }} · {{ dateLabel(row.date) }}</span>
            <strong :class="{ positive: row.amount > 0 }">{{ row.amount > 0 ? '+' : '' }}{{ money(row.amount) }}</strong>
          </li>
        </ul>
      </details>
    </article>
  </div>

  <Dialog :visible="editor !== null" modal :header="title" class="form-dialog" :closable="!busy"
    :close-on-escape="!busy" @update:visible="(visible) => { if (!visible && !busy) editor = null }">
    <form class="entry-form" @submit.prevent="submit">
      <p v-if="selected" class="muted">{{ selected.name }}</p>
      <div v-if="editor === 'create'" class="field">
        <label for="goal-name">Goal name</label><InputText id="goal-name" v-model="name" maxlength="80" required />
      </div>
      <div v-if="editor !== 'complete'" class="field">
        <label for="goal-amount">{{ editor === 'create' ? 'Target amount (DZD)' : 'Amount (DZD)' }}</label>
        <InputNumber v-model="amount" input-id="goal-amount" inputmode="decimal" :min="0" :max-fraction-digits="2" />
      </div>
      <div v-if="editor === 'create'" class="field">
        <label for="goal-date">Target date <small>(optional)</small></label><InputText id="goal-date" v-model="targetDate" type="date" />
      </div>
      <p v-if="editor === 'complete'">Your goal and savings history will stay visible.</p>
      <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
      <Button type="submit" :label="editor === 'create' ? 'Create goal' : title" :loading="busy" />
    </form>
  </Dialog>
</template>
