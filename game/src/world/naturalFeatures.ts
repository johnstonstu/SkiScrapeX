import { hash2 } from './glades'
import type { Mogul } from './moguls'
import { nearestOnPolyline, pointAlong, pointInRing, polylineLength, runHalfWidth, type Point2, type Run } from './resort'
import type { Canopy } from './surface'
import type { TerrainGrid } from './terrainGrid'

/**
 * Snow features the LiDAR cannot hold: the Quickdraw bowl's cornices and
 * pillows (issue #171), and the booters and rollers on runs elsewhere.
 *
 * The terrain is summer bare earth on a 2 m grid smoothed over 1.5 m, so a
 * wind lip or a pillow (a few metres across) is simply not in it: the bowl's
 * headwall reads as one smooth sheet of powder. Two winter features are laid
 * on top, both found from the LiDAR rather than placed by hand:
 *
 * - Cornices: wind blows across Grandmother's ridge and drops its snow on the
 *   lee side, so the rim where the ridge rolls over into the headwall carries a
 *   lip. The rim is found by scanning out from the ridge to the first point
 *   where the slope breaks from under 24 degrees to over 30 and holds it. Every
 *   line run that crosses the rim keeps a clean roll-in (a gap either side of
 *   its line), so the lip is a drop you choose, beside the entrance.
 * - Pillows: the summer canopy shows short, sparse firs (1.5 to 9 m, about half
 *   cover or less) on the open upper headwall. Under the winter snowpack they
 *   are rounded mounds you can pop off. Each pillow replaces the trees planted
 *   beside it, and pillows stay out of every run corridor.
 *
 * - Side hits: little booters at the edge of a run, alternating sides down
 *   its steep stretch (Chute: "lots of little booters everywhere" in the run
 *   footage, #168), clear of the middle a racer holds.
 * - Rollers: rounded swells across a run's line (the old aerial site lane,
 *   known locally as "the old aerial site with rollers", #172).
 *
 * All are ramp bumps in the mogul field (world/moguls.ts): the physics
 * launches off them instead of soaking them up, and the mogul view draws them
 * in the terrain's snow. Knobs are first guesses (2026-11-30), unplayed.
 */

export interface Rim {
  name: string
  /** The ridge run the rim lies beside: each scan starts on its line. */
  ridge: string
  /** Scan direction from the ridge out over the bowl (unit, XZ). */
  scan: Point2
  /** Where to scan along the ridge: z for an east or west scan, x for a north or south scan. */
  from: number
  to: number
}

export interface PillowArea {
  name: string
  ring: Point2[]
}

/** Little kickers at the sides of a run, alternating sides down a stretch of its line. */
export interface SideHits {
  run: string
  /** Metres along the run's line of the first and last hit, and between hits. */
  from: number
  to: number
  spacing: number
  /** Metres from the centreline, and the turn of each hit toward the middle, degrees. */
  offset: number
  inward: number
  /** Lip height range (each hit picks one), half width across, run-up and lip, metres. */
  height: readonly [number, number]
  width: number
  uphill: number
  downhill: number
}

/** A row of rollers across a run's line. */
export interface Rollers {
  run: string
  /** Metres along the run's line of the first roller, how many, and crest to crest. */
  from: number
  count: number
  spacing: number
  /** Crest height, half width across, and the up and down sides, metres. */
  height: number
  width: number
  uphill: number
  downhill: number
}

