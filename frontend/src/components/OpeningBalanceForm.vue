<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import { api, type Account } from '../api'
import { errorMessage, minorUnits, today } from '../format'

const props = defineProps<{ account: Account }>()
const amount = ref(props.account.opening_balance === null ? null : props.account.opening_balance / 100)
const date = ref(props.account.opening_date ?? today())
const busy = ref(false)
const saved = ref(false)
const error = ref('')

async function save() {
  busy.value = true
  saved.value = false
  error.value = ''
  try {
    const result = await api.saveOpeningBalance({
      opening_balance: minorUnits(amount.value, true),
      opening_date: date.value,
    })
    amount.value = result.opening_balance / 100
    date.value = result.opening_date
    saved.value = true
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel" aria-labelledby="opening-balance-title">
    <div class="panel-heading"><h2 id="opening-balance-title">Opening balance</h2></div>
    <p class="muted field-note">Enter how much you had at the start of the selected date. Spendlog applies recorded transactions from that date onward.</p>
    <form class="entry-form" @submit.prevent="save">
      <div class="field">
        <label for="opening-amount">Amount (DZD)</label>
        <InputNumber v-model="amount" input-id="opening-amount" inputmode="decimal" :max-fraction-digits="2" />
      </div>
      <div class="field">
        <label for="opening-date">Start date</label>
        <InputText v-model="date" id="opening-date" type="date" :max="today()" required />
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <p v-if="saved" class="notice" role="status">Opening balance saved.</p>
      <Button type="submit" label="Save opening balance" :loading="busy" />
    </form>
  </section>
</template>
