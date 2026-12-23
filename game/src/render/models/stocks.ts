import * as THREE from 'three'
import { bullWheel, DARK, fence, GALV, GAUGE, HUT, hut, metal, ROPE, RUBBER, sheaves, SNOW, STATION, STEEL, towerPad } from './liftParts'
import { ModelKit, roundRect, type P3 } from './modelKit'

/**
 * Stock's chair (GMD Mueller fixed-grip triple) as it stands on the hill: open
 * green steel at the bottom, a steep A-frame drive cabin on splayed legs at the
 * top, yellow pads, chairs with a tall loop back. Same frames as models/quickdraw.ts.
 */
const GREEN = '#3f6e3c'
const GREEN_DARK = '#335c31'
const YELLOW = '#e2c13a'
const SEAT = '#8d969c'
const BOARDS = '#565540'
const BATTEN = '#474633'

const W = 0.82
const loop = (steps: number): P3[] => Array.from({ length: steps + 1 }, (_, i) => {
  const a = (Math.PI * i) / steps
  return [-W * Math.cos(a), -1.82 + 0.45 * Math.sin(a), -0.31 - 0.02 * Math.sin(a)] as P3
})

export function stocksChair(): THREE.BufferGeometry {
  const k = new ModelKit()
  // Fixed grip: two jaws clamped round the rope with bolts, and the hanger's trunnion.
  k.box(STEEL, [0.11, 0.17, 0.26], [0, -0.05, 0], 0.03, metal)
  k.box(GALV, [0.05, 0.1, 0.3], [0.07, 0.0, 0], 0.015, metal)
  for (const z of [-0.08, 0.08]) k.bar(DARK, [-0.09, -0.01, z], [0.12, -0.01, z], 0.018, 0.018, 6, metal)
  k.bar(GALV, [0, -0.15, -0.12], [0, -0.15, 0.12], 0.045, 0.045, 8, metal)
  k.pipe(GALV, [[0, -0.14, 0], [0, -0.7, 0], [0, -1.02, -0.03], [0, -1.24, -0.17], [0, -1.38, -0.32]], [0.046, 0.04, 0.04, 0.04, 0.042], 9, 12, metal)
  k.box(STEEL, [0.12, 0.09, 0.07], [0, -1.375, -0.325], 0.015, metal)
  k.pipe(GALV, loop(14), 0.03, 8, 22, metal)
  for (const s of [-1, 1]) {
    k.pipe(GALV, [[s * W, -1.82, -0.31], [s * W, -2.2, -0.31], [s * W, -2.345, -0.25], [s * W, -2.36, 0.1], [s * W, -2.36, 0.24]], 0.028, 8, 12, metal)
    // Arm rest, its strut, and a stay up to the loop.
    k.pipe(GALV, [[s * W, -1.98, -0.31], [s * W, -1.97, 0.02], [s * W, -2.02, 0.16], [s * W, -2.34, 0.22]], 0.02, 6, 8, metal)
    k.box(DARK, [0.05, 0.028, 0.26], [s * W, -1.945, -0.08], 0.01)
  }
  for (const z of [-0.24, 0.24]) k.bar(GALV, [-W, -2.36, z], [W, -2.36, z], 0.026, 0.026, 7, metal)
  for (const x of [-0.41, 0.41]) k.bar(GALV, [x, -2.35, -0.24], [x, -2.35, 0.24], 0.016, 0.016, 6, metal)
  // Three moulded seats and backs with a gap between them.
  for (const x of [-0.54, 0, 0.54]) {
    k.box(SEAT, [0.51, 0.045, 0.5], [x, -2.31, 0], 0.018)
    k.box(SEAT, [0.51, 0.4, 0.04], [x, -2.05, -0.315], 0.016, { turn: [-0.1, 0, 0] })
    k.box('#7b848a', [0.36, 0.012, 0.34], [x, -2.283, 0], 0.005)
  }
  k.box('#f2f3f1', [0.2, 0.16, 0.012], [0.3, -2.04, -0.347], 0, { turn: [-0.1, 0, 0] })
  // Bar: one arm from the hanger, a padded rail over the laps.
  k.pipe(GALV, [[0, -1.3, -0.24], [0, -1.45, 0.12], [0, -1.62, 0.42], [0, -1.75, 0.55]], 0.024, 7, 10, metal)
  k.pipe(GALV, [[-0.76, -1.8, 0.47], [-0.7, -1.75, 0.55], [0, -1.75, 0.57], [0.7, -1.75, 0.55], [0.76, -1.8, 0.47]], 0.021, 7, 10, metal)
  for (const x of [-0.4, 0.4]) k.bar(DARK, [x - 0.2, -1.75, 0.56], [x + 0.2, -1.75, 0.56], 0.029, 0.029, 8)
  return k.build((_, n) => (n.y < -0.6 ? 0.72 : 1))
}

