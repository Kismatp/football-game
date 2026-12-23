import { FIELD, SCORING } from '../config/gameConfig'
import { clamp, type Vec2 } from '../core/math'
import type { OutcomeKind } from './types'

export const isSave = (o: OutcomeKind): boolean => o === 'save' || o === 'catch'

/** 0 at the keeper's chest, 1 in the corners. */
export function shotDifficulty(target: Vec2): number {
  const x = Math.abs(target.x) / (FIELD.goalWidth / 2)
  const y = Math.abs(target.y - 1) / (FIELD.goalHeight - 1)
  return clamp(0.75 * x + 0.35 * y, 0, 1)
}

export const multiplier = (streak: number): number =>
  Math.min(SCORING.streakCap, 1 + Math.max(0, streak - 1) * SCORING.streakStep)

export function pointsFor(outcome: OutcomeKind, target: Vec2, streak: number): number {
  if (!isSave(outcome)) return 0
  const base = SCORING.save
    + (outcome === 'catch' ? SCORING.catchBonus : 0)
    + SCORING.cornerBonus * shotDifficulty(target)
  return Math.round((base * multiplier(streak)) / 5) * 5
}

export function starsFor(saves: number, faced: number): number {
  const rate = faced ? saves / faced : 0
  return rate >= 0.8 ? 3 : rate >= 0.55 ? 2 : rate >= 0.3 ? 1 : 0
}
