import * as THREE from 'three'
import { ModelKit, roundRect, type P3 } from './modelKit'

/**
 * Quickdraw as it stands on the hill: a 1994 Doppelmayr-CTEC detachable quad
 * (research/scenery-references.md). Built in the frame liftView.ts uses:
 * chairs hang from the grip at the origin and travel along +Z; towers stand on
 * the ground with the rope along Z at ROPE; terminals stand under the bull
 * wheel with +Z down the line. Keep these in step with liftView.ts.
 */
const ROPE = 11
const STATION = 4.5
const GAUGE = 2.6

const GALV = '#aeb5bb'
const STEEL = '#5a6067'
const DARK = '#24282d'
const RUBBER = '#17191c'
const WHITE = '#e9edf0'
const SNOW = '#eef4f9'
const HUT = '#e2e5e2'
const ORANGE = '#e98f2a'
const metal = { gloss: 0.45 }

/** Open galvanized quad: curved hanger, slatted bench and low back, bar with footrests. */
export function quickdrawChair(): THREE.BufferGeometry {
  const k = new ModelKit()
  // Detachable grip: jaw on the rope, spring barrel, two running wheels and the roller arm.
  k.box(STEEL, [0.13, 0.13, 0.34], [0, -0.05, 0], 0.025, metal)
  k.bar(GALV, [-0.02, -0.13, -0.2], [-0.02, -0.13, 0.2], 0.05, 0.05, 10, metal)
  for (const z of [-0.17, 0.17]) {
    k.bar(RUBBER, [0.09, 0.02, z], [0.14, 0.02, z], 0.07, 0.07, 12)
    k.bar(GALV, [0.085, 0.02, z], [0.146, 0.02, z], 0.03, 0.03, 8, metal)
  }
  k.box('#c9382d', [0.05, 0.05, 0.12], [-0.1, -0.02, 0], 0.012)
  // Hanger: down, then sweeping back round the riders' heads to the back rail.
  k.pipe(GALV, [[0, -0.1, 0], [0, -0.6, 0], [0, -1.12, 0.01], [0, -1.42, -0.07], [0, -1.6, -0.24], [0, -1.78, -0.37]], [0.05, 0.042, 0.042, 0.042, 0.042, 0.045], 9, 14, metal)
  k.box(STEEL, [0.14, 0.16, 0.05], [0, -1.74, -0.36], 0.015, metal)
  const w = 1.1
  // Frame: one bent tube each end, joined by the back, front and rear rails.
  for (const s of [-1, 1]) {
    k.pipe(GALV, [[s * w, -1.72, -0.4], [s * w, -2.05, -0.36], [s * w, -2.31, -0.31], [s * w, -2.37, -0.2], [s * w, -2.37, 0.2]], 0.026, 8, 12, metal)
    k.pipe(GALV, [[s * w, -2.0, -0.36], [s * w, -1.99, 0.05], [s * w, -2.03, 0.2], [s * w, -2.35, 0.24]], 0.022, 7, 10, metal)
    k.box(DARK, [0.055, 0.03, 0.34], [s * w, -1.965, -0.06], 0.012)
    // Diagonal stays from the hanger out to the frame.
    k.bar(GALV, [s * 0.05, -1.55, -0.2], [s * 0.74, -1.74, -0.4], 0.016, 0.016, 6, metal)
  }
  for (const [y, z, r] of [[-1.72, -0.4, 0.028], [-2.37, 0.22, 0.026], [-2.37, -0.26, 0.026]]) k.bar(GALV, [-w, y, z], [w, y, z], r, r, 8, metal)
  for (const x of [-0.55, 0, 0.55]) k.bar(GALV, [x, -2.36, -0.28], [x, -2.36, 0.24], 0.016, 0.016, 6, metal)
  // Slats, the front one rolled over the edge.
  for (let i = 0; i < 5; i++) k.box(DARK, [2.12, 0.028, 0.092], [0, -2.325 + (i === 4 ? -0.012 : 0), -0.23 + i * 0.112], 0.01, { turn: [i === 4 ? 0.25 : 0, 0, 0] })
  for (let i = 0; i < 4; i++) k.box(DARK, [2.12, 0.092, 0.026], [0, -2.2 + i * 0.115, -0.335 - i * 0.017], 0.009, { turn: [-0.14, 0, 0] })
  // Seat numbers: a plate on the back.
  k.box('#f2f3f1', [0.24, 0.16, 0.012], [0.42, -2.0, -0.4], 0, { turn: [-0.14, 0, 0] })
  // Safety bar, down: two arms off the hanger, a rail over the laps, footrests under the skis.
  for (const s of [-1, 1]) k.pipe(GALV, [[s * 0.06, -1.5, -0.12], [s * 0.18, -1.52, 0.2], [s * 0.3, -1.68, 0.52], [s * 0.34, -1.74, 0.6]], 0.02, 7, 9, metal)
  k.pipe(GALV, [[-1.02, -1.79, 0.52], [-0.94, -1.74, 0.6], [0, -1.74, 0.62], [0.94, -1.74, 0.6], [1.02, -1.79, 0.52]], 0.022, 7, 10, metal)
  for (const x of [-0.55, 0.55]) k.bar(DARK, [x - 0.24, -1.74, 0.615], [x + 0.24, -1.74, 0.615], 0.03, 0.03, 8)
  for (const x of [-0.55, 0.55]) {
    k.pipe(GALV, [[x, -1.74, 0.61], [x, -2.25, 0.6], [x, -2.66, 0.64], [x, -2.75, 0.67]], 0.018, 6, 8, metal)
    k.bar(GALV, [x - 0.42, -2.75, 0.67], [x + 0.42, -2.75, 0.67], 0.018, 0.018, 7, metal)
    for (const q of [-0.27, 0.27]) k.bar(RUBBER, [x + q - 0.11, -2.75, 0.67], [x + q + 0.11, -2.75, 0.67], 0.03, 0.03, 8)
  }
  return k.build((_, n) => (n.y < -0.6 ? 0.72 : 1))
}

