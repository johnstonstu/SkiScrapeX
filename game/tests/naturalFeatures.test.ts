import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createTerrainGrid } from '../src/world/terrainGrid'
import { areaPillows, buildNaturalFeatures, findRim, NATURAL, rimCornices } from '../src/world/naturalFeatures'
import { bumpField, type Mogul } from '../src/world/moguls'
import { outcropTop } from '../src/world/cliffs'
import { buildSnowFeatures } from '../src/world/snowFeatures'
import { createSurfaceSampler } from '../src/world/snow'
import { nearestOnPolyline, pointAlong, polylineLength, type Point2, type Run } from '../src/world/resort'
import { FIXED_DT, createSkiState, stepSkier, type SampleTerrain, type SkiEnv } from '../src/sim'
import { loadApexWorld } from './apexWorld'

/**
 * The bowl's snow features (#171): cornices on the lee rim, pillows over the
 * short firs on the headwall, and the Tooth Tusk choke. First on a made-up
 * ridge, then on the Apex data: found where they should be, never on a run's
 * line, and you can drop them and ride away.
 */

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)
const SIZE = 81
const STEP = 5
/** A ridge falling east at 8° to x = 150, then a 38° headwall. */
const ground = (x: number) => (x < 150 ? 600 - x * tan(8) : 600 - 150 * tan(8) - (x - 150) * tan(38))
const grid = createTerrainGrid({ columns: SIZE, rows: SIZE, stepMetres: STEP }, Float32Array.from({ length: SIZE * SIZE }, (_, i) => ground((i % SIZE) * STEP)))
const line = (name: string, points: Point2[], groomed: boolean, difficulty = 'advanced'): Run => ({ id: name, name, difficulty, groomed, kind: 'line', parts: [points] })
const ridge = line('Ridge', [[60, 10], [60, 390]], true, 'intermediate')
const drop = line('Drop', [[100, 200], [320, 200]], false)
const RIM = { name: 'Rim', ridge: 'Ridge', scan: [1, 0] as Point2, from: 20, to: 380 }

describe('natural snow features on a made-up ridge', () => {
  const points = findRim(grid, ridge.parts[0], RIM)
  const cornices = rimCornices(grid, null, points, [ridge, drop])

  it('finds the rollover where the ridge breaks into the headwall', () => {
    expect(points.length).toBeGreaterThan(110)
    for (const [x] of points) expect(Math.abs(x - 150)).toBeLessThan(6)
  })

  it('lays a cornice along the rim, facing out over the headwall', () => {
    expect(cornices.length).toBeGreaterThan(80)
    for (const b of cornices) {
      expect(b.ramp).toBe(true)
      expect(b.dirX).toBeGreaterThan(0.95)
      // The crest sits just behind the break, so its face hangs over the steep.
      expect(b.x).toBeGreaterThan(140)
      expect(b.x).toBeLessThan(152)
      expect(b.height).toBeLessThanOrEqual(NATURAL.cornice.height * (1 + NATURAL.cornice.heightVary) + 1e-6)
    }
  })

  it('leaves a clean roll-in either side of a line run', () => {
    for (const b of cornices) expect(Math.abs(b.z - 200)).toBeGreaterThanOrEqual(NATURAL.cornice.lineGap - 0.5)
    // On the line itself the snow is the plain rollover.
    const field = bumpField(cornices)
    for (let x = 120; x <= 170; x += 1) expect(field.profile(x, 200)).toBeNull()
    // Beside the gap the lip is there (the rim is found where the roll reaches 30°, about x = 152).
    expect(field.profile(150, 230)?.rise ?? 0).toBeGreaterThan(0.8)
  })

  it('puts pillows on sparse short trees only, outside the run', () => {
    const cover = new Float32Array(SIZE * SIZE)
    const height = new Float32Array(SIZE * SIZE)
    const plant = (x: number, z: number, c: number, h: number) => {
      const i = Math.round(z / STEP) * SIZE + Math.round(x / STEP)
      cover[i] = c
      height[i] = h
    }
    plant(220, 100, 0.3, 4) // sparse short firs: a pillow
    plant(240, 300, 0.25, 5) // and another
    plant(230, 200, 0.3, 4) // in the Drop run: no
    plant(260, 120, 0.9, 6) // dense forest: no
    plant(280, 320, 0.3, 18) // tall trees: no
    const area = { name: 'Headwall', ring: [[160, 20], [390, 20], [390, 380], [160, 380]] as Point2[] }
    const pillows = areaPillows(grid, { cover, height }, area, [ridge, drop], [], () => false, { ...NATURAL.pillow, share: 1 })
    expect(pillows.length).toBe(2)
    for (const p of pillows) {
      expect(p.ramp).toBe(true)
      expect(Math.abs(p.z - 200)).toBeGreaterThan(10.5)
    }
  })

  it('keeps trees off the features', () => {
    const features = buildNaturalFeatures(grid, null, [ridge, drop], () => false, { ...NATURAL, rims: [RIM], pillowAreas: [] })
    expect(features.cornices.length).toBe(cornices.length)
    const b = features.cornices[Math.floor(features.cornices.length / 2)]
    expect(features.near(b.x, b.z)).toBe(true)
    expect(features.near(b.x + 40, b.z)).toBe(false)
  })
})

