/**
 * Lift lanes: short marked lanes down one side of the long traverses where the
 * black runs come back in. Ride through holding Skip and the lap ends there and
 * then, and you are on Quickdraw a few seconds from the top. No rendering.
 *
 * Stu (2026-12-06): at the bottom of the blacks off Grandfather's (Winchester,
 * Buckshot, Dirty Harry, Make My Day) and Grandmother's (Any Which Way, Jackpot,
 * Gun Slinger) "have a section that you could ride through that'll let you skip
 * to the chairlift"; boosters stay; "2 or 3 on each traverse"; a lane down the
 * side, not a gate across the trail; it takes you to the top of Quickdraw.
 */
import type { Point2, Run } from './resort'

export const SKIP_LANE = {
  /** Lane length along the trail, metres (about 3 s at the glide's cruise). */
  length: 50,
  /** Half width of the painted lane, metres. */
  halfWidth: 4.5,
  /** Lane centre from the trail's centreline, metres: inside the glide track's 16 m reach, clear of a booster's 9 m. */
  offset: 11.5,
  /** The lane starts this far past the last feeder's join, metres. */
  lead: 30,
  /** The warning board stands this far up the trail from the lane, metres. */
  warn: 100,
  /** Spacing of the lane's centre samples, metres. */
  step: 2.5,
  /** Seconds Skip is held in the lane before it fires. */
  hold: 0.45,
  /** The lift it takes you up. */
  lift: 'Quickdraw',
} as const

/** Where each lane goes: the trail, and the runs that rejoin it just before. */
export const SKIP_LANE_SPOTS: readonly { trail: string; feeders: readonly string[] }[] = [
  { trail: "Grandfather's Trail", feeders: ['Winchester', 'Buckshot'] },
  { trail: "Grandfather's Trail", feeders: ['Dirty Harry', 'Make My Day'] },
  { trail: "Grandfather's Trail", feeders: ['Peashooter', 'Magnum'] },
  { trail: "Grandmother's Trail", feeders: ['Any Which Way Glades', 'Jackpot'] },
  { trail: "Grandmother's Trail", feeders: ['Gun Slinger', 'ShootOut', 'Showdown'] },
  { trail: "Grandmother's Trail", feeders: ["Lower Hang 'em High"] },
]

export interface SkipLane {
  id: string
  trail: string
  /** The runs that come in just before it, for the sign. */
  feeders: readonly string[]
  /** Centre samples down the lane, with the unit direction of travel at each. */
  points: { x: number; z: number; dirX: number; dirZ: number }[]
  halfWidth: number
  /** +1: right of the trail going down it; -1: left. */
  side: 1 | -1
  /** The warning board, up the trail on the same side. */
  sign: { x: number; z: number; dirX: number; dirZ: number }
  /** Bounding box, for a quick reject. */
  box: { minX: number; minZ: number; maxX: number; maxZ: number }
}

/** A trail's line as one polyline with distances, downhill first. */
function measured(line: Point2[]) {
  const along = [0]
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  return { line, along, total: along[along.length - 1] }
}
type Measured = ReturnType<typeof measured>

/** The point and travel direction `s` metres down the line. */
function pointAt(m: Measured, s: number) {
  const t = Math.max(0, Math.min(m.total, s))
  let i = 1
  while (i < m.line.length - 1 && m.along[i] < t) i++
  const [ax, az] = m.line[i - 1]
  const [bx, bz] = m.line[i]
  const seg = m.along[i] - m.along[i - 1] || 1
  const k = (t - m.along[i - 1]) / seg
  return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, dirX: (bx - ax) / seg, dirZ: (bz - az) / seg }
}

/** Distance down the line of the nearest point to (x, z), and how far off it is. */
function project(m: Measured, x: number, z: number) {
  let best = { s: 0, off: Infinity }
  for (let i = 1; i < m.line.length; i++) {
    const [ax, az] = m.line[i - 1]
    const [bx, bz] = m.line[i]
    const dx = bx - ax, dz = bz - az
    const len2 = dx * dx + dz * dz || 1
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2))
    const off = Math.hypot(ax + dx * k - x, az + dz * k - z)
    if (off < best.off) best = { s: m.along[i - 1] + k * Math.sqrt(len2), off }
  }
  return best
}

/**
 * Lay the lanes. `clear(x, z)` says whether a spot is open snow (no trunk,
 * building or cliff); the lane takes the right side unless the left is
 * clearer. `avoid` are spans of the trail (metres down it) the lane must not
 * share, such as booster zones: the lane moves on past them.
 */
