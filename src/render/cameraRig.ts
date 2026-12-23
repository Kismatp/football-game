import * as THREE from 'three'
import { CAMERA, CANNON, KEEPER } from '../config/gameConfig'
import { clamp, damp, lerp, type Vec3 } from '../core/math'
import type { MatchSim } from '../sim/match'

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const MAX_TURN = 7.5

/**
 * The reference's signature: over the keeper's head, trailing dives slightly, and whipping round
 * to follow the ball into the net.
 */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.05, 420)
  reducedMotion = false
  private pos = new THREE.Vector3(3, 1.6, -7)
  private yaw = Math.PI
  private pitch = 0
  private roll = 0
  private trauma = 0
  private time = 0

  shake(amount: number): void { this.trauma = Math.min(1, this.trauma + amount) }

  resize(aspect: number): void {
    const half = (deg: number) => Math.tan(THREE.MathUtils.degToRad(deg / 2))
    const forWidth = THREE.MathUtils.radToDeg(2 * Math.atan(half(CAMERA.minHorizontalFov) / aspect))
    this.camera.aspect = aspect
    this.camera.fov = clamp(Math.max(CAMERA.fov, forWidth), CAMERA.fov, 86)
    this.camera.updateProjectionMatrix()
  }

  update(dt: number, sim: MatchSim, head: THREE.Vector3, ball: Vec3, keeperRoll: number): void {
    this.time += dt
    const goalPos = new THREE.Vector3()
    const look = new THREE.Vector3()
    let follow: number = CAMERA.followRate
    let turn: number = CAMERA.turnRate.ready
    let roll = 0
    const last = sim.records[sim.records.length - 1]
    const { offset } = CAMERA
    const standing = KEEPER.leg - KEEPER.crouch + KEEPER.torso + KEEPER.neck

    if (sim.phase === 'idle' || sim.phase === 'finished') {
      // Menus: a slow drift in front of the keeper.
      const a = Math.sin(this.time * 0.22) * 0.5
      goalPos.set(Math.sin(a) * 4.4 + 0.5, 1.5, KEEPER.standZ - Math.cos(a) * 4.4)
      look.set(1.35, 1.1, KEEPER.standZ)
      follow = 2.2
      turn = 3
    } else if (sim.phase === 'outcome' && (last.outcome === 'goal' || last.outcome === 'catch')) {
      // Step out in front to see the net bulge, or the ball held.
      const caught = last.outcome === 'catch'
      goalPos.set(head.x * (caught ? 0.5 : 0.35), 1.75, caught ? -4.6 : -3.5)
      look.set(ball.x, caught ? Math.max(0.7, ball.y) : ball.y + 0.25, ball.z)
      follow = 4.5
      turn = CAMERA.turnRate.outcome
    } else {
      goalPos.set(head.x * 0.85, lerp(standing, head.y, 0.5) + offset.y, KEEPER.standZ + offset.z)
      const tracking = (sim.phase === 'flight' && sim.phaseTime > 0.05) || sim.phase === 'outcome'
      if (tracking) {
        look.set(ball.x, ball.y, ball.z)
        turn = CAMERA.turnRate.flight
        if (sim.phase === 'outcome') {
          // Ease back so the keeper on the ground and the loose ball share the frame.
          goalPos.x = head.x * 0.7
          goalPos.y = 1.75
          goalPos.z += 0.55
          look.lerp(head, 0.42)
        }
      } else {
        const lean = sim.keeper.lean
        look.set(CANNON.position.x + lean.x * 4.5, 1.1 + lean.y * 2, CANNON.position.z)
      }
      if (sim.phase !== 'outcome') roll = -keeperRoll * CAMERA.diveRoll
    }

    this.pos.lerp(goalPos, damp(follow, dt))
    const dx = look.x - this.pos.x
    const dy = look.y - this.pos.y
    const dz = look.z - this.pos.z
    const flat = Math.hypot(dx, dz)
    // Straight overhead has no meaningful heading, so hold the current one.
    const wantYaw = flat > 0.35 ? Math.atan2(dx, -dz) : this.yaw
    const wantPitch = clamp(Math.atan2(dy, Math.max(flat, 0.35)), -0.75, 0.6)
    const k = damp(turn, dt)
    this.yaw = wrap(this.yaw + clamp(wrap(wantYaw - this.yaw) * k, -MAX_TURN * dt, MAX_TURN * dt))
    this.pitch += (wantPitch - this.pitch) * k
    this.roll += ((this.reducedMotion ? 0 : roll) - this.roll) * damp(8, dt)

    this.trauma = Math.max(0, this.trauma - dt * 1.9)
    const s = this.reducedMotion ? 0 : this.trauma * this.trauma
    const wobble = (n: number) => Math.sin(this.time * (31 + n * 7) + n * 2) * s
    this.camera.position.copy(this.pos)
    this.camera.rotation.set(this.pitch + wobble(1) * 0.03, -this.yaw + wobble(2) * 0.03, this.roll + wobble(3) * 0.035, 'YXZ')
  }
}
