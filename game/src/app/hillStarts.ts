/**
 * Start wands on the hill (goals plan step 4, issue #175): a timed run or a
 * park attack starts where you ski instead of only from the menu.
 *
 * Each start is a wand across the top of the run with a banner over it. You
 * opt in the way you would at a real start: stop (or slow right down) in the
 * box just above the wand, then push off through it. Skiing straight past at
 * speed starts nothing, so a free-ski lap off the lift top is never hijacked.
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
  /** Below this speed in the box, a push through the wand starts the run (m/s). */
  primeSpeed: 2.5,
  /** Leave the box by this much more and the start is forgotten, metres. */
  slack: 4,
}

export type HillStartEvent = { type: 'primed'; start: HillStart } | { type: 'go'; start: HillStart }

/** Where a point sits against a start: metres down the run past the wand, and metres off its middle. */
export function againstStart(start: HillStart, x: number, z: number): { along: number; across: number } {
  const dx = x - start.x
  const dz = z - start.z
  return { along: dx * start.dirX + dz * start.dirZ, across: Math.abs(dx * start.dirZ - dz * start.dirX) }
}

/**
 * Watches the rider against every start. `step` returns `primed` the frame the
 * rider settles in a start box (show the cue) and `go` the frame they push
 * through the wand after that.
 */
export function createHillStarts(starts: readonly HillStart[]) {
  let primed: HillStart | null = null
  let last: { along: number } | null = null
  return {
    starts,
    get primed() {
      return primed
    },
    /** `free`: free skiing, not on a lift or in a menu. Anything else forgets a primed start. */
    step(rider: { x: number; z: number; speed: number; grounded: boolean }, free: boolean): HillStartEvent | null {
      if (!free) {
        primed = null
        last = null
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
      if (!rider.grounded || rider.speed > HILL_START.primeSpeed) return null
      for (const start of starts) {
        const at = againstStart(start, rider.x, rider.z)
        if (at.along < -HILL_START.box || at.along >= 0 || at.across > HILL_START.halfWidth) continue
        primed = start
        last = { along: at.along }
        return { type: 'primed', start }
      }
      return null
    },
  }
}
