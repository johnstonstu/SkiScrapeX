import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BEND_DEGREES, FLAG_SPACING, MIN_HALF_WIDTH, bendAt, bendBoards, courseCue, edgeFlags, openSpans } from '../src/world/courseMarks'
import { offCourseCue } from '../src/app/courseGuide'
import type { Challenge } from '../src/app/session'
import { EVENTS, buildEventCourse, isRaceFormat, raceTrack } from '../src/world/events'
import { polylineLength, type Point2 } from '../src/world/resort'
import { loadApexWorld } from './apexWorld'

const hasData = existsSync('public/data/terrain.json')

/** 300 m south, then a right-angle turn to the racer's right (west), 300 m more. */
const elbow: Point2[] = [[0, 0], [0, 100], [0, 200], [0, 300], [-100, 300], [-200, 300], [-300, 300]]
const straight: Point2[] = [[0, 0], [0, 500]]

describe('course markers', () => {
  it('a course with no gates is flagged start to finish; gates leave only the long gaps', () => {
    expect(openSpans(500, [])).toEqual([[0, 500]])
    const gates = [200, 245, 290].map((s) => ({ s }))
    expect(openSpans(500, gates)).toEqual([[0, 170], [320, 500]])
    // A slalom: gates all the way down leave nothing to flag.
    expect(openSpans(300, Array.from({ length: 18 }, (_, i) => ({ s: 30 + i * 14 })))).toEqual([])
    // The start house and the finish fencing are left clear.
    expect(openSpans(500, [], 14, 400)).toEqual([[14, 400]])
  })

  it('flags stand in pairs, red on the left and green on the right, the lane width apart', () => {
    const flags = edgeFlags(straight, [[0, 500]], 10)
    expect(flags.length).toBe(2 * (500 / FLAG_SPACING + 1))
    for (const flag of flags) {
      // Heading south (+Z), the racer's right is west (-X).
      expect(flag.x).toBeCloseTo(flag.side > 0 ? -10 : 10, 5)
      expect(flag.out).toBe(10)
    }
  })

  it('a flag steps in from a tree and is left out when the lane is too narrow', () => {
    // Trees east of x = 6.5 between z = 100 and 200; a wall right beside the line between 300 and 400.
    const fits = (x: number, z: number) => !(x > 6.5 && z > 100 && z < 200) && !(x > 2 && z > 300 && z < 400)
    const flags = edgeFlags(straight, [[0, 500]], 10, fits)
    const left = flags.filter((flag) => flag.side < 0)
    expect(left.find((flag) => flag.s === 140)?.out).toBe(6)
    expect(left.find((flag) => flag.s === 340)).toBeUndefined()
    expect(Math.min(...flags.map((flag) => flag.out))).toBeGreaterThanOrEqual(MIN_HALF_WIDTH)
    // The right-hand edge is untouched.
    expect(flags.filter((flag) => flag.side > 0).every((flag) => flag.out === 10)).toBe(true)
  })

  it('flags close up through a bend', () => {
    const flags = edgeFlags(elbow, [[0, polylineLength(elbow)]], 10).filter((flag) => flag.side > 0)
    const gaps = flags.slice(1).map((flag, i) => flag.s - flags[i].s)
    expect(Math.min(...gaps)).toBe(FLAG_SPACING / 2)
    expect(gaps[0]).toBe(FLAG_SPACING)
  })

  it('a hard bend gets three chevron boards on its outside, facing the racer and pointing the way', () => {
    expect(bendAt(elbow, 300)).toBeCloseTo(Math.PI / 2, 1)
    expect(bendBoards(straight, 12)).toEqual([])
    const boards = bendBoards(elbow, 12)
    expect(boards.length).toBe(3)
    for (const board of boards) {
      // The course turns right (west), so the boards point right and stand outside it: south or east of the corner.
      expect(board.turn).toBe(1)
      expect(board.x > 5 || board.z > 305).toBe(true)
      // Facing north, toward the racer coming down the first leg: the board's +Z face points along -Z.
      expect(Math.cos(board.yaw)).toBeCloseTo(-1, 1)
    }
  })

  it('the off-course cue points back at the course', () => {
    // 30 m east of a line running south, facing south: the course is to the racer's right (west).
    expect(courseCue(30, 100, 0, straight, 100, 30).steer).toBe(1)
    expect(courseCue(-30, 100, 0, straight, 100, 30).steer).toBe(-1)
    // Already heading for it.
    expect(courseCue(30, 100, Math.atan2(30, 40), straight, 100, 30).steer).toBe(0)
  })

  it('the cue stays quiet in the lane, speaks outside it, and counts down past the limit', () => {
    const challenge: Challenge = { kind: 'time', id: 'time:test', run: { id: 'r', name: 'Test', difficulty: null, groomed: true, kind: 'line', parts: [straight] }, line: straight, targets: null }
    const session = (off: number, left = 4) => ({ timing: true, finished: false, course: { s: 100, off, limit: 40, left } })
    const skier = (x: number) => ({ x, z: 100, heading: 0 })
    expect(offCourseCue(challenge, session(8), skier(8), 10)).toBeNull()
    expect(offCourseCue(challenge, session(19), skier(19), 10)).toBeNull()
    expect(offCourseCue(challenge, session(25), skier(25), 10)).toEqual({ steer: 1, seconds: null })
    expect(offCourseCue(challenge, session(45, 2.5), skier(45), 10)).toEqual({ steer: 1, seconds: 2.5 })
    expect(offCourseCue({ kind: 'free' }, session(45), skier(45), 10)).toBeNull()
    expect(offCourseCue(challenge, { ...session(45), finished: true }, skier(45), 10)).toBeNull()
  })
})

