/**
 * Where to put the rider after getting off at the top of a lift, with no
 * rendering. A good spot is clear of the station, the lift line, buildings and
 * trees; has open snow both ways across the hill, so the rider can head off
 * to either side; and is gentle enough to stand on. On a gentle spot the
 * rider ends facing down the fall line; on a steeper one, across it on their
 * edges (standing still, as a skier stops at the top), so one turn takes them
 * down either way.
 *
 * Yaws here are travel directions: (sin yaw, cos yaw) in x and z.
 */
import type { SampleTerrain } from '../sim'
import type { Point2 } from '../world/resort'

export interface ExitOptions {
  /** Chairs unload straight ahead down a ramp; surface lifts step aside. */
  aerial: boolean
  sample: SampleTerrain
  /** Buildings, trees and anything else the rider cannot stand in. */
  blocked: (x: number, z: number) => boolean
  /** Squared distance from (x, z) to the lift line, metres². */
  lineDistanceSq: (x: number, z: number) => number
  /**
   * Which way the runs leaving the top head (`runsLeaving`). On a flat top the rider then
   * faces the middle of them, so every run is a turn either way: facing the biggest drop
   * put the Quickdraw bowls (Crusher, Toilet Bowl) behind you.
   */
  leaving?: number[]
}

export interface ExitSpot {
  /** Direction of the glide off the lift. */
  yaw: number
  /** Where the glide ends. */
  x: number
  z: number
  /** Which way the rider faces at the end: down a gentle fall line, across a steeper one. */
  face: number
}

/** Metres past the top of the lift line the glide ends: chairs come down a ramp, surface lifts step aside. */
export const EXIT_REACH = { aerial: [11, 14], surface: [7, 9.5] } as const
/** A surface lift's exit stays this far from the line, so the next bar swings past. */
export const LINE_CLEARANCE = 4.5
/** How far either way across the hill counts as room to go, metres. */
const ROOM = 16
/** Pitches (degrees) that feel ready to go: steeper is a standing start on a wall, flatter needs poling. */
const PITCH = { min: 2, max: 12 }
/** Steeper than this, the rider stops across the fall line instead of facing down it. */
export const FACE_DOWN_MAX_PITCH = 7

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Flatter than this underfoot, the exit faces where the hill falls away (`frontYaw`). */
export const FLAT_TOP_PITCH = 3
/** How far out `frontYaw` looks for the drop, metres. */
const FRONT_RING = [60, 90, 120]
/** The front must be open this far: not through the top station or back across the lift line, metres. */
const FRONT_CLEAR = 24
/** ...and stay this far from the lift line (the station and bullwheel stand on it), metres. */
const FRONT_LINE_MARGIN = 9

function frontOpen(x: number, z: number, yaw: number, options: ExitOptions): boolean {
  for (let d = 2; d <= FRONT_CLEAR; d += 2) {
    const px = x + Math.sin(yaw) * d
    const pz = z + Math.cos(yaw) * d
    if (!options.sample(px, pz) || options.blocked(px, pz)) return false
    if (options.lineDistanceSq(px, pz) < FRONT_LINE_MARGIN * FRONT_LINE_MARGIN) return false
  }
  return true
}

/**
 * The way a flat top falls away: the direction with the most drop 60 to 120 m
 * out, smoothed over ±20°, so a summit faces its front face, not the glide.
 * Only directions `open` allows count (clear of the station and the lift line).
 */
export function frontYaw(x: number, z: number, sample: SampleTerrain, open: (yaw: number) => boolean = () => true): number | null {
  const here = sample(x, z)?.height
  if (here === undefined) return null
  const steps = 72
  const drop: number[] = []
  for (let i = 0; i < steps; i++) {
    const yaw = (i / steps) * Math.PI * 2
    let sum = 0
    for (const r of FRONT_RING) {
      const h = sample(x + Math.sin(yaw) * r, z + Math.cos(yaw) * r)?.height
      sum += h === undefined ? 0 : here - h
    }
    drop.push(sum)
  }
  let best = -Infinity
  let bestYaw: number | null = null
  for (let i = 0; i < steps; i++) {
    if (!open((i / steps) * Math.PI * 2)) continue
    let sum = 0
    for (let k = -4; k <= 4; k++) sum += drop[(i + k + steps) % steps]
    if (sum > best) ((best = sum), (bestYaw = wrap((i / steps) * Math.PI * 2)))
  }
  return best > 0 ? bestYaw : null
}

/** Clear metres along `yaw` from (x, z), up to `max`. */
function clearance(x: number, z: number, yaw: number, max: number, options: ExitOptions, avoidLine: boolean): number {
  let clear = 0
  for (let d = 1.5; d <= max; d += 1.5) {
    const px = x + Math.sin(yaw) * d
    const pz = z + Math.cos(yaw) * d
    if (!options.sample(px, pz) || options.blocked(px, pz)) break
    // Leaving the line itself, the first few metres are on it by definition.
    if (avoidLine && d > 4 && options.lineDistanceSq(px, pz) < 2.5 * 2.5) break
    clear = d
  }
  return clear
}

/** The fall line's yaw at (x, z) and the pitch in degrees, or null off the terrain. */
function fallLine(x: number, z: number, sample: SampleTerrain): { yaw: number; pitch: number } | null {
  const s = sample(x, z)
  if (!s) return null
  const { x: nx, y: ny, z: nz } = s.normal
  const pitch = (Math.acos(Math.min(1, Math.max(-1, ny))) * 180) / Math.PI
  return { yaw: Math.atan2(nx, nz), pitch }
}

