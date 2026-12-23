import { BALL, KEEPER } from '../config/gameConfig'
import {
  add, addScaled, clamp, clone, closestOnSegment, copy, damp, distance, dot, length, lerp, scale, set, smoothstep, sub, v3,
  type Vec2, type Vec3,
} from '../core/math'
import { integrateFlight, type Ball } from './ball'
import type { KeeperAttributes, KeeperIntent, TouchPart, TouchQuality } from './types'

/** Joint positions in world space. The renderer hangs a body on these; collisions use the same points. */
export interface KeeperPose {
  hip: Vec3
  chest: Vec3
  head: Vec3
  handL: Vec3
  handR: Vec3
  footL: Vec3
  footR: Vec3
}
export type Joint = keyof KeeperPose
export const JOINTS: Joint[] = ['hip', 'chest', 'head', 'handL', 'handR', 'footL', 'footR']
const newPose = (): KeeperPose =>
  Object.fromEntries(JOINTS.map((j) => [j, v3()])) as unknown as KeeperPose

export interface KeeperTuning {
  diveTime: number
  diveTravel: number
  shuffleSpeed: number
  /** Shots slower than this can be held rather than parried (m/s). */
  catchSpeed: number
}

/** The one place attributes become physical ability. */
export function tuningFrom(a: KeeperAttributes): KeeperTuning {
  return {
    diveTime: lerp(0.62, 0.4, a.diving / 100),
    diveTravel: lerp(1.45, 2.15, a.reach / 100),
    shuffleSpeed: lerp(1.6, 3.4, a.footwork / 100),
    catchSpeed: lerp(11, 25, a.handling / 100),
  }
}

export interface TouchResult { part: TouchPart; quality: TouchQuality; at: Vec3; speed: number }

type BodyPart = [Joint, Joint, number]
const HAND_REACH = KEEPER.handRadius + BALL.radius
const BODY_PARTS: BodyPart[] = [
  ['chest', 'handL', 0.08],
  ['chest', 'handR', 0.08],
  ['hip', 'chest', 0.2],
  ['head', 'head', 0.15],
  ['hip', 'footL', 0.1],
  ['hip', 'footR', 0.1],
]

/** Bounce the ball off a body. True if it hit. Bodies are soft, so blocks lose most of their pace. */
export function blockWithBody(ball: Ball, pose: KeeperPose, parts: BodyPart[]): boolean {
  for (const [a, b, r] of parts) {
    const n = sub(ball.pos, closestOnSegment(ball.pos, pose[a], pose[b]))
    const d = length(n)
    const min = r + BALL.radius
    if (d >= min || d === 0) continue
    const unit = scale(n, 1 / d)
    addScaled(ball.pos, unit, min - d)
    const vn = dot(ball.vel, unit)
    if (vn >= 0) continue
    addScaled(ball.vel, unit, -1.4 * vn)
    ball.vel.z = Math.min(ball.vel.z * 0.4, -2)
    return true
  }
  return false
}
/** Outfielders have no gloves to reach with, so arms are left out. */
export const OUTFIELD_PARTS: BodyPart[] = [
  ['hip', 'chest', 0.2], ['head', 'head', 0.15], ['hip', 'footL', 0.11], ['hip', 'footR', 0.11],
]

export class Keeper {
  readonly pose = newPose()
  readonly prevPose = newPose()
  state: 'ready' | 'diving' = 'ready'
  /** Sideways body angle; + leans right. */
  roll = 0
  lean: Vec2 = { x: 0, y: 0 }

  private x = 0
  private z: number = KEEPER.standZ
  private diveDir: Vec2 = { x: 0, y: 0 }
  private diveClock = 0
  private diveTravel = 0
  private touchCooldown = 0
  private time = 0

  constructor(private readonly tuning: KeeperTuning, private readonly assist: number) {
    this.reset()
  }

  reset(): void {
    this.state = 'ready'
    this.x = 0
    this.z = KEEPER.standZ
    this.lean = { x: 0, y: 0 }
    this.diveClock = 0
    this.touchCooldown = 0
    this.computePose(null)
    for (const j of JOINTS) copy(this.prevPose[j], this.pose[j])
  }

