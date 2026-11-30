import { isUnnamedRun, nearestOnPolyline, pointAlong, type Point2, type Run } from './resort'

/**
 * The direction board at the top of Quickdraw: one tall timber board just
 * past the unload, facing riders as they come off the chair, listing every
 * named run that leaves the summit with its difficulty and an arrow pointing
 * the way it goes from where the rider stands (Stu, 2026-11-28: "the signage
 * can be fixed, there's just a lot of overlapping things"; one board instead
 * of a clump of trail heads).
 *
 * Pure data; `render/scenery/summitBoardView.ts` draws it.
 */
export interface BoardExit {
  name: string
  difficulty: string
  /**
   * Where the run goes, seen by a rider reading the board: radians from
   * straight ahead, positive to the rider's right.
   */
  turn: number
}

export interface SummitBoard {
  x: number
  z: number
  /** three.js yaw of the painted face: it looks back along (sin, cos) toward the reader. */
  yaw: number
  exits: BoardExit[]
}

/** Runs that start this close to the lift top are summit exits, metres. */
export const SUMMIT_EXIT_RADIUS = 30
/** How far down each run the arrow aims, metres: past the first bend of the plateau. */
const AIM = 45
/** Board distance ahead of the unload spot, metres (far enough that the arrival camera, behind the rider, does not end up beside it), and how far it may swing off straight ahead. */
const AHEAD = [16, 18, 20] as const
const SWING = [0.35, 0.5, 0.65, 0.8, -0.35, -0.5, -0.65, -0.8] as const
/** The board stands at least this far from any run's centre line, metres. */
const CLEAR = 5

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Named lines with a part starting within `radius` of the lift top, one per name; that part comes first. */
export function summitExits(runs: readonly Run[], top: Point2, radius = SUMMIT_EXIT_RADIUS): Run[] {
  const seen = new Set<string>()
  const out: Run[] = []
  for (const run of runs) {
    if (run.kind !== 'line' || isUnnamedRun(run.name) || seen.has(run.name)) continue
    // A run may reach the summit by a second part (Juniper's link from the top).
    const part = run.parts.find((p) => p.length >= 2 && Math.hypot(p[0][0] - top[0], p[0][1] - top[1]) <= radius)
    if (!part) continue
    seen.add(run.name)
    out.push(part === run.parts[0] ? run : { ...run, parts: [part] })
  }
  return out
}

/**
 * Place the board for a rider standing at `spot` facing `face` (a travel yaw:
 * (sin, cos) in x, z): a few metres ahead and to one side, clear of the run
 * lines and anything `blocked`, facing the rider.
 */
export function placeSummitBoard(
  runs: readonly Run[],
  top: Point2,
  spot: { x: number; z: number; face: number },
  blocked: (x: number, z: number) => boolean = () => false,
): SummitBoard | null {
  const exits = summitExits(runs, top)
  if (!exits.length) return null
  const lines = runs.filter((r) => r.kind === 'line').flatMap((r) => r.parts).filter((p) => p.some(([x, z]) => Math.hypot(x - spot.x, z - spot.z) < 120))
  let best: { x: number; z: number; score: number } | null = null
  for (const ahead of AHEAD) {
    for (const swing of SWING) {
      const yaw = spot.face + swing
      const x = spot.x + Math.sin(yaw) * ahead
      const z = spot.z + Math.cos(yaw) * ahead
      if (blocked(x, z)) continue
      const clear = lines.length ? Math.min(...lines.map((line) => Math.sqrt(nearestOnPolyline(x, z, line).distanceSq))) : 99
      if (clear < CLEAR) continue
      // Nearer and straighter ahead reads best; clearance breaks ties.
      const score = -Math.abs(swing) * 6 - ahead * 0.3 + Math.min(clear, 15) * 0.2
      if (!best || score > best.score) best = { x, z, score }
    }
  }
  if (!best) return null
  const { x, z } = best
  // The reader looks from the spot toward the board.
  const reading = Math.atan2(x - spot.x, z - spot.z)
  const ordered = exits
    .map((run) => {
      const [ax, az] = pointAlong(run.parts[0], AIM)
      // Travel yaws turn left as they grow (+Z to +X), so the rider's right is the negative side.
      const turn = -wrap(Math.atan2(ax - spot.x, az - spot.z) - reading)
      return { name: run.name, difficulty: run.difficulty ?? '', turn }
    })
    .sort((a, b) => a.turn - b.turn)
  return { x, z, yaw: Math.atan2(spot.x - x, spot.z - z), exits: ordered }
}
