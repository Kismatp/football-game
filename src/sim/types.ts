import type { DifficultyId, ShotType } from '../config/gameConfig'
import type { EventBus } from '../core/events'
import type { Vec2, Vec3 } from '../core/math'
import type { Ball } from './ball'

export type Mode = 'keeper' | 'striker' | 'attack'

/** 0..100. The only thing progression needs to change to make a keeper better. */
export interface KeeperAttributes {
  diving: number
  reach: number
  handling: number
  footwork: number
}

/** 0..100, the outfield counterpart. */
export interface OutfieldAttributes {
  pace: number
  shooting: number
  dribbling: number
  passing: number
}

export interface PlayerProfile {
  id: string
  name: string
  shirtNumber: number
  attributes: KeeperAttributes
  outfield: OutfieldAttributes
  look: { skin: string; hair: string; gloves: string }
}

export interface Kit { shirt: string; trim: string; shorts: string; socks: string }

export interface TeamProfile {
  id: string
  name: string
  kit: Kit
  keeperKit: Kit
}

/** What the player wants this tick. Produced by any input device, a bot, or a replay. */
export interface KeeperIntent {
  /** Lean/shuffle, each axis -1..1. +x is right, +y is up. */
  lean: Vec2
  /** Non-null commits a dive in that direction. */
  dive: Vec2 | null
}
export const IDLE_INTENT: KeeperIntent = { lean: { x: 0, y: 0 }, dive: null }

/** What the attacking player wants. World directions: +z is towards goal. */
export interface AttackIntent {
  move: { x: number; z: number }
  sprint: boolean
  pass: boolean
  shot: ShotRequest | null
}
export interface ShotRequest {
  /** Point on the goal plane. */
  target: Vec2
  /** 0..1 */
  power: number
  /** -1..1. Which way the flight bulges before bending back: + is towards +x. */
  curve: number
}
export const IDLE_ATTACK: AttackIntent = { move: { x: 0, z: 0 }, sprint: false, pass: false, shot: null }

export interface MatchSetup {
  mode: Mode
  difficulty: DifficultyId
  player: PlayerProfile
  team: TeamProfile
  opponents: TeamProfile
  seed: number
  shots?: number
}

export type Phase = 'idle' | 'intro' | 'ready' | 'flight' | 'play' | 'outcome' | 'finished'
/** The first line is a goalkeeper's view of a shot, the second an attacker's. */
export type OutcomeKind =
  | 'save' | 'catch' | 'goal' | 'woodwork' | 'wide'
  | 'scored' | 'saved' | 'blocked' | 'post' | 'off' | 'tackled' | 'intercepted' | 'timeout'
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
  type: string
  /** 0 if no shot was taken. */
  speed: number
  target: Vec2 | null
  outcome: OutcomeKind
  points: number
}

/** Plain, serialisable data. This is what a backend would store or a career mode would consume. */
export interface MatchResult {
  mode: Mode
  difficulty: DifficultyId
  playerId: string
  seed: number
  shots: ShotRecord[]
  /** Saves for a keeper, goals for an attacker. */
  successes: number
  /** Chances that counted. A keeper is not judged on shots that missed anyway. */
  faced: number
  bestStreak: number
  score: number
  /** 0..3 */
  stars: number
}

/** What every mode offers the app, renderer and interface. */
export interface Session {
  readonly mode: Mode
  readonly setup: MatchSetup
  readonly events: EventBus<SimEvents>
  readonly ball: Ball
  readonly shots: number
  readonly phase: Phase
  readonly records: ShotRecord[]
  start(): void
  result(): MatchResult
}

export interface SimEvents {
  phase: { phase: Phase }
  matchStart: { setup: MatchSetup; shots: number }
  shotAimed: { index: number; plan: ShotPlan }
  shotFired: { index: number; plan: ShotPlan }
  dive: { dir: Vec2 }
  /** Attacking modes: a new chance is set up. */
  chance: { index: number; kind: string; label: string }
  kick: { kind: 'shot' | 'pass'; power: number }
  receive: { at: Vec3 }
  lunge: { at: Vec3 }
  beat: { points: number }
  touch: { part: TouchPart; quality: TouchQuality; at: Vec3; speed: number }
  bounce: { speed: number; at: Vec3 }
  post: { speed: number; at: Vec3 }
  net: { speed: number; at: Vec3 }
  outcome: { record: ShotRecord; streak: number; score: number }
  matchEnd: { result: MatchResult }
}