export const NATURAL = {
  rims: [
    // The bowl's west rim, below Grandmother's ridge: the east-facing lee of the summit ridge.
    { name: 'Bowl rim', ridge: "Grandmother's Trail", scan: [1, 0], from: 1690, to: 2085 },
  ] as Rim[],
  /** The rollover: under `ridge` degrees `behind` metres back, at least `steep` here and `steep - 3` for `hold` metres on. */
  rollover: { start: 6, reach: 240, step: 1, steep: 30, hold: 8, behind: 8, ridge: 24, maxTurn: 60 },
  cornice: {
    /** Metres between rim scans and between bumps along a lip. */
    scanStep: 3,
    spacing: 3.5,
    /** Crest height above the snow, metres, varied slowly along the lip, and tapered over `taper` metres at each end. */
    height: 1.8,
    heightVary: 0.25,
    taper: 6,
    /** Half extent across the fall line, the wind-built run-up and the steep front, metres. */
    width: 5,
    uphill: 6,
    downhill: 1.2,
    /** The crest sits this far above the break, so the front hangs over it. */
    setBack: 1,
    /** Lips shorter than this are dropped; consecutive rim points further apart than `join` start a new lip. */
    minLength: 9,
    join: 8,
    /** Clear of an ungroomed line by this much either side of its centreline (the roll-in). */
    lineGap: 6,
    /** Clear of groomed and packed runs (Grandmother's, Golden Eagle) by this much past their half width. */
    groomedGap: 4,
    /** Not in the trees: canopy cover at the lip and a few metres below it (scattered firs are fine). */
    maxCover: 0.42,
  },
  pillowAreas: [
    // The open upper headwall from Golden Eagle round to the Essendale tops (canopy: scattered firs under 8 m).
    {
      name: 'Bowl headwall',
      ring: [[1668, 1775], [1760, 1770], [1840, 1800], [1850, 1870], [1830, 1960], [1810, 2040], [1770, 2085], [1735, 2045], [1700, 1980], [1690, 1930], [1690, 1880], [1676, 1820]],
    },
  ] as PillowArea[],
  pillow: {
    /** Canopy cells that become pillows: sparse, short firs on a steep open slope. */
    cover: [0.05, 0.55] as const,
    canopyHeight: [1.5, 9] as const,
    slope: [22, 46] as const,
    /** Share of candidate cells that hold a pillow, and the least spacing between pillows, metres. */
    share: 0.7,
    spacing: 6,
    max: 160,
    height: [0.9, 1.5] as const,
    width: [1.9, 2.6] as const,
    uphill: [2.2, 3] as const,
    downhill: [1.4, 1.9] as const,
    /** Outside every run corridor by this much, and clear of the lips by `lipClear`. */
    runClear: 3,
    lipClear: 10,
  },
  sideHits: [
    // Chute's steep hallway below the blind rollover. The hits sit at the edge of its 30 m of corduroy,
    // where Shoot the Chute's track (10 m either side of the line) never reaches.
    { run: 'Chute', from: 268, to: 712, spacing: 37, offset: 13.2, inward: 8, height: [0.55, 0.85], width: 1.7, uphill: 3.6, downhill: 0.9 },
  ] as SideHits[],
  /** Side hits stay out of the trees (canopy cover at the hit and its landing). */
  sideHitCover: 0.3,
  rollers: [
    // The old aerial site lane (trace L5): five rollers on its moderate upper half, above the Aerial Site park.
    // Rounded enough to roll over at an easy speed; above about 55 km/h, or with a pop at the crest, they throw you.
    { run: 'Unnamed cut L5', from: 74, count: 5, spacing: 20, height: 1.4, width: 7, uphill: 6, downhill: 3.6 },
  ] as Rollers[],
}

export interface NaturalFeatures {
  cornices: Mogul[]
  pillows: Mogul[]
  sideHits: Mogul[]
  rollers: Mogul[]
  /** Every feature, for the mogul field. */
  bumps: Mogul[]
  /** The rollover points found on each rim, before gaps (for maps and tests). */
  rims: { name: string; points: Point2[] }[]
  /** True on a feature or just beside it: trees stay off. */
  near(x: number, z: number): boolean
}

const deg = (normalY: number) => (Math.acos(Math.min(1, normalY)) * 180) / Math.PI
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Where a polyline crosses the line `coordinate = value` (z for axis 1, x for axis 0); the first crossing. */
function crossing(line: Point2[], axis: 0 | 1, value: number): Point2 | null {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]
    if ((a[axis] - value) * (b[axis] - value) > 0 || a[axis] === b[axis]) continue
    const t = (value - a[axis]) / (b[axis] - a[axis])
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
  }
  return null
}