const DATA = 'public/data/'
const hasData = existsSync(`${DATA}features.json`) && existsSync(`${DATA}heights.f32`) && existsSync(`${DATA}canopy-cover.u8`)

/** Ski a line with a simple bot (steers for a point 20 m ahead, brakes over 16 m/s): bottom reached, airs and crashes. */
function rideLine(sampleTerrain: SampleTerrain, env: SkiEnv, path: Point2[], speed = 3, seconds = 90) {
  const end = path[path.length - 1]
  const s = createSkiState({ x: path[0][0], z: path[0][1], heading: Math.atan2(-(path[1][0] - path[0][0]), path[1][1] - path[0][1]) })
  s.y = sampleTerrain(path[0][0], path[0][1])!.height
  s.vx = -Math.sin(s.heading) * speed
  s.vz = Math.cos(s.heading) * speed
  s.speed = speed
  let reached = false
  let crashes = 0
  let air = 0
  let longestAir = 0
  for (let t = 0; t < seconds && !reached; t += FIXED_DT) {
    let k = 0
    let near = Infinity
    path.forEach(([x, z], i) => {
      const d = (x - s.x) ** 2 + (z - s.z) ** 2
      if (d < near) ((near = d), (k = i))
    })
    for (let ahead = 0; k < path.length - 1 && ahead < 20; k++) ahead += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1])
    const want = Math.atan2(-(path[k][0] - s.x), path[k][1] - s.z)
    const error = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
    const wasCrashed = s.crashed > 0
    stepSkier(s, { steer: s.grounded ? Math.max(-1, Math.min(1, error * 2.5)) : 0, brake: s.speed > 16 ? 0.7 : 0, tuck: false }, sampleTerrain, FIXED_DT, env)
    if (s.crashed > 0 && !wasCrashed) crashes++
    air = s.grounded ? 0 : air + FIXED_DT
    longestAir = Math.max(longestAir, air)
    reached = Math.hypot(end[0] - s.x, end[1] - s.z) < 12
  }
  return { reached, crashes, longestAir, at: [Math.round(s.x), Math.round(s.z)] }
}

/** Straight down the fall line from `back` metres behind a bump, through it and `on` metres past. */
function throughBump(b: Mogul, back: number, on: number): Point2[] {
  const path: Point2[] = []
  for (let t = -back; t <= on; t += 2) path.push([b.x + b.dirX * t, b.z + b.dirZ * t])
  return path
}

