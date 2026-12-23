import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Bake every plain, static mesh under `root` into one mesh per material
 * (world transforms applied relative to `root`). Instanced meshes, lines,
 * sprites and anything named in `keep` stay as they are. Cuts draw calls for
 * scenery built from many small parts (lift towers, the hut, park features).
 */
export function mergeStatic(root: THREE.Object3D, keep: (object: THREE.Object3D) => boolean = () => false): number {
  root.updateMatrixWorld(true)
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const byMaterial = new Map<THREE.Material, { parts: THREE.BufferGeometry[]; cast: boolean; receive: boolean }>()
  const victims: THREE.Mesh[] = []
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || keep(object)) return
    if (Array.isArray(object.material) || !object.visible) return
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone()
    // Textured parts (a material marked keepUV, e.g. woodTiles.ts cladding) keep their tile coordinates.
    const keepUV = Boolean(object.material.userData.keepUV)
    // Models with painted vertices (models/modelKit.ts) keep their colours and gloss.
    const painted = 'vertexColors' in object.material && Boolean(object.material.vertexColors)
    const wanted = (name: string) => name === 'position' || name === 'normal' || (keepUV && name === 'uv') || (painted && (name === 'color' || name === 'surface'))
    for (const name of Object.keys(geometry.attributes)) if (!wanted(name)) geometry.deleteAttribute(name)
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
    const place = new THREE.Matrix4().multiplyMatrices(toRoot, object.matrixWorld)
    geometry.applyMatrix4(place)
    // A mirrored part comes out with its triangles facing inward: turn them back.
    if (place.determinant() < 0) turnOver(geometry)
    const entry = byMaterial.get(object.material) ?? { parts: [], cast: false, receive: false }
    entry.parts.push(geometry)
    entry.cast ||= object.castShadow
    entry.receive ||= object.receiveShadow
    byMaterial.set(object.material, entry)
    victims.push(object)
  })
  if (victims.length < 2) return 0
  for (const mesh of victims) {
    mesh.removeFromParent()
    mesh.geometry.dispose()
  }
  for (const [material, entry] of byMaterial) {
    const merged = mergeGeometries(entry.parts)
    for (const part of entry.parts) part.dispose()
    if (!merged) continue
    const mesh = new THREE.Mesh(merged, material)
    mesh.castShadow = entry.cast
    mesh.receiveShadow = entry.receive
    mesh.name = `${root.name || 'merged'}-static`
    root.add(mesh)
  }
  return victims.length - byMaterial.size
}

/** Reverse the winding of every triangle in a non-indexed geometry. */
function turnOver(geometry: THREE.BufferGeometry) {
  for (const attribute of Object.values(geometry.attributes) as THREE.BufferAttribute[]) {
    const { array, itemSize } = attribute
    for (let i = 0; i < array.length; i += itemSize * 3) {
      for (let k = 0; k < itemSize; k++) {
        const b = array[i + itemSize + k]
        array[i + itemSize + k] = array[i + itemSize * 2 + k]
        array[i + itemSize * 2 + k] = b
      }
    }
  }
}
