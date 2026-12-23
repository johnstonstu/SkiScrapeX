import * as THREE from 'three'
import { ModelKit, modelMaterial, oval, type P3 } from './modelKit'

/** Height of a seated rider's shoulders above the bench. */
export const SHOULDER_HEIGHT = 0.52

const JACKET = { tint: 1, crease: 1.2 }
const WHITE = '#ffffff'
const TROUSER = '#fefefe'

/**
 * Someone sitting on a chair, close enough to see: a padded jacket with a
 * collar and hood, helmet and goggles, bent legs, ski boots and skis. Origin
 * on the bench under them, facing +Z. The jacket is the instance colour;
 * `riderMaterial` picks trousers and helmet to go with it.
 */
export function seatedRider(): THREE.BufferGeometry {
  const k = new ModelKit()
  // Jacket: hem spread on the bench, drawn in at the waist, padded chest, sloping shoulders.
  const n = 14
  const torso: [number, number, number, number, number][] = [
    // y, half width, half depth, z, fill
    [0.0, 0.175, 0.13, -0.05, 1.3], [0.03, 0.2, 0.155, -0.05, 1.35], [0.09, 0.198, 0.152, -0.055, 1.35],
    [0.115, 0.188, 0.142, -0.06, 1.3], [0.2, 0.196, 0.147, -0.065, 1.3], [0.225, 0.19, 0.142, -0.067, 1.3],
    [0.32, 0.21, 0.153, -0.07, 1.3], [0.345, 0.205, 0.147, -0.072, 1.3], [0.44, 0.216, 0.145, -0.075, 1.3],
    [0.5, 0.205, 0.125, -0.075, 1.25], [0.55, 0.15, 0.1, -0.07, 1.1], [0.58, 0.09, 0.088, -0.06, 1],
  ]
  k.loft(WHITE, torso.map(([y, w, d, z, q]) => oval(w, d, y, n, 0, z, q)), { ...JACKET, caps: true })
  // Collar up round the chin, and the hood lying on the shoulders behind it.
  k.loft('#d9d9d9', [oval(0.092, 0.09, 0.56, 12, 0, -0.05), oval(0.09, 0.096, 0.668, 12, 0, -0.022), oval(0.074, 0.08, 0.672, 12, 0, -0.022)], { ...JACKET, caps: 'end' })
  k.pipe('#e4e4e4', [[-0.13, 0.55, -0.075], [-0.09, 0.585, -0.165], [0, 0.6, -0.195], [0.09, 0.585, -0.165], [0.13, 0.55, -0.075]], [0.02, 0.05, 0.058, 0.05, 0.02], 7, 8, JACKET)
  // Zip and chest pocket.
  k.box('#2a2e33', [0.012, 0.42, 0.012], [0, 0.33, 0.079], 0, { turn: [-0.03, 0, 0] })
  k.box('#2a2e33', [0.07, 0.008, 0.01], [0.1, 0.42, 0.062], 0, { turn: [0, 0.35, 0.15] })
  // Face, helmet, goggles.
  k.loft('#d9a184', [oval(0.05, 0.058, 0.62, 10, 0, 0.0), oval(0.066, 0.078, 0.665, 10, 0, 0.004), oval(0.076, 0.088, 0.72, 10, 0, 0.0), oval(0.078, 0.088, 0.78, 10, 0, -0.005)], { crease: 1.2 })
  k.box('#d09478', [0.022, 0.035, 0.03], [0, 0.695, 0.093], 0.01, { turn: [-0.25, 0, 0], crease: 1.3 })
  helmet(k)
  // Legs over the front of the bench: seat, thigh, knee, shin, then the boot.
  for (const side of [-1, 1]) {
    const x = side * 0.1
    k.pipe(TROUSER, [[x * 0.85, 0.075, -0.09], [x, 0.09, 0.1], [x * 1.08, 0.09, 0.32], [x * 1.1, 0.035, 0.42], [x * 1.08, -0.13, 0.45], [x * 1.05, -0.255, 0.475]],
      [0.098, 0.093, 0.08, 0.077, 0.069, 0.077], 10, 14, { tint: 0.5, crease: 1.2 })
    boot(k, x * 1.05)
    ski(k, x * 1.12)
  }
  return k.build((p, normal) => {
    // Undersides and the lap are out of the light.
    const under = THREE.MathUtils.clamp(0.5 - normal.y * 0.5, 0, 1)
    const lap = p.y < 0.2 && p.y > -0.02 && p.z > -0.02 && p.z < 0.14 ? 0.8 : 1
    return (1 - 0.32 * under * under) * lap
  })
}