  /** Where he is standing. */
  get position(): Vec3 { return v3(this.x, 0, this.z) }

  /** Come off the line (or retreat) to narrow the angle. Only while on his feet. */
  advance(toZ: number, speed: number, dt: number): void {
    if (this.state !== 'ready') return
    const step = speed * dt
    this.z += clamp(Math.min(toZ, KEEPER.standZ) - this.z, -step, step)
  }

  /** `guess` commits to a full-length dive without judging the ball, as keepers do on penalties. */
  dive(dir: Vec2, ball: Ball, guess = false): boolean {
    const m = Math.hypot(dir.x, dir.y)
    if (this.state !== 'ready' || m < 0.01) return false
    this.diveDir = { x: dir.x / m, y: dir.y / m }
    this.diveClock = 0
    this.state = 'diving'
    this.diveTravel = guess ? this.tuning.diveTravel : this.judgeTravel(ball)
    return true
  }

  /**
   * The player picks direction and timing; the keeper judges distance. Going the right way means
   * diving to the ball rather than past it. Going the wrong way is a full, wasted dive.
   */
  private judgeTravel(ball: Ball): number {
    const full = this.tuning.diveTravel
    if (ball.state !== 'live' || Math.abs(this.diveDir.x) < 0.1) return full
    const pos = clone(ball.pos)
    const vel = clone(ball.vel)
    for (let i = 0; i < 200 && pos.z < this.z; i++) integrateFlight(pos, vel, ball.spin, 1 / 60)
    const needed = (pos.x - this.x) * Math.sign(this.diveDir.x)
    if (needed < 0) return full
    const bodyLength = Math.sin(this.diveRoll()) * (KEEPER.torso + KEEPER.arm)
    return clamp(needed - bodyLength, 0.15, full)
  }

  /** How far over the body tips: flat for low dives, steeper for the top corners. */
  private diveRoll(): number {
    return smoothstep(0.1, 0.6, Math.abs(this.diveDir.x)) * clamp(1.4 - this.diveDir.y * 0.7, 0, 1.55)
  }

  step(dt: number, intent: KeeperIntent, ball: Ball): void {
    for (const j of JOINTS) copy(this.prevPose[j], this.pose[j])
    this.time += dt
    this.touchCooldown = Math.max(0, this.touchCooldown - dt)
    if (this.state === 'ready') {
      const k = damp(12, dt)
      this.lean.x = lerp(this.lean.x, clamp(intent.lean.x, -1, 1), k)
      this.lean.y = lerp(this.lean.y, clamp(intent.lean.y, -1, 1), k)
      this.x = clamp(this.x + this.lean.x * this.tuning.shuffleSpeed * dt, -KEEPER.maxShuffle, KEEPER.maxShuffle)
    } else {
      this.diveClock += dt
    }
    this.computePose(ball)
  }

  private computePose(ball: Ball | null): void {
    if (this.state === 'ready') this.poseReady()
    else this.poseDive()
    this.reachForBall(ball)
  }

  private poseReady(): void {
    const { pose: p, lean } = this
    const z = this.z
    const bob = Math.sin(this.time * 5) * 0.012
    const down = Math.max(0, -lean.y)
    this.roll = lean.x * 0.22
    const hipY = KEEPER.leg - KEEPER.crouch - down * 0.22 + bob
    const s = Math.sin(this.roll)
    const c = Math.cos(this.roll)
    set(p.hip, this.x, hipY, z)
    set(p.chest, this.x + s * KEEPER.torso, hipY + c * KEEPER.torso, z - 0.14)
    set(p.head, p.chest.x + s * KEEPER.neck, p.chest.y + c * KEEPER.neck, z - 0.18)
    const handY = p.chest.y - 0.16 + lean.y * 0.3
    set(p.handL, p.chest.x - 0.36, handY, z - 0.52)
    set(p.handR, p.chest.x + 0.36, handY, z - 0.52)
    // Feet step with the shuffle instead of sliding.
    const stride = Math.abs(lean.x) > 0.15 ? Math.sin(this.time * 13) * 0.07 : 0
    set(p.footL, this.x - 0.27 - stride, 0.06 + Math.max(0, stride), z + 0.02)
    set(p.footR, this.x + 0.27 + stride, 0.06 + Math.max(0, -stride), z + 0.02)
  }

