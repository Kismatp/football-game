import { OUTFIELD } from '../config/attackConfig'
import { clamp, copy, damp, lerp, set, v3, type Vec3 } from '../core/math'
import { JOINTS, type Joint, type KeeperPose } from './keeper'

export type Action = 'move' | 'kick' | 'brace' | 'lunge' | 'recover' | 'cheer' | 'wall' | 'dejected'
export type Side = 'attack' | 'defence'
export interface Flat { x: number; z: number }

const makePose = (): KeeperPose => Object.fromEntries(JOINTS.map((j) => [j, v3()])) as unknown as KeeperPose
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Any player who is not in goal. Moves, turns and poses; decisions come from outside. */
export class Outfielder {
  readonly pos: Vec3
  readonly vel = v3()
  readonly pose = makePose()
  readonly prevPose = makePose()
  /** 0 faces the goal (+z). */
  heading: number
  action: Action = 'move'
  clock = 0
  /** Defenders: seconds until they may lunge again. */
  cooldown = 0
  /** Defenders: already gone past, so he only counts as beaten once. */
  beaten = false
  private gait = Math.random() * 6
  private readonly home: number
  /** Joints relative to the body (x right, y up, z forward), smoothed so actions blend. */
  private readonly local = makePose()

  constructor(readonly side: Side, readonly squad: number, x: number, z: number) {
    this.pos = v3(x, 0, z)
    this.home = side === 'attack' ? 0 : Math.PI
    this.heading = this.home
    this.pose_(1)
    for (const j of JOINTS) copy(this.prevPose[j], this.pose[j])
  }

  get forward(): Flat { return { x: Math.sin(this.heading), z: Math.cos(this.heading) } }
  get speed(): number { return Math.hypot(this.vel.x, this.vel.z) }

  do(action: Action): void {
    this.action = action
    this.clock = 0
  }

  /** `face` overrides the direction of travel, e.g. a defender backing off while watching the ball. */
  step(dt: number, want: Flat, turnRate = 12, face?: Flat, accel: number = OUTFIELD.accel): void {
    for (const j of JOINTS) copy(this.prevPose[j], this.pose[j])
    this.clock += dt
    this.cooldown = Math.max(0, this.cooldown - dt)
    const dx = want.x - this.vel.x
    const dz = want.z - this.vel.z
    const d = Math.hypot(dx, dz)
    const max = accel * dt
    const k = d > max ? max / d : 1
    this.vel.x += dx * k
    this.vel.z += dz * k
    this.pos.x = clamp(this.pos.x + this.vel.x * dt, -OUTFIELD.halfWidth, OUTFIELD.halfWidth)
    this.pos.z = clamp(this.pos.z + this.vel.z * dt, OUTFIELD.backZ, OUTFIELD.frontZ)

    const target = face
      ? Math.atan2(face.x - this.pos.x, face.z - this.pos.z)
      : this.speed > 0.5 ? Math.atan2(this.vel.x, this.vel.z) : this.heading
    const turn = wrap(target - this.heading)
    this.heading = wrap(this.heading + clamp(turn, -turnRate * dt, turnRate * dt))
    this.gait += dt * (Math.PI * 2) * (1.1 + this.speed * 0.27) * Math.min(1, this.speed)
    this.pose_(damp(22, dt))
  }

  private pose_(blend: number): void {
    const L = this.target()
    const sin = Math.sin(this.heading)
    const cos = Math.cos(this.heading)
    for (const j of JOINTS) {
      const l = this.local[j]
      const t = L[j]
      set(l, lerp(l.x, t.x, blend), lerp(l.y, t.y, blend), lerp(l.z, t.z, blend))
      // Right of travel is (-cos, sin) when forward is (sin, cos).
      set(this.pose[j], this.pos.x + sin * l.z - cos * l.x, l.y, this.pos.z + cos * l.z + sin * l.x)
    }
  }