export function distantStocksChair(): THREE.BufferGeometry {
  const k = new ModelKit()
  const bar = (a: P3, b: P3, r: number) => k.bar(GALV, a, b, r, r, 3, { ...metal, open: true })
  k.box(STEEL, [0.13, 0.2, 0.3], [0, -0.05, 0])
  bar([0, -0.1, 0], [0, -1.0, 0], 0.05)
  bar([0, -1.0, 0], [0, -1.38, -0.32], 0.05)
  const arc = loop(6)
  for (let i = 1; i < arc.length; i++) bar(arc[i - 1], arc[i], 0.036)
  for (const s of [-W, W]) bar([s, -1.82, -0.31], [s, -2.36, -0.26], 0.034)
  k.box(SEAT, [1.62, 0.06, 0.52], [0, -2.32, 0])
  k.box(SEAT, [1.62, 0.4, 0.04], [0, -2.05, -0.315], 0, { turn: [-0.1, 0, 0] })
  bar([0, -1.3, -0.24], [0, -1.75, 0.55], 0.03)
  bar([-0.75, -1.75, 0.55], [0.75, -1.75, 0.55], 0.028)
  return k.build()
}

/** Slim grey tube with a yellow pad, short crossarm, four wheels a side and an A of lifting steel. */
export function stocksTower(): THREE.BufferGeometry {
  const k = new ModelKit()
  const arm = ROPE - 0.98
  k.bar('#9a9c9b', [0, -1.6, 0], [0, 0.1, 0], 0.55, 0.52, 14)
  k.box(GALV, [0.86, 0.05, 0.86], [0, 0.13, 0], 0, metal)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.bar(STEEL, [sx * 0.34, 0.12, sz * 0.34], [sx * 0.34, 0.25, sz * 0.34], 0.028, 0.028, 6)
  k.bar(GALV, [0, 0.13, 0], [0, 5.4, 0], 0.27, 0.235, 16, { gloss: 0.35 })
  k.bar(GALV, [0, 5.36, 0], [0, 5.44, 0], 0.31, 0.31, 16, metal)
  k.bar(GALV, [0, 5.4, 0], [0, arm - 0.1, 0], 0.235, 0.2, 16, { gloss: 0.35 })
  towerPad(k, YELLOW, 0.42, 1.75)
  k.box(GALV, [GAUGE * 2 + 0.8, 0.3, 0.28], [0, arm + 0.02, 0], 0.03, metal)
  k.box(GALV, [0.56, 0.44, 0.5], [0, arm + 0.02, 0], 0.04, metal)
  for (const s of [-1, 1]) {
    // Knee braces under the arm.
    k.bar(GALV, [s * 0.16, arm - 0.85, 0], [s * 1.35, arm - 0.1, 0], 0.045, 0.045, 7, metal)
    sheaves(k, s * GAUGE, s, 4)
    k.bar(GALV, [s * 1.75, arm + 0.15, 0], [s * 0.1, arm + 1.75, 0], 0.045, 0.04, 7, metal)
    k.box(STEEL, [0.18, 0.1, 0.22], [s * 1.75, arm + 0.2, 0], 0.02, metal)
    k.box(SNOW, [1.7, 0.05, 0.22], [s * 1.35, arm + 0.19, 0], 0.02)
  }
  k.bar(GALV, [-0.4, arm + 1.76, 0], [0.4, arm + 1.76, 0], 0.055, 0.055, 8, metal)
  k.bar(DARK, [0, arm + 1.5, 0], [0, arm + 1.72, 0], 0.03, 0.03, 6)
  // Ladder, a small work platform, the comm line and number plate.
  for (const s of [-1, 1]) k.bar(GALV, [s * 0.18, 2.1, -0.42], [s * 0.18, arm + 0.7, -0.36], 0.017, 0.017, 6, metal)
  for (let y = 2.3; y < arm + 0.6; y += 0.34) k.bar(GALV, [-0.18, y, -0.42 + (y - 2.1) * 0.007], [0.18, y, -0.42 + (y - 2.1) * 0.007], 0.012, 0.012, 5, metal)
  for (const y of [2.6, 5.0, 7.4, 9.6]) for (const s of [-1, 1]) k.bar(GALV, [s * 0.18, y, -0.41], [s * 0.1, y, -0.18], 0.011, 0.011, 4, metal)
  k.box(GREEN, [0.4, 0.32, 0.02], [0, 2.9, 0.29], 0.008)
  k.box('#f5f5f1', [0.32, 0.24, 0.012], [0, 2.9, 0.303])
  return k.build((p, n) => (n.y < -0.6 ? 0.68 : 1) * (p.y < 2.1 ? 0.8 + 0.2 * THREE.MathUtils.smoothstep(p.y, 0, 0.7) : 1))
}

