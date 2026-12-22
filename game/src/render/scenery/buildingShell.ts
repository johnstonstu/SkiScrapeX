import * as THREE from 'three'
import type { Point2 } from '../../world/resort'

/**
 * Indexed triangle soup carrying the building-shader attributes
 * (buildingShader.ts), shared by the building shells and the props drawn into
 * the same cluster meshes.
 */
export type V3 = THREE.Vector3
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export type Attr4 = [number, number, number, number]
export const PLAIN: { face: Attr4; build: Attr4 } = { face: [0, 0, 0, -1], build: [0, 0, 0, 0] }
export const NO_WALL: Attr4 = [0, 0, 0, 0]
/** Shader face kinds (buildingShader.ts). */
export const KIND = { plain: 0, wall: 1, gable: 2, railing: 3, stone: 4, glow: 5, logs: 6 } as const
/** Faces whose pattern needs u along the face and v up. */
const PATTERNED = new Set<number>([KIND.stone, KIND.logs])

/** Indexed triangle soup with the wall-shader attributes. */
export class Shell {
  readonly vents: V3[] = []
  positions: number[] = []
  normals: number[] = []
  colors: number[] = []
  wall: number[] = []
  face: number[] = []
  build: number[] = []
  indices: number[] = []

  private vertex(p: V3, n: V3, c: THREE.Color, wall: Attr4, face: Attr4, build: Attr4): number {
    this.positions.push(p.x, p.y, p.z)
    this.normals.push(n.x, n.y, n.z)
    this.colors.push(c.r, c.g, c.b)
    this.wall.push(...wall)
    this.face.push(...face)
    this.build.push(...build)
    return this.positions.length / 3 - 1
  }

