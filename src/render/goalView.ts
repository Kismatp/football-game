import * as THREE from 'three'
import { BALL, FIELD } from '../config/gameConfig'
import { clamp, type Vec3 } from '../core/math'
import type { Ball } from '../sim/ball'
import { netTexture } from './textures'

interface Panel {
  geo: THREE.BufferGeometry
  rest: Float32Array
  normal: THREE.Vector3
  /** 0 on the frame, 1 in the middle, so the edges stay tied down. */
  slack: Float32Array
}

/** Goal frame plus a net that bulges around the ball and ripples after impact. */
export class GoalView {
  readonly group = new THREE.Group()
  private panels: Panel[] = []
  private impact = new THREE.Vector3()
  private ripple = 0
  private clock = 0
  private settled = true

  constructor() {
    const { goalWidth: w, goalHeight: h, goalDepth: d, postRadius: r } = FIELD
    const paint = new THREE.MeshStandardMaterial({ color: '#f7f8f8', roughness: 0.35 })
    const bar = (len: number, radius: number, pos: [number, number, number], rot: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 16), paint)
      m.position.set(...pos)
      m.rotation.set(...rot)
      m.castShadow = true
      this.group.add(m)
    }
    const px = w / 2 + r
    for (const s of [-1, 1]) {
      bar(h + r * 2, r, [s * px, h / 2 + r, 0], [0, 0, 0])
      bar(h, 0.025, [s * px, h / 2, d], [0, 0, 0])
      bar(d, 0.025, [s * px, h, d / 2], [Math.PI / 2, 0, 0])
      bar(d, 0.025, [s * px, 0.02, d / 2], [Math.PI / 2, 0, 0])
    }
    bar(w + r * 4, r, [0, h + r, 0], [0, 0, Math.PI / 2])
    bar(w, 0.025, [0, h, d], [0, 0, Math.PI / 2])
    bar(w, 0.025, [0, 0.02, d], [0, 0, Math.PI / 2])

    const mat = new THREE.MeshLambertMaterial({
      map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.92,
      emissive: '#8a9196', emissiveIntensity: 0.5,
    })
    const panel = (pw: number, ph: number, sx: number, sy: number, place: THREE.Matrix4) => {
      const geo = new THREE.PlaneGeometry(pw, ph, sx, sy)
      const uv = geo.getAttribute('uv')
      const slack = new Float32Array(uv.count)
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i)
        const v = uv.getY(i)
        slack[i] = Math.pow(Math.max(0, Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), 0.35)
        uv.setXY(i, u * Math.round(pw / 0.125), v * Math.round(ph / 0.125))
      }
      geo.applyMatrix4(place)
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(place)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.frustumCulled = false
      this.group.add(mesh)
      this.panels.push({ geo, rest: (geo.getAttribute('position').array as Float32Array).slice(), normal, slack })
    }
    const at = (x: number, y: number, z: number, rx = 0, ry = 0) =>
      new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z)
    // Normals point out of the goal.
    panel(w, h, 44, 16, at(0, h / 2, d))
    panel(w, d, 36, 10, at(0, h, d / 2, -Math.PI / 2))
    panel(d, h, 10, 16, at(-w / 2, h / 2, d / 2, 0, -Math.PI / 2))
    panel(d, h, 10, 16, at(w / 2, h / 2, d / 2, 0, Math.PI / 2))
  }

  hit(at: Vec3, speed: number): void {
    this.impact.set(at.x, at.y, at.z)
    this.ripple = clamp(speed / 26, 0.1, 1)
    this.clock = 0
    this.settled = false
  }

  update(dt: number, ball: Ball, pos: Vec3): void {
    const pressing = ball.state === 'live' && pos.z > 0.1
    if (this.settled && !pressing) return
    this.clock += dt
    const amp = this.ripple * Math.exp(-2.6 * this.clock)
    const wave = amp * 0.2 * Math.sin(this.clock * 17)
    this.settled = amp < 0.01 && !pressing

    for (const { geo, rest, normal, slack } of this.panels) {
      const attr = geo.getAttribute('position') as THREE.BufferAttribute
      const out = attr.array as Float32Array
      // How far the ball has pushed through this panel's resting plane.
      const reach = (pos.x - rest[0]) * normal.x + (pos.y - rest[1]) * normal.y + (pos.z - rest[2]) * normal.z + BALL.radius
      const push = pressing && ball.inGoal ? clamp(reach, 0, 1.2) : 0
      for (let i = 0; i < slack.length; i++) {
        const j = i * 3
        const dImpact = Math.hypot(rest[j] - this.impact.x, rest[j + 1] - this.impact.y, rest[j + 2] - this.impact.z)
        let disp = wave * Math.exp(-dImpact * 0.9) * slack[i]
        if (push > 0) {
          const dx = rest[j] - pos.x
          const dy = rest[j + 1] - pos.y
          const dz = rest[j + 2] - pos.z
          const along = dx * normal.x + dy * normal.y + dz * normal.z
          const flat2 = dx * dx + dy * dy + dz * dz - along * along
          disp += push * Math.exp(-flat2 / 0.22) * Math.max(slack[i], 0.25)
        }
        out[j] = rest[j] + normal.x * disp
        out[j + 1] = rest[j + 1] + normal.y * disp
        out[j + 2] = rest[j + 2] + normal.z * disp
      }
      attr.needsUpdate = true
    }
  }
}
