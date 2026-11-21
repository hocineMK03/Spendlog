<script setup lang="ts">
import { computed } from 'vue'
import DatePicker from 'primevue/datepicker'
import { today } from '../format'

const props = defineProps<{ id: string }>()
const month = defineModel<string>({ required: true })
const value = computed({
  get: () => new Date(month.value + '-01T00:00:00'),
  set: (date: Date | Date[] | (Date | null)[] | null | undefined) => {
    if (date instanceof Date) month.value = today(date).slice(0, 7)
  },
})
</script>

<template>
  <div class="month-control">
    <label :for="props.id">Month</label>
    <DatePicker v-model="value" :input-id="props.id" view="month" date-format="M yy" show-icon :manual-input="false" />
  </div>
</template>
