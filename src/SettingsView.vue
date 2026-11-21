<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tag from 'primevue/tag'
import Textarea from 'primevue/textarea'
import DataTransfer from './components/DataTransfer.vue'
import OpeningBalanceForm from './components/OpeningBalanceForm.vue'
import { api, type Account, type Category, type CategoryType } from './api'
import { errorMessage } from './format'
import { useSpendlog } from './store'

const store = useSpendlog()
const account = ref<Account | null>(null)
const actionError = ref('')
const loadError = ref('')
const loading = ref(true)
const pending = ref(false)
const notice = ref('')
const showEditor = ref(false)
const editing = ref<Category | null>(null)
const deleting = ref<Category | null>(null)
const name = ref('')
const description = ref('')
const type = ref<CategoryType>('want')
const options = [
  { value: 'need', label: 'Need' }, { value: 'want', label: 'Want' }, { value: 'saving', label: 'Saving' },
]
const labels = { need: 'Need', want: 'Want', saving: 'Saving' }
const severities = { need: 'success', want: 'warn', saving: 'info' } as const

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [currentAccount] = await Promise.all([api.account(), store.loadCategories()])
    account.value = currentAccount
  } catch (error) {
    loadError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

onMounted(load)

function openEditor(category: Category | null) {
  actionError.value = ''
  editing.value = category
  name.value = category?.name ?? ''
  description.value = category?.description ?? ''
  type.value = category?.type ?? 'want'
  showEditor.value = true
}

async function saveCategory() {
  pending.value = true
  actionError.value = ''
  notice.value = ''
  try {
    if (!name.value.trim()) throw new Error('Enter a category name.')
    const category = await api.saveCategory({ name: name.value, description: description.value, type: type.value }, editing.value?.id)
    store.categories = [...store.categories.filter(({ id }) => id !== category.id), category]
      .sort((a, b) => a.name.localeCompare(b.name))
    notice.value = editing.value ? 'Category updated.' : 'Category added.'
    showEditor.value = false
  } catch (error) {
    actionError.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}

function openDelete(category: Category) {
  actionError.value = ''
  deleting.value = category
}

async function removeCategory() {
  if (!deleting.value) return
  const id = deleting.value.id
  pending.value = true
  actionError.value = ''
  notice.value = ''
  try {
    await api.deleteCategory(id)
    store.categories = store.categories.filter((category) => category.id !== id)
    deleting.value = null
    notice.value = 'Category deleted.'
  } catch (error) {
    actionError.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <header class="page-heading"><div><h1>Settings</h1><p>Manage your opening balance and spending categories.</p></div></header>
  <p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <div v-if="loading" class="panel empty" role="status">Loading settings…</div>
  <div v-else-if="loadError" class="panel empty" role="alert">
    <p>{{ loadError }}</p><Button label="Try again" outlined @click="load" />
  </div>
  <div v-else class="settings-grid">
    <OpeningBalanceForm v-if="account" :account="account" />

    <section class="panel" aria-labelledby="categories-title">
      <div class="panel-heading"><h2 id="categories-title">Categories</h2>
        <Button outlined @click="openEditor(null)"><Plus :size="17" /> Add category</Button>
      </div>
      <p v-if="!store.categories.length" class="empty">No categories yet. Add one to start recording expenses.</p>
      <ul v-else class="record-list">
        <li v-for="category in store.categories" :key="category.id">
          <div class="record-text"><strong>{{ category.name }}</strong><small v-if="category.description">{{ category.description }}</small></div>
          <Tag :severity="severities[category.type]" :value="labels[category.type]" rounded />
          <div class="row-actions">
            <Button text rounded severity="secondary" :aria-label="'Edit ' + category.name" @click="openEditor(category)"><Pencil :size="17" /></Button>
            <Button text rounded severity="danger" :aria-label="'Delete ' + category.name" @click="openDelete(category)"><Trash2 :size="17" /></Button>
          </div>
        </li>
      </ul>
    </section>
  </div>

  <DataTransfer @imported="load" />

  <Dialog v-model:visible="showEditor" modal :header="editing ? 'Edit category' : 'Add category'"
    :closable="!pending" :close-on-escape="!pending" class="form-dialog">
    <form class="entry-form" @submit.prevent="saveCategory">
      <div class="field"><label for="category-name">Name</label>
        <InputText v-model="name" id="category-name" maxlength="80" required /></div>
      <div class="field"><label for="category-description">Description <small>(optional)</small></label>
        <Textarea v-model="description" id="category-description" maxlength="300" rows="3" /></div>
      <div class="field"><label id="category-type-label">Budget type</label>
        <Select v-model="type" aria-labelledby="category-type-label" :options="options" option-label="label" option-value="value" /></div>
      <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
      <Button type="submit" :label="editing ? 'Save changes' : 'Add category'" :loading="pending" />
    </form>
  </Dialog>
  <Dialog :visible="deleting !== null" modal header="Delete category?" :closable="!pending"
    :close-on-escape="!pending" class="form-dialog" @update:visible="(visible) => { if (!visible) deleting = null }">
    <p v-if="deleting">{{ deleting.name }}</p>
    <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
    <template #footer>
      <Button label="Cancel" text :disabled="pending" @click="deleting = null" />
      <Button label="Delete category" severity="danger" :loading="pending" @click="removeCategory" />
    </template>
  </Dialog>
</template>
