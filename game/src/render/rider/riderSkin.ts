/**
 * The skinned rider body from public/models/rider.glb (built by
 * tools/blender/build_rider.py). Each garment is one skinned mesh whose
 * weights name the rig's joints; it is bound to the rider's own bones, so the
 * procedural animation in skierView.ts drives it unchanged.
 *
 * Garment colours come from three slots (base, accent, trim) picked per texel
 * by the baked mask: R = accent, G = trim, B = ambient occlusion.
 *
 * The GLB holds only geometry (meshopt-compressed by scripts/pack-rider.mjs).
 * Each garment's mask and normal map are separate JPEGs under models/rider/,
 * fetched the first time a rider wears that garment, so the first download is
 * the default outfit rather than every style in the wardrobe.
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { applyTextureBudget } from '../textureBudget'
import { createGarmentMaterial, createRiderWeather, type GarmentSurface, type RiderWeather } from './garmentMaterial'
import { coverNose } from './noseCover'
import { buildPackStraps } from './packStraps'
import { applyPrint, type GarmentPrint } from './garmentPrints'

export type JacketStyle = 'shell' | 'parkrat' | 'racer' | 'hoodie' | 'puffer' | 'anorak' | 'onepiece'
export type PantsStyle = 'baggy' | 'slim' | 'race' | 'bib'
export type GloveStyle = 'mitt' | 'glove' | 'pipe'
export type Headwear = 'helmet' | 'visor' | 'beanie' | 'pom' | 'bucket' | 'cap'

export const JACKET_STYLES: JacketStyle[] = ['shell', 'parkrat', 'racer', 'hoodie', 'puffer', 'anorak', 'onepiece']
export const PANTS_STYLES: PantsStyle[] = ['baggy', 'slim', 'race', 'bib']
export const GLOVE_STYLES: GloveStyle[] = ['mitt', 'glove', 'pipe']
export const HEADWEAR: Headwear[] = ['helmet', 'visor', 'beanie', 'pom', 'bucket', 'cap']

/**
 * Which goggles go with the headwear: with a helmet their strap runs round the
 * shell (head_goggles_helmet), a visor helmet has its own lens, and everything
 * else wears them on the head.
 */
export function gogglesFor(headwear: Headwear): string | null {
  if (headwear === 'helmet') return 'head_goggles_helmet'
  if (headwear === 'visor') return null
  // Under a cap or a bucket hat the strap hugs the head; a beanie's cuff needs the wider one.
  return headwear === 'cap' || headwear === 'bucket' ? 'head_goggles_snug' : 'head_goggles'
}

/** Hair shows from under soft hats, not from under a helmet. */
export const showsHair = (headwear: Headwear): boolean => headwear !== 'helmet' && headwear !== 'visor'

/** A one-piece suit covers the legs, so no pants are drawn under it. */
export const wearsPants = (jacket: JacketStyle): boolean => jacket !== 'onepiece'

/**
 * How one hand is held, 0..1 each. Both 0 is the fist round a pole grip the
 * gloves are modelled in; `relax` loosens it to a half-open hand at rest and
 * `open` spreads the fingers flat. They are the gloves' morph targets
 * (`relax_L`, `open_L`, ...) from build_rider.py.
 */
export interface HandPose {
  relax: number
  open: number
}

interface GarmentSource {
  name: string
  geometry: THREE.BufferGeometry
  boneNames: string[]
  mask: THREE.Texture | null
  normal: THREE.Texture | null
  normalScale: THREE.Vector2
  lens: boolean
  /** Morph target names by index (the gloves' hand shapes); a new mesh on this geometry does not get them on its own. */
  morphNames?: string[]
  /** Fetches this garment's mask and normal map into `mask` and `normal` (shared by every rider). */
  loadMaps?: () => Promise<void>
}

export interface RiderAsset {
  garments: Map<string, GarmentSource[]>
}

/** Fetch the maps for these garments (all of them when omitted); resolves once they are on their textures. */
export function loadGarmentMaps(asset: RiderAsset, names?: Iterable<string>): Promise<void> {
  const list = names ? [...names] : [...asset.garments.keys()]
  return Promise.all(
    list.flatMap((name) => (asset.garments.get(name) ?? []).map((source) => source.loadMaps?.() ?? Promise.resolve())),
  ).then(() => {})
}

/** The garments a rider shows for one outfit choice. */
export function garmentsFor(choice: { jacket: JacketStyle; pants: PantsStyle; gloves: GloveStyle; headwear: Headwear }): string[] {
  const goggles = gogglesFor(choice.headwear)
  return [
    `jacket_${choice.jacket}`,
    ...(wearsPants(choice.jacket) ? [`pants_${choice.pants}`] : []),
    `gloves_${choice.gloves}`,
    'head_face',
    ...(goggles ? [goggles] : []),
    ...(showsHair(choice.headwear) ? ['head_hair'] : []),
    `head_${choice.headwear}`,
  ]
}

