import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FIELD } from '../config/gameConfig'
import { PALETTE } from '../config/theme'
import { Rng } from '../core/rng'
import { brickTexture, facadeTexture, fenceTexture, signTexture, skyTexture, turfTexture } from './textures'

const lambert = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...extra })

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z)
}

/** Box whose UVs tile a facade texture at a constant real-world scale. */
function facadeBox(w: number, h: number, d: number, x: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.getAttribute('uv')
  const tile = 6.4
  for (let face = 0; face < 6; face++) {
    const across = face < 2 ? d : w
    // Roof and floor: collapse onto a plain bit of wall so no windows appear there.
    const flat = face === 2 || face === 3
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i,
        flat ? 0.02 : uv.getX(i) * Math.max(1, Math.round(across / tile)),
        flat ? 0.2 : uv.getY(i) * Math.max(1, Math.round(h / tile)))
    }
  }
  return g.translate(x, h / 2, z)
}

function pitchMarkings(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const W = 0.12
  const strip = (x1: number, z1: number, x2: number, z2: number) => {
    const w = Math.max(Math.abs(x2 - x1), 0) + W
    const d = Math.max(Math.abs(z2 - z1), 0) + W
    parts.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate((x1 + x2) / 2, 0, (z1 + z2) / 2))
  }
  const ring = (cx: number, cz: number, r: number, from = 0, sweep = Math.PI * 2) =>
    parts.push(new THREE.RingGeometry(r - W / 2, r + W / 2, 64, 1, from, sweep).rotateX(-Math.PI / 2).translate(cx, 0, cz))
  const spot = (x: number, z: number) =>
    parts.push(new THREE.CircleGeometry(0.16, 20).rotateX(-Math.PI / 2).translate(x, 0, z))

  const hw = FIELD.width / 2
  const L = FIELD.length
  for (const end of [0, 1]) {
    const z = (d: number) => (end ? -L + d : -d)
    strip(-hw, z(0), hw, z(0))
    for (const [halfWidth, depth] of [[9.16, 5.5], [20.16, 16.5]]) {
      strip(-halfWidth, z(0), -halfWidth, z(depth))
      strip(halfWidth, z(0), halfWidth, z(depth))
      strip(-halfWidth, z(depth), halfWidth, z(depth))
    }
    spot(0, z(11))
    const a = Math.acos(5.5 / 9.15)
    ring(0, z(11), 9.15, (end ? -Math.PI / 2 : Math.PI / 2) - a, a * 2)
  }
  strip(-hw, 0, -hw, -L)
  strip(hw, 0, hw, -L)
  strip(-hw, -L / 2, hw, -L / 2)
  ring(0, -L / 2, 9.15)
  spot(0, -L / 2)

  const mesh = new THREE.Mesh(mergeGeometries(parts), lambert(PALETTE.line, {
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }))
  mesh.position.y = 0.006
  mesh.receiveShadow = true
  return mesh
}

function apartments(rng: Rng): THREE.Object3D {
  const group = new THREE.Group()
  const walls: THREE.BufferGeometry[][] = PALETTE.facades.map(() => [])
  const roofs: THREE.BufferGeometry[] = []
  const tanks: THREE.BufferGeometry[] = []
  const place = (x: number, z: number) => {
    const w = rng.range(9, 14)
    const d = rng.range(9, 13)
    const h = Math.round(rng.range(3, 6)) * 3.2
    walls[Math.floor(rng.next() * walls.length)].push(facadeBox(w, h, d, x, z))
    roofs.push(box(w + 0.7, 0.5, d + 0.7, x, h + 0.25, z), box(w * 0.36, 2.6, d * 0.36, x + w * 0.2, h + 1.6, z))
    for (const o of [-0.28, -0.08]) {
      tanks.push(new THREE.CylinderGeometry(0.75, 0.75, 1.7, 10).translate(x + w * o, h + 1.6, z + d * 0.2))
    }
  }
  for (let x = -92; x <= 92; x += 14.5) place(x + rng.range(-1.5, 1.5), -112 + rng.range(-3, 3))
  for (let x = -84; x <= 84; x += 16) place(x + rng.range(-2, 2), -132)
  for (let z = -96; z <= 34; z += 15) place(-58 + rng.range(-2, 2), z)
  for (let z = -90; z <= 30; z += 17) place(-78, z)
  for (let z = -96; z <= 30; z += 16) place(86 + rng.range(-2, 2), z)
  for (let x = -40; x <= 60; x += 16) place(x + rng.range(-2, 2), 44)

  walls.forEach((parts, i) => {
    if (!parts.length) return
    group.add(new THREE.Mesh(mergeGeometries(parts),
      new THREE.MeshLambertMaterial({ map: facadeTexture(PALETTE.facades[i]) })))
  })
  group.add(new THREE.Mesh(mergeGeometries(roofs), lambert('#d6d2c9')))
  group.add(new THREE.Mesh(mergeGeometries(tanks), lambert('#23272c')))
  return group
}

