import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

type Ring = [height: number, halfWidth: number, heel: number, toe: number]
type BootMaterials = {
  boot: THREE.Material
  bootAccent: THREE.Material
  boardBoot: THREE.Material
  trim: THREE.Material
  buckle: THREE.Material
  strap: THREE.Material
}

/** Horizontal outlines from the sole upward, with an asymmetric toe and heel. */
function bootShell(rings: Ring[]): THREE.BufferGeometry {
  const sides = 16
  const positions: number[] = []
  const indices: number[] = []
  for (const [y, width, heel, toe] of rings) {
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * Math.PI / sides
      const front = Math.cos(a)
      const z = (heel + toe) / 2 + front * (toe - heel) / 2
      positions.push(Math.sin(a) * width * (0.94 + front * 0.12), y, z)
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < sides; i++) {
      const a = ring * sides + i
      const b = ring * sides + (i + 1) % sides
      indices.push(a, b, a + sides, b, b + sides, a + sides)
    }
  }
  for (let i = 1; i < sides - 1; i++) {
    const top = (rings.length - 1) * sides
    indices.push(0, i + 1, i, top, top + i, top + i + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function detail(w: number, h: number, d: number, radius: number, x: number, y: number, z: number, pitch = 0) {
  const geometry = new RoundedBoxGeometry(w, h, d, 1, radius)
  return geometry.rotateX(pitch).translate(x, y, z)
}

function details(material: THREE.Material, parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return new THREE.Mesh(geometry, material)
}

/** A buckle strap lying round the front of the shell. */
function buckleStrap(y: number, toe: number, halfWidth: number, halfHeight: number, rise: number) {
  const positions: number[] = [], indices: number[] = []
  const steps = 10
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps - 0.5) * 2.7
    const wrap = 1 - Math.cos(angle)
    const x = Math.sin(angle) * halfWidth, z = toe - wrap * halfWidth * 1.15, h = y - wrap * rise
    const slope = halfHeight * 0.55
    positions.push(x, h - halfHeight, z + slope, x, h + halfHeight, z - slope)
    if (i) indices.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Four-buckle alpine boot: lugged sole, lower shell, a cuff hinged over it at the
 * ankle, a dark tongue up the front, and buckles that close on the outside.
 */
export function makeSkiBoot(mat: BootMaterials, side: number): THREE.Group {
  const boot = new THREE.Group()
  boot.name = 'ski-boot'
  const sole = new THREE.Mesh(bootShell([
    [0.052, 0.045, -0.131, 0.166], [0.057, 0.055, -0.138, 0.178], [0.072, 0.056, -0.139, 0.179], [0.078, 0.053, -0.134, 0.174],
  ]), mat.trim)
  const shell = new THREE.Mesh(bootShell([
    [0.072, 0.05, -0.126, 0.166], [0.08, 0.055, -0.131, 0.172], [0.1, 0.0565, -0.132, 0.171],
    [0.122, 0.0555, -0.13, 0.158], [0.142, 0.052, -0.124, 0.137], [0.164, 0.0475, -0.115, 0.108],
    [0.19, 0.0465, -0.106, 0.082], [0.222, 0.05, -0.1, 0.067], [0.26, 0.052, -0.09, 0.07],
  ]), mat.boot)
  // The cuff stands proud of the shell and steps out over it at the bottom edge.
  const cuff = new THREE.Mesh(bootShell([
    [0.188, 0.0475, -0.107, 0.074], [0.191, 0.0535, -0.113, 0.083], [0.2, 0.0545, -0.114, 0.084],
    [0.235, 0.0575, -0.109, 0.08], [0.275, 0.0605, -0.1, 0.087], [0.305, 0.0605, -0.085, 0.093], [0.318, 0.0555, -0.076, 0.089],
  ]), mat.boot)
  const dark = details(mat.bootAccent, [
    // Tongue, showing between the shell halves and above the cuff.
    detail(0.044, 0.01, 0.07, 0.004, 0, 0.154, 0.117, 0.66),
    detail(0.058, 0.15, 0.02, 0.008, 0, 0.262, 0.082, 0.12),
    // Spoiler up the back, hinge caps at the ankle.
    detail(0.05, 0.085, 0.014, 0.006, 0, 0.268, -0.0985, 0.3),
    ...[-1, 1].map((s) => new THREE.CylinderGeometry(0.013, 0.013, 0.012, 12).rotateZ(Math.PI / 2).translate(s * 0.053, 0.196, -0.03)),
  ].map((part) => (part.index ? part.toNonIndexed() : part)))
  const straps = details(mat.buckle, [
    buckleStrap(0.131, 0.158, 0.0585, 0.0055, 0.004),
    buckleStrap(0.163, 0.119, 0.0515, 0.0055, 0.006),
    buckleStrap(0.226, 0.09, 0.0595, 0.006, 0.002),
    buckleStrap(0.268, 0.096, 0.063, 0.006, 0.002),
  ])
  // Levers on the outside of each strap.
  const levers = details(mat.buckle, [
    [0.05, 0.129, 0.122, -0.1], [0.046, 0.158, 0.09, -0.15], [0.0565, 0.225, 0.045, 0], [0.0595, 0.267, 0.05, 0],
  ].map(([x, y, z, pitch]) => detail(0.012, 0.017, 0.04, 0.005, side * x, y, z, pitch)))
  boot.add(sole, shell, cuff, dark, straps, levers)
  return boot
}

export function makeBoardBoot(mat: BootMaterials): THREE.Group {
  const boot = new THREE.Group()
  boot.name = 'snowboard-boot'
  const sole = new THREE.Mesh(bootShell([
    [0.015, 0.047, -0.115, 0.145], [0.025, 0.057, -0.125, 0.16], [0.044, 0.058, -0.123, 0.157],
  ]), mat.trim)
  const upper = new THREE.Mesh(bootShell([
    [0.035, 0.055, -0.12, 0.154], [0.057, 0.06, -0.122, 0.155],
    [0.092, 0.057, -0.119, 0.146], [0.124, 0.051, -0.111, 0.116],
    [0.16, 0.05, -0.104, 0.076], [0.202, 0.057, -0.095, 0.063],
    [0.254, 0.057, -0.078, 0.064], [0.284, 0.053, -0.062, 0.062],
  ]), mat.boardBoot)
  const frame = details(mat.trim, [
    detail(0.119, 0.016, 0.22, 0.007, 0, 0.002, 0.002),
    detail(0.092, 0.117, 0.022, 0.01, 0, 0.078, -0.12, -0.22),
    detail(0.013, 0.037, 0.105, 0.006, -0.056, 0.031, -0.06),
    detail(0.013, 0.037, 0.105, 0.006, 0.056, 0.031, -0.06),
  ])
  const straps = details(mat.bootAccent, [
    bindingStrap(0.088, 0.144, 0.055, 0.012),
    bindingStrap(0.144, 0.095, 0.052, 0.018),
  ])
  const ratchets = details(mat.strap, [
    detail(0.014, 0.018, 0.027, 0.006, 0.055, 0.078, 0.085, -0.2),
    detail(0.017, 0.022, 0.031, 0.006, 0.053, 0.132, 0.053, -0.24),
  ])
  boot.add(sole, upper, frame, straps, ratchets)
  return boot
}

/** Straps follow the boot across the instep and curl down at the sides. */
function bindingStrap(y: number, toe: number, halfWidth: number, halfHeight: number) {
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= 8; i++) {
    const angle = (i - 4) * 0.34
    const wrap = 1 - Math.cos(angle)
    const x = Math.sin(angle) * halfWidth
    const z = toe + 0.008 - wrap * 0.065
    const height = y - wrap * 0.029
    positions.push(x, height - halfHeight, z + 0.011, x, height + halfHeight, z - 0.011)
    if (i > 0) {
      const a = (i - 1) * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