/**
 * The rollover points along a rim: for each scan start on the ridge line,
 * march out over the bowl to the first point where the ground breaks from the
 * ridge's gentle slope into the steep headwall and stays steep.
 */
export function findRim(grid: Pick<TerrainGrid, 'sampleTerrain'>, ridge: Point2[], rim: Rim, knobs = NATURAL.rollover, scanStep = NATURAL.cornice.scanStep): Point2[] {
  const [sx, sz] = rim.scan
  // An east or west scan steps along z; a north or south scan along x.
  const axis: 0 | 1 = Math.abs(sx) > Math.abs(sz) ? 1 : 0
  const slopeAt = (x: number, z: number) => {
    const ground = grid.sampleTerrain(x, z)
    return ground ? deg(ground.normal.y) : NaN
  }
  const points: Point2[] = []
  for (let c = rim.from; c <= rim.to; c += scanStep) {
    const start = crossing(ridge, axis, c)
    if (!start) continue
    for (let t = knobs.start; t <= knobs.reach; t += knobs.step) {
      const x = start[0] + sx * t, z = start[1] + sz * t
      if (!(slopeAt(x, z) >= knobs.steep)) continue
      if (!(slopeAt(x - sx * knobs.behind, z - sz * knobs.behind) < knobs.ridge)) continue
      let held = true
      for (let k = 2; k <= knobs.hold && held; k += 2) held = slopeAt(x + sx * k, z + sz * k) >= knobs.steep - 3
      if (!held) continue
      // A rim faces out over the bowl: the fall line there is within `maxTurn` of the scan.
      const ground = grid.sampleTerrain(x, z)!
      const lean = Math.hypot(ground.normal.x, ground.normal.z) || 1
      const along = (ground.normal.x * sx + ground.normal.z * sz) / lean
      if (along < Math.cos((knobs.maxTurn * Math.PI) / 180)) break
      points.push([x, z])
      break
    }
  }
  return points
}

/** Canopy cover and height of the 5 m cell under a point (0 off the grid). */
function canopyAt(grid: Pick<TerrainGrid, 'columns' | 'rows' | 'step' | 'coarse'>, canopy: Canopy | null, x: number, z: number) {
  if (!canopy) return { cover: 0, height: 0 }
  const base = grid.coarse ?? grid
  const c = Math.round(x / base.step), r = Math.round(z / base.step)
  if (c < 0 || r < 0 || c >= base.columns || r >= base.rows) return { cover: 0, height: 0 }
  return { cover: canopy.cover[r * base.columns + c], height: canopy.height[r * base.columns + c] }
}

/** Distance from a point to the nearest line run's corridor edge (negative inside), and to its centreline. */
function runClearance(lineRuns: readonly Run[], x: number, z: number): { edge: number; centre: number; groomed: boolean } {
  let edge = Infinity, centre = Infinity, groomed = false
  for (const run of lineRuns) {
    const half = runHalfWidth(run)
    for (const part of run.parts) {
      const d = Math.sqrt(nearestOnPolyline(x, z, part).distanceSq)
      if (d - half < edge) ((edge = d - half), (groomed = run.groomed !== false || Boolean(run.packed)))
      centre = Math.min(centre, d)
    }
  }
  return { edge, centre, groomed }
}

/** True when a run's line or corridor rules a cornice out at this point. */
function cornicedOut(lineRuns: readonly Run[], x: number, z: number, knobs = NATURAL.cornice): boolean {
  for (const run of lineRuns) {
    const smooth = run.groomed !== false || Boolean(run.packed)
    const gap = smooth ? runHalfWidth(run) + knobs.groomedGap : knobs.lineGap
    for (const part of run.parts) if (nearestOnPolyline(x, z, part).distanceSq < gap * gap) return true
  }
  return false
}

