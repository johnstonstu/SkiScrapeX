import * as THREE from 'three'
import { ModelKit, oval, type P3 } from './modelKit'

/** Height of a spectator's shoulders above the snow: `spectatorArms` turn about X there. */
export const SPECTATOR_SHOULDER = 1.36

const COAT = { tint: 1, crease: 1.2 }

/**
 * Someone standing at a race, facing +Z, feet at the origin: puffy jacket, winter
 * boots, toque and scarf. Coloured by `riderMaterial` (models/chairRider.ts): the
 * jacket is the instance colour, trousers and toque go with it.
 */
export function spectator(): THREE.BufferGeometry {
  const k = new ModelKit()
  for (const s of [-1, 1]) {
    k.loft('#2b2723', [oval(0.062, 0.14, 0, 7, s * 0.115, 0.045, 1.4), oval(0.066, 0.14, 0.05, 7, s * 0.115, 0.045, 1.3), oval(0.066, 0.075, 0.13, 7, s * 0.115, 0), oval(0.072, 0.078, 0.26, 7, s * 0.112, -0.005)], { crease: 0.9 })
    k.loft('#fefefe', [oval(0.08, 0.086, 0.23, 7, s * 0.112, -0.005), oval(0.082, 0.09, 0.5, 7, s * 0.107, 0.01), oval(0.1, 0.112, 0.84, 7, s * 0.092, 0)], { tint: 0.5, crease: 1.2 })
  }
  const rings: [number, number, number][] = [[0.76, 0.19, 0.145], [0.8, 0.208, 0.162], [0.97, 0.2, 0.155], [1.0, 0.19, 0.145], [1.18, 0.215, 0.158], [1.32, 0.212, 0.142], [1.41, 0.14, 0.1], [1.44, 0.085, 0.085]]
  k.loft('#ffffff', rings.map(([y, w, d]) => oval(w, d, y, 10, 0, 0, 1.15)), { ...COAT, caps: 'start' })
  k.box('#2a2e33', [0.014, 0.5, 0.012], [0, 1.06, 0.158])
  // Scarf, face, toque with a turned-up band and a pompom.
  k.loft('#fdfdfd', [oval(0.1, 0.1, 1.41, 9, 0, 0.008), oval(0.112, 0.116, 1.455, 9, 0, 0.012), oval(0.09, 0.095, 1.5, 9, 0, 0.01)], { tint: 0.25, crease: 1.3 })
  k.loft('#d9a184', [oval(0.06, 0.07, 1.47, 8, 0, 0.01), oval(0.077, 0.09, 1.55, 8, 0, 0.01), oval(0.08, 0.092, 1.64, 8, 0, 0.004)], { crease: 1.2 })
  k.box('#d09478', [0.02, 0.034, 0.028], [0, 1.555, 0.1], 0, { turn: [-0.25, 0, 0], crease: 1.3 })
  k.box('#1a1c20', [0.128, 0.03, 0.02], [0, 1.592, 0.088], 0, { gloss: 0.6 })
  k.loft('#fdfdfd', [oval(0.094, 0.106, 1.615, 9), oval(0.1, 0.112, 1.64, 9), oval(0.096, 0.108, 1.675, 9), oval(0.088, 0.1, 1.68, 9), oval(0.066, 0.075, 1.76, 9), oval(0.025, 0.028, 1.8, 9)], { tint: 0.25, crease: 0.9, caps: 'end' })
  k.add(new THREE.IcosahedronGeometry(0.036, 0).translate(0, 1.82, 0), '#f3f1ec', { crease: 2 })
  return k.build((_, n) => 1 - 0.3 * THREE.MathUtils.clamp(0.5 - n.y * 0.5, 0, 1) ** 2)
}

/** Both arms hanging from the shoulders at the origin, with mittens. */
export function spectatorArms(): THREE.BufferGeometry {
  const k = new ModelKit()
  for (const s of [-1, 1]) {
    const line: P3[] = [[s * 0.17, 0, 0], [s * 0.245, -0.07, 0], [s * 0.275, -0.3, 0.01], [s * 0.262, -0.52, 0.05]]
    k.pipe('#ffffff', line, [0.06, 0.078, 0.066, 0.055], 6, 5, COAT)
    k.pipe('#30353b', [[s * 0.262, -0.5, 0.046], [s * 0.256, -0.57, 0.066], [s * 0.25, -0.63, 0.076]], [0.048, 0.054, 0.026], 6, 2, { crease: 1.2 })
  }
  return k.build((_, n) => 1 - 0.18 * THREE.MathUtils.clamp(-n.y, 0, 1))
}
