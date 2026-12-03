import { buildCliffs, nearOutcrop, placeRunDrops, placeTowerDrop, TOWER_DROP } from './cliffs'
import { buildEventCourse, EVENTS } from './events'
import { COURSE_DRESSING, laneCoords, type MogulCourse } from './mogulCourse'
import { buildMoguls, BUMPS } from './moguls'
import { buildNaturalFeatures } from './naturalFeatures'
import type { Resort } from './resort'
import type { Canopy, SurfaceField } from './surface'
import type { TerrainGrid } from './terrainGrid'

/**
 * Kristi's comp course between comps (#172: "the two jumps built into the
 * course"): the lane, its zipper and outer bumps and the top and bottom airs,
 * exactly as the Kristi's Moguls event lays them, so a free run down Kristi's
 * meets the course and the event changes nothing you can see when it starts.
 */
export function standingMogulCourse(resort: Pick<Resort, 'runs' | 'parks'>): MogulCourse | null {
  const def = EVENTS.find((event) => event.format === 'moguls')
  if (!def || !def.legs.every((leg) => leg.park || resort.runs.some((run) => run.name === leg.run))) return null
  return buildEventCourse(resort, def).moguls ?? null
}

/**
 * Half width of the standing comp lane that the mapped moguls and trees stay
 * out of, metres: the fence on its right (7 m out) plus a mogul's half width,
 * so the fence stands on clean snow and no bump rises through it.
 */
const COMP_LANE_HALF = COURSE_DRESSING.fence + BUMPS.mogul.width + 0.2

/**
 * What the game lays on the LiDAR before anyone skis it, in build order: rock
 * drops (named run drops and West Bank's tower drop), the snow features (the
 * bowl's cornices and pillows, side hits and rollers, clear of the rocks), the
 * standing mogul comp course, the mogul field with those features in it (moguls
 * stay off all of them), then the rock tops over the bumped snow. The stage and
 * the tests build the same terrain from here.
 */
export function buildSnowFeatures(grid: TerrainGrid, resort: Pick<Resort, 'runs' | 'lifts' | 'parks'>, surface: SurfaceField, canopy: Canopy | null) {
  const quickdraw = resort.lifts.find((l) => TOWER_DROP.lift.test(l.name))
  const towerDrop = placeTowerDrop(grid, resort.runs, quickdraw?.towers ?? [])
  const outcrops = [...placeRunDrops(grid, resort.runs), ...(towerDrop ? [towerDrop] : [])]
  const nearRock = (x: number, z: number) => outcrops.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.width / 2 + 4) ** 2 + (o.depth + 4) ** 2)
  const natural = buildNaturalFeatures(grid, canopy, resort.runs, nearRock)
  const comp = standingMogulCourse(resort)
  const inCompLane = (x: number, z: number) => {
    if (!comp) return false
    const { s, lateral } = laneCoords(comp, x, z)
    return s > -6 && s < comp.length + 6 && Math.abs(lateral) < COMP_LANE_HALF
  }
  const moguls = buildMoguls(grid, resort.runs, surface, (x, z) => nearRock(x, z) || natural.near(x, z) || inCompLane(x, z), [...natural.bumps, ...(comp?.bumps ?? [])])
  const cliffs = buildCliffs(outcrops, moguls.sampleTerrain)
  return {
    quickdraw,
    outcrops,
    nearRock,
    natural,
    comp,
    moguls,
    cliffs,
    /** Trees stay off the rock drops' run-ins and landings, the snow features and the comp lane. */
    clearOfTrees: (x: number, z: number) => !nearOutcrop(outcrops, x, z) && !natural.near(x, z) && !inCompLane(x, z),
  }
}
