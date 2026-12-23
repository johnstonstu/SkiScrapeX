import * as THREE from 'three'
import { bullWheel, DARK, fence, GALV, GAUGE, hut, metal, RUBBER, sheaves, SNOW, STATION, STEEL } from './liftParts'
import { ModelKit, type P3 } from './modelKit'

/**
 * The T-bar (GMD Mueller, 1968): yellow lattice gantries, a blue drive column and a
 * tall blue counterweight tube painted with snowflakes at the bottom, a yellow
 * lattice return at the top. Same frames as models/quickdraw.ts, with the rope at
 * TBAR_ROPE over its towers.
 */
const TBAR_ROPE = 7
const YELLOW = '#e6b821'
const YELLOW_DARK = '#c79c17'
const BLUE = '#1f4fa0'
const CONCRETE = '#9a9c9b'

/** Square lattice leg: four angle chords, zig-zag braces and a few level frames. */
function lattice(k: ModelKit, foot: P3, head: P3, wide0: number, wide1: number, step: number) {
  const a = new THREE.Vector3(...foot), b = new THREE.Vector3(...head)
  const corner = (t: number, i: number): P3 => {
    const w = THREE.MathUtils.lerp(wide0, wide1, t) / 2
    const p = a.clone().lerp(b, t)
    return [p.x + (i === 1 || i === 2 ? w : -w), p.y, p.z + (i > 1 ? w : -w)]
  }
  for (let i = 0; i < 4; i++) k.bar(YELLOW, corner(0, i), corner(1, i), 0.042, 0.036, 4, { open: true, gloss: 0.3 })
  const n = Math.max(3, Math.round(a.distanceTo(b) / step))
  for (let j = 0; j < n; j++) for (let f = 0; f < 4; f++) {
    const g = (f + 1) % 4
    const [p, q] = (j + f) % 2 ? [f, g] : [g, f]
    k.bar(YELLOW_DARK, corner(j / n, p), corner((j + 1) / n, q), 0.017, 0.017, 3, { open: true })
    if (j % 2 === 0) k.bar(YELLOW, corner(j / n, f), corner(j / n, g), 0.02, 0.02, 3, { open: true })
  }
}

const HALF = GAUGE + 1

export function tbarTower(): THREE.BufferGeometry {
  const k = new ModelKit()
  const low = TBAR_ROPE + 0.4, high = TBAR_ROPE + 1
  for (const s of [-1, 1]) {
    lattice(k, [s * (HALF + 0.55), 0.3, 0], [s * HALF, low, 0], 0.56, 0.4, 0.62)
    k.box(CONCRETE, [0.95, 1.3, 0.95], [s * (HALF + 0.56), -0.35, 0], 0.05)
    k.box(YELLOW_DARK, [0.7, 0.05, 0.7], [s * (HALF + 0.55), 0.32, 0])
    k.box(SNOW, [0.9, 0.09, 0.2], [s * (HALF + 0.56), 0.33, 0.36], 0.04)
    // Corner knee and end plate on the beam.
    k.bar(YELLOW, [s * (HALF - 0.05), low - 0.9, 0], [s * (HALF - 0.95), low, 0], 0.04, 0.04, 6)
    k.box(YELLOW, [0.05, 0.72, 0.6], [s * (HALF + 0.32), low + 0.3, 0], 0.01)
    // Hanger from the beam to the wheels, which run on top of their own frame.
    k.box(YELLOW_DARK, [0.14, 0.75, 0.16], [s * (GAUGE + 0.28), low - 0.35, 0], 0.02)
    k.box(YELLOW_DARK, [0.42, 0.12, 0.16], [s * (GAUGE + 0.12), low - 0.7, 0], 0.02)
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.46
      k.bar(RUBBER, [s * GAUGE - 0.045, TBAR_ROPE - 0.17, z], [s * GAUGE + 0.045, TBAR_ROPE - 0.17, z], 0.17, 0.17, 14, { crease: 0.6 })
      k.bar(GALV, [s * GAUGE - 0.055, TBAR_ROPE - 0.17, z], [s * GAUGE + 0.055, TBAR_ROPE - 0.17, z], 0.115, 0.115, 12, metal)
    }
    for (const o of [-0.09, 0.09]) k.box(STEEL, [0.03, 0.13, 1.7], [s * GAUGE + o, TBAR_ROPE - 0.2, 0], 0.01, metal)
  }
  // Beam: a lattice box girder.
  for (const y of [low, high]) for (const z of [-0.25, 0.25]) k.bar(YELLOW, [-HALF - 0.3, y, z], [HALF + 0.3, y, z], 0.045, 0.045, 5, { gloss: 0.3 })
  const n = 12
  for (let i = 0; i < n; i++) {
    const x0 = -HALF + (2 * HALF * i) / n, x1 = -HALF + (2 * HALF * (i + 1)) / n
    for (const z of [-0.25, 0.25]) k.bar(YELLOW_DARK, [x0, i % 2 ? high : low, z], [x1, i % 2 ? low : high, z], 0.02, 0.02, 3, { open: true })
    k.bar(YELLOW_DARK, [x0, high, i % 2 ? 0.25 : -0.25], [x1, high, i % 2 ? -0.25 : 0.25], 0.018, 0.018, 3, { open: true })
  }
  k.box(SNOW, [HALF * 2 + 0.3, 0.07, 0.5], [0, high + 0.06, 0], 0.03)
  // Number plate.
  k.box(BLUE, [0.42, 0.34, 0.02], [HALF + 0.52, 2.3, 0.3], 0.008)
  k.box('#f5f5f1', [0.34, 0.26, 0.012], [HALF + 0.52, 2.3, 0.313])
  return k.build((_, n) => (n.y < -0.6 ? 0.7 : 1))
}

