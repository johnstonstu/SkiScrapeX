import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/*
 * The rider's neck warmer, pulled up over the nose.
 *
 * rider.glb's face has a bare nose standing out through the neck warmer, with a
 * ring of skin painted on the fabric round it. This lays a piece of the same
 * fabric over both: it rises out of the neck warmer below the cheeks, runs over
 * the bridge of the nose and tucks in under the goggles. It belongs to the
 * face's own mesh, so the head moves it and it takes the neck warmer's colour.
 */

const COLUMNS = 14
const ROWS = 9
/** How far round the face the fabric reaches each side, radians from straight ahead. */
const REACH = 0.8

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b)

/** Front of the face `y` metres above the head joint: half width and depth of the neck warmer or the skull, whichever is outside. */
function face(y: number): [number, number] {
  const wrap = y < 0.07 ? 0.084 + ((y - 0.04) / 0.03) * 0.011 : y < 0.095 ? 0.095 + ((y - 0.07) / 0.025) * 0.005 : 0.1 - Math.max(0, y - 0.095) * 0.46
  const chin = 0.012 * (1 - smooth(0.07, 0.11, y))
  const skull = Math.sqrt(Math.max(0, 1 - ((y - 0.135) / 0.1134) ** 2))
  const warmer = y < 0.11 ? wrap : 0
  return [Math.max(warmer * 0.97, skull * 0.0966), Math.max(warmer * 1.04 + (y < 0.11 ? chin : 0), skull * 0.105)]
}

/** The fabric over the nose, in rig space, for a head joint at height `headY`. */
export function noseCover(headY: number, headBone: number): THREE.BufferGeometry {
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let row = 0; row <= ROWS; row++) {
    for (let column = 0; column <= COLUMNS; column++) {
      const across = (column / COLUMNS) * 2 - 1
      const angle = across * REACH
      const middle = Math.exp(-((across / 0.36) ** 2))
      const top = 0.103 + 0.039 * middle
      // The last row turns in to the skin, so the edge has thickness and no gap behind it.
      const lip = row === ROWS
      const up = Math.min(1, row / (ROWS - 1))
      const y = 0.058 + (top - 0.058) * up
      const [halfWidth, depth] = face(y)
      // Its sides and foot start just inside the neck warmer, so it grows out of it without an edge.
      const proud = lip ? -0.006 : -0.004 + 0.0075 * smooth(0, 0.45, up) * (1 - smooth(0.55, 1, Math.abs(across)))
      const x = Math.sin(angle) * (halfWidth + proud)
      const nose = 0.0165 * Math.exp(-((x / 0.019) ** 2)) * smooth(0.068, 0.104, y) * (1 - 0.45 * smooth(0.118, 0.143, y))
      position.push(x, headY + y, Math.cos(angle) * (depth + proud) + (lip ? nose * 0.3 : nose))
      // A plain patch of the neck warmer's knit in the face's texture (px of 512), at its own scale.
      uv.push((185 + across * 58) / 512, (305 - (up - 0.5) * 62) / 512)
      if (row < ROWS && column < COLUMNS) {
        const a = row * (COLUMNS + 1) + column
        const b = a + COLUMNS + 1
        index.push(a, a + 1, b + 1, a, b + 1, b)
      }
    }
  }
  const count = position.length / 3
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  // The knit's direction for the normal map: across the face, square to each normal.
  const normal = geometry.getAttribute('normal')
  const tangent: number[] = []
  const n = new THREE.Vector3()
  const t = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    n.fromBufferAttribute(normal, i)
    t.set(1, 0, 0).addScaledVector(n, -n.x).normalize()
    tangent.push(t.x, t.y, t.z, 1)
  }
  geometry.setAttribute('tangent', new THREE.Float32BufferAttribute(tangent, 4))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : headBone)), 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4))
  return geometry
}

/** The face from rider.glb with the neck warmer over its nose. */
export function coverNose(face: THREE.BufferGeometry, headY: number, headBone: number): THREE.BufferGeometry {
  const cover = noseCover(headY, headBone)
  const plain = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(cover.attributes)) {
    const from = face.getAttribute(name)
    if (!from) {
      cover.deleteAttribute(name)
      continue
    }
    // The file packs these into small integers; unpack them so the two can join.
    const values: number[] = []
    for (let i = 0; i < from.count; i++) for (let c = 0; c < from.itemSize; c++) values.push(from.getComponent(i, c))
    plain.setAttribute(name, name === 'skinIndex' ? new THREE.Uint16BufferAttribute(values, attribute.itemSize) : new THREE.Float32BufferAttribute(values, attribute.itemSize))
  }
  plain.setIndex(Array.from(face.index!.array))
  const joined = mergeGeometries([plain, cover])
  plain.dispose()
  cover.dispose()
  return joined ?? face
}
