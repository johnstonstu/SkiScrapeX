import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadApexWorld } from './apexWorld'
import { buildSnowFeatures } from '../src/world/snowFeatures'
import { BUMPS, type Mogul } from '../src/world/moguls'
import { NATURAL } from '../src/world/naturalFeatures'
import { EVENTS, buildEventCourse, raceTrack } from '../src/world/events'
import { COURSE_DRESSING, courseDressing, laneCoords, lanePoint } from '../src/world/mogulCourse'
import { mainLine } from '../src/world/challenges'
import { nearestOnPolyline, pointAlong, polylineLength, runHalfWidth, type Point2, type Run } from '../src/world/resort'
import { createSurfaceSampler } from '../src/world/snow'
import { FIXED_DT, createSkiState, stepSkier, type SampleTerrain, type SkiEnv } from '../src/sim'

/**
 * The runs off Quickdraw and the T-Bar ski like themselves (2026-11-30, #168
 * to #172): each bump run has its own field from the run footage, Chute has
 * booters at its sides, the old aerial site lane has rollers, and Kristi's comp
 * course stands between comps. A bot rides each one without crashing.
 */
const hasData = existsSync('public/data/terrain.json')

interface Ride {
  reached: boolean
  crashes: number
  longestAir: number
  /** Each spell off the snow: where it started and how long it lasted. */
  airs: { at: Point2; seconds: number }[]
  /** Where the rider was, every 0.1 s. */
  track: Point2[]
}

/**
 * Follow a path (linked turns `swing` radians either side of it every `period`
 * seconds when asked), braking above `cap` m/s.
 */
function ride(
  sampleTerrain: SampleTerrain,
  env: SkiEnv,
  path: Point2[],
  opts: { cap?: number; swing?: number; period?: number; speed?: number; seconds?: number; popAt?: Point2[] } = {},
): Ride {
  const { cap = 12, swing = 0, period = 1.2, speed = 4, seconds = 90, popAt = [] } = opts
  // Popping: crouch from 7 m before a crest, release as the rider passes it.
  let crest = Infinity
  const end = path[path.length - 1]
  const s = createSkiState({ x: path[0][0], z: path[0][1], heading: Math.atan2(-(path[1][0] - path[0][0]), path[1][1] - path[0][1]) })
  s.y = sampleTerrain(path[0][0], path[0][1])!.height
  s.vx = -Math.sin(s.heading) * speed
  s.vz = Math.cos(s.heading) * speed
  s.speed = speed
  let reached = false, crashes = 0, air = 0, longestAir = 0
  const airs: Ride['airs'] = []
  const track: Point2[] = []
  for (let t = 0, step = 0; t < seconds && !reached; t += FIXED_DT, step++) {
    if (step % Math.round(0.1 / FIXED_DT) === 0) track.push([s.x, s.z])
    let k = 0, near = Infinity
    path.forEach(([x, z], i) => {
      const d = (x - s.x) ** 2 + (z - s.z) ** 2
      if (d < near) ((near = d), (k = i))
    })
    for (let ahead = 0; k < path.length - 1 && ahead < 12; k++) ahead += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1])
    const want = Math.atan2(-(path[k][0] - s.x), path[k][1] - s.z) + (swing ? (Math.floor(t / period) % 2 ? 1 : -1) * swing : 0)
    const error = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
    const wasCrashed = s.crashed > 0
    const toCrest = Math.min(Infinity, ...popAt.map(([x, z]) => Math.hypot(x - s.x, z - s.z)))
    const jump = toCrest < 7 && toCrest <= crest
    crest = toCrest
    stepSkier(s, { steer: s.grounded ? Math.max(-1, Math.min(1, error * 2.5)) : 0, brake: s.grounded && s.speed > cap ? 0.7 : 0, tuck: false, jump }, sampleTerrain, FIXED_DT, env)
    if (s.crashed > 0 && !wasCrashed) crashes++
    if (!s.grounded) {
      if (air === 0) airs.push({ at: [s.x, s.z], seconds: 0 })
      air += FIXED_DT
      airs[airs.length - 1].seconds = air
    } else air = 0
    longestAir = Math.max(longestAir, air)
    reached = Math.hypot(end[0] - s.x, end[1] - s.z) < 12
  }
  return { reached, crashes, longestAir, airs, track }
}

