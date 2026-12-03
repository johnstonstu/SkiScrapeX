/**
 * Start wands on the hill (goals plan step 4, issue #175): a timed run or a
 * park attack starts where you ski instead of only from the menu.
 *
 * Each start is a wand across the top of the run with a banner over it. You
 * opt in the way you would at a real start: stop in the box just above the
 * wand, then push off through it. Skiing past, or gliding slowly through as you
 * leave a lift, starts nothing, and wands stand clear of the lift tops, so a
 * free-ski lap off the lift is never hijacked.
 *
 * Pure: no Three.js, no DOM.
 */
export interface HillStart {
  id: string
  kind: 'time' | 'park'
  /** Run or park name, for the cue. */
  name: string
  /** The wand's middle. */
  x: number
  z: number
  /** Unit vector down the run through the wand. */
  dirX: number
  dirZ: number
}

export const HILL_START = {
  /** Half the width of the wand, metres. */
  halfWidth: 5,
  /** The start box: this far above the wand. */
  box: 9,
  /**
   * Stopped in the box (below this speed, m/s) for `dwell` seconds primes the start. A
   * deliberate stop, not a slow glide: riders leave a chair at about 2 m/s and a T-bar at
   * 0.6, and the playtest (2026-11-30) found the Quickdraw unload ending inside the
   * Grandfather's Trail box, so every lap off the chair started a timed run.
   */
  stopSpeed: 1.2,
  dwell: 0.5,
  /** Leave the box by this much more and the start is forgotten, metres. */
  slack: 4,
  /** No part of a start box comes nearer than this to the top of a lift, where people step off and stand about (metres). */
  liftClear: 25,
  /** The wand's least distance down its line, metres. */
  minAlong: 4,
}

/**
 * How far down `line` (metres) the wand stands: the first spot from `minAlong`
 * where the whole start box above it keeps `liftClear` from every lift top, so
 * nobody stepping off a lift stands in a box (and no banner fills the arrival).
 */
export function wandDistance(line: readonly (readonly [number, number])[], liftTops: readonly (readonly [number, number])[], knobs = HILL_START): number {
  const along = (distance: number): [number, number] => {
    let left = Math.max(0, distance)
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]
      const [bx, bz] = line[i]
      const length = Math.hypot(bx - ax, bz - az)
      if (left <= length || i === line.length - 1) {
        const t = length > 0 ? Math.min(1, left / length) : 0
        return [ax + (bx - ax) * t, az + (bz - az) * t]
      }
      left -= length
    }
    return [line[0][0], line[0][1]]
  }
  let total = 0
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
  const clear = (distance: number) => {
    for (let back = 0; back <= knobs.box; back += 1.5) {
      const [x, z] = along(distance - back)
      if (liftTops.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < knobs.liftClear)) return false
    }
    return true
  }
  // Stay in the top third of the run (and within 60 m of its head): a start further down is not the run's start.
  const limit = Math.min(knobs.minAlong + 60, total / 3)
  for (let distance = knobs.minAlong; distance <= limit; distance += 1) if (clear(distance)) return distance
  return knobs.minAlong
}

export type HillStartEvent = { type: 'primed'; start: HillStart } | { type: 'go'; start: HillStart }

/** Where a point sits against a start: metres down the run past the wand, and metres off its middle. */
export function againstStart(start: HillStart, x: number, z: number): { along: number; across: number } {
  const dx = x - start.x
  const dz = z - start.z
  return { along: dx * start.dirX + dz * start.dirZ, across: Math.abs(dx * start.dirZ - dz * start.dirX) }
}

/**
 * Watches the rider against every start. `step` returns `primed` once the rider
 * has stood still in a start box for `dwell` seconds (show the cue) and `go`
 * the frame they push through the wand after that.
 */
export function createHillStarts(starts: readonly HillStart[]) {
  let primed: HillStart | null = null
  let last: { along: number } | null = null
  /** The box the rider is stopped in and for how long. */
  let stopped: { start: HillStart; seconds: number } | null = null
  const boxAt = (x: number, z: number) =>
    starts.find((start) => {
      const at = againstStart(start, x, z)
      return at.along >= -HILL_START.box && at.along < 0 && at.across <= HILL_START.halfWidth
    }) ?? null
  return {
    starts,
    get primed() {
      return primed
    },
    /** `free`: free skiing, not on a lift or in a menu. Anything else forgets a primed start. `dt`: seconds since the last step. */
    step(rider: { x: number; z: number; speed: number; grounded: boolean }, free: boolean, dt = 1 / 60): HillStartEvent | null {
      if (!free) {
        primed = null
        last = null
        stopped = null
        return null
      }
      if (primed) {
        const at = againstStart(primed, rider.x, rider.z)
        const before = last?.along ?? at.along
        last = { along: at.along }
        if (before < 0 && at.along >= 0 && at.across <= HILL_START.halfWidth) {
          const start = primed
          primed = null
          last = null
          return { type: 'go', start }
        }
        if (at.along < -HILL_START.box - HILL_START.slack || at.along > 0 || at.across > HILL_START.halfWidth + HILL_START.slack) {
          primed = null
          last = null
        }
        return null
      }
      const inBox = rider.grounded && rider.speed <= HILL_START.stopSpeed ? boxAt(rider.x, rider.z) : null
      if (!inBox || inBox !== stopped?.start) stopped = inBox ? { start: inBox, seconds: 0 } : null
      if (!stopped) return null
      stopped.seconds += dt
      if (stopped.seconds < HILL_START.dwell) return null
      primed = stopped.start
      stopped = null
      last = { along: againstStart(primed, rider.x, rider.z).along }
      return { type: 'primed', start: primed }
    },
  }
}
