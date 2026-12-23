import { FIELD, SCORING } from '../config/gameConfig'
import { clamp, type Vec2 } from '../core/math'
import type { MatchResult, MatchSetup, OutcomeKind, ShotRecord } from './types'

export const isSave = (o: OutcomeKind): boolean => o === 'save' || o === 'catch'

export const isSuccess = (o: OutcomeKind): boolean => isSave(o) || o === 'scored'
/** Misses a keeper had nothing to do with. */
export const isNeutral = (o: OutcomeKind): boolean => o === 'wide' || o === 'woodwork'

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

/** Extra for the work before the finish: beating defenders and completed passes. */
export function pointsForGoal(target: Vec2, extras: number, streak: number): number {
  const base = SCORING.goal + SCORING.placementBonus * shotDifficulty(target) + extras
  return Math.round((base * multiplier(streak)) / 5) * 5
}

/** Share of chances needed for one, two and three stars. Scoring is harder than saving. */
const STAR_LINES = { keeper: [0.3, 0.55, 0.8], striker: [0.3, 0.5, 0.7], attack: [0.25, 0.45, 0.65] }

export function starsFor(successes: number, faced: number, mode: MatchSetup['mode'] = 'keeper'): number {
  const rate = faced ? successes / faced : 0
  return STAR_LINES[mode].filter((line) => rate >= line).length
}

export function summarise(setup: MatchSetup, shots: ShotRecord[], score: number, bestStreak: number): MatchResult {
  const successes = shots.filter((r) => isSuccess(r.outcome)).length
  const faced = shots.filter((r) => !isNeutral(r.outcome)).length
  return {
    mode: setup.mode, difficulty: setup.difficulty, playerId: setup.player.id, seed: setup.seed,
    shots: [...shots], successes, faced, bestStreak, score, stars: starsFor(successes, faced, setup.mode),
  }
}
