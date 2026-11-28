/**
 * Where the course markers of a timed run stand, as pure data: the red and
 * green direction flags down both edges of every stretch that has no gates,
 * the chevron boards on the outside of each hard bend, and the cue that tells
 * a racer who has strayed which way the course is. Nothing here draws;
 * `render/scenery/courseView.ts` builds the props.
 *
 * Real speed courses are marked the same way: small direction flags, red on
 * the racer's left and green on the right, with blue dye on the snow.
 */
import type { Gate } from './challenges'
import { pointAlong, polylineLength, type Point2 } from './resort'

/** Flags stand this far apart along a straight, and half that through a bend, metres. */
export const FLAG_SPACING = 20
/** A stretch needs flags when no gate stands within this many metres along the course. */
export const GATE_REACH = 30
/** Stretches shorter than this are left bare: the gates either side already show the way. */
export const MIN_SPAN = 60
/** A bend this sharp (degrees of heading change over `BEND_RUN` metres either side) gets chevron boards. */
export const BEND_DEGREES = 28
export const BEND_RUN = 30
/** The narrowest a flagged lane may be squeezed to (half width, metres) before a flag is dropped instead. */
export const MIN_HALF_WIDTH = 4

/** Unit direction of travel at `s` metres along the line, measured over `reach` metres either side. */
export function directionAt(line: Point2[], s: number, reach = 3): [number, number] {
  const total = polylineLength(line)
  const a = Math.min(Math.max(s - reach, 0), Math.max(0, total - 2 * reach))
  const [ax, az] = pointAlong(line, a)
  const [bx, bz] = pointAlong(line, Math.min(total, a + 2 * reach))
  const length = Math.hypot(bx - ax, bz - az) || 1
  return [(bx - ax) / length, (bz - az) / length]
}

/**
 * Signed bend at `s`, radians: how far the course turns from the `run`
 * metres before to the `run` metres after. Positive is a turn to the racer's
 * right (+X east, +Z south).
 */
export function bendAt(line: Point2[], s: number, run = BEND_RUN): number {
  const total = polylineLength(line)
  if (s < 1 || s > total - 1) return 0
  const [ax, az] = pointAlong(line, Math.max(0, s - run))
  const [mx, mz] = pointAlong(line, s)
  const [bx, bz] = pointAlong(line, Math.min(total, s + run))
  const inX = mx - ax
  const inZ = mz - az
  const outX = bx - mx
  const outZ = bz - mz
  return Math.atan2(inX * outZ - inZ * outX, inX * outX + inZ * outZ)
}

/**
 * The stretches of a course with no gates to follow, as [from, to] metres
 * along it: everything further than `GATE_REACH` from a gate, when at least
 * `MIN_SPAN` long. A course with no gates is one stretch, start to finish.
 */
export function openSpans(length: number, gates: readonly Pick<Gate, 's'>[], from = 0, to = length): [number, number][] {
  const spans: [number, number][] = []
  const stops = gates.map((gate) => gate.s).sort((a, b) => a - b)
  let start = from
  const close = (end: number) => {
    if (end - start >= MIN_SPAN) spans.push([start, end])
  }
  for (const s of stops) {
    close(Math.min(to, s - GATE_REACH))
    start = Math.max(start, s + GATE_REACH)
  }
  close(to)
  return spans
}

export interface EdgeFlag {
  x: number
  z: number
  /** -1 on the racer's left (red), 1 on the right (green). */
  side: -1 | 1
  /** Metres along the course, and how far out from its line the flag stands. */
  s: number
  out: number
  /** Unit direction of travel here. */
  dirX: number
  dirZ: number
}

/** May a flag stand at (x, z), `out` metres from the line point (cx, cz)? False in trees, on buildings or down a bank. */
export type FlagFits = (x: number, z: number, cx: number, cz: number, out: number) => boolean

/**
 * Flags down both edges of each span, in pairs. Each flag starts `halfWidth`
 * out and steps in a metre at a time while `fits` refuses the spot (a cat
 * track is narrower than the lane), and is left out if nowhere down to
 * `MIN_HALF_WIDTH` will do.
 */
