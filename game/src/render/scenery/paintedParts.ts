import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Combine pieces that move together and differ only in paint. Takes ownership
 * of the source geometries. Colours stay in the same linear space as materials. */
export function paintedParts(parts: [THREE.BufferGeometry, number][]) {
  const geometries = parts.map(([geometry, paint]) => {
    const color = new THREE.Color(paint)
    const data = new Float32Array(geometry.getAttribute('position').count * 3)
    for (let i = 0; i < data.length; i += 3) color.toArray(data, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(data, 3))
    return geometry
  })
  const merged = mergeGeometries(geometries)
  for (const geometry of geometries) geometry.dispose()
  if (!merged) throw new Error('Incompatible summit geometry in paintedParts')
  return merged
}
