<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { LayoutGrid, Moon, Sun, Wallet } from 'lucide-vue-next'
import Button from 'primevue/button'
import DashboardView from './DashboardView.vue'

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
        <a href="#dashboard" aria-current="page"><LayoutGrid :size="19" />Dashboard</a>
      </nav>
    </aside>
    <main class="workspace">
      <div class="topbar">
        <span class="mobile-brand"><span class="brand-icon"><Wallet :size="18" /></span>Spendlog</span>
        <Button rounded text severity="secondary" :aria-label="dark ? 'Use light mode' : 'Use dark mode'" @click="dark = !dark">
          <Sun v-if="dark" :size="20" /><Moon v-else :size="20" />
        </Button>
      </div>
      <DashboardView :dark="dark" />
    </main>
  </div>
</template>
