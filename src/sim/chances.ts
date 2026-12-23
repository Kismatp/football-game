import { CHANCE, type AttackLevel } from '../config/attackConfig'
import { lerp } from '../core/math'
import type { Rng } from '../core/rng'
import type { Flat } from './outfielder'

export type ChanceKind = 'penalty' | 'freekick' | 'breakaway' | 'cutback' | 'solo' | 'pair' | 'overload'

export interface Chance {
  kind: ChanceKind
  label: string
  /** Set pieces wait for the shot; everything else is live. */
  setPiece: boolean
  limit: number
  ball: Flat
  active: Flat
  mates: Flat[]
  defenders: Flat[]
  wall: Flat[]
  /** Who starts with the ball. null for a dead ball. */
  owner: 'active' | 'mate' | null
}

const ORDER: Record<'striker' | 'attack', ChanceKind[]> = {
  striker: ['penalty', 'breakaway', 'freekick', 'cutback', 'breakaway', 'freekick', 'cutback', 'penalty', 'cutback', 'freekick'],
  attack: ['pair', 'solo', 'pair', 'overload', 'solo', 'overload', 'pair', 'overload'],
}

export const chanceKind = (mode: 'striker' | 'attack', index: number): ChanceKind => ORDER[mode][index % ORDER[mode].length]

export function buildChance(kind: ChanceKind, level: AttackLevel, progress: number, rng: Rng): Chance {
  const side = rng.sign()
  const base = { setPiece: false, mates: [], defenders: [], wall: [], limit: CHANCE.timeLimit.attack as number }
  switch (kind) {
    case 'penalty':
      return {
        ...base, kind, label: 'Penalty', setPiece: true, limit: CHANCE.timeLimit.set, owner: null,
        ball: { x: 0, z: -11 }, active: { x: 0.9, z: -13.4 },
      }
    case 'freekick': {
      const z = -lerp(18, 24, rng.next())
      const x = side * rng.range(1.5, 7)
      const range = Math.hypot(x, z)
      const ux = -x / range
      const uz = -z / range
      // The wall covers the near half of the goal; the keeper takes the rest.
      const cx = x + ux * 8.6 + side * 0.55
      const cz = z + uz * 8.6
      const wall = Array.from({ length: level.wall }, (_, i) => {
        const o = (i - (level.wall - 1) / 2) * 0.56
        return { x: cx + uz * o, z: cz - ux * o }
      })
      return {
        ...base, kind, label: 'Free kick', setPiece: true, limit: CHANCE.timeLimit.set, owner: null, wall,
        ball: { x, z }, active: { x: x - ux * 2.6 + uz * 0.9, z: z - uz * 2.6 },
      }
    }
    case 'breakaway': {
      const x = side * rng.range(1, 7)
      return {
        ...base, kind, label: 'Through on goal', limit: CHANCE.timeLimit.open, owner: 'active',
        ball: { x, z: -26.4 }, active: { x, z: -27 },
        defenders: [{ x: x + side * 2.5, z: -30.5 + progress }],
      }
    }
    case 'cutback':
      return {
        ...base, kind, label: 'Cut-back', limit: CHANCE.timeLimit.open, owner: 'mate',
        ball: { x: side * 12.4, z: -7 }, active: { x: -side * 2.5, z: -23 },
        mates: [{ x: side * 13, z: -7.4 }],
        defenders: [{ x: side * 0.5, z: -8 }],
      }
    case 'solo': {
      const x = side * rng.range(0, 8)
      return {
        ...base, kind, label: 'One on one', owner: 'active',
        ball: { x, z: -31.4 }, active: { x, z: -32 },
        defenders: [{ x: x * 0.7, z: -21 }],
      }
    }
    case 'pair':
      return {
        ...base, kind, label: 'Two on one', owner: 'active',
        ball: { x: side * 4, z: -31.4 }, active: { x: side * 4, z: -32 },
        mates: [{ x: -side * 6, z: -29 }],
        defenders: [{ x: side * 2, z: -20 }],
      }
    case 'overload':
      return {
        ...base, kind, label: 'Three on two', owner: 'active',
        ball: { x: 0, z: -32.4 }, active: { x: 0, z: -33 },
        mates: [{ x: -8.5, z: -30 }, { x: 8.5, z: -30 }],
        defenders: [{ x: side * 0.8, z: -21.5 }, { x: -side * 5, z: -17 }],
      }
  }
}
