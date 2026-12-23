import { clamp, type Vec2 } from '../core/math'
import type { InputSource } from './inputSource'

const LEAN_AT = 0.28
const FLICK_MS = 220
const FLICK_AT = 0.45
const LATCH_MS = 140

/**
 * The reference control. Inside the ring: lean, marker green. Past the ring: dive, marker red.
 * A fast flick also dives. The stick appears wherever the thumb lands and rests bottom-left.
 */
export class VirtualStick implements InputSource {
  lean: Vec2 = { x: 0, y: 0 }
  private pushed: Vec2 | null = null
  private latch: { dir: Vec2; until: number } | null = null
  private pointer: number | null = null
  private origin: Vec2 = { x: 0, y: 0 }
  private downAt = 0
  private readonly knob: HTMLElement
  private readonly marks: SVGPathElement[]

  constructor(private readonly zone: HTMLElement, private readonly el: HTMLElement) {
    // Eight markers, clockwise from "up".
    const marks = Array.from({ length: 8 }, (_, i) =>
      `<path d="${i % 2 ? 'M-9 -61 L0 -72 L9 -61 Z' : 'M-12 -60 L0 -76 L12 -60 Z'}" transform="rotate(${i * 45})"/>`).join('')
    el.innerHTML = `<svg viewBox="-80 -80 160 160" aria-hidden="true"><circle r="55"/>${marks}</svg><div class="stick-knob"></div>`
    this.knob = el.querySelector('.stick-knob')!
    this.marks = [...el.querySelectorAll('path')]

    zone.addEventListener('pointerdown', (e) => this.down(e))
    zone.addEventListener('pointermove', (e) => this.move(e))
    zone.addEventListener('pointerup', (e) => this.up(e, true))
    zone.addEventListener('pointercancel', (e) => this.up(e, false))
    zone.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  get commit(): Vec2 | null {
    if (this.pushed) return this.pushed
    if (this.latch && performance.now() < this.latch.until) return this.latch.dir
    return (this.latch = null)
  }

  /** Forget the current gesture, e.g. when the game pauses under the player's thumb. */
  release(): void {
    this.pointer = null
    this.lean = { x: 0, y: 0 }
    this.pushed = null
    this.latch = null
    this.el.style.transform = ''
    this.el.classList.remove('is-held')
    this.draw(0, 0)
  }

  private get radius(): number { return this.el.offsetWidth * (55 / 160) }

  private down(e: PointerEvent): void {
    if (this.pointer !== null) return
    this.pointer = e.pointerId
    this.zone.setPointerCapture(e.pointerId)
    this.downAt = performance.now()
    this.origin = { x: e.clientX, y: e.clientY }
    const home = { x: this.el.offsetLeft + this.el.offsetWidth / 2, y: this.el.offsetTop + this.el.offsetHeight / 2 }
    this.el.style.transform = `translate(${e.clientX - home.x}px, ${e.clientY - home.y}px)`
    this.el.classList.add('is-held')
  }

  private move(e: PointerEvent): void {
    if (e.pointerId !== this.pointer) return
    const r = this.radius
    const x = (e.clientX - this.origin.x) / r
    const y = -(e.clientY - this.origin.y) / r
    const m = Math.hypot(x, y)
    this.lean = m > LEAN_AT ? { x: clamp(x, -1, 1), y: clamp(y, -1, 1) } : { x: 0, y: 0 }
    this.pushed = m > 1 ? snap(x, y) : null
    this.draw(x, y)
  }

  private up(e: PointerEvent, completed: boolean): void {
    if (e.pointerId !== this.pointer) return
    const { x, y } = this.lean
    const flick = completed && performance.now() - this.downAt < FLICK_MS && Math.hypot(x, y) > FLICK_AT
    const dir = this.pushed ?? (flick ? snap(x, y) : null)
    this.release()
    if (dir) this.latch = { dir, until: performance.now() + LATCH_MS }
  }

  private draw(x: number, y: number): void {
    const m = Math.hypot(x, y)
    const k = m > 1.35 ? 1.35 / m : 1
    this.knob.style.transform = `translate(${x * k * this.radius}px, ${-y * k * this.radius}px)`
    const active = m > LEAN_AT ? sector(x, y) : -1
    this.marks.forEach((mark, i) => mark.setAttribute('class', i !== active ? '' : m > 1 ? 'dive' : 'lean'))
  }
}

/** 0 = up, then clockwise in 45 degree steps. */
const sector = (x: number, y: number): number => (Math.round(Math.atan2(x, y) / (Math.PI / 4)) + 8) % 8

/** What the marker shows is exactly what the keeper does. */
function snap(x: number, y: number): Vec2 {
  const a = sector(x, y) * (Math.PI / 4)
  return { x: Math.round(Math.sin(a)), y: Math.round(Math.cos(a)) }
}
