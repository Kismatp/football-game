import { clamp } from '../core/math'
import { IDLE_INTENT, type KeeperIntent } from '../sim/types'
import type { InputSource } from './inputSource'

/** Merges every device into one intent, and makes each dive a deliberate, fresh gesture. */
export class InputController {
  private armed = true

  constructor(private readonly sources: InputSource[]) {}

  /** Call after a dive and between shots, so a held button cannot trigger the next one. */
  disarm(): void { this.armed = false }

  poll(enabled: boolean): KeeperIntent {
    const commit = this.sources.map((s) => s.commit).find((c) => c !== null) ?? null
    if (!commit) this.armed = true
    if (!enabled) return IDLE_INTENT
    let x = 0
    let y = 0
    for (const s of this.sources) { x += s.lean.x; y += s.lean.y }
    return { lean: { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }, dive: this.armed ? commit : null }
  }
}
