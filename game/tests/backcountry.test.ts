import { describe, expect, it } from 'vitest'
import { gzipSync, gunzipSync } from 'node:zlib'
import { FIXED_DT, createSkiState, stepSkier, type SkiEnv, type SkiState } from '../src/sim'
import { DESIGN } from '../src/world/backcountry/design'
import { createFrame, generateMountain } from '../src/world/backcountry/generate'
import { packHeights } from '../src/world/backcountry/pack'
import { backcountryWorld } from '../src/world/backcountry/loadWorld'
import { plantBackcountryForest } from '../src/world/backcountry/forest'
import { unpackHeights } from '../src/world/heightPacking'
import { buildSurface } from '../src/world/surface'
import { buildCliffs, makeOutcrop, pillowShape } from '../src/world/cliffs'
import { createSurfaceSampler } from '../src/world/snow'
import { buildParkOverlay } from '../src/world/park'
import { placeBackcountryFeatures } from '../src/app/backcountryLineup'
import { BACKCOUNTRY } from '../src/app/locations'
import type { TerrainManifest } from '../src/world/loadWorld'

const mountain = generateMountain(DESIGN)
const { columns, rows, step, heights, features } = mountain
const manifest = { version: 1, columns, rows, stepMetres: step, originElevation: DESIGN.originElevation, heightEncoding: 'float32-le', attribution: 'test' } as TerrainManifest
const world = backcountryWorld(manifest, heights, features, null)
const { grid } = world
const deg = (rise: number) => (Math.atan(rise) * 180) / Math.PI

