import * as THREE from 'three'
import { BALL, CANNON } from '../config/gameConfig'
import { PALETTE } from '../config/theme'
import { v3 } from '../core/math'
import type { MatchSim } from '../sim/match'
import { CameraRig } from './cameraRig'
import { CannonView } from './cannonView'
import { LandingMarker, Particles } from './effects'
import { buildEnvironment } from './environment'
import { GoalView } from './goalView'
import { KeeperView } from './keeperView'
import { ballTexture } from './textures'

/** Reads the simulation and draws it. Never writes to it. */
export class GameRenderer {
  readonly rig = new CameraRig()
  readonly gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private goal = new GoalView()
  private cannon = new CannonView()
  private particles = new Particles()
  private marker = new LandingMarker()
  private ball: THREE.Mesh
  private ballShade: THREE.Mesh
  private keeper: KeeperView | null = null
  private sim: MatchSim | null = null
  private unbind: (() => void)[] = []
  private pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  private slowFrames = 0
  private frames = 0

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.gl.shadowMap.enabled = true
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1.02

    buildEnvironment(this.scene)
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL.radius, 28, 20),
      new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.4 }),
    )
    this.ball.castShadow = true
    this.ballShade = new THREE.Mesh(
      new THREE.CircleGeometry(BALL.radius * 1.15, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#04140a', transparent: true, opacity: 0.4, depthWrite: false }),
    )
    this.scene.add(this.goal.group, this.cannon.group, this.particles.group, this.marker.group, this.ball, this.ballShade)
    this.resize()
  }

  bind(sim: MatchSim): void {
    this.unbind.forEach((f) => f())
    this.sim = sim
    if (this.keeper) {
      this.scene.remove(this.keeper.group)
      this.keeper.dispose()
    }
    this.keeper = new KeeperView(sim.setup.player, sim.setup.team)
    this.scene.add(this.keeper.group)

    const { events } = sim
    this.unbind = [
      events.on('shotFired', ({ plan }) => {
        this.cannon.fire()
        const at = v3(CANNON.position.x, CANNON.muzzleHeight, CANNON.position.z)
        const n = plan.velocity
        const dir = v3(n.x * 0.12, n.y * 0.12, n.z * 0.12)
        this.particles.burst(at, { count: 5, color: '#ffd27a', size: 0.9, speed: 1, life: 0.14, dir })
        this.particles.burst(at, { count: 18, color: '#eef1f3', size: 0.6, grow: 2.2, speed: 1.4, life: 0.9, alpha: 0.6, dir })
        this.rig.shake(0.18)
      }),
      events.on('touch', ({ at, quality, speed }) => {
        const strong = quality !== 'fingertip'
        this.particles.burst(at, { count: strong ? 14 : 7, color: PALETTE.gold, size: 0.07, speed: 3.6, life: 0.4, gravity: 6 })
        this.particles.burst(at, { count: 4, color: '#ffffff', size: 0.24, grow: 0.5, speed: 0.6, life: 0.2, alpha: 0.7 })
        this.rig.shake((strong ? 0.42 : 0.25) * Math.min(1, speed / 24))
      }),
      events.on('bounce', ({ at, speed }) => {
        if (speed > 1.5) this.particles.burst(at, { count: 7, color: '#4aa14c', size: 0.07, speed: 1.6, life: 0.4, gravity: 7, dir: v3(0, 1.6, 0) })
      }),
      events.on('post', ({ at }) => {
        this.particles.burst(at, { count: 12, color: '#ffffff', size: 0.08, speed: 3, life: 0.35, gravity: 5 })
        this.rig.shake(0.5)
      }),
      events.on('net', ({ at, speed }) => this.goal.hit(at, speed)),
    ]
  }

  resize(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    this.gl.setPixelRatio(this.pixelRatio)
    this.gl.setSize(w, h, false)
    this.rig.resize(w / Math.max(h, 1))
  }

  /** `dt` is world time, so slow motion slows particles too. `realDt` keeps the camera responsive. */
  frame(realDt: number, dt: number, alpha: number): void {
    const { sim, keeper } = this
    if (!sim || !keeper) return
    const { ball } = sim
    const p = this.ball.position.set(
      ball.prev.x + (ball.pos.x - ball.prev.x) * alpha,
      ball.prev.y + (ball.pos.y - ball.prev.y) * alpha,
      ball.prev.z + (ball.pos.z - ball.prev.z) * alpha,
    )
    this.ball.visible = ball.state !== 'hidden'
    this.ballShade.visible = this.ball.visible && p.y < 3
    this.ballShade.position.set(p.x, 0.014, p.z)
    this.ballShade.scale.setScalar(1 + p.y * 0.35)
    ;(this.ballShade.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.42 - p.y * 0.14)
    const spin = new THREE.Vector3(ball.spin.x, ball.spin.y, ball.spin.z)
    const rate = spin.length()
    if (rate > 0.01 && ball.state === 'live') {
      this.ball.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(spin.divideScalar(rate), Math.min(rate, 45) * dt))
    }

    const watch = this.ball.visible ? p : { x: 0, y: 1.2, z: CANNON.position.z }
    keeper.update(sim.keeper.prevPose, sim.keeper.pose, alpha, watch)
    this.goal.update(dt, ball, p)
    this.cannon.update(dt, sim)
    this.marker.update(sim)
    this.particles.update(dt)
    this.rig.update(realDt, sim, keeper.joints.head, p, sim.keeper.roll)
    this.gl.render(this.scene, this.rig.camera)
    this.adaptQuality(realDt)
  }

  /** Drop resolution, never frame rate: gameplay timing depends on smooth motion. */
  private adaptQuality(dt: number): void {
    if (++this.frames < 90) return
    this.slowFrames = dt > 1 / 45 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5)
    if (this.slowFrames > 40 && this.pixelRatio > 0.75) {
      this.pixelRatio = Math.max(0.75, this.pixelRatio * 0.8)
      this.slowFrames = 0
      this.resize()
    }
  }
}