/** Cornice lips along a rim's rollover points, with the gaps the runs need. */
export function rimCornices(
  grid: Pick<TerrainGrid, 'sampleTerrain' | 'columns' | 'rows' | 'step' | 'coarse'>,
  canopy: Canopy | null,
  points: Point2[],
  lineRuns: readonly Run[],
  avoid: (x: number, z: number) => boolean = () => false,
  knobs = NATURAL.cornice,
): Mogul[] {
  const fall = (x: number, z: number): Point2 | null => {
    const ground = grid.sampleTerrain(x, z)
    if (!ground) return null
    const lean = Math.hypot(ground.normal.x, ground.normal.z)
    return lean > 0.05 ? [ground.normal.x / lean, ground.normal.z / lean] : null
  }
  const keep = (p: Point2) => {
    const dir = fall(p[0], p[1])
    if (!dir) return false
    if (cornicedOut(lineRuns, p[0], p[1], knobs) || avoid(p[0], p[1])) return false
    // Not in the trees: at the lip and on the landing just below.
    for (const t of [0, 4, 8]) if (canopyAt(grid, canopy, p[0] + dir[0] * t, p[1] + dir[1] * t).cover > knobs.maxCover) return false
    return true
  }
  // Unbroken runs of kept points are the lips.
  const lips: Point2[][] = []
  let current: Point2[] = []
  for (const p of points) {
    const previous = current[current.length - 1]
    if (!keep(p) || (previous && Math.hypot(previous[0] - p[0], previous[1] - p[1]) > knobs.join)) {
      if (current.length) lips.push(current)
      current = keep(p) ? [p] : []
      continue
    }
    current.push(p)
  }
  if (current.length) lips.push(current)

  const bumps: Mogul[] = []
  for (const lip of lips) {
    const lengths = [0]
    for (let i = 1; i < lip.length; i++) lengths.push(lengths[i - 1] + Math.hypot(lip[i][0] - lip[i - 1][0], lip[i][1] - lip[i - 1][1]))
    const length = lengths[lengths.length - 1]
    if (length < knobs.minLength) continue
    const count = Math.max(2, Math.round(length / knobs.spacing) + 1)
    for (let k = 0; k < count; k++) {
      const s = (length * k) / (count - 1)
      let i = 1
      while (i < lip.length - 1 && lengths[i] < s) i++
      const t = (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)
      const bx = lerp(lip[i - 1][0], lip[i][0], t), bz = lerp(lip[i - 1][1], lip[i][1], t)
      const dir = fall(bx, bz)
      if (!dir) continue
      // Slow drift in crest height along the lip, and a taper into the snow at each end.
      const drift = 1 + knobs.heightVary * (Math.sin(bx * 0.13 + bz * 0.07) * 0.6 + Math.sin(bz * 0.31 - bx * 0.05) * 0.4)
      const end = Math.min(1, Math.min(s, length - s) / knobs.taper)
      bumps.push({
        x: bx - dir[0] * knobs.setBack,
        z: bz - dir[1] * knobs.setBack,
        dirX: dir[0],
        dirZ: dir[1],
        height: knobs.height * drift * (0.3 + 0.7 * end),
        width: knobs.width,
        uphill: knobs.uphill,
        downhill: knobs.downhill,
        ramp: true,
      })
    }
  }
  return bumps
}

