/**
 * Storage abstraction. The app only talks to `DataRepository`, so a cloud implementation
 * (e.g. Supabase/Firebase behind authentication) can replace LocalStorageRepository later
 * without touching UI or engine code.
 */
import { migrateWorkspace, type Workspace } from './schema'

export interface DataRepository {
  load(): Workspace
  save(data: Workspace): void
  clear(): void
}

const KEY = 'hyrox-performance-lab:v2'
/** Single-athlete data from version 1; becomes the first athlete. */
const LEGACY_KEY = 'hyrox-performance-lab:v1'

export class LocalStorageRepository implements DataRepository {
  private storage: Storage | null
  constructor(storage?: Storage) {
    try {
      this.storage = storage ?? window.localStorage
    } catch {
      this.storage = null
    }
  }
  load(): Workspace {
    try {
      const raw = this.storage?.getItem(KEY) ?? this.storage?.getItem(LEGACY_KEY)
      return migrateWorkspace(raw ? JSON.parse(raw) : null)
    } catch {
      return migrateWorkspace(null)
    }
  }
  save(data: Workspace): void {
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
  load(): Workspace {
    return migrateWorkspace(this.data ? JSON.parse(this.data) : null)
  }
  save(data: Workspace): void {
    this.data = JSON.stringify(data)
  }
  clear(): void {
    this.data = null
  }
}
