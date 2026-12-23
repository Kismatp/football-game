import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Rng } from '../core/rng'
import type { Vec3 } from '../core/math'
import { JOINTS, type Joint, type KeeperPose } from '../sim/keeper'
import type { Kit, PlayerProfile } from '../sim/types'
import { paint } from './textures'

const UPPER_ARM = 0.34
const FOREARM = 0.36
const THIGH = 0.45
const SHIN = 0.45
const UP = new THREE.Vector3(0, 1, 0)

const std = (color: string, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness })

/** Middle joint of a two-bone limb, bent towards `pole`. */
function solveJoint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const dir = b.clone().sub(a)
  const d = Math.min(dir.length(), (l1 + l2) * 0.999)
  dir.normalize()
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d || 1)
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize()
  return a.clone().addScaledVector(dir, along).addScaledVector(bend, out)
}

/** Dresses the simulation's joint positions with a stylised footballer. Holds no gameplay state. */
export class PlayerView {
  readonly group = new THREE.Group()
  /** Interpolated joints for this frame; the camera rig reads the head from here. */
  readonly joints = Object.fromEntries(JOINTS.map((j) => [j, new THREE.Vector3()])) as Record<Joint, THREE.Vector3>
  private torso = new THREE.Group()
  private head = new THREE.Group()
  private gloves: THREE.Group[] = []
  private limbs: Record<'upper' | 'fore' | 'thigh' | 'shin', THREE.Mesh[]> = { upper: [], fore: [], thigh: [], shin: [] }
  private balls: Record<'shoulder' | 'elbow' | 'knee', THREE.Mesh[]> = { shoulder: [], elbow: [], knee: [] }
  private boots: THREE.Mesh[] = []
  private hips: THREE.Mesh