function helmet(k: ModelKit) {
  const cz = -0.018
  const rings: P3[][] = []
  // The rim runs lower round the ears and nape than over the brow.
  const heights = [0, 0.16, 0.36, 0.56, 0.74, 0.88, 0.97]
  for (const t of heights) {
    const a = t * Math.PI / 2
    const ring: P3[] = []
    for (let i = 0; i < 14; i++) {
      const u = (i / 14) * Math.PI * 2
      const front = Math.cos(u)
      const rim = 0.715 + 0.082 * THREE.MathUtils.smoothstep(front, 0.05, 0.75)
      const y = rim + (0.876 - rim) * Math.sin(a)
      const r = Math.cos(a * 0.985) ** 0.72
      ring.push([Math.sin(u) * 0.108 * r, y, cz + front * 0.128 * r])
    }
    rings.push(ring)
  }
  k.loft('#fdfdfd', rings, { tint: 0.25, gloss: 0.7, crease: 1.2, caps: 'end' })
  // Vents along the crown.
  for (const x of [-0.032, 0.032]) k.box('#15181b', [0.012, 0.01, 0.07], [x, 0.872, -0.01], 0, { turn: [0.06, 0, 0] })
  // Goggles: a frame round the brow, a mirrored lens in it, and the strap round the back.
  const band = (y0: number, y1: number, r: number, from: number, to: number, steps: number, colour: string, gloss: number) => {
    const low: P3[] = [], high: P3[] = []
    for (let i = 0; i <= steps; i++) {
      const u = from + ((to - from) * i) / steps
      const nose = colour === LENS || colour === FRAME ? 0.018 * Math.exp(-((u / 0.18) ** 2)) : 0
      low.push([Math.sin(u) * (0.1 + r), y0 + nose, cz + 0.008 + Math.cos(u) * (0.107 + r)])
      high.push([Math.sin(u) * (0.098 + r), y1, cz + 0.002 + Math.cos(u) * (0.107 + r)])
    }
    k.loft(colour, [low, high], { open: true, gloss, crease: 1.2 })
  }
  band(0.716, 0.806, 0.006, -1.12, 1.12, 10, FRAME, 0.1)
  band(0.727, 0.797, 0.011, -0.98, 0.98, 10, LENS, 1)
  band(0.75, 0.782, 0.0135, 1.05, Math.PI * 2 - 1.05, 12, '#1b1e22', 0)
}
const LENS = '#d07a35'
const FRAME = '#17191c'

function boot(k: ModelKit, x: number) {
  const ring = (y: number, w: number, heel: number, toe: number, q = 1.5) => oval(w, (toe - heel) / 2, y, 10, x, (toe + heel) / 2, q)
  k.loft('#e9ebee', [ring(-0.408, 0.046, 0.395, 0.665), ring(-0.385, 0.05, 0.392, 0.668), ring(-0.345, 0.049, 0.395, 0.62), ring(-0.31, 0.047, 0.4, 0.565), ring(-0.225, 0.056, 0.405, 0.56)], { gloss: 0.6, crease: 1, caps: 'end' })
  k.loft('#23272c', [ring(-0.42, 0.046, 0.39, 0.672), ring(-0.4, 0.049, 0.388, 0.674)], { crease: 0.6 })
  for (const [y, z] of [[-0.36, 0.615], [-0.325, 0.585], [-0.272, 0.562]] as const) k.box('#5b6269', [0.085, 0.012, 0.02], [x, y, z - 0.004], 0, { turn: [0.6, 0, 0], gloss: 0.5 })
}

/** A ski under the boot: waisted, tip turned up, with toe and heel pieces. */
function ski(k: ModelKit, x: number) {
  const mid = 0.53, y = -0.434
  // z from the boot's centre, half width, lift.
  const run: [number, number, number][] = [
    [-0.74, 0.034, 0.018], [-0.7, 0.05, 0.006], [-0.45, 0.044, 0], [0, 0.038, 0], [0.5, 0.045, 0],
    [0.68, 0.055, 0.008], [0.78, 0.052, 0.034], [0.86, 0.034, 0.082], [0.89, 0.012, 0.108],
  ]
  k.loft(WHITE, run.map(([z, w, lift]) => [[x - w, y + lift, mid + z], [x + w, y + lift, mid + z], [x + w, y + lift + 0.014, mid + z], [x - w, y + lift + 0.014, mid + z]] as P3[]), { caps: true, tint: 0.55, gloss: 0.55, crease: 0.5 })
  k.box('#22262b', [0.062, 0.035, 0.085], [x, y + 0.03, mid + 0.165], 0.012, { gloss: 0.3 })
  k.box('#22262b', [0.06, 0.05, 0.1], [x, y + 0.036, mid - 0.17], 0.014, { gloss: 0.3 })
}

