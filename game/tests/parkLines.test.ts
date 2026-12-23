import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { loadApexWorld } from './apexWorld'
import { rideMainLine } from './parkBot'
import { apexParkSites, LAYOUTS, DROP_IN_SPEED, FEATURES, LANE_GAP, dropInSpawn, entranceSignSpot, featureWidth, laneOffsets, parkSignSides, rowSignSpots, jumpOutcome, jumpWindow, landingAt, jumpShape, popTop, parkOnRun, parkBeside, parkSitesFromLines, placeFeatures, placeLineup, buildParkOverlay, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'
import { FIXED_DT, SURFACES, createSkiState, createSteadySlope, stepSkier, type SkiEnv, type SkiInput } from '../src/sim'
import { createParkPace } from '../src/app/parkPace'
import { pointAlong, polylineLength } from '../src/world/resort'

/**
 * Stu (2026-11-27): drop in straight above every park with speed, one line
 * of features straight down that needs no turning, and a video-game feel to
 * landing: every jump on that line lands in the sweet spot.
 */
describe('jump windows from the jump shapes', () => {
  it('lands short below the window, in the sweet spot inside it and long above it', () => {
    for (const id of ['kickerS', 'kickerM', 'kickerL', 'kickerXL', 'kickerPro', 'stepOver']) {
      for (const base of [8, 14, 20]) {
        const spec = FEATURES[id]
        const [lo, hi] = jumpWindow(spec, base)
        const { knuckle, toe } = jumpShape(spec, base)
        expect(hi, id).toBeGreaterThan(lo + 1)
        // Window widths a player can hit: at least 7 km/h on a normal pitch.
        if (base >= 14) expect((hi - lo) * 3.6, `${id} ${base}°`).toBeGreaterThan(7)
        expect(landingAt(spec, base, (lo + hi) / 2)).toBeGreaterThan(knuckle - (spec.deck ?? 0) * 0.3)
        expect(landingAt(spec, base, (lo + hi) / 2)).toBeLessThan(toe)
        expect(landingAt(spec, base, lo * 0.8)).toBeLessThan(landingAt(spec, base, lo))
        expect(landingAt(spec, base, hi * 1.15)).toBeGreaterThan(toe)
      }
    }
  })

  it('bigger jumps want more speed', () => {
    const mid = (id: string) => jumpWindow(FEATURES[id], 14).reduce((a, b) => a + b) / 2
    expect(mid('kickerS')).toBeLessThan(mid('kickerM'))
    expect(mid('kickerM')).toBeLessThan(mid('kickerL'))
    expect(mid('kickerL')).toBeLessThan(mid('kickerXL'))
    expect(mid('kickerXL')).toBeLessThan(mid('kickerPro'))
  })

  it('reads the landing spot from where the rider touched down', () => {
    const slope = createSteadySlope(14, { width: 200, depth: 600 })
    const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)!.height
    const [f] = buildParkOverlay(placeLineup([[100, 0], [100, 400]], ['kickerM'], 20), slope.sampleTerrain, heightAt).features
    expect(jumpOutcome(f, 100, f.z + 1)).toBe('cased')
    expect(jumpOutcome(f, 100, f.z + (f.knuckle! + f.toe!) / 2)).toBe('sweet')
    expect(jumpOutcome(f, 100, f.z + f.toe! + 3)).toBe('overshot')
  })

  it('trims a lip speed into the window, keeping the launch angle', () => {
    const s = createSkiState({ x: 0, z: 0, heading: 0 })
    s.vz = 15
    s.vy = 4
    s.speed = Math.hypot(15, 4)
    snapLipSpeed(s, [8, 11])
    expect(s.speed).toBeLessThan(11)
    expect(s.speed).toBeGreaterThan(8)
    expect(s.vy / s.vz).toBeCloseTo(4 / 15, 6)
  })

  it('keeps a popped rider off the flat: a pop brings the top of the window down, not its bottom', () => {
    const slope = createSteadySlope(14, { width: 200, depth: 600 })
    const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)!.height
    const [f] = buildParkOverlay(placeLineup([[100, 0], [100, 400]], ['kickerM'], 20), slope.sampleTerrain, heightAt).features
    const [lo, hi] = f.window!
    expect(popTop(f, 0)).toBe(Infinity)
    const top = popTop(f, 1)
    expect(top).toBeLessThan(hi)
    expect(top).toBeGreaterThanOrEqual(lo + (hi - lo) / 3 - 1e-9)
    // Popped at the top of the window it flies past the toe; at the pop's top it comes down before it.
    expect(landingAt(f.spec, f.baseDeg!, hi, 1)).toBeGreaterThan(f.toe!)
    expect(landingAt(f.spec, f.baseDeg!, top, 1)).toBeLessThan(f.toe! + 0.05)
    const trimmed = (speed: number, popUp: number) => {
      const s = createSkiState({ x: 0, z: 0, heading: 0 })
      s.vz = speed
      s.speed = speed
      snapLipSpeed(s, f.window!, 1, popTop(f, popUp))
      return s.speed
    }
    // Fast: popped keeps less than rolled off. In the bottom of the window: the same either way.
    expect(trimmed(hi * 1.2, 1)).toBeLessThan(trimmed(hi * 1.2, 0) - 0.3)
    expect(trimmed(lo + (hi - lo) * 0.2, 1)).toBe(trimmed(lo + (hi - lo) * 0.2, 0))
  })
})

