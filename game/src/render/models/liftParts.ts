import * as THREE from 'three'
import { ModelKit, oval, roundRect, type P3 } from './modelKit'

/**
 * Dimensions, paint and parts the lift models share. Heights match liftView.ts:
 * the rope runs along Z at ROPE over a chairlift tower and at STATION in a
 * terminal, GAUGE either side of the middle.
 */
export const ROPE = 11
export const STATION = 4.5
export const GAUGE = 2.6

export const GALV = '#aeb5bb'
export const STEEL = '#5a6067'
export const DARK = '#24282d'
export const RUBBER = '#17191c'
export const WHITE = '#e9edf0'
export const SNOW = '#eef4f9'
export const HUT = '#e2e5e2'
export const ORANGE = '#e98f2a'
export const metal = { gloss: 0.45 }

/** Wheels under the rope in pairs on rocking beams, each with its rubber liner. */
export function sheaves(k: ModelKit, x: number, out: number, wheels: number, rope = ROPE) {
  const r = 0.2, step = 0.47
  const y = rope - r
  const length = step * wheels
  for (let i = 0; i < wheels; i++) {
    const z = -length / 2 + step * (i + 0.5)
    k.bar(RUBBER, [x - 0.045, y, z], [x + 0.045, y, z], r, r, 16)
    k.bar(GALV, [x - 0.055, y, z], [x + 0.055, y, z], r * 0.74, r * 0.74, 14, metal)
    k.bar(DARK, [x - 0.075, y, z], [x + 0.075, y, z], 0.045, 0.045, 8, metal)
  }
  for (let p = 0; p < wheels / 2; p++) {
    const z = -length / 2 + step * (p * 2 + 1)
    for (const s of [-1, 1]) k.box(STEEL, [0.022, 0.12, step + 0.2], [x + s * 0.085, y - 0.02, z], 0, metal)
    k.box(STEEL, [0.1, 0.18, 0.16], [x, y - 0.17, z], 0.02, metal)
  }
  // Main beam, its hanger, and the rope catcher outside.
  k.box(STEEL, [0.11, 0.17, length * 0.74], [x, y - 0.33, 0], 0.02, metal)
  k.box(GALV, [0.2, 0.34, 0.24], [x, y - 0.5, 0], 0.03, metal)
  for (const z of [-length * 0.42, length * 0.42]) k.pipe(GALV, [[x, y - 0.3, z * 0.8], [x + out * 0.22, y - 0.24, z], [x + out * 0.26, y + 0.12, z]], 0.022, 6, 6, metal)
}


/** A round sleeve of padding with straps, for the foot of a tower. */
export function towerPad(k: ModelKit, colour: string, r: number, height: number) {
  const ring = (y: number, radius: number) => oval(radius, radius, y, 16)
  k.loft(colour, [ring(0.05, r - 0.04), ring(0.12, r), ring(height * 0.48, r), ring(height * 0.5, r - 0.03), ring(height * 0.52, r), ring(height - 0.06, r), ring(height, r - 0.05), ring(height, r * 0.6)], { crease: 0.9 })
  k.loft(SNOW, [ring(height - 0.01, r - 0.02), ring(height + 0.05, r - 0.05), ring(height + 0.09, r * 0.55)], { crease: 1.3 })
}

/** A horizontal bull wheel: rim, liner, spokes, hub. */
export function bullWheel(k: ModelKit, y: number, colour: string, spokes = 8) {
  k.add(new THREE.TorusGeometry(GAUGE - 0.05, 0.1, 8, 40).rotateX(Math.PI / 2).translate(0, y, 0), RUBBER, { crease: 1.2 })
  k.add(new THREE.TorusGeometry(GAUGE - 0.17, 0.085, 6, 40).rotateX(Math.PI / 2).translate(0, y, 0), colour, { crease: 1.2, gloss: 0.4 })
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2
    k.bar(colour, [Math.sin(a) * 0.3, y, Math.cos(a) * 0.3], [Math.sin(a) * (GAUGE - 0.2), y, Math.cos(a) * (GAUGE - 0.2)], 0.09, 0.06, 6, metal)
  }
  k.bar(STEEL, [0, y - 0.22, 0], [0, y + 0.3, 0], 0.34, 0.34, 14, metal)
}