/** The chair from 60 m and more: the same outline in a few plain bars. */
export function distantChair(): THREE.BufferGeometry {
  const k = new ModelKit()
  const bar = (a: P3, b: P3, r: number) => k.bar(GALV, a, b, r, r, 3, { ...metal, open: true })
  k.box(STEEL, [0.14, 0.2, 0.4], [0, -0.06, 0])
  bar([0, -0.1, 0], [0, -1.3, 0], 0.052)
  bar([0, -1.3, 0], [0, -1.76, -0.38], 0.052)
  for (const s of [-1.1, 1.1]) {
    bar([s, -1.72, -0.4], [s, -2.37, -0.28], 0.034)
    bar([s, -2.0, -0.36], [s, -2.0, 0.22], 0.03)
    bar([s, -2.0, 0.22], [s, -2.37, 0.22], 0.03)
  }
  bar([-1.1, -1.72, -0.4], [1.1, -1.72, -0.4], 0.034)
  k.box(DARK, [2.14, 0.04, 0.52], [0, -2.335, 0])
  k.box(DARK, [2.12, 0.4, 0.035], [0, -2.03, -0.36], 0, { turn: [-0.14, 0, 0] })
  bar([0, -1.5, -0.1], [0, -1.74, 0.6], 0.028)
  bar([-1, -1.74, 0.6], [1, -1.74, 0.6], 0.028)
  for (const x of [-0.55, 0.55]) {
    bar([x, -1.74, 0.6], [x, -2.75, 0.66], 0.024)
    bar([x - 0.42, -2.75, 0.66], [x + 0.42, -2.75, 0.66], 0.03)
  }
  return k.build()
}

