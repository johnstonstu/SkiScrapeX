import * as THREE from 'three'
import { ModelKit, oval, type P3 } from './modelKit'

const TIMBER = '#5d4330'
const DARK = '#46321f'
const PLANK = '#7a5a3e'
const SNOW = '#f1f5f8'
const IRON = '#2a2d31'

/** The painted face: its size, and where its middle hangs, metres from the foot of the posts. */
export const TRAIL_FACE = { width: 2.2, height: 0.55, y: 2.25, z: 0.075 } as const

const POST = 1.13

/**
 * A trail-head board without its painted face, facing +Z: two squared timber
 * posts in little drifts, a framed plank board bolted between them, and a cap
 * rail under a pillow of snow. The rail is no deeper than it looks from above,
 * so it never hides the name from a skier coming down on it.
 */
export function trailSign(): THREE.BufferGeometry {
  const k = new ModelKit()
  const { width, height, y } = TRAIL_FACE
  const square = (x: number, half: number, at: number): P3[] => [[x + half, at, half], [x + half, at, -half], [x - half, at, -half], [x - half, at, half]]
  for (const s of [-1, 1]) {
    k.loft(TIMBER, [square(s * POST, 0.085, -0.5), square(s * POST, 0.075, 2.68)])
    k.loft(SNOW, [oval(0.36, 0.3, 0.06, 7, s * POST, -0.03), oval(0.22, 0.19, 0.22, 7, s * POST, -0.02), oval(0.09, 0.09, 0.29, 7, s * POST)], { caps: 'end', crease: 1.2 })
    // Knee braces from post to cap rail, and the bolts through the board.
    k.bar(TIMBER, [s * POST, 2.36, -0.09], [s * (POST - 0.34), 2.68, -0.09], 0.035, 0.035, 4)
    for (const up of [-1, 1]) k.box(IRON, [0.045, 0.045, 0.03], [s * POST, y + up * 0.18, 0.085], 0, { gloss: 0.4 })
  }
  // Three planks behind the face with a dark joint between them, on two battens.
  for (const i of [-1, 0, 1]) k.box(PLANK, [width + 0.02, height / 3 - 0.012, 0.045], [0, y + (i * height) / 3, 0.045])
  for (const s of [-1, 1]) k.box(DARK, [0.09, height - 0.04, 0.035], [s * 0.62, y, 0.005])
  k.box(DARK, [width, height - 0.02, 0.012], [0, y, 0.066])
  // A frame standing just proud of the painted face.
  for (const s of [-1, 1]) {
    k.box(DARK, [width + 0.1, 0.05, 0.075], [0, y + s * (height / 2 + 0.02), 0.06])
    k.box(DARK, [0.05, height, 0.075], [s * (width / 2 + 0.02), y, 0.06])
  }
  k.box(TIMBER, [2.66, 0.1, 0.2], [0, 2.72, 0])
  // Snow on the rail: thicker in the middle, drooping a little over the front.
  const pillow = (x: number, h: number, half: number): P3[] => [[x, 2.755, half], [x, 2.78 + h * 0.55, half * 0.92], [x, 2.78 + h, half * 0.35], [x, 2.78 + h * 0.92, -half * 0.45], [x, 2.765, -half]]
  k.loft(SNOW, [pillow(-1.36, 0.02, 0.09), pillow(-1.2, 0.085, 0.125), pillow(-0.45, 0.11, 0.135), pillow(0.4, 0.095, 0.13), pillow(1.18, 0.09, 0.125), pillow(1.36, 0.02, 0.09)], { caps: true, crease: 1.2 })
  // Snow caught along the bottom rail.
  k.box(SNOW, [width * 0.94, 0.02, 0.04], [0, y - height / 2 + 0.014, 0.1])
  return k.build()
}

/** The same board from far off. */
export function distantTrailSign(): THREE.BufferGeometry {
  const k = new ModelKit()
  const { width, height, y } = TRAIL_FACE
  for (const s of [-1, 1]) k.bar(TIMBER, [s * POST, -0.4, 0], [s * POST, 2.7, 0], 0.1, 0.1, 4, { open: true })
  k.box(PLANK, [width + 0.1, height + 0.08, 0.05], [0, y, 0.045])
  k.box(SNOW, [2.66, 0.16, 0.22], [0, 2.77, 0])
  return k.build()
}