describe('backcountry generator', () => {
  // A second whole generation (about 3.5 s alone): give it room when the full suite runs every file at once.
  it('is the same mountain every time', () => {
    const again = generateMountain(DESIGN)
    expect(again.heights).toEqual(heights)
    expect(again.features).toEqual(features)
  }, 20_000)

  it('is a big mountain: about 1,700 m from the summit to the hut', () => {
    expect(features.drop).toBeGreaterThan(1640)
    expect(features.drop).toBeLessThan(1760)
    for (const h of heights) expect(Number.isFinite(h)).toBe(true)
  })

  it('has each zone at its designed pitch down the main line', () => {
    const want: Record<string, [number, number]> = { chutes: [38, 47], knolls: [24, 34], face: [35, 44], roll: [16, 30], 'lower-face': [34, 43], cliffs: [30, 39], step: [16, 28], pillows: [30, 39], glades: [19, 30], gully: [11, 25], runout: [2, 8] }
    const axis = (z: number) => features.mainLine[Math.round(z / 50)][0]
    for (const zone of features.zones) {
      const range = want[zone.id]
      if (!range) continue
      const top = grid.heightAt(axis(zone.fromZ), zone.fromZ)
      const bottom = grid.heightAt(axis(zone.toZ), zone.toZ)
      const pitch = deg((top - bottom) / (zone.toZ - zone.fromZ))
      expect(pitch, zone.label).toBeGreaterThan(range[0])
      expect(pitch, zone.label).toBeLessThan(range[1])
    }
  })

  it('has a sled track from the hut to the summit that never passes 20 degrees', () => {
    const track = features.sledTrack
    expect(track.maxGradeDeg).toBeLessThan(20)
    expect(track.climb).toBeGreaterThan(1600)
    // Measured on the finished ground, not only on the track's own profile.
    let steepest = 0
    for (let i = 3; i < track.line.length; i++) {
      const [ax, az] = track.line[i - 3]
      const [bx, bz] = track.line[i]
      // Along the track (its points are 20 m apart), so the two legs of a hairpin are not compared.
      const grade = Math.abs(grid.heightAt(bx, bz) - grid.heightAt(ax, az)) / 60
      steepest = Math.max(steepest, grade)
    }
    expect(deg(steepest)).toBeLessThan(20)
    const [sx, sz] = track.line[0]
    expect(Math.hypot(sx - features.hut.x, sz - features.hut.z)).toBeLessThan(80)
    const [ex, ez] = track.line[track.line.length - 1]
    expect(Math.hypot(ex - features.summit.x, ez - features.summit.z)).toBeLessThan(60)
  })

  it('has a park line far longer than any Apex park, at a park pitch', () => {
    expect(features.park.length).toBeGreaterThan(1500)
    expect(features.park.pitchDeg).toBeGreaterThan(12)
    expect(features.park.pitchDeg).toBeLessThan(18)
    // Steady: no 40 m stretch flatter than 9 or steeper than 20 degrees.
    const line = features.park.line
    for (let i = 2; i < line.length; i++) {
      const pitch = deg((grid.heightAt(...line[i - 2]) - grid.heightAt(...line[i])) / Math.hypot(line[i][0] - line[i - 2][0], line[i][1] - line[i - 2][1]))
      expect(pitch).toBeGreaterThan(9)
      expect(pitch).toBeLessThan(20)
    }
  })

  it('keeps the upper mountain steep and gives every line its own shape', () => {
    // Share of the snow between the ridge and the park shelf, across the designed lines, that is steeper than 30 degrees.
    const shelf = features.zones.find((zone) => zone.id === 'shelf')!
    const west = features.lines[0].line[0][0]
    const east = features.lines[features.lines.length - 1].line[0][0]
    let steep = 0
    let all = 0
    for (let z = DESIGN.ridgeZ + 40; z < shelf.fromZ - 20; z += 10) {
      for (let x = west - 100; x <= east + 100; x += 10) {
        const pitch = deg((grid.heightAt(x, z - 10) - grid.heightAt(x, z + 10)) / 20)
        all++
        if (pitch > 30) steep++
      }
    }
    console.log(`upper mountain: ${((steep / all) * 100).toFixed(0)}% of the snow is steeper than 30 degrees`)
    expect(steep / all).toBeGreaterThan(0.55)
    expect(features.lines.length).toBeGreaterThanOrEqual(6)
    // Every line has a stretch over 38 degrees and an easing under 25, and no two lines put their steepest stretch in the same place.
    const steepest = features.lines.map((line) => line.stretches.reduce((a, b) => (b.pitchDeg > a.pitchDeg ? b : a)))
    for (const line of features.lines) {
      expect(Math.max(...line.stretches.map((stretch) => stretch.pitchDeg)), line.name).toBeGreaterThan(38)
      expect(Math.min(...line.stretches.map((stretch) => stretch.pitchDeg)), line.name).toBeLessThan(25)
    }
    expect(new Set(steepest.map((stretch) => `${stretch.from}-${stretch.to}`)).size).toBe(features.lines.length)
    // A drop-in on the ridge for each line.
    for (const line of features.lines) {
      const [x, z] = line.line[0]
      expect(features.dropPoints.some((point) => Math.hypot(point.x - x, point.z - z) < 40), line.name).toBe(true)
    }
  })

  it('lists the cliff band as marked drops that grow across the hill, with pillow drops below', () => {
    const marked = features.drops.filter((drop) => drop.marked)
    expect(marked.length).toBeGreaterThanOrEqual(5)
    for (let i = 1; i < marked.length; i++) expect(marked[i].height).toBeGreaterThan(marked[i - 1].height)
    expect(marked[0].height).toBeGreaterThanOrEqual(3)
    expect(marked[marked.length - 1].height).toBeLessThanOrEqual(12)
    expect(features.drops.filter((drop) => drop.kind === 'pillow').length).toBeGreaterThan(40)
    expect(features.drops.filter((drop) => drop.kind === 'cornice').length).toBeGreaterThanOrEqual(3)
    expect(features.drops.filter((drop) => drop.kind === 'lip' || drop.kind === 'roller').length).toBeGreaterThan(20)
  })

  it('breaks every line up across the hill with ribs and runnels', () => {
    // Across 300 m of each line, at every 100 m down the steep part: the ground left after taking out the straight tilt.
    const report: string[] = []
    for (const line of features.lines) {
      let ribbed = 0
      let rows = 0
      for (let i = 2; i < 24; i += 2) {
        const [cx, z] = line.line[i]
        const xs: number[] = []
        const hs: number[] = []
        for (let x = cx - 150; x <= cx + 150; x += 5) {
          xs.push(x)
          hs.push(grid.heightAt(x, z))
        }
        const mx = xs.reduce((a, b) => a + b) / xs.length
        const mh = hs.reduce((a, b) => a + b) / hs.length
        const slope = xs.reduce((sum, x, k) => sum + (x - mx) * (hs[k] - mh), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0)
        const left = hs.map((h, k) => h - mh - slope * (xs[k] - mx))
        rows++
        if (Math.max(...left) - Math.min(...left) > 4) ribbed++
      }
      report.push(`${line.name}: ${ribbed} of ${rows}`)
      expect(ribbed / rows, line.name).toBeGreaterThan(0.6)
    }
    console.log(`cross-sections with 4 m or more of relief: ${report.join(', ')}`)
  })

  it('puts walls beside the couloir lines, leaves every rock band door open and stacks pillows on the spur noses', () => {
    const frame = createFrame(DESIGN)
    // The Hourglass and the Trench run in basins: well down them, the ground 70 m either side stands over 10 m above the line.
    for (const id of ['hourglass', 'trench']) {
      const line = DESIGN.lines.find((l) => l.id === id)!
      for (const below of [250, 450]) {
        const at = (offset: number) => grid.heightAt(...frame.toMap(line.across + offset, below))
        const floor = at(0)
        const sides = (at(-70) + at(70)) / 2
        expect(sides - floor, `${line.name} at ${below} m`).toBeGreaterThan(10)
      }
    }
    // Every rock band: blocks along it, its own heights, and nothing standing in a door.
    for (const band of DESIGN.rockBands) {
      const blocks = features.drops.filter((drop) => {
        if (drop.kind !== 'cliff' || drop.marked) return false
        const { across, below } = frame.toFrame(drop.x, drop.z)
        const slant = ((band.slant ?? 0) * (across - band.across[0])) / (band.across[1] - band.across[0])
        return across >= band.across[0] - 1 && across <= band.across[1] + 1 && Math.abs(below - band.below - slant) < 4
      })
      expect(blocks.length, band.name).toBeGreaterThanOrEqual(band.doors.length + 1)
      for (const block of blocks) {
        expect(block.height, band.name).toBeGreaterThanOrEqual(band.height[0])
        expect(block.height, band.name).toBeLessThanOrEqual(band.height[1])
        const { across } = frame.toFrame(block.x, block.z)
        for (const door of band.doors) expect(Math.abs(across - door.at), `${band.name} door at ${door.at}`).toBeGreaterThanOrEqual(door.width / 2 + block.width / 2 - 0.2)
      }
    }
    // Every pillow stack has its steps, pillows a step or two wide down the nose.
    for (const stack of DESIGN.pillowStacks) {
      const pillows = features.drops.filter((drop) => {
        if (drop.kind !== 'pillow') return false
        const { across, below } = frame.toFrame(drop.x, drop.z)
        return Math.abs(across - stack.across) < stack.spread + stack.width[1] + 3 && below > stack.below - stack.spacing && below < stack.below + stack.count * stack.spacing
      })
      expect(pillows.length, stack.name).toBeGreaterThanOrEqual(stack.count)
      expect(pillows.length, stack.name).toBeLessThanOrEqual(stack.count * 2 + 2)
    }
  })

  it('finds natural lips on roll-overs all over the upper mountain, a few of them kickers', () => {
    const shelf = features.zones.find((zone) => zone.id === 'shelf')!
    const found = features.drops.filter((drop) => drop.kind === 'natural' || drop.kind === 'kicker')
    expect(found.length).toBeGreaterThan(50)
    for (const lip of found) expect(lip.z, 'above the park shelf').toBeLessThan(shelf.fromZ)
    // Spread across the hill, not bunched on one line.
    const xs = found.map((drop) => drop.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1600)
    expect(found.filter((drop) => drop.kind === 'kicker').length).toBeGreaterThanOrEqual(8)
    // None of them sits on a start, or on another drop.
    for (const lip of found) {
      for (const point of features.dropPoints) expect(Math.hypot(lip.x - point.x, lip.z - point.z)).toBeGreaterThan(50)
    }
  })

  it('has a drop-in for every chute that starts at the ridge, and starts above the benches', () => {
    expect(features.dropPoints.filter((point) => !point.hidden).length).toBeGreaterThanOrEqual(15)
    const ids = features.dropPoints.map((point) => point.id)
    for (const id of ['west-couloir', 'east-couloir', 'slot', 'spine-bench', 'hanging-snowfield', 'trench-bench']) expect(ids).toContain(id)
  })

  it('packs to the download format and back without losing a millimetre', () => {
    const exact = Float32Array.from(heights, (h) => Math.round(h * 8192) / 8192)
    const packed = gzipSync(packHeights(exact, columns, rows))
    const inflated = gunzipSync(packed)
    const raw = unpackHeights(inflated.buffer.slice(inflated.byteOffset, inflated.byteOffset + inflated.byteLength) as ArrayBuffer, columns, rows, true)
    expect(new Float32Array(raw)).toEqual(exact)
    expect(packed.length).toBeLessThan(1.6e6)
  })

  it('plants a belt of trees that leaves the park, the track and the upper mountain open', () => {
    const forest = plantBackcountryForest(grid, features, { ecology: BACKCOUNTRY.ecology })
    expect(forest.count).toBeGreaterThan(8000)
    expect(forest.count).toBeLessThan(90000)
    const near = (line: [number, number][], x: number, z: number, r: number) => line.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < r * r)
    for (const chunk of forest.chunks) {
      for (const tree of chunk.trees) {
        expect(tree.y).toBeLessThan(760)
        expect(near(features.park.line, tree.x, tree.z, features.park.halfWidth)).toBe(false)
      }
    }
  })
})