/**
 * Choose the exit from the top of the line at (x, z), where the lift was
 * heading `lineYaw`.
 */
export function chooseExit(x: number, z: number, lineYaw: number, options: ExitOptions): ExitSpot {
  const reaches = options.aerial ? EXIT_REACH.aerial : EXIT_REACH.surface
  // Chairs come off ahead; a surface lift's rider lets go and turns off to a side.
  const turns: number[] = []
  const widest = options.aerial ? 1.3 : 2.1
  for (let t = 0; t <= widest + 1e-9; t += 0.15) turns.push(t, -t)
  let best: (ExitSpot & { score: number }) | null = null
  for (const turn of turns) {
    if (!options.aerial && Math.abs(turn) < 0.6) continue
    const yaw = lineYaw + turn
    for (const reach of reaches) {
      if (clearance(x, z, yaw, reach, options, !options.aerial) < reach - 1.5) continue
      const ex = x + Math.sin(yaw) * reach
      const ez = z + Math.cos(yaw) * reach
      if (!options.aerial && options.lineDistanceSq(ex, ez) < LINE_CLEARANCE * LINE_CLEARANCE) continue
      const fall = fallLine(ex, ez, options.sample)
      if (!fall) continue
      const down = fall.pitch < 1.5 ? yaw : fall.yaw
      // Room both ways across the hill, and down it.
      const left = clearance(ex, ez, down - Math.PI / 2, ROOM, options, true)
      const right = clearance(ex, ez, down + Math.PI / 2, ROOM, options, true)
      const ahead = clearance(ex, ez, down, ROOM, options, true)
      // Gentle: face down. Steeper: across the hill, the way nearer the glide.
      const across = Math.abs(wrap(down + Math.PI / 2 - yaw)) < Math.abs(wrap(down - Math.PI / 2 - yaw)) ? down + Math.PI / 2 : down - Math.PI / 2
      const face = fall.pitch <= FACE_DOWN_MAX_PITCH ? down : across
      const pitchCost = fall.pitch < PITCH.min ? (PITCH.min - fall.pitch) * 0.8 : fall.pitch > PITCH.max ? (fall.pitch - PITCH.max) * 0.8 : 0
      // Turning to face the fall line after the glide: a small swing reads well, a reversal does not.
      const swing = Math.abs(wrap(face - yaw))
      const score = Math.min(left, right) * 1.2 + (left + right) * 0.3 + ahead * 0.5 - pitchCost - Math.abs(turn) * (options.aerial ? 4 : 1.5) - Math.max(0, swing - 1.2) * 4
      if (!best || score > best.score) best = { yaw, x: ex, z: ez, face, score }
    }
  }
  if (best) {
    // On a flat top (the Quickdraw summit) the ground underfoot says nothing:
    // face the way the hill falls away, so the first view is the runs.
    const fall = fallLine(best.x, best.z, options.sample)
    const flatTop = Boolean(fall && fall.pitch < FLAT_TOP_PITCH)
    const open = (yaw: number) => frontOpen(best!.x, best!.z, yaw, options)
    const front = flatTop ? (middleYaw(options.leaving ?? [], open) ?? frontYaw(best.x, best.z, options.sample, open)) : null
    return { yaw: best.yaw, x: best.x, z: best.z, face: front ?? best.face }
  }
  // Nowhere good: straight on (chairs) or a plain step aside, as before.
  const yaw = lineYaw + (options.aerial ? 0 : 1.25)
  const reach = reaches[0]
  return { yaw, x: x + Math.sin(yaw) * reach, z: z + Math.cos(yaw) * reach, face: yaw }
}

/** Metres from a lift top within which a run counts as leaving it, and how far down it its heading is read. */
const LEAVING = { near: 40, along: 80 }

/** The headings (yaw) of the runs that start at `top`: from their first point to 80 m down. */
export function runsLeaving(runs: readonly { name?: string | null; kind?: string; parts: Point2[][] }[], top: Point2): number[] {
  const out: number[] = []
  for (const run of runs) {
    const part = run.parts[0]
    if (!part || part.length < 2 || (run.kind && run.kind !== 'line')) continue
    if (Math.hypot(part[0][0] - top[0], part[0][1] - top[1]) > LEAVING.near) continue
    let along = 0
    let end = part[part.length - 1]
    for (let i = 1; i < part.length; i++) {
      along += Math.hypot(part[i][0] - part[i - 1][0], part[i][1] - part[i - 1][1])
      if (along >= LEAVING.along) {
        end = part[i]
        break
      }
    }
    out.push(Math.atan2(end[0] - part[0][0], end[1] - part[0][1]))
  }
  return out
}

/** The open direction nearest the middle of `headings` (their circular mean), or null with none or no clear middle. */
export function middleYaw(headings: readonly number[], open: (yaw: number) => boolean): number | null {
  if (headings.length < 2) return null
  const sx = headings.reduce((sum, h) => sum + Math.sin(h), 0)
  const sz = headings.reduce((sum, h) => sum + Math.cos(h), 0)
  if (Math.hypot(sx, sz) < 1e-3) return null
  const mean = Math.atan2(sx, sz)
  let best: number | null = null
  for (let i = 0; i < 72; i++) {
    const yaw = (i / 72) * Math.PI * 2
    if (!open(yaw)) continue
    if (best === null || Math.cos(yaw - mean) > Math.cos(best - mean)) best = wrap(yaw)
  }
  return best
}