/** Wheels under the rope in pairs on rocking beams, each with its rubber liner. */
function sheaves(k: ModelKit, x: number, out: number, wheels: number) {
  const r = 0.2, step = 0.47
  const y = ROPE - r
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

/** Round grey tube tower: orange pad, T crossarm with a railed walkway, wheels, ladder, number. */
export function quickdrawTower(): THREE.BufferGeometry {
  const k = new ModelKit()
  const arm = ROPE - 0.98
  // Footing, base flange and bolts, then the tube in three tapering lengths with flanged joints.
  k.bar('#9a9c9b', [0, -1.6, 0], [0, 0.14, 0], 0.66, 0.62, 16)
  k.bar(GALV, [0, 0.14, 0], [0, 0.2, 0], 0.52, 0.52, 18, metal)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    k.bar(STEEL, [Math.sin(a) * 0.46, 0.18, Math.cos(a) * 0.46], [Math.sin(a) * 0.46, 0.28, Math.cos(a) * 0.46], 0.025, 0.025, 6)
  }
  const joints: [number, number][] = [[0.2, 0.36], [3.9, 0.325], [7.2, 0.29], [arm - 0.3, 0.26]]
  for (let i = 1; i < joints.length; i++) {
    const [y0, r0] = joints[i - 1], [y1, r1] = joints[i]
    k.bar(GALV, [0, y0, 0], [0, y1, 0], r0, r1, 18, { gloss: 0.35 })
    if (i < joints.length - 1) k.bar(GALV, [0, y1 - 0.045, 0], [0, y1 + 0.045, 0], r1 + 0.075, r1 + 0.075, 18, metal)
  }
  // Crash pad: a quilted sleeve held by straps, with snow on its shoulder.
  const pad = (y: number, r: number): P3[] => Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2
    return [Math.sin(a) * r, y, Math.cos(a) * r] as P3
  })
  k.loft(ORANGE, [pad(0.1, 0.5), pad(0.16, 0.54), pad(0.66, 0.54), pad(0.7, 0.51), pad(0.74, 0.54), pad(1.28, 0.54), pad(1.32, 0.51), pad(1.36, 0.54), pad(1.92, 0.54), pad(2.0, 0.49), pad(2.0, 0.34)], { crease: 0.9 })
  k.loft(SNOW, [pad(1.985, 0.52), pad(2.04, 0.5), pad(2.09, 0.33)], { crease: 1.3 })
  // Head and crossarm: a tapering box beam with stiffeners.
  k.box(GALV, [0.74, 0.62, 0.66], [0, arm - 0.02, 0], 0.05, metal)
  for (const s of [-1, 1]) {
    const beam = (x: number, h: number, d: number): P3[] => [[s * x, arm + 0.2, d], [s * x, arm + 0.2 - h, d], [s * x, arm + 0.2 - h, -d], [s * x, arm + 0.2, -d]]
    k.loft(GALV, [beam(0.3, 0.46, 0.21), beam(GAUGE + 0.42, 0.28, 0.17)], { caps: true, crease: 0.2, flip: s < 0, ...metal })
    for (const x of [0.95, 1.75]) k.box(GALV, [0.03, 0.42, 0.46], [s * x, arm + 0.02, 0], 0, metal)
    sheaves(k, s * GAUGE, s, s > 0 ? 6 : 4)
    // Lifting frame above each train.
    k.pipe(GALV, [[s * (GAUGE - 0.5), arm + 0.2, 0], [s * (GAUGE - 0.45), ROPE + 0.75, 0], [s * GAUGE, ROPE + 1.05, 0], [s * (GAUGE + 0.4), ROPE + 1.0, 0]], 0.035, 7, 9, metal)
    k.bar(GALV, [s * (GAUGE - 0.45), ROPE + 0.6, 0], [s * GAUGE, ROPE + 1.0, 0], 0.02, 0.02, 6, metal)
  }
  // Walkway: a grating on brackets with toe board, posts, and two rails.
  const deck = arm - 0.2, span = GAUGE + 0.72
  for (let i = 0; i < 6; i++) k.box(STEEL, [span * 2, 0.03, 0.04], [0, deck, -0.36 - i * 0.105])
  for (let i = 0; i <= 10; i++) k.box(STEEL, [0.025, 0.035, 0.6], [-span + (i * span) / 5, deck - 0.02, -0.62])
  k.box(ORANGE, [span * 2, 0.09, 0.018], [0, deck + 0.06, -0.92])
  for (const y of [0.55, 1.05]) k.bar(GALV, [-span, deck + y, -0.92], [span, deck + y, -0.92], 0.02, 0.02, 6, metal)
  for (let i = 0; i <= 4; i++) k.bar(GALV, [-span + (i * span) / 2, deck, -0.92], [-span + (i * span) / 2, deck + 1.05, -0.92], 0.02, 0.02, 6, metal)
  for (const s of [-1, 1]) for (const y of [0.55, 1.05]) k.bar(GALV, [s * span, deck + y, -0.92], [s * span, deck + y, -0.3], 0.02, 0.02, 6, metal)
  k.box(SNOW, [span * 1.9, 0.05, 0.4], [0, deck + 0.04, -0.6], 0.02)
  k.box(SNOW, [span * 1.7, 0.06, 0.26], [0, arm + 0.23, 0.02], 0.025)
  // Ladder on stand-offs up the downhill face.
  for (const s of [-1, 1]) k.bar(GALV, [s * 0.19, 2.3, -0.56], [s * 0.19, deck + 0.9, -0.44], 0.018, 0.018, 6, metal)
  for (let y = 2.5; y < deck; y += 0.33) k.bar(GALV, [-0.19, y, -0.56 + ((y - 2.3) / (deck - 1.4)) * 0.12], [0.19, y, -0.56 + ((y - 2.3) / (deck - 1.4)) * 0.12], 0.012, 0.012, 5, metal)
  for (const y of [2.8, 5.2, 7.6]) for (const s of [-1, 1]) k.bar(GALV, [s * 0.19, y, -0.54], [s * 0.1, y, -0.24], 0.012, 0.012, 5, metal)
  // Comm line box, conduit, number plate.
  k.box('#c8ccd0', [0.28, 0.38, 0.14], [0.36, 2.5, 0.1], 0.02, metal)
  k.bar(STEEL, [0.36, 2.68, 0.06], [0.3, arm - 0.2, 0.02], 0.014, 0.014, 5)
  k.box('#1f5fa8', [0.44, 0.34, 0.02], [0, 3.1, 0.38], 0.008)
  k.box('#f5f5f1', [0.36, 0.26, 0.012], [0, 3.1, 0.393])
  return k.build((p, n) => (n.y < -0.6 ? 0.68 : 1) * (p.y < 2.1 ? 0.8 + 0.2 * THREE.MathUtils.smoothstep(p.y, 0, 0.7) : 1))
}