describe.skipIf(!hasData)('natural snow features in the Quickdraw bowl', () => {
  const world = hasData ? loadApexWorld() : null!
  const snow = hasData ? buildSnowFeatures(world.grid, world.resort, world.surface, world.canopy) : null!
  const env: SkiEnv = hasData ? { sampleSurface: createSurfaceSampler(world.grid, world.surface, world.canopy, { onMogul: snow.moguls.onMogul }) } : null!
  const lines = hasData ? world.resort.runs.filter((r) => r.kind === 'line') : []

  it('corniced the rim below Grandmother’s and put pillows on the headwall', () => {
    const { cornices, pillows, rims } = snow.natural
    expect(rims[0].points.length).toBeGreaterThan(60)
    expect(cornices.length).toBeGreaterThan(25)
    expect(pillows.length).toBeGreaterThan(40)
    for (const b of [...cornices, ...pillows]) expect(b.ramp).toBe(true)
    // In the field the physics rides: every feature is in the mogul field's bump list.
    const all = new Set(snow.moguls.bumps)
    for (const b of snow.natural.bumps) expect(all.has(b)).toBe(true)
  })

  it('keeps every run line clear: the features never touch a centreline', () => {
    const field = bumpField(snow.natural.bumps)
    for (const run of lines) {
      for (const part of run.parts) {
        const length = polylineLength(part)
        for (let s = 0; s <= length; s += 2) {
          const [x, z] = pointAlong(part, s)
          if (x < 1550 || x > 2150 || z < 1600 || z > 2250) continue
          expect(field.profile(x, z), `${run.name} at ${x.toFixed(0)},${z.toFixed(0)}`).toBeNull()
        }
      }
    }
  })

  it('keeps trees off the features and moguls off the cornices', () => {
    for (const b of snow.natural.bumps) expect(snow.clearOfTrees(b.x, b.z)).toBe(false)
    const natural = new Set(snow.natural.bumps)
    for (const m of snow.moguls.bumps) {
      if (natural.has(m)) continue
      for (const c of snow.natural.cornices) expect((m.x - c.x) ** 2 + (m.z - c.z) ** 2).toBeGreaterThan(4 ** 2)
    }
  })

  it('gates Tooth Tusk with a rock either side at the entrance and the band, and leaves the line open', () => {
    const run = lines.find((r) => r.name === 'Tooth Tusk')!
    const path = run.parts.reduce((a, b) => (polylineLength(b) > polylineLength(a) ? b : a))
    for (const at of [33, 58]) {
      const [x, z] = pointAlong(path, at)
      const [nx, nz] = pointAlong(path, at + 1)
      const gate = snow.outcrops.filter((o) => Math.hypot(o.x - x, o.z - z) < 14)
      expect(gate.length, `gate at ${at} m`).toBe(2)
      // One each side of the line, with room between the rocks' inner ends.
      const side = (o: (typeof gate)[number]) => (o.x - x) * -(nz - z) + (o.z - z) * (nx - x)
      expect(Math.sign(side(gate[0]))).not.toBe(Math.sign(side(gate[1])))
      const gap = Math.hypot(gate[0].x - gate[1].x, gate[0].z - gate[1].z) - (gate[0].width + gate[1].width) / 2
      expect(gap, `gate at ${at} m`).toBeGreaterThan(8)
      expect(gap, `gate at ${at} m`).toBeLessThan(14)
    }
    for (let s = 10; s <= 80; s += 1) {
      const [px, pz] = pointAlong(path, s)
      for (const o of snow.outcrops) expect(outcropTop(o, px, pz)).toBeNull()
    }
  })

  it('still skis Tooth Tusk and Sweet Sue top to bottom past the rocks', () => {
    const { sampleTerrain } = snow.cliffs
    for (const name of ['Tooth Tusk', 'Sweet Sue']) {
      const run = lines.find((r) => r.name === name)!
      const path = run.parts.reduce((a, b) => (polylineLength(b) > polylineLength(a) ? b : a))
      const r = rideLine(sampleTerrain, env, path)
      console.log(`${name}: ${r.reached ? 'reached the bottom' : `stopped at ${r.at}`}, longest air ${r.longestAir.toFixed(2)} s, crashes ${r.crashes}`)
      expect(r.reached, `${name} ended at ${r.at}`).toBe(true)
      expect(r.crashes, name).toBe(0)
    }
  }, 60000)

  it('drops off a cornice and rides away', () => {
    const { cornices } = snow.natural
    // The middle of the longest lip (between Chaser and Toilet Bowl).
    const lip = cornices.filter((b) => b.z > 1875 && b.z < 1925)
    expect(lip.length).toBeGreaterThan(8)
    const b = lip[Math.floor(lip.length / 2)]
    const r = rideLine(snow.cliffs.sampleTerrain, env, throughBump(b, 30, 60), 6, 30)
    console.log(`cornice ${b.height.toFixed(2)} m at ${b.x.toFixed(0)},${b.z.toFixed(0)}: air ${r.longestAir.toFixed(2)} s, crashes ${r.crashes}`)
    expect(r.longestAir).toBeGreaterThan(0.3)
    expect(r.crashes).toBe(0)
    expect(r.reached).toBe(true)
  }, 30000)

  it('pops off a pillow and rides away', () => {
    let airs = 0
    let crashes = 0
    const sample = snow.natural.pillows.filter((_, i) => i % 6 === 0)
    for (const p of sample) {
      const r = rideLine(snow.cliffs.sampleTerrain, env, throughBump(p, 24, 30), 8, 20)
      if (r.longestAir > 0.15) airs++
      crashes += r.crashes
    }
    console.log(`pillows: ${airs} of ${sample.length} gave air over 0.15 s, crashes ${crashes}`)
    expect(airs).toBeGreaterThan(sample.length / 2)
    expect(crashes).toBe(0)
  }, 60000)
})