/** A 1x1 stand-in so a garment's material compiles with its final maps before the JPEGs arrive. */
function placeholder(rgb: [number, number, number]): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d')!
  context.fillStyle = `rgb(${rgb.join(',')})`
  context.fillRect(0, 0, 1, 1)
  const texture = new THREE.Texture(canvas)
  texture.flipY = false // glTF UVs
  texture.colorSpace = THREE.NoColorSpace // the mask and the normal map are data
  texture.needsUpdate = true
  applyTextureBudget(texture)
  return texture
}

/** Decodes a JPEG off the main thread where the browser can, without colour management. */
async function fetchImage(url: string): Promise<TexImageSource> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  const blob = await response.blob()
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    } catch {
      // Older Safari rejects the options; fall back to an <img>.
    }
  }
  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()
  } finally {
    URL.revokeObjectURL(image.src)
  }
  return image
}

/** Gives `source` lazily loaded maps from the file names pack-rider.mjs left in the material's extras. */
function attachLazyMaps(source: GarmentSource, extras: { mask?: string; normal?: string; normalScale?: number }, base: string) {
  if (extras.mask) source.mask = placeholder([0, 0, 255]) // all base colour, no occlusion
  if (extras.normal) {
    source.normal = placeholder([128, 128, 255]) // flat
    source.normalScale.setScalar(extras.normalScale ?? 1)
  }
  let pending: Promise<void> | null = null
  source.loadMaps = () =>
    (pending ??= Promise.all(
      ([[source.mask, extras.mask], [source.normal, extras.normal]] as const).map(async ([texture, file]) => {
        if (!texture || !file) return
        const image = await fetchImage(base + file)
        // Once the stand-in has been drawn, three.js keeps the GPU texture it made for
        // it (same settings, same cache key) and the photo will not fit in a 1x1
        // texture ("Texture is immutable", "Offset overflows texture dimensions"), so
        // the garment stayed flat. Let it go first: the next draw makes one to size.
        texture.dispose()
        texture.source = new THREE.Source(image)
        texture.needsUpdate = true
      }),
    ).then(
      () => {},
      (error: unknown) => {
        pending = null // try again next time the garment is shown
        console.warn(`Rider textures for ${source.name} failed to load; showing flat colours.`, error)
      },
    ))
}

let assetPromise: Promise<RiderAsset> | null = null
let gate: Promise<void> = Promise.resolve()

/**
 * Hold the rider GLB download (about 0.6 MB, plus 0.5 MB of maps for the outfit) until the returned function is
 * called, so it does not compete with the terrain on a slow connection. The
 * code-built body shows until then. Call before any rider is created.
 */
export function holdRiderAsset(): () => void {
  let release = () => {}
  gate = new Promise<void>((resolve) => (release = resolve))
  return () => release()
}

/** Loads and caches the rider GLB; every rider shares its geometry and textures. */
export function loadRiderAsset(url = `${import.meta.env.BASE_URL}models/rider.glb`): Promise<RiderAsset> {
  const base = url.slice(0, url.lastIndexOf('/') + 1)
  assetPromise ??= gate.then(() => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).then(
    (gltf) => {
      const garments = new Map<string, GarmentSource[]>()
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((object) => {
        const mesh = object as THREE.SkinnedMesh
        if (!mesh.isSkinnedMesh) return
        const material = mesh.material as THREE.MeshStandardMaterial
        const [garment, slot] = material.name.split('|')
        for (const texture of [material.map, material.normalMap]) if (texture) applyTextureBudget(texture)
        if (material.map) {
          // The base colour texture is the mask: data, not colour.
          material.map.colorSpace = THREE.NoColorSpace
          material.map.needsUpdate = true
        }
        const list = garments.get(garment) ?? []
        const source: GarmentSource = {
          name: garment,
          geometry: mesh.geometry,
          boneNames: mesh.skeleton.bones.map((bone) => bone.name),
          mask: material.map,
          normal: material.normalMap,
          normalScale: material.normalScale.clone(),
          lens: slot === 'lens',
          morphNames: Object.entries(mesh.morphTargetDictionary ?? {}).sort((a, b) => a[1] - b[1]).map(([key]) => key),
        }
        const head = source.boneNames.indexOf('head')
        if (garment === 'head_face' && head >= 0) {
          const headY = new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[head].clone().invert()).y
          source.geometry = coverNose(mesh.geometry, headY, head)
        }
        if (!material.map && !material.normalMap) attachLazyMaps(source, material.userData, base)
        list.push(source)
        garments.set(garment, list)
      })
      if (!garments.size) throw new Error(`rider asset ${url} has no skinned garments`)
      return { garments }
    },
    (error: unknown) => {
      assetPromise = null
      throw new Error(`Could not load the rider model ${url}: ${error instanceof Error ? error.message : String(error)}`)
    },
  )
  return assetPromise
}

