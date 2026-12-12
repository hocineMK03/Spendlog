<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { LayoutGrid, Moon, ReceiptText, Settings, Sun, Target, Wallet } from 'lucide-vue-next'
import Button from 'primevue/button'
const DashboardView = defineAsyncComponent(() => import('./DashboardView.vue'))
const TransactionsView = defineAsyncComponent(() => import('./TransactionsView.vue'))
const GoalsView = defineAsyncComponent(() => import('./GoalsView.vue'))
const SettingsView = defineAsyncComponent(() => import('./SettingsView.vue'))
const hash = ref(location.hash)
const page = computed(() => hash.value === '#transactions' ? 'transactions' : hash.value === '#settings' ? 'settings' : hash.value === '#goals' ? 'goals' : 'dashboard')
function navigate() { hash.value = location.hash; window.scrollTo(0, 0) }
onMounted(() => window.addEventListener('hashchange', navigate))
onUnmounted(() => window.removeEventListener('hashchange', navigate))

const saved = localStorage.getItem('spendlog-theme')
const dark = ref(saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)

watchEffect(() => {
  document.documentElement.classList.toggle('dark', dark.value)
  localStorage.setItem('spendlog-theme', dark.value ? 'dark' : 'light')
})
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <a class="brand" href="#dashboard"><span class="brand-icon"><Wallet :size="21" /></span>Spendlog</a>
      <nav class="navigation" aria-label="Main navigation">
        <a href="#dashboard" v-bind:aria-current="page === 'dashboard' ? 'page' : undefined"><LayoutGrid :size="19" />Dashboard</a>
      <a href="#transactions" :aria-current="page === 'transactions' ? 'page' : undefined"><ReceiptText :size="19" />Transactions</a>
        <a href="#goals" :aria-current="page === 'goals' ? 'page' : undefined"><Target :size="19" />Goals</a>
        <a href="#settings" :aria-current="page === 'settings' ? 'page' : undefined"><Settings :size="19" />Settings</a></nav>
    </aside>
    <main class="workspace">
      <div class="topbar">
        <span class="mobile-brand"><span class="brand-icon"><Wallet :size="18" /></span>Spendlog</span>
        <Button rounded text severity="secondary" :aria-label="dark ? 'Use light mode' : 'Use dark mode'" @click="dark = !dark">
          <Sun v-if="dark" :size="20" /><Moon v-else :size="20" />
        </Button>
      </div>
      <TransactionsView v-if="page === 'transactions'" /><SettingsView v-else-if="page === 'settings'" /><GoalsView v-else-if="page === 'goals'" /><DashboardView v-else :dark="dark" />
    </main>
  </div>
</template>