export function distantStocksTower(): THREE.BufferGeometry {
  const k = new ModelKit()
  const arm = ROPE - 0.98
  k.bar(GALV, [0, -1.2, 0], [0, arm, 0], 0.28, 0.2, 6, { gloss: 0.35, open: true })
  k.bar(YELLOW, [0, 0, 0], [0, 1.75, 0], 0.42, 0.42, 6)
  k.box(GALV, [GAUGE * 2 + 0.8, 0.32, 0.3], [0, arm + 0.02, 0], 0, metal)
  for (const s of [-1, 1]) {
    k.box(RUBBER, [0.12, 0.36, 1.9], [s * GAUGE, ROPE - 0.2, 0])
    k.box(STEEL, [0.16, 0.4, 1.4], [s * GAUGE, ROPE - 0.52, 0], 0, metal)
    k.bar(GALV, [s * 1.75, arm + 0.15, 0], [0, arm + 1.76, 0], 0.045, 0.045, 3, { open: true })
    k.bar(GALV, [s * 0.18, 2.1, -0.4], [s * 0.18, arm, -0.36], 0.022, 0.022, 3, { open: true })
  }
  return k.build()
}

/** Steel section (an I-beam) between two points in the plane of its web. */
function girder(k: ModelKit, colour: string, from: P3, to: P3, deep: number, wide: number) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
  const along = b.clone().sub(a)
  const long = along.length()
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
  const mid = a.lerp(b, 0.5)
  for (const [w, d, x] of [[deep * 0.12, wide, -deep / 2], [deep * 0.12, wide, deep / 2], [deep, wide * 0.18, 0]]) {
    k.add(new THREE.BoxGeometry(w, long, d).translate(x, 0, 0).applyQuaternion(turn).translate(mid.x, mid.y, mid.z), colour, { gloss: 0.2 })
  }
}

