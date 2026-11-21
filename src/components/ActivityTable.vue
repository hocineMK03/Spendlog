<script setup lang="ts">
import type { Transaction } from '../api'
import { dateLabel, money } from '../format'

defineProps<{ rows: Transaction[]; empty: string }>()
</script>

<template>
  <p v-if="!rows.length" class="empty">{{ empty }}</p>
  <div v-else class="table-scroll">
    <table class="activity">
      <thead><tr><th scope="col">Transaction</th><th scope="col">Date</th><th scope="col">Amount</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td><strong>{{ row.note || row.category }}</strong><small v-if="row.note">{{ row.category }}</small></td>
          <td>{{ dateLabel(row.date) }}</td>
          <td :class="{ positive: row.type === 'income' }">{{ money(row.type === 'expense' ? -row.amount : row.amount) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
