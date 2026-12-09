import { pointAlong, runHalfWidth, type Run } from './resort'
import { surfaceAt, SurfaceId, type SurfaceField } from './surface'
import type { TerrainGrid } from './terrainGrid'
import type { SampleTerrain } from '../sim'

export interface Mogul {
  x: number
  z: number
  height: number
  dirX: number
  dirZ: number
  width: number
  uphill: number
  downhill: number
  /** A jump built from a bump (the mogul comp's airs): the physics does not soak up its launch. */
  ramp?: boolean
}

/** A point in the same asymmetric footprint the physics uses. */
export function pointOnMogul(bump: Mogul, across: number, along: number): [number, number] {
  const u = across * bump.width
  const v = along * (along > 0 ? bump.downhill : bump.uphill)
  return [bump.x + u * bump.dirZ + v * bump.dirX, bump.z - u * bump.dirX + v * bump.dirZ]
}

/**
 * Bump shapes. Moguls are the deep, regular rows skiers cut on steep ungroomed
 * runs. Chop is what an ungroomed run that is not a mogul field gets after a
 * few days: lower, looser, uneven bumps (about 0.2 to 0.4 m) in more, closer lanes.
 *
 * Mogul layout pass (0.9.72, Stu 2026-11-29: "the layout of them could use a pass
 * over in their size and kind of rhythm"). Before, crests ran 0.5 to 0.94 m at
 * random from bump to bump, rows wandered by 0.6 m and lanes by 0.9 m, and the
 * bumps were islands on flat snow, so a rhythm of turns met a different bump
 * every time and a tall one now and then kicked the rider off. Now the field is
 * an even staggered grid (each row shifted half a lane, so the troughs between
 * bumps zigzag down the hill one turn per row), the bumps touch across the row,
 * crests are 0.6 to 0.72 m and drift slowly along a lane instead of jumping,
 * and the downhill side is less steep, so a crest throws the rider less.
 *
 * Run character (2026-11-30, #168 to #170): the run footage
 * (docs/review/apex-video) tells the bump runs apart, so a few runs get their
 * own field (corrections RUN_STYLE `mogulShape`). Gunbarrel is "heavily
 * moguled ... a real Gunbarrel": `heavy` bumps stand taller and further apart,
 * with deeper troughs between. Mini-Colorado is "a tight glade with deep soft
 * moguls": `deep` bumps are nearly as tall in shorter rows and narrower lanes,
 * for quick turns. Under the chair the bumps are "soft irregular traffic bumps
 * (not zipper lines)": `traffic` keeps the even rows (one turn per row), but
 * its lanes wander slowly across the run and crests vary a little more, with
 * no tall ones. The rest keep the even field.
 */
export const BUMPS = {
  mogul: { start: 20, row: 4.6, laneGap: 4.4, rowShift: 2.2, height: 0.66, heightVary: 0.06, width: 2.2, uphill: 2.5, downhill: 2.2 },
  heavy: { start: 20, row: 5.4, laneGap: 5, rowShift: 2.5, height: 0.8, heightVary: 0.06, width: 2.5, uphill: 2.9, downhill: 2.5 },
  deep: { start: 14, row: 4.2, laneGap: 4, rowShift: 2, height: 0.74, heightVary: 0.05, width: 2, uphill: 2.3, downhill: 2 },
  chop: { start: 15, row: 4.4, laneGap: 3.6, rowShift: 2.6, height: 0.3, heightVary: 0.1, width: 1.75, uphill: 2.2, downhill: 1.6 },
} as const

/** A run's own mogul field (corrections RUN_STYLE): `traffic` is the even field with wandering lanes. */
export type MogulShape = NonNullable<Run['mogulShape']>

/** How loose a field is: row jitter, sideways scatter, along-the-run stagger, slow lane wander and crest variety, metres. */
const LOOSENESS = {
  even: { row: 0.15, scatter: 0.18, stagger: 0.12, wander: 0, heightVary: 0 },
  traffic: { row: 0.45, scatter: 0.35, stagger: 0.3, wander: 0.8, heightVary: 0.05 },
} as const

/** The bump spec for a run: chop, its own mogul shape, or the even field. */
export function mogulSpec(run: Pick<Run, 'moguls' | 'chop' | 'mogulShape'>) {
  if (!run.moguls) return BUMPS.chop
  return run.mogulShape === 'heavy' || run.mogulShape === 'deep' ? BUMPS[run.mogulShape] : BUMPS.mogul
}

/** Lanes across a run: three on a normal mogul run, more on wide ones so the field fills most of the run. */
export function mogulLanes(run: Run): number {
  const half = runHalfWidth(run)
  if (run.chop && !run.moguls) return Math.max(3, 2 * Math.floor((half * 0.6) / BUMPS.chop.laneGap) + 1)
  return Math.max(3, 2 * Math.floor((half * 0.62) / mogulSpec(run).laneGap) + 1)
}

