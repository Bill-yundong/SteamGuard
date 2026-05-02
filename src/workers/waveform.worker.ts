import type { WaveformAnalysisResult, SteamTrap } from '@/types'

interface WorkerMessage {
  type: 'analyze' | 'processWaveform'
  trapId: string
  waveformData: number[]
  trapInfo?: Partial<SteamTrap>
}

interface WorkerResponse {
  type: 'analysisResult' | 'processedWaveform' | 'error'
  result?: WaveformAnalysisResult
  processedData?: {
    filtered: number[]
    peaks: number[]
    valleys: number[]
  }
  error?: string
}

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

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const { type, trapId, waveformData, trapInfo } = event.data
  
  try {
    if (type === 'analyze') {
      const result = analyzeWaveform(trapId, waveformData, trapInfo)
      const response: WorkerResponse = { type: 'analysisResult', result }
      self.postMessage(response)
    } else if (type === 'processWaveform') {
      const filtered = applyBandpassFilter(waveformData.slice(0, WINDOW_SIZE), 0.1, 10)
      const { peaks, valleys } = detectPeaksAndValleys(filtered)
      
      const response: WorkerResponse = {
        type: 'processedWaveform',
        processedData: { filtered, peaks, valleys }
      }
      self.postMessage(response)
    }
  } catch (error) {
    const response: WorkerResponse = {
      type: 'error',
      error: error instanceof Error ? error.message : 'Unknown error'
    }
    self.postMessage(response)
  }
}

export {}