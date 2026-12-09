/**
 * "Where am I" on the pause menu (Stu, 2026-12-06: "open the pause menu ... and be like, I'm at this point on
 * the map right now"): the rider's spot in the game's own coordinates (metres, +x east, +z south), the run
 * under them and, in a park, how far down its line and which side of the main line, so a note pasted into
 * chat points straight at the spot.
 */
import { parkRideLine, type ParkSite } from '../world/park'
import { progressAlong } from '../world/challenges'
import { pointAlong } from '../world/resort'

/** A rider this close to a park's line, metres, is in that park. */
const IN_PARK = 45

export interface Spot {
  x: number
  y: number
  z: number
  /** The run under the rider ('' off piste). */
  run: string
  /** The park whose line the rider is nearest, when within `IN_PARK` of it. */
  park: { name: string; down: number; side: number } | null
}

export function spotOf(x: number, y: number, z: number, run: string, parks: readonly ParkSite[]): Spot {
  let park: Spot['park'] = null
  let best = IN_PARK
  for (const site of parks) {
    const line = parkRideLine(site)
    const { s, off } = progressAlong(x, z, line)
    if (off >= best) continue
    best = off
    // Which side of the line: the sign of the cross product with the line's direction there.
    const [ax, az] = pointAlong(line, s - 1)
    const [bx, bz] = pointAlong(line, s + 1)
    const cross = (bx - ax) * (z - az) - (bz - az) * (x - ax)
    park = { name: site.name, down: s, side: Math.sign(cross) * off }
  }
  return { x, y, z, run, park }
}

const m = (n: number) => `${Math.round(n)} m`

/** Short form for the pause menu. */
export function spotLine(spot: Spot): string {
  const parts = [`x ${Math.round(spot.x)}, y ${Math.round(spot.y)}, z ${Math.round(spot.z)}`]
  if (spot.park) parts.unshift(`${spot.park.name} park, ${m(spot.park.down)} down${sideWords(spot.park.side)}`)
  else if (spot.run) parts.unshift(spot.run)
  return parts.join(' · ')
}

/** The note copied for pasting into chat. */
export function spotNote(spot: Spot, version: string): string {
  return `SkiScrapeX v${version} ${spotWhere(spot)}`
}

/** The spot without the build: `at x=.. z=.. (y=..): park or run`. */
export function spotWhere(spot: Spot): string {
  const where = spot.park ? `${spot.park.name} park, ${m(spot.park.down)} down its line${sideWords(spot.park.side)}` : spot.run || 'off piste'
  const run = spot.park && spot.run ? `, on ${spot.run}` : ''
  return `at x=${Math.round(spot.x)} z=${Math.round(spot.z)} (y=${Math.round(spot.y)}): ${where}${run}`
}

/** Skier's left or right of a park's main line (positive cross product is skier's right with +z south). */
function sideWords(side: number): string {
  if (Math.abs(side) < 2) return ', on the main line'
  return `, ${m(Math.abs(side))} ${side > 0 ? "skier's right" : "skier's left"}`
}
