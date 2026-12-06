import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadApexWorld } from './apexWorld'
import { buildGlide } from '../src/world/glide'
import { SKIP_LANE, buildSkipLanes, createLaneHold, laneAt } from '../src/world/skipLanes'
import type { Point2, Run } from '../src/world/resort'

const line = (name: string, points: Point2[]): Run => ({ id: name, name, difficulty: 'easy', groomed: true, kind: 'line', parts: [points] })

describe('lift lanes (pure)', () => {
  // A trail running east, falling gently, with a feeder coming in from the north at x = 200.
  const height = (x: number, z: number) => -x * 0.05 + Math.max(0, -z) * 0.3
  const trail = line("Grandfather's Trail", [[0, 0], [1000, 0]])
  const feeder = line('Winchester', [[200, -300], [200, -2]])

  it('starts the lane just past where the feeder comes in, beside the trail', () => {
    const [lane] = buildSkipLanes([trail, feeder], height)
    expect(lane).toBeDefined()
    expect(lane.points[0].x).toBeCloseTo(200 + SKIP_LANE.lead, 0)
    // Right of travel going east is south (+Z).
    expect(lane.side).toBe(1)
    expect(lane.points[0].z).toBeCloseTo(SKIP_LANE.offset, 1)
    expect(lane.sign.x).toBeCloseTo(200 + SKIP_LANE.lead - SKIP_LANE.warn, 0)
  })

  it('takes the left side when the right is blocked', () => {
    const [lane] = buildSkipLanes([trail, feeder], height, { clear: (_, z) => z < 0 })
    expect(lane.side).toBe(-1)
    expect(lane.points[0].z).toBeLessThan(0)
  })

  it('moves on past a booster rather than sit beside it', () => {
    const [lane] = buildSkipLanes([trail, feeder], height, { boosters: [{ x: 240, z: 0, run: "Grandfather's Trail", length: 26 }] })
    expect(lane.points[0].x).toBeGreaterThanOrEqual(240 + 26 + 4 - 0.5)
  })

  it('finds a rider in the lane and not on the trail centre', () => {
    const [lane] = buildSkipLanes([trail, feeder], height)
    const mid = lane.points[Math.floor(lane.points.length / 2)]
    expect(laneAt([lane], mid.x, mid.z)).toBe(lane)
    expect(laneAt([lane], mid.x, mid.z + SKIP_LANE.halfWidth - 0.5)).toBe(lane)
    expect(laneAt([lane], mid.x, 0)).toBeNull()
    expect(laneAt([lane], mid.x + 200, mid.z)).toBeNull()
  })

  it('fires once after the hold, only in the lane', () => {
    const hold = createLaneHold(0.4)
    const dt = 1 / 60
    let fired = 0
    // Held up the trail: nothing.
    for (let i = 0; i < 60; i++) fired += Number(hold.update(dt, false, true))
    expect(fired).toBe(0)
    // Into the lane still holding: fires once after 0.4 s, not again while held.
    let frames = 0
    for (let i = 0; i < 120; i++) {
      if (hold.update(dt, true, true)) fired++
      else if (!fired) frames++
    }
    expect(fired).toBe(1)
    expect(frames * dt).toBeCloseTo(0.4, 1)
    // A tap is not enough.
    hold.reset()
    expect(hold.update(dt, true, true)).toBe(false)
    expect(hold.update(dt, true, false)).toBe(false)
    expect(hold.progress).toBe(0)
  })
})

describe.skipIf(!existsSync('public/data/features.json'))('lift lanes on Apex', () => {
  const world = loadApexWorld()
  const glide = buildGlide(world.resort.runs, world.grid.heightAt)
  const lanes = buildSkipLanes(world.resort.runs, world.grid.heightAt, { boosters: glide.boosters })

  it('puts three on Grandfather\'s and three on Grandmother\'s', () => {
    expect(lanes.filter((l) => l.trail === "Grandfather's Trail")).toHaveLength(3)
    expect(lanes.filter((l) => l.trail === "Grandmother's Trail")).toHaveLength(3)
  })

  it('keeps every lane on the ground and off the boosters', () => {
    for (const lane of lanes) {
      for (const p of lane.points) {
        const track = glide.at(p.x, p.z)
        expect(Number.isFinite(world.grid.heightAt(p.x, p.z))).toBe(true)
        if (track) expect(track.boost).toBe(false)
      }
    }
  })

  it('spaces the lanes out along each trail', () => {
    for (let i = 1; i < lanes.length; i++) {
      if (lanes[i].trail !== lanes[i - 1].trail) continue
      const a = lanes[i - 1].points[0], b = lanes[i].points[0]
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(100)
    }
    console.log(lanes.map((l) => `${l.trail} after ${l.feeders.join('/')}: ${Math.round(l.points[0].x)},${Math.round(l.points[0].z)} side ${l.side}`).join('\n'))
  })
})
