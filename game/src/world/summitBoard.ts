import { nearestOnPolyline, pointAlong, type Lift, type Point2, type Run } from './resort'

/**
 * The direction board at the top of a lift: one tall timber board some 35 m
 * past the unload, facing the chairs, that lists every run leaving the top
 * with its difficulty symbol and an arrow toward where that run goes. It is
 * the first thing a skier reads off the chair, so each arrow is measured from
 * the run itself: follow it and you are on the run it names.
 */
export const SUMMIT_BOARD = {
  /** A run leaves the top if its first point is within this of the lift top, metres. */
  exitWithin: 30,
  /** The arrow points at the run this far down it, metres. */
  aim: 60,
  /**
   * The board stands this far from the lift top, metres: past the spot where
   * riders come to rest off the chair (up to 14 m out) and the 16 m of room
   * the unload looks for around it (app/liftExit.ts), so it never crowds the
   * unload or changes which way riders come off.
   */
  rings: [33, 36, 39],
  /** Only look this far either side of the way the chairs travel, degrees. */
  spread: 75,
  /** Keep the board at least this far from every run centreline if a spot allows it, metres. */
  clear: 9,
  /** And this far from the lift line. */
  liftClear: 8,
  /** A lift top with fewer exits than this gets no board (the trail-head boards are enough). */
  minExits: 3,
} as const

export interface BoardEntry {
  name: string
  difficulty: string | null
  /**
   * Where the run goes as someone reading the board sees it, degrees:
   * 0 is straight ahead (past the board), 90 to their right, -90 to their
   * left, 180 behind them.
   */
  turn: number
  /** Compass bearing from the lift top to the run's aim point, degrees (0 north, 90 east). */
  bearing: number
}

export interface DirectionBoard {
  lift: string
  x: number
  z: number
  /** Direction the painted face looks, radians: atan2(dx, dz), toward the lift top. */
  yaw: number
  /** Left to right as the reader sees them. */
  entries: BoardEntry[]
}

const UNNAMED = /^unnamed/i

/** Names that never go on a sign: OSM's nameless ways and the LiDAR traces nobody has named yet. */
export function isUnnamedRun(name: string | null | undefined): boolean {
  return !name || UNNAMED.test(name)
}

const bearingOf = (dx: number, dz: number) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** The named runs that start at this lift's top, each once. */
export function liftExits(lift: Pick<Lift, 'top'>, runs: readonly Run[]): Run[] {
  const seen = new Set<string>()
  const exits: Run[] = []
  for (const run of runs) {
    if (run.kind !== 'line' || isUnnamedRun(run.name) || seen.has(run.name)) continue
    const head = run.parts[0]?.[0]
    if (!head || run.parts[0].length < 2) continue
    if (Math.hypot(head[0] - lift.top[0], head[1] - lift.top[1]) > SUMMIT_BOARD.exitWithin) continue
    seen.add(run.name)
    exits.push(run)
  }
  return exits
}

/**
 * Where the board at this lift's top stands and what it says, or null when
 * the top has too few exits to need one. `onGround` rejects spots off the
 * terrain.
 */
export function directionBoard(
  lift: Pick<Lift, 'name' | 'top' | 'bottom'>,
  runs: readonly Run[],
  onGround: (x: number, z: number) => boolean = () => true,
): DirectionBoard | null {
  const exits = liftExits(lift, runs)
  if (exits.length < SUMMIT_BOARD.minExits) return null
  const [tx, tz] = lift.top
  const travel = bearingOf(tx - lift.bottom[0], tz - lift.bottom[1])
  const lines = runs.filter((run) => run.kind === 'line').flatMap((run) => run.parts.filter((part) => part.length >= 2))
  const liftLine: Point2[] = [lift.bottom, lift.top]
  let best: { x: number; z: number; score: number } | null = null
  for (const ring of SUMMIT_BOARD.rings) {
    for (let off = -SUMMIT_BOARD.spread; off <= SUMMIT_BOARD.spread; off += 5) {
      const b = ((travel + off) * Math.PI) / 180
      const x = tx + Math.sin(b) * ring, z = tz - Math.cos(b) * ring
      if (!onGround(x, z)) continue
      if (Math.sqrt(nearestOnPolyline(x, z, liftLine).distanceSq) < SUMMIT_BOARD.liftClear) continue
      const clear = Math.min(...lines.map((line) => Math.sqrt(nearestOnPolyline(x, z, line).distanceSq)))
      // Clear of the runs first; then straight ahead of the chair and close to it.
      const score = Math.min(clear, SUMMIT_BOARD.clear) * 10 - Math.abs(off) * 0.05 - ring * 0.2
      if (!best || score > best.score) best = { x, z, score }
    }
  }
  if (!best) return null
  const { x, z } = best
  // The reader stands between the lift top and the board, looking at it.
  const ahead = bearingOf(x - tx, z - tz)
  const entries = exits.map((run): BoardEntry => {
    const [ax, az] = pointAlong(run.parts[0], SUMMIT_BOARD.aim)
    const bearing = bearingOf(ax - tx, az - tz)
    return { name: run.name, difficulty: run.difficulty ?? null, bearing, turn: wrap(bearing - ahead) }
  })
  // Left to right as read: hard left first, hard right last, behind-you entries by which side they fall.
  entries.sort((a, b) => a.turn - b.turn)
  return { lift: lift.name, x, z, yaw: Math.atan2(tx - x, tz - z), entries }
}