/** Pillows over the short firs on an area's open steeps, clear of runs and lips. */
export function areaPillows(
  grid: Pick<TerrainGrid, 'sampleTerrain' | 'columns' | 'rows' | 'step' | 'coarse'>,
  canopy: Canopy | null,
  area: PillowArea,
  lineRuns: readonly Run[],
  lips: readonly Mogul[],
  avoid: (x: number, z: number) => boolean = () => false,
  knobs = NATURAL.pillow,
): Mogul[] {
  if (!canopy) return []
  const base = grid.coarse ?? grid
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
  for (const [x, z] of area.ring) ((minX = Math.min(minX, x)), (minZ = Math.min(minZ, z)), (maxX = Math.max(maxX, x)), (maxZ = Math.max(maxZ, z)))
  const pick = (seed: number, range: readonly [number, number]) => lerp(range[0], range[1], seed)
  const pillows: Mogul[] = []
  for (let r = Math.floor(minZ / base.step); r <= Math.ceil(maxZ / base.step) && pillows.length < knobs.max; r++) {
    for (let c = Math.floor(minX / base.step); c <= Math.ceil(maxX / base.step) && pillows.length < knobs.max; c++) {
      if (c < 0 || r < 0 || c >= base.columns || r >= base.rows) continue
      const cover = canopy.cover[r * base.columns + c]
      const height = canopy.height[r * base.columns + c]
      if (cover < knobs.cover[0] || cover > knobs.cover[1] || height < knobs.canopyHeight[0] || height > knobs.canopyHeight[1]) continue
      // Where in the cell: a hash, so the field does not sit on the 5 m lattice.
      const x = (c + hash2(c * 1.7, r * 2.3) - 0.5) * base.step
      const z = (r + hash2(r * 3.1, c * 0.9) - 0.5) * base.step
      if (hash2(x, z) > knobs.share || !pointInRing(x, z, area.ring)) continue
      const ground = grid.sampleTerrain(x, z)
      if (!ground) continue
      const slope = deg(ground.normal.y)
      if (slope < knobs.slope[0] || slope > knobs.slope[1]) continue
      if (runClearance(lineRuns, x, z).edge < knobs.runClear || avoid(x, z)) continue
      if (lips.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < knobs.lipClear ** 2)) continue
      if (pillows.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < knobs.spacing ** 2)) continue
      const lean = Math.hypot(ground.normal.x, ground.normal.z) || 1
      const seed = hash2(z * 1.3, x * 0.7)
      pillows.push({
        x, z,
        dirX: ground.normal.x / lean,
        dirZ: ground.normal.z / lean,
        height: pick(seed, knobs.height),
        width: pick(hash2(x * 0.3, z * 2.9), knobs.width),
        uphill: pick(hash2(x + 7, z), knobs.uphill),
        downhill: pick(hash2(x, z + 11), knobs.downhill),
        ramp: true,
      })
    }
  }
  return pillows
}

/** A run's longest line, and the point and downhill direction `s` metres along it (null past its end). */
function along(run: Run, s: number): { x: number; z: number; dirX: number; dirZ: number } | null {
  const line = run.parts.reduce((a, b) => (polylineLength(b) > polylineLength(a) ? b : a))
  if (s < 0 || s + 1 > polylineLength(line)) return null
  const [x, z] = pointAlong(line, s)
  const [nx, nz] = pointAlong(line, s + 1)
  const length = Math.hypot(nx - x, nz - z) || 1
  return { x, z, dirX: (nx - x) / length, dirZ: (nz - z) / length }
}

/** Side hits down a run: alternating sides, turned a little toward the middle, out of the trees. */
export function runSideHits(
  grid: Pick<TerrainGrid, 'sampleTerrain' | 'columns' | 'rows' | 'step' | 'coarse'>,
  canopy: Canopy | null,
  run: Run,
  spec: SideHits,
  avoid: (x: number, z: number) => boolean = () => false,
  maxCover = NATURAL.sideHitCover,
): Mogul[] {
  const hits: Mogul[] = []
  for (let s = spec.from, i = 0; s <= spec.to; s += spec.spacing, i++) {
    const at = along(run, s)
    if (!at) break
    // Left (-1) and right (+1) of downhill in turn; right of travel is (-dirZ, dirX).
    const side = i % 2 ? 1 : -1
    const x = at.x - at.dirZ * spec.offset * side
    const z = at.z + at.dirX * spec.offset * side
    if (!grid.sampleTerrain(x, z) || avoid(x, z)) continue
    if ([0, 4, 8].some((t) => canopyAt(grid, canopy, x + at.dirX * t, z + at.dirZ * t).cover > maxCover)) continue
    // Turned toward the middle: a hit on the left (side -1) turns right, toward (-dirZ, dirX), and the other way round.
    const turn = (side * spec.inward * Math.PI) / 180
    const dirX = at.dirX * Math.cos(turn) + at.dirZ * Math.sin(turn)
    const dirZ = -at.dirX * Math.sin(turn) + at.dirZ * Math.cos(turn)
    hits.push({ x, z, dirX, dirZ, height: lerp(spec.height[0], spec.height[1], hash2(x * 0.7, z * 1.3)), width: spec.width, uphill: spec.uphill, downhill: spec.downhill, ramp: true })
  }
  return hits
}

