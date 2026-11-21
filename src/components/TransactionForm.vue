<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import type { Category, Transaction, TransactionInput, TransactionType } from '../api'
import { errorMessage, minorUnits, today } from '../format'

const props = defineProps<{ categories: Category[]; initial?: Transaction | null; initialType?: TransactionType; quick?: boolean; busy: boolean; error?: string }>()
const emit = defineEmits<{ save: [body: TransactionInput] }>()
const id = useId()
const amount = ref(props.initial ? props.initial.amount / 100 : null)
const date = ref(props.initial?.date ?? today())
const category = ref<number | null>(props.initial?.category_id ?? null)
const type = ref<TransactionType>(props.initial?.type ?? props.initialType ?? 'expense')
const available = computed(() => props.categories.filter((item) => item.kind === type.value))
watch(available, (options) => {
  if (!options.some(({ id }) => id === category.value)) category.value = null
})
const note = ref(props.initial?.note ?? '')
const error = ref('')
const types = [{ label: 'Expense', value: 'expense' }, { label: 'Income', value: 'income' }]

function submit() {
  error.value = ''
  try {
    const minor = minorUnits(amount.value)
    if (minor < 1) throw new Error('Enter an amount greater than zero.')
    if (category.value === null || !available.value.some(({ id }) => id === category.value)) throw new Error('Choose a matching category.')
    if (!date.value) throw new Error('Choose a date.')
    emit('save', { amount: minor, category_id: category.value, date: date.value, type: type.value, note: note.value })
  } catch (failure) {
    error.value = errorMessage(failure)
  }
}
</script>

<template>
  <form :class="['entry-form', { 'quick-form': quick }]" @submit.prevent="submit">
    <div v-if="!quick" class="field">
      <label :id="id + '-type-label'">Type</label>
      <Select v-model="type" :aria-labelledby="id + '-type-label'" :options="types" option-label="label" option-value="value" />
    </div>
    <div class="field">
      <label :for="id + '-amount'">Amount (DZD)</label>
      <InputNumber v-model="amount" :input-id="id + '-amount'" inputmode="decimal" :min="0"
        :min-fraction-digits="0" :max-fraction-digits="2" :use-grouping="false" placeholder="0.00" />
    </div>
    <div class="field">
      <label :id="id + '-category-label'">Category</label>
      <Select v-model="category" :aria-labelledby="id + '-category-label'" :options="available" option-label="name" option-value="id"
        placeholder="Choose category" filter />
      <p v-if="!available.length" class="muted field-note">
        Add an {{ type }} category in <a href="#settings">Settings</a> to continue.
      </p>
    </div>
    <div class="field">
      <label :for="id + '-date'">Date</label>
      <InputText v-model="date" :id="id + '-date'" type="date" required />
    </div>
    <div class="field">
      <label :for="id + '-note'">Note <small>(optional)</small></label>
      <InputText v-model="note" :id="id + '-note'" maxlength="500" placeholder="What was it for?" />
    </div>
    <p v-if="error || props.error" class="form-error" role="alert">{{ error || props.error }}</p>
    <Button type="submit" :loading="busy" :disabled="!available.length"
      :label="quick ? 'Add expense' : initial ? 'Save changes' : type === 'income' ? 'Add income' : 'Add transaction'" />
  </form>
</template>

