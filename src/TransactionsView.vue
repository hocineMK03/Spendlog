<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Select from 'primevue/select'
import MonthPicker from './components/MonthPicker.vue'
import TransactionForm from './components/TransactionForm.vue'
import { api, type Category, type Transaction, type TransactionInput, type TransactionType } from './api'
import { dateLabel, errorMessage, money } from './format'
import { useSpendlog } from './store'

const store = useSpendlog()
const category = ref<number | null>(null)
const type = ref<TransactionType | null>(null)
const types = [{ label: 'Expenses', value: 'expense' }, { label: 'Income', value: 'income' }]
const matchingCategories = computed(() => store.categories.filter((item) => !type.value || item.kind === type.value))
const categoryLabel = (item: Category) => type.value ? item.name : item.name + ' (' + item.kind + ')'
watch(type, () => {
  if (!matchingCategories.value.some(({ id }) => id === category.value)) category.value = null
})
const rows = ref<Transaction[]>([])
const loading = ref(false)
const listError = ref('')
const categoryError = ref('')
const actionError = ref('')
const quickError = ref('')
const notice = ref('')
const pending = ref(false)
const quickKey = ref(0)
const showEditor = ref(false)
const initialType = ref<TransactionType>('expense')
const editing = ref<Transaction | null>(null)
const deleting = ref<Transaction | null>(null)

onMounted(async () => {
  try { await store.loadCategories() } catch (error) { categoryError.value = errorMessage(error) }
})

async function load(signal?: AbortSignal) {
  loading.value = true
  listError.value = ''
  try {
    const transactions = await api.transactions(store.month, {
      category_id: category.value ?? undefined, type: type.value ?? undefined,
    }, signal)
    if (!signal?.aborted) rows.value = transactions
  } catch (error) {
    if (!signal?.aborted) listError.value = errorMessage(error)
  } finally {
    if (!signal?.aborted) loading.value = false
  }
}

const reload = ref(0)
watch([() => store.month, category, type, reload], (_, __, onCleanup) => {
  const abort = new AbortController()
  onCleanup(() => abort.abort())
  void load(abort.signal)
}, { immediate: true })

function openEditor(row: Transaction | null, initial: TransactionType = 'expense') {
  initialType.value = initial
  actionError.value = ''
  editing.value = row
  showEditor.value = true
}

async function save(body: TransactionInput, quick = false) {
  const failure = quick ? quickError : actionError
  const id = quick ? undefined : editing.value?.id
  pending.value = true
  failure.value = ''
  notice.value = ''
  try {
    await api.saveTransaction(body, id)
    store.month = body.date.slice(0, 7)
    if (quick) {
      quickKey.value++
      type.value = null
      category.value = null
    } else {
      showEditor.value = false
    }
    notice.value = id ? 'Transaction updated.' : body.type === 'income' ? 'Income added.' : 'Transaction added.'
    reload.value++
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}

function openDelete(row: Transaction) {
  actionError.value = ''
  deleting.value = row
}

async function remove() {
  if (!deleting.value) return
  pending.value = true
  actionError.value = ''
  notice.value = ''
  try {
    await api.deleteTransaction(deleting.value.id)
    deleting.value = null
    notice.value = 'Transaction deleted.'
    reload.value++
  } catch (error) {
    actionError.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <header class="page-heading">
    <div><h1>Transactions</h1><p>Log expenses and track your income.</p></div>
    <div class="page-actions">
      <Button outlined :disabled="!store.categories.length" @click="openEditor(null, 'income')">Add income</Button>
      <Button :disabled="!store.categories.length" @click="openEditor(null)"><Plus :size="18" /> New transaction</Button>
    </div>
  </header>
  <p v-if="categoryError" class="form-error" role="alert">{{ categoryError }}</p>
  <p v-if="notice" class="notice" role="status">{{ notice }}</p>

  <section class="panel quick-panel" aria-labelledby="quick-title">
    <div class="panel-heading"><h2 id="quick-title">Quick add expense</h2></div>
    <TransactionForm :key="quickKey" quick :categories="store.categories" :busy="pending" :error="quickError"
      @save="save($event, true)" />
  </section>

  <section class="panel" aria-labelledby="transactions-title">
    <div class="panel-heading"><h2 id="transactions-title">All transactions</h2></div>
    <div class="filters">
      <MonthPicker id="transaction-month" v-model="store.month" />
      <div class="field"><label id="filter-category-label">Category</label>
        <Select v-model="category" aria-labelledby="filter-category-label" :options="matchingCategories" :option-label="categoryLabel"
          option-value="id" placeholder="All categories" show-clear filter />
      </div>
      <div class="field"><label id="filter-type-label">Type</label>
        <Select v-model="type" aria-labelledby="filter-type-label" :options="types" option-label="label"
          option-value="value" placeholder="All types" show-clear />
      </div>
    </div>
    <p v-if="loading" class="empty" role="status">Loading transactions…</p>
    <div v-else-if="listError" class="empty" role="alert">
      <p>{{ listError }}</p><Button label="Try again" text @click="reload++" />
    </div>
    <p v-else-if="!rows.length" class="empty">No transactions match these filters.</p>
    <ul v-else class="record-list">
      <li v-for="row in rows" :key="row.id">
        <div class="record-text"><strong>{{ row.note || row.category }}</strong><small>{{ row.category }} · {{ dateLabel(row.date) }}</small></div>
        <strong :class="{ positive: row.type === 'income' }">{{ money(row.type === 'expense' ? -row.amount : row.amount) }}</strong>
        <div class="row-actions">
          <Button text rounded severity="secondary" :aria-label="'Edit ' + (row.note || row.category)" @click="openEditor(row)"><Pencil :size="17" /></Button>
          <Button text rounded severity="danger" :aria-label="'Delete ' + (row.note || row.category)" @click="openDelete(row)"><Trash2 :size="17" /></Button>
        </div>
      </li>
    </ul>
  </section>

  <Dialog v-model:visible="showEditor" modal :header="editing ? 'Edit transaction' : initialType === 'income' ? 'Record income' : 'New transaction'"
    :closable="!pending" :close-on-escape="!pending" class="form-dialog">
    <TransactionForm :initial="editing" :initial-type="initialType" :categories="store.categories" :busy="pending" :error="actionError" @save="save($event)" />
  </Dialog>
  <Dialog :visible="deleting !== null" modal header="Delete transaction?" :closable="!pending"
    :close-on-escape="!pending" class="form-dialog" @update:visible="(visible) => { if (!visible) deleting = null }">
    <p v-if="deleting">{{ deleting.note || deleting.category }} · {{ money(deleting.amount) }}</p>
    <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
    <template #footer>
      <Button label="Cancel" text :disabled="pending" @click="deleting = null" />
      <Button label="Delete transaction" severity="danger" :loading="pending" @click="remove" />
    </template>
  </Dialog>
</template>