export function edgeFlags(line: Point2[], spans: readonly [number, number][], halfWidth: number, fits: FlagFits = () => true): EdgeFlag[] {
  const flags: EdgeFlag[] = []
  for (const [from, to] of spans) {
    /** Per side, the unbroken runs of flags down this span. */
    const runs: Record<-1 | 1, EdgeFlag[][]> = { [-1]: [[]], [1]: [[]] }
    let s = from
    while (s <= to + 0.01) {
      const [dirX, dirZ] = directionAt(line, s)
      const [cx, cz] = pointAlong(line, s)
      for (const side of [-1, 1] as const) {
        let placed = false
        for (let out = halfWidth; out >= MIN_HALF_WIDTH - 0.01 && !placed; out -= 1) {
          // Right of travel is (-dirZ, dirX).
          const x = cx - dirZ * side * out
          const z = cz + dirX * side * out
          if (!fits(x, z, cx, cz, out)) continue
          runs[side][runs[side].length - 1].push({ x, z, side, s, out, dirX, dirZ })
          placed = true
        }
        if (!placed) runs[side].push([])
      }
      // Closer together through a bend, where the lane is hardest to read.
      const bending = Math.abs(bendAt(line, s + FLAG_SPACING / 2)) > (BEND_DEGREES * Math.PI) / 360
      s += bending ? FLAG_SPACING / 2 : FLAG_SPACING
    }
    for (const side of [-1, 1] as const) {
      for (const run of runs[side]) {
        // Ease the lane in and out of a pinch instead of stepping: each flag takes the narrowest of itself and its
        // neighbours, then the mean of those, which is never wider than the spot that was found to fit.
        const narrow = run.map((_, i) => Math.min(run[Math.max(0, i - 1)].out, run[i].out, run[Math.min(run.length - 1, i + 1)].out))
        run.forEach((flag, i) => {
          const out = (narrow[Math.max(0, i - 1)] + narrow[i] + narrow[Math.min(run.length - 1, i + 1)]) / 3
          const [cx, cz] = pointAlong(line, flag.s)
          flags.push({ ...flag, out, x: cx - flag.dirZ * side * out, z: cz + flag.dirX * side * out })
        })
      }
    }
  }
  return flags.sort((a, b) => a.s - b.s || a.side - b.side)
}

export interface BendBoard {
  x: number
  z: number
  /** Yaw that turns a board's +Z face toward the racer coming down. */
  yaw: number
  /** Which way the course goes: -1 left, 1 right. */
  turn: -1 | 1
  s: number
}

/**
 * Chevron boards on the outside of each hard bend: three in a fan through the
 * bend, each `out` metres from the line (stepped in where `fits` refuses) and
 * square to the racer who is still on the way in.
 */
export function bendBoards(line: Point2[], out: number, fits: FlagFits = () => true, from = 0, to = polylineLength(line)): BendBoard[] {
  const limit = (BEND_DEGREES * Math.PI) / 180
  const boards: BendBoard[] = []
  let lastPeak = -Infinity
  for (let s = from + 20; s <= to - 20; s += 5) {
    const bend = bendAt(line, s)
    if (Math.abs(bend) < limit) continue
    // The sharpest point of this bend only, and one set per bend.
    if (Math.abs(bendAt(line, s - 5)) > Math.abs(bend) || Math.abs(bendAt(line, s + 5)) >= Math.abs(bend)) continue
    if (s - lastPeak < 2 * BEND_RUN) continue
    lastPeak = s
    const turn = bend > 0 ? 1 : -1
    const [inX, inZ] = directionAt(line, Math.max(0, s - BEND_RUN / 2), BEND_RUN / 2)
    for (const along of [-6, 6, 18]) {
      const at = Math.min(to, s + along)
      const [dirX, dirZ] = directionAt(line, at)
      const [cx, cz] = pointAlong(line, at)
      for (let reach = out; reach >= MIN_HALF_WIDTH - 0.01; reach -= 1) {
        // The outside of the bend is the side the course turns away from.
        const x = cx + dirZ * turn * reach
        const z = cz - dirX * turn * reach
        if (!fits(x, z, cx, cz, reach)) continue
        boards.push({ x, z, yaw: Math.atan2(-inX, -inZ), turn, s: at })
        break
      }
    }
  }
  return boards
}

export interface CourseCue {
  /** Metres off the course line. */
  off: number
  /** Which way to steer to get back: -1 left, 1 right, 0 when already pointing at the course. */
  steer: -1 | 0 | 1
}

/**
 * For a racer at (x, z) facing `heading` (skier convention: forward is
 * (-sin h, cos h)): how far off the line they are, and which way the course
 * lies, aiming at the line `lead` metres further down than their nearest point.
 */
export function courseCue(x: number, z: number, heading: number, line: Point2[], s: number, off: number, lead = 40): CourseCue {
  const [tx, tz] = pointAlong(line, Math.min(polylineLength(line), s + lead))
  const want = Math.atan2(-(tx - x), tz - z)
  const error = Math.atan2(Math.sin(want - heading), Math.cos(want - heading))
  // Positive heading error is a turn to the right in this convention (as the pace bot steers).
  return { off, steer: Math.abs(error) < 0.2 ? 0 : error > 0 ? 1 : -1 }
}
