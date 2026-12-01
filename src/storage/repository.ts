/**
 * Storage abstraction. The app only talks to `DataRepository`, so a cloud implementation
 * (e.g. Supabase/Firebase behind authentication) can replace LocalStorageRepository later
 * without touching UI or engine code.
 */
import { migrate, type AppData } from './schema'

export interface DataRepository {
  load(): AppData
  save(data: AppData): void
  clear(): void
}

const KEY = 'hyrox-performance-lab:v1'

export class LocalStorageRepository implements DataRepository {
  private storage: Storage | null
  constructor(storage?: Storage) {
    try {
      this.storage = storage ?? window.localStorage
    } catch {
      this.storage = null
    }
  }
  load(): AppData {
    try {
      const raw = this.storage?.getItem(KEY)
      return migrate(raw ? JSON.parse(raw) : null)
    } catch {
      return migrate(null)
    }
  }
  save(data: AppData): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(data))
    } catch {
      /* storage full or blocked: data stays in memory for this session */
    }
  }
  clear(): void {
    try {
      this.storage?.removeItem(KEY)
    } catch {
      /* ignore */
    }
  }
}

/** In-memory repository for tests. */
export class MemoryRepository implements DataRepository {
  private data: string | null = null
  load(): AppData {
    return migrate(this.data ? JSON.parse(this.data) : null)
  }
  save(data: AppData): void {
    this.data = JSON.stringify(data)
  }
  clear(): void {
    this.data = null
  }
}
