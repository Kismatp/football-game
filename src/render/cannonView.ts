import * as THREE from 'three'
import { CANNON } from '../config/gameConfig'
import { PALETTE } from '../config/theme'
import { damp, lerp } from '../core/math'
import type { MatchSim } from '../sim/match'

const BARREL = 1.5

export class CannonView {
  readonly group = new THREE.Group()
  private yaw = new THREE.Group()
  private barrel = new THREE.Group()
  private fuse: THREE.Mesh
  private recoil = 0
  private time = 0

  constructor() {
    const iron = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.4, metalness: 0.55 })
    const wood = new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.8 })
    const profile = [[0, -0.32], [0.17, -0.3], [0.3, -0.14], [0.33, 0.1], [0.3, 0.6], [0.25, 1.2], [0.32, 1.26], [0.32, 1.44], [0.26, BARREL], [0.17, BARREL], [0.16, 0.9], [0, 0.9]]
      .map(([r, y]) => new THREE.Vector2(r, y))
    const tube = new THREE.Mesh(new THREE.LatheGeometry(profile, 28).rotateX(Math.PI / 2), iron)
    const gold = new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.35, metalness: 0.5 })
    this.barrel.add(tube)
    for (const z of [0.3, 0.95]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(z < 0.5 ? 0.325 : 0.282, 0.026, 8, 28), gold)
      band.position.z = z
      this.barrel.add(band)
    }
    this.fuse = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd76a' }))
    this.fuse.position.set(0, 0.36, -0.05)
    this.barrel.add(this.fuse)
    this.barrel.position.y = CANNON.muzzleHeight - 0.05

    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 1.5), wood)
      cheek.position.set(s * 0.4, 0.62, -0.05)
      this.yaw.add(cheek)
      for (const z of [-0.55, 0.45]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.13, 20).rotateZ(Math.PI / 2), wood)
        wheel.position.set(s * 0.56, 0.32, z)
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.17, 12).rotateZ(Math.PI / 2), iron)
        hub.position.copy(wheel.position)
        this.yaw.add(wheel, hub)
      }
    }
    this.yaw.add(this.barrel)
    this.group.add(this.yaw)
    this.group.position.set(CANNON.position.x, 0, CANNON.position.z - BARREL)

    const shade = new THREE.Mesh(new THREE.CircleGeometry(1.3, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#04140a', transparent: true, opacity: 0.35, depthWrite: false }))
    shade.position.y = 0.012
    this.group.add(shade)
  }

  fire(): void { this.recoil = 1 }

  /** The barrel's final aim is an honest tell. Harder levels just show it later. */
  update(dt: number, sim: MatchSim): void {
    this.time += dt
    let yaw = Math.sin(this.time * 0.9) * 0.05
    let pitch = 0.12
    let rate = 3
    const committed = sim.phase === 'flight' || sim.fireIn < sim.difficulty.aimHold + 0.25
    if (sim.plan && committed) {
      const v = sim.plan.velocity
      yaw = Math.atan2(v.x, v.z)
      pitch = Math.asin(v.y / sim.plan.speed)
      rate = 14
    }
    const k = damp(rate, dt)
    this.yaw.rotation.y = lerp(this.yaw.rotation.y, yaw, k)
    this.barrel.rotation.x = lerp(this.barrel.rotation.x, -pitch, k)
    this.recoil *= Math.exp(-6 * dt)
    this.yaw.position.z = -0.55 * this.recoil
    const lit = sim.fireIn < 0.6
    this.fuse.visible = lit
    if (lit) this.fuse.scale.setScalar(0.8 + Math.random() * 1.3)
  }
}
