/** How long a hold takes to drop a session marker, ms. A shorter press is a tap. Guess, tune in play. */
export const MARKER_HOLD_MS = 500

export type HoldTapEvent = 'tap' | 'hold' | null

/**
 * One button that does two things: a short tap, or a hold past `holdMs`.
 * The hold fires while the button is still down (so the player sees it land);
 * releasing after a hold does nothing more.
 */
export function createHoldTap(holdMs = MARKER_HOLD_MS) {
  let downAt: number | null = null
  let fired = false
  return {
    /** Feed the button state every frame. Returns what happened this frame. */
    update(down: boolean, now: number): HoldTapEvent {
      if (down) {
        if (downAt === null) {
          downAt = now
          fired = false
        }
        if (!fired && now - downAt >= holdMs) {
          fired = true
          return 'hold'
        }
        return null
      }
      if (downAt === null) return null
      const tap = !fired
      downAt = null
      fired = false
      return tap ? 'tap' : null
    },
    /** 0..1 while held and not yet fired, else 0. Fills a ring on screen. */
    progress(now: number): number {
      if (downAt === null || fired) return 0
      return Math.min(1, Math.max(0, (now - downAt) / holdMs))
    },
    /** Forget a press without firing (menus opened, focus lost). */
    cancel() {
      downAt = null
      fired = false
    },
  }
}