export function buildSkipLanes(
  runs: readonly Run[],
  heightAt: (x: number, z: number) => number,
  options: { clear?: (x: number, z: number) => boolean; boosters?: readonly { x: number; z: number; run: string; length: number }[] } = {},
): SkipLane[] {
  const clear = options.clear ?? (() => true)
  const lanes: SkipLane[] = []
  for (const spot of SKIP_LANE_SPOTS) {
    const trail = runs.find((run) => run.name === spot.trail && run.kind === 'line')
    if (!trail) continue
    let part = [...trail.parts].sort((a, b) => b.length - a.length)[0]
    if (!part || part.length < 2) continue
    if (heightAt(...part[0]) < heightAt(...part[part.length - 1])) part = [...part].reverse()
    const m = measured(part)
    // The last place one of the feeders comes in: the downhill end of each of its lines, on the trail.
    let joined = -Infinity
    for (const run of runs) {
      if (!spot.feeders.includes(run.name)) continue
      for (const line of run.parts) {
        if (line.length < 2) continue
        const end = heightAt(...line[0]) < heightAt(...line[line.length - 1]) ? line[0] : line[line.length - 1]
        const hit = project(m, end[0], end[1])
        if (hit.off < 40) joined = Math.max(joined, hit.s)
      }
    }
    if (!Number.isFinite(joined)) continue
    let start = joined + SKIP_LANE.lead
    // Boosters on this trail keep the middle of the track; the lane goes on past any it would sit beside.
    for (const booster of options.boosters ?? []) {
      if (booster.run !== spot.trail) continue
      const b = project(m, booster.x, booster.z)
      if (b.off > 20) continue
      if (start < b.s + booster.length + 4 && start + SKIP_LANE.length > b.s - 4) start = b.s + booster.length + 4
    }
    if (start + SKIP_LANE.length > m.total) continue
    const sample = (side: 1 | -1) => {
      const points: SkipLane['points'] = []
      for (let s = 0; s <= SKIP_LANE.length; s += SKIP_LANE.step) {
        const p = pointAt(m, start + s)
        // Right of the travel direction with +X east and +Z south.
        points.push({ x: p.x - p.dirZ * SKIP_LANE.offset * side, z: p.z + p.dirX * SKIP_LANE.offset * side, dirX: p.dirX, dirZ: p.dirZ })
      }
      const open = points.filter((p) => Number.isFinite(heightAt(p.x, p.z)) && clear(p.x, p.z) && clear(p.x - p.dirZ * 3 * side, p.z + p.dirX * 3 * side)).length
      return { points, open, side }
    }
    const right = sample(1)
    const left = sample(-1)
    const pick = left.open > right.open ? left : right
    const w = pointAt(m, start - SKIP_LANE.warn)
    const signOff = SKIP_LANE.offset + SKIP_LANE.halfWidth + 2
    const sign = { x: w.x - w.dirZ * signOff * pick.side, z: w.z + w.dirX * signOff * pick.side, dirX: w.dirX, dirZ: w.dirZ }
    const xs = pick.points.map((p) => p.x)
    const zs = pick.points.map((p) => p.z)
    const pad = SKIP_LANE.halfWidth
    lanes.push({
      id: `lift-lane-${lanes.length}`,
      trail: spot.trail,
      feeders: spot.feeders,
      points: pick.points,
      halfWidth: SKIP_LANE.halfWidth,
      side: pick.side,
      sign,
      box: { minX: Math.min(...xs) - pad, minZ: Math.min(...zs) - pad, maxX: Math.max(...xs) + pad, maxZ: Math.max(...zs) + pad },
    })
  }
  return lanes
}

/** The lane the point is in, if any. */
export function laneAt(lanes: readonly SkipLane[], x: number, z: number): SkipLane | null {
  for (const lane of lanes) {
    const { box } = lane
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue
    const reach = lane.halfWidth * lane.halfWidth
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1], b = lane.points[i]
      const dx = b.x - a.x, dz = b.z - a.z
      const len2 = dx * dx + dz * dz || 1
      const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2))
      if ((a.x + dx * k - x) ** 2 + (a.z + dz * k - z) ** 2 <= reach) return lane
    }
  }
  return null
}

/** The nearest point on the lane's centre line to (x, z). */
export function laneCentre(lane: SkipLane, x: number, z: number): { x: number; z: number } {
  let best = { x: lane.points[0].x, z: lane.points[0].z }
  let bestSq = Infinity
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], b = lane.points[i]
    const dx = b.x - a.x, dz = b.z - a.z
    const len2 = dx * dx + dz * dz || 1
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2))
    const px = a.x + dx * k, pz = a.z + dz * k
    const sq = (px - x) ** 2 + (pz - z) ** 2
    if (sq < bestSq) ((bestSq = sq), (best = { x: px, z: pz }))
  }
  return best
}

/**
 * The glide track with the lanes laid in: inside a lane, hands-off steering
 * keeps to the lane rather than easing back to the middle of the trail, so
 * letting go of the stick to hold Skip does not drift you out of it.
 */
export function glideWithLanes<T extends { toX?: number; toZ?: number }>(at: (x: number, z: number) => T | null, lanes: readonly SkipLane[]) {
  return (x: number, z: number): T | null => {
    const track = at(x, z)
    if (!track || !lanes.length) return track
    const lane = laneAt(lanes, x, z)
    if (!lane) return track
    const c = laneCentre(lane, x, z)
    return { ...track, toX: c.x - x, toZ: c.z - z }
  }
}

/**
 * The hold toward a skip, frame by frame: it fills while Skip is held inside a
 * lane (a press started up the trail counts once you are in), empties at once
 * when let go or out of the lane, and fires once per lane visit.
 */
export function createLaneHold(seconds: number = SKIP_LANE.hold) {
  let held = 0
  let fired = false
  return {
    /** `inLane` and `pressed` this frame; true on the frame it fires. */
    update(dt: number, inLane: boolean, pressed: boolean): boolean {
      if (!inLane) {
        held = 0
        fired = false
        return false
      }
      if (!pressed || fired) {
        held = 0
        return false
      }
      held += dt
      if (held < seconds) return false
      fired = true
      held = 0
      return true
    },
    get progress() {
      return Math.min(1, held / seconds)
    },
    reset() {
      held = 0
      fired = false
    },
  }
}
