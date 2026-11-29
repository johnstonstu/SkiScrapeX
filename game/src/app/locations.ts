import type * as THREE from 'three'
import type { World } from '../world/loadWorld'
import { APEX_ECOLOGY, type Ecology } from '../world/ecology'
import type { Lighting } from '../render/lighting'
import type { SceneryAssets } from '../render/scenery/sceneryAssets'
import type { SkiModelSpec } from '../ui/riderPanel'
import type { QualityProfile } from './settings'
import type { LocationStage } from './stage'

/**
 * A place to ski. Each location has its own data folder (terrain.json, height
 * grids, features) and its own stage builder, which sits in its own code chunk
 * so a page only downloads the mountain it is on. Switching location is a
 * page reload with `?location=<id>` (see `locationUrl`).
 */
export interface Location {
  /** Short, URL-safe: the `?location=` value. */
  id: string
  /** Shown on the loading screen and in messages. */
  name: string
  /** Data folder under the site root, with a trailing slash. */
  dataFolder: string
  ecology: Ecology
  /**
   * Sun shadows: `rangeScale` multiplies the graphics profile's shadow box
   * half-width (bigger terrain features cast longer shadows), and `far` is how
   * deep the box reaches along the sun in metres.
   */
  shadow: { rangeScale: number; far: number }
  /** Loading screen line while the stage builds (it blocks the page). */
  buildingMessage: string
  /** Credits line for the data the location is built from (HTML). */
  credits(world: World): string
  /**
   * Load the location's world from its data folder (`base` is the full URL of
   * it). `done` runs 0 to 1 for the title's progress bar. A location without
   * lifts or runs still returns a World, with an empty resort.
   */
  loadWorld(base: string, onProgress?: (message: string, done: number) => void): Promise<World>
  /** Fetch the location's stage builder (a separate chunk), alongside `loadWorld`. */
  loadStage(): Promise<StageBuilder>
}

export interface StageOptions {
  quality: QualityProfile
  viewDistance: number
  ski: SkiModelSpec
  location: Location
  phase?: (name: string) => void
  scenery?: SceneryAssets
}

/** Assemble a location's scene from its loaded world. */
export type StageBuilder = (world: World, scene: THREE.Object3D, lighting: Lighting, options: StageOptions) => LocationStage

export const APEX: Location = {
  id: 'apex',
  name: 'Apex Mountain',
  dataFolder: 'data/',
  ecology: APEX_ECOLOGY,
  shadow: { rangeScale: 1, far: 1600 },
  buildingMessage: 'Building the village…',
  credits: (world) =>
    'Elevation and canopy: LidarBC, <a href="https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc">OGL-BC</a>' +
    (world.horizon ? '; horizon: NRCan MRDEM, <a href="https://open.canada.ca/en/open-government-licence-canada">OGL-Canada</a>. ' : '. ') +
    `Runs, lifts and buildings © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.`,
  loadWorld: (base, onProgress) => import('../world/loadWorld').then((module) => module.loadWorld(base, onProgress)),
  loadStage: () => import('./apexStage').then((module) => module.buildApexStage),
}

/**
 * The generated big mountain (world/backcountry): about 1,700 m of drop, no lifts or runs.
 * Its data comes from `npm run gen:backcountry`. The valley floor is near 900 m and the summit near 2,660 m.
 */
export const BACKCOUNTRY: Location = {
  id: 'backcountry',
  name: 'Backcountry',
  dataFolder: 'data/backcountry/',
  ecology: { treeline: { from: 1900, full: 2250 }, bands: { subalpine: 1250, alpine: 1500 }, summit: { elevation: 1480, treeHeight: 9 } },
  shadow: { rangeScale: 1.5, far: 3200 },
  buildingMessage: 'Shaping the mountain…',
  credits: () => 'Invented terrain, generated for SkiScrapeX.',
  loadWorld: (base, onProgress) => import('../world/backcountry/loadWorld').then((module) => module.loadBackcountryWorld(base, onProgress)),
  loadStage: () => import('./backcountryStage').then((module) => module.buildBackcountryStage),
}

/** Every location, the default first. */
export const LOCATIONS: readonly Location[] = [APEX, BACKCOUNTRY]

/** The location a `?location=` value names; the default for none, and for an id nobody knows (with a warning). */
export function pickLocation(id: string | null | undefined, locations: readonly Location[] = LOCATIONS): Location {
  if (!id) return locations[0]
  const wanted = id.trim().toLowerCase()
  const found = locations.find((location) => location.id === wanted)
  if (!found) console.warn(`Unknown location "${id}"; loading ${locations[0].name}.`)
  return found ?? locations[0]
}

/** Review parameters that name a place on one mountain, dropped when travelling to another. */
const PLACE_PARAMS = ['at', 'park', 'ride', 'demo']

/** The page address that loads `id` from `href`: the default location drops the parameter, and so do review links to places on the old mountain. */
export function locationUrl(id: string, href: string, locations: readonly Location[] = LOCATIONS): string {
  const url = new URL(href)
  for (const key of PLACE_PARAMS) url.searchParams.delete(key)
  if (id === locations[0].id) url.searchParams.delete('location')
  else url.searchParams.set('location', id)
  return url.toString()
}

/** Shadow box half-width at a location, from the graphics profile's range. */
export function shadowRangeFor(location: Location, profileRange: number): number {
  return profileRange * location.shadow.rangeScale
}
