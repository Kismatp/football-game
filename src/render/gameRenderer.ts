import * as THREE from 'three'
import { BALL } from '../config/gameConfig'
import { PALETTE } from '../config/theme'
import { v3, type Vec2 } from '../core/math'
import { AttackSim } from '../sim/attack'
import { MatchSim } from '../sim/match'
import type { Session, ShotRequest } from '../sim/types'
import { AttackModeView } from './attackModeView'
import { Particles } from './effects'
import { buildEnvironment, type Sun } from './environment'
import { GoalView } from './goalView'
import { KeeperModeView } from './keeperModeView'
import type { ModeView } from './modeView'
import { ballTexture } from './textures'

/** Owns the stadium, ball and quality settings. Everything mode-specific lives in a ModeView. */
export class GameRenderer {
  readonly gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private sun: Sun
  private goal = new GoalView()
  private particles = new Particles()
  private ball: THREE.Mesh
  private ballShade: THREE.Mesh
  private view: ModeView | null = null
  private sim: Session | null = null
  private unbind: (() => void)[] = []
  private calm = false
  private pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  private slowFrames = 0
  private frames = 0

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.gl.shadowMap.enabled = true
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1.02

    this.sun = buildEnvironment(this.scene)
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL.radius, 28, 20),
      new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.4 }),
    )
    this.ball.castShadow = true
    this.ballShade = new THREE.Mesh(
      new THREE.CircleGeometry(BALL.radius * 1.15, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#04140a', transparent: true, opacity: 0.4, depthWrite: false }),
    )
    this.scene.add(this.goal.group, this.particles.group, this.ball, this.ballShade)
    this.resize()
  }

  set reducedMotion(on: boolean) {
    this.calm = on
    if (this.view) this.view.rig.reducedMotion = on
  }

  bind(sim: Session): void {
    this.unbind.forEach((f) => f())
    if (this.view) {
      this.scene.remove(this.view.group)
      this.view.dispose()
    }
    this.sim = sim
    const stage = { particles: this.particles, goal: this.goal }
    if (sim instanceof MatchSim) this.view = new KeeperModeView(sim, stage)
    else if (sim instanceof AttackSim) this.view = new AttackModeView(sim, stage)
    else throw new Error(`No view for mode ${sim.mode}`)
    this.view.rig.reducedMotion = this.calm
    this.scene.add(this.view.group)
    this.resize()

    const { rig } = this.view
    const { events } = sim
    this.unbind = [
      events.on('touch', ({ at, quality, speed }) => {
        const strong = quality !== 'fingertip'
        this.particles.burst(at, { count: strong ? 14 : 7, color: PALETTE.gold, size: 0.07, speed: 3.6, life: 0.4, gravity: 6 })
        this.particles.burst(at, { count: 4, color: '#ffffff', size: 0.24, grow: 0.5, speed: 0.6, life: 0.2, alpha: 0.7 })
        rig.shake((strong ? 0.42 : 0.25) * Math.min(1, speed / 24))
      }),
      events.on('bounce', ({ at, speed }) => {
        if (speed > 1.5) this.particles.burst(at, { count: 7, color: '#4aa14c', size: 0.07, speed: 1.6, life: 0.4, gravity: 7, dir: v3(0, 1.6, 0) })
      }),
      events.on('post', ({ at }) => {
        this.particles.burst(at, { count: 12, color: '#ffffff', size: 0.08, speed: 3, life: 0.35, gravity: 5 })
        rig.shake(0.5)
      }),
      events.on('net', ({ at, speed }) => this.goal.hit(at, speed)),
    ]
  }

  resize(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    this.gl.setPixelRatio(this.pixelRatio)
    this.gl.setSize(w, h, false)
    this.view?.rig.resize(w / Math.max(h, 1))
  }

  /** Where a point on the screen falls on the goal plane, in metres. */
  goalPoint(clientX: number, clientY: number): Vec2 | null {
    const camera = this.view?.rig.camera
    if (!camera) return null
    const ndc = new THREE.Vector3((clientX / window.innerWidth) * 2 - 1, 1 - (clientY / window.innerHeight) * 2, 0.5)
    const dir = ndc.unproject(camera).sub(camera.position)
    // Pointing back up the pitch never meets the goal.
    if (dir.z < 0.01) return null
    const t = -camera.position.z / dir.z
    return { x: camera.position.x + dir.x * t, y: camera.position.y + dir.y * t }
  }

  /** Where a spot on the pitch appears on screen, in pixels. Points behind the camera land far outside. */
  screenPoint(p: { x: number; z: number }): Vec2 {
    const camera = this.view?.rig.camera
    if (!camera) return { x: 0, y: 0 }
    const v = new THREE.Vector3(p.x, 0.9, p.z).applyMatrix4(camera.matrixWorldInverse)
    if (v.z > -0.5) return { x: Math.sign(v.x) * 1e5, y: window.innerHeight * 0.6 }
    v.applyMatrix4(camera.projectionMatrix)
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight }
  }

  /** `dt` is world time, so slow motion slows particles too. `realDt` keeps the camera responsive. */
  frame(realDt: number, dt: number, alpha: number, aim: ShotRequest | null = null): void {
    const { sim, view } = this
    if (!sim || !view) return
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

    this.goal.update(dt, ball, p)
    this.particles.update(dt)
    view.update({ realDt, dt, alpha, ball: p, ballVisible: this.ball.visible, aim })
    this.sun.aim(view.focus.x, view.focus.z, view.focus.size)
    this.gl.render(this.scene, view.rig.camera)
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