  private target(): Record<Joint, Vec3> {
    const run = clamp(this.speed / 6, 0, 1)
    const s = Math.sin(this.gait)
    const c = Math.cos(this.gait)
    const hip = 0.86 + Math.abs(c) * 0.04 * run - 0.03 * run
    const lean = 0.05 + 0.16 * run
    const j: Record<Joint, Vec3> = {
      hip: v3(0, hip, 0),
      chest: v3(0, hip + 0.49, lean),
      head: v3(0, hip + 0.75, lean + 0.04),
      footL: v3(-0.13, 0.06 + Math.max(0, c) * 0.3 * run, s * 0.46 * run),
      footR: v3(0.13, 0.06 + Math.max(0, -c) * 0.3 * run, -s * 0.46 * run),
      handL: v3(-0.31, hip + lerp(0.02, 0.24, run) - s * 0.08 * run, 0.12 - s * 0.32 * run),
      handR: v3(0.31, hip + lerp(0.02, 0.24, run) + s * 0.08 * run, 0.12 + s * 0.32 * run),
    }
    const t = this.clock
    switch (this.action) {
      case 'kick': {
        const w = OUTFIELD.kickWindup
        const back = clamp(t / w, 0, 1)
        const through = clamp((t - w) / 0.16, 0, 1)
        j.footR = v3(0.1, lerp(lerp(0.1, 0.42, back), 0.62, through) - Math.sin(through * Math.PI) * 0.42, lerp(-0.62 * back, 0.72, through))
        j.footL = v3(-0.16, 0.06, 0.06)
        j.chest.z = lerp(-0.04, 0.16, through)
        set(j.handL, -0.62, hip + 0.42, lerp(0.35, -0.1, through))
        set(j.handR, 0.5, hip + 0.32, lerp(-0.3, 0.2, through))
        break
      }
      case 'brace':
        set(j.hip, 0, 0.66, -0.05)
        set(j.chest, 0, 1.1, 0.16)
        set(j.head, 0, 1.34, 0.24)
        set(j.handL, -0.6, 0.98, 0.2)
        set(j.handR, 0.6, 0.98, 0.2)
        set(j.footL, -0.3, 0.06, 0.05)
        set(j.footR, 0.3, 0.06, -0.12)
        break
      case 'lunge':
        set(j.hip, 0, 0.36, -0.1)
        set(j.chest, -0.06, 0.72, -0.38)
        set(j.head, -0.06, 0.96, -0.36)
        set(j.footR, 0.08, 0.1, 0.86)
        set(j.footL, -0.22, 0.12, 0.2)
        set(j.handL, -0.52, 0.42, -0.5)
        set(j.handR, 0.5, 0.8, -0.1)
        break
      case 'recover': {
        const up = clamp(t / 0.7, 0, 1)
        const h = lerp(0.42, hip, up * up)
        set(j.hip, 0, h, -0.05)
        set(j.chest, 0, h + 0.44, lerp(0.22, lean, up))
        set(j.head, 0, h + 0.68, lerp(0.34, lean, up))
        break
      }
      case 'wall': {
        const hop = Math.max(0, Math.sin(clamp((t - 0.12) / 0.5, 0, 1) * Math.PI)) * 0.28 * (this.jumping ? 1 : 0)
        for (const k of JOINTS) j[k].y += hop
        set(j.handL, -0.08, hip - 0.04 + hop, 0.2)
        set(j.handR, 0.08, hip - 0.04 + hop, 0.2)
        break
      }
      case 'cheer': {
        const hop = Math.abs(Math.sin(t * 6)) * 0.16 * (1 - run)
        for (const k of JOINTS) j[k].y += hop
        set(j.handL, -0.44, hip + 1.05 + hop, 0.1)
        set(j.handR, 0.44, hip + 1.05 + hop, 0.1)
        break
      }
      case 'dejected':
        set(j.handL, -0.12, hip + 0.8, 0.2)
        set(j.handR, 0.12, hip + 0.8, 0.2)
        j.chest.z = 0.16
        j.head.y -= 0.05
        j.head.z = 0.28
        break
    }
    return j
  }

  jumping = false
}
