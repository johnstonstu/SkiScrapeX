import * as THREE from 'three'
import { ModelKit, type P3 } from './modelKit'

const RED = '#c22128'
const BLACK = '#1b1d20'
const DARK = '#2b2f34'

/** A patrol snowmobile, nose along +Z, about 3.2 m long, standing on y = 0. One geometry. */
export function snowmobileGeometry(): THREE.BufferGeometry {
  const k = new ModelKit()
  // Skis: turned-up tips with a grab loop, a keel, and a spindle and A-arms up to the hull.
  for (const s of [-1, 1]) {
    const x = s * 0.5
    const run: [number, number, number][] = [[0.42, 0.055, 0.02], [0.5, 0.085, 0], [1.2, 0.085, 0], [1.42, 0.08, 0.035], [1.58, 0.07, 0.12], [1.66, 0.05, 0.21]]
    k.loft('#23262a', run.map(([z, w, lift]) => [[x - w, 0.01 + lift, z], [x + w, 0.01 + lift, z], [x + w * 0.8, 0.045 + lift, z], [x - w * 0.8, 0.045 + lift, z]] as P3[]), { caps: true, crease: 0.5, gloss: 0.3 })
    k.pipe('#8d949b', [[x, 0.05, 1.34], [x, 0.2, 1.45], [x, 0.24, 1.62]], 0.012, 5, 5)
    k.bar('#777e85', [x, 0.04, 0.94], [x, 0.42, 0.9], 0.028, 0.028, 8, { gloss: 0.5 })
    k.pipe(RED, [[x - s * 0.02, 0.2, 0.92], [s * 0.2, 0.32, 1.02]], 0.02, 6, 2)
    k.pipe(RED, [[x - s * 0.02, 0.2, 0.92], [s * 0.2, 0.32, 0.72]], 0.02, 6, 2)
    // Shock in its spring.
    k.bar('#33383d', [x - s * 0.04, 0.24, 0.93], [s * 0.24, 0.56, 0.86], 0.02, 0.02, 6)
    for (let i = 0; i < 6; i++) {
      const t = 0.2 + i * 0.12
      k.add(new THREE.TorusGeometry(0.034, 0.008, 4, 8).rotateX(Math.PI / 2).rotateZ(s * 0.72).translate(x - s * (0.04 + t * 0.22), 0.24 + t * 0.32, 0.93 - t * 0.07), '#d8b02c')
    }
  }
  // The track: a belt round its wheels with lugs, in a tunnel under the seat.
  const belt = (r: number) => {
    const out: [number, number][] = []
    const wheels: [number, number, number, number][] = [[-1.42, 0.17, Math.PI / 2, Math.PI * 1.5], [-1.15, 0.13, Math.PI * 1.5, Math.PI * 1.5], [0.12, 0.13, Math.PI * 1.5, Math.PI * 1.62], [0.52, 0.34, Math.PI * 1.7, Math.PI * 2.5]]
    for (const [z, y, from, to] of wheels) for (let i = 0; i <= 5; i++) {
      const a = from + ((to - from) * i) / 5
      out.push([z + Math.cos(a) * r, y + Math.sin(a) * r])
      if (from === to) break
    }
    return out
  }
  const outer = belt(0.13)
  const side = (x: number) => outer.map(([z, y]) => [x, y, z] as P3)
  k.loft(BLACK, [side(-0.2), side(0.2)], { caps: true, crease: 0.5, flip: beltTurnsOver(outer) })
  let carry = 0
  for (let i = 0; i < outer.length; i++) {
    const [z0, y0] = outer[i], [z1, y1] = outer[(i + 1) % outer.length]
    const length = Math.hypot(z1 - z0, y1 - y0), a = Math.atan2(y1 - y0, z1 - z0)
    for (let d = carry; d < length; d += 0.09) k.box('#121315', [0.38, 0.045, 0.022], [0, y0 + ((y1 - y0) * d) / length - Math.cos(a) * 0.015, z0 + ((z1 - z0) * d) / length + Math.sin(a) * 0.015], 0, { turn: [-a, 0, 0] })
    carry = (carry - length) % 0.09 + (length > carry ? 0.09 : 0)
    if (carry < 0) carry += 0.09
  }
  for (const s of [-1, 1]) for (const [z, r] of [[-1.42, 0.1], [-0.95, 0.075], [-0.45, 0.075], [0.05, 0.075]]) k.bar('#565c62', [s * 0.18, 0.14, z], [s * 0.225, 0.14, z], r, r, 10, { gloss: 0.4 })
  // Tunnel, running boards, snow flap.
  const tunnel = (z: number, h: number): P3[] => [[-0.24, 0.3, z], [0.24, 0.3, z], [0.24, h - 0.04, z], [0.2, h, z], [-0.2, h, z], [-0.24, h - 0.04, z]]
  k.loft(DARK, [tunnel(-1.52, 0.42), tunnel(0.3, 0.5)], { caps: true, crease: 0.4, gloss: 0.4 })
  for (const s of [-1, 1]) {
    k.box('#4a5057', [0.2, 0.025, 1.55], [s * 0.33, 0.29, -0.55], 0, { gloss: 0.4 })
    k.pipe('#4a5057', [[s * 0.42, 0.29, -1.3], [s * 0.43, 0.32, -0.5], [s * 0.42, 0.34, 0.2]], 0.016, 6, 6, { gloss: 0.4 })
    k.pipe(BLACK, [[s * 0.42, 0.32, 0.12], [s * 0.43, 0.44, 0.3], [s * 0.36, 0.52, 0.42]], 0.02, 6, 5)
  }
  k.box(BLACK, [0.42, 0.3, 0.02], [0, 0.27, -1.6], 0, { turn: [0.28, 0, 0] })
  // Bodywork: sections from the tank to the nose, wide at the footwells and drawn to a beak.
  const hull: [number, number, number, number, number][] = [
    // z, half width low, half width high, bottom, top
    [0.18, 0.2, 0.15, 0.42, 0.82], [0.36, 0.34, 0.2, 0.36, 0.93], [0.62, 0.42, 0.24, 0.32, 0.96], [0.9, 0.42, 0.25, 0.32, 0.88],
    [1.15, 0.36, 0.23, 0.33, 0.75], [1.36, 0.25, 0.17, 0.36, 0.6], [1.5, 0.11, 0.08, 0.4, 0.48],
  ]
  const section = ([z, lo, hi, b, t]: (typeof hull)[number], grow = 0): P3[] => {
    const h = t - b
    const half: [number, number][] = [[lo * 0.72, b], [lo, b + h * 0.2], [lo * 0.97 + grow, b + h * 0.45], [(lo + hi) / 2 + 0.03 + grow, b + h * 0.72], [hi, t - h * 0.06], [hi * 0.5, t]]
    return [...half.map(([x, y]) => [x, y, z] as P3), ...half.slice().reverse().map(([x, y]) => [-x, y, z] as P3)]
  }
  k.loft(RED, hull.map((s) => section(s)), { caps: true, crease: 0.62, gloss: 0.8 })
  // Belly pan, side vents, white flash with the patrol cross, headlights.
  k.loft(BLACK, hull.slice(1).map(([z, lo, , b]) => [[-lo * 0.74, b - 0.05, z], [lo * 0.74, b - 0.05, z], [lo * 1.01, b + 0.07, z], [-lo * 1.01, b + 0.07, z]] as P3[]), { caps: true, crease: 0.4 })
  for (const s of [-1, 1]) {
    const at = (z: number, up: number): P3 => {
      let i = hull.findIndex((q) => q[0] >= z)
      i = Math.max(1, i)
      const a = hull[i - 1], c = hull[i], t = (z - a[0]) / (c[0] - a[0])
      const m = a.map((q, j) => THREE.MathUtils.lerp(q, c[j], t))
      const h = m[4] - m[3]
      const x = up < 0.45 ? THREE.MathUtils.lerp(m[1], m[1] * 0.97, (up - 0.2) / 0.25) : THREE.MathUtils.lerp(m[1] * 0.97, (m[1] + m[2]) / 2 + 0.03, (up - 0.45) / 0.27)
      return [s * (x + 0.014), m[3] + h * up, z]
    }
    const strip = (colour: string, z0: number, z1: number, u0: number, u1: number, lean = 0) => {
      const low: P3[] = [], high: P3[] = []
      for (let i = 0; i <= 6; i++) {
        const z = THREE.MathUtils.lerp(z0, z1, i / 6)
        low.push(at(z, u0))
        high.push(at(z + lean, u1))
      }
      k.loft(colour, [low, high], { open: true, flip: s > 0, gloss: 0.7 })
    }
    strip('#f2f4f5', 0.42, 1.3, 0.5, 0.68)
    for (let i = 0; i < 3; i++) strip(BLACK, 0.5 + i * 0.09, 0.55 + i * 0.09, 0.24, 0.43, 0.06)
    k.box('#c22128', [0.02, 0.1, 0.03], [at(0.98, 0.59)[0] + s * 0.004, at(0.98, 0.59)[1], 0.98])
    k.box('#c22128', [0.02, 0.03, 0.1], [at(0.98, 0.59)[0] + s * 0.005, at(0.98, 0.59)[1], 0.98])
    k.box('#f6f3df', [0.13, 0.06, 0.05], [s * 0.105, 0.625, 1.345], 0.02, { gloss: 1, turn: [-0.75, s * 0.3, 0] })
  }
  // Windscreen: a curved smoked shield raked back from the bonnet.
  const screen = (t: number): P3[] => Array.from({ length: 9 }, (_, i) => {
    const u = (i / 8 - 0.5) * 2, w = THREE.MathUtils.lerp(0.29, 0.2, t)
    return [u * w, 0.86 + t * 0.4 - u * u * 0.05 * (1 - t), 0.82 - t * 0.33 - u * u * 0.17] as P3
  })
  const rows = [0, 0.35, 0.7, 1].map(screen)
  k.loft('#33424e', rows, { open: true, gloss: 1, crease: 1.2 })
  k.loft('#33424e', rows.map((r) => r.map(([x, y, z]) => [x, y, z - 0.012] as P3)), { open: true, gloss: 1, crease: 1.2, flip: true })
  // Bars, risers, grips, levers; a small dash.
  k.bar(BLACK, [0, 0.82, 0.3], [0, 1.06, 0.2], 0.035, 0.03, 8)
  k.pipe(DARK, [[-0.4, 1.07, 0.1], [-0.2, 1.1, 0.2], [0, 1.08, 0.21], [0.2, 1.1, 0.2], [0.4, 1.07, 0.1]], 0.015, 7, 10, { gloss: 0.4 })
  for (const s of [-1, 1]) {
    k.bar(BLACK, [s * 0.28, 1.09, 0.17], [s * 0.41, 1.068, 0.095], 0.022, 0.022, 8)
    k.bar('#9aa1a8', [s * 0.27, 1.085, 0.2], [s * 0.38, 1.065, 0.16], 0.007, 0.007, 5)
  }
  k.box(BLACK, [0.2, 0.09, 0.05], [0, 1.0, 0.4], 0.02, { turn: [-0.5, 0, 0] })
  // Seat: stepped, narrow at the knees.
  const seat = (z: number, w: number, y: number, h: number): P3[] => [[w, y, z], [w * 1.04, y + h * 0.6, z], [w * 0.82, y + h, z], [0, y + h * 1.06, z], [-w * 0.82, y + h, z], [-w * 1.04, y + h * 0.6, z], [-w, y, z]]
  k.loft('#202327', [seat(-1.12, 0.17, 0.46, 0.24), seat(-1.06, 0.19, 0.46, 0.3), seat(-0.72, 0.19, 0.47, 0.27), seat(-0.62, 0.18, 0.47, 0.2), seat(-0.2, 0.15, 0.48, 0.22), seat(0.2, 0.12, 0.5, 0.31)], { caps: true, crease: 0.8 })
  // Rear rack with a red first-aid box strapped on.
  for (const s of [-1, 1]) k.pipe('#565c62', [[s * 0.2, 0.42, -1.12], [s * 0.21, 0.54, -1.2], [s * 0.21, 0.54, -1.62]], 0.014, 6, 6)
  for (const z of [-1.24, -1.42, -1.6]) k.bar('#565c62', [-0.21, 0.54, z], [0.21, 0.54, z], 0.012, 0.012, 6)
  k.box(RED, [0.4, 0.22, 0.32], [0, 0.665, -1.42], 0.03, { gloss: 0.5 })
  for (const s of [-1, 1]) k.box(BLACK, [0.03, 0.235, 0.335], [s * 0.12, 0.665, -1.42], 0.01)
  k.box('#f4f5f5', [0.13, 0.04, 0.01], [0, 0.67, -1.586])
  k.box('#f4f5f5', [0.04, 0.13, 0.01], [0, 0.67, -1.587])
  k.box('#a01717', [0.24, 0.045, 0.03], [0, 0.47, -1.55], 0.01, { gloss: 0.8 })
  // Snow lying on the seat and the bonnet since it was parked.
  const soft = (w: number, z0: number, z1: number, y: (z: number) => number, d: number) => {
    const rings: P3[][] = []
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, z = THREE.MathUtils.lerp(z0, z1, t), h = d * Math.sin(Math.PI * (0.08 + t * 0.84)) ** 0.6, half = w * (0.86 + 0.14 * Math.sin(i * 2.3)) * Math.min(1, 0.55 + 2 * Math.min(t, 1 - t))
      rings.push([[half, y(z) - 0.02, z], [half * 0.8, y(z) + h * 0.75, z], [0, y(z) + h, z], [-half * 0.8, y(z) + h * 0.75, z], [-half, y(z) - 0.02, z]])
    }
    k.loft('#eef4f9', rings, { caps: true, crease: 1.4 })
  }
  soft(0.15, -1.03, -0.7, () => 0.755, 0.06)
  soft(0.13, -0.6, 0.0, (z) => 0.69 + (z + 0.6) * 0.08, 0.05)
  soft(0.17, 0.92, 1.32, (z) => 0.875 - (z - 0.9) * 0.6, 0.045)
  return k.build((p, n) => (n.y < -0.4 ? 0.55 : 0.8 + 0.2 * THREE.MathUtils.smoothstep(p.y, 0.05, 0.5)))
}

/** True when an outline in (z, y) runs so that a skin pushed along +X would face inward. */
function beltTurnsOver(points: [number, number][]): boolean {
  let area = 0
  points.forEach(([z, y], i) => {
    const [z1, y1] = points[(i + 1) % points.length]
    area += z * y1 - z1 * y
  })
  return area > 0
}
