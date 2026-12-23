import { clamp } from '../core/math'
import { IDLE_ATTACK, type AttackIntent, type ShotRequest } from '../sim/types'
import type { KeyboardInput } from './keyboard'
import type { SwipeInput } from './swipe'
import type { VirtualStick } from './virtualStick'

const TAP = 0.18
const FULL_CHARGE = 0.95

/**
 * Turns stick, swipe and keys into attacking intent.
 * Keyboard: directions run, Space taps to pass; hold Space to charge a shot while directions steer it.
 */
export class AttackInput {
  /** The shot being lined up, for the marker on the goal. */
  aim: ShotRequest | null = null
  private held = 0
  private cursor = { x: 0, y: 1 }
  private move = { x: 0, z: 0 }
  private pass = false
  private shot: ShotRequest | null = null
  private armed = true
  private bends = false

  constructor(private readonly stick: VirtualStick, private readonly swipe: SwipeInput, private readonly keys: KeyboardInput) {}

  reset(): void {
    this.aim = this.shot = null
    this.pass = false
    this.held = 0
    this.armed = !this.keys.action
    this.swipe.release()
    this.swipe.takeShot()
    this.swipe.takeTap()
  }

  /** Once per rendered frame. */
  update(dt: number, canPass: boolean, freeKick = false): void {
    this.bends = freeKick
    const dir = this.keys.lean
    if (!this.keys.action) this.armed = true
    const charging = this.keys.action && this.armed
    if (charging) {
      if (this.held === 0) this.cursor = { x: 0, y: 1 }
      this.held += dt
      if (!canPass || this.held > TAP) {
        this.cursor.x = clamp(this.cursor.x - dir.x * 5.5 * dt, -4.6, 4.6)
        this.cursor.y = clamp(this.cursor.y + dir.y * 3 * dt, 0.2, 3)
      }
    } else if (this.held > 0) {
      if (canPass && this.held <= TAP) this.pass = true
      else this.shot = this.charged()
      this.held = 0
    }

    const steering = charging && this.held > TAP
    if (!steering) {
      const x = clamp(this.stick.lean.x + dir.x, -1, 1)
      const y = clamp(this.stick.lean.y + dir.y, -1, 1)
      // Looking at the goal, screen right is world -x.
      this.move = { x: -x, z: y }
    }
    this.shot = this.swipe.takeShot() ?? this.shot
    if (this.swipe.takeTap() && canPass) this.pass = true
    this.aim = this.swipe.preview ?? (charging && (!canPass || steering) ? this.charged() : null)
  }

  private charged(): ShotRequest {
    // Keys cannot draw a curve, so free kicks bend round the outside by themselves.
    const curve = this.bends ? clamp(this.cursor.x / 2.8, -1, 1) * 0.8 : 0
    return { target: { ...this.cursor }, power: 0.35 + 0.65 * clamp(this.held / FULL_CHARGE, 0, 1), curve }
  }

  /** Once per simulation step. Presses are handed over exactly once. */
  poll(enabled: boolean): AttackIntent {
    if (!enabled) return IDLE_ATTACK
    const intent = { move: this.move, sprint: !!this.stick.commit || this.keys.sprint, pass: this.pass, shot: this.shot }
    this.pass = false
    this.shot = null
    return intent
  }
}