function trees(rng: Rng): THREE.Object3D {
  const group = new THREE.Group()
  const tint = (g: THREE.BufferGeometry, color: string) => {
    const c = new THREE.Color(color)
    const n = g.getAttribute('position').count
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3))
    return g.index ? g.toNonIndexed() : g
  }
  const conifer = mergeGeometries([
    tint(new THREE.CylinderGeometry(0.2, 0.3, 2, 6).translate(0, 1, 0), '#5a4030'),
    tint(new THREE.ConeGeometry(2.3, 3.4, 8).translate(0, 2.9, 0), '#2c5f2c'),
    tint(new THREE.ConeGeometry(1.8, 3, 8).translate(0, 4.7, 0), '#37722f'),
    tint(new THREE.ConeGeometry(1.15, 2.6, 8).translate(0, 6.4, 0), '#458437'),
  ])
  const crown = (r: number, x: number, y: number, z: number, color: string) =>
    tint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), color)
  const broadleaf = mergeGeometries([
    tint(new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6).translate(0, 1.2, 0), '#5a4030'),
    crown(2, 0, 3.7, 0, '#3f7a2c'), crown(1.5, 1.3, 3.2, 0.4, '#356b28'),
    crown(1.5, -1.2, 3.3, -0.3, '#4a8833'), crown(1.3, 0.1, 5, 0.2, '#569639'),
  ])
  const spots: [number, number][] = []
  for (let x = -46; x <= 46; x += 5.4) spots.push([x + rng.range(-1, 1), -90 + rng.range(-1.5, 1.5)])
  for (let z = -86; z <= 16; z += 6) spots.push([-42 + rng.range(-1.5, 1.5), z])
  for (const z of [-84, -76, -62, -27, 3, 9]) spots.push([43 + rng.range(-1, 1), z])
  for (let x = -34; x <= 40; x += 7) spots.push([x + rng.range(-1, 1), 17 + rng.range(-1, 1)])

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const pick = spots.map(() => rng.next() < 0.62)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  for (const [geo, wanted] of [[conifer, true], [broadleaf, false]] as const) {
    const mine = spots.filter((_, i) => pick[i] === wanted)
    const inst = new THREE.InstancedMesh(geo, mat, mine.length)
    mine.forEach(([x, z], i) => {
      const s = rng.range(0.85, 1.3)
      inst.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, rng.range(0, 6)), new THREE.Vector3(s, s, s)))
    })
    inst.computeBoundingSphere()
    group.add(inst)
  }
  return group
}

/** Low modern block facing the pitch, with a lettered fascia. Built facing -x. */
function clubBuilding(name: string, width: number, height: number): THREE.Group {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(mergeGeometries([
    box(10, height, width, 5, height / 2, 0),
    box(3, 0.5, width * 0.46, -1.2, height * 0.56, 0),
  ]), lambert('#dfe3e6')))
  g.add(new THREE.Mesh(mergeGeometries([
    box(0.3, height * 0.36, width * 0.98, -0.1, height * 0.8, 0),
  ]), lambert('#39424d')))
  g.add(new THREE.Mesh(mergeGeometries([
    box(0.2, height * 0.44, width * 0.4, -0.08, height * 0.25, 0),
    box(0.2, height * 0.24, width * 0.2, -0.08, height * 0.32, width * 0.36),
    box(0.2, height * 0.24, width * 0.2, -0.08, height * 0.32, -width * 0.36),
  ]), new THREE.MeshStandardMaterial({ color: '#2b4a63', roughness: 0.25, metalness: 0.3 })))
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.8, width * 0.1),
    new THREE.MeshBasicMaterial({ map: signTexture(name, '#39424d', '#ffffff') }),
  )
  sign.rotation.y = -Math.PI / 2
  sign.position.set(-0.3, height * 0.8, 0)
  g.add(sign)
  return g
}