  private poseDive(): void {
    const { pose: p, diveDir: d } = this
    const { diveTime } = this.tuning
    const { diveTravel } = this
    const t = Math.max(0, this.diveClock - KEEPER.windup)
    const u = clamp(t / diveTime, 0, 1)
    const ease = 1 - Math.pow(1 - u, 2)
    const after = Math.max(0, t - diveTime)

    const side = smoothstep(0.1, 0.6, Math.abs(d.x))
    const dirX = Math.sign(d.x) || 1
    const standHip = KEEPER.leg - KEEPER.crouch

    this.roll = dirX * this.diveRoll() * ease

    const topHip = d.y >= 0
      ? standHip + d.y * lerp(0.62, 0.95, side) + 0.08 * side
      : Math.max(0.24, standHip + d.y * 0.62)
    const slide = 0.35 * (1 - Math.exp(-4 * after))
    const x = this.x + dirX * side * (diveTravel * ease + slide)
    const landed = lerp(standHip, 0.22, side)
    const airborne = lerp(standHip, topHip, ease)
    // Hang for a beat at full stretch, then gravity takes over.
    const fall = 0.5 * BALL.gravity * after * after
    const y = d.y >= 0 || side > 0.5 ? Math.max(Math.min(landed, topHip), airborne - fall) : airborne

    const s = Math.sin(this.roll)
    const c = Math.cos(this.roll)
    const z = this.z - 0.12 * ease
    set(p.hip, x, y, z)
    set(p.chest, x + s * KEEPER.torso, y + c * KEEPER.torso, z - 0.08)
    set(p.head, p.chest.x + s * KEEPER.neck, p.chest.y + c * KEEPER.neck, z - 0.08)

    // Arms: extended along the body for dives and jumps, down in front for a straight-down smother.
    const smother = smoothstep(0.3, 0.9, -d.y) * (1 - side)
    const spread = lerp(0.17, 0.12, side)
    for (const [hand, sgn] of [[p.handL, -1], [p.handR, 1]] as const) {
      const ex = p.chest.x + s * KEEPER.arm + c * spread * sgn
      const ey = p.chest.y + c * KEEPER.arm - s * spread * sgn
      const reachX = lerp(ex, x + sgn * 0.17, smother)
      const reachY = lerp(ey, 0.17, smother)
      const reachZ = lerp(z - 0.24, z - 0.5, smother)
      // Hands lead the dive: they leave the set position relative to the chest and extend early.
      const lead = Math.pow(ease, 0.7)
      set(hand,
        lerp(p.chest.x + sgn * 0.36, reachX, lead),
        Math.max(0.13, lerp(p.chest.y - 0.16, reachY, lead)),
        lerp(this.z - 0.52, reachZ, lead))
    }

    // Legs trail the body, or tuck and spread to close the gap on a smother.
    for (const [foot, sgn] of [[p.footL, -1], [p.footR, 1]] as const) {
      const splay = lerp(0.24, 0.12, side)
      const fx = x - s * KEEPER.leg + c * splay * sgn
      const fy = y - c * KEEPER.leg - s * splay * sgn
      set(foot, lerp(fx, x + sgn * 0.5, smother), Math.max(0.06, lerp(fy, 0.06, smother)), this.z + 0.12 * ease)
    }
  }

