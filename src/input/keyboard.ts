import type { Vec2 } from '../core/math'
import type { InputSource } from './inputSource'

const DIRS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, 1], KeyW: [0, 1],
  ArrowDown: [0, -1], KeyS: [0, -1],
}
const isDive = (code: string) => code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight'

/** As a keeper: hold a direction to lean, press Space to dive that way. Space alone jumps. */
export class KeyboardInput implements InputSource {
  private held = new Set<string>()

  constructor(isActive: () => boolean) {
    window.addEventListener('keydown', (e) => {
      if (!isActive() || !(e.code in DIRS || isDive(e.code))) return
      e.preventDefault()
      this.held.add(e.code)
    })
    window.addEventListener('keyup', (e) => this.held.delete(e.code))
    window.addEventListener('blur', () => this.held.clear())
  }

  get action(): boolean { return this.held.has('Space') }
  get sprint(): boolean { return this.held.has('ShiftLeft') || this.held.has('ShiftRight') }

  get lean(): Vec2 {
    let x = 0
    let y = 0
    for (const code of this.held) {
      const d = DIRS[code]
      if (d) { x += d[0]; y += d[1] }
    }
    return { x: Math.sign(x), y: Math.sign(y) }
  }

  get commit(): Vec2 | null {
    if (![...this.held].some(isDive)) return null
    const { x, y } = this.lean
    return x || y ? { x, y } : { x: 0, y: 1 }
  }
}
