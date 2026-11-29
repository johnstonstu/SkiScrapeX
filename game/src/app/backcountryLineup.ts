import { DROP_IN_SPEED, placeLineup, type LayoutSlot, type PlacedFeature } from '../world/park'
import type { MountainFeatures } from '../world/backcountry/generate'

/**
 * The long park's lineup, top to bottom: each row is main line, left lane (jibs), right lane (bigger).
 * It builds from rollers to pro jumps with a breather every few rows.
 */
export const LONG_PARK: LayoutSlot[] = [
  ['rollerS', 'box', 'rollerS'],
  ['kickerS', 'box', 'kickerM'],
  ['kickerS', 'rail', 'kickerM'],
  ['rollerL', 'downRail', 'rollerL'],
  ['kickerM', 'box', 'kickerL'],
  ['kickerM', 'flatDownRail', 'kickerL'],
  ['stepDown', 'rail', 'kickerL'],
  ['rollerS', 'box', 'rollerL'],
  ['kickerM', 'downRail', 'kickerL'],
  ['kickerL', 'rail', 'kickerXL'],
  ['kickerL', 'flatDownRail', 'kickerXL'],
  ['rollerL', 'box', 'rollerL'],
  ['kickerL', 'downRail', 'kickerXL'],
  ['stepOver', 'rail', 'kickerXL'],
  ['kickerL', 'box', 'kickerPro'],
  ['rollerS', 'flatDownRail', 'rollerL'],
  ['kickerXL', 'downRail', 'kickerPro'],
  ['kickerL', 'rail', 'kickerXL'],
  ['kickerXL', 'box', 'kickerPro'],
  ['rollerL', 'downRail', 'rollerL'],
  ['kickerM', 'rail', 'kickerL'],
  ['kickerL', 'flatDownRail', 'kickerXL'],
  ['kickerXL', 'box', 'kickerPro'],
  ['stepDown', 'rail', 'kickerL'],
  ['kickerL', 'downRail', 'kickerXL'],
  ['kickerXL', 'rail', 'kickerPro'],
]

/**
 * Everything built on the mountain: the long park, then the hits out on the benches of the natural lines.
 * A hit is one row of park features on a short line down the fall line.
 */
export function placeBackcountryFeatures(features: MountainFeatures, heightAt: (x: number, z: number) => number): { park: PlacedFeature[]; hits: PlacedFeature[] } {
  const park = placeLineup(features.park.line, LONG_PARK, undefined, { heightAt, entrySpeed: DROP_IN_SPEED })
  const hits = features.hits.flatMap((hit) => placeLineup(hit.line, [hit.features]))
  return { park, hits }
}
