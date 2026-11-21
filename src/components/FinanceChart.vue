<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { Chart, ArcElement, BarController, BarElement, CategoryScale, DoughnutController,
  Filler, LineController, LineElement, LinearScale, PointElement, Tooltip, Legend } from 'chart.js'
import type { ChartData, ChartOptions } from 'chart.js'

Chart.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController,
  Filler, LineController, LineElement, LinearScale, PointElement, Tooltip, Legend)

type Kind = 'bar' | 'line' | 'doughnut'
const props = defineProps<{ type: Kind; data: ChartData<Kind, number[], string>; options: ChartOptions<Kind>; label: string }>()
const canvas = ref<HTMLCanvasElement | null>(null)

watchEffect((onCleanup) => {
  if (!canvas.value) return
  const chart = new Chart<Kind, number[], string>(canvas.value, {
    type: props.type,
    data: { labels: [...(props.data.labels ?? [])], datasets: props.data.datasets.map((dataset) => ({ ...dataset, data: [...dataset.data] })) },
    options: { responsive: true, maintainAspectRatio: false, ...props.options },
  })
  onCleanup(() => chart.destroy())
})
</script>

<template><div class="chart"><canvas ref="canvas" role="img" :aria-label="label">{{ label }}</canvas></div></template>