function dugout(): THREE.Group {
  const g = new THREE.Group()
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.5, 6, 16, 1, true, 0, Math.PI * 0.62),
    new THREE.MeshLambertMaterial({ color: '#cfe4ee', transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  )
  shell.rotation.x = Math.PI / 2
  shell.position.y = 0.5
  const seats = Array.from({ length: 6 }, (_, i) => box(0.5, 0.45, 0.55, 0.6, 0.55, -2.4 + i * 0.95))
  g.add(shell, new THREE.Mesh(mergeGeometries(seats), lambert('#b9e23b')))
  return g
}

export interface Sun { aim(x: number, z: number, size: number): void }

export function buildEnvironment(scene: THREE.Scene): Sun {
  const rng = new Rng(2024)

  const sky = skyTexture()
  sky.mapping = THREE.EquirectangularReflectionMapping
  scene.background = sky
  scene.fog = new THREE.Fog('#cfe3f2', 90, 260)

  const apron = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), lambert('#7d8a80'))
  apron.position.y = -0.03
  scene.add(apron)
  const turf = new THREE.Mesh(
    new THREE.PlaneGeometry(74, 94).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: turfTexture([74 / 8, 94 / 11]) }),
  )
  turf.position.set(0, 0, -38)
  turf.receiveShadow = true
  scene.add(turf, pitchMarkings())

  scene.add(apartments(rng), trees(rng))

  const academy = clubBuilding('FOOTBALL ACADEMY', 26, 8)
  academy.position.set(41, 0, -45)
  const changing = clubBuilding('CHANGING ROOMS', 18, 5)
  changing.position.set(41, 0, -12)
  scene.add(academy, changing)
  for (const z of [-30, -56]) {
    const d = dugout()
    d.position.set(33.6, 0, z)
    scene.add(d)
  }

  // Perimeter: brick behind the goal, white boards at the far end, mesh fence around the sides.
  const brick = new THREE.Mesh(box(74, 3.2, 0.4, 0, 1.6, 9), new THREE.MeshLambertMaterial({ map: brickTexture([24, 2]) }))
  brick.receiveShadow = true
  const boards = new THREE.Mesh(box(44, 1.5, 0.2, 0, 0.75, -84.2), lambert('#f2f4f5'))
  scene.add(brick, boards)
  const fence = (len: number, x: number, z: number, ry: number) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(len, 4), new THREE.MeshLambertMaterial({
      map: fenceTexture([len / 3, 1]), transparent: true, side: THREE.DoubleSide, depthWrite: false,
    }))
    f.position.set(x, 2, z)
    f.rotation.y = ry
    scene.add(f)
  }
  fence(94, -37, -38, Math.PI / 2)
  fence(94, 37, -38, Math.PI / 2)
  fence(74, 0, -85, 0)

  scene.add(new THREE.HemisphereLight('#dcefff', '#4d7a48', 1.9))
  const sun = new THREE.DirectionalLight('#fff3da', 2.6)
  sun.position.set(-9, 17, -9)
  sun.target.position.set(0, 0, -1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  const s = sun.shadow.camera
  s.left = -7; s.right = 7; s.top = 7; s.bottom = -7; s.near = 4; s.far = 36
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)
  let size = 7
  return {
    /** Keep the shadow map centred on the action, so shadows stay sharp wherever play is. */
    aim(x, z, next) {
      // Snap to whole metres, otherwise shadow edges shimmer as the light moves.
      sun.target.position.set(Math.round(x), 0, Math.round(z))
      sun.position.set(sun.target.position.x - 9, 17, sun.target.position.z - 8)
      if (next === size) return
      size = next
      s.left = s.bottom = -size
      s.right = s.top = size
      s.updateProjectionMatrix()
    },
  }
}