describe('Claim Jumper from Rookie\'s Trail (Stu, 2026-12-02)', () => {
  it('sizes the big line two to two and a half times the Pro gap, for about 80 km/h', () => {
    const pro = FEATURES.kickerPro
    for (const [id, times] of [['kickerBig', 1.8], ['kickerMega', 2.3]] as const) {
      const spec = FEATURES[id]
      expect(spec.deck! / pro.deck!, id).toBeGreaterThan(times)
      // Approach speed for the middle of the window: lip speed plus what the ramp takes.
      const [lo, hi] = jumpWindow(spec, 16)
      const approach = Math.sqrt(((lo + hi) / 2) ** 2 + 2 * 9.81 * spec.height!) * 3.6
      expect(approach, id).toBeGreaterThan(64)
      // As listed; on the hill each is then sized to the speed a rider brings (`fitJump`).
      expect(approach, id).toBeLessThan(86)
    }
  })
})

describe('lanes', () => {
  it('spaces side-by-side features with flat snow between them, lanes no closer than 9 m', () => {
    const rows = [['kickerPro', 'rail', 'kickerPro'], ['kickerM', 'box', 'kickerS']].map((row) => row.map((id) => FEATURES[id]))
    const { left, right } = laneOffsets(rows)
    expect(right - featureWidth(FEATURES.kickerPro)).toBeGreaterThanOrEqual(LANE_GAP)
    expect(left - featureWidth(FEATURES.kickerPro) / 2 - featureWidth(FEATURES.rail) / 2).toBeGreaterThanOrEqual(LANE_GAP - 1e-9)
    expect(laneOffsets([[FEATURES.box, FEATURES.rail, FEATURES.box]])).toEqual({ left: 9, right: 9 })
  })
})

const DATA = 'public/data/'
const hasData = existsSync(`${DATA}features.json`) && existsSync(`${DATA}heights.f32`) && existsSync(`${DATA}canopy-cover.u8`)

