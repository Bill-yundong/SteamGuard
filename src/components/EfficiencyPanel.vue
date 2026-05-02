<script setup lang="ts">
import { useSteamStore } from '@/stores/steam'
import WaveformPanel from './WaveformPanel.vue'

const store = useSteamStore()

function getEfficiencyClass(efficiency: number): string {
  if (efficiency >= 85) return 'high'
  if (efficiency >= 70) return 'medium'
  return 'low'
}

function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString('zh-CN')
}

function getLatestRecommendations(): string[] {
  if (store.efficiencyHistory.length === 0) return []
  return store.efficiencyHistory[0].recommendations
}
</script>

<template>
  <aside class="panel">
    <h2>能效监控面板</h2>

    <div class="efficiency-card">
      <div class="efficiency-value">{{ store.overallEfficiency.toFixed(1) }}%</div>
      <div class="efficiency-label">系统整体能效</div>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px;">
      <div style="background: rgba(255,255,255,0.05); padding: 12px; border-radius: 8px;">
        <div style="font-size: 11px; opacity: 0.7;">热损耗</div>
        <div style="font-size: 24px; font-weight: 600; color: var(--warning-color);">
          {{ store.totalHeatLoss.toFixed(1) }} kW
        </div>
      </div>
      <div style="background: rgba(255,255,255,0.05); padding: 12px; border-radius: 8px;">
        <div style="font-size: 11px; opacity: 0.7;">故障疏水阀</div>
        <div style="font-size: 24px; font-weight: 600; color: var(--danger-color);">
          {{ store.trapCountByStatus.leaking + store.trapCountByStatus.blocked }}
        </div>
      </div>
    </div>

    <WaveformPanel v-if="store.selectedTrap" />

    <div v-if="getLatestRecommendations().length > 0" style="margin-top: 16px;">
      <div style="font-size: 13px; font-weight: 500; margin-bottom: 8px;">优化建议</div>
      <div
        v-for="(rec, idx) in getLatestRecommendations()"
        :key="idx"
        style="font-size: 12px; padding: 8px; background: rgba(255,152,0,0.1); border-radius: 4px; margin-bottom: 6px; border-left: 3px solid var(--warning-color);"
      >
        {{ rec }}
      </div>
    </div>

    <div style="margin-top: 16px;">
      <div style="font-size: 13px; font-weight: 500; margin-bottom: 8px;">历史记录</div>
      <div class="history-list">
        <div
          v-for="record in store.efficiencyHistory.slice(0, 10)"
          :key="record.id"
          class="history-item"
        >
          <span class="history-date">{{ formatDate(record.timestamp) }}</span>
          <span :class="['history-efficiency', getEfficiencyClass(record.overallEfficiency)]">
            {{ record.overallEfficiency.toFixed(1) }}%
          </span>
        </div>
      </div>
    </div>
  </aside>
</template>