<script setup lang="ts">
import { useSteamStore } from '@/stores/steam'

const store = useSteamStore()

function getStatusClass(status: string): string {
  return status === 'normal' ? 'normal' : status === 'leaking' ? 'leaking' : status === 'blocked' ? 'blocked' : ''
}

function selectTrap(trapId: string) {
  store.selectTrap(trapId)
}
</script>

<template>
  <aside class="sidebar">
    <h2>疏水阀状态监控</h2>
    
    <div
      v-for="trap in store.steamTraps"
      :key="trap.id"
      :class="['trap-item', { selected: store.selectedTrapId === trap.id }]"
      @click="selectTrap(trap.id)"
    >
      <div class="trap-header">
        <span class="trap-name">{{ trap.name }}</span>
        <span :class="['trap-status', getStatusClass(trap.status)]">
          {{ trap.status === 'normal' ? '正常' : trap.status === 'leaking' ? '泄漏' : trap.status === 'blocked' ? '堵塞' : '未知' }}
        </span>
      </div>
      <div class="trap-metrics">
        <div class="metric">
          <span class="metric-label">温度</span>
          <span class="metric-value">{{ trap.temperature }}°C</span>
        </div>
        <div class="metric">
          <span class="metric-label">压力</span>
          <span class="metric-value">{{ trap.pressure }} bar</span>
        </div>
        <div class="metric">
          <span class="metric-label">效率</span>
          <span class="metric-value">{{ (trap.efficiency * 100).toFixed(0) }}%</span>
        </div>
        <div class="metric">
          <span class="metric-label">位置</span>
          <span class="metric-value">{{ trap.location }}</span>
        </div>
      </div>
    </div>

    <div style="margin-top: 24px; padding: 12px; background: rgba(255,255,255,0.05); border-radius: 8px;">
      <div style="font-size: 12px; opacity: 0.7; margin-bottom: 8px;">统计信息</div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 13px;">
        <div>
          <span style="color: var(--success-color);">● 正常: {{ store.trapCountByStatus.normal }}</span>
        </div>
        <div>
          <span style="color: var(--danger-color);">● 泄漏: {{ store.trapCountByStatus.leaking }}</span>
        </div>
        <div>
          <span style="color: var(--warning-color);">● 堵塞: {{ store.trapCountByStatus.blocked }}</span>
        </div>
        <div>
          <span style="color: var(--text-secondary);">● 总计: {{ store.steamTraps.length }}</span>
        </div>
      </div>
    </div>
  </aside>
</template>