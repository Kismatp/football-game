import { clamp, type Vec2 } from '../core/math'
import type { ShotRequest } from '../sim/types'

export interface Point { x: number; y: number; t: number }

const MIN_LENGTH = 26
const TAP_MS = 260

type Project = (x: number, y: number) => Vec2 | null

/** Where the swipe points. A flick that stops short of the goal carries on along its own line. */
function aimAlong(project: Project, a: Point, b: Point, power: number): Vec2 | null {
  const end = project(b.x, b.y)
  if (end && end.y >= 0) return end
  for (let k = 1.04; k < 6; k += 0.04) {
    const p = project(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k)
    if (p && p.y >= 0.3 + power) return p
  }
  return end
}

/** Turns a finger path into a shot. `unit` is the shorter side of the screen, so phones and desktops feel alike. */
export function readSwipe(pts: Point[], project: Project, unit: number): ShotRequest | null {
  const a = pts[0]
  const b = pts[pts.length - 1]
  // Swipes towards your own half are not shots.
  if (b.y > a.y - MIN_LENGTH / 2) return null

  const pace = (from: Point) => {
    let len = 0
    for (let i = Math.max(1, pts.indexOf(from) + 1); i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    return len / unit / Math.max(0.03, (b.t - from.t) / 1000)
  }
  // Aiming slowly and then flicking still counts as a hard shot.
  const recent = pts.find((p) => b.t - p.t < 110) ?? a
  const speed = Math.max(pace(a), recent === b ? 0 : pace(recent) * 0.85)

  const power = clamp(0.3 + (speed - 0.4) * 0.23, 0.3, 1)
  const aim = aimAlong(project, a, b, power)
  if (!aim) return null

  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  let bow = 0
  for (const p of pts) {
    const off = ((p.x - a.x) * dy - (p.y - a.y) * dx) / len
    if (Math.abs(off) > Math.abs(bow)) bow = off
  }
  // Screen right is world -x when looking at the goal, and this sign already accounts for it.
  const bend = bow / len
  return {
    target: { x: clamp(aim.x, -7, 7), y: clamp(aim.y, 0.15, 4) },
    power,
    curve: Math.abs(bend) < 0.05 ? 0 : clamp(bend / 0.26, -1, 1),
  }
}

/**
 * Swipe to shoot. Where it ends is the target, how fast it was is the power, and any bow in the
 * path bends the ball the same way. A short tap is reported separately, for passing.
 */
export class SwipeInput {
  private points: Point[] = []
  private pointer: number | null = null
  private shot: ShotRequest | null = null
  private tapped = false
  private readonly line: SVGPolylineElement

  constructor(zone: HTMLElement, private readonly project: Project) {
    zone.innerHTML = '<svg class="trail" aria-hidden="true"><polyline/></svg>'
    this.line = zone.querySelector('polyline')!
    const at = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY, t: performance.now() })
    zone.addEventListener('pointerdown', (e) => {
      if (this.pointer !== null) return
      this.pointer = e.pointerId
      zone.setPointerCapture(e.pointerId)
      this.points = [at(e)]
      this.draw()
    })
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointer) return
      this.points.push(at(e))
      if (this.points.length > 160) this.points.splice(1, 1)
      this.draw()
    })
    const end = (e: PointerEvent, completed: boolean) => {
      if (e.pointerId !== this.pointer) return
      this.points.push(at(e))
      if (completed) {
        const quick = this.points[this.points.length - 1].t - this.points[0].t < TAP_MS
        if (this.length() < MIN_LENGTH) this.tapped = quick
        else this.shot = this.read()
      }
      this.release()
    }
    zone.addEventListener('pointerup', (e) => end(e, true))
    zone.addEventListener('pointercancel', (e) => end(e, false))
    zone.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  /** The shot the current swipe would make, for the on-pitch marker. */
  get preview(): ShotRequest | null {
    return this.pointer !== null && this.length() >= MIN_LENGTH ? this.read() : null
  }

  takeShot(): ShotRequest | null {
    const s = this.shot
    this.shot = null
    return s
  }

  takeTap(): boolean {
    const t = this.tapped
    this.tapped = false
    return t
  }

  release(): void {
    this.pointer = null
    this.points = []
    this.draw()
  }

  private length(): number {
    const a = this.points[0]
    const b = this.points[this.points.length - 1]
    return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0
  }

  private read(): ShotRequest | null {
    return readSwipe(this.points, this.project, Math.min(window.innerWidth, window.innerHeight))
  }

  private draw(): void {
    this.line.setAttribute('points', this.points.map((p) => `${p.x},${p.y}`).join(' '))
  }
}