  /** Real keepers correct late. The gloves bend towards an arriving ball, but only so far. */
  private reachForBall(ball: Ball | null): void {
    if (!ball || ball.state === 'hidden') return
    const { handL, handR, chest } = this.pose
    if (ball.state === 'held') {
      set(handL, ball.pos.x - BALL.radius, ball.pos.y, ball.pos.z)
      set(handR, ball.pos.x + BALL.radius, ball.pos.y, ball.pos.z)
      return
    }
    const mid = scale(add(handL, handR), 0.5)
    if (ball.vel.z <= 0.5 || ball.pos.z > mid.z + BALL.radius) return
    const eta = Math.max(0, (mid.z - ball.pos.z) / ball.vel.z)
    if (eta > 0.22) return
    const at = v3(ball.pos.x + ball.vel.x * eta, Math.max(BALL.radius, ball.pos.y + ball.vel.y * eta), mid.z)
    const gap = sub(at, mid)
    gap.z = 0
    const d = length(gap)
    if (d > this.assist * 2.2) return
    const pull = Math.min(1, this.assist / Math.max(d, 0.001)) * smoothstep(0.22, 0.04, eta)
    for (const h of [handL, handR]) {
      addScaled(h, gap, pull)
      // Never let the correction stretch an arm beyond its length.
      const arm = sub(h, chest)
      const len = length(arm)
      const max = KEEPER.arm + 0.22
      if (len > max) copy(h, addScaled(clone(chest), arm, max / len))
    }
  }

  /** Resolve ball contact. Changes the ball and reports what kind of touch it was. */
  touch(ball: Ball): TouchResult | null {
    if (ball.state !== 'live' || this.touchCooldown > 0 || ball.inGoal) return null
    const { handL, handR } = this.pose
    const speed = length(ball.vel)
    const at = clone(ball.pos)

    const gloves = closestOnSegment(ball.pos, handL, handR)
    if (distance(ball.pos, gloves) < HAND_REACH) {
      // How far off-centre the ball meets the gloves, ignoring distance along its path.
      const rel = sub(ball.pos, gloves)
      const along = speed > 0 ? dot(rel, ball.vel) / (speed * speed) : 0
      const miss = length(addScaled(rel, ball.vel, -along))
      this.touchCooldown = 0.12
      return { part: 'hands', quality: this.handleGloves(ball, gloves, miss / HAND_REACH, speed), at, speed }
    }
    if (blockWithBody(ball, this.pose, BODY_PARTS)) {
      this.touchCooldown = 0.12
      return { part: 'body', quality: 'block', at, speed }
    }
    return null
  }

  /**
   * `offset` is 0 for the middle of the gloves and 1 for the very edge.
   * Clean contact is held, firm contact is pushed away, a fingertip only bends the shot.
   */
  private handleGloves(ball: Ball, gloves: Vec3, offset: number, speed: number): TouchQuality {
    const { vel, pos } = ball
    const outX = Math.sign(pos.x - this.pose.chest.x) || 1
    if (offset > 0.86) {
      const up = pos.y >= gloves.y ? 1 : -0.4
      vel.x = vel.x * 0.8 + outX * 3.2
      vel.y += 3.4 * up
      vel.z *= 0.68
      return 'fingertip'
    }
    if (speed < this.tuning.catchSpeed * (1 - offset * 0.7)) {
      ball.state = 'held'
      set(vel, 0, 0, 0)
      set(ball.spin, 0, 0, 0)
      return 'catch'
    }
    vel.x = vel.x * 0.3 + outX * lerp(1.5, 4.5, offset)
    vel.y = Math.abs(vel.y) * 0.3 + lerp(1.4, 3, offset)
    vel.z = -Math.max(2.5, vel.z * 0.28)
    ball.spin.y *= -0.3
    return 'parry'
  }

  /** Keep a caught ball in the gloves as the body lands. */
  carry(ball: Ball): void {
    if (ball.state !== 'held') return
    const { chest, head } = this.pose
    const target = add(chest, scale(sub(head, chest), 0.9))
    target.z -= 0.42
    target.y = Math.max(BALL.radius, target.y)
    const k = 0.09
    set(ball.pos, lerp(ball.pos.x, target.x, k), lerp(ball.pos.y, target.y, k), lerp(ball.pos.z, target.z, k))
  }
}
