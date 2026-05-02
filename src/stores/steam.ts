import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { SteamTrap, PipelineNode, PipelineSegment, WaveformAnalysisResult, EnergyEfficiencyRecord } from '@/types'
import { db } from '@/db'

export const useSteamStore = defineStore('steam', () => {
  const steamTraps = ref<SteamTrap[]>([])
  const selectedTrapId = ref<string | null>(null)
  const pipelineNodes = ref<PipelineNode[]>([])
  const pipelineSegments = ref<PipelineSegment[]>([])
  const analysisResults = ref<Map<string, WaveformAnalysisResult>>(new Map())
  const efficiencyHistory = ref<EnergyEfficiencyRecord[]>([])
  const overallEfficiency = ref(0)
  const isLoading = ref(false)
  const systemStatus = ref<'normal' | 'warning' | 'critical'>('normal')

  const selectedTrap = computed(() => {
    return steamTraps.value.find(t => t.id === selectedTrapId.value) || null
  })

  const trapCountByStatus = computed(() => {
    const counts = { normal: 0, leaking: 0, blocked: 0, unknown: 0 }
    steamTraps.value.forEach(trap => {
      counts[trap.status]++
    })
    return counts
  })

  const totalHeatLoss = computed(() => {
    return pipelineSegments.value.reduce((sum, seg) => sum + seg.heatLoss, 0)
  })

  async function initDatabase() {
    try {
      await db.init()
      const traps = await db.getSteamTraps()
      if (traps.length > 0) {
        steamTraps.value = traps
      } else {
        initializeMockData()
      }
      efficiencyHistory.value = await db.getEfficiencyHistory(50)
    } catch (error) {
      console.error('Failed to initialize database:', error)
      initializeMockData()
    }
  }

  function initializeMockData() {
    steamTraps.value = [
      {
        id: 'trap-001',
        name: '疏水阀 A1',
        location: '主管道分支1',
        status: 'normal',
        temperature: 165,
        pressure: 8.5,
        lastInspection: new Date('2026-04-15'),
        efficiency: 0.95,
        waveformData: null
      },
      {
        id: 'trap-002',
        name: '疏水阀 A2',
        location: '主管道分支2',
        status: 'leaking',
        temperature: 142,
        pressure: 6.2,
        lastInspection: new Date('2026-03-20'),
        efficiency: 0.62,
        waveformData: null
      },
      {
        id: 'trap-003',
        name: '疏水阀 B1',
        location: '副管道分支1',
        status: 'normal',
        temperature: 158,
        pressure: 7.8,
        lastInspection: new Date('2026-04-28'),
        efficiency: 0.91,
        waveformData: null
      },
      {
        id: 'trap-004',
        name: '疏水阀 B2',
        location: '副管道分支2',
        status: 'blocked',
        temperature: 89,
        pressure: 3.1,
        lastInspection: new Date('2026-02-10'),
        efficiency: 0.15,
        waveformData: null
      },
      {
        id: 'trap-005',
        name: '疏水阀 C1',
        location: '工艺线入口',
        status: 'normal',
        temperature: 172,
        pressure: 9.2,
        lastInspection: new Date('2026-05-01'),
        efficiency: 0.98,
        waveformData: null
      }
    ]

    pipelineNodes.value = [
      { id: 'node-1', name: '蒸汽源', x: 0, y: 0, z: 0, temperature: 180, pressure: 10, steamFlow: 100, type: 'source' },
      { id: 'node-2', name: '分汽缸', x: 100, y: 20, z: 0, temperature: 175, pressure: 9.5, steamFlow: 80, type: 'junction' },
      { id: 'node-3', name: '工艺A入口', x: 200, y: 50, z: 10, temperature: 168, pressure: 8.5, steamFlow: 40, type: 'consumer' },
      { id: 'node-4', name: '工艺B入口', x: 200, y: -30, z: 10, temperature: 160, pressure: 7.8, steamFlow: 35, type: 'consumer' },
      { id: 'node-5', name: '工艺C入口', x: 300, y: 10, z: 20, temperature: 172, pressure: 9.2, steamFlow: 25, type: 'consumer' }
    ]

    pipelineSegments.value = [
      { id: 'seg-1', from: 'node-1', to: 'node-2', diameter: 200, length: 50, insulation: 0.85, heatLoss: 2.5, temperature: [180, 178, 175] },
      { id: 'seg-2', from: 'node-2', to: 'node-3', diameter: 150, length: 80, insulation: 0.80, heatLoss: 4.2, temperature: [175, 172, 168] },
      { id: 'seg-3', from: 'node-2', to: 'node-4', diameter: 150, length: 70, insulation: 0.75, heatLoss: 5.8, temperature: [175, 168, 160] },
      { id: 'seg-4', from: 'node-3', to: 'node-5', diameter: 100, length: 60, insulation: 0.82, heatLoss: 3.1, temperature: [168, 170, 172] }
    ]

    overallEfficiency.value = 87.5
  }

  function selectTrap(trapId: string) {
    selectedTrapId.value = trapId
  }

  function updateTrapAnalysis(trapId: string, result: WaveformAnalysisResult) {
    analysisResults.value.set(trapId, result)
    const trap = steamTraps.value.find(t => t.id === trapId)
    if (trap) {
      trap.status = mapDiagnosisToStatus(result.diagnosis)
      trap.efficiency = 1 - result.anomalyScore
      db.saveSteamTrap(trap)
    }
    updateSystemStatus()
  }

  function mapDiagnosisToStatus(diagnosis: WaveformAnalysisResult['diagnosis']): SteamTrap['status'] {
    switch (diagnosis) {
      case 'normal':
        return 'normal'
      case 'internal_leak':
      case 'external_leak':
        return 'leaking'
      case 'blocked':
        return 'blocked'
      default:
        return 'unknown'
    }
  }

  function updateSystemStatus() {
    const failureRate = (trapCountByStatus.value.leaking + trapCountByStatus.value.blocked) / steamTraps.value.length
    
    if (failureRate > 0.3 || overallEfficiency.value < 70) {
      systemStatus.value = 'critical'
    } else if (failureRate > 0.15 || overallEfficiency.value < 80) {
      systemStatus.value = 'warning'
    } else {
      systemStatus.value = 'normal'
    }
  }

  async function saveEfficiencySnapshot() {
    const record: Omit<EnergyEfficiencyRecord, 'id'> = {
      timestamp: new Date(),
      overallEfficiency: overallEfficiency.value,
      heatLoss: totalHeatLoss.value,
      steamWastage: trapCountByStatus.value.leaking * 2.5 + trapCountByStatus.value.blocked * 1.8,
      trapFailures: trapCountByStatus.value.leaking + trapCountByStatus.value.blocked,
      recommendations: generateRecommendations()
    }
    
    await db.saveEfficiencyRecord(record)
    efficiencyHistory.value.unshift(record as EnergyEfficiencyRecord)
  }

  function generateRecommendations(): string[] {
    const recommendations: string[] = []
    
    if (trapCountByStatus.value.leaking > 0) {
      recommendations.push(`发现${trapCountByStatus.value.leaking}个疏水阀存在泄漏，建议立即检修`)
    }
    if (trapCountByStatus.value.blocked > 0) {
      recommendations.push(`发现${trapCountByStatus.value.blocked}个疏水阀堵塞，需要清理或更换`)
    }
    if (totalHeatLoss.value > 15) {
      recommendations.push('管网热损耗偏高，建议检查保温层完整性')
    }
    if (overallEfficiency.value < 85) {
      recommendations.push('系统能效偏低，建议进行全面的蒸汽系统审计')
    }
    
    return recommendations
  }

  function updatePipelineHeatLoss(segmentId: string, newHeatLoss: number) {
    const segment = pipelineSegments.value.find(s => s.id === segmentId)
    if (segment) {
      segment.heatLoss = newHeatLoss
      updateSystemStatus()
    }
  }

  function simulateWaveformData(trapId: string): number[] {
    const trap = steamTraps.value.find(t => t.id === trapId)
    if (!trap) return []

    let baseFreq: number
    let amplitudeScale: number

    switch (trap.status) {
      case 'normal':
        baseFreq = 0.5 + (trap.pressure / 10) * 0.3
        amplitudeScale = 0.5
        break
      case 'leaking':
        baseFreq = 2.0 + (trap.pressure / 10) * 0.5
        amplitudeScale = 0.85
        break
      case 'blocked':
        baseFreq = 0.15
        amplitudeScale = 0.9
        break
      default:
        baseFreq = 0.8
        amplitudeScale = 0.5
    }

    const data: number[] = []
    for (let i = 0; i < 256; i++) {
      const t = i / 1000
      const baseWave = Math.sin(2 * Math.PI * baseFreq * t) * amplitudeScale
      const harmonics = Math.sin(2 * Math.PI * baseFreq * 2 * t) * amplitudeScale * 0.3
      const fixedNoise = Math.sin(t * 50) * 0.02 * amplitudeScale
      data.push(baseWave + harmonics + fixedNoise)
    }

    return data
  }

  return {
    steamTraps,
    selectedTrapId,
    selectedTrap,
    pipelineNodes,
    pipelineSegments,
    analysisResults,
    efficiencyHistory,
    overallEfficiency,
    trapCountByStatus,
    totalHeatLoss,
    isLoading,
    systemStatus,
    initDatabase,
    selectTrap,
    updateTrapAnalysis,
    saveEfficiencySnapshot,
    updatePipelineHeatLoss,
    simulateWaveformData
  }
})