import * as THREE from 'three'
import { PALETTE } from '../config/theme'

/** Every texture is painted at startup, so the game ships with no image assets. */
export function paint(
  w: number, h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { repeat?: [number, number]; mipmaps?: boolean } = {},
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!, w, h)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.generateMipmaps = opts.mipmaps ?? true
  if (!tex.generateMipmaps) tex.minFilter = THREE.LinearFilter
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(...opts.repeat)
  }
  return tex
}

export const turfTexture = (repeat: [number, number]) => paint(1024, 1024, (c, w, h) => {
  c.fillStyle = PALETTE.turfLight
  c.fillRect(0, 0, w, h)
  c.fillStyle = PALETTE.turfDark
  c.fillRect(0, h / 2, w, h / 2)
  for (let i = 0; i < 60000; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(8,44,10,.1)' : 'rgba(200,240,160,.07)'
    c.fillRect(Math.random() * w, Math.random() * h, 1.5, 2 + Math.random() * 3)
  }
}, { repeat })

export const netTexture = () => paint(64, 64, (c, w, h) => {
  c.clearRect(0, 0, w, h)
  c.strokeStyle = '#ffffff'
  c.lineWidth = 9
  c.strokeRect(0, 0, w, h)
}, { repeat: [1, 1] })

export const skyTexture = () => paint(2048, 1024, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h * 0.52)
  g.addColorStop(0, PALETTE.skyTop)
  g.addColorStop(1, PALETTE.skyLow)
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  const puff = (x: number, y: number, r: number, a: number) => {
    for (const ox of [-w, 0, w]) {
      const p = c.createRadialGradient(x + ox, y, 0, x + ox, y, r)
      p.addColorStop(0, `rgba(255,255,255,${a})`)
      p.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = p
      c.fillRect(x + ox - r, y - r, r * 2, r * 2)
    }
  }
  for (let i = 0; i < 20; i++) {
    const cx = (i / 20) * w + Math.random() * 60
    const cy = h * (0.24 + Math.random() * 0.17)
    const size = 34 + Math.random() * 46
    for (let k = 0; k < 26; k++) {
      const spread = (Math.random() - 0.5) * 2
      puff(cx + spread * size * 2.4, cy + (Math.random() - 0.6) * size * 0.55 * (1 - Math.abs(spread) * 0.6),
        size * (0.25 + Math.random() * 0.45), 0.24)
    }
  }
}, { mipmaps: false })

export const facadeTexture = (color: string) => paint(256, 256, (c, w, h) => {
  c.fillStyle = color
  c.fillRect(0, 0, w, h)
  // 2 bays by 2 floors per tile.
  for (let y = 0; y < 2; y++) {
    c.fillStyle = 'rgba(255,255,255,.28)'
    c.fillRect(0, y * 128, w, 8)
    c.fillStyle = 'rgba(0,0,0,.18)'
    c.fillRect(0, y * 128 + 8, w, 4)
    for (let x = 0; x < 2; x++) {
      const px = x * 128 + 30
      const py = y * 128 + 38
      c.fillStyle = 'rgba(255,255,255,.75)'
      c.fillRect(px - 5, py - 5, 78, 66)
      const g = c.createLinearGradient(0, py, 0, py + 56)
      g.addColorStop(0, '#8fb9dc')
      g.addColorStop(1, '#2f4a66')
      c.fillStyle = g
      c.fillRect(px, py, 68, 56)
      c.fillStyle = 'rgba(255,255,255,.8)'
      c.fillRect(px + 32, py, 4, 56)
    }
  }
}, { repeat: [1, 1] })

export const brickTexture = (repeat: [number, number]) => paint(256, 128, (c, w, h) => {
  c.fillStyle = '#b9a598'
  c.fillRect(0, 0, w, h)
  for (let row = 0; row < 8; row++) {
    for (let i = -1; i < 5; i++) {
      c.fillStyle = ['#8f5244', '#9a5a4a', '#a36552'][Math.abs(row * 3 + i * 5) % 3]
      c.fillRect(i * 64 + (row % 2) * 32 + 2, row * 16 + 2, 60, 12)
    }
  }
}, { repeat })

export const fenceTexture = (repeat: [number, number]) => paint(128, 128, (c, w, h) => {
  c.clearRect(0, 0, w, h)
  c.strokeStyle = 'rgba(30,42,50,.75)'
  c.lineWidth = 3
  for (let i = -128; i <= 256; i += 32) {
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 128, 128); c.stroke()
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i - 128, 128); c.stroke()
  }
  c.fillStyle = '#26343d'
  c.fillRect(0, 0, 6, h)
  c.fillRect(0, 0, w, 5)
}, { repeat })

export const signTexture = (text: string, bg: string, fg: string, w = 1024, h = 128) => paint(w, h, (c) => {
  c.fillStyle = bg
  c.fillRect(0, 0, w, h)
  c.fillStyle = fg
  c.font = `800 ${h * 0.56}px "Bahnschrift","Avenir Next Condensed","Roboto Condensed","Arial Narrow",sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(text, w / 2, h * 0.54, w * 0.92)
})

/** White ball with magenta geodesic seams: the borders between the 12 vertices of an icosahedron. */
export const ballTexture = () => paint(512, 256, (c, w, h) => {
  const p = (1 + Math.sqrt(5)) / 2
  const verts: number[][] = []
  for (const a of [-1, 1]) for (const b of [-p, p]) verts.push([0, a, b], [a, b, 0], [b, 0, a])
  const n = Math.hypot(1, p)
  const img = c.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    const theta = (y / h) * Math.PI
    for (let x = 0; x < w; x++) {
      const phi = (x / w) * Math.PI * 2
      const d = [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)]
      let best = -1
      let second = -1
      for (const v of verts) {
        const k = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / n
        if (k > best) { second = best; best = k } else if (k > second) second = k
      }
      const seam = best - second < 0.035
      const core = best > 0.955
      const rgb = seam ? [216, 40, 150] : core ? [32, 38, 66] : [250, 250, 252]
      img.data.set([...rgb, 255], (y * w + x) * 4)
    }
  }
  c.putImageData(img, 0, 0)
})

export const softDot = () => paint(64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.5, 'rgba(255,255,255,.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = g
  c.fillRect(0, 0, 64, 64)
})