/** The same tower from across the run. */
export function distantTower(): THREE.BufferGeometry {
  const k = new ModelKit()
  const arm = ROPE - 0.98
  k.bar(GALV, [0, -1.2, 0], [0, arm, 0], 0.36, 0.26, 7, { gloss: 0.35, open: true })
  k.bar(ORANGE, [0, 0, 0], [0, 2, 0], 0.54, 0.54, 7)
  k.box(GALV, [0.74, 0.62, 0.66], [0, arm, 0], 0, metal)
  k.box(GALV, [GAUGE * 2 + 0.84, 0.36, 0.4], [0, arm + 0.02, 0], 0, metal)
  for (const s of [-1, 1]) {
    k.box(RUBBER, [0.12, 0.36, s > 0 ? 2.8 : 1.9], [s * GAUGE, ROPE - 0.2, 0])
    k.box(STEEL, [0.16, 0.4, s > 0 ? 2.1 : 1.4], [s * GAUGE, ROPE - 0.52, 0], 0, metal)
    k.bar(GALV, [s * (GAUGE - 0.5), arm + 0.2, 0], [s * (GAUGE - 0.45), ROPE + 1, 0], 0.04, 0.04, 3, { open: true })
  }
  const deck = arm - 0.2, span = GAUGE + 0.72
  k.box(STEEL, [span * 2, 0.05, 0.6], [0, deck, -0.62])
  for (const y of [0.55, 1.05]) k.bar(GALV, [-span, deck + y, -0.92], [span, deck + y, -0.92], 0.024, 0.024, 3, { open: true })
  for (const x of [-span, 0, span]) k.bar(GALV, [x, deck, -0.92], [x, deck + 1.05, -0.92], 0.024, 0.024, 3, { open: true })
  for (const s of [-1, 1]) k.bar(GALV, [s * 0.19, 2.3, -0.54], [s * 0.19, deck, -0.46], 0.024, 0.024, 3, { open: true })
  return k.build()
}

const BASE = STATION + 0.5
const HALF = 3.4
const FROM = -3
const LENGTH = 13

