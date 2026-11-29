/**
 * Pure helpers for the touch layer (player/input.ts), kept apart so they can be unit tested.
 *
 * The stick floats: it starts wherever the thumb lands and, once pushed past full deflection,
 * its centre is dragged along behind the thumb. Linking turns then only needs the thumb to
 * travel one stick width the other way, wherever it wandered to (0.9.73 needed it to come all
 * the way back past the first touch point).
 *
 * The right thumb's buttons are tested by position on every move, not by pointer capture, so
 * one thumb can slide from Jump (releasing it pops) straight onto a grab, and a thumb on the
 * seam between the two grab buttons holds both hands (truck driver).
 */

export interface StickState {
  /** Where the stick's centre is now, CSS px. */
  ox: number
  oy: number
  /** -1..1 each, after the dead zone. +x right, +y down (screen). */
  x: number
  y: number
}

/** Centre dead zone as a share of the range: a resting thumb's wobble is not an edge. Guess, tune in play. */
export const STICK_DEADZONE = 0.08

/** The stick after the thumb moved to (px, py). Range is full deflection in px. */
export function dragStick(ox: number, oy: number, px: number, py: number, range: number, deadzone = STICK_DEADZONE): StickState {
  let dx = px - ox
  let dy = py - oy
  const length = Math.hypot(dx, dy)
  // Past full deflection the centre follows the thumb, so the way back is always one range.
  if (length > range) {
    const pull = (length - range) / length
    ox += dx * pull
    oy += dy * pull
    dx = px - ox
    dy = py - oy
  }
  const shape = (v: number) => {
    const a = Math.abs(v) / range
    if (a <= deadzone) return 0
    return Math.sign(v) * Math.min(1, (a - deadzone) / (1 - deadzone))
  }
  return { ox, oy, x: shape(dx), y: shape(dy) }
}

export interface HoldTarget<K extends string> {
  kind: K
  /** Centre and radius, CSS px. */
  cx: number
  cy: number
  r: number
}

/** A press this far outside a button's edge (share of its radius) still counts: thumbs are wide. */
export const HIT_SLOP = 0.25
/** The seam between the two grab buttons: off both faces but within this share of both radii, both are held. */
export const SEAM_REACH = 1.9

/**
 * Which buttons a thumb at (px, py) holds: the nearest one it is on (with slop), or both grab
 * hands when it sits on the seam between them.
 */
export function holdsAt<K extends string>(px: number, py: number, targets: HoldTarget<K>[], pair: [K, K] | null = null): K[] {
  const scored = targets.map((t) => ({ t, d: Math.hypot(px - t.cx, py - t.cy) / t.r }))
  if (pair) {
    const a = scored.find((s) => s.t.kind === pair[0])
    const b = scored.find((s) => s.t.kind === pair[1])
    if (a && b && a.d > 1 && b.d > 1 && a.d <= SEAM_REACH && b.d <= SEAM_REACH) {
      // Only on the seam itself: closer to the line between them than to anything else.
      const others = scored.filter((s) => s !== a && s !== b && s.d <= 1 + HIT_SLOP)
      if (!others.length) return [pair[0], pair[1]]
    }
  }
  let best: { t: HoldTarget<K>; d: number } | null = null
  for (const s of scored) if (s.d <= 1 + HIT_SLOP && (!best || s.d < best.d)) best = s
  return best ? [best.t.kind] : []
}