  constructor(player: PlayerProfile, kit: Kit, isKeeper: boolean) {
    const { look } = player
    const shirt = std(kit.shirt)
    const skin = std(look.skin, 0.6)

    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.3, 6, 18), shirt)
    chest.scale.set(1.22, 1, 0.82)
    chest.position.y = -0.2
    const number = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.24), new THREE.MeshStandardMaterial({
      map: paint(128, 160, (c, w, h) => {
        c.fillStyle = '#ffffff'
        c.font = '900 140px "Bahnschrift","Arial Black",sans-serif'
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(String(player.shirtNumber), w / 2, h / 2 + 8, w)
      }),
      transparent: true, roughness: 0.8,
    }))
    number.position.set(0, -0.14, 0.142)
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 18).rotateX(Math.PI / 2), std(kit.trim))
    collar.position.y = 0.105
    this.torso.add(chest, number, collar)
    this.hips = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12).scale(1.12, 0.85, 0.9), std(kit.shorts))

    this.buildHead(look.hair, skin)

    const limb = (list: THREE.Mesh[], r1: number, r2: number, mat: THREE.Material) =>
      list.push(new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, 1, 14), mat))
    const joint = (list: THREE.Mesh[], r: number, mat: THREE.Material) =>
      list.push(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat))
    for (let i = 0; i < 2; i++) {
      limb(this.limbs.upper, 0.055, 0.07, shirt)
      limb(this.limbs.fore, 0.042, 0.055, isKeeper ? shirt : skin)
      limb(this.limbs.thigh, 0.072, 0.098, std(kit.shorts))
      limb(this.limbs.shin, 0.048, 0.068, std(kit.socks))
      joint(this.balls.shoulder, 0.075, shirt)
      joint(this.balls.elbow, 0.056, isKeeper ? shirt : skin)
      joint(this.balls.knee, 0.072, skin)
      this.boots.push(new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.15, 4, 10).rotateX(Math.PI / 2), std('#171a20', 0.4)))
      this.gloves.push(isKeeper ? this.buildGlove(look.gloves, i === 0 ? -1 : 1) : this.buildHand(skin))
    }
    this.group.add(this.torso, this.hips, this.head, ...this.gloves, ...this.boots,
      ...Object.values(this.limbs).flat(), ...Object.values(this.balls).flat())
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) { o.castShadow = true; o.frustumCulled = false }
    })
  }

  private buildHead(hairColor: string, skin: THREE.Material): void {
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 16).scale(0.92, 1.08, 1), skin)
    const eyeGeo = [-1, 1].map((s) => new THREE.SphereGeometry(0.014, 8, 8).translate(s * 0.045, 0.008, -0.119))
    const eyes = new THREE.Mesh(mergeGeometries(eyeGeo), std('#1a1f2a', 0.3))
    // Swept-back layered spikes, the reference keeper's signature.
    const rng = new Rng(7)
    const locks: THREE.BufferGeometry[] = []
    const base = new THREE.Color(hairColor)
    const lock = (dir: THREE.Vector3, size: number) => {
      const g = new THREE.ConeGeometry(0.046 * size, 0.17 * size, 6).translate(0, 0.05 * size, 0)
      // Combed back over the skull: mostly along the surface, lifting slightly at the tips.
      const flow = new THREE.Vector3(dir.x * 0.5, -0.15, 1)
      flow.addScaledVector(dir, -flow.dot(dir)).normalize()
      const lean = flow.addScaledVector(dir, 0.42).normalize()
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, lean))
      g.translate(dir.x * 0.1, dir.y * 0.116 + 0.01, dir.z * 0.106)
      const shade = base.clone().multiplyScalar(rng.range(0.78, 1.12))
      const n = g.getAttribute('position').count
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [shade.r, shade.g, shade.b][i % 3]), 3))
      locks.push(g)
    }
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < 74; i++) {
      const y = 1 - (i / 74) * 1.35
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const dir = new THREE.Vector3(Math.cos(i * golden) * r, y, Math.sin(i * golden) * r)
      // Leave the face clear.
      if (dir.z < -0.35 && dir.y < 0.62) continue
      if (dir.y < 0 && dir.z < 0.1) continue
      lock(dir, rng.range(0.85, 1.25))
    }
    const hair = new THREE.Mesh(mergeGeometries(locks), new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.6,
    }))
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.131, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), std(hairColor))
    cap.rotation.x = 0.55
    this.head.add(skull, eyes, hair, cap)
  }

  private buildHand(skin: THREE.Material): THREE.Group {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8).scale(0.9, 1.25, 0.6), skin))
    return g
  }

  /** Built with fingers along +y and the palm facing -z. `side` puts the thumb on the inside. */
  private buildGlove(color: string, side: number): THREE.Group {
    const g = new THREE.Group()
    const main: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.075, 14, 10).scale(0.95, 1, 0.5).translate(0, 0.02, 0)]
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.034
      main.push(new THREE.CapsuleGeometry(0.0185, 0.075, 4, 8).rotateZ(-x * 2.2).translate(x * 1.25, 0.115 - Math.abs(i - 1.5) * 0.008, 0))
    }
    main.push(new THREE.CapsuleGeometry(0.02, 0.06, 4, 8).rotateZ(side * 0.95).translate(-side * 0.082, 0.045, -0.01))
    g.add(new THREE.Mesh(mergeGeometries(main), std(color, 0.55)))
    const stripes = [0.0, 0.04].map((y) => new THREE.BoxGeometry(0.1, 0.012, 0.01).translate(0, y, 0.036))
    g.add(new THREE.Mesh(mergeGeometries([
      new THREE.CylinderGeometry(0.052, 0.058, 0.07, 14).translate(0, -0.065, 0), ...stripes,
    ]), std('#ffffff', 0.6)))
    g.scale.setScalar(1.3)
    return g
  }

  /** `facing` is the way the chest points along the ground. */
  update(prev: KeeperPose, next: KeeperPose, alpha: number, lookAt: Vec3, facing: { x: number; z: number }): void {
    const J = this.joints
    for (const j of JOINTS) {
      const a = prev[j]
      const b = next[j]
      J[j].set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha)
    }
    const up = J.chest.clone().sub(J.hip).normalize()
    const right = new THREE.Vector3(facing.x, 0, facing.z).cross(up).normalize()
    const back = right.clone().cross(up)
    const basis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back))
    this.torso.position.copy(J.chest)
    this.torso.quaternion.copy(basis)
    this.hips.position.copy(J.hip)
    this.hips.quaternion.copy(basis)

    this.head.position.copy(J.head)
    const gaze = new THREE.Vector3(lookAt.x, lookAt.y, lookAt.z).sub(J.head).normalize()
    // Necks only turn so far.
    gaze.lerp(back.clone().negate(), 0.45).normalize()
    const headRight = gaze.clone().cross(up).normalize()
    this.head.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(headRight, headRight.clone().cross(gaze), gaze.clone().negate()))

    ;[J.handL, J.handR].forEach((hand, i) => {
      const s = i ? 1 : -1
      const shoulder = J.chest.clone().addScaledVector(right, s * 0.21).addScaledVector(up, 0.02)
      const pole = right.clone().multiplyScalar(s * 0.7).addScaledVector(up, -0.8).addScaledVector(back, 0.3)
      const elbow = solveJoint(shoulder, hand, UPPER_ARM, FOREARM, pole)
      this.span(this.limbs.upper[i], shoulder, elbow)
      this.span(this.limbs.fore[i], elbow, hand)
      this.balls.shoulder[i].position.copy(shoulder)
      this.balls.elbow[i].position.copy(elbow)
      // Fingers continue the forearm but always open upwards enough to show a hand, not a fist.
      const fingers = hand.clone().sub(elbow).normalize().addScaledVector(up, 0.9).normalize()
      const palmBack = back.clone().addScaledVector(fingers, -back.dot(fingers)).normalize()
      const gloveRight = fingers.clone().cross(palmBack).normalize()
      this.gloves[i].position.copy(hand)
      this.gloves[i].quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(gloveRight, fingers, palmBack))
    })

    ;[J.footL, J.footR].forEach((foot, i) => {
      const s = i ? 1 : -1
      const hip = J.hip.clone().addScaledVector(right, s * 0.1)
      const pole = back.clone().multiplyScalar(-1).addScaledVector(right, s * 0.35)
      const knee = solveJoint(hip, foot, THIGH, SHIN, pole)
      this.span(this.limbs.thigh[i], hip, knee)
      this.span(this.limbs.shin[i], knee, foot)
      this.balls.knee[i].position.copy(knee)
      this.boots[i].position.copy(foot).addScaledVector(back, -0.05)
      this.boots[i].quaternion.copy(basis)
    })
  }

  private span(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const d = b.clone().sub(a)
    const len = d.length()
    mesh.position.copy(a).add(b).multiplyScalar(0.5)
    mesh.scale.set(1, len, 1)
    mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1).negate())
  }
}