/** Outline of the housing: straight sides, round ends, `out` metres beyond the shell. */
function hull(out: number, y: number, n = 14): P3[] {
  const r = HALF + out
  const front = FROM + LENGTH - HALF, back = FROM + HALF
  const ring: P3[] = []
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI
    ring.push([Math.sin(a) * r, y, front + Math.cos(a) * r])
  }
  for (let i = 1; i < 6; i++) ring.push([r, y, THREE.MathUtils.lerp(front, back, i / 6)])
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI
    ring.push([Math.sin(a) * r, y, back + Math.cos(a) * r])
  }
  for (let i = 1; i < 6; i++) ring.push([-r, y, THREE.MathUtils.lerp(back, front, i / 6)])
  return ring
}

/**
 * The housing and everything under it, which hides when the camera is inside.
 * White band, sloped tinted glass all round, and either flat grey roof panels
 * under snow (bottom) or the dark ribbed hip roof over the drive (top).
 */
export function quickdrawHousing(end: 'bottom' | 'top'): THREE.BufferGeometry {
  const k = new ModelKit()
  // White band: rolled bottom edge, a pressed crease, a rain gutter.
  k.loft(WHITE, [hull(-0.24, BASE - 0.02), hull(-0.05, BASE), hull(0.03, BASE + 0.1), hull(0.09, BASE + 0.42), hull(0.06, BASE + 0.46), hull(0.12, BASE + 0.84)], { crease: 0.5, gloss: 0.5 })
  k.loft(DARK, [hull(0.12, BASE + 0.84), hull(0.19, BASE + 0.87), hull(0.19, BASE + 0.93), hull(0.09, BASE + 0.96)], { crease: 0.4, gloss: 0.4 })
  const top = BASE + 1.72
  k.loft('#1a232d', [hull(0.09, BASE + 0.95), hull(-0.38, top)], { crease: 0.4, gloss: 1 })
  // Joints in the band and mullions on the glass.
  const low = hull(0.105, BASE + 0.96), high = hull(-0.365, top), seam0 = hull(0.045, BASE + 0.1), seam1 = hull(0.102, BASE + 0.42)
  for (let i = 0; i < low.length; i += 2) {
    k.bar('#8d959c', low[i], high[i], 0.022, 0.022, 4, { ...metal, open: true })
    k.bar('#aeb6bc', seam0[i], seam1[i], 0.009, 0.009, 3, { open: true })
  }
  // A dark ceiling, so the open underside never shows the sky through the shell.
  k.face('#3a4047', hull(-0.12, BASE + 0.22, 8).reverse())
  // Under it: two main beams, cross members, the tyre bank that slows and launches the chairs.
  for (const s of [-1, 1]) {
    k.box(STEEL, [0.24, 0.34, 11.2], [s * 1.5, BASE - 0.12, 3.5], 0.03, metal)
    k.box(GALV, [0.1, 0.2, 9.2], [s * (GAUGE - 0.24), STATION + 0.3, 3.8], 0.02, metal)
    k.bar(GALV, [s * (GAUGE + 0.12), STATION + 0.22, -0.2], [s * (GAUGE + 0.12), STATION + 0.22, 8.5], 0.035, 0.035, 7, metal)
    for (let i = 0; i < 18; i++) {
      const z = 0.3 + i * 0.46
      k.bar(RUBBER, [s * (GAUGE - 0.1), STATION + 0.4, z], [s * (GAUGE + 0.06), STATION + 0.4, z], 0.205, 0.205, 12)
      k.bar(i % 2 ? '#c8a22e' : GALV, [s * (GAUGE - 0.11), STATION + 0.4, z], [s * (GAUGE + 0.07), STATION + 0.4, z], 0.1, 0.1, 8, metal)
    }
  }
  for (let i = 0; i < 6; i++) k.box(STEEL, [5.7, 0.16, 0.18], [0, BASE - 0.02, -1.4 + i * 2.1], 0, metal)
  // Bull wheel with its liner, spokes and hub.
  const wheel = STATION + 0.12
  k.add(new THREE.TorusGeometry(GAUGE - 0.05, 0.1, 8, 44).rotateX(Math.PI / 2).translate(0, wheel, 0), RUBBER, { crease: 1.2 })
  k.add(new THREE.TorusGeometry(GAUGE - 0.17, 0.075, 6, 44).rotateX(Math.PI / 2).translate(0, wheel, 0), '#c8a22e', { crease: 1.2, gloss: 0.4 })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    k.bar('#c8a22e', [Math.sin(a) * 0.3, wheel, Math.cos(a) * 0.3], [Math.sin(a) * (GAUGE - 0.2), wheel, Math.cos(a) * (GAUGE - 0.2)], 0.09, 0.06, 6, metal)
  }
  k.bar(STEEL, [0, wheel - 0.24, 0], [0, BASE, 0], 0.36, 0.36, 16, metal)
  // Columns: square tube with base plates, bolts, gussets and a shin pad.
  const columns: [number, number][] = end === 'bottom' ? [[0.2, 0.95], [6.4, 0.95]] : [[0.4, 1.2], [7.2, 0.74]]
  for (const [z, w] of columns) {
    k.box(GALV, [w, BASE + 0.6, w], [0, BASE / 2 - 0.5, z], 0.06, metal)
    k.box(GALV, [w + 0.5, 0.06, w + 0.5], [0, 0.1, z], 0, metal)
    k.box('#9a9c9b', [w + 0.8, 0.9, w + 0.8], [0, -0.38, z], 0.05)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.bar(STEEL, [sx * (w / 2 + 0.16), 0.1, z + sz * (w / 2 + 0.16)], [sx * (w / 2 + 0.16), 0.22, z + sz * (w / 2 + 0.16)], 0.035, 0.035, 6)
    k.box(ORANGE, [w + 0.14, 1.5, w + 0.14], [0, 0.92, z], 0.07)
    for (const y of [0.5, 1.3]) k.box(DARK, [w + 0.16, 0.05, w + 0.16], [0, y, z], 0.07)
    for (const s of [-1, 1]) k.pipe(STEEL, [[s * w * 0.45, BASE - 1.3, z], [s * 1.5, BASE - 0.25, z]], 0.09, 6, 1, metal)
  }
  if (end === 'bottom') {
    // Flat roof: panels with raised seams, a hatch and vents, then drifted snow.
    k.loft('#89919a', [hull(-0.38, top), hull(-0.32, top + 0.05), hull(-0.36, top + 0.1)], { caps: 'end', crease: 0.4, gloss: 0.3 })
    const drift = (out: number, y: number, by: number) => hull(out, y).map(([x, h, z], i) => [x * (1 + by * Math.sin(i * 1.9) * 0.02), h + by * 0.03 * Math.sin(i * 2.7), z + by * 0.05 * Math.sin(i * 1.3)] as P3)
    k.loft(SNOW, [drift(-0.42, top + 0.06, 1), drift(-0.38, top + 0.17, 1), drift(-0.6, top + 0.28, 1.4), drift(-1.5, top + 0.33, 3), drift(-2.6, top + 0.36, 2)], { caps: 'end', crease: 1.4 })
    for (const z of [0.4, 6]) {
      k.box('#79818a', [0.7, 0.36, 0.7], [0.4, top + 0.42, z], 0.04, metal)
      k.box(SNOW, [0.66, 0.12, 0.66], [0.4, top + 0.65, z], 0.05)
    }
  } else {
    // Hip roof: standing ribs from eave to ridge, snow holding on the lower slope.
    const eave = hull(-0.1, top - 0.02)
    const ridge = eave.map(([x, , z]) => [x * 0.12, top + 1.42, 3.5 + (z - 3.5) * 0.6] as P3)
    k.loft('#40464c', [eave, ridge], { caps: 'end', crease: 0.5, gloss: 0.4 })
    k.loft('#2f3439', [hull(-0.38, top - 0.05), eave], { crease: 0.3, flip: true })
    k.loft('#50565d', [eave.map(([x, y, z]) => [x, y - 0.06, z] as P3), eave.map(([x, y, z]) => [x * 1.006, y + 0.03, z] as P3)], { crease: 0.3 })
    for (let i = 0; i < eave.length; i++) {
      const j = (i + 1) % eave.length
      for (const t of [0, 0.5]) {
        const mix = (a: P3, b: P3) => a.map((v, c) => THREE.MathUtils.lerp(v, b[c], t)) as P3
        k.bar('#4a5057', mix(eave[i], eave[j]), mix(ridge[i], ridge[j]), 0.028, 0.02, 4, { ...metal, open: true })
      }
    }
    const lie = (t: number, lift: number, i: number): P3 => {
      const a = eave[i], b = ridge[i]
      return [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t) + lift, THREE.MathUtils.lerp(a[2], b[2], t)]
    }
    const reach = (i: number) => 0.4 + 0.1 * Math.sin(i * 1.7) + 0.07 * Math.sin(i * 3.1)
    k.loft(SNOW, [eave.map((_, i) => lie(0.02, 0.02, i)), eave.map((_, i) => lie(0.02, 0.13, i)), eave.map((_, i) => lie(reach(i) * 0.6, 0.17, i)), eave.map((_, i) => lie(reach(i), 0.02, i))], { crease: 1.4 })
    k.box('#50565d', [0.5, 0.12, 6.2], [0, top + 1.45, 3.5], 0.04, metal)
    k.box(SNOW, [0.46, 0.12, 5.9], [0, top + 1.55, 3.5], 0.05)
    // Drive exhaust.
    k.bar('#6f767d', [1.1, top + 0.7, 5.2], [1.1, top + 1.9, 5.2], 0.13, 0.13, 10, metal)
    k.bar('#565c62', [1.1, top + 1.98, 5.2], [1.1, top + 2.1, 5.2], 0.24, 0.05, 10, metal)
  }
  return k.build((p, n) => (p.y < BASE + 0.05 && p.y > 3.4 ? 0.62 : 1) * (n.y < -0.6 ? 0.72 : 1))
}

