<script setup lang="ts">
import { onMounted, computed } from 'vue'
import { useSteamStore } from './stores/steam'
import PipelineCanvas from './components/PipelineCanvas.vue'
import TrapSidebar from './components/TrapSidebar.vue'
import EfficiencyPanel from './components/EfficiencyPanel.vue'

const store = useSteamStore()

const systemStatusText = computed(() => {
  switch (store.systemStatus) {
    case 'normal': return '系统运行正常'
    case 'warning': return '存在警告'
    case 'critical': return '紧急告警'
    default: return '未知状态'
  }
})

const statusClass = computed(() => {
  return store.systemStatus === 'critical' ? 'danger' : store.systemStatus === 'warning' ? 'warning' : ''
})

onMounted(async () => {
  await store.initDatabase()
  store.saveEfficiencySnapshot()
})
</script>

<template>
  <div class="dashboard">
    <header class="header">
      <h1>🌡️ SteamGuard 工业蒸汽系统热力学循环监测平台</h1>
      <div class="status-indicator">
        <span :class="['status-dot', statusClass]"></span>
        <span>{{ systemStatusText }}</span>
        <span style="margin-left: 16px; opacity: 0.7;">能效: {{ store.overallEfficiency.toFixed(1) }}%</span>
      </div>
    </header>

    <TrapSidebar />

    <PipelineCanvas />

    <EfficiencyPanel />
  </div>
</template>