/** A row of rollers centred on a run's line. */
export function runRollers(run: Run, spec: Rollers): Mogul[] {
  const rollers: Mogul[] = []
  for (let k = 0; k < spec.count; k++) {
    const at = along(run, spec.from + k * spec.spacing)
    if (!at) break
    rollers.push({ x: at.x, z: at.z, dirX: at.dirX, dirZ: at.dirZ, height: spec.height, width: spec.width, uphill: spec.uphill, downhill: spec.downhill, ramp: true })
  }
  return rollers
}

/** The bowl's cornices and pillows, the side hits and the rollers. `avoid` keeps them off rock drops and other solids. */
export function buildNaturalFeatures(
  grid: Pick<TerrainGrid, 'sampleTerrain' | 'columns' | 'rows' | 'step' | 'coarse'>,
  canopy: Canopy | null,
  runs: readonly Run[],
  avoid: (x: number, z: number) => boolean = () => false,
  config = NATURAL,
): NaturalFeatures {
  const lineRuns = runs.filter((run) => run.kind === 'line')
  const rims: NaturalFeatures['rims'] = []
  const cornices: Mogul[] = []
  for (const rim of config.rims) {
    const ridge = lineRuns.find((run) => run.name === rim.ridge)
    if (!ridge) continue
    const line = ridge.parts.reduce((a, b) => (b.length > a.length ? b : a))
    const points = findRim(grid, line, rim, config.rollover, config.cornice.scanStep)
    rims.push({ name: rim.name, points })
    cornices.push(...rimCornices(grid, canopy, points, lineRuns, avoid, config.cornice))
  }
  const pillows = config.pillowAreas.flatMap((area) => areaPillows(grid, canopy, area, lineRuns, cornices, avoid, config.pillow))
  const named = (name: string) => lineRuns.find((run) => run.name === name)
  const sideHits = config.sideHits.flatMap((spec) => {
    const run = named(spec.run)
    return run ? runSideHits(grid, canopy, run, spec, avoid, config.sideHitCover) : []
  })
  const rollers = config.rollers.flatMap((spec) => {
    const run = named(spec.run)
    return run ? runRollers(run, spec).filter((b) => !avoid(b.x, b.z)) : []
  })
  const bumps = [...cornices, ...pillows, ...sideHits, ...rollers]
  // An 8 m cell index for the tree filter.
  const cells = new Map<number, Mogul[]>()
  const key = (cx: number, cz: number) => cx + cz * 65536
  for (const b of bumps) {
    const k = key(Math.floor(b.x / 8), Math.floor(b.z / 8))
    if (!cells.has(k)) cells.set(k, [])
    cells.get(k)!.push(b)
  }
  const near = (x: number, z: number) => {
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8)
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const b of cells.get(key(cx + dx, cz + dz)) ?? []) {
          const reach = Math.max(b.width, b.uphill) + 1.5
          if ((b.x - x) ** 2 + (b.z - z) ** 2 < reach * reach) return true
        }
      }
    }
    return false
  }
  return { cornices, pillows, sideHits, rollers, bumps, rims, near }
}
