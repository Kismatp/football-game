import type { DifficultyId } from '../config/gameConfig'
import type { Mode } from '../sim/types'

export type BestKey = `${Mode}:${DifficultyId}`

export interface SaveData {
  version: 2
  best: Partial<Record<BestKey, number>>
  settings: { muted: boolean; difficulty: DifficultyId; mode: Mode }
}

/** Async on purpose: a backend or native store can replace local storage without touching callers. */
export interface SaveStore {
  load(): Promise<SaveData>
  save(data: SaveData): Promise<void>
}

const KEY = 'football-legend/save'

/** Accepts any stored version. Version 1 only knew the goalkeeper mode. */
export function readSave(raw: unknown): SaveData {
  const base: SaveData = { version: 2, best: {}, settings: { muted: false, difficulty: 'rookie', mode: 'keeper' } }
  if (!raw || typeof raw !== 'object') return base
  const { version, best, settings } = raw as { version?: number; best?: Record<string, number>; settings?: Partial<SaveData['settings']> }
  if (version === 1) {
    for (const [id, score] of Object.entries(best ?? {})) base.best[`keeper:${id}` as BestKey] = score
  } else if (version === 2) {
    Object.assign(base.best, best)
  } else {
    return base
  }
  Object.assign(base.settings, settings)
  return base
}

export class LocalSaveStore implements SaveStore {
  async load(): Promise<SaveData> {
    try {
      return readSave(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
    } catch {
      return readSave(null)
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