/** Colours for one garment's three slots. */
export interface GarmentColours {
  base: THREE.ColorRepresentation
  accent: THREE.ColorRepresentation
  trim: THREE.ColorRepresentation
  /** Printed fabric on the base panels (garmentPrints.ts); plain when unset. */
  print?: GarmentPrint
}

/** Surface and looseness per garment (see GarmentSurface); anything missing gets cloth defaults. */
const SURFACE: Record<string, GarmentSurface> = {
  jacket_shell: { roughness: 0.66, sheen: 0.2, loose: 0.004, band: [1.0, 1.3], sleeve: 0.5 },
  jacket_parkrat: { roughness: 0.82, loose: 0.008, band: [0.8, 1.25], sleeve: 1 },
  jacket_racer: { roughness: 0.42, sheen: 0.12, loose: 0.0008, band: [1.06, 1.2] },
  jacket_hoodie: { roughness: 0.86, loose: 0.004, band: [0.98, 1.25], sleeve: 0.6 },
  jacket_puffer: { roughness: 0.48, sheen: 0.18, loose: 0.002, band: [1.02, 1.2], sleeve: 0.3 },
  pants_baggy: { roughness: 0.82, loose: 0.007, band: [0.25, 0.95] },
  pants_slim: { roughness: 0.8, loose: 0.003, band: [0.25, 0.7] },
  jacket_anorak: { roughness: 0.74, sheen: 0.16, loose: 0.006, band: [0.88, 1.25], sleeve: 0.6 },
  jacket_onepiece: { roughness: 0.62, sheen: 0.18, loose: 0.003, band: [0.25, 0.6], sleeve: 0.4 },
  pants_race: { roughness: 0.6, sheen: 0.15 },
  pants_bib: { roughness: 0.72, sheen: 0.16, loose: 0.005, band: [0.25, 0.85] },
  head_helmet: { roughness: 0.3, metalness: 0.05, sheen: 0 },
  head_visor: { roughness: 0.3, metalness: 0.05, sheen: 0 },
  head_goggles: { roughness: 0.5, sheen: 0.05 },
  head_goggles_helmet: { roughness: 0.5, sheen: 0.05 },
  head_goggles_snug: { roughness: 0.5, sheen: 0.05 },
  head_hair: { roughness: 0.7, sheen: 0.35 },
  head_pom: { roughness: 0.95, sheen: 0.3 },
  head_bucket: { roughness: 0.85, sheen: 0.2 },
  head_face: { roughness: 0.78, sheen: 0.25 },
}

function lensMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.12, metalness: 0.15, emissive: 0x6a2a00 })
}

export interface RiderSkin {
  /** Show one garment per category and colour them. */
  apply(choice: { jacket: JacketStyle; pants: PantsStyle; gloves: GloveStyle; headwear: Headwear }, colours: Record<string, GarmentColours>): void
  setFirstPerson(on: boolean): void
  /**
   * First person on a snowboard: the camera rides back over the board, behind the
   * head, so the legs, the jacket and the gloves are not drawn (an arm there
   * reaches out from the middle of the picture, and a glove on its own floats in
   * front of it). A glove holding a grab is drawn, on the board: `gloves` +1 the
   * left one, -1 the right, 2 both, 0 neither.
   */
  setFirstPersonBoard(on: boolean, gloves?: number): void
  /** Show backpack straps shaped to the current jacket. */
  setPack(on: boolean): void
  /** Hold the hands: `left` is the rider's left (+X). Gloves without the morph targets stay in their grip. */
  setHands(left: HandPose, right: HandPose): void
  /** Wind, time and snow for this rider's garments. */
  readonly weather: RiderWeather
}

/**
 * Builds this rider's skinned garments and binds them to `bones` while the rig
 * is in its bind pose. `parent` is the rig root: garment vertices are in root space.
 */
