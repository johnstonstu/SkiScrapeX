/**
 * Holds the screen's refresh rate while skiing by trimming the render
 * resolution, for Auto graphics. `adaptive.ts` only steps in when the game is
 * too slow to play (under 24 fps); this is for the machine that is fast, but
 * not quite fast enough for its own screen. An M1 Max MacBook on High at its
 * full 2x resolution drew the village at 80 to 100 fps on a 120 Hz screen: a
 * third to a half of the frames took two refreshes, which reads as stutter. At
 * 1.5x it held a flat 120 (measured 2026-12-26).
 *
 * The refresh interval is read from the frames themselves (the fastest tenth
 * of the last couple of seconds), so there is no list of screens to keep. A
 * frame is late when it takes more than one and a half refreshes. A window of
 * play with too many late frames lowers the scale one step; a long clean
 * spell tries one step back up.
 *
 * Two guards keep it from doing harm:
 * - A step down that does not cut the late frames is taken back, and nothing
 *   is lowered again for a while: the limit is not the pixels (a busy
 *   processor, another tab), so a softer picture would buy nothing.
 * - A step up that brings the late frames back is taken back, and the next
 *   try waits twice as long, so it does not see-saw.
 *
 * Pure: no DOM and no Three.js. The game feeds it frame intervals and applies
 * the scale it returns.
 */
export interface RenderScaleOptions {
  /** Lowest scale it may go to (see `minScaleFor`). At 1 it never changes anything. */
  minScale: number
  /** One step down multiplies the scale by this; one step up divides by it. */
  step: number
  /** Seconds of play ignored after a change (the resize itself costs a frame or two). */
  settle: number
  /** Seconds of play judged at a time. */
  window: number
  /** Share of late frames in a window above which the scale drops a step. */
  lowerAbove: number
  /** Share of late frames under which a window counts as clean. */
  raiseBelow: number
  /** Seconds of clean play before one step up is tried. Doubles after a step up that fails. */
  calm: number
  /** Longest wait between tries at a step up, in seconds. */
  calmMax: number
  /** Seconds without lowering after a step down that did not help. */
  hold: number
}

export const RENDER_SCALE: RenderScaleOptions = {
  minScale: 0.6,
  step: 0.85,
  settle: 1,
  window: 2,
  lowerAbove: 0.1,
  raiseBelow: 0.02,
  calm: 20,
  calmMax: 300,
  hold: 60,
}

/** Intervals kept for the refresh estimate: about two seconds at 60 Hz, one at 120 Hz. */
const RECENT = 120
/** A frame longer than this is a stall or a hidden tab, not a frame rate. */
const STALL_MS = 250
/** A late frame takes more than this many refreshes. */
const LATE = 1.5
/** A step down has to cut the late frames to under this share of what they were, or it is taken back. */
const GAIN = 0.8

/**
 * The lowest scale worth using for a base pixel ratio: never under 0.6 of it,
 * and never under one device pixel per CSS pixel, where the picture goes soft
 * for everyone. A 2x screen may go down to 1.2x, a 1.5x phone to 1x, and a 1x
 * monitor is left alone.
 */
export function minScaleFor(basePixelRatio: number): number {
  if (!(basePixelRatio > 1)) return 1
  return Math.min(1, Math.max(RENDER_SCALE.minScale, 1 / basePixelRatio))
}

export function createRenderScale(overrides: Partial<RenderScaleOptions> = {}) {
  const options = { ...RENDER_SCALE, ...overrides }
  const recent: number[] = []
  let scale = 1
  /** Seconds of play still to ignore before the next window opens. */
  let settling = options.settle
  let windowTime = 0
  let frames = 0
  let late = 0
  /** Refresh interval the open window is judged against. */
  let refreshMs = 0
  let calmTime = 0
  let calmNeeded = options.calm
  /** Seconds of play left during which nothing is lowered. */
  let holding = 0
  /** Set for the one window after a step down: the scale and late share before it. */
  let lowered: { from: number; late: number } | null = null
  /** Set for the one window after a step up: the scale before it. */
  let raisedFrom: number | null = null

  const estimateRefresh = () => {
    const sorted = [...recent].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length * 0.1)] ?? 0
  }
  const change = (next: number): number => {
    scale = next
    settling = options.settle
    windowTime = frames = late = 0
    return scale
  }

  /** The end of a judged window: the new scale, or null to leave it alone. */
  const judge = (share: number): number | null => {
    if (raisedFrom !== null) {
      const from = raisedFrom
      raisedFrom = null
      if (share > options.lowerAbove) {
        calmNeeded = Math.min(options.calmMax, calmNeeded * 2)
        calmTime = 0
        return change(from)
      }
    }
    if (lowered) {
      const before = lowered
      lowered = null
      if (share > options.lowerAbove && share > before.late * GAIN) {
        holding = options.hold
        calmTime = 0
        return change(before.from)
      }
    }
    if (share > options.lowerAbove) {
      calmTime = 0
      if (scale <= options.minScale + 1e-6 || holding > 0) return null
      lowered = { from: scale, late: share }
      return change(Math.max(options.minScale, scale * options.step))
    }
    if (share >= options.raiseBelow) {
      calmTime = 0
      return null
    }
    calmTime += options.window
    if (scale >= 1 || calmTime < calmNeeded) return null
    calmTime = 0
    raisedFrom = scale
    return change(Math.min(1, scale / options.step))
  }

  return {
    /**
     * Feed one frame interval. Every frame teaches it the screen's refresh
     * rate (menus and lift rides too); only frames of play are judged.
     * Returns the new scale the one time it changes, otherwise null.
     */
    sample(frameMs: number, playing: boolean): number | null {
      if (!(frameMs > 0) || frameMs > STALL_MS) return null
      recent.push(frameMs)
      if (recent.length > RECENT) recent.shift()
      if (!playing || options.minScale >= 1) return null
      const dt = frameMs / 1000
      if (holding > 0) holding -= dt
      if (settling > 0) {
        settling -= dt
        return null
      }
      if (frames === 0) refreshMs = estimateRefresh()
      frames++
      if (frameMs > refreshMs * LATE) late++
      windowTime += dt
      if (windowTime < options.window) return null
      const share = late / frames
      windowTime = frames = late = 0
      return judge(share)
    },
    get scale() {
      return scale
    },
  }
}
