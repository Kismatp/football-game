import { BALL, CANNON, FIELD, FIXED_STEP, KEEPER, type Difficulty, type ShotType } from '../config/gameConfig'
import { clone, copy, lerp, v3, type Vec2, type Vec3 } from '../core/math'
import type { Rng } from '../core/rng'
import { integrateFlight } from './ball'
import type { ShotPlan } from './types'

export const muzzle = (): Vec3 => v3(CANNON.position.x, CANNON.muzzleHeight, CANNON.position.z)

interface Flight { atLine: Vec2; atKeeper: Vec2; keeperTime: number }

/** Fly an untouched ball to the goal line and report where it crosses each plane. */
export function simulateFlight(from: Vec3, velocity: Vec3, spin: Vec3, keeperZ: number = KEEPER.standZ): Flight {
  const pos = clone(from)
  const vel = clone(velocity)
  let atKeeper: Vec2 = { x: 0, y: 0 }
  let keeperTime = 0
  let t = 0
  const before = v3()
  while (pos.z < 0 && t < 4) {
    copy(before, pos)
    integrateFlight(pos, vel, spin, FIXED_STEP)
    t += FIXED_STEP
    if (before.z < keeperZ && pos.z >= keeperZ) {
      atKeeper = { x: pos.x, y: pos.y }
      keeperTime = t
    }
  }
  return { atLine: { x: pos.x, y: pos.y }, atKeeper, keeperTime }
}

/** Find the launch direction that lands a shot of this speed and spin on `target`. */
export function solveShot(
  target: Vec2, speed: number, spin: Vec3, from: Vec3 = muzzle(), keeperZ: number = KEEPER.standZ,
): Omit<ShotPlan, 'type' | 'target'> {
  const dist = Math.max(0.5, -from.z)
  let yaw = Math.atan2(target.x - from.x, dist)
  let pitch = 0.1
  let velocity = v3()
  let flight!: Flight
  for (let i = 0; i < 20; i++) {
    velocity = v3(
      Math.sin(yaw) * Math.cos(pitch) * speed,
      Math.sin(pitch) * speed,
      Math.cos(yaw) * Math.cos(pitch) * speed,
    )
    flight = simulateFlight(from, velocity, spin, keeperZ)
    const ex = target.x - flight.atLine.x
    const ey = target.y - flight.atLine.y
    if (Math.abs(ex) < 0.004 && Math.abs(ey) < 0.004) break
    // Shots from an angle travel further, so scale the correction by the true range.
    const c = Math.cos(yaw)
    yaw += (ex * c * c) / dist
    pitch += (ey * c) / dist
  }
  return { arrival: flight.atKeeper, arrivalTime: flight.keeperTime, speed, velocity, spin }
}

function pickTarget(type: ShotType, spread: number, rng: Rng): Vec2 {
  const halfW = FIELD.goalWidth / 2
  const side = rng.sign()
  // Bias outwards: most shots make the keeper move, a few come straight at them.
  const x = side * lerp(0.15, 1, Math.sqrt(rng.next())) * spread * (halfW - BALL.radius * 2)
  switch (type) {
    case 'low': return { x, y: rng.range(0.18, 0.5) }
    case 'top': return { x, y: rng.range(1.65, 2.2) }
    case 'woodwork':
      return rng.next() < 0.65
        ? { x: side * (halfW + FIELD.postRadius), y: rng.range(0.5, 1.9) }
        : { x: x * 0.7, y: FIELD.goalHeight + FIELD.postRadius }
    default: return { x, y: rng.range(0.5, 1.65) }
  }
}

/** `progress` runs 0..1 across the session, so later shots are harder. */
export function planShot(difficulty: Difficulty, progress: number, rng: Rng): ShotPlan {
  const type = rng.weighted(difficulty.mix)
  const target = pickTarget(type, lerp(...difficulty.spread, progress), rng)
  const speed = lerp(...difficulty.speed, progress) * rng.range(0.95, 1.05)
  // Curlers start on one line and bend towards their corner.
  const spin = v3(
    rng.range(-6, 2),
    type === 'curler' ? Math.sign(target.x || 1) * rng.range(28, 44) : rng.range(-4, 4),
    0,
  )
  return { type, target, ...solveShot(target, speed, spin) }
}