/** Both arms, hanging from the shoulders at the origin: turned about X to rest on the lap or wave overhead. */
export function seatedArms(): THREE.BufferGeometry {
  const k = new ModelKit()
  for (const s of [-1, 1]) {
    k.pipe(WHITE, [[s * 0.17, 0.0, 0.0], [s * 0.235, -0.045, 0], [s * 0.27, -0.17, -0.02], [s * 0.275, -0.275, -0.015], [s * 0.245, -0.38, 0.03], [s * 0.21, -0.475, 0.075]],
      [0.06, 0.077, 0.068, 0.062, 0.057, 0.05], 9, 12, JACKET)
    k.bar('#25292e', [s * 0.216, -0.455, 0.066], [s * 0.203, -0.495, 0.085], 0.052, 0.05, 9)
    // Mitten and thumb.
    k.pipe('#30353b', [[s * 0.206, -0.485, 0.08], [s * 0.197, -0.54, 0.1], [s * 0.19, -0.59, 0.115]], [0.043, 0.052, 0.026], 8, 6, { crease: 1.2 })
    k.pipe('#30353b', [[s * 0.18, -0.505, 0.105], [s * 0.158, -0.545, 0.125]], [0.02, 0.016], 6, 2, { crease: 1.2 })
  }
  return k.build((_, normal) => 1 - 0.18 * THREE.MathUtils.clamp(-normal.y, 0, 1))
}

/** The same person from further off, arms on their lap: a tenth of the triangles. */
export function distantRider(): THREE.BufferGeometry {
  const k = new ModelKit()
  const n = 6
  k.loft(WHITE, [oval(0.2, 0.15, 0, n, 0, -0.05), oval(0.2, 0.15, 0.25, n, 0, -0.06), oval(0.225, 0.14, 0.46, n, 0, -0.07), oval(0.08, 0.08, 0.6, n, 0, -0.06)], JACKET)
  k.loft('#d9a184', [oval(0.06, 0.07, 0.6, n), oval(0.085, 0.09, 0.74, n)], { crease: 1.2 })
  k.loft('#fdfdfd', [oval(0.112, 0.128, 0.74, n, 0, -0.03), oval(0.095, 0.11, 0.83, n, 0, -0.025), oval(0.02, 0.02, 0.885, n, 0, -0.02)], { tint: 0.25, gloss: 0.7, crease: 1.2, caps: 'end' })
  k.box(LENS, [0.17, 0.07, 0.03], [0, 0.765, 0.095], 0, { gloss: 1 })
  for (const s of [-1, 1]) {
    const x = s * 0.105
    k.bar(WHITE, [s * 0.22, 0.48, -0.08], [s * 0.18, 0.17, 0.28], 0.066, 0.05, 4, { ...JACKET, open: true })
    k.bar(TROUSER, [x, 0.08, -0.06], [x * 1.05, 0.08, 0.42], 0.09, 0.078, 4, { tint: 0.5, open: true })
    k.bar(TROUSER, [x * 1.05, 0.1, 0.42], [x * 1.05, -0.26, 0.48], 0.078, 0.07, 4, { tint: 0.5, open: true })
    k.box('#e9ebee', [0.1, 0.16, 0.25], [x * 1.05, -0.34, 0.52])
    k.box(WHITE, [0.09, 0.02, 1.6], [x * 1.12, -0.43, 0.6], 0, { tint: 0.55 })
  }
  return k.build((_, normal) => 1 - 0.25 * THREE.MathUtils.clamp(-normal.y, 0, 1))
}

/**
 * Jackets take the instance colour. Trousers, helmet and skis are other
 * colours worked out from it, so a chair of four isn't four single-colour
 * figures and nothing extra is stored per rider.
 */
export function riderMaterial(): THREE.MeshStandardMaterial {
  const material = modelMaterial({ roughness: 0.92, polish: 0.22 })
  const base = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        vec3 kitColour(float pick) {
          if (pick < 0.2) return vec3(0.018, 0.02, 0.026);
          if (pick < 0.38) return vec3(0.33, 0.25, 0.15);
          if (pick < 0.54) return vec3(0.03, 0.055, 0.12);
          if (pick < 0.7) return vec3(0.62, 0.63, 0.62);
          if (pick < 0.85) return vec3(0.075, 0.1, 0.06);
          return vec3(0.13, 0.14, 0.155);
        }`)
      .replace('vColor.rgb = color * mix(vec3(1.0), instanceColor.rgb, surface.x);', `
        float who = dot(instanceColor.rgb, vec3(7.13, 11.7, 5.31));
        vec3 kit = instanceColor.rgb;
        if (surface.x < 0.9) {
          kit = surface.x < 0.1 ? vec3(1.0)
            : surface.x < 0.4 ? kitColour(fract(sin(who * 5.31) * 91.7))
            : surface.x < 0.52 ? kitColour(fract(sin(who * 12.99) * 43.7))
            : mix(instanceColor.rgb, vec3(fract(who * 2.3), fract(who * 5.1), fract(who * 8.7)), 0.55);
        }
        vColor.rgb = color * kit;`)
  }
  material.customProgramCacheKey = () => 'chair-rider'
  return material
}
