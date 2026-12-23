import type { AttackLevel } from '../config/attackConfig'
import { FIELD, KEEPER } from '../config/gameConfig'
import { clamp, v3, type Vec2, type Vec3 } from '../core/math'
import type { Rng } from '../core/rng'
import type { Ball } from './ball'
import type { ChanceKind } from './chances'
import type { Keeper } from './keeper'
import { simulateFlight } from './shooter'
import { IDLE_INTENT, type KeeperIntent } from './types'

/** Plays the goalkeeper with human limits: he reacts late, misreads some shots and is fooled by swerve. */
export class KeeperBrain {
  private decision: { at: number; dir: Vec2 } | null = null
  private clock = 0

  constructor(private readonly cfg: AttackLevel['keeper'], private readonly rng: Rng) {}

  reset(): void {
    this.decision = null
    this.clock = 0
  }

  /** Called once, as the ball is struck. */
  onShot(from: Vec3, velocity: Vec3, spin: Vec3, keeper: Keeper, kind: ChanceKind): void {
    const { cfg, rng } = this
    const me = keeper.position
    // He judges the line off the boot. Bend is hard to see from there, and better keepers spot it more often.
    const read = simulateFlight(from, velocity, rng.next() < cfg.bendRead ? spin : v3(), me.z)
    const dx = read.atKeeper.x - me.x
    const y = read.atKeeper.y
    let side = Math.abs(dx) < 0.45 ? 0 : Math.sign(dx)
    let height = y > 1.55 ? 1 : y < 0.6 ? -1 : 0
    if (rng.next() < cfg.misread) height = height ? 0 : rng.sign()
    let at = cfg.reaction + rng.range(-cfg.jitter, cfg.jitter)
    // He picks the ball up late when it comes past a wall.
    if (kind === 'freekick') at += 0.24
    if (kind === 'penalty') {
      // Penalties are too quick to react to, so he goes early and guesses.
      if (rng.next() > cfg.penaltyRead) side = side ? (rng.next() < 0.75 ? -side : 0) : rng.sign()
      at = rng.range(0.02, 0.14)
    }
    this.clock = 0
    const wide = Math.abs(read.atLine.x) > FIELD.goalWidth / 2 + 0.8 || read.atLine.y > FIELD.goalHeight + 0.7
    if (wide || (!side && height === 0)) return
    // No sense leaving the ground long before a slow shot arrives.
    at = Math.max(at, read.keeperTime - 0.62)
    this.decision = { at, dir: { x: side, y: height } }
  }

  /** `danger` is true when an attacker is through on goal. */
  think(dt: number, keeper: Keeper, ball: Ball, danger: boolean): KeeperIntent {
    this.clock += dt
    if (this.decision) {
      return this.clock >= this.decision.at ? { lean: { x: 0, y: 0 }, dive: this.decision.dir } : IDLE_INTENT
    }
    const me = keeper.position
    const gap = -ball.pos.z
    const out = danger && gap < 16 ? this.cfg.rush : 0
    keeper.advance(KEEPER.standZ - out, 3.4, dt)
    // Stand on the line between the ball and the middle of the goal.
    const want = gap > 1 ? (ball.pos.x * -me.z) / gap : 0
    return { lean: { x: clamp((want - me.x) * 2.5, -0.8, 0.8), y: 0 }, dive: null }
  }
}
