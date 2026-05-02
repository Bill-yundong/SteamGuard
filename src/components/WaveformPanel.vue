<script setup lang="ts">
import { ref, onMounted, watch, computed } from 'vue'
import { useSteamStore } from '@/stores/steam'
import type { WaveformAnalysisResult } from '@/types'

const store = useSteamStore()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const analysisResult = ref<WaveformAnalysisResult | null>(null)
const waveformData = ref<number[]>([])

let worker: Worker | null = null

const diagnosisText = computed(() => {
  if (!analysisResult.value) return ''
  switch (analysisResult.value.diagnosis) {
    case 'normal': return '运行正常'
    case 'internal_leak': return '内漏故障'
    case 'external_leak': return '外漏故障'
    case 'blocked': return '堵塞故障'
    default: return '状态未知'
  }
})

const diagnosisClass = computed(() => {
  if (!analysisResult.value) return ''
  switch (analysisResult.value.diagnosis) {
    case 'normal': return 'success'
    case 'internal_leak':
    case 'external_leak': return 'danger'
    case 'blocked': return 'warning'
    default: return ''
  }
})

function initWorker() {
  worker = new Worker(
    new URL('@/workers/waveform.worker.ts', import.meta.url),
    { type: 'module' }
  )

  worker.onmessage = (event) => {
    const { type, result, processedData, error } = event.data
    
    if (type === 'analysisResult' && result) {
      analysisResult.value = result
      store.updateTrapAnalysis(result.trapId, result)
    } else if (type === 'processedWaveform' && processedData) {
      drawWaveform(processedData.filtered, processedData.peaks, processedData.valleys)
    } else if (type === 'error') {
      console.error('Worker error:', error)
    }
  }
}

function analyzeTrap() {
  if (!store.selectedTrapId || !worker) return

  const trap = store.selectedTrap
  if (!trap) return

  const data = store.simulateWaveformData(store.selectedTrapId)
  waveformData.value = data

  worker.postMessage({
    type: 'analyze',
    trapId: store.selectedTrapId,
    waveformData: data,
    trapInfo: {
      temperature: trap.temperature,
      pressure: trap.pressure
    }
  })
}

function drawWaveform(filtered: number[], peaks: number[], valleys: number[]) {
  const canvas = canvasRef.value
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const width = canvas.width
  const height = canvas.height

  ctx.fillStyle = '#0a0a15'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = '#333'
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const y = (height / 5) * i
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  if (filtered.length === 0) return

  const minVal = Math.min(...filtered)
  const maxVal = Math.max(...filtered)
  const range = maxVal - minVal || 1

  ctx.strokeStyle = '#42a5f5'
  ctx.lineWidth = 2
  ctx.beginPath()

  for (let i = 0; i < filtered.length; i++) {
    const x = (i / filtered.length) * width
    const y = height - ((filtered[i] - minVal) / range) * (height - 20) - 10

    if (i === 0) {
      ctx.moveTo(x, y)
    } else {
      ctx.lineTo(x, y)
    }
  }
  ctx.stroke()

  ctx.fillStyle = '#ff5722'
  for (const peak of peaks.slice(0, 10)) {
    const x = (peak / filtered.length) * width
    const y = height - ((filtered[peak] - minVal) / range) * (height - 20) - 10
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.fillStyle = '#4caf50'
  for (const valley of valleys.slice(0, 10)) {
    const x = (valley / filtered.length) * width
    const y = height - ((filtered[valley] - minVal) / range) * (height - 20) - 10
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fill()
  }
}

watch(() => store.selectedTrapId, () => {
  if (store.selectedTrapId) {
    analyzeTrap()
  }
})

onMounted(() => {
  initWorker()
  if (store.selectedTrapId) {
    analyzeTrap()
  }
})
</script>

<template>
  <div class="waveform-container">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
      <span style="font-size: 13px; font-weight: 500;">波形分析 - {{ store.selectedTrap?.name }}</span>
      <button class="btn btn-primary" style="padding: 4px 12px; font-size: 12px;" @click="analyzeTrap">
        重新分析
      </button>
    </div>

    <canvas ref="canvasRef" class="waveform-canvas" width="300" height="120"></canvas>

    <div v-if="analysisResult" :class="['diagnosis-card', diagnosisClass]" style="margin-top: 12px;">
      <div class="diagnosis-title">
        诊断结果: {{ diagnosisText }}
        <span style="font-size: 12px; font-weight: normal; opacity: 0.7; margin-left: 8px;">
          置信度: {{ (analysisResult.confidence * 100).toFixed(0) }}%
        </span>
      </div>
      <div class="diagnosis-desc">
        频率: {{ analysisResult.frequency.toFixed(2) }} Hz |
        振幅: {{ (analysisResult.amplitude * 100).toFixed(1) }}% |
        异常评分: {{ (analysisResult.anomalyScore * 100).toFixed(1) }}%
      </div>
    </div>

    <div style="display: flex; gap: 16px; margin-top: 8px; font-size: 11px;">
      <div class="legend-item">
        <div class="legend-color" style="background: #ff5722;"></div>
        <span>峰值</span>
      </div>
      <div class="legend-item">
        <div class="legend-color" style="background: #4caf50;"></div>
        <span>谷值</span>
      </div>
    </div>
  </div>
</template>