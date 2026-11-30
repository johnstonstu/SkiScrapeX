import { buildCliffs, nearOutcrop, placeRunDrops, placeTowerDrop, TOWER_DROP } from './cliffs'
import { buildMoguls } from './moguls'
import { buildNaturalFeatures } from './naturalFeatures'
import type { Resort } from './resort'
import type { Canopy, SurfaceField } from './surface'
import type { TerrainGrid } from './terrainGrid'

/**
 * What the game lays on the LiDAR before anyone skis it, in build order: rock
 * drops (named run drops and West Bank's tower drop), the bowl's cornices and
 * pillows (clear of the rocks), the mogul field with those features in it
 * (moguls stay off both), then the rock tops over the bumped snow. The stage
 * and the tests build the same terrain from here.
 */
export function buildSnowFeatures(grid: TerrainGrid, resort: Pick<Resort, 'runs' | 'lifts'>, surface: SurfaceField, canopy: Canopy | null) {
  const quickdraw = resort.lifts.find((l) => TOWER_DROP.lift.test(l.name))
  const towerDrop = placeTowerDrop(grid, resort.runs, quickdraw?.towers ?? [])
  const outcrops = [...placeRunDrops(grid, resort.runs), ...(towerDrop ? [towerDrop] : [])]
  const nearRock = (x: number, z: number) => outcrops.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.width / 2 + 4) ** 2 + (o.depth + 4) ** 2)
  const natural = buildNaturalFeatures(grid, canopy, resort.runs, nearRock)
  const moguls = buildMoguls(grid, resort.runs, surface, (x, z) => nearRock(x, z) || natural.near(x, z), natural.bumps)
  const cliffs = buildCliffs(outcrops, moguls.sampleTerrain)
  return {
    quickdraw,
    outcrops,
    nearRock,
    natural,
    moguls,
    cliffs,
    /** Trees stay off the rock drops' run-ins and landings and off the snow features. */
    clearOfTrees: (x: number, z: number) => !nearOutcrop(outcrops, x, z) && !natural.near(x, z),
  }
}
