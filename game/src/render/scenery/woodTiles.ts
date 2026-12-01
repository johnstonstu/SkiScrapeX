/**
 * Repeating wood tiles from the asset library (resort-race-01, made into
 * 512 px game copies by tools/assets/game_textures.py): weathered silver cedar
 * siding. Each loads once and is shared.
 */
import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'

export const WOOD_TILES = {
  /** Four horizontal siding boards per tile, about 19 cm each. */
  silverCedar: { file: 'textures/wood/silver-cedar.webp', metres: 0.76 },
} as const

const loads = new Map<string, Promise<THREE.Texture | null>>()

export function loadWoodTile(file: string): Promise<THREE.Texture | null> {
  let pending = loads.get(file)
  if (!pending) {
    pending = new THREE.TextureLoader()
      .loadAsync(`${import.meta.env.BASE_URL}${file}`)
      .then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        applyTextureBudget(texture)
        return texture
      })
      .catch((error: unknown) => {
        loads.delete(file)
        console.warn(`Wood tile ${file} failed to load; keeping the plain colour.`, error)
        return null
      })
    loads.set(file, pending)
  }
  return pending
}

/**
 * Box-project tile coordinates (metres / `metres`) onto a mesh by its local
 * normals: walls get u along the wall and v up, so siding boards run level.
 * The geometry is cloned first; the caller disposes the returned copy.
 */
export function projectTileUVs(mesh: THREE.Mesh, metres: number): THREE.BufferGeometry {
  const geometry = mesh.geometry.clone()
  const p = geometry.getAttribute('position')
  const n = geometry.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]
    uv[i * 2] = u / metres
    uv[i * 2 + 1] = v / metres
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  mesh.geometry = geometry
  return geometry
}

/**
 * Clad every mesh under `root` whose material is named `materialName` with a
 * wood tile: a cloned material (white until the tile arrives, then the tile)
 * and box-projected UVs. Returns what the caller must dispose.
 */
export function cladWith(root: THREE.Object3D, materialName: string, tile: { file: string; metres: number }): { dispose(): void }[] {
  const owned: { dispose(): void }[] = []
  const meshes: THREE.Mesh[] = []
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.isMesh && !Array.isArray(mesh.material) && mesh.material.name === materialName) meshes.push(mesh)
  })
  if (!meshes.length) return owned
  const source = meshes[0].material as THREE.MeshStandardMaterial
  const clad = source.clone()
  clad.name = `${materialName}_clad`
  // mergeStatic keeps the tile coordinates of meshes in this material.
  clad.userData.keepUV = true
  owned.push(clad)
  for (const mesh of meshes) {
    owned.push(projectTileUVs(mesh, tile.metres))
    mesh.material = clad
  }
  void loadWoodTile(tile.file).then((texture) => {
    if (!texture) return
    clad.map = texture
    clad.color.set(0xffffff)
    clad.needsUpdate = true
  })
  return owned
}
