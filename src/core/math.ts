/** Minimal vector maths for the simulation. Deliberately free of any rendering library. */
export interface Vec2 { x: number; y: number }
export interface Vec3 { x: number; y: number; z: number }

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const clone = (a: Vec3): Vec3 => ({ x: a.x, y: a.y, z: a.z })
export const set = (o: Vec3, x: number, y: number, z: number): Vec3 => { o.x = x; o.y = y; o.z = z; return o }
export const copy = (o: Vec3, a: Vec3): Vec3 => set(o, a.x, a.y, a.z)
export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z)
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z)
export const scale = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s)
export const addScaled = (o: Vec3, a: Vec3, s: number): Vec3 => { o.x += a.x * s; o.y += a.y * s; o.z += a.z * s; return o }
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z)
export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smoothstep = (lo: number, hi: number, v: number): number => {
  const t = clamp((v - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}
/** Frame-rate independent smoothing factor for `lerp(current, target, damp(rate, dt))`. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

export function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a)
  const len2 = dot(ab, ab)
  const t = len2 > 0 ? clamp(dot(sub(p, a), ab) / len2, 0, 1) : 0
  return addScaled(clone(a), ab, t)
}
