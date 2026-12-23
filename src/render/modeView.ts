import * as THREE from 'three'
import type { ShotRequest } from '../sim/types'
import type { CameraRig } from './cameraRig'
import type { Particles } from './effects'
import type { GoalView } from './goalView'

export interface Frame {
  /** Real seconds, for the camera. */
  realDt: number
  /** World seconds, slowed by slow motion. */
  dt: number
  /** Blend between the last two simulation steps. */
  alpha: number
  /** Interpolated ball position. */
  ball: THREE.Vector3
  ballVisible: boolean
  /** Shot being lined up, if any. */
  aim: ShotRequest | null
}

/** Shared scene pieces a mode can use. */
export interface Stage { particles: Particles; goal: GoalView }

/** The part of the picture that differs between modes: who is on the pitch, and the camera. */
export interface ModeView {
  readonly group: THREE.Group
  readonly rig: CameraRig
  /** Centre and half-size of the area that needs shadows. */
  readonly focus: { x: number; z: number; size: number }
  update(frame: Frame): void
  dispose(): void
}

/** Release everything a view put on the graphics card. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.geometry.dispose()
    for (const m of [o.material].flat() as (THREE.Material & { map?: THREE.Texture | null })[]) {
      m.map?.dispose()
      m.dispose()
    }
  })
}
