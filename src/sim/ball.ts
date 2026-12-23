import { BALL, FIELD } from '../config/gameConfig'
import { addScaled, closestOnSegment, copy, dot, length, sub, v3, type Vec3 } from '../core/math'

export interface BallListener {
  onBounce?(speed: number): void
  onPost?(speed: number): void
  onNet?(speed: number): void
}

const HALF_W = FIELD.goalWidth / 2
const POST_X = HALF_W + FIELD.postRadius
const BAR_Y = FIELD.goalHeight + FIELD.postRadius
const FRAME: [Vec3, Vec3][] = [
  [v3(-POST_X, 0, 0), v3(-POST_X, BAR_Y, 0)],
  [v3(POST_X, 0, 0), v3(POST_X, BAR_Y, 0)],
  [v3(-POST_X, BAR_Y, 0), v3(POST_X, BAR_Y, 0)],
]

/** Flight forces only: gravity, air drag and spin (Magnus). Shared with the shot solver. */
export function integrateFlight(pos: Vec3, vel: Vec3, spin: Vec3, dt: number): void {
  const s = length(vel)
  const d = BALL.drag * s
  const m = BALL.magnus
  const ax = -vel.x * d + m * (spin.y * vel.z - spin.z * vel.y)
  const ay = -vel.y * d + m * (spin.z * vel.x - spin.x * vel.z) - BALL.gravity
  const az = -vel.z * d + m * (spin.x * vel.y - spin.y * vel.x)
  vel.x += ax * dt
  vel.y += ay * dt
  vel.z += az * dt
  addScaled(pos, vel, dt)
}

export class Ball {
  readonly pos = v3()
  readonly prev = v3()
  readonly vel = v3()
  readonly spin = v3()
  /** hidden: in the cannon. live: simulated. held: caught by the keeper. */
  state: 'hidden' | 'live' | 'held' = 'hidden'
  /** The whole ball has crossed the line between the posts. */
  inGoal = false
  private netContact = false

  hide(): void {
    this.state = 'hidden'
    this.inGoal = false
    this.netContact = false
  }

  launch(pos: Vec3, vel: Vec3, spin: Vec3): void {
    copy(this.pos, pos)
    copy(this.prev, pos)
    copy(this.vel, vel)
    copy(this.spin, spin)
    this.state = 'live'
    this.inGoal = false
    this.netContact = false
  }

  step(dt: number, listener: BallListener = {}): void {
    copy(this.prev, this.pos)
    if (this.state !== 'live') return
    integrateFlight(this.pos, this.vel, this.spin, dt)
    this.collideGround(dt, listener)
    this.collideFrame(listener)
    this.checkLine()
    this.collideNet(dt, listener)
  }

  private collideGround(dt: number, l: BallListener): void {
    const { pos, vel, spin } = this
    if (pos.y >= BALL.radius) return
    pos.y = BALL.radius
    if (vel.y < -0.6) {
      l.onBounce?.(-vel.y)
      vel.y *= -BALL.bounce
      vel.x *= BALL.bounceFriction
      vel.z *= BALL.bounceFriction
    } else {
      vel.y = 0
      const s = Math.hypot(vel.x, vel.z)
      const k = s > 0 ? Math.max(0, s - BALL.rollFriction * dt) / s : 0
      vel.x *= k
      vel.z *= k
    }
    // On the turf the ball rolls: spin follows travel.
    spin.x = vel.z / BALL.radius
    spin.y *= 0.9
    spin.z = -vel.x / BALL.radius
  }

  private collideFrame(l: BallListener): void {
    for (const [a, b] of FRAME) {
      const n = sub(this.pos, closestOnSegment(this.pos, a, b))
      const d = length(n)
      const min = BALL.radius + FIELD.postRadius
      if (d >= min || d === 0) continue
      n.x /= d; n.y /= d; n.z /= d
      addScaled(this.pos, n, min - d)
      const vn = dot(this.vel, n)
      if (vn < 0) {
        addScaled(this.vel, n, -(1 + BALL.postBounce) * vn)
        if (vn < -1) l.onPost?.(-vn)
      }
    }
  }

  private checkLine(): void {
    if (this.inGoal) return
    const r = BALL.radius
    if (this.prev.z <= r && this.pos.z > r && Math.abs(this.pos.x) < HALF_W && this.pos.y < FIELD.goalHeight) {
      this.inGoal = true
    }
  }

  /** The net is a soft wall: it gives, soaks up the pace, then drops the ball. */
  private collideNet(dt: number, l: BallListener): void {
    const { pos, vel } = this
    const r = BALL.radius
    if (pos.z < -r) {
      this.netContact = false
      return
    }
    const sideL = -HALF_W - pos.x + r
    const sideR = pos.x - HALF_W + r
    const top = pos.y - FIELD.goalHeight + r
    const back = pos.z - FIELD.goalDepth + r
    let touching = false

    const push = (axis: 'x' | 'y' | 'z', outward: 1 | -1, depth: number) => {
      if (depth <= 0) return
      touching = true
      if (!this.netContact) l.onNet?.(length(vel))
      const { stiffness, damping, friction } = BALL.net
      const vOut = vel[axis] * outward
      vel[axis] -= outward * (stiffness * depth + damping * vOut) * dt
      const f = Math.max(0, 1 - friction * dt)
      if (axis !== 'x') vel.x *= f
      if (axis !== 'y') vel.y *= f
      if (axis !== 'z') vel.z *= f
    }

    if (this.inGoal) {
      if (pos.z > 0.25) {
        push('x', -1, sideL)
        push('x', 1, sideR)
        push('y', 1, top)
      }
      push('z', 1, back)
    } else if (pos.z > 0) {
      // Outside the goal: the same panels, hit from the other side.
      const gaps = [2 * r - sideL, 2 * r - sideR, 2 * r - top, 2 * r - back]
      const min = Math.min(...gaps)
      if (min > 0) {
        if (min === gaps[0]) push('x', 1, min)
        else if (min === gaps[1]) push('x', -1, min)
        else if (min === gaps[2]) push('y', -1, min)
        else push('z', -1, min)
      }
    }
    this.netContact = touching
  }
}