export function createRiderSkin(
  asset: RiderAsset,
  parent: THREE.Object3D,
  bones: Record<string, THREE.Bone>,
  withRestPose: (fn: () => void) => void,
  strapMaterial?: THREE.Material,
): RiderSkin {
  const meshes = new Map<string, THREE.SkinnedMesh[]>()
  const uniforms = new Map<string, ReturnType<typeof createGarmentMaterial>['uniforms']>()
  const weather = createRiderWeather()
  withRestPose(() => {
    for (const [name, sources] of asset.garments) {
      const list: THREE.SkinnedMesh[] = []
      for (const source of sources) {
        let material: THREE.Material
        if (source.lens) material = lensMaterial()
        else {
          const made = createGarmentMaterial(source, SURFACE[source.name] ?? { roughness: 0.82 }, weather)
          material = made.material
          uniforms.set(name, made.uniforms)
        }
        const mesh = new THREE.SkinnedMesh(source.geometry, material)
        if (source.morphNames?.length) mesh.morphTargetDictionary = Object.fromEntries(source.morphNames.map((key, i) => [key, i]))
        mesh.name = name
        mesh.castShadow = true
        mesh.visible = false
        parent.add(mesh)
        mesh.updateMatrixWorld(true)
        const skeleton = new THREE.Skeleton(
          source.boneNames.map((boneName) => {
            const bone = bones[boneName]
            if (!bone) throw new Error(`Rider garment ${name} uses joint ${boneName}, which the rig does not have`)
            return bone
          }),
        )
        mesh.bind(skeleton, mesh.matrixWorld)
        // Poses stay within this sphere (the rest pose is about 2.1 m tall).
        mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.5)
        list.push(mesh)
      }
      meshes.set(name, list)
    }
  })

  let shown = new Set<string>()
  let firstPerson = false
  let board = false
  let boardGloves = 0
  let pack = false
  // Straps per jacket, built the first time a rider wears that jacket with a pack.
  const straps = new Map<string, THREE.SkinnedMesh | null>()
  const strapsFor = (jacket: string) => {
    if (!straps.has(jacket)) {
      const mesh = meshes.get(jacket)?.[0]
      const built = mesh && strapMaterial ? buildPackStraps(mesh, strapMaterial) : null
      if (built) {
        built.visible = false
        parent.add(built)
      }
      straps.set(jacket, built)
    }
    return straps.get(jacket)
  }
  const refresh = () => {
    for (const [name, list] of meshes) {
      const head = name.startsWith('head_')
      const arm = name.startsWith('gloves_')
      // On a board the camera rides back over it: no legs or jacket (a sleeve from there is a red slab across the view), and only a glove holding a grab.
      const onBoard = firstPerson && board && (name.startsWith('pants_') || name.startsWith('jacket_') || (arm && boardGloves === 0))
      for (const mesh of list) mesh.visible = shown.has(name) && !(firstPerson && head) && !onBoard
      // The first-person camera sits just behind the head: of the jacket, only its shadow (the gloves come up into view on their own).
      const slot = uniforms.get(name)
      if (slot) {
        slot.uShadowOnly.value = firstPerson && name.startsWith('jacket_') ? 1 : 0
        slot.uDropSide.value = firstPerson && board && arm && Math.abs(boardGloves) === 1 ? -boardGloves : 0
      }
    }
    const jacket = [...shown].find((name) => name.startsWith('jacket_'))
    if (pack && jacket) strapsFor(jacket)
    for (const [name, mesh] of straps) if (mesh) mesh.visible = pack && !firstPerson && name === jacket
  }

  return {
    weather,
    apply(choice, colours) {
      shown = new Set(garmentsFor(choice))
      void loadGarmentMaps(asset, shown)
      for (const [name, slot] of uniforms) {
        const colour = colours[name.split('_')[0]] ?? colours[name]
        const own = colours[name] ?? colour
        if (!own) continue
        slot.uBase.value.set(own.base)
        slot.uAccent.value.set(own.accent)
        slot.uTrim.value.set(own.trim)
        void applyPrint(slot, own.print, own.accent)
      }
      refresh()
    },
    setFirstPerson(on) {
      firstPerson = on
      refresh()
    },
    setFirstPersonBoard(on, gloves = 0) {
      if (on === board && gloves === boardGloves) return
      board = on
      boardGloves = gloves
      refresh()
    },
    setPack(on) {
      pack = on
      refresh()
    },
    setHands(left, right) {
      for (const [name, list] of meshes) {
        if (!name.startsWith('gloves_')) continue
        for (const mesh of list) {
          const keys = mesh.morphTargetDictionary
          const weights = mesh.morphTargetInfluences
          if (!keys || !weights) continue
          for (const [side, pose] of [['L', left], ['R', right]] as const) {
            const relax = keys[`relax_${side}`]
            const open = keys[`open_${side}`]
            if (relax !== undefined) weights[relax] = pose.relax
            if (open !== undefined) weights[open] = pose.open
          }
        }
      }
    },
  }
}