describe('riding the backcountry', () => {
  const surface = buildSurface(grid, world.resort, 5, [{ name: 'Long park', line: features.park.line, halfWidth: features.park.halfWidth - 2 }])
  const built = placeBackcountryFeatures(features, grid.heightAt)
  const placed = [...built.park, ...built.hits]
  const outcrops = features.drops.flatMap((drop, i) => makeOutcrop(grid, drop.x, drop.z, drop.width, drop.depth, drop.height, i, pillowShape(drop)) ?? [])
  const overlay = buildParkOverlay(placed, buildCliffs(outcrops, grid.sampleTerrain).sampleTerrain, grid.heightAt)
  const sampleSurface = createSurfaceSampler(grid, surface, null, { inPark: (x, z) => overlay.inside(x, z) })
  const env: SkiEnv = { sampleSurface, rails: overlay.rails, assist: true }

  /** A rider who keeps to `limit` km/h with round turns across the fall line and follows a line of x by z. */
  function ride(startX: number, startZ: number, targetX: (z: number) => number, limitKmh: number, seconds = 900) {
    const s: SkiState = createSkiState({ x: startX, z: startZ, heading: 0 })
    s.y = overlay.sampleTerrain(startX, startZ)!.height
    let t = 0
    let top = 0
    let crashes = 0
    let airs = 0
    let bigAir = 0
    let airTime = 0
    let wasGrounded = true
    let lastSeq = 0
    let stuck = 0
    const log: string[] = []
    let nextZone = 0
    for (; t < seconds; t += FIXED_DT) {
      const kmh = s.speed * 3.6
      top = Math.max(top, kmh)
      // Swing either side of the target line; wider and harder when over the limit.
      const over = Math.max(0, (kmh - limitKmh) / 20)
      const swing = Math.sin(t * 1.5) * (0.35 + Math.min(0.5, over))
      const pull = Math.max(-0.6, Math.min(0.6, (targetX(s.z) - s.x) / 40))
      // Heading 0 is south; positive steer turns to the rider's right (west).
      // Hands off in the air (steering there is a spin), and if a landing leaves the rider backwards, turn round first.
      const wrapped = Math.atan2(Math.sin(s.heading), Math.cos(s.heading))
      const steer = !s.grounded ? 0 : Math.cos(wrapped) < 0.2 ? -Math.sign(wrapped || 1) : Math.max(-1, Math.min(1, swing - pull - Math.sin(wrapped) * 0.8))
      stepSkier(s, { steer, brake: over > 0.5 ? Math.min(1, over) : 0, tuck: kmh < 25 }, overlay.sampleTerrain, FIXED_DT, env)
      if (s.offMap) break
      if (!s.grounded) airTime += FIXED_DT
      if (s.grounded && !wasGrounded) {
        if (airTime > 0.35) airs++
        bigAir = Math.max(bigAir, airTime)
        airTime = 0
      }
      wasGrounded = s.grounded
      if (s.trick && s.trick.seq !== lastSeq) {
        lastSeq = s.trick.seq
        if (s.trick.grade === 'crash') crashes++
      }
      stuck = s.speed < 0.5 && s.grounded ? stuck + FIXED_DT : 0
      if (process.env.TRACE && Math.round(t / FIXED_DT) % Math.round(4 / FIXED_DT) === 0) log.push(`t ${t.toFixed(0)} x ${s.x.toFixed(0)} z ${s.z.toFixed(0)} y ${s.y.toFixed(0)} ${kmh.toFixed(0)} km/h ${s.mode} hd ${s.heading.toFixed(2)} g ${s.grounded}`)
      while (nextZone < features.zones.length && s.z >= features.zones[nextZone].toZ) {
        log.push(`${features.zones[nextZone].label} done at ${t.toFixed(0)} s, ${kmh.toFixed(0)} km/h`)
        nextZone++
      }
      if (Math.hypot(s.x - features.hut.x, s.z - features.hut.z) < 60 || s.z > features.hut.z + 20 || stuck > 6) break
    }
    return { s, t, top, crashes, airs, bigAir, log, stuck }
  }

  it('rides from the summit to the hut in one go', () => {
    const start = features.dropPoints[0]
    const axis = (z: number) => features.mainLine[Math.min(features.mainLine.length - 1, Math.max(0, Math.round(z / 50)))][0]
    const run = ride(start.x, start.z + 12, axis, 75)
    console.log(`summit to hut: ${run.t.toFixed(0)} s, top ${run.top.toFixed(0)} km/h, ${run.airs} airs (longest ${run.bigAir.toFixed(1)} s), ${run.crashes} crashes, ended at z ${run.s.z.toFixed(0)}\n  ${run.log.join('\n  ')}`)
    expect(run.s.offMap).toBe(false)
    expect(run.s.z).toBeGreaterThan(features.hut.z - 150)
    expect(run.t).toBeGreaterThan(150)
  })

  /** Where a line (any [x, z] path down the map) is across the map at `z`. */
  const along = (path: [number, number][]) => (z: number) => {
    for (let i = 1; i < path.length; i++) if (z <= path[i][1]) return path[i - 1][0] + ((path[i][0] - path[i - 1][0]) * (z - path[i - 1][1])) / Math.max(1, path[i][1] - path[i - 1][1])
    return path[path.length - 1][0]
  }

  it('rides every line from its own drop-in on the ridge to the valley', () => {
    const report: string[] = []
    for (const line of features.lines) {
      const path = line.line
      const targetX = along(path)
      const run = ride(path[0][0], path[0][1] + 14, targetX, 70)
      if (process.env.TRACE === line.id) console.log(run.log.join('\n'))
      report.push(`${line.name}: ${run.t.toFixed(0)} s, top ${run.top.toFixed(0)} km/h, ${run.airs} airs (longest ${run.bigAir.toFixed(1)} s), ${run.crashes} crashes, ended at ${run.s.x.toFixed(0)}, ${run.s.z.toFixed(0)}`)
      expect(run.s.offMap, line.name).toBe(false)
      expect(run.s.z, line.name).toBeGreaterThan(features.hut.z - 400)
    }
    console.log(report.join('\n'))
  })

  it('drops into the bowl from the hidden west ridge point and still reaches the valley', () => {
    const start = features.dropPoints.find((point) => point.hidden)!
    const run = ride(start.x, start.z + 15, () => features.hut.x, 70)
    console.log(`west ridge: ${run.t.toFixed(0)} s, top ${run.top.toFixed(0)} km/h, ended at ${run.s.x.toFixed(0)}, ${run.s.z.toFixed(0)}`)
    expect(run.s.offMap).toBe(false)
    expect(run.s.z).toBeGreaterThan(features.hut.z - 400)
  })

  it('rides from every other start to the valley', () => {
    const lineStarts = features.lines.map((line) => line.line[0])
    const report: string[] = []
    for (const point of features.dropPoints) {
      if (lineStarts.some(([x, z]) => Math.hypot(point.x - x, point.z - z) < 40) || point.id === 'summit' || point.hidden) continue
      // Straight down to the shelf, then home on the nearest line, keeping to this side of the park: aimed straight at
      // the hut from out east (the Trench rib, 2026-12-01) the rider crosses the jump lanes and cases the gap jump.
      const shelfZ = features.zones.find((zone) => zone.id === 'shelf')!.fromZ
      const home = along(features.lines.reduce((a, b) => (Math.abs(along(b.line)(shelfZ) - point.x) < Math.abs(along(a.line)(shelfZ) - point.x) ? b : a)).line)
      const parkX = along(features.park.line)
      const side = point.x > parkX(shelfZ) ? 1 : -1
      const clear = features.park.halfWidth + 20
      const run = ride(point.x, point.z + 12, (z) => (z < shelfZ ? point.x : side > 0 ? Math.max(home(z), parkX(z) + clear) : Math.min(home(z), parkX(z) - clear)), 70)
      report.push(`${point.name}: ${run.t.toFixed(0)} s, top ${run.top.toFixed(0)} km/h, ${run.airs} airs (longest ${run.bigAir.toFixed(1)} s), ${run.crashes} crashes`)
      expect(run.s.offMap, point.name).toBe(false)
      expect(run.s.z, point.name).toBeGreaterThan(features.hut.z - 400)
      expect(run.crashes, point.name).toBeLessThanOrEqual(1)
    }
    console.log(report.join('\n'))
  })

  it('throws a rider off most natural lips and lands them', () => {
    const found = features.drops.filter((drop) => drop.kind === 'natural' || drop.kind === 'kicker')
    const misses: string[] = []
    let thrown = 0
    let crashed = 0
    let longest = 0
    for (const lip of found) {
      // Straight at it down the fall line from 50 m above, at a held riding speed.
      const gx = grid.heightAt(lip.x + 5, lip.z) - grid.heightAt(lip.x - 5, lip.z)
      const gz = grid.heightAt(lip.x, lip.z + 5) - grid.heightAt(lip.x, lip.z - 5)
      const g = Math.hypot(gx, gz)
      const [dx, dz] = [-gx / g, -gz / g]
      const [x, z] = [lip.x - dx * (lip.depth + 45), lip.z - dz * (lip.depth + 45)]
      const s: SkiState = createSkiState({ x, z, heading: Math.atan2(-dx, dz) })
      s.y = overlay.sampleTerrain(x, z)!.height
      // Arriving at a riding speed, as a rider coming down the line would.
      s.speed = 45 / 3.6
      s.vx = dx * s.speed
      s.vz = dz * s.speed
      let air = 0
      let most = 0
      let lastSeq = 0
      let crash = false
      let closest = Infinity
      for (let t = 0; t < 7; t += FIXED_DT) {
        // Aim at the lip until over it, as a rider picking it out would; hands off in the air.
        const ahead = (s.x - lip.x) * dx + (s.z - lip.z) * dz
        const [tx, tz] = ahead < -6 ? [lip.x, lip.z] : [lip.x + dx * 40, lip.z + dz * 40]
        const err = Math.atan2(Math.sin(Math.atan2(-(tx - s.x), tz - s.z) - s.heading), Math.cos(Math.atan2(-(tx - s.x), tz - s.z) - s.heading))
        const steer = s.grounded ? Math.max(-1, Math.min(1, err * 2.5)) : 0
        stepSkier(s, { steer, brake: s.speed > 16 ? 0.6 : 0, tuck: s.speed < 11 }, overlay.sampleTerrain, FIXED_DT, env)
        air = s.grounded ? 0 : air + FIXED_DT
        most = Math.max(most, air)
        closest = Math.min(closest, Math.hypot(s.x - lip.x, s.z - lip.z))
        if (s.trick && s.trick.seq !== lastSeq) {
          lastSeq = s.trick.seq
          if (s.trick.grade === 'crash') crash = true
        }
      }
      if (most > 0.4) thrown++
      else misses.push(`${lip.kind} ${lip.height} m x ${lip.width} m at ${lip.x}, ${lip.z}: ${most.toFixed(2)} s, ${(s.speed * 3.6).toFixed(0)} km/h, passed ${closest.toFixed(1)} m from the lip, lip ground ${(grid.heightAt(lip.x, lip.z) - overlay.sampleTerrain(lip.x, lip.z)!.height).toFixed(1)}`)
      if (crash) crashed++
      longest = Math.max(longest, most)
    }
    console.log(`natural lips: ${thrown} of ${found.length} threw the rider (longest ${longest.toFixed(1)} s), ${crashed} crashes`)
    if (process.env.TRACE === 'lips') console.log(misses.join('\n'))
    expect(thrown / found.length).toBeGreaterThan(0.85)
    expect(crashed / found.length).toBeLessThan(0.05)
  })

  it('sends a rider off every marked cliff into the air and lets them ride away', () => {
    const report: string[] = []
    features.drops.filter((drop) => drop.marked).forEach((spec) => {
      const [x, z] = [spec.x, spec.z - spec.depth - 60]
      const s: SkiState = createSkiState({ x, z, heading: 0 })
      s.y = overlay.sampleTerrain(x, z)!.height
      let air = 0
      let longest = 0
      let grade = ''
      let lastSeq = 0
      let lipKmh = 0
      for (let t = 0; t < 30; t += FIXED_DT) {
        const wasGrounded = s.grounded
        stepSkier(s, { steer: 0, brake: s.speed > 17 ? 0.6 : 0, tuck: s.speed < 12 }, overlay.sampleTerrain, FIXED_DT, env)
        if (wasGrounded && !s.grounded) lipKmh = s.speed * 3.6
        air = s.grounded ? 0 : air + FIXED_DT
        longest = Math.max(longest, air)
        if (s.trick && s.trick.seq !== lastSeq) {
          lastSeq = s.trick.seq
          if (s.trick.kind === 'air') grade = s.trick.grade ?? ''
        }
      }
      report.push(`${spec.name}: ${spec.height} m, off the lip at ${lipKmh.toFixed(0)} km/h, ${longest.toFixed(2)} s in the air, landing ${grade || 'none'}`)
      expect(longest, spec.name ?? '').toBeGreaterThan(0.4)
      expect(grade, spec.name ?? '').not.toBe('crash')
    })
    console.log(report.join('\n'))
  })

  it('lays the long park out as one flowing line', () => {
    const main = built.park.filter((feature) => feature.lane === 0)
    console.log(`long park: ${built.park.length} features in ${main.length} rows over ${features.park.length} m`)
    expect(main.length).toBeGreaterThanOrEqual(20)
    expect(built.park.length).toBeGreaterThanOrEqual(25)
  })

  it('builds a hit on every bench it was asked for, out on the natural lines', () => {
    expect(features.hits.length).toBeGreaterThanOrEqual(6)
    const wanted = features.hits.reduce((sum, hit) => sum + hit.features.length, 0)
    console.log(`hits: ${built.hits.length} features at ${features.hits.length} spots: ${built.hits.map((hit) => `${hit.spec.label} on ${hit.baseDeg?.toFixed(0)} deg`).join(', ')}`)
    expect(built.hits.length).toBe(wanted)
    // None of them sits in the park.
    for (const hit of built.hits) expect(features.park.line.some(([x, z]) => Math.hypot(x - hit.x, z - hit.z) < 60)).toBe(false)
  })
})
