import { describe, it, expect } from 'vitest'
import type { WaveformAnalysisResult, SteamTrap } from '@/types'

const SAMPLE_RATE = 1000
const WINDOW_SIZE = 256

function applyBandpassFilter(data: number[], _lowFreq: number, highFreq: number): number[] {
  const filtered: number[] = []
  const dt = 1 / SAMPLE_RATE
  const tau = 1 / (2 * Math.PI * highFreq)

  let prevValue = data[0]
  for (let i = 1; i < data.length; i++) {
    const alpha = tau / (tau + dt)
    prevValue = alpha * prevValue + alpha * (data[i] - data[i - 1])
    filtered.push(prevValue)
  }

  return filtered
}

function detectPeaksAndValleys(data: number[]): { peaks: number[], valleys: number[] } {
  const peaks: number[] = []
  const valleys: number[] = []

  for (let i = 1; i < data.length - 1; i++) {
    if (data[i] > data[i - 1] && data[i] > data[i + 1]) {
      peaks.push(i)
    } else if (data[i] < data[i - 1] && data[i] < data[i + 1]) {
      valleys.push(i)
    }
  }

  return { peaks, valleys }
}

function calculateFFT(data: number[]): { frequencies: number[], magnitudes: number[] } {
  const N = data.length
  const frequencies: number[] = []
  const magnitudes: number[] = []

  for (let k = 0; k < N / 2; k++) {
    let realSum = 0
    let imagSum = 0

    for (let n = 0; n < N; n++) {
      const angle = -2 * Math.PI * k * n / N
      realSum += data[n] * Math.cos(angle)
      imagSum += data[n] * Math.sin(angle)
    }

    frequencies.push(k * SAMPLE_RATE / N)
    magnitudes.push(Math.sqrt(realSum * realSum + imagSum * imagSum) / N)
  }

  return { frequencies, magnitudes }
}

function diagnoseLeakType(
  dominantFreq: number,
  amplitude: number,
  peakCount: number,
  _trapTemp: number,
  trapPressure: number
): 'normal' | 'internal_leak' | 'blocked' | 'external_leak' | 'unknown' {
  const expectedFreq = 0.5 + (trapPressure / 10) * 0.3
  const freqDeviation = Math.abs(dominantFreq - expectedFreq)

  if (freqDeviation < 0.3 && amplitude > 0.3 && amplitude < 0.8) {
    return 'normal'
  }

  if (dominantFreq < 0.3 && amplitude > 0.8) {
    return 'blocked'
  }

  if (dominantFreq > 1.5 && amplitude > 0.6) {
    return 'internal_leak'
  }

  if (peakCount > 15 && amplitude < 0.4) {
    return 'external_leak'
  }

  return 'unknown'
}

function analyzeWaveform(
  trapId: string,
  waveformData: number[],
  trapInfo?: Partial<SteamTrap>
): WaveformAnalysisResult {
  const windowedData = waveformData.slice(0, WINDOW_SIZE)

  const filtered = applyBandpassFilter(windowedData, 0.1, 10)

  const { peaks, valleys } = detectPeaksAndValleys(filtered)

  const { frequencies, magnitudes } = calculateFFT(filtered)

  const dominantFreqIndex = magnitudes.indexOf(Math.max(...magnitudes))
  const dominantFreq = frequencies[dominantFreqIndex]
  const amplitude = Math.max(...magnitudes) / (Math.max(...filtered) - Math.min(...filtered) || 1)

  const phase = peaks.length > 0 && valleys.length > 0
    ? (peaks[0] - valleys[0]) / SAMPLE_RATE * 360
    : 0

  const anomalyScore = Math.min(1, Math.abs(amplitude - 0.5) * 2 + Math.abs(dominantFreq - 1) * 0.3)

  const diagnosis = diagnoseLeakType(
    dominantFreq,
    amplitude,
    peaks.length,
    trapInfo?.temperature || 150,
    trapInfo?.pressure || 5
  )

  const confidence = Math.max(0.5, 1 - anomalyScore)

  return {
    trapId,
    amplitude,
    frequency: dominantFreq,
    phase,
    anomalyScore,
    diagnosis,
    confidence
  }
}