export function distantTbarTower(): THREE.BufferGeometry {
  const k = new ModelKit()
  const thin = { open: true }
  for (const s of [-1, 1]) {
    for (const o of [-0.22, 0.22]) k.bar(YELLOW, [s * (HALF + 0.55) + o, 0, o], [s * HALF + o * 0.8, TBAR_ROPE + 0.4, o * 0.8], 0.06, 0.06, 3, thin)
    for (let i = 0; i < 4; i++) {
      const mid = (t: number) => s * (HALF + 0.55 * (1 - t))
      const o = i % 2 ? 0.2 : -0.2
      k.bar(YELLOW_DARK, [mid(i / 4) - o, 0.2 + i * 1.8, 0], [mid((i + 1) / 4) + o, 2 + i * 1.8, 0], 0.03, 0.03, 3, thin)
    }
    k.box(CONCRETE, [0.9, 1.2, 0.9], [s * (HALF + 0.56), -0.35, 0])
    k.box(STEEL, [0.16, 0.3, 1.8], [s * GAUGE, TBAR_ROPE - 0.15, 0], 0, metal)
    k.box(YELLOW_DARK, [0.14, 0.6, 0.16], [s * (GAUGE + 0.2), TBAR_ROPE + 0.15, 0])
  }
  for (const y of [0.4, 1]) k.bar(YELLOW, [-HALF - 0.3, TBAR_ROPE + y, 0], [HALF + 0.3, TBAR_ROPE + y, 0], 0.07, 0.07, 4, thin)
  for (let i = 0; i < 6; i++) k.bar(YELLOW_DARK, [-HALF + i * HALF / 3, TBAR_ROPE + (i % 2 ? 1 : 0.4), 0], [-HALF + (i + 1) * HALF / 3, TBAR_ROPE + (i % 2 ? 0.4 : 1), 0], 0.035, 0.035, 3, thin)
  return k.build()
}

/** Far off, a hanger is a box and a stick. */
export function distantHanger(): { box: THREE.BufferGeometry; tee: THREE.BufferGeometry } {
  const box = new ModelKit(), tee = new ModelKit()
  box.box(YELLOW, [0.2, 0.42, 0.3], [0, -0.2, 0])
  tee.box('#c79a5c', [1, 0.07, 0.07], [0, 0, 0])
  return { box: box.build(), tee: tee.build() }
}

/** The spring box, cord and wooden T that pull a rider: `box` rides on the rope, `tee` hangs at the end of the stem. */
export function tbarHanger(): { box: THREE.BufferGeometry; tee: THREE.BufferGeometry } {
  const top = new ModelKit()
  top.box(STEEL, [0.09, 0.13, 0.24], [0, -0.03, 0], 0.02, metal)
  top.bar(YELLOW, [-0.09, -0.27, 0], [0.09, -0.27, 0], 0.17, 0.17, 16, { gloss: 0.4 })
  for (const s of [-1, 1]) top.bar(DARK, [s * 0.09, -0.27, 0], [s * 0.105, -0.27, 0], 0.06, 0.06, 10)
  top.box(STEEL, [0.05, 0.2, 0.1], [0, -0.13, 0], 0.01, metal)
  const tee = new ModelKit()
  // A turned wooden handle down to the bar, with a rubber cup and rounded ends.
  tee.bar('#b98a4e', [0, 0, 0], [0, 0.62, 0], 0.024, 0.02, 8)
  tee.bar(DARK, [0, 0.6, 0], [0, 0.72, 0], 0.03, 0.02, 8)
  tee.pipe('#c79a5c', [[-0.5, 0.05, 0], [-0.3, 0.005, 0], [0, -0.01, 0], [0.3, 0.005, 0], [0.5, 0.05, 0]], [0.026, 0.034, 0.038, 0.034, 0.026], 8, 10, { flat: 0.8 })
  tee.box(DARK, [0.13, 0.1, 0.09], [0, 0, 0], 0.02)
  return { box: top.build(), tee: tee.build() }
}

