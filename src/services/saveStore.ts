import type { DifficultyId } from '../config/gameConfig'

export interface SaveData {
  version: 1
  best: Partial<Record<DifficultyId, number>>
  settings: { muted: boolean; difficulty: DifficultyId }
}

/** Async on purpose: a backend or native store can replace local storage without touching callers. */
export interface SaveStore {
  load(): Promise<SaveData>
  save(data: SaveData): Promise<void>
}

const KEY = 'football-legend/save'
const fresh = (): SaveData => ({ version: 1, best: {}, settings: { muted: false, difficulty: 'rookie' } })

export class LocalSaveStore implements SaveStore {
  async load(): Promise<SaveData> {
    const base = fresh()
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<SaveData> | null
      if (raw?.version !== 1) return base
      return { version: 1, best: { ...raw.best }, settings: { ...base.settings, ...raw.settings } }
    } catch {
      return base
    }
  }

  async save(data: SaveData): Promise<void> {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      // Storage can be blocked or full. The game still plays; the best score just is not kept.
    }
  }
}
