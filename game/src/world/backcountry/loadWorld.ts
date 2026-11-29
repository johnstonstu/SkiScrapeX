import { createTerrainGrid } from '../terrainGrid'
import { unpackHeights } from '../heightPacking'
import type { TerrainManifest, World } from '../loadWorld'
import type { Resort } from '../resort'
import type { MountainFeatures } from './generate'

const FEATURES = new WeakMap<World, MountainFeatures>()

/** The generated mountain's drop points, park line, sled track and zones (backcountry.json). */
export function mountainFeatures(world: World): MountainFeatures {
  const features = FEATURES.get(world)
  if (!features) throw new Error('Not a generated mountain')
  return features
}

/** A World around a height grid and its features, with no resort on it. Shared by the loader and the tests. */
export function backcountryWorld(manifest: TerrainManifest, heights: Float32Array, features: MountainFeatures, hillshade: string | null): World {
  const grid = createTerrainGrid(manifest, heights)
  const resort: Resort = { runs: [], parks: [], lifts: [], roads: [], buildings: [], peaks: [], attribution: [manifest.attribution] }
  const start = features.dropPoints[0]
  const world: World = {
    manifest,
    grid,
    canopy: null,
    resort,
    course: { spawn: { x: start.x, z: start.z, heading: start.heading }, startLift: null, startRun: null },
    hillshade,
    horizon: null,
    featureSource: 'references',
  }
  FEATURES.set(world, features)
  return world
}

/**
 * Load the generated mountain from its data folder: terrain.json, one 5 m height grid and backcountry.json.
 * There is no resort here (no runs, lifts or buildings), so the World carries an empty one.
 */
export async function loadBackcountryWorld(base: string, onProgress?: (message: string, done: number) => void): Promise<World> {
  onProgress?.('Loading the backcountry…', 0.02)
  const manifest = await json<TerrainManifest>(`${base}terrain.json`)
  if (manifest.version !== 1 || manifest.heightEncoding !== 'float32-le') throw new Error('Unsupported terrain manifest')
  const [buffer, features, shaded] = await Promise.all([
    heightBytes(manifest, base),
    json<MountainFeatures>(`${base}backcountry.json`),
    fetch(`${base}hillshade.png`, { method: 'HEAD' }).then((response) => response.ok, () => false),
  ])
  if (buffer.byteLength !== manifest.columns * manifest.rows * 4) throw new Error('Height grid size mismatch')
  onProgress?.('Shaping the mountain…', 0.6)
  const view = new DataView(buffer)
  const heights = new Float32Array(buffer.byteLength / 4)
  for (let i = 0; i < heights.length; i++) heights[i] = view.getFloat32(i * 4, true)
  return backcountryWorld(manifest, heights, features, shaded ? `${base}hillshade.png` : null)
}

async function heightBytes(manifest: TerrainManifest, base: string): Promise<ArrayBuffer> {
  const packed = manifest.packedHeights
  if (packed?.encoding === 'plane-delta16-gzip-v1' && typeof DecompressionStream === 'function') {
    try {
      const response = await fetch(`${base}${packed.file}`)
      if (!response.ok || !response.body) throw new Error(`Missing ${packed.file}`)
      const inflated = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      return unpackHeights(inflated, manifest.columns, manifest.rows, true)
    } catch (error) {
      console.warn('Packed terrain skipped', error)
    }
  }
  const response = await fetch(`${base}heights.f32`)
  if (!response.ok) throw new Error('Missing heights.f32')
  return response.arrayBuffer()
}

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Missing ${url}`)
  return (await response.json()) as T
}
