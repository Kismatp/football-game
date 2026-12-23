import * as THREE from 'three'
import { OPPONENTS, RIVAL_KEEPER, TEAMMATES } from '../config/profiles'
import { PALETTE } from '../config/theme'
import { v3 } from '../core/math'
import type { AttackSim } from '../sim/attack'
import type { Outfielder } from '../sim/outfielder'
import { AttackCamera } from './cameraRig'
import { AimReticle, GroundRing } from './effects'
import { disposeTree, type Frame, type ModeView, type Stage } from './modeView'
import { PlayerView } from './playerView'

const DOWNFIELD = { x: 0, z: -1 }

export class AttackModeView implements ModeView {
  readonly group = new THREE.Group()
  readonly rig = new AttackCamera()
  readonly focus = { x: 0, z: -11, size: 12 }
  private readonly keeper: PlayerView
  /** A new chance was just set up, so nothing should glide from the last one. */
  private fresh = true
  /** Views are kept per squad slot and reused, because players are recreated for every chance. */
  private readonly squad = new Map<string, PlayerView>()
  private readonly you = new GroundRing(PALETTE.gold)
  private readonly pass = new GroundRing(PALETTE.teal, 0.5, 0.62)
  private readonly warnings = [new GroundRing('#ff5a52', 0.4, 0.56), new GroundRing('#ff5a52', 0.4, 0.56)]
  private readonly reticle = new AimReticle()
  private readonly offs: (() => void)[]
  private readonly eye = new THREE.Vector3()
  private time = 0

  constructor(private readonly sim: AttackSim, stage: Stage) {
    this.keeper = new PlayerView(RIVAL_KEEPER, sim.setup.opponents.keeperKit, true)
    this.group.add(this.keeper.group, this.you.mesh, this.pass.mesh, this.reticle.group, ...this.warnings.map((w) => w.mesh))
    const turf = (at: { x: number; y: number; z: number }, count: number, up: number) =>
      stage.particles.burst(v3(at.x, 0.06, at.z), { count, color: '#4f9a45', size: 0.08, speed: 1.8, life: 0.45, gravity: 7, dir: v3(0, up, 0) })
    this.offs = [
      sim.events.on('kick', ({ kind, power }) => {
        turf(sim.ball.pos, kind === 'shot' ? 9 : 4, 1.8)
        if (kind === 'shot') this.rig.shake(0.12 + power * 0.16)
      }),
      sim.events.on('lunge', ({ at }) => turf(at, 12, 1.4)),
      sim.events.on('chance', () => { this.fresh = true }),
    ]
  }

  private viewOf(p: Outfielder, slot: number): PlayerView {
    const key = `${p.side}-${slot}`
    let view = this.squad.get(key)
    if (!view) {
      const { player, team, opponents } = this.sim.setup
      const who = p.side === 'defence' ? OPPONENTS[slot % OPPONENTS.length] : slot === 0 ? player : TEAMMATES[(slot - 1) % TEAMMATES.length]
      view = new PlayerView(who, (p.side === 'attack' ? team : opponents).kit, false)
      this.squad.set(key, view)
      this.group.add(view.group)
    }
    view.group.visible = true
    return view
  }

  update(f: Frame): void {
    const { sim } = this
    this.time += f.dt
    this.squad.forEach((v) => { v.group.visible = false })
    let hip = this.eye
    const draw = (list: Outfielder[]) => list.forEach((p, i) => {
      const view = this.viewOf(p, i)
      view.update(p.prevPose, p.pose, f.alpha, f.ball, p.forward)
      if (p === sim.active) hip = view.joints.hip
    })
    draw(sim.attackers)
    draw([...sim.defenders, ...sim.wall])
    this.keeper.update(sim.keeper.prevPose, sim.keeper.pose, f.alpha, f.ball, DOWNFIELD)

    const live = sim.phase === 'play' || sim.phase === 'ready'
    const pulse = 1 + Math.sin(this.time * 6) * 0.06
    this.you.at(live && sim.attackers.length > 1 ? hip : null)
    this.pass.at(live && sim.passTarget ? sim.passTarget.pos : null, pulse)
    this.warnings.forEach((w, i) => {
      const d = sim.defenders[i]
      const winding = sim.phase === 'play' && d?.action === 'brace'
      // Closes in as the lunge approaches: cut away before it does.
      w.at(winding ? d.pos : null, winding ? 1 + 1.3 * Math.max(0, 1 - d.clock / sim.level.defender.telegraph) : 1)
    })
    this.reticle.show(live && !sim.shotLive ? f.aim : null)

    // Glide between players when a pass switches control.
    const k = this.fresh || sim.phase === 'idle' || sim.phase === 'finished' ? 1 : 1 - Math.exp(-7 * f.realDt)
    this.fresh = false
    this.eye.lerp(hip, k)
    this.focus.x = this.eye.x * 0.6
    this.focus.z = Math.min(-6, this.eye.z + 6)
    this.rig.update(f.realDt, sim, this.eye, f.ball)
  }

  dispose(): void {
    this.offs.forEach((f) => f())
    disposeTree(this.group)
  }
}
