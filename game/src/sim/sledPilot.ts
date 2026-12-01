import type { SledInput, SledState } from './sled'

type Point2 = readonly [number, number]

/** Metres ahead on the track the autopilot steers for. */
const AUTO_LOOK = 22

export function nearestIndex(line: readonly Point2[], x: number, z: number): number {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < line.length; i++) {
    const d = (line[i][0] - x) ** 2 + (line[i][1] - z) ** 2
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** Steer for a point `AUTO_LOOK` metres up the track; slow for the hairpins. */
export function autopilot(sled: SledState, track: readonly Point2[], from: number): { input: SledInput; index: number; done: boolean } {
  let index = from
  // Move along while the next point is closer than this one.
  while (index < track.length - 1) {
    const here = Math.hypot(track[index][0] - sled.x, track[index][1] - sled.z)
    const next = Math.hypot(track[index + 1][0] - sled.x, track[index + 1][1] - sled.z)
    if (next <= here || here < 6) index++
    else break
  }
  if (index >= track.length - 1 && Math.hypot(track[track.length - 1][0] - sled.x, track[track.length - 1][1] - sled.z) < 12) {
    return { input: { throttle: 0, brake: 1, steer: 0 }, index, done: true }
  }
  // The aim: walk AUTO_LOOK metres on from the nearest point.
  let left = AUTO_LOOK
  let ax = track[index][0]
  let az = track[index][1]
  let turnAhead = 0
  let prevBearing: number | null = null
  for (let i = index; i < track.length - 1 && left > 0; i++) {
    const [x0, z0] = track[i]
    const [x1, z1] = track[i + 1]
    const seg = Math.hypot(x1 - x0, z1 - z0)
    const bearing = Math.atan2(-(x1 - x0), z1 - z0)
    if (prevBearing !== null) turnAhead += Math.abs(Math.atan2(Math.sin(bearing - prevBearing), Math.cos(bearing - prevBearing)))
    prevBearing = bearing
    const t = Math.min(1, left / Math.max(seg, 1e-6))
    ax = x0 + (x1 - x0) * t
    az = z0 + (z1 - z0) * t
    left -= seg
  }
  const want = Math.atan2(-(ax - sled.x), az - sled.z)
  const error = Math.atan2(Math.sin(want - sled.heading), Math.cos(want - sled.heading))
  const steer = Math.max(-1, Math.min(1, error * 2.2))
  // Slow into a bend for the grip (the sled drifts wide past about 0.9 g): about 10 m/s through
  // a hairpin, flat out on the straights, and slow while it is still pointing the wrong way.
  const radius = AUTO_LOOK / Math.max(0.05, turnAhead)
  const limit = Math.min(30, Math.sqrt(7 * radius), Math.abs(error) > 0.45 ? 9 : 30)
  const speed = Math.abs(sled.forward)
  const throttle = speed > limit ? 0 : Math.abs(error) > 1.2 ? 0.4 : 1
  const brake = speed > limit + 3 ? 0.6 : 0
  return { input: { throttle, brake, steer }, index, done: false }
}

/**
 * Drive to a point (a called sled coming to its rider): steer for it, ease off as it gets close
 * so it can stop a few metres short, and swing round in a wide arc if it is behind.
 */
export function pursue(sled: SledState, tx: number, tz: number): SledInput {
  const d = Math.hypot(tx - sled.x, tz - sled.z)
  const want = Math.atan2(-(tx - sled.x), tz - sled.z)
  const error = Math.atan2(Math.sin(want - sled.heading), Math.cos(want - sled.heading))
  const steer = Math.max(-1, Math.min(1, error * 2.2))
  // Fast enough to arrive soon, slow enough to stop by 4 m out on the brake.
  const limit = Math.min(15, Math.sqrt(Math.max(0, 2 * 4 * (d - 4))))
  const speed = sled.forward
  const behind = Math.abs(error) > 1.4
  const throttle = d < 4.5 ? 0 : speed < (behind ? 6 : limit) ? (behind ? 0.7 : 1) : 0
  const brake = d < 4.5 || speed > limit + 1.5 ? 1 : 0
  return { throttle, brake: speed > 0.3 ? brake : 0, steer }
}
