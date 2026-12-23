import type { KeeperAttributes } from '../sim/types'
import type { DifficultyId } from './gameConfig'

/** Tunables for the attacking modes. Units and axes as in gameConfig.ts. */
export const OUTFIELD = {
  run: 5.7,
  sprint: 7.3,
  accel: 26,
  /** The controlled player changes direction faster, so cuts feel immediate. */
  cutAccel: 48,
  /** Turning with the ball is slower at full pace. */
  turnRate: { run: 11, sprint: 6 },
  /** How far ahead the ball sits when dribbling. */
  touch: { run: 0.55, sprint: 0.95 },
  receiveRadius: 0.85,
  kickWindup: 0.14,
  bodyRadius: 0.32,
  halfWidth: 27,
  /** Attackers cannot run the ball over the line; they have to finish. */
  frontZ: -2.6,
  backZ: -40,
} as const

export const SHOT = {
  speed: [15, 31] as [number, number],
  spin: 58,
  /** Scatter in metres for a clean strike, plus what full power, pressure and running add. */
  scatter: { base: 0.1, overhit: 0.55, pressure: 0.25, running: 0.08 },
} as const

export const PASS = { arrive: 6.5, max: 19, scatter: 0.35 } as const

export const CHANCE = {
  counts: { striker: 10, attack: 8 },
  intro: 1.2,
  set: 0.7,
  outcome: { scored: 2.6, other: 1.8 },
  timeLimit: { set: 12, open: 7, attack: 14 },
} as const

export interface AttackLevel {
  blurb: { striker: string; attack: string }
  keeper: {
    attributes: KeeperAttributes
    /** Seconds before he moves, and how much that varies. */
    reaction: number
    jitter: number
    /** Chance of picking the wrong height, and of guessing right on a penalty. */
    misread: number
    penaltyRead: number
    /** Chance of reading a bending shot properly instead of being fooled by it. */
    bendRead: number
    /** How far he comes out to narrow the angle (m). */
    rush: number
  }
  defender: {
    speed: number
    /** Warning before the lunge. */
    telegraph: number
    lungeRange: number
    recover: number
    cooldown: number
  }
  wall: number
  /** Shots aimed just outside the frame are pulled in by up to this much (m). */
  aimAssist: number
}

export const ATTACK_LEVELS: Record<DifficultyId, AttackLevel> = {
  rookie: {
    blurb: { striker: 'Slow keeper, forgiving aim', attack: 'Defenders dive in early' },
    keeper: {
      attributes: { diving: 35, reach: 35, handling: 45, footwork: 40 },
      reaction: 0.4, jitter: 0.12, misread: 0.3, penaltyRead: 0.4, bendRead: 0.2, rush: 1.5,
    },
    defender: { speed: 4.3, telegraph: 0.5, lungeRange: 2.1, recover: 1.3, cooldown: 0.7 },
    wall: 3, aimAssist: 0.6,
  },
  pro: {
    blurb: { striker: 'Sharp keeper, honest aim', attack: 'Quicker feet, fewer gifts' },
    keeper: {
      attributes: { diving: 58, reach: 55, handling: 60, footwork: 60 },
      reaction: 0.31, jitter: 0.1, misread: 0.2, penaltyRead: 0.5, bendRead: 0.5, rush: 2.5,
    },
    defender: { speed: 5.1, telegraph: 0.42, lungeRange: 1.9, recover: 1, cooldown: 0.9 },
    wall: 4, aimAssist: 0.25,
  },
  legend: {
    blurb: { striker: 'Only the corners will do', attack: 'They wait for your mistake' },
    keeper: {
      attributes: { diving: 80, reach: 75, handling: 75, footwork: 80 },
      reaction: 0.25, jitter: 0.07, misread: 0.12, penaltyRead: 0.62, bendRead: 0.75, rush: 3.4,
    },
    defender: { speed: 5.7, telegraph: 0.36, lungeRange: 1.7, recover: 0.8, cooldown: 1.1 },
    wall: 5, aimAssist: 0,
  },
}
