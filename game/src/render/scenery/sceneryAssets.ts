/**
 * Hand-modelled scenery from public/models/scenery/*.glb (built by
 * tools/blender/build_buildings.py). Each GLB holds named assets: an
 * empty per asset with its meshes (one per material) as children.
 *
 * Loaded before the stage is built so views can use the models directly; if a
 * file fails to load the views keep their code-built versions.
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { finishInn } from '../models/innDetail'

export type AssetSet = Map<string, THREE.Object3D>

export interface SceneryAssets {
  buildings: AssetSet | null
}

/** Blender's lodge panes are flat-shaded boxes, each with its own 24 vertices.
 * Bake a stable room colour once so lit rooms stay put when the camera moves. */
export function lodgeGlass(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial) {
  const pos = geometry.getAttribute('position')
  if (!pos.count || pos.count % 24 !== 0) return
  const colors = new Float32Array(pos.count * 3)
  const point = new THREE.Vector3()
  const bounds = new THREE.Box3()
  const color = new THREE.Color()
  for (let start = 0; start < pos.count; start += 24) {
    bounds.makeEmpty()
    for (let i = start; i < start + 24; i++) bounds.expandByPoint(point.fromBufferAttribute(pos, i))
    const height = bounds.max.y - bounds.min.y
    if (height < 0.1 || height > 3 || bounds.max.x - bounds.min.x > 3 || bounds.max.z - bounds.min.z > 3) return
    const lit = Math.sin(bounds.min.x * 23 + bounds.min.z * 17 + bounds.min.y * 3) > 0.5
    for (let i = start; i < start + 24; i++) {
      const top = pos.getY(i) > bounds.min.y + height * 0.5
      color.setHex(lit ? (top ? 0xffcb85 : 0xb75b26) : (top ? 0x607f99 : 0x1d2c3e)).toArray(colors, i * 3)
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  material.vertexColors = true
  material.color.setHex(0xffffff)
  material.roughness = 0.43
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.42;')
  }
}

async function loadSet(file: string): Promise<AssetSet | null> {
  const url = `${import.meta.env.BASE_URL}models/scenery/${file}`
  try {
    const gltf = await new GLTFLoader().loadAsync(url)
    const set: AssetSet = new Map()
    for (const child of gltf.scene.children) set.set(child.name, child)
    // Hut and cabin windows: the exported glass is shiny enough to mirror the bright sky and
    // read the same grey as the wall round it. Dull and dark, it reads as a window.
    gltf.scene.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (file === 'buildings.glb' && material?.name === 'glass.001') {
        lodgeGlass((object as THREE.Mesh).geometry, material)
      }
      if (file === 'buildings.glb' && material?.name === 'glass_warm') material.emissiveIntensity = 0.48
      if (material?.name !== 'window') return
      material.color.set(0x141c24)
      material.metalness = 0
      material.roughness = 0.45
    })
    const inn = set.get('apex_inn')
    if (inn) finishInn(inn)
    return set
  } catch (error) {
    console.error(`Scenery model ${url} failed to load; keeping the code-built versions.`, error)
    return null
  }
}

/** Every scenery GLB, fetched in parallel. Never rejects: missing sets are null. */
export async function loadSceneryAssets(): Promise<SceneryAssets> {
  return { buildings: await loadSet('buildings.glb') }
}

/** A placed copy of an asset; meshes keep their own materials (shared with other copies). */
export function placeAsset(set: AssetSet, name: string): THREE.Object3D | null {
  const asset = set.get(name)
  if (!asset) return null
  const copy = asset.clone(true)
  copy.position.set(0, 0, 0)
  copy.rotation.set(0, 0, 0)
  copy.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) object.castShadow = true
  })
  return copy
}

/**
 * An asset as one geometry with a group per material, for instancing. Child
 * transforms are baked in, relative to the asset's origin.
 */
export function mergedAsset(set: AssetSet, name: string): { geometry: THREE.BufferGeometry; materials: THREE.Material[] } | null {
  const asset = set.get(name)
  if (!asset) return null
  asset.updateMatrixWorld(true)
  const toAsset = new THREE.Matrix4().copy(asset.matrixWorld).invert()
  const parts: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  asset.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    const geometry = mesh.geometry.clone()
    for (const key of Object.keys(geometry.attributes)) if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key)
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toAsset, mesh.matrixWorld))
    parts.push(geometry.index ? geometry.toNonIndexed() : geometry)
    materials.push(mesh.material as THREE.Material)
  })
  if (!parts.length) return null
  const geometry = mergeGeometries(parts, true)
  for (const part of parts) part.dispose()
  if (!geometry) throw new Error(`Scenery asset ${name} has parts that cannot be merged`)
  return { geometry, materials }
}

/** Meshes of a placed asset whose own name or an ancestor's starts with `prefix`. */
export function partsNamed(object: THREE.Object3D, prefix: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  object.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return
    for (let node: THREE.Object3D | null = child; node && node !== object.parent; node = node.parent) {
      if (node.name.startsWith(prefix)) {
        out.push(child as THREE.Mesh)
        return
      }
    }
  })
  return out
}