describe.skipIf(!hasData)('course markers on the Apex events', () => {
  const world = hasData ? loadApexWorld() : null!
  const courses = hasData ? EVENTS.filter((def) => isRaceFormat(def.format)).map((def) => buildEventCourse(world.resort, def, undefined, world.grid.heightAt)) : []

  it('every ungated stretch of every race is flagged on both sides, with no gap over 45 m', () => {
    for (const course of courses) {
      const lane = raceTrack(course)!.halfWidth
      const spans = openSpans(course.length, course.gates, 14, course.length - 100)
      const flags = edgeFlags(course.line, spans, lane)
      const boards = bendBoards(course.line, lane + 2, undefined, 14, course.length - 100)
      console.log(course.def.id, Math.round(course.length), 'm, spans', spans.map(([a, b]) => `${Math.round(a)}-${Math.round(b)}`).join(' '), 'flags', flags.length, 'boards at', boards.map((b) => `${Math.round(b.s)}${b.turn > 0 ? 'R' : 'L'}`).join(' '))
      for (const [from, to] of spans) {
        for (const side of [-1, 1]) {
          const along = flags.filter((flag) => flag.side === side && flag.s >= from && flag.s <= to).map((flag) => flag.s)
          expect(along.length).toBeGreaterThan(2)
          expect(Math.max(...along.slice(1).map((s, i) => s - along[i]))).toBeLessThanOrEqual(45)
        }
      }
    }
    // The Chute and Match Your Time have no gates: flagged top to bottom. The Downhill is flagged above its gates and through the open corner onto Old Mill.
    const spansOf = (id: string) => openSpans(courses.find((c) => c.def.id === id)!.length, courses.find((c) => c.def.id === id)!.gates, 14, courses.find((c) => c.def.id === id)!.length - 100)
    expect(spansOf('shoot-the-chute').length).toBe(1)
    expect(spansOf('apex-downhill').length).toBe(2)
    expect(spansOf('apex-slalom').length).toBe(0)
  })

  it('the Downhill flags the open corner where Juniper sweeps round to Old Mill', () => {
    const course = courses.find((c) => c.def.id === 'apex-downhill')!
    const spans = openSpans(course.length, course.gates, 14, course.length - 100)
    expect(spans.some(([from, to]) => from <= 720 && to >= 860)).toBe(true)
    expect(BEND_DEGREES).toBeLessThan(45)
  })
})