/** An operator hut: boarded walls (returned apart, so they can be clad), framed windows, door, roof under snow. */
function hut(k: ModelKit, walls: ModelKit, at: [number, number], size: [number, number, number], o: { roof: 'flat' | 'gable'; door: 1 | -1; wall: string; seams: boolean }) {
  const [x, z] = at, [w, h, d] = size
  walls.box(o.wall, [w, h + 0.4, d], [x, h / 2 - 0.2, z])
  if (o.seams) {
    // Vertical metal siding.
    for (let i = 0; i <= 12; i++) for (const s of [-1, 1]) k.box('#cfd3d0', [0.03, h, 0.025], [x - w / 2 + (i * w) / 12, h / 2, z + s * (d / 2 + 0.008)])
    for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) k.box('#cfd3d0', [0.025, h, 0.03], [x + s * (w / 2 + 0.008), h / 2, z - d / 2 + (i * d) / 10])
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
  k.box('#7a2b22', [0.88, 2.0, 0.06], [dx, 1.0, face + o.door * 0.045], 0.012)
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
function fence(k: ModelKit, points: [number, number][], height = 1.05) {
  for (const [x, z] of points) {
    k.bar('#c8322b', [x, -0.6, z], [x, height + 0.16, z], 0.03, 0.026, 7)
    k.bar('#f5f5f1', [x, height + 0.02, z], [x, height + 0.1, z], 0.033, 0.033, 7)
  }
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1], [x1, z1] = points[i]
    for (const y of [height * 0.5, height - 0.05]) k.pipe('#f0661c', [[x0, y, z0], [(x0 + x1) / 2, y - 0.09, (z0 + z1) / 2], [x1, y, z1]], 0.013, 4, 6)
  }
}

