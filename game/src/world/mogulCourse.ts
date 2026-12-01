/**
 * The mogul comp course as pure data: a straight lane down the fall line, a
 * zipper of bumps the racer weaves through (one turn, one beat, per bump),
 * outer columns of bumps for the look of a comp field, and two air ramps (the
 * top air and the bottom air). It stands on Kristi's all season
 * (world/snowFeatures.ts `standingMogulCourse`), with its fence and padded
 * markers (`courseDressing`), and the comp lays the same course when it runs.
 */
import type { Mogul } from './moguls'
import { headingFor, type Point2 } from './resort'

/** Metres down the lane between turns (one bump per turn). */
export const TURN_PITCH = 3.6
/** How far either side of the lane centre the racer's line swings, metres. */
export const LINE_SWING = 0.8
/** No turns from this far above an air ramp to this far below it (the run-in, flight and landing). */
const AIR_BEFORE = 10
const AIR_AFTER = 16
/** Height of an air ramp's lip above the slope, metres. */
export const AIR_HEIGHT = 1.6

export interface Turn {
  /** Metres down the lane where the turn's beat falls. */
  s: number
  /** -1 a turn to the left side of the lane, 1 to the right. */
  dir: -1 | 1
}

export interface Air {
  name: string
  /** Metres down the lane of the ramp's lip. */
  s: number
}

export interface MogulCourse {
  /** The lane: start and finish, straight. */
  line: [Point2, Point2]
  length: number
  dirX: number
  dirZ: number
  turns: Turn[]
  airs: Air[]
  bumps: Mogul[]
}

/** A point `s` metres down the lane and `lateral` metres to the right (+) of its centre. */
export function lanePoint(course: Pick<MogulCourse, 'line' | 'dirX' | 'dirZ'>, s: number, lateral: number): Point2 {
  const [x0, z0] = course.line[0]
  // Right of travel is (-dirZ, dirX) with +X east and +Z south.
  return [x0 + course.dirX * s - course.dirZ * lateral, z0 + course.dirZ * s + course.dirX * lateral]
}

/** Down-lane distance and right-of-centre offset of a point. */
export function laneCoords(course: Pick<MogulCourse, 'line' | 'dirX' | 'dirZ'>, x: number, z: number): { s: number; lateral: number } {
  const ex = x - course.line[0][0]
  const ez = z - course.line[0][1]
  return { s: ex * course.dirX + ez * course.dirZ, lateral: -ex * course.dirZ + ez * course.dirX }
}

export function buildMogulCourse(start: Point2, end: Point2, airShares: [number, number] = [0.2, 0.8]): MogulCourse {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1])
  const dirX = (end[0] - start[0]) / length
  const dirZ = (end[1] - start[1]) / length
  const base = { line: [start, end] as [Point2, Point2], dirX, dirZ }
  const airs: Air[] = [
    { name: 'Top air', s: Math.round(length * airShares[0]) },
    { name: 'Bottom air', s: Math.round(length * airShares[1]) },
  ]
  const inAirZone = (s: number) => airs.some((air) => s > air.s - AIR_BEFORE && s < air.s + AIR_AFTER)
  const turns: Turn[] = []
  const bumps: Mogul[] = []
  const bump = (s: number, lateral: number, shape: number, height: number): Mogul => {
    const [x, z] = lanePoint(base, s, lateral)
    // `dirZ/dirX` here are the downhill axis of the bump; its width runs across it.
    return { x, z, dirX, dirZ, height, width: 1.9 + 0.12 * Math.cos(shape), uphill: 2.3 + 0.15 * Math.sin(shape), downhill: 1.7 + 0.1 * Math.cos(shape * 0.7) }
  }
  let dir: -1 | 1 = 1
  for (let s = 12, row = 0; s < length - 10; s += TURN_PITCH, row++) {
    const shape = row * 1.37
    // Outer columns on both sides every row, for the look of a comp field.
    for (const side of [-1, 1]) bumps.push(bump(s, side * (4.3 + 0.2 * Math.sin(shape)), shape + side, 0.62))
    if (inAirZone(s)) continue
    turns.push({ s, dir })
    // The zipper bump sits on the far side of the turn: the racer swings past its shoulder.
    bumps.push(bump(s, -dir * 1.75, shape, 0.5 + 0.06 * Math.sin(shape * 1.3)))
    dir = dir === 1 ? -1 : 1
  }
  // Air ramps: a long run-in and a short, steep lip, on the lane centre.
  for (const air of airs) {
    const [x, z] = lanePoint(base, air.s, 0)
    bumps.push({ x, z, dirX, dirZ, height: AIR_HEIGHT, width: 2.8, uphill: 6, downhill: 0.8, ramp: true })
  }
  return { ...base, length, turns, airs, bumps }
}

/**
 * The course's dressing, as the NORAM training and race footage shows it
 * (docs/review/apex-video/notes/video-lap-2026-11-28.md, video 1): "a blue
 * fence on the skier's right along the whole lane", right at its edge, and
 * "red/orange rectangular padded markers inside the course edges" on both
 * sides. At Apex the fence also parts the lane from Adrian's Alley's groomer.
 */
export const COURSE_DRESSING = {
  /** The fence, metres right of the lane centre (the outer bumps end about 6.5 m out). */
  fence: 7,
  /** Padded markers: metres either side of the centre, metres apart down the lane, and the gap left at each end. */
  pads: 6.6,
  padSpacing: 12,
  padInset: 6,
} as const

/** One padded marker lying on the snow at the lane edge. */
export interface CoursePad {
  x: number
  z: number
  /** Down the lane, radians: atan2(dirX, dirZ). */
  yaw: number
}

/** The fence line (the lane's whole length, skier's right) and the padded markers down both edges. */
export function courseDressing(course: Pick<MogulCourse, 'line' | 'dirX' | 'dirZ' | 'length'>): { fence: Point2[]; pads: CoursePad[] } {
  const { fence, pads, padSpacing, padInset } = COURSE_DRESSING
  const yaw = Math.atan2(course.dirX, course.dirZ)
  const markers: CoursePad[] = []
  for (let s = padInset; s <= course.length - padInset; s += padSpacing) {
    for (const side of [-1, 1]) {
      const [x, z] = lanePoint(course, s, side * pads)
      markers.push({ x, z, yaw })
    }
  }
  return { fence: [lanePoint(course, 0, fence), lanePoint(course, course.length, fence)], pads: markers }
}

/** Heading (skier convention) down the lane. */
export function laneHeading(course: Pick<MogulCourse, 'dirX' | 'dirZ'>): number {
  return headingFor(course.dirX, course.dirZ)
}