export function stocksTerminal(end: 'bottom' | 'top'): THREE.BufferGeometry {
  const k = new ModelKit()
  const base = STATION
  if (end === 'bottom') {
    for (const z of [-1.6, 1.6]) {
      for (const s of [-1, 1]) {
        girder(k, GREEN, [s * 4.35, -0.5, z], [s * 3.2, base + 0.35, z], 0.34, 0.26)
        k.box('#9a9c9b', [0.95, 0.6, 0.85], [s * 4.3, -0.12, z], 0.04)
        k.box(GREEN_DARK, [0.62, 0.05, 0.56], [s * 4.3, 0.2, z])
        // Corner gussets.
        k.bar(GREEN_DARK, [s * 3.42, base - 0.75, z], [s * 2.45, base + 0.2, z], 0.07, 0.07, 6)
      }
      k.box(GREEN, [7.1, 0.07, 0.34], [0, base + 0.57, z])
      k.box(GREEN, [7.1, 0.07, 0.34], [0, base + 0.17, z])
      k.box(GREEN_DARK, [7.0, 0.36, 0.07], [0, base + 0.37, z])
      k.box(SNOW, [6.9, 0.07, 0.28], [0, base + 0.63, z], 0.03)
    }
    for (const s of [-1, 1]) {
      k.box(GREEN, [0.26, 0.34, 3.4], [s * 3.2, base + 0.38, 0], 0.02)
      // Diagonal bracing down each side.
      k.bar(GREEN, [s * 4.2, 0.5, -1.5], [s * 3.35, base - 0.1, 1.5], 0.04, 0.04, 6)
      k.bar(GREEN, [s * 4.2, 0.5, 1.5], [s * 3.35, base - 0.1, -1.5], 0.04, 0.04, 6)
      sheaves(k, s * GAUGE, s, 4, base + 0.02)
    }
    // The carriage that holds the return wheel, with its tension rope to the weight.
    k.box(GREEN_DARK, [1.1, 0.4, 3.9], [0, base + 0.78, 0], 0.05)
    for (const s of [-1, 1]) k.box(GREEN, [0.12, 0.2, 4.1], [s * 0.62, base + 0.68, 0], 0.02)
    k.box(SNOW, [1.0, 0.1, 3.7], [0, base + 1.0, 0], 0.04)
    bullWheel(k, base, GREEN)
    // Counterweight: ribbed box hung in its own frame.
    for (const dx of [-0.75, 0.75]) for (const dz of [-0.75, 0.75]) {
      k.box(GREEN, [0.16, 5.3, 0.16], [5.9 + dx, 2.3, dz], 0.02)
      k.box('#9a9c9b', [0.42, 0.5, 0.42], [5.9 + dx, -0.12, dz], 0.03)
    }
    for (const y of [1.0, 4.85]) for (const s of [-1, 1]) {
      k.box(GREEN, [1.6, 0.12, 0.12], [5.9, y, s * 0.75])
      k.box(GREEN, [0.12, 0.12, 1.6], [5.9 + s * 0.75, y, 0])
    }
    k.box(GREEN_DARK, [1.24, 2.1, 1.24], [5.9, 3.1, 0], 0.03)
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) {
      k.box(GREEN, [0.05, 2.1, 0.05], [5.9 + i * 0.28, 3.1, s * 0.64])
      k.box(GREEN, [0.05, 2.1, 0.05], [5.9 + s * 0.64, 3.1, i * 0.28])
    }
    k.box(SNOW, [1.5, 0.16, 1.5], [5.9, 4.98, 0], 0.07)
    k.bar(STEEL, [5.9, 4.15, 0], [5.9, 5.25, 0], 0.02, 0.02, 5)
    k.bar(STEEL, [5.9, 5.25, 0], [0.5, base + 1.05, 0], 0.02, 0.02, 5)
    k.bar(GALV, [5.9, 5.2, -0.08], [5.9, 5.2, 0.08], 0.2, 0.2, 12, metal)
    hut(k, k, [-6.8, 3.5], [3.0, 2.4, 2.8], { roof: 'gable', door: 1, wall: HUT, seams: true, paint: '#355c33' })
    for (const x of [-3.2, 3.2]) fence(k, [[x, 6], [x, 8], [x, 10]])
    // Load board and a slow sign.
    k.bar(GALV, [4.4, -0.5, 9.4], [4.4, 1.95, 9.4], 0.035, 0.035, 8, metal)
    k.box('#f2c230', [0.72, 0.86, 0.04], [4.4, 1.6, 9.44], 0.015)
    for (const y of [1.84, 1.68, 1.52]) k.box('#1b1d20', [0.52, 0.07, 0.012], [4.4, y, 9.466])
    return k.build((_, n) => (n.y < -0.6 ? 0.68 : 1))
  }
  // ---- Top: the A-frame drive cabin -----------------------------------------------
  const floor = base + 0.6, span = 3.9, rise = 7, long = 6.4, half = long / 2
  for (const z of [-half + 0.35, half - 0.35]) {
    for (const s of [-1, 1]) {
      girder(k, STEEL, [s * 4.0, -0.6, z], [s * 2.25, floor - 0.3, z], 0.32, 0.26)
      k.box('#9a9c9b', [0.95, 0.6, 0.85], [s * 3.9, -0.12, z], 0.04)
      k.box(DARK, [0.6, 0.05, 0.54], [s * 3.9, 0.2, z])
      k.bar(STEEL, [s * 2.6, floor - 1.3, z], [s * 1.2, floor - 0.35, z], 0.06, 0.06, 6)
    }
    k.box(STEEL, [7.4, 0.3, 0.26], [0, floor - 0.36, z], 0.02, metal)
  }
  for (const s of [-1, 1]) {
    k.bar(STEEL, [s * 3.75, 0.6, -half + 0.4], [s * 2.5, floor - 0.6, half - 0.4], 0.045, 0.045, 6)
    k.bar(STEEL, [s * 3.75, 0.6, half - 0.4], [s * 2.5, floor - 0.6, -half + 0.4], 0.045, 0.045, 6)
    k.box(STEEL, [0.22, 0.26, long], [s * 2.3, floor - 0.32, 0], 0.02, metal)
  }
  k.box('#3a3d38', [7.7, 0.2, long + 0.1], [0, floor - 0.1, 0], 0.02)
  // Drive: gearbox and shaft down to the bull wheel.
  k.box(STEEL, [1.1, 0.8, 1.3], [0, floor - 0.62, 0], 0.08, metal)
  k.box('#6f767d', [0.6, 0.55, 1.1], [0.1, floor - 0.55, 1.1], 0.08, metal)
  bullWheel(k, base - 0.45 + 0.45, STEEL)
  for (const f of [-1, 1]) {
    // Gable: boards and battens, trim, framed windows.
    const z = f * half
    const tri: P3[] = [[-span, floor, z], [span, floor, z], [0, floor + rise, z]]
    k.face(BOARDS, f > 0 ? tri : [tri[1], tri[0], tri[2]])
    for (let i = -12; i <= 12; i++) {
      const x = i * 0.3, h = rise * (1 - Math.abs(x) / span) - 0.15
      if (h > 0.2) k.box(BATTEN, [0.05, h, 0.03], [x, floor + h / 2, z + f * 0.015])
    }
    const pane = (x: number, y: number, w: number, h: number) => {
      k.box('#141c24', [w, h, 0.04], [x, y, z + f * 0.04], 0, { gloss: 0.6 })
      for (const s of [-1, 1]) {
        k.box('#d9d6c4', [0.09, h + 0.18, 0.08], [x + (s * (w + 0.09)) / 2, y, z + f * 0.05])
        k.box('#d9d6c4', [w + 0.18, 0.09, 0.08], [x, y + (s * (h + 0.09)) / 2, z + f * 0.05])
      }
      k.box('#d9d6c4', [0.045, h, 0.06], [x, y, z + f * 0.05])
      k.box('#d9d6c4', [w, 0.045, 0.06], [x, y, z + f * 0.05])
      k.box(SNOW, [w + 0.14, 0.05, 0.12], [x, y - h / 2 + 0.02, z + f * 0.08], 0.02)
    }
    pane(-0.95, floor + 2.4, 0.95, 1.05)
    pane(0.95, floor + 2.4, 0.95, 1.05)
    pane(0, floor + 4.5, 0.7, 0.8)
  }
  // Steep roof: standing seams, barge boards, snow that has slid to the lower half.
  const slope = Math.atan2(rise, span), run = Math.hypot(span, rise)
  for (const s of [-1, 1]) {
    // A point `t` of the way down the slope (0 ridge, 1 eave), `lift` off it.
    const at = (t: number, lift: number, z: number): P3 => [s * (span * t + Math.sin(slope) * lift), floor + rise * (1 - t) + Math.cos(slope) * lift, z]
    const slab = (t0: number, t1: number, low: number, high: number, reach: number, colour: string, crease: number) => {
      const ring = (z: number): P3[] => [at(t0, low, z), at(t0, high, z), at(t1, high, z), at(t1, low, z)]
      k.loft(colour, [ring(-reach), ring(reach)], { caps: true, crease, flip: s > 0 })
    }
    slab(-0.01, 1.07, 0.02, 0.14, half + 0.4, '#3d4247', 0.3)
    for (let i = -11; i <= 11; i++) k.bar('#33383d', at(0.01, 0.15, i * 0.32), at(1.065, 0.15, i * 0.32), 0.024, 0.024, 4, { open: true })
    for (const f of [-1, 1]) k.bar('#d9d6c4', at(0, 0.03, f * (half + 0.42)), at(1.07, 0.03, f * (half + 0.42)), 0.09, 0.09, 4)
    // Snow: a ragged upper edge, thick and rounded at the eave.
    const top = (i: number) => 0.52 + 0.07 * Math.sin(i * 1.9) + 0.05 * Math.sin(i * 3.7)
    const rings: P3[][] = []
    for (let i = 0; i <= 10; i++) {
      const z = THREE.MathUtils.lerp(-half - 0.3, half + 0.3, i / 10)
      const thin = i === 0 || i === 10 ? 0.55 : 1
      rings.push([at(top(i), 0.14, z), at(top(i) + 0.06, 0.14 + 0.14 * thin, z), at(0.92, 0.14 + 0.24 * thin, z), at(1.06, 0.14 + 0.18 * thin, z), at(1.09, 0.1, z)])
    }
    k.loft(SNOW, rings, { caps: true, crease: 1.3, flip: s > 0 })
  }
  k.box('#3d4247', [0.44, 0.16, long + 0.84], [0, floor + rise + 0.17, 0], 0.04)
  k.box(SNOW, [0.36, 0.12, long + 0.6], [0, floor + rise + 0.28, 0], 0.05)
  k.bar('#4a4f55', [1.3, floor + rise * 0.7, -1.6], [1.3, floor + rise + 0.7, -1.6], 0.12, 0.12, 10, metal)
  k.bar('#3b4046', [1.3, floor + rise + 0.78, -1.6], [1.3, floor + rise + 0.92, -1.6], 0.22, 0.05, 10, metal)
  // Stairs up to a landing at the back.
  for (let i = 0; i < 14; i++) k.box(GALV, [0.8, 0.04, 0.24], [-2.8, 0.35 + i * 0.35, -half - 4.0 + i * 0.25], 0, metal)
  for (const s of [-1, 1]) {
    k.bar(STEEL, [-2.8 + s * 0.42, 0.1, -half - 4.15], [-2.8 + s * 0.42, floor - 0.1, -half - 0.6], 0.05, 0.05, 5)
    k.bar(GALV, [-2.8 + s * 0.42, 1.1, -half - 4.15], [-2.8 + s * 0.42, floor + 0.9, -half - 0.6], 0.022, 0.022, 5)
  }
  for (const t of [0, 0.5, 1]) for (const s of [-1, 1]) {
    const y = THREE.MathUtils.lerp(0.1, floor - 0.1, t), z = THREE.MathUtils.lerp(-half - 4.15, -half - 0.6, t)
    k.bar(GALV, [-2.8 + s * 0.42, y, z], [-2.8 + s * 0.42, y + 1.0, z], 0.022, 0.022, 5)
  }
  k.box(GALV, [1.4, 0.06, 0.9], [-2.7, floor - 0.08, -half - 0.4], 0, metal)
  // Control booth beside the unload.
  hut(k, k, [-5.3, -0.6], [1.9, 2.25, 1.9], { roof: 'flat', door: 1, wall: '#9aa3a8', seams: true, paint: '#355c33' })
  for (const x of [-3.4, 3.4]) fence(k, [[x, 6], [x, 8], [x, 10]])
  return k.build((p, n) => (n.y < -0.6 ? 0.68 : 1) * (p.y > 3.6 && p.y < floor - 0.02 && Math.abs(p.x) < 3.6 ? 0.75 : 1))
}