/** Everything round the terminal that stays put when the housing hides: ladder, huts, signs, ropes. */
export function quickdrawGrounds(end: 'bottom' | 'top'): { grounds: THREE.BufferGeometry; walls: THREE.BufferGeometry } {
  const k = new ModelKit()
  const walls = new ModelKit()
  // Caged ladder to the housing.
  for (const x of [2.2, 2.6]) k.bar(GALV, [x, -0.5, 7.6], [x, BASE, 7.6], 0.022, 0.022, 7, metal)
  for (let y = 0.3; y < BASE; y += 0.31) k.bar(GALV, [2.2, y, 7.6], [2.6, y, 7.6], 0.014, 0.014, 6, metal)
  for (const y of [2.5, 3.2, 3.9, 4.6]) k.pipe(GALV, [[2.2, y, 7.6], [2.12, y, 7.95], [2.4, y, 8.2], [2.68, y, 7.95], [2.6, y, 7.6]], 0.014, 5, 10, metal)
  k.box('#1f5fa8', [1.4, 0.32, 0.04], [0, BASE + 0.27, FROM + LENGTH + 0.09], 0.01, metal)
  if (end === 'bottom') {
    // Parking rail curving off the side on two posts.
    const rail: P3[] = []
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2)
      rail.push([3.3 + 4 * (1 - Math.cos(a)), STATION + 0.4, 6 + 4 * Math.sin(a)])
    }
    k.pipe(GALV, rail, 0.075, 8, 20, metal)
    for (const [x, z] of [[4.45, 8.85], [7.2, 10]]) {
      k.box(GALV, [0.24, STATION + 1, 0.24], [x, STATION / 2 - 0.1, z], 0.03, metal)
      k.box(GALV, [0.5, 0.05, 0.5], [x, 0.06, z], 0, metal)
      k.box(ORANGE, [0.36, 1.3, 0.36], [x, 0.75, z], 0.05)
    }
    hut(k, walls, [6.4, 3], [3.2, 2.6, 2.8], { roof: 'flat', door: 1, wall: HUT, seams: true })
    // Boards on posts: blue safety board with its white lines, yellow wait sign.
    for (const x of [-4.7, -3.7]) k.bar(GALV, [x, -0.5, 9.5], [x, 2.35, 9.5], 0.035, 0.035, 8, metal)
    k.box('#1f5fa8', [1.4, 1.0, 0.05], [-4.2, 1.75, 9.54], 0.015)
    for (const [y, w] of [[2.1, 1.15], [1.85, 0.9], [1.7, 1.05], [1.55, 0.8], [1.4, 0.98]]) k.box('#f4f4f0', [w, y > 2 ? 0.18 : 0.055, 0.012], [-4.2 - (1.15 - w) / 2, y, 9.572])
    k.box(SNOW, [1.36, 0.07, 0.1], [-4.2, 2.28, 9.54], 0.03)
    k.bar(GALV, [4, -0.5, 12], [4, 2.0, 12], 0.035, 0.035, 8, metal)
    k.box('#f2c230', [0.72, 0.9, 0.04], [4, 1.62, 12.04], 0.015)
    for (const y of [1.86, 1.7, 1.54]) k.box('#1b1d20', [0.52, 0.07, 0.012], [4, y, 12.066])
    k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 12).rotateX(Math.PI / 2).translate(4, 1.34, 12.066), '#c8322b')
    // Whip antenna with stays.
    k.bar(GALV, [8.5, -0.5, 0.5], [8.5, 5, 0.5], 0.06, 0.05, 8, metal)
    k.bar(GALV, [8.5, 5, 0.5], [8.5, 10.5, 0.5], 0.04, 0.015, 6, metal)
    k.bar(GALV, [8.5, 9.4, -0.1], [8.5, 9.4, 1.1], 0.016, 0.016, 5, metal)
    for (const [x, z] of [[7, -0.8], [10, -0.4], [8.6, 2.4]]) k.bar(STEEL, [x, -0.2, z], [8.5, 5, 0.5], 0.008, 0.008, 3)
    fence(k, [[-3.6, 9], [-3.6, 11.2], [-3.6, 13.5], [-1.2, 15.5], [1.2, 15.5], [3.6, 13.5], [3.6, 11.2], [3.6, 9]])
  } else {
    hut(k, walls, [-7, 2], [3.8, 2.8, 3.4], { roof: 'gable', door: -1, wall: '#9aa3a8', seams: false })
    fence(k, [[-3.4, 12], [-3.4, 14], [-3.4, 16]])
    fence(k, [[3.4, 12], [3.4, 14], [3.4, 16]])
  }
  return { grounds: k.build((_, n) => (n.y < -0.6 ? 0.72 : 1)), walls: walls.build() }
}