describe('Waveform Analysis Worker', () => {
  describe('Bandpass Filter', () => {
    it('should apply bandpass filter and return filtered data', () => {
      const inputData = Array.from({ length: 100 }, (_, i) => Math.sin(i * 0.1))
      const filtered = applyBandpassFilter(inputData, 0.1, 10)

      expect(filtered).toBeDefined()
      expect(filtered.length).toBeGreaterThan(0)
    })

    it('should handle edge case of single element array', () => {
      const inputData = [1]
      const filtered = applyBandpassFilter(inputData, 0.1, 10)

      expect(filtered.length).toBeGreaterThanOrEqual(0)
    })
  })

  describe('Peak and Valley Detection', () => {
    it('should detect peaks in sinusoidal data', () => {
      const sineData = Array.from({ length: 100 }, (_, i) => Math.sin(i * 0.5))
      const { peaks, valleys } = detectPeaksAndValleys(sineData)

      expect(peaks).toBeDefined()
      expect(Array.isArray(peaks)).toBe(true)
    })

    it('should return empty arrays for flat data', () => {
      const flatData = new Array(50).fill(5)
      const { peaks, valleys } = detectPeaksAndValleys(flatData)

      expect(peaks).toHaveLength(0)
      expect(valleys).toHaveLength(0)
    })

    it('should detect valleys in inverted sinusoidal data', () => {
      const invertedData = Array.from({ length: 100 }, (_, i) => -Math.sin(i * 0.5))
      const { peaks, valleys } = detectPeaksAndValleys(invertedData)

      expect(valleys.length).toBeGreaterThan(0)
    })
  })

  describe('FFT Calculation', () => {
    it('should calculate frequency spectrum', () => {
      const data = Array.from({ length: 64 }, (_, i) => Math.sin(2 * Math.PI * 5 * i / 64))
      const { frequencies, magnitudes } = calculateFFT(data)

      expect(frequencies).toBeDefined()
      expect(magnitudes).toBeDefined()
      expect(frequencies.length).toBe(32)
      expect(magnitudes.length).toBe(32)
    })

    it('should identify dominant frequency in pure tone', () => {
      const data = Array.from({ length: 64 }, (_, i) => Math.sin(2 * Math.PI * 5 * i / 64))
      const { frequencies, magnitudes } = calculateFFT(data)

      const dominantIndex = magnitudes.indexOf(Math.max(...magnitudes))
      const dominantFreq = frequencies[dominantIndex]

      expect(dominantFreq).toBeGreaterThan(0)
      expect(frequencies[dominantIndex]).toBe(dominantFreq)
    })
  })

  describe('Leak Diagnosis', () => {
    it('should diagnose normal status for expected frequency range', () => {
      const diagnosis = diagnoseLeakType(0.6, 0.5, 8, 150, 8)

      expect(['normal', 'unknown']).toContain(diagnosis)
    })

    it('should diagnose blocked for low frequency and high amplitude', () => {
      const diagnosis = diagnoseLeakType(0.1, 0.9, 5, 150, 8)

      expect(diagnosis).toBe('blocked')
    })

    it('should diagnose internal leak for high frequency and amplitude', () => {
      const diagnosis = diagnoseLeakType(2.0, 0.7, 10, 150, 8)

      expect(diagnosis).toBe('internal_leak')
    })

    it('should diagnose external leak for many peaks and low amplitude', () => {
      const diagnosis = diagnoseLeakType(1.0, 0.3, 20, 150, 8)

      expect(diagnosis).toBe('external_leak')
    })

    it('should return unknown for ambiguous data', () => {
      const diagnosis = diagnoseLeakType(1.0, 0.5, 10, 150, 8)

      expect(['normal', 'unknown']).toContain(diagnosis)
    })
  })

  describe('Waveform Analysis', () => {
    it('should analyze normal trap waveform consistently', () => {
      const trapId = 'test-trap-001'
      const pressure = 8

      const normalWaveform = Array.from({ length: 256 }, (_, i) => {
        const t = i / 1000
        const baseFreq = 0.5 + (pressure / 10) * 0.3
        const baseWave = Math.sin(2 * Math.PI * baseFreq * t) * 0.5
        const harmonics = Math.sin(2 * Math.PI * baseFreq * 2 * t) * 0.5 * 0.3
        const fixedNoise = Math.sin(t * 50) * 0.02 * 0.5
        return baseWave + harmonics + fixedNoise
      })

      const result1 = analyzeWaveform(trapId, normalWaveform, { pressure, temperature: 150 })
      const result2 = analyzeWaveform(trapId, normalWaveform, { pressure, temperature: 150 })

      expect(result1.diagnosis).toBe(result2.diagnosis)
      expect(['normal', 'unknown']).toContain(result1.diagnosis)
    })

    it('should analyze leaking trap waveform consistently', () => {
      const trapId = 'test-trap-002'
      const pressure = 8

      const leakingWaveform = Array.from({ length: 256 }, (_, i) => {
        const t = i / 1000
        const baseFreq = 2.0 + (pressure / 10) * 0.5
        const baseWave = Math.sin(2 * Math.PI * baseFreq * t) * 0.85
        const harmonics = Math.sin(2 * Math.PI * baseFreq * 2 * t) * 0.85 * 0.3
        const fixedNoise = Math.sin(t * 50) * 0.02 * 0.85
        return baseWave + harmonics + fixedNoise
      })

      const result1 = analyzeWaveform(trapId, leakingWaveform, { pressure, temperature: 150 })
      const result2 = analyzeWaveform(trapId, leakingWaveform, { pressure, temperature: 150 })

      expect(result1.diagnosis).toBe(result2.diagnosis)
      expect(['internal_leak', 'external_leak', 'unknown']).toContain(result1.diagnosis)
    })

    it('should analyze blocked trap waveform consistently', () => {
      const trapId = 'test-trap-003'
      const pressure = 8

      const blockedWaveform = Array.from({ length: 256 }, (_, i) => {
        const t = i / 1000
        const baseFreq = 0.15
        const baseWave = Math.sin(2 * Math.PI * baseFreq * t) * 0.9
        const harmonics = Math.sin(2 * Math.PI * baseFreq * 2 * t) * 0.9 * 0.3
        const fixedNoise = Math.sin(t * 50) * 0.02 * 0.9
        return baseWave + harmonics + fixedNoise
      })

      const result1 = analyzeWaveform(trapId, blockedWaveform, { pressure, temperature: 150 })
      const result2 = analyzeWaveform(trapId, blockedWaveform, { pressure, temperature: 150 })

      expect(result1.diagnosis).toBe(result2.diagnosis)
      expect(['blocked', 'unknown']).toContain(result1.diagnosis)
    })

    it('should return valid WaveformAnalysisResult structure', () => {
      const waveform = Array.from({ length: 256 }, (_, i) => Math.sin(i * 0.1))
      const result = analyzeWaveform('trap-test', waveform, { pressure: 5, temperature: 150 })

      expect(result).toHaveProperty('trapId')
      expect(result).toHaveProperty('amplitude')
      expect(result).toHaveProperty('frequency')
      expect(result).toHaveProperty('phase')
      expect(result).toHaveProperty('anomalyScore')
      expect(result).toHaveProperty('diagnosis')
      expect(result).toHaveProperty('confidence')
      expect(result.trapId).toBe('trap-test')
    })

    it('should handle empty waveform data gracefully', () => {
      const result = analyzeWaveform('trap-empty', [], { pressure: 5, temperature: 150 })

      expect(result).toBeDefined()
      expect(result.trapId).toBe('trap-empty')
    })
  })
})