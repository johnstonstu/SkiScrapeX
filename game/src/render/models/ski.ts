import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

/** Ski outline: [z, half width, height of the top sheet]. Tail at -0.87 m, tip at 0.96 m. */
const PROFILE: readonly [number, number, number][] = [
  [-0.87, 0.018, 0.066], [-0.865, 0.034, 0.062], [-0.845, 0.049, 0.048], [-0.81, 0.057, 0.031], [-0.75, 0.0595, 0.016],
  [-0.66, 0.059, 0.010], [-0.5, 0.0558, 0.0098], [-0.32, 0.052, 0.012], [-0.14, 0.0475, 0.0155], [0.04, 0.046, 0.0165],
  [0.22, 0.0482, 0.0145], [0.37, 0.052, 0.011], [0.52, 0.0575, 0.0095], [0.66, 0.0635, 0.011], [0.74, 0.0665, 0.0175],
  [0.8, 0.0672, 0.029], [0.85, 0.0645, 0.0445], [0.89, 0.058, 0.0625], [0.92, 0.0485, 0.079], [0.942, 0.0365, 0.0925], [0.955, 0.023, 0.1015], [0.96, 0.009, 0.105],
]

/**
 * One ski: a crowned top sheet with bevelled shoulders, sidewall, steel edge and
 * base, curving up to a round shovel and tail. Groups: 0 top sheet, 1 base
 * colour (tip and tail guards, base), 2 edge. UVs run tail to tip (v) and across (u).
 */
export function skiGeometry(): THREE.BufferGeometry {
  const position: number[] = [], uv: number[] = []
  const groups: number[][] = [[], [], []]
  const length = 0.96 + 0.87
  /** Across the ski: [share of the half width, drop below the top sheet (m)]. */
  const strips: { across: [number, number][]; group: 0 | 1 | 2 }[] = [
    { across: [[-0.88, 0.0008], [0, -0.0016], [0.88, 0.0008]], group: 0 },
    { across: [[0.88, 0.0008], [1, 0.006]], group: 0 },
    { across: [[1, 0.006], [1, 0.0145]], group: 1 },
    { across: [[1, 0.0145], [1.02, 0.0145], [1.02, 0.018]], group: 2 },
    { across: [[1.02, 0.018], [-1.02, 0.018]], group: 1 },
    { across: [[-1.02, 0.018], [-1.02, 0.0145], [-1, 0.0145]], group: 2 },
    { across: [[-1, 0.0145], [-1, 0.006]], group: 1 },
    { across: [[-1, 0.006], [-0.88, 0.0008]], group: 0 },
  ]
  for (const { across, group } of strips) {
    const start = position.length / 3
    for (const [z, half, y] of PROFILE) {
      for (const [share, drop] of across) {
        position.push(half * share, y - drop, z)
        uv.push(0.5 + share * 0.5, (z + 0.87) / length)
      }
    }
    const n = across.length
    for (let i = 0; i < PROFILE.length - 1; i++) {
      // The last stretch of the top at each end is a plain guard.
      const guard = group === 0 && (PROFILE[i][0] >= 0.915 || PROFILE[i + 1][0] <= -0.84)
      for (let k = 0; k < n - 1; k++) {
        const a = start + i * n + k, b = a + n
        groups[guard ? 1 : group].push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(groups.flat())
  let from = 0
  groups.forEach((list, material) => {
    geometry.addGroup(from, list.length, material)
    from += list.length
  })
  geometry.computeVertexNormals()
  return geometry
}

type Part = THREE.BufferGeometry
const block = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, pitch = 0, yaw = 0): Part =>
  new RoundedBoxGeometry(w, h, d, 2, r).rotateX(pitch).rotateY(yaw).translate(x, y, z)
const rod = (points: [number, number, number][], r: number, steps = 10): Part =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2), steps, r, 6)
const drum = (r: number, w: number, x: number, y: number, z: number): Part =>
  new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2).translate(x, y, z)

function joined(parts: Part[], material: THREE.Material) {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part))
  const mesh = new THREE.Mesh(mergeGeometries(flat)!, material)
  for (const part of new Set([...parts, ...flat])) part.dispose()
  return mesh
}

/** Alpine binding: riser plates, toe piece with its wings, heel piece with a lever, brake arms. */
export function skiBinding(mat: { trim: THREE.Material; skiBase: THREE.Material; buckle: THREE.Material; bootAccent: THREE.Material }): THREE.Group {
  const binding = new THREE.Group()
  binding.name = 'ski-binding'
  const plates = joined([
    block(0.076, 0.022, 0.17, 0.006, 0, 0.026, 0.125),
    block(0.076, 0.022, 0.19, 0.006, 0, 0.026, -0.13),
    // Anti-friction pad under the toe, and the heel rest.
    block(0.06, 0.018, 0.05, 0.005, 0, 0.044, 0.12),
    block(0.064, 0.018, 0.05, 0.005, 0, 0.044, -0.1),
  ], mat.trim)
  const housings = joined([
    // Toe: a wedge that rises to the clamp, and a wing either side of the boot.
    block(0.066, 0.03, 0.075, 0.01, 0, 0.05, 0.222, 0.12),
    block(0.05, 0.034, 0.036, 0.01, 0, 0.074, 0.205, -0.2),
    block(0.018, 0.026, 0.05, 0.007, 0.041, 0.074, 0.177, 0, -0.5),
    block(0.018, 0.026, 0.05, 0.007, -0.041, 0.074, 0.177, 0, 0.5),
    // Heel: a tower on its track, with the cup that closes over the boot's heel lug.
    block(0.058, 0.044, 0.07, 0.012, 0, 0.056, -0.196),
    block(0.066, 0.034, 0.034, 0.011, 0, 0.087, -0.163, 0.25),
  ], mat.skiBase)
  const levers = joined([
    block(0.036, 0.012, 0.075, 0.005, 0, 0.101, -0.205, -0.42),
    block(0.024, 0.009, 0.03, 0.004, 0, 0.069, 0.251, 0.55),
  ], mat.bootAccent)
  const steel = joined([
    drum(0.007, 0.078, 0, 0.056, -0.2),
    drum(0.006, 0.07, 0, 0.056, 0.212),
    // Brake arms, folded up beside the boot.
    ...[-1, 1].map((s) => rod([[s * 0.034, 0.036, -0.06], [s * 0.056, 0.036, -0.075], [s * 0.057, 0.044, -0.14], [s * 0.057, 0.056, -0.21]], 0.0032)),
  ], mat.buckle)
  const feet = joined([-1, 1].map((s) => block(0.011, 0.017, 0.042, 0.004, s * 0.057, 0.058, -0.222, 0.2)), mat.trim)
  binding.add(plates, housings, levers, steel, feet)
  return binding
}
