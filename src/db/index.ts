import { openDB, DBSchema, IDBPDatabase } from 'idb'
import type { EnergyEfficiencyRecord, SteamTrap, HeatLossData } from '@/types'

interface SteamGuardDB extends DBSchema {
  efficiencyHistory: {
    key: number
    value: EnergyEfficiencyRecord
    indexes: { 'by-timestamp': Date }
  }
  steamTraps: {
    key: string
    value: SteamTrap
  }
  heatLossData: {
    key: number
    value: HeatLossData
    indexes: { 'by-segment': string; 'by-timestamp': number }
  }
}

class DatabaseService {
  private db: IDBPDatabase<SteamGuardDB> | null = null
  private dbName = 'SteamGuardDB'
  private dbVersion = 1

  async init(): Promise<void> {
    this.db = await openDB<SteamGuardDB>(this.dbName, this.dbVersion, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('efficiencyHistory')) {
          const efficiencyStore = db.createObjectStore('efficiencyHistory', {
            keyPath: 'id',
            autoIncrement: true
          })
          efficiencyStore.createIndex('by-timestamp', 'timestamp')
        }

        if (!db.objectStoreNames.contains('steamTraps')) {
          db.createObjectStore('steamTraps', { keyPath: 'id' })
        }

        if (!db.objectStoreNames.contains('heatLossData')) {
          const heatLossStore = db.createObjectStore('heatLossData', {
            keyPath: 'id',
            autoIncrement: true
          })
          heatLossStore.createIndex('by-segment', 'segmentId')
          heatLossStore.createIndex('by-timestamp', 'timestamp')
        }
      }
    })
  }

  async saveEfficiencyRecord(record: Omit<EnergyEfficiencyRecord, 'id'>): Promise<number> {
    if (!this.db) throw new Error('Database not initialized')
    return this.db.add('efficiencyHistory', record as EnergyEfficiencyRecord)
  }

  async getEfficiencyHistory(limit: number = 100): Promise<EnergyEfficiencyRecord[]> {
    if (!this.db) throw new Error('Database not initialized')
    const tx = this.db.transaction('efficiencyHistory', 'readonly')
    const index = tx.store.index('by-timestamp')
    const records: EnergyEfficiencyRecord[] = []
    let cursor = await index.openCursor(null, 'prev')
    
    let count = 0
    while (cursor && count < limit) {
      records.push(cursor.value)
      cursor = await cursor.continue()
      count++
    }
    return records
  }

  async saveSteamTrap(trap: SteamTrap): Promise<void> {
    if (!this.db) throw new Error('Database not initialized')
    await this.db.put('steamTraps', trap)
  }

  async getSteamTraps(): Promise<SteamTrap[]> {
    if (!this.db) throw new Error('Database not initialized')
    return this.db.getAll('steamTraps')
  }

  async saveHeatLossData(data: HeatLossData): Promise<number> {
    if (!this.db) throw new Error('Database not initialized')
    return this.db.add('heatLossData', data)
  }

  async getHeatLossData(segmentId: string, fromTime?: number, toTime?: number): Promise<HeatLossData[]> {
    if (!this.db) throw new Error('Database not initialized')
    const tx = this.db.transaction('heatLossData', 'readonly')
    const index = tx.store.index('by-segment')
    const results: HeatLossData[] = []
    let cursor = await index.openCursor(IDBKeyRange.only(segmentId))
    
    while (cursor) {
      if (!fromTime || cursor.value.timestamp >= fromTime) {
        if (!toTime || cursor.value.timestamp <= toTime) {
          results.push(cursor.value)
        }
      }
      cursor = await cursor.continue()
    }
    return results
  }

  async calculateEfficiencyDecay(days: number = 30): Promise<number> {
    const history = await this.getEfficiencyHistory(days * 24)
    if (history.length < 2) return 0
    
    const recent = history.slice(0, Math.min(24, history.length))
    const old = history.slice(-Math.min(24, history.length))
    
    const recentAvg = recent.reduce((sum, r) => sum + r.overallEfficiency, 0) / recent.length
    const oldAvg = old.reduce((sum, r) => sum + r.overallEfficiency, 0) / old.length
    
    return oldAvg - recentAvg
  }

  async clearOldData(daysToKeep: number = 90): Promise<void> {
    if (!this.db) throw new Error('Database not initialized')
    const cutoffTime = new Date()
    cutoffTime.setDate(cutoffTime.getDate() - daysToKeep)
    
    const tx = this.db.transaction(['efficiencyHistory', 'heatLossData'], 'readwrite')
    
    let cursor = await tx.objectStore('efficiencyHistory').index('by-timestamp').openCursor()
    while (cursor) {
      if (cursor.value.timestamp < cutoffTime) {
        await cursor.delete()
      }
      cursor = await cursor.continue()
    }
    
    await tx.done
  }
}

export const db = new DatabaseService()