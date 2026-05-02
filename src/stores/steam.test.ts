import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useSteamStore } from '@/stores/steam'
import type { WaveformAnalysisResult } from '@/types'

vi.mock('@/db', () => ({
  db: {
    init: vi.fn().mockResolvedValue(undefined),
    getSteamTraps: vi.fn().mockResolvedValue([]),
    saveSteamTrap: vi.fn().mockResolvedValue(undefined),
    saveEfficiencyRecord: vi.fn().mockResolvedValue(1),
    getEfficiencyHistory: vi.fn().mockResolvedValue([])
  }
}))

describe('Steam Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  describe('Initialization', () => {
    it('should initialize with empty state', () => {
      const store = useSteamStore()

      expect(store.steamTraps).toHaveLength(0)
      expect(store.selectedTrapId).toBeNull()
      expect(store.overallEfficiency).toBe(0)
      expect(store.systemStatus).toBe('normal')
    })

    it('should initialize mock data correctly', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      expect(store.steamTraps).toHaveLength(5)
      expect(store.pipelineNodes).toHaveLength(5)
      expect(store.pipelineSegments).toHaveLength(4)
      expect(store.overallEfficiency).toBe(87.5)
    })

    it('should have correct initial trap statuses', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const normalTraps = store.steamTraps.filter(t => t.status === 'normal')
      const leakingTraps = store.steamTraps.filter(t => t.status === 'leaking')
      const blockedTraps = store.steamTraps.filter(t => t.status === 'blocked')

      expect(normalTraps.length).toBe(3)
      expect(leakingTraps.length).toBe(1)
      expect(blockedTraps.length).toBe(1)
    })
  })

  describe('Trap Selection', () => {
    it('should select a trap by ID', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      store.selectTrap('trap-001')

      expect(store.selectedTrapId).toBe('trap-001')
      expect(store.selectedTrap).toBeDefined()
      expect(store.selectedTrap?.id).toBe('trap-001')
    })

    it('should return null for selectedTrap when no trap selected', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      expect(store.selectedTrap).toBeNull()
    })

    it('should update selectedTrap when selection changes', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      store.selectTrap('trap-001')
      const firstTrap = store.selectedTrap

      store.selectTrap('trap-002')
      const secondTrap = store.selectedTrap

      expect(firstTrap?.id).toBe('trap-001')
      expect(secondTrap?.id).toBe('trap-002')
      expect(firstTrap).not.toBe(secondTrap)
    })
  })

  describe('Trap Count Calculations', () => {
    it('should calculate trap counts by status correctly', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      expect(store.trapCountByStatus.normal).toBe(3)
      expect(store.trapCountByStatus.leaking).toBe(1)
      expect(store.trapCountByStatus.blocked).toBe(1)
      expect(store.trapCountByStatus.unknown).toBe(0)
    })

    it('should update trap counts after analysis', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const initialLeakingCount = store.trapCountByStatus.leaking

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.2,
        frequency: 0.5,
        phase: 0,
        anomalyScore: 0.3,
        diagnosis: 'blocked',
        confidence: 0.8
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      expect(store.trapCountByStatus.blocked).toBe(initialLeakingCount + 1)
    })
  })

  describe('System Status Calculation', () => {
    it('should show normal status when all traps are normal', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      for (const trap of store.steamTraps) {
        const mockResult: WaveformAnalysisResult = {
          trapId: trap.id,
          amplitude: 0.5,
          frequency: 0.6,
          phase: 0,
          anomalyScore: 0.1,
          diagnosis: 'normal',
          confidence: 0.9
        }
        store.updateTrapAnalysis(trap.id, mockResult)
      }

      expect(store.systemStatus).toBe('normal')
    })

    it('should show warning status when failure rate > 15%', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      for (const trap of store.steamTraps) {
        const diagnosis = trap.id === 'trap-001' ? 'blocked' : 'normal'
        const mockResult: WaveformAnalysisResult = {
          trapId: trap.id,
          amplitude: 0.5,
          frequency: 0.6,
          phase: 0,
          anomalyScore: 0.3,
          diagnosis,
          confidence: 0.7
        }
        store.updateTrapAnalysis(trap.id, mockResult)
      }

      expect(['warning', 'critical']).toContain(store.systemStatus)
    })
  })

  describe('Total Heat Loss Calculation', () => {
    it('should calculate total heat loss from pipeline segments', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const expectedLoss = store.pipelineSegments.reduce((sum, seg) => sum + seg.heatLoss, 0)

      expect(store.totalHeatLoss).toBeCloseTo(expectedLoss, 1)
    })

    it('should update heat loss when segment changes', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const initialLoss = store.totalHeatLoss
      const segmentOriginalLoss = store.pipelineSegments[0].heatLoss
      store.updatePipelineHeatLoss('seg-1', 10.0)

      const expectedLoss = initialLoss - segmentOriginalLoss + 10.0
      expect(store.totalHeatLoss).toBeCloseTo(expectedLoss, 1)
    })
  })

  describe('Trap Analysis Update', () => {
    it('should update trap status based on diagnosis', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.8,
        frequency: 2.0,
        phase: 0,
        anomalyScore: 0.6,
        diagnosis: 'internal_leak',
        confidence: 0.7
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      const trap = store.steamTraps.find(t => t.id === 'trap-001')
      expect(trap?.status).toBe('leaking')
    })

    it('should update trap efficiency based on anomaly score', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.5,
        frequency: 0.6,
        phase: 0,
        anomalyScore: 0.3,
        diagnosis: 'normal',
        confidence: 0.7
      }

      const initialEfficiency = store.steamTraps[0].efficiency
      store.updateTrapAnalysis('trap-001', mockResult)

      const trap = store.steamTraps.find(t => t.id === 'trap-001')
      expect(trap?.efficiency).toBeCloseTo(0.7, 1)
      expect(trap?.efficiency).not.toBe(initialEfficiency)
    })

    it('should store analysis result in map', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.5,
        frequency: 0.6,
        phase: 0,
        anomalyScore: 0.2,
        diagnosis: 'normal',
        confidence: 0.8
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      expect(store.analysisResults.has('trap-001')).toBe(true)
      expect(store.analysisResults.get('trap-001')?.diagnosis).toBe('normal')
    })
  })

  describe('Waveform Data Simulation', () => {
    it('should generate consistent waveform for same trap', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const waveform1 = store.simulateWaveformData('trap-001')
      const waveform2 = store.simulateWaveformData('trap-001')

      expect(waveform1).toEqual(waveform2)
    })

    it('should generate different waveforms for different statuses', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const normalWaveform = store.simulateWaveformData('trap-001')
      const blockedWaveform = store.simulateWaveformData('trap-004')

      expect(normalWaveform).not.toEqual(blockedWaveform)
    })

    it('should return empty array for non-existent trap', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const waveform = store.simulateWaveformData('non-existent')

      expect(waveform).toEqual([])
    })

    it('should generate waveform with correct length', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const waveform = store.simulateWaveformData('trap-001')

      expect(waveform).toHaveLength(256)
    })
  })

  describe('Diagnosis to Status Mapping', () => {
    it('should map internal_leak to leaking status', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.8,
        frequency: 2.0,
        phase: 0,
        anomalyScore: 0.6,
        diagnosis: 'internal_leak',
        confidence: 0.7
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      expect(store.steamTraps.find(t => t.id === 'trap-001')?.status).toBe('leaking')
    })

    it('should map external_leak to leaking status', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.3,
        frequency: 1.0,
        phase: 0,
        anomalyScore: 0.5,
        diagnosis: 'external_leak',
        confidence: 0.7
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      expect(store.steamTraps.find(t => t.id === 'trap-001')?.status).toBe('leaking')
    })

    it('should map blocked diagnosis to blocked status', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.9,
        frequency: 0.1,
        phase: 0,
        anomalyScore: 0.7,
        diagnosis: 'blocked',
        confidence: 0.7
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      expect(store.steamTraps.find(t => t.id === 'trap-001')?.status).toBe('blocked')
    })

    it('should map unknown diagnosis to unknown status', async () => {
      const store = useSteamStore()
      await store.initDatabase()

      const mockResult: WaveformAnalysisResult = {
        trapId: 'trap-001',
        amplitude: 0.5,
        frequency: 0.5,
        phase: 0,
        anomalyScore: 0.3,
        diagnosis: 'unknown',
        confidence: 0.5
      }

      store.updateTrapAnalysis('trap-001', mockResult)

      expect(store.steamTraps.find(t => t.id === 'trap-001')?.status).toBe('unknown')
    })
  })
})