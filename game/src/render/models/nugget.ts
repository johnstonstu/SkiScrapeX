import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * A gold nugget about 0.8 m across: one closed, rough lump with hollows,
 * knuckles and broken facets. The sphere's corners are joined before they are moved, so the
 * surface can't come apart into loose triangles.
 */
export function nuggetGeometry(): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, 4)
  ball.deleteAttribute('uv')
  ball.deleteAttribute('normal')
  const g = mergeVertices(ball, 1e-4)
  ball.dispose()
  const p = g.getAttribute('position')
  const v = new THREE.Vector3()
  // Knuckles: smooth bumps and dents in fixed directions, each with its own reach.
  const lumps: [number, number, number, number, number][] = [
    [0.8, 0.3, 0.5, 0.3, 3.2], [-0.7, 0.45, 0.5, 0.26, 4.5], [0.2, 0.85, -0.4, 0.18, 4], [-0.5, -0.2, -0.8, 0.34, 3.4],
    [0.75, -0.3, -0.55, 0.24, 5], [0.1, -0.5, 0.85, 0.24, 5.5], [-0.95, -0.15, 0.1, 0.22, 6], [0.35, 0.6, 0.7, -0.26, 8],
    [-0.2, 0.75, 0.35, -0.2, 9], [0.95, 0.1, -0.1, -0.24, 9], [-0.6, 0.35, -0.5, -0.24, 8], [-0.25, 0.1, 0.95, -0.2, 10], [0.4, 0.1, -0.9, -0.2, 9],
  ]
  const dirs = lumps.map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize())
  const heights: number[] = []
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    let r = 0.78
    lumps.forEach(([, , , size, tight], k) => (r += size * Math.exp((v.dot(dirs[k]) - 1) * tight)))
    // Broken, crystalline skin: each corner stands a little proud or sunk, so the facets flash as it turns.
    r += 0.11 * (Math.abs((Math.sin(v.x * 127.1 + v.y * 311.7 + v.z * 74.7) * 43758.5453) % 1) - 0.5) + 0.05 * Math.sin(v.x * 9 + v.z * 5) * Math.sin(v.y * 8 + v.z * 7)
    heights.push(r)
    p.setXYZ(i, v.x * r * 0.45, v.y * r * 0.34, v.z * r * 0.4)
  }
  g.computeVertexNormals()
  // Hollows hold a deeper, redder gold; the worn high spots are pale.
  const colours = new Float32Array(p.count * 3)
  const deep = new THREE.Color('#c67a12'), pale = new THREE.Color('#ffe27a'), c = new THREE.Color()
  heights.forEach((r, i) => c.lerpColors(deep, pale, THREE.MathUtils.smoothstep(r, 0.74, 1.08)).toArray(colours, i * 3))
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return g
}