/** An operator hut: boarded walls (returned apart, so they can be clad), framed windows, door, roof under snow. */
export function hut(k: ModelKit, walls: ModelKit, at: [number, number], size: [number, number, number], o: { roof: 'flat' | 'gable'; door: 1 | -1; wall: string; seams: boolean; paint?: string }) {
  const [x, z] = at, [w, h, d] = size
  walls.box(o.wall, [w, h + 0.4, d], [x, h / 2 - 0.2, z])
  if (o.seams) {
    // Vertical metal siding: ribs a little lighter than the wall.
    const rib = `#${new THREE.Color(o.wall).lerp(new THREE.Color('#ffffff'), 0.16).getHexString()}`
    for (let i = 0; i <= 12; i++) for (const s of [-1, 1]) k.box(rib, [0.03, h, 0.025], [x - w / 2 + (i * w) / 12, h / 2, z + s * (d / 2 + 0.008)])
    for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) k.box(rib, [0.025, h, 0.03], [x + s * (w / 2 + 0.008), h / 2, z - d / 2 + (i * d) / 10])
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('#f3f4f2', [0.12, h + 0.4, 0.12], [x + sx * (w / 2), h / 2 - 0.2, z + sz * (d / 2)], 0.015)
  const window = (cx: number, cz: number, across: number, tall: number, side: boolean, panes: number) => {
    const y = h * 0.62
    const s = side ? Math.sign(cx - x) : Math.sign(cz - z)
    const piece = (colour: string, along: number, high: number, deep: number, da: number, dy: number, proud: number, gloss = 0) =>
      k.box(colour, side ? [deep, high, along] : [along, high, deep], side ? [cx + s * proud, y + dy, cz + da] : [cx + da, y + dy, cz + s * proud], 0, { gloss })
    piece('#141c24', across, tall, 0.04, 0, 0, 0.02, 0.6)
    for (const e of [-1, 1]) {
      piece('#f3f4f2', 0.08, tall + 0.16, 0.08, (e * (across + 0.08)) / 2, 0, 0.03)
      piece('#f3f4f2', across + 0.16, 0.08, e < 0 ? 0.15 : 0.08, 0, (e * (tall + 0.08)) / 2, 0.03)
    }
    for (let i = 1; i < panes; i++) piece('#f3f4f2', 0.045, tall, 0.06, -across / 2 + (across * i) / panes, 0, 0.03)
    piece(SNOW, across + 0.1, 0.05, 0.12, 0, -tall / 2 - 0.02, 0.05)
  }
  for (const s of [-1, 1]) window(x + (s * w) / 2, z, d * 0.62, h * 0.33, true, 2)
  window(x, z - (o.door * d) / 2, w * 0.66, h * 0.33, false, 3)
  // Door with a window in it, a step, a lamp over it.
  const face = z + (o.door * d) / 2
  const dx = x + o.door * w * 0.2
  k.box('#f3f4f2', [1.06, 2.12, 0.06], [dx, 1.04, face + o.door * 0.02])
  k.box(o.paint ?? '#7a2b22', [0.88, 2.0, 0.06], [dx, 1.0, face + o.door * 0.045], 0.012)
  k.box('#141c24', [0.5, 0.62, 0.02], [dx, 1.5, face + o.door * 0.082], 0, { gloss: 0.6 })
  k.box('#c9ced3', [0.04, 0.05, 0.08], [dx - 0.34, 1.0, face + o.door * 0.1], 0, metal)
  k.box('#6b5a48', [1.2, 0.16, 0.7], [dx, 0.02, face + o.door * 0.4], 0.02)
  k.box('#ffd58a', [0.16, 0.16, 0.12], [dx, 2.28, face + o.door * 0.08], 0.03)
  window(x - o.door * w * 0.25, face, w * 0.34, h * 0.33, false, 1)
  if (o.roof === 'flat') {
    k.box('#7f878f', [w + 0.5, 0.2, d + 0.5], [x, h + 0.1, z], 0.03, metal)
    const cap = (out: number, y: number) => roundRect(w / 2 + out, z - d / 2 - out, z + d / 2 + out, y, 0.4, 4, x)
    k.loft(SNOW, [cap(0.2, h + 0.18), cap(0.25, h + 0.3), cap(0.14, h + 0.46), cap(-0.5, h + 0.54)], { caps: 'end', crease: 1.4 })
  } else {
    const rise = w * 0.34, over = 0.36, long = d / 2 + 0.36
    walls.face(o.wall, [[x - w / 2, h, z + d / 2], [x + w / 2, h, z + d / 2], [x, h + rise, z + d / 2]])
    walls.face(o.wall, [[x + w / 2, h, z - d / 2], [x - w / 2, h, z - d / 2], [x, h + rise, z - d / 2]])
    const drop = (rise * over) / (w / 2)
    for (const s of [-1, 1]) {
      const slab = (lift: number, thick: number, colour: string, out: number, sag: number, soft: boolean) => {
        const rings: P3[][] = []
        for (let i = 0; i <= 6; i++) {
          const t = i / 6
          const px = THREE.MathUtils.lerp(0, w / 2 + over + out, t), py = h + rise - (px * rise) / (w / 2)
          const th = thick * (soft ? 0.75 + 0.45 * Math.sin(t * Math.PI * 0.8) : 1) * (soft && i === 6 ? 0.45 : 1)
          const zz = long + out + (soft ? 0.03 * Math.sin(i * 2.4) : 0)
          rings.push([[x + s * px, py + lift, z + zz], [x + s * px, py + lift, z - zz], [x + s * px, py + lift + th, z - zz + sag], [x + s * px, py + lift + th, z + zz - sag]])
        }
        k.loft(colour, rings, { caps: true, crease: soft ? 1.1 : 0.3, flip: s > 0 })
      }
      slab(0.02, 0.12, '#3b4046', 0, 0, false)
      slab(0.13, 0.26, SNOW, 0.05, 0.08, true)
      // Rafter ends under the eave.
      for (let i = 0; i < 6; i++) k.box('#6f5a45', [0.4, 0.1, 0.07], [x + s * (w / 2 + 0.14), h - drop * 0.4 - 0.02, z - d / 2 + 0.1 + (i * (d - 0.2)) / 5], 0, { turn: [0, 0, -s * Math.atan2(rise, w / 2)] })
    }
    k.bar('#4a4f55', [x + w * 0.26, h + rise * 0.4, z - d * 0.22], [x + w * 0.26, h + rise + 0.75, z - d * 0.22], 0.08, 0.08, 9, metal)
    k.bar('#3b4046', [x + w * 0.26, h + rise + 0.8, z - d * 0.22], [x + w * 0.26, h + rise + 0.9, z - d * 0.22], 0.16, 0.03, 9, metal)
  }
}

/** Red poles with two ropes hanging between them. */
export function fence(k: ModelKit, points: [number, number][], height = 1.05) {
  for (const [x, z] of points) {
    k.bar('#c8322b', [x, -0.6, z], [x, height + 0.16, z], 0.03, 0.026, 7)
    k.bar('#f5f5f1', [x, height + 0.02, z], [x, height + 0.1, z], 0.033, 0.033, 7)
  }
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1], [x1, z1] = points[i]
    for (const y of [height * 0.5, height - 0.05]) k.pipe('#f0661c', [[x0, y, z0], [(x0 + x1) / 2, y - 0.09, (z0 + z1) / 2], [x1, y, z1]], 0.013, 4, 6)
  }
}
