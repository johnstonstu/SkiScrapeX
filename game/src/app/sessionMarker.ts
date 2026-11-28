import type { Spawn } from '../sim/slopes'

/**
 * Session marker: drop one anywhere in free ski and go back to it with a tap.
 * It lives in memory only, so a reload starts without one.
 */

/** Speed carried back to the marker is capped at this, m/s (about 54 km/h). Guess, tune in play. */
export const MARKER_RETURN_SPEED_MAX = 15
/** Below this speed the rider is standing: face the way the skis point. */
const STILL_SPEED = 1

export interface SessionMarker {
  /** The stage it was dropped on: a marker never carries to another slope. */
  stage: unknown
  at: Spawn
  /** Snow height at the drop, for the flag. */
  y: number
  /** The run or place underfoot, for the notes on screen. */
  place: string
}

export interface MarkerRider {
  x: number
  y: number
  z: number
  vx: number
  vz: number
  heading: number
  speed: number
  ridingSwitch: boolean
  grounded: boolean
  crashed: number
  rail: unknown
}

export interface MarkerContext {
  free: boolean
  onLift: boolean
}

/** Why a marker cannot be dropped right now, or null when it can. */
export function dropRefusal(rider: MarkerRider, context: MarkerContext): string | null {
  if (!context.free) return 'Markers work in free ski'
  if (context.onLift) return 'Drop a marker on the snow, not the lift'
  if (rider.crashed > 0) return 'Get up first'
  if (rider.rail) return 'Finish the rail first'
  if (!rider.grounded) return 'Land first'
  return null
}

/** Where a return puts the rider: same spot, facing the way they were going, with their speed up to a cap. */
export function markerSpawn(rider: MarkerRider): Spawn {
  const planar = Math.hypot(rider.vx, rider.vz)
  const travel = planar >= STILL_SPEED ? Math.atan2(-rider.vx, rider.vz) : rider.heading + (rider.ridingSwitch ? Math.PI : 0)
  const speed = Math.min(MARKER_RETURN_SPEED_MAX, rider.speed)
  return { x: rider.x, z: rider.z, heading: travel, ...(speed >= STILL_SPEED ? { speed } : {}) }
}

export function createMarker(rider: MarkerRider, stage: unknown, place: string): SessionMarker {
  return { stage, at: markerSpawn(rider), y: rider.y, place }
}
