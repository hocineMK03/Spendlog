<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import Button from 'primevue/button'
import { api, type ImportPreview, type ImportResult, type OpeningBalance } from '../api'
import { errorMessage, money } from '../format'

const emit = defineEmits<{ imported: [] }>()
const fileName = ref('')
const data = shallowRef<unknown>()
const preview = ref<ImportPreview | null>(null)
const choice = ref<'local' | 'imported' | null>(null)
const busy = ref(false)
const error = ref('')
const result = ref<ImportResult | null>(null)

async function refreshPreview() {
  busy.value = true
  error.value = ''
  preview.value = null
  choice.value = null
  try {
    preview.value = await api.previewImport(data.value)
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

async function pickFile(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  preview.value = null
  result.value = null
  data.value = undefined
  error.value = ''
  fileName.value = file.name
  if (file.size > 10 * 1024 * 1024) {
    error.value = 'Choose a Spendlog export under 10 MB.'
    return
  }
  try {
    data.value = JSON.parse(await file.text()) as unknown
  } catch {
    error.value = 'Choose a valid Spendlog JSON export.'
    return
  }
  await refreshPreview()
}

async function apply() {
  if (!preview.value) return
  busy.value = true
  error.value = ''
  try {
    result.value = await api.importData(data.value, preview.value.revision, choice.value ?? undefined)
    preview.value = null
    data.value = undefined
    fileName.value = ''
    emit('imported')
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

function describe(balance: OpeningBalance | null) {
  return balance ? money(balance.opening_balance) + ' on ' + balance.opening_date : 'No opening balance'
}
</script>

<template>
  <section class="panel data-transfer" aria-labelledby="data-transfer-title">
    <div class="panel-heading"><h2 id="data-transfer-title">Export and import</h2></div>
    <p class="muted field-note">Move your transactions, categories, opening balance, and savings goals to another laptop.</p>
    <a class="data-export" href="/api/data/export" download>Download export</a>

    <div class="field import-file">
      <label for="spendlog-import-file">Choose an export to preview</label>
      <input id="spendlog-import-file" type="file" accept=".json,application/json" :disabled="busy" @change="pickFile">
    </div>
    <p v-if="busy" class="muted field-note" role="status">Working on {{ fileName }}…</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <div v-if="result" class="notice" role="status">
      Imported transactions: {{ result.imported_transactions }}.
      <span v-if="result.imported_goals"> Savings goals imported: {{ result.imported_goals }}.</span>
      Backup saved in <code>backups/{{ result.backup }}</code> next to your database.
    </div>

    <div v-if="preview" class="import-preview">
      <h3>Import preview</h3>
      <p><strong>{{ fileName }}</strong> contains {{ preview.imported_transactions }} transactions.</p>
      <p>
        Matching dates: {{ preview.replaced_dates.length }}.
        Local transactions to replace: {{ preview.replaced_transactions }}.
        Transactions on other dates will stay.
      </p>
      <details v-if="preview.replaced_dates.length">
        <summary>Show matching dates</summary>
        <ul><li v-for="date in preview.replaced_dates" :key="date">{{ date }}</li></ul>
      </details>
      <p v-if="preview.imported_goals">Savings goals in file: {{ preview.imported_goals }}. Their entries will be merged with your existing goal history.</p>
      <p>Categories with matching names and transaction types will use the details from the file. Spendlog saves a backup before importing.</p>
      <fieldset v-if="preview.opening_balance_conflict" class="balance-choice" :disabled="busy">
        <legend>Which opening balance should Spendlog keep?</legend>
        <label><input v-model="choice" type="radio" value="local"> Local · {{ describe(preview.local_account) }}</label>
        <label><input v-model="choice" type="radio" value="imported"> From file · {{ describe(preview.imported_account) }}</label>
      </fieldset>
      <div class="page-actions">
        <Button label="Import and replace matching dates" :loading="busy"
          :disabled="busy || !!error || (preview.opening_balance_conflict && !choice)" @click="apply" />
        <Button v-if="error" label="Preview again" outlined :disabled="busy" @click="refreshPreview" />
      </div>
    </div>
  </section>
</template>
