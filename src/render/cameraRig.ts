import * as THREE from 'three'
import { CAMERA, CANNON, KEEPER } from '../config/gameConfig'
import { clamp, damp, lerp, type Vec3 } from '../core/math'
import type { AttackSim } from '../sim/attack'
import type { MatchSim } from '../sim/match'

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const MAX_TURN = 7.5

/** Smoothing, shake and lens. Subclasses only decide where to stand and what to look at. */
export abstract class CameraRig {
  readonly camera: THREE.PerspectiveCamera
  reducedMotion = false
  protected pos = new THREE.Vector3(3, 1.6, -7)
  protected time = 0
  private yaw = Math.PI
  private pitch = 0
  private roll = 0
  private trauma = 0
  private settled = false

  private aspect = 1

  /** fov is vertical; minWidth is the narrowest horizontal view, which matters on upright phones. */
  constructor(private fov: number, private minWidth: number) {
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 420)
  }

  /** Jump straight to the next position, like a TV cut, instead of travelling there. */
  protected cut(): void { this.settled = false }

  shake(amount: number): void { this.trauma = Math.min(1, this.trauma + amount) }

  resize(aspect: number): void {
    this.aspect = aspect
    const half = (deg: number) => Math.tan(THREE.MathUtils.degToRad(deg / 2))
    const forWidth = THREE.MathUtils.radToDeg(2 * Math.atan(half(this.minWidth) / aspect))
    this.camera.aspect = aspect
    this.camera.fov = clamp(Math.max(this.fov, forWidth), this.fov, 86)
    this.camera.updateProjectionMatrix()
  }

  /** Ease towards a longer or wider lens. */
  protected zoom(dt: number, fov: number, minWidth: number): void {
    const k = this.settled ? damp(3.5, dt) : 1
    if (Math.abs(fov - this.fov) + Math.abs(minWidth - this.minWidth) < 0.02) return
    this.fov += (fov - this.fov) * k
    this.minWidth += (minWidth - this.minWidth) * k
    this.resize(this.aspect)
  }

  protected move(dt: number, goalPos: THREE.Vector3, look: THREE.Vector3, follow: number, turn: number, roll: number): void {
    // Start in place rather than flying in from nowhere.
    const first = !this.settled
    this.settled = true
    this.pos.lerp(goalPos, first ? 1 : damp(follow, dt))
    const dx = look.x - this.pos.x
    const dy = look.y - this.pos.y
    const dz = look.z - this.pos.z
    const flat = Math.hypot(dx, dz)
    // Straight overhead has no meaningful heading, so hold the current one.
    const wantYaw = flat > 0.35 ? Math.atan2(dx, -dz) : this.yaw
    const wantPitch = clamp(Math.atan2(dy, Math.max(flat, 0.35)), -0.75, 0.6)
    const k = first ? 1 : damp(turn, dt)
    const max = first ? Math.PI : MAX_TURN * dt
    this.yaw = wrap(this.yaw + clamp(wrap(wantYaw - this.yaw) * k, -max, max))
    this.pitch += (wantPitch - this.pitch) * k
    this.roll += ((this.reducedMotion ? 0 : roll) - this.roll) * damp(8, dt)

    this.trauma = Math.max(0, this.trauma - dt * 1.9)
    const s = this.reducedMotion ? 0 : this.trauma * this.trauma
    const wobble = (n: number) => Math.sin(this.time * (31 + n * 7) + n * 2) * s
    this.camera.position.copy(this.pos)
    this.camera.rotation.set(this.pitch + wobble(1) * 0.03, -this.yaw + wobble(2) * 0.03, this.roll + wobble(3) * 0.035, 'YXZ')
  }
}

/**
 * The reference's signature: over the keeper's head, trailing dives slightly, and whipping round
 * to follow the ball into the net.
 */
export class KeeperCamera extends CameraRig {
  constructor() { super(CAMERA.fov, CAMERA.minHorizontalFov) }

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
    this.move(dt, goalPos, look, follow, turn, roll)
  }
}

/** High behind the player on a long lens, so the goal is big and clear above their head. Swings round to the scorer. */
export class AttackCamera extends CameraRig {
  private scene = ''

  constructor() { super(50, 50) }

  update(dt: number, sim: AttackSim, player: THREE.Vector3, ball: Vec3): void {
    this.time += dt
    const goalPos = new THREE.Vector3()
    const look = new THREE.Vector3()
    let follow = 5
    let turn = 6

    const last = sim.records[sim.records.length - 1]
    const menu = sim.phase === 'idle' || sim.phase === 'finished'
    const cheering = sim.phase === 'outcome' && last.outcome === 'scored' && sim.phaseTime > 1
    const scene = menu ? 'menu' : cheering ? 'cheer' : `chance ${sim.records.length - (sim.phase === 'outcome' ? 1 : 0)}`
    if (scene !== this.scene) this.cut()
    this.scene = scene

    if (menu) {
      const a = Math.sin(this.time * 0.22) * 0.4
      goalPos.set(player.x + Math.sin(a) * 4 - 0.4, 1.5, player.z + Math.cos(a) * 4.4)
      look.set(player.x - 1.35, 1.1, player.z)
      this.zoom(dt, 50, 50)
      this.move(dt, goalPos, look, 2.2, 3, 0)
      return
    }

    if (cheering) {
      goalPos.set(player.x * 0.9, 1.7, player.z + 4.4)
      look.set(player.x, 1.25, player.z)
      this.zoom(dt, 46, 40)
      this.move(dt, goalPos, look, 3.4, 6, 0)
      return
    }

    // Stand on the line from the goal through the player, so aim and view agree.
    const dx = player.x * 0.72
    const dz = player.z
    const d = Math.hypot(dx, dz) || 1
    // Dribbling needs to see runners either side; finishing wants the goal large.
    const wide = sim.mode === 'attack' ? clamp((d - 13) / 14, 0.25, 1) : 0
    const back = lerp(7, 8.4, wide)
    const high = lerp(3.3, 4.5, wide)
    this.zoom(dt, lerp(33, 40, wide), lerp(28, 44, wide))
    goalPos.set(player.x + (dx / d) * back, high, player.z + (dz / d) * back)
    // Tilt so the goal sits in the upper third with the player's feet still in frame.
    const near = clamp((d - 6) / 24, 0, 1)
    look.set(player.x * lerp(0.42, 0.3, near), lerp(0.7, 0.2, near), player.z * lerp(0.4, 0.55, near))
    if (sim.shotLive || sim.phase === 'outcome') {
      look.lerp(new THREE.Vector3(ball.x, Math.min(ball.y, 2.6), ball.z), 0.5)
      goalPos.z += 1.2
      follow = 2.4
      turn = 5
    }
    this.move(dt, goalPos, look, follow, turn, 0)
  }
}