/** Metres along a line to the point nearest (x, z), and metres right (+) or left (-) of it, looking down the line. */
function project(line: Point2[], x: number, z: number): { along: number; lateral: number } {
  let best = { along: 0, lateral: 0, d: Infinity }
  let start = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const dx = line[i][0] - ax, dz = line[i][1] - az
    const length = Math.hypot(dx, dz)
    if (!length) continue
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (length * length)))
    const px = ax + dx * t, pz = az + dz * t
    const d = Math.hypot(x - px, z - pz)
    // Right of travel is (-dz, dx) with +X east and +Z south.
    if (d < best.d) best = { along: start + t * length, lateral: ((x - px) * -dz + (z - pz) * dx) / length, d }
    start += length
  }
  return { along: best.along, lateral: best.lateral }
}

/** A stretch of a line, `from` to `to` metres along it, every 2 m. */
function stretch(line: Point2[], from: number, to: number): Point2[] {
  const out: Point2[] = []
  for (let d = from; d <= Math.min(to, polylineLength(line)); d += 2) out.push(pointAlong(line, d))
  return out
}

describe.skipIf(!hasData)('run character off Quickdraw and the T-Bar', () => {
  const world = hasData ? loadApexWorld() : null!
  const snow = hasData ? buildSnowFeatures(world.grid, world.resort, world.surface, world.canopy) : null!
  const env: SkiEnv = hasData ? { sampleSurface: createSurfaceSampler(world.grid, world.surface, world.canopy, { onMogul: snow.moguls.onMogul }) } : null!
  const terrain = hasData ? snow.cliffs.sampleTerrain : null!
  const run = (name: string): Run => world.resort.runs.find((r) => r.name === name && r.kind === 'line')!
  const special = hasData ? new Set<Mogul>([...snow.natural.bumps, ...(snow.comp?.bumps ?? [])]) : null!
  /** The mapped field on a run: bumps within its corridor, less the snow features. */
  const field = (name: string) => {
    const r = run(name)
    const half = runHalfWidth(r)
    const bumps = snow.moguls.bumps.filter((b) => !special.has(b) && r.parts.some((p) => nearestOnPolyline(b.x, b.z, p).distanceSq < (half * 0.8) ** 2))
    const length = r.parts.reduce((n, p) => n + polylineLength(p), 0)
    const heights = bumps.map((b) => b.height)
    return { bumps, perHundred: (bumps.length / length) * 100, mean: heights.reduce((a, b) => a + b, 0) / heights.length, max: Math.max(...heights) }
  }

  it('gives Gunbarrel heavier bumps, further apart, than the even field on the blacks beside it', () => {
    const gunbarrel = field('Gunbarrel')
    expect(run('Gunbarrel').mogulShape).toBe('heavy')
    for (const name of ['Twenty Two', 'Peashooter', 'Gromit']) {
      const even = field(name)
      expect(gunbarrel.mean, name).toBeGreaterThan(even.mean * 1.12)
      expect(gunbarrel.perHundred, name).toBeLessThan(even.perHundred * 0.92)
    }
    // No crest above the heavy field's tallest.
    expect(gunbarrel.max).toBeLessThanOrEqual(BUMPS.heavy.height + BUMPS.heavy.heightVary + 1e-6)
  })

  it('puts deep bumps on Mini-Colorado, soft moguls on Hanks and chop on The Pit', () => {
    const mini = field('Mini-Colorado')
    expect(mini.perHundred).toBeGreaterThan(50)
    expect(mini.mean).toBeGreaterThan(0.55)
    const hanks = field('Hanks')
    expect(run('Hanks').moguls).toBe(true)
    expect(hanks.perHundred).toBeGreaterThan(40)
    // Sunbowl's softer height: medium moguls, taller than chop.
    expect(hanks.mean).toBeGreaterThan(BUMPS.chop.height + BUMPS.chop.heightVary)
    expect(hanks.mean).toBeLessThan(field('Twenty Two').mean)
    // Chop, not moguls (a few of West Bank's bumps reach into The Pit's corridor beside the chair).
    const pit = field('The Pit')
    expect(pit.perHundred).toBeGreaterThan(30)
    const chopHigh = BUMPS.chop.height + BUMPS.chop.heightVary + 1e-6
    expect(pit.bumps.filter((b) => b.height <= chopHigh).length / pit.bumps.length).toBeGreaterThan(0.9)
  })

  it("loosens West Bank's lanes without any taller crests", () => {
    const west = field('West Bank')
    expect(run('West Bank').mogulShape).toBe('traffic')
    expect(west.max).toBeLessThanOrEqual(BUMPS.mogul.height + BUMPS.mogul.heightVary + 1e-6)
    // Lanes wander: across the run, bump offsets from the line spread over more positions than an even grid's.
    const line = mainLine(run('West Bank'))
    const offsets = west.bumps.slice(0, 400).map((b) => {
      const n = nearestOnPolyline(b.x, b.z, line)
      return Math.round(Math.sqrt(n.distanceSq) * 2) / 2
    })
    expect(new Set(offsets).size).toBeGreaterThan(14)
  })

  it('rides every changed bump run with linked turns and no crash', () => {
    for (const name of ['Gunbarrel', 'Mini-Colorado', 'Hanks', 'The Pit', 'West Bank']) {
      const line = mainLine(run(name))
      for (const cap of [9, 12]) {
        const result = ride(terrain, env, stretch(line, 12, polylineLength(line) - 10), { cap, swing: 0.45, period: 1.1, seconds: 300 })
        expect(result.crashes, `${name} at ${cap} m/s`).toBe(0)
        expect(result.reached, `${name} at ${cap} m/s`).toBe(true)
      }
    }
  })

  it("puts Chute's side hits at its edges, outside Shoot the Chute's track", () => {
    const hits = snow.natural.sideHits
    expect(hits.length).toBeGreaterThanOrEqual(10)
    const line = mainLine(run('Chute'))
    const course = buildEventCourse(world.resort, EVENTS.find((e) => e.id === 'shoot-the-chute')!)
    const track = raceTrack(course)!
    for (const hit of hits) {
      expect(hit.ramp).toBe(true)
      const fromLine = Math.sqrt(nearestOnPolyline(hit.x, hit.z, line).distanceSq)
      expect(fromLine).toBeCloseTo(NATURAL.sideHits[0].offset, 0)
      // The whole hit is clear of the race's groomed track.
      expect(Math.sqrt(nearestOnPolyline(hit.x, hit.z, track.line).distanceSq) - hit.width).toBeGreaterThan(track.halfWidth)
    }
    // Both sides, in turn.
    const sides = hits.map((hit) => Math.sign(project(line, hit.x, hit.z).lateral))
    for (let i = 1; i < sides.length; i++) expect(sides[i]).toBe(-sides[i - 1])
  })

  it('launches a rider who steers into a Chute side hit, and lands', () => {
    const line = mainLine(run('Chute'))
    let launched = 0
    for (const hit of snow.natural.sideHits.slice(2, 8)) {
      const n = project(line, hit.x, hit.z)
      // In from 30 m above, along the hit's own line, then on down the run.
      const path: Point2[] = []
      for (let d = -30; d <= 40; d += 2) path.push([hit.x + hit.dirX * d, hit.z + hit.dirZ * d])
      for (const cap of [12, 16]) {
        const result = ride(terrain, env, path, { cap, speed: cap - 2, seconds: 20 })
        expect(result.crashes, `hit at ${n.along.toFixed(0)} m, ${cap} m/s`).toBe(0)
        if (result.airs.some((a) => a.seconds > 0.3 && Math.hypot(a.at[0] - hit.x, a.at[1] - hit.z) < 4)) launched++
      }
    }
    expect(launched).toBeGreaterThanOrEqual(8)
  })

  it('leaves the middle of the Chute smooth for a straight run', () => {
    const line = mainLine(run('Chute'))
    const result = ride(terrain, env, stretch(line, 250, 760), { cap: 40, speed: 20, seconds: 40 })
    expect(result.crashes).toBe(0)
    expect(result.longestAir).toBeLessThan(0.3)
    for (const hit of snow.natural.sideHits) {
      for (let d = 0; d < polylineLength(line); d += 3) {
        const [x, z] = pointAlong(line, d)
        expect(snow.moguls.sampleTerrain(x, z)?.ramp ?? false).toBe(false)
        if (Math.hypot(x - hit.x, z - hit.z) < 9) throw new Error('side hit within 9 m of the line')
      }
    }
  })

  it('rolls the old aerial site lane with five rollers a rider can pop', () => {
    const rollers = snow.natural.rollers
    expect(rollers).toHaveLength(NATURAL.rollers[0].count)
    const line = mainLine(run('Unnamed cut L5'))
    for (let i = 1; i < rollers.length; i++) expect(Math.hypot(rollers[i].x - rollers[i - 1].x, rollers[i].z - rollers[i - 1].z)).toBeCloseTo(NATURAL.rollers[0].spacing, 0)
    for (const roller of rollers) expect(Math.sqrt(nearestOnPolyline(roller.x, roller.z, line).distanceSq)).toBeLessThan(0.5)
    const offRollers = (result: Ride, least: number) => result.airs.filter((a) => a.seconds > least && rollers.some((r) => Math.hypot(a.at[0] - r.x, a.at[1] - r.z) < 6))
    // Slow, they roll under you.
    const slow = ride(terrain, env, stretch(line, 40, 250), { cap: 8, speed: 6, seconds: 60 })
    expect(slow.crashes).toBe(0)
    expect(slow.reached).toBe(true)
    expect(offRollers(slow, 0.2)).toHaveLength(0)
    // Fast, the crests throw you.
    const fast = ride(terrain, env, stretch(line, 40, 250), { cap: 18, speed: 16, seconds: 60 })
    expect(fast.crashes).toBe(0)
    expect(fast.reached).toBe(true)
    expect(offRollers(fast, 0.2).length).toBeGreaterThanOrEqual(3)
    // At an easy speed a pop at each crest gets you up.
    const crests = rollers.map((r) => [r.x, r.z] as Point2)
    const popping = ride(terrain, env, stretch(line, 40, 250), { cap: 11, speed: 9, seconds: 60, popAt: crests })
    expect(popping.crashes).toBe(0)
    expect(popping.reached).toBe(true)
    expect(offRollers(popping, 0.35).length).toBeGreaterThanOrEqual(4)
  })

  it("keeps Kristi's comp course standing: the event's own bumps and both airs, no mapped bumps in its lane", () => {
    const comp = snow.comp!
    expect(comp).toBeTruthy()
    const def = EVENTS.find((e) => e.format === 'moguls')!
    const event = buildEventCourse(world.resort, def).moguls!
    expect(comp.bumps).toEqual(event.bumps)
    expect(comp.airs.map((a) => a.name)).toEqual(['Top air', 'Bottom air'])
    for (const bump of comp.bumps) expect(snow.moguls.bumps).toContain(bump)
    expect(comp.bumps.filter((b) => b.ramp)).toHaveLength(2)
    for (const bump of snow.moguls.bumps) {
      if (comp.bumps.includes(bump)) continue
      const { s, lateral } = laneCoords(comp, bump.x, bump.z)
      if (s > -5 && s < comp.length + 5) expect(Math.abs(lateral), `bump at ${bump.x.toFixed(0)},${bump.z.toFixed(0)}`).toBeGreaterThan(6.5)
    }
  })

  it("lets a free skier ride Kristi's course straight through both airs", () => {
    const comp = snow.comp!
    const path: Point2[] = []
    for (let s = -20; s <= comp.length + 10; s += 2) path.push(lanePoint(comp, s, 0))
    for (const cap of [9, 11, 13]) {
      const result = ride(terrain, env, path, { cap, speed: cap - 2, seconds: 60 })
      expect(result.crashes, `${cap} m/s`).toBe(0)
      expect(result.reached, `${cap} m/s`).toBe(true)
      for (const air of comp.airs) {
        const [x, z] = lanePoint(comp, air.s, 0)
        const off = result.airs.filter((a) => Math.hypot(a.at[0] - x, a.at[1] - z) < 4)
        expect(Math.max(0, ...off.map((a) => a.seconds)), `${air.name} at ${cap} m/s`).toBeGreaterThan(0.5)
      }
      // The airs throw the rider straight down the lane, well clear of its fence.
      const inLane = result.track.map(([x, z]) => laneCoords(comp, x, z)).filter(({ s }) => s > 0 && s < comp.length)
      expect(Math.max(...inLane.map(({ lateral }) => Math.abs(lateral))), `${cap} m/s`).toBeLessThan(COURSE_DRESSING.pads - 1)
    }
  })

  it("fences Kristi's course down the skier's right on clean snow, pads both edges, and blocks no trail", () => {
    const comp = snow.comp!
    const { fence, pads } = courseDressing(comp)
    // The fence runs the lane's whole length, 7 m right of its centre (the NORAM footage).
    const ends = fence.map(([x, z]) => laneCoords(comp, x, z))
    expect(ends).toHaveLength(2)
    expect(ends[0].s).toBeCloseTo(0, 5)
    expect(ends[1].s).toBeCloseTo(comp.length, 5)
    for (const end of ends) expect(end.lateral).toBeCloseTo(COURSE_DRESSING.fence, 5)
    // Clean snow under it: no bump rises through it and no tree stands in it.
    for (let d = 0; d <= comp.length; d += 1) {
      const [x, z] = lanePoint(comp, d, COURSE_DRESSING.fence)
      expect(snow.moguls.sampleTerrain(x, z)!.height - world.grid.heightAt(x, z), `${d} m down the fence`).toBeLessThan(0.02)
      expect(snow.clearOfTrees(x, z), `${d} m down the fence`).toBe(false)
    }
    // Padded markers in pairs down both edges, inside the fence and clear of the course's bumps.
    expect(pads).toHaveLength(2 * (Math.floor((comp.length - 2 * COURSE_DRESSING.padInset) / COURSE_DRESSING.padSpacing) + 1))
    for (const side of [-1, 1]) expect(pads.filter((pad) => Math.sign(laneCoords(comp, pad.x, pad.z).lateral) === side)).toHaveLength(pads.length / 2)
    for (const pad of pads) {
      expect(Math.abs(laneCoords(comp, pad.x, pad.z).lateral)).toBeLessThan(COURSE_DRESSING.fence)
      expect(snow.moguls.sampleTerrain(pad.x, pad.z)!.height - world.grid.heightAt(pad.x, pad.z)).toBeLessThan(0.02)
    }
    // It is solid, so it must not cut a trail: no run's line crosses it, and the groomer it borders
    // lower down (Adrian's Alley) keeps its line well clear of it.
    const side = (p: Point2, q: Point2, r: Point2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
    const crosses = (a: Point2, b: Point2) => side(a, b, fence[0]) !== side(a, b, fence[1]) && side(fence[0], fence[1], a) !== side(fence[0], fence[1], b)
    for (const r of world.resort.runs) {
      if (r.kind !== 'line') continue
      for (const part of r.parts) for (let i = 1; i < part.length; i++) expect(crosses(part[i - 1], part[i]), r.name).toBe(false)
    }
    const adrians = mainLine(run("Adrian's Alley"))
    const gap = Math.min(...stretch(adrians, 0, polylineLength(adrians)).map(([x, z]) => Math.sqrt(nearestOnPolyline(x, z, fence).distanceSq)))
    expect(gap).toBeGreaterThan(4)
  })
})
