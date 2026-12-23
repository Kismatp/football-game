import type { Vec2 } from '../core/math'

/** Any device: touch stick, keyboard, later a gamepad or a replay. */
export interface InputSource {
  /** Current lean, each axis -1..1, +y up. */
  readonly lean: Vec2
  /** Direction being committed right now, or null. */
  readonly commit: Vec2 | null
}