  /**
   * A flat polygon (3 or 4 corners in order) facing `out` (its winding is
   * flipped when the computed normal points away from it).
   */
  poly(points: V3[], color: THREE.Color, out: V3 | null, attr = PLAIN, walls: Attr4[] | null = null) {
    const [a, b, c] = points
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(points[points.length - 1], a))
    if (n.lengthSq() < 1e-12) n.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a))
    if (n.lengthSq() < 1e-12) return
    n.normalize()
    let order = points.map((_, i) => i)
    if (out && n.dot(out) < 0) {
      n.negate()
      order = order.reverse()
    }
    const ids = order.map((i) => this.vertex(points[i], n, color, walls?.[i] ?? NO_WALL, attr.face, attr.build))
    this.indices.push(ids[0], ids[1], ids[2])
    if (ids.length === 4) this.indices.push(ids[0], ids[2], ids[3])
  }

  /** A polygon with its own per-vertex normals (smooth icicles and snow lips). */
  smooth(points: V3[], normals: V3[], color: THREE.Color, triangles: number[]) {
    const ids = points.map((p, i) => this.vertex(p, normals[i], color, NO_WALL, PLAIN.face, PLAIN.build))
    for (const t of triangles) this.indices.push(ids[t])
  }

  /** A box from its eight corners' centre frame: centre, half sizes, yaw axis. */
  box(centre: V3, half: V3, axis: Point2, color: THREE.Color, topColor = color, attr = PLAIN, skipBottom = true) {
    const ux = axis[0], uz = axis[1]
    const sx = -uz, sz = ux
    const corner = (a: number, b: number, c: number) =>
      v3(centre.x + ux * half.x * a + sx * half.z * c, centre.y + half.y * b, centre.z + uz * half.x * a + sz * half.z * c)
    const faces: [number[][], V3, THREE.Color][] = [
      [[[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]], v3(ux, 0, uz), color],
      [[[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]], v3(-ux, 0, -uz), color],
      [[[-1, -1, 1], [-1, 1, 1], [1, 1, 1], [1, -1, 1]], v3(sx, 0, sz), color],
      [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], v3(-sx, 0, -sz), color],
      [[[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], v3(0, 1, 0), topColor],
    ]
    if (!skipBottom) faces.push([[[-1, -1, -1], [-1, -1, 1], [1, -1, 1], [1, -1, -1]], v3(0, -1, 0), color])
    for (const [corners, out, c] of faces) {
      const pts = corners.map(([a, b, cc]) => corner(a, b, cc))
      this.poly(pts, c, out, attr, PATTERNED.has(attr.face[0]) ? faceCoords(pts, out, centre.y - half.y) : null)
    }
  }

  /**
   * A box on any three unit axes (`axes[1]` is the box's up), half sizes along
   * each. No bottom face unless asked: props stand on snow.
   */
  obox(centre: V3, axes: [V3, V3, V3], half: [number, number, number], color: THREE.Color, topColor = color, attr = PLAIN, bottom = false) {
    const [ax, ay, az] = axes
    const corner = (a: number, b: number, c: number) =>
      centre.clone().addScaledVector(ax, half[0] * a).addScaledVector(ay, half[1] * b).addScaledVector(az, half[2] * c)
    const faces: [number[][], V3, THREE.Color][] = [
      [[[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]], ax, color],
      [[[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]], ax.clone().negate(), color],
      [[[-1, -1, 1], [-1, 1, 1], [1, 1, 1], [1, -1, 1]], az, color],
      [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], az.clone().negate(), color],
      [[[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], ay, topColor],
    ]
    if (bottom) faces.push([[[-1, -1, -1], [-1, -1, 1], [1, -1, 1], [1, -1, -1]], ay.clone().negate(), color])
    for (const [corners, out, c] of faces) this.poly(corners.map(([a, b, cc]) => corner(a, b, cc)), c, out, attr)
  }

  /** A closed cylinder from `a` to `b`, `sides` facets, flat ends. */
  cylinder(a: V3, b: V3, radius: number, sides: number, color: THREE.Color, endColor = color) {
    const axis = new THREE.Vector3().subVectors(b, a).normalize()
    const helper = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
    const e1 = new THREE.Vector3().crossVectors(axis, helper).normalize()
    const e2 = new THREE.Vector3().crossVectors(axis, e1)
    const ring = (centre: V3) =>
      Array.from({ length: sides }, (_, k) => {
        const t = (k / sides) * Math.PI * 2
        return centre.clone().addScaledVector(e1, Math.cos(t) * radius).addScaledVector(e2, Math.sin(t) * radius)
      })
    const ra = ring(a), rb = ring(b)
    for (let k = 0; k < sides; k++) {
      const j = (k + 1) % sides
      const mid = new THREE.Vector3().addVectors(ra[k], ra[j]).multiplyScalar(0.5).sub(a)
      this.poly([ra[k], ra[j], rb[j], rb[k]], color, mid)
    }
    for (let k = 1; k < sides - 1; k++) {
      this.poly([ra[0], ra[k], ra[k + 1]], endColor, axis.clone().negate())
      this.poly([rb[0], rb[k], rb[k + 1]], endColor, axis)
    }
  }

  /** A low-poly sphere: `rings` bands of `sides` facets, smooth normals. */
  sphere(centre: V3, radius: number, color: THREE.Color, sides = 8, rings = 5) {
    const point = (ring: number, side: number) => {
      const phi = (ring / rings) * Math.PI
      const theta = (side / sides) * Math.PI * 2
      return v3(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta))
    }
    const at = (n: V3) => centre.clone().addScaledVector(n, radius)
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < sides; k++) {
        const n = [point(r, k), point(r, k + 1), point(r + 1, k + 1), point(r + 1, k)]
        if (r === 0) this.smooth([n[0], n[3], n[2]].map(at), [n[0], n[3], n[2]], color, [0, 2, 1])
        else if (r === rings - 1) this.smooth([n[0], n[1], n[3]].map(at), [n[0], n[1], n[3]], color, [0, 1, 2])
        else this.smooth(n.map(at), n, color, [0, 1, 2, 0, 2, 3])
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('aWall', new THREE.Float32BufferAttribute(this.wall, 4))
    geometry.setAttribute('aFace', new THREE.Float32BufferAttribute(this.face, 4))
    geometry.setAttribute('aBuild', new THREE.Float32BufferAttribute(this.build, 4))
    const big = this.positions.length / 3 > 65535
    geometry.setIndex(big ? new THREE.Uint32BufferAttribute(this.indices, 1) : new THREE.Uint16BufferAttribute(this.indices, 1))
    // A cell can hold only a hero model's props: its far mesh is then empty (and left out of the scene).
    if (this.positions.length) {
      geometry.computeBoundingSphere()
      geometry.computeBoundingBox()
    } else {
      geometry.boundingSphere = new THREE.Sphere()
      geometry.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3())
    }
    return geometry
  }
}

/**
 * Pattern coordinates for a box face: u metres across the face horizontally,
 * v metres up from the box's bottom (`floor`). Top faces run u along their
 * first edge.
 */
function faceCoords(points: V3[], out: V3, floor: number): Attr4[] {
  const tangent = Math.abs(out.y) > 0.9 ? new THREE.Vector3().subVectors(points[1], points[0]).normalize() : new THREE.Vector3(-out.z, 0, out.x).normalize()
  const along = points.map((p) => p.dot(tangent))
  const min = Math.min(...along)
  const span = Math.max(...along) - min
  return points.map((p, i): Attr4 => [along[i] - min, p.y - floor, span, -9])
}

