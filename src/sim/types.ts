import type { DifficultyId, ShotType } from '../config/gameConfig'
import type { Vec2, Vec3 } from '../core/math'

/** 0..100. The only thing progression needs to change to make a keeper better. */
export interface KeeperAttributes {
  diving: number
  reach: number
  handling: number
  footwork: number
}

export interface PlayerProfile {
  id: string
  name: string
  shirtNumber: number
  attributes: KeeperAttributes
  look: { skin: string; hair: string; gloves: string }
}

export interface TeamProfile {
  id: string
  name: string
  kit: { shirt: string; trim: string; shorts: string; socks: string }
}

/** What the player wants this tick. Produced by any input device, a bot, or a replay. */
export interface KeeperIntent {
  /** Lean/shuffle, each axis -1..1. +x is right, +y is up. */
  lean: Vec2
  /** Non-null commits a dive in that direction. */
  dive: Vec2 | null
}
export const IDLE_INTENT: KeeperIntent = { lean: { x: 0, y: 0 }, dive: null }

export interface MatchSetup {
  difficulty: DifficultyId
  player: PlayerProfile
  team: TeamProfile
  seed: number
  shots?: number
}

export type Phase = 'idle' | 'intro' | 'ready' | 'flight' | 'outcome' | 'finished'
export type OutcomeKind = 'save' | 'catch' | 'goal' | 'woodwork' | 'wide'
export type TouchPart = 'hands' | 'body'
export type TouchQuality = 'catch' | 'parry' | 'fingertip' | 'block'

export interface ShotPlan {
  type: ShotType
  /** Where the ball crosses the goal line if nobody touches it. */
  target: Vec2
  /** Where it crosses the keeper's plane. */
  arrival: Vec2
  /** Seconds from firing until it reaches the keeper's plane. */
  arrivalTime: number
  speed: number
  velocity: Vec3
  spin: Vec3
}

export interface ShotRecord {
  index: number
  type: ShotType
  speed: number
  target: Vec2
  outcome: OutcomeKind
  points: number
}

/** Plain, serialisable data. This is what a backend would store or a career mode would consume. */
export interface MatchResult {
  difficulty: DifficultyId
  playerId: string
  seed: number
  shots: ShotRecord[]
  saves: number
  goals: number
  bestStreak: number
  score: number
  /** 0..3 */
  stars: number
}

export interface SimEvents {
  phase: { phase: Phase }
  matchStart: { setup: MatchSetup; shots: number }
  shotAimed: { index: number; plan: ShotPlan }
  shotFired: { index: number; plan: ShotPlan }
  dive: { dir: Vec2 }
  touch: { part: TouchPart; quality: TouchQuality; at: Vec3; speed: number }
  bounce: { speed: number; at: Vec3 }
  post: { speed: number; at: Vec3 }
  net: { speed: number; at: Vec3 }
  outcome: { record: ShotRecord; streak: number; score: number }
  matchEnd: { result: MatchResult }
}
