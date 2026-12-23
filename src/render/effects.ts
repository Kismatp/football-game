import * as THREE from 'three'
import { FIELD, KEEPER } from '../config/gameConfig'
import { PALETTE } from '../config/theme'
import { clamp, type Vec3 } from '../core/math'
import type { MatchSim } from '../sim/match'
import { softDot } from './textures'

interface Particle {
  sprite: THREE.Sprite
  vel: THREE.Vector3
  life: number
  max: number
  size: number
  grow: number
  gravity: number
  alpha: number
}
interface Burst {
  count: number
  color: string
  size: number
  grow?: number
  speed: number
  life: number
  gravity?: number
  alpha?: number
  dir?: Vec3
}

/** Pooled soft particles: muzzle smoke, turf spray, glove sparks. */
export class Particles {
  readonly group = new THREE.Group()
  private pool: Particle[] = []
  private next = 0

  constructor(size = 90) {
    const map = softDot()
    for (let i = 0; i < size; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }))
      sprite.visible = false
      this.group.add(sprite)
      this.pool.push({ sprite, vel: new THREE.Vector3(), life: 0, max: 1, size: 1, grow: 0, gravity: 0, alpha: 1 })
    }
  }

  burst(at: Vec3, b: Burst): void {
    for (let i = 0; i < b.count; i++) {
      const p = this.pool[this.next]
      this.next = (this.next + 1) % this.pool.length
      const r = () => (Math.random() - 0.5) * 2
      p.vel.set(r(), r(), r()).normalize().multiplyScalar(b.speed * (0.4 + Math.random() * 0.6))
      if (b.dir) p.vel.add(new THREE.Vector3(b.dir.x, b.dir.y, b.dir.z))
      p.life = p.max = b.life * (0.7 + Math.random() * 0.6)
      p.size = b.size * (0.7 + Math.random() * 0.6)
      p.grow = b.grow ?? 0
      p.gravity = b.gravity ?? 0
      p.alpha = b.alpha ?? 1
      p.sprite.material.color.set(b.color)
      p.sprite.position.set(at.x, at.y, at.z)
      p.sprite.visible = true
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (p.life <= 0) continue
      p.life -= dt
      p.sprite.visible = p.life > 0
      p.vel.y -= p.gravity * dt
      p.vel.multiplyScalar(Math.exp(-1.6 * dt))
      p.sprite.position.addScaledVector(p.vel, dt)
      if (p.gravity && p.sprite.position.y < 0.02) p.sprite.position.y = 0.02
      const t = clamp(p.life / p.max, 0, 1)
      p.sprite.scale.setScalar(p.size + p.grow * (1 - t))
      p.sprite.material.opacity = p.alpha * t
    }
  }
}

/**
 * Rookie aid: a target showing height and side, with an outer ring that closes as the ball arrives.
 * It floats a few metres out because the true arrival point is usually outside the camera's view.
 */
export class LandingMarker {
  readonly group = new THREE.Group()
  private outer: THREE.Mesh
  private mats: THREE.MeshBasicMaterial[] = []
  private readonly z = KEEPER.standZ - 4

  constructor() {
    const ring = (r: number, w: number, color: string) => {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, side: THREE.DoubleSide })
      this.mats.push(mat)
      const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 48), mat)
      m.renderOrder = 5
      this.group.add(m)
      return m
    }
    ring(0.3, 0.045, PALETTE.gold)
    ring(0.07, 0.07, PALETTE.gold)
    this.outer = ring(0.34, 0.03, '#ffffff')
    this.group.visible = false
  }

  update(sim: MatchSim): void {
    const plan = sim.plan
    const show = sim.difficulty.landingMarker && sim.phase === 'flight' && !!plan && sim.phaseTime < plan.arrivalTime
    this.group.visible = show
    if (!show || !plan) return
    const left = 1 - sim.phaseTime / plan.arrivalTime
    this.group.position.set(plan.arrival.x * 0.92, Math.max(0.3, plan.arrival.y), this.z)
    this.outer.scale.setScalar(1 + left * 3)
    for (const m of this.mats) m.opacity = clamp(sim.phaseTime * 8, 0, 0.95)
  }
}

/** Where the current swipe would send the ball, drawn on the goal plane. */
export class AimReticle {
  readonly group = new THREE.Group()
  private ring: THREE.Mesh
  private mat = new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, depthTest: false, side: THREE.DoubleSide })

  constructor() {
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 40), this.mat)
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), this.mat)
    for (const m of [this.ring, dot]) {
      m.renderOrder = 5
      this.group.add(m)
    }
    this.group.visible = false
  }

  show(aim: { target: { x: number; y: number }; power: number } | null): void {
    this.group.visible = !!aim
    if (!aim) return
    const { x, y } = aim.target
    this.group.position.set(x, y, -0.15)
    this.ring.scale.setScalar(1 + (1 - aim.power) * 0.5)
    const inside = Math.abs(x) < FIELD.goalWidth / 2 && y < FIELD.goalHeight && y > 0
    this.mat.color.set(inside ? (aim.power > 0.9 ? '#ff8a3d' : PALETTE.gold) : '#ff5a52')
  }
}

/** Flat ring on the turf under a player. */
export class GroundRing {
  readonly mesh: THREE.Mesh
  private mat: THREE.MeshBasicMaterial

  constructor(color: string, inner = 0.42, outer = 0.5) {
    this.mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false })
    this.mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40).rotateX(-Math.PI / 2), this.mat)
    this.mesh.position.y = 0.02
    this.mesh.visible = false
  }

  at(p: { x: number; z: number } | null, scale = 1): void {
    this.mesh.visible = !!p
    if (!p) return
    this.mesh.position.set(p.x, 0.02, p.z)
    this.mesh.scale.set(scale, 1, scale)
  }
}