/**
 * Staggered, irregular rows along mapped mogul (and chop) runs, with smoother
 * shoulders. `extra` bumps join the field as they are: snow features found
 * elsewhere (the bowl's cornices and pillows, world/naturalFeatures.ts).
 * Mapped bumps skip whatever `avoid` covers, so pass the features' area there.
 */
export function buildMoguls(grid: TerrainGrid, runs: Run[], surface: SurfaceField, avoid?: (x: number, z: number) => boolean, extra: readonly Mogul[] = []) {
  const bumps: Mogul[] = []
  // Overlap check while placing: one bump where mapped runs share a centreline.
  const placed = new Map<string, Mogul[]>()
  const cell = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`
  // Look in the neighbouring cells too, so a bump just across a cell edge still counts.
  const near = (x: number, z: number) =>
    [-1.5, 0, 1.5].some((ox) => [-1.5, 0, 1.5].some((oz) => placed.get(cell(x + ox, z + oz))?.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < 1.5 ** 2)))
  for (const run of runs) {
    if (!(run.moguls || run.chop) || run.kind !== 'line') continue
    const chop = !run.moguls
    const spec = mogulSpec(run)
    const loose = LOOSENESS[run.mogulShape === 'traffic' ? 'traffic' : 'even']
    // A softer field (a bowl) keeps the rows and lanes of a mogul run with lower crests.
    const scale = run.moguls ? run.mogulScale ?? 1 : 1
    const lanes = mogulLanes(run)
    const inSpan = run.mogulSpan ? spanTest(run.parts[0], run.mogulSpan, runHalfWidth(run) + 10) : null
    const offsets = Array.from({ length: lanes }, (_, i) => i - (lanes - 1) / 2)
    for (const line of run.parts) {
      for (let row = 0; ; row++) {
        const distance = spec.start + row * spec.row + Math.sin(row * 1.64) * (chop ? 0.62 : loose.row)
        const [x, z] = pointAlong(line, distance)
        const [nx, nz] = pointAlong(line, distance + 1)
        const length = Math.hypot(nx - x, nz - z)
        if (length < 0.01) break
        const dirX = (nx - x) / length, dirZ = (nz - z) / length
        // Rows into the field: a field that starts partway down (mogulSpan) grows from its own first row.
        const rowsIn = run.mogulSpan && line === run.parts[0] ? Math.max(0, (distance - run.mogulSpan.from) / spec.row) : row
        for (const lane of offsets) {
          const shape = row * 1.73 + lane * 2.4 + x * 0.015
          // Chop is looser: more sideways scatter and some gaps in each row.
          if (chop && Math.sin(shape * 2.9 + z * 0.031) > 0.55) continue
          // Traffic lanes wander across the run over about 140 m, each to its own beat.
          const wander = loose.wander * Math.sin(distance * 0.045 + lane * 2.1)
          const scatter = chop ? 1.2 * Math.sin(shape * 1.9) : loose.scatter * Math.sin(shape) + wander
          const side = lane * spec.laneGap + (row % 2 - 0.5) * spec.rowShift + scatter
          const stagger = (chop ? 1.1 : loose.stagger) * Math.cos(shape * 1.2)
          const bx = x + side * dirZ + dirX * stagger
          const bz = z - side * dirX + dirZ * stagger
          if (surfaceAt(surface, bx, bz) !== SurfaceId.powder || !Number.isFinite(grid.heightAt(bx, bz)) || avoid?.(bx, bz)) continue
          if (inSpan && !inSpan(bx, bz)) continue
          // Mapped runs can share a centreline. Plant one bump where they overlap.
          if (near(bx, bz)) continue
          // Moguls grow where the slope is steep: on a gentle pitch (and in the first rows of a
          // field) they are lower, so a rider who stops there is not boxed into a hollow.
          const ground = grid.sampleTerrain(bx, bz)
          const slopeDeg = ground ? (Math.acos(Math.min(1, ground.normal.y)) * 180) / Math.PI : 20
          const grow = chop ? 1 : Math.min(1, Math.max(0.5, (slopeDeg - 8) / 8)) * Math.min(1, 0.45 + rowsIn * 0.2)
          const bump = {
            x: bx, z: bz, dirX, dirZ,
            // Chop varies bump to bump. Mogul crests drift slowly down each lane (a few rows
            // from a little lower to a little higher) so the rhythm holds from one bump to the next;
            // traffic bumps add a little bump-to-bump variety on top, never above the field's tallest.
            height: (chop
              ? spec.height + spec.heightVary * Math.sin(shape * 0.86)
              : spec.height + spec.heightVary * Math.sin(row * 0.45 + lane * 1.9) - loose.heightVary * (1 + Math.sin(shape * 0.86))) * scale * grow,
            width: spec.width + (chop ? 0.24 : 0.08) * Math.cos(shape),
            uphill: spec.uphill + (chop ? 0.25 : 0.1) * Math.sin(shape),
            downhill: spec.downhill + (chop ? 0.22 : 0.08) * Math.cos(shape * 0.61),
          }
          bumps.push(bump)
          const key = cell(bx, bz)
          if (!placed.has(key)) placed.set(key, [])
          placed.get(key)!.push(bump)
        }
      }
    }
  }
  bumps.push(...extra)
  let field = bumpField(bumps)
  const sampleTerrain: SampleTerrain = (x, z) => {
    const base = grid.sampleTerrain(x, z)
    return base ? field.apply(base, x, z) : base
  }
  return {
    bumps,
    sampleTerrain,
    onMogul: (x: number, z: number) => (field.profile(x, z)?.rise ?? 0) > 0.07,
    /**
     * Flatten the bumps whose centre `cleared` covers (a race track while its
     * event runs), or put every bump back with null. Returns the bumps that
     * stay, for the view.
     */
    clear(cleared: ((x: number, z: number) => boolean) | null): readonly Mogul[] {
      const kept = cleared ? bumps.filter((bump) => !cleared(bump.x, bump.z)) : bumps
      field = bumpField(kept)
      return kept
    },
  }
}

/**
 * True for points beside the `from` to `to` stretch of `line` (metres along it), no further than
 * `reach` metres out to the side: where a run's mogul field lies (Run.mogulSpan).
 */
export function spanTest(line: readonly [number, number][], span: { from: number; to: number }, reach: number) {
  const starts: number[] = [0]
  for (let i = 1; i < line.length; i++) starts.push(starts[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  return (x: number, z: number) => {
    let best = Infinity, along = 0
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i]
      const dx = bx - ax, dz = bz - az
      const length2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2))
      const d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2
      if (d < best) ((best = d), (along = starts[i - 1] + t * Math.sqrt(length2)))
    }
    return best <= reach * reach && along >= span.from && along <= span.to
  }
}

/**
 * A bump list as terrain: the rise and slope of the highest bump at a point
 * (looked up in an 8 m cell index), and `apply`, which raises a terrain sample
 * by it and tilts its normal. Used for the mapped mogul runs and for event
 * courses (the mogul comp) laid on top of the terrain while they run.
 */
export function bumpField(bumps: readonly Mogul[]) {
  const cells = new Map<number, Mogul[]>()
  // Numeric cell keys: the profile runs for every terrain sample the physics takes.
  const key = (cx: number, cz: number) => cx + cz * 65536
  for (const bump of bumps) {
    const radius = Math.max(bump.width, bump.uphill, bump.downhill)
    for (let cz = Math.floor((bump.z - radius) / 8); cz <= Math.floor((bump.z + radius) / 8); cz++) {
      for (let cx = Math.floor((bump.x - radius) / 8); cx <= Math.floor((bump.x + radius) / 8); cx++) {
        const k = key(cx, cz)
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k)!.push(bump)
      }
    }
  }
  const profile = (x: number, z: number) => {
    const nearby = cells.get(key(Math.floor(x / 8), Math.floor(z / 8)))
    if (!nearby) return null
    let rise = 0, dx = 0, dz = 0, ramp = false
    for (const bump of nearby) {
      const ex = x - bump.x, ez = z - bump.z
      const along = ex * bump.dirX + ez * bump.dirZ
      const length = along > 0 ? bump.downhill : bump.uphill
      const u = (ex * bump.dirZ - ez * bump.dirX) / bump.width, v = along / length
      const t = 1 - u * u - v * v
      if (t <= 0 || bump.height * t * t <= rise) continue
      rise = bump.height * t * t
      ramp = bump.ramp === true
      const du = -4 * bump.height * t * u / bump.width
      const dv = -4 * bump.height * t * v / length
      dx = du * bump.dirZ + dv * bump.dirX
      dz = -du * bump.dirX + dv * bump.dirZ
    }
    return rise > 0 ? { rise, dx, dz, ramp } : null
  }
  type Sample = NonNullable<ReturnType<SampleTerrain>>
  const apply = (base: Sample, x: number, z: number): Sample => {
    const bump = profile(x, z)
    if (!bump) return base
    const gx = -base.normal.x / base.normal.y + bump.dx
    const gz = -base.normal.z / base.normal.y + bump.dz
    const length = Math.hypot(gx, 1, gz)
    return {
      ...base,
      height: base.height + bump.rise,
      mogulHeight: (base.mogulHeight ?? 0) + bump.rise,
      normal: { x: -gx / length, y: 1 / length, z: -gz / length },
      baseNormal: base.baseNormal ?? base.normal,
      ...(bump.ramp || base.ramp ? { ramp: true } : {}),
    }
  }
  return { bumps, profile, apply }
}
