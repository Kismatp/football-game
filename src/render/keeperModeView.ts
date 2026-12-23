import * as THREE from 'three'
import { CANNON } from '../config/gameConfig'
import { v3 } from '../core/math'
import type { MatchSim } from '../sim/match'
import { KeeperCamera } from './cameraRig'
import { CannonView } from './cannonView'
import { LandingMarker } from './effects'
import { disposeTree, type Frame, type ModeView, type Stage } from './modeView'
import { PlayerView } from './playerView'

const DOWNFIELD = { x: 0, z: -1 }

export class KeeperModeView implements ModeView {
  readonly group = new THREE.Group()
  readonly rig = new KeeperCamera()
  readonly focus = { x: 0, z: -1, size: 7 }
  private readonly cannon = new CannonView()
  private readonly marker = new LandingMarker()
  private readonly keeper: PlayerView
  private readonly off: () => void

  constructor(private readonly sim: MatchSim, stage: Stage) {
    this.keeper = new PlayerView(sim.setup.player, sim.setup.team.keeperKit, true)
    this.group.add(this.keeper.group, this.cannon.group, this.marker.group)
    this.off = sim.events.on('shotFired', ({ plan }) => {
      this.cannon.fire()
      const at = v3(CANNON.position.x, CANNON.muzzleHeight, CANNON.position.z)
      const n = plan.velocity
      const dir = v3(n.x * 0.12, n.y * 0.12, n.z * 0.12)
      stage.particles.burst(at, { count: 5, color: '#ffd27a', size: 0.9, speed: 1, life: 0.14, dir })
      stage.particles.burst(at, { count: 18, color: '#eef1f3', size: 0.6, grow: 2.2, speed: 1.4, life: 0.9, alpha: 0.6, dir })
      this.rig.shake(0.18)
    })
  }

  update(f: Frame): void {
    const { sim, keeper } = this
    const watch = f.ballVisible ? f.ball : { x: 0, y: 1.2, z: CANNON.position.z }
    keeper.update(sim.keeper.prevPose, sim.keeper.pose, f.alpha, watch, DOWNFIELD)
    this.cannon.update(f.dt, sim)
    this.marker.update(sim)
    this.rig.update(f.realDt, sim, keeper.joints.head, f.ball, sim.keeper.roll)
  }

  dispose(): void {
    this.off()
    disposeTree(this.group)
  }
}
