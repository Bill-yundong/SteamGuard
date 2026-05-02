export interface PipelineNode {
  id: string
  name: string
  x: number
  y: number
  z: number
  temperature: number
  pressure: number
  steamFlow: number
  type: 'source' | 'junction' | 'consumer' | 'trap'
}

export interface PipelineSegment {
  id: string
  from: string
  to: string
  diameter: number
  length: number
  insulation: number
  heatLoss: number
  temperature: number[]
}

export interface SteamTrap {
  id: string
  name: string
  location: string
  status: 'normal' | 'leaking' | 'blocked' | 'unknown'
  temperature: number
  pressure: number
  lastInspection: Date
  efficiency: number
  waveformData: Float32Array | null
}

export interface EnergyEfficiencyRecord {
  id?: number
  timestamp: Date
  overallEfficiency: number
  heatLoss: number
  steamWastage: number
  trapFailures: number
  recommendations: string[]
}

export interface WaveformAnalysisResult {
  trapId: string
  amplitude: number
  frequency: number
  phase: number
  anomalyScore: number
  diagnosis: 'normal' | 'internal_leak' | 'blocked' | 'external_leak' | 'unknown'
  confidence: number
}

export interface HeatLossData {
  segmentId: string
  timestamp: number
  lossRate: number
  surfaceTemp: number
  ambientTemp: number
}

export interface ThermodynamicState {
  temperature: number
  pressure: number
  enthalpy: number
  entropy: number
  quality: number
}