function snowflake(k: ModelKit, angle: number, y: number, size: number, turn: number, x: number, z: number, r: number) {
  // On the tube's skin: `u` along the surface, wrapped round it.
  const at = (u: number, v: number): P3 => {
    const a = angle + u / r
    return [x + Math.sin(a) * (r + 0.012), y + v, z + Math.cos(a) * (r + 0.012)]
  }
  for (let i = 0; i < 6; i++) {
    const a = turn + (i * Math.PI) / 3
    const arm = (t: number, off = 0): P3 => at(Math.cos(a) * t * size - Math.sin(a) * off * size, Math.sin(a) * t * size + Math.cos(a) * off * size)
    k.bar('#f4f6f8', arm(0), arm(1), 0.022, 0.018, 4, { open: true })
    for (const s of [-1, 1]) k.bar('#f4f6f8', arm(0.55), arm(0.85, s * 0.26), 0.016, 0.014, 3, { open: true })
  }
}

export function tbarTerminal(end: 'bottom' | 'top'): THREE.BufferGeometry {
  const k = new ModelKit()
  const base = STATION
  if (end === 'bottom') {
    // Counterweight tube: seams, access door, ladder, cap, and the snowflakes.
    const [cx, cz, r] = [5.2, -1.2, 0.95]
    k.bar(CONCRETE, [cx, -1, cz], [cx, 0.12, cz], 1.25, 1.2, 24)
    k.bar(BLUE, [cx, 0.1, cz], [cx, 7.5, cz], r, r, 32, { gloss: 0.4 })
    for (const y of [0.2, 2.55, 5.0, 7.42]) k.bar('#1a4388', [cx, y - 0.05, cz], [cx, y + 0.05, cz], r + 0.03, r + 0.03, 32, { gloss: 0.4 })
    k.add(new THREE.SphereGeometry(r + 0.05, 24, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1).translate(cx, 7.47, cz), SNOW, { crease: 1.5 })
    const flakes: [number, number, number][] = [[0.1, 6.4, 0.44], [0.85, 5.5, 0.3], [-0.6, 5.75, 0.34], [0.25, 4.35, 0.36], [1.1, 3.9, 0.42], [-0.75, 3.7, 0.42], [0.35, 3.0, 0.26], [1.6, 6.2, 0.36], [1.9, 4.8, 0.28], [2.1, 3.2, 0.4], [2.9, 5.9, 0.42], [2.8, 4.2, 0.32], [3.5, 3.3, 0.38], [3.9, 6.3, 0.32], [4.0, 4.6, 0.42], [4.8, 5.5, 0.3], [5.0, 3.6, 0.3], [-0.1, 1.9, 0.34], [0.9, 1.7, 0.26], [2.0, 1.6, 0.34], [3.1, 1.7, 0.26], [4.1, 1.7, 0.34]]
    flakes.forEach(([a, y, size], i) => snowflake(k, a, y, size, i * 0.7, cx, cz, r))
    // Tension rope over a sheave on top and down to the wheel's carriage.
    k.bar(STEEL, [cx - 0.45, 7.7, cz], [cx - 0.45, 8.05, cz], 0.06, 0.06, 6, metal)
    k.bar(GALV, [cx - 0.45, 8.05, cz - 0.05], [cx - 0.45, 8.05, cz + 0.05], 0.22, 0.22, 14, metal)
    k.bar(STEEL, [cx - 0.6, 8.2, cz], [0.6, base + 0.45, -0.3], 0.018, 0.018, 5)
    // Drive column with motor housing, ladder and a small service deck.
    k.bar(CONCRETE, [0, -1, 0], [0, 0.15, 0], 1.15, 1.1, 20)
    k.bar(BLUE, [0, 0.12, 0], [0, base - 0.45, 0], 0.75, 0.7, 24, { gloss: 0.4 })
    for (const y of [0.22, 2.1, base - 0.5]) k.bar('#1a4388', [0, y - 0.05, 0], [0, y + 0.05, 0], 0.8, 0.8, 24, { gloss: 0.4 })
    k.box(BLUE, [1.5, 1.15, 1.5], [1.35, base - 1.45, 0], 0.1, { gloss: 0.4 })
    for (let i = 0; i < 5; i++) k.box('#12336a', [0.03, 0.05, 1.0], [2.11, base - 1.75 + i * 0.14, 0])
    k.box(SNOW, [1.4, 0.12, 1.4], [1.37, base - 0.84, 0], 0.05)
    k.bar(STEEL, [0, base - 0.5, 0], [0, base - 0.18, 0], 0.5, 0.44, 18, metal)
    for (const s of [-1, 1]) k.bar(GALV, [s * 0.2, 0.3, -0.86], [s * 0.2, base - 0.6, -0.84], 0.02, 0.02, 6, metal)
    for (let y = 0.6; y < base - 0.7; y += 0.34) k.bar(GALV, [-0.2, y, -0.86], [0.2, y, -0.86], 0.014, 0.014, 5, metal)
    bullWheel(k, base, YELLOW, 10)
    k.bar(YELLOW, [0, base + 0.28, 0], [0, base + 0.42, 0], 0.55, 0.42, 18, { gloss: 0.4 })
    hut(k, k, [-6.2, 1.5], [3.6, 2.6, 3.0], { roof: 'gable', door: 1, wall: '#9aa3a8', seams: true, paint: BLUE })
    for (const x of [-3, 3]) fence(k, [[x, 5], [x, 8], [x, 11]])
    return k.build((_, n) => (n.y < -0.6 ? 0.68 : 1))
  }
  const half = GAUGE + 0.8
  for (const s of [-1, 1]) {
    lattice(k, [s * (half + 0.4), 0.3, -0.4], [s * half, base + 0.4, -0.4], 0.62, 0.46, 0.6)
    k.box(CONCRETE, [1.0, 1.3, 1.0], [s * (half + 0.4), -0.35, -0.4], 0.05)
    k.box(YELLOW_DARK, [0.76, 0.05, 0.76], [s * (half + 0.4), 0.32, -0.4])
    // A stay from each head to the snow uphill holds against the pull of the rope.
    k.bar(STEEL, [s * half, base + 0.4, -0.2], [s * (half + 0.6), -0.4, 3.8], 0.024, 0.024, 5)
    k.box(CONCRETE, [0.6, 0.6, 0.6], [s * (half + 0.6), -0.2, 3.8], 0.05)
  }
  for (const y of [0.42, 0.9]) for (const z of [-0.62, -0.18]) k.bar(YELLOW, [-half - 0.3, base + y, z], [half + 0.3, base + y, z], 0.055, 0.055, 6, { gloss: 0.3 })
  for (let i = 0; i < 10; i++) for (const z of [-0.62, -0.18]) {
    const x0 = -half + (2 * half * i) / 10
    k.bar(YELLOW_DARK, [x0, base + (i % 2 ? 0.9 : 0.42), z], [x0 + half / 5, base + (i % 2 ? 0.42 : 0.9), z], 0.022, 0.022, 3, { open: true })
  }
  k.box(SNOW, [half * 2 + 0.4, 0.08, 0.6], [0, base + 0.98, -0.4], 0.035)
  k.box(YELLOW, [0.62, 0.4, 1.5], [0, base + 0.52, 0], 0.05, { gloss: 0.3 })
  bullWheel(k, base, YELLOW, 6)
  // Lookout hut, set back where it sees riders arrive.
  hut(k, k, [6.4, 6], [2.6, 2.4, 2.4], { roof: 'gable', door: -1, wall: '#5a4634', seams: true, paint: BLUE })
  // The blue run board on timber posts.
  for (const x of [-6.35, -4.65]) k.bar('#4a3a2c', [x, -0.6, 6], [x, 2.55, 6], 0.075, 0.07, 9)
  k.box('#4a3a2c', [1.9, 0.09, 0.16], [-5.5, 2.52, 6], 0.02)
  k.box(SNOW, [1.8, 0.08, 0.17], [-5.5, 2.6, 6], 0.035)
  for (let i = 0; i < 4; i++) {
    const y = 1.18 + i * 0.335
    k.box('#e9edf0', [1.58, 0.3, 0.05], [-5.5, y, 6], 0.012)
    // Lettered on both sides: riders arriving read the downhill one.
    for (const f of [-1, 1]) {
      k.box('#1f5fa8', [1.53, 0.25, 0.012], [-5.5, y, 6 + f * 0.028])
      k.box('#e9edf0', [[0.72, 0.8, 0.86, 0.78][i], 0.07, 0.006], [-5.5 - f * 0.12, y, 6 + f * 0.036])
      const tip: P3[] = [[-5.5 + f * 0.55, y - 0.05, 6 + f * 0.038], [-5.5 + f * 0.67, y, 6 + f * 0.038], [-5.5 + f * 0.55, y + 0.05, 6 + f * 0.038]]
      k.face('#e9edf0', tip)
    }
  }
  return k.build((_, n) => (n.y < -0.6 ? 0.68 : 1))
}