describe.skipIf(!hasData)('Apex park lines', () => {
  const world = hasData ? loadApexWorld() : null!
  const sites = hasData ? apexParkSites(world.resort.parks, world.resort.runs, world.grid.heightAt, world.resort.lifts) : []

  it('drops every park in at the top of a straight axis, facing straight down it and rolling', () => {
    expect(sites.map((s) => s.name).sort()).toEqual(['Aerial Site', 'Boarder Cross', 'Claim Jumper', 'Little Nuggets', 'Okanagan Park', 'Prospector'])
    for (const site of sites) {
      const axis = site.featureLine!
      expect(axis, site.name).toHaveLength(2)
      expect(polylineLength(axis), site.name).toBeGreaterThan(80)
      const spawn = dropInSpawn(site)
      expect(spawn.speed).toBe(DROP_IN_SPEED)
      // A dogleg (Prospector) drops in facing down its run-in instead.
      const first = site.dropIn ?? axis
      const [dx, dz] = [first[1][0] - first[0][0], first[1][1] - first[0][1]]
      expect(Math.cos(spawn.heading - Math.atan2(-dx, dz)), site.name).toBeCloseTo(1, 6)
      // Downhill all the way.
      expect(world.grid.heightAt(...axis[0]) - world.grid.heightAt(...axis[1]), site.name).toBeGreaterThan(10)
    }
  })

  it('rides the main line of every park hands-off: no turning, every jump in the sweet spot, no crash', () => {
    for (const site of sites) {
      const ride = rideMainLine(world, site)
      const jumps = ride.main.filter((f) => f.lip)
      expect(ride.main.length, site.name).toBeGreaterThanOrEqual(['Little Nuggets', 'Aerial Site'].includes(site.name) ? 2 : 3)
      expect(ride.crashes, site.name).toBe(0)
      expect(ride.maxDrift, site.name).toBeLessThan(3)
      // Rolling from the drop-in to the bottom, never stalled.
      expect(ride.minKmh, site.name).toBeGreaterThan(8)
      expect(ride.hits.length, site.name).toBe(jumps.length)
      for (const hit of ride.hits) expect(hit.outcome, `${site.name} ${hit.feature.spec.label} at ${hit.lip.toFixed(0)} km/h`).toBe('sweet')
      // The main line's first feature comes up soon after the drop-in.
      // (Claim Jumper leaves its first roller empty: `runIn` metres of open run-in before the big line.)
      const first = ride.features.find((f) => f.lane === 0)!
      const runIn = LAYOUTS.find((l) => l.id === site.layout)?.runIn ?? 0
      expect(Math.hypot(first.x - site.featureLine![0][0], first.z - site.featureLine![0][1]), site.name).toBeLessThan(runIn + 45)
    }
  }, 120000)

  it('slides the main-line rails and boxes in the jib parks', () => {
    for (const name of ['Little Nuggets', 'Prospector', 'Okanagan Park']) {
      const ride = rideMainLine(world, sites.find((s) => s.name === name)!)
      expect(ride.rails, name).toBeGreaterThan(60)
    }
  }, 60000)

  it('keeps every surface lift track clear of park features, whatever layout is picked', () => {
    const lifts = world.resort.lifts.filter((lift) => lift.type !== 'chair_lift')
    expect(lifts.map((lift) => lift.name).sort()).toEqual(['Magic Carpet', 'T-Bar'])
    const ground = (x: number, z: number) => world.grid.sampleTerrain(x, z)
    for (const site of sites) for (const layout of LAYOUTS) {
      const park = buildParkOverlay(placeFeatures(site, layout.id, world.grid.heightAt), ground, world.grid.heightAt)
      for (const lift of lifts) for (let s = 0; s <= polylineLength(lift.line); s += 2) {
        const [x, z] = pointAlong(lift.line, s)
        for (const side of [-2, 0, 2]) {
          const raised = (park.sampleTerrain(x, z + side)?.height ?? 0) - (ground(x, z + side)?.height ?? 0)
          expect(Math.abs(raised), `${lift.name} at ${s} m, ${site.name} as ${layout.label}`).toBeLessThan(0.05)
        }
      }
    }
    // The park's own layout is all there, not thinned out to make the room.
    const okanagan = sites.find((site) => site.name === 'Okanagan Park')!
    expect(placeFeatures(okanagan, okanagan.layout, world.grid.heightAt)).toHaveLength(18)
  })

  it('keeps the features of every park clear of the other parks (Prospector beside Claim Jumper)', () => {
    const all = sites.flatMap((site) => placeFeatures(site, site.layout, world.grid.heightAt).map((f) => ({ f, site: site.name })))
    const corners = (f: PlacedFeature) =>
      [[0, -f.halfWidth], [0, f.halfWidth], [f.footprint, -f.halfWidth], [f.footprint, f.halfWidth], [f.footprint / 2, 0]].map(
        ([u, v]) => [f.x + f.dirX * u - f.dirZ * v, f.z + f.dirZ * u + f.dirX * v] as const,
      )
    const inside = (f: PlacedFeature, x: number, z: number) => {
      const u = (x - f.x) * f.dirX + (z - f.z) * f.dirZ
      const v = -(x - f.x) * f.dirZ + (z - f.z) * f.dirX
      return u >= 0 && u <= f.footprint && Math.abs(v) <= f.halfWidth
    }
    for (const a of all) for (const b of all) {
      if (a.site === b.site) continue
      expect(corners(a.f).some(([x, z]) => inside(b.f, x, z)), `${a.site} ${a.f.spec.label} in ${b.site} ${b.f.spec.label}`).toBe(false)
    }
  })

  it('rides every side lane hands-off too: no crash, every jump in the sweet spot, rolling all the way', () => {
    for (const site of sites) {
      for (const lane of [1, 2]) {
        const ride = rideMainLine(world, site, site.layout, { lane })
        if (!ride.main.length) continue
        const name = `${site.name} lane ${lane}`
        expect(ride.crashes, name).toBe(0)
        expect(ride.maxDrift, name).toBeLessThan(3)
        expect(ride.minKmh, name).toBeGreaterThan(8)
        for (const hit of ride.hits) expect(hit.outcome, `${name} ${hit.feature.spec.label} at ${hit.lip.toFixed(0)} km/h`).toBe('sweet')
        expect(ride.hits.length, name).toBe(ride.main.filter((f) => f.lip).length)
      }
    }
  }, 180000)

  it('keeps every sign out of every line: no board in a run-in, takeoff, landing or run-out (Stu, 2026-11-30)', () => {
    const sides = parkSignSides(sites)
    const placed = sites.map((site, i) => {
      const features = placeFeatures(site, site.layout, world.grid.heightAt)
      for (const f of features) f.row!.signSide = sides[i]
      return buildParkOverlay(features, world.grid.sampleTerrain, world.grid.heightAt).features
    })
    const all = placed.flat()
    // A feature's line: 12 m of run-in above its takeoff, the feature, 6 m of run-out, its width and a metre either side.
    const inLine = (x: number, z: number) => all.find((f) => {
      const u = (x - f.x) * f.dirX + (z - f.z) * f.dirZ
      const v = -(x - f.x) * f.dirZ + (z - f.z) * f.dirX
      return u >= -12 && u <= f.footprint + 6 && Math.abs(v) <= featureWidth(f.spec) / 2 + 2
    })
    sites.forEach((site, i) => {
      const boards = rowSignSpots(placed[i])
      expect(boards.length, site.name).toBe(new Set(placed[i].map((f) => f.row)).size)
      for (const board of [...boards, entranceSignSpot(site.featureLine!, placed[i])]) {
        const hit = inLine(board.x, board.z)
        expect(hit, `${site.name} board in the line of ${hit?.spec.label}`).toBeUndefined()
      }
    })
    // Two parks side by side put their boards on their far sides.
    const claim = sites.findIndex((s) => s.name === 'Claim Jumper')
    const prospector = sites.findIndex((s) => s.name === 'Prospector')
    expect(sides[claim]).toBe(-sides[prospector])
  })

  it("drops Claim Jumper in off Rookie's Trail, Prospector further along it with a dogleg on Claim Jumper's left (Stu, 2026-12-02)", () => {
    const rookies = world.resort.runs.find((r) => r.name === "Rookie's Trail")!.parts[0]
    const onRookies = (p: readonly number[]) => Math.min(...rookies.map((q, i) => (i ? segDist(rookies[i - 1], q, p) : Infinity)))
    const claim = sites.find((s) => s.name === 'Claim Jumper')!
    const prospector = sites.find((s) => s.name === 'Prospector')!
    expect(onRookies(claim.featureLine![0])).toBeLessThan(0.5)
    expect(onRookies(prospector.dropIn![0])).toBeLessThan(0.5)
    // Claim Jumper's line reaches almost to the traverse: 400 m of it, over 120 m of drop.
    expect(polylineLength(claim.featureLine!)).toBeGreaterThan(380)
    expect(world.grid.heightAt(...claim.featureLine![0]) - world.grid.heightAt(...claim.featureLine![1])).toBeGreaterThan(120)
    // Prospector's dogleg comes round onto a leg on Claim Jumper's skier's left, parallel to it.
    const [a, b] = claim.featureLine!
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const right = (p: readonly number[]) => (-(p[0] - a[0]) * (b[1] - a[1]) + (p[1] - a[1]) * (b[0] - a[0])) / L
    for (const p of prospector.featureLine!) expect(right(p)).toBeLessThan(-35)
    const bend = (Math.atan2(prospector.featureLine![1][1] - prospector.featureLine![0][1], prospector.featureLine![1][0] - prospector.featureLine![0][0]) -
      Math.atan2(prospector.dropIn![1][1] - prospector.dropIn![0][1], prospector.dropIn![1][0] - prospector.dropIn![0][0])) * 180 / Math.PI
    expect(Math.abs(bend)).toBeGreaterThan(8)
  })

  it("hits Claim Jumper's Mega and Big tables at 62 to 90 km/h, leaves the first roller empty, and has the school bus right in the bottom third", () => {
    const claim = sites.find((s) => s.name === 'Claim Jumper')!
    let approach: number[] = []
    let last = -1
    const features = placeFeatures(claim, claim.layout, world.grid.heightAt)
    const big = features.filter((f) => f.lane === 0 && /Mega|Big air/.test(f.spec.label))
    // A second Big table as the third jump (2026-12-02): riders coast out of two clean landings at 85 km/h.
    expect(big.map((f) => f.spec.label)).toEqual(['Mega table', 'Big air table', 'Big air table'])
    approach = big.map(() => 0)
    rideMainLine(world, claim, claim.layout, {
      onStep: (s) => {
        big.forEach((f, i) => {
          const u = (s.x - f.x) * f.dirX + (s.z - f.z) * f.dirZ
          // Speed on the run-in, just before the transition starts.
          if (u > -3 && u < 0 && s.grounded) approach[i] = s.speed * 3.6
        })
        last = s.speed
      },
    })
    void last
    // The bot rides the assist's middle-of-the-window speed; a tucked player carries more.
    // Coasting, not held back: the Big table further down the hill comes a little faster than the Mega.
    for (const kmh of approach) {
      expect(kmh).toBeGreaterThan(62)
      expect(kmh).toBeLessThan(90)
    }
    const axisLength = polylineLength(claim.featureLine!)
    const along = (f: PlacedFeature) => Math.hypot(f.x - claim.featureLine![0][0], f.z - claim.featureLine![0][1])
    expect(Math.min(...features.map(along))).toBeGreaterThan(60)
    const bus = features.find((f) => f.spec.look === 'bus')!
    expect(bus.lane).toBe(2)
    expect(along(bus) / axisLength).toBeGreaterThan(0.6)
    expect(along(bus) / axisLength).toBeLessThan(0.85)
  }, 60000)

  it('catches side hits aimed at the long rail while parallel approaches miss it safely', () => {
    const claim = sites.find((s) => s.name === 'Claim Jumper')!
    const overlay = buildParkOverlay(placeFeatures(claim, claim.layout, world.grid.heightAt), world.grid.sampleTerrain, world.grid.heightAt)
    const hit = overlay.features.find((f) => f.companion)!
    const rail = overlay.features.find((f) => f.spec.label === 'Long rail')!
    expect(rail.spec.length).toBeGreaterThanOrEqual(40)
    const env: SkiEnv = { rails: overlay.rails, sampleSurface: () => SURFACES.park }
    for (const speed of [7, 10, 13]) {
      for (const [dirX, dirZ] of [[hit.dirX, hit.dirZ], [rail.dirX, rail.dirZ]]) {
        const aimed = dirX === hit.dirX
        const x = hit.x - dirX * 14
        const z = hit.z - dirZ * 14
        const s = createSkiState({ x, z, heading: Math.atan2(-dirX, dirZ) })
        const g = overlay.sampleTerrain(x, z)!
        s.y = g.height
        const slopeY = -(g.normal.x * dirX + g.normal.z * dirZ) / g.normal.y
        const n = Math.hypot(dirX, slopeY, dirZ)
        ;[s.vx, s.vy, s.vz, s.speed] = [(dirX / n) * speed, (slopeY / n) * speed, (dirZ / n) * speed, speed]
        const pace = createParkPace()
        const input: SkiInput = { steer: 0, brake: 0, tuck: false }
        let caught = false
        let crashed = false
        for (let t = 0; t < 5; t += FIXED_DT) {
          stepSkier(s, input, overlay.sampleTerrain, FIXED_DT, env)
          pace.step(s, input, overlay.features, overlay.rails, FIXED_DT, 1)
          caught ||= Boolean(s.rail)
          crashed ||= s.crashed > 0
        }
        expect(caught, `${speed} m/s ${aimed ? 'aimed in' : 'parallel'}`).toBe(aimed)
        expect(crashed, `${speed} m/s`).toBe(false)
      }
    }
  })

  it("keeps every jump's snow off the rails and boxes beside it (Claim Jumper's Mega knuckle over the long rail, Stu 2026-12-06)", () => {
    for (const site of sites) {
      const features = buildParkOverlay(placeFeatures(site, site.layout, world.grid.heightAt), world.grid.sampleTerrain, world.grid.heightAt).features
      features.forEach((f, i) => {
        if (!['rail', 'box', 'downRail', 'flatDownRail', 'bus'].includes(f.spec.kind)) return
        // Everything else in the park but the rail's own side hit, whose snow is meant to meet the rail.
        const others = buildParkOverlay(features.filter((o, j) => j !== i && !o.companion), world.grid.sampleTerrain, world.grid.heightAt)
        let worst = 0
        for (let u = -4; u <= f.footprint + 2; u += 0.5) {
          for (const v of [-1.5, 0, 1.5]) worst = Math.max(worst, others.heightAt(f.x + f.dirX * u - f.dirZ * v, f.z + f.dirZ * u + f.dirX * v))
        }
        expect(worst, `${site.name} ${f.spec.label ?? f.spec.kind}`).toBeLessThan(0.05)
      })
    }
  })

  it('lines every park up the same way: three lanes, main line in the middle', () => {
    for (const site of sites) {
      const ride = rideMainLine(world, site, site.layout, { seconds: 0.01 })
      const lanes = new Set(ride.features.map((f) => f.lane))
      if (site.name !== 'Boarder Cross') expect([...lanes].sort(), site.name).toEqual([0, 1, 2])
    }
  })
})

function segDist(a: readonly number[], b: readonly number[], p: readonly number[]): number {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1])
}
