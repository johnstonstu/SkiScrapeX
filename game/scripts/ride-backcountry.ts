/**
 * Ride the backcountry headless: a test rider down every line and from every start, with a report of
 * how each ride went and what the ground along it was like. For judging terrain passes without a player.
 *   npm run ride:backcountry                      prints the table
 *   npm run ride:backcountry -- --out <dir>       also writes rides.json (paths for chase-cam stills)
 *   npm run ride:backcountry -- --only main,slot  rides only those lines or starts
 *   npm run ride:backcountry -- --offset 0        puts the rider down on a start itself (default 12 m below it, past a cornice lip)
 *   npm run ride:backcountry -- --kmh 90          the speed the rider brakes above (default 70)
 *
 * The rider is the one in tests/backcountry.test.ts: round turns either side of a target line, braking
 * over a speed limit, hands off in the air, turning round after a switch landing.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { FIXED_DT, createSkiState, stepSkier, type SkiEnv, type SkiState } from '../src/sim'
import { DESIGN } from '../src/world/backcountry/design'
import { generateMountain, type MountainFeatures } from '../src/world/backcountry/generate'
import { backcountryWorld } from '../src/world/backcountry/loadWorld'
import { buildSurface } from '../src/world/surface'
import { buildCliffs, makeOutcrop, pillowShape } from '../src/world/cliffs'
import { createSurfaceSampler } from '../src/world/snow'
import { buildParkOverlay } from '../src/world/park'
import { placeBackcountryFeatures } from '../src/app/backcountryLineup'
import type { TerrainManifest } from '../src/world/loadWorld'

const args = process.argv.slice(2)
const outDir = args.includes('--out') ? resolve(args[args.indexOf('--out') + 1]) : null
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null
const limitKmh = args.includes('--kmh') ? Number(args[args.indexOf('--kmh') + 1]) : 70
/** Metres below a start's point to put the rider down (12 clears a cornice lip; 0 rides off it). */
const startOffset = args.includes('--offset') ? Number(args[args.indexOf('--offset') + 1]) : 12

const started = Date.now()
const mountain = generateMountain(DESIGN)
const { columns, rows, step, heights, features } = mountain
const manifest = { version: 1, columns, rows, stepMetres: step, originElevation: DESIGN.originElevation, heightEncoding: 'float32-le', attribution: 'ride' } as TerrainManifest
const world = backcountryWorld(manifest, heights, features, null)
const { grid } = world
const surface = buildSurface(grid, world.resort, 5, [{ name: 'Long park', line: features.park.line, halfWidth: features.park.halfWidth - 2 }])
const built = placeBackcountryFeatures(features, grid.heightAt)
const outcrops = features.drops.flatMap((drop, i) => makeOutcrop(grid, drop.x, drop.z, drop.width, drop.depth, drop.height, i, pillowShape(drop)) ?? [])
const overlay = buildParkOverlay([...built.park, ...built.hits], buildCliffs(outcrops, grid.sampleTerrain).sampleTerrain, grid.heightAt)
const sampleSurface = createSurfaceSampler(grid, surface, null, { inPark: (x, z) => overlay.inside(x, z) })
const env: SkiEnv = { sampleSurface, rails: overlay.rails, assist: true }
const shelfZ = features.zones.find((zone) => zone.id === 'shelf')!.fromZ
const deg = (rise: number) => (Math.atan(rise) * 180) / Math.PI

type Point = [number, number]
interface Ride {
  id: string
  name: string
  /** x, y, z, km/h, grounded, heading every quarter second. */
  path: [number, number, number, number, number, number][]
  seconds: number
  end: Point
  valley: boolean
  stuck: boolean
  topKmh: number
  meanKmh: number
  airs: number
  longestAir: number
  crashes: number
  terrain: ReturnType<typeof readGround>
}

function ride(id: string, name: string, startX: number, startZ: number, targetX: (z: number) => number, seconds = 900): Ride {
  const s: SkiState = createSkiState({ x: startX, z: startZ, heading: 0 })
  s.y = overlay.sampleTerrain(startX, startZ)!.height
  let t = 0
  let top = 0
  let crashes = 0
  let airs = 0
  let longest = 0
  let airTime = 0
  let wasGrounded = true
  let lastSeq = 0
  let stuck = 0
  let kmhSum = 0
  let steps = 0
  const path: Ride['path'] = []
  for (; t < seconds; t += FIXED_DT) {
    const kmh = s.speed * 3.6
    top = Math.max(top, kmh)
    kmhSum += kmh
    steps++
    const over = Math.max(0, (kmh - limitKmh) / 20)
    const swing = Math.sin(t * 1.5) * (0.35 + Math.min(0.5, over))
    const pull = Math.max(-0.6, Math.min(0.6, (targetX(s.z) - s.x) / 40))
    const wrapped = Math.atan2(Math.sin(s.heading), Math.cos(s.heading))
    const steer = !s.grounded ? 0 : Math.cos(wrapped) < 0.2 ? -Math.sign(wrapped || 1) : Math.max(-1, Math.min(1, swing - pull - Math.sin(wrapped) * 0.8))
    stepSkier(s, { steer, brake: over > 0.5 ? Math.min(1, over) : 0, tuck: kmh < 25 }, overlay.sampleTerrain, FIXED_DT, env)
    if (s.offMap) break
    if (!s.grounded) airTime += FIXED_DT
    if (s.grounded && !wasGrounded) {
      if (airTime > 0.35) airs++
      longest = Math.max(longest, airTime)
      airTime = 0
    }
    wasGrounded = s.grounded
    if (s.trick && s.trick.seq !== lastSeq) {
      lastSeq = s.trick.seq
      if (s.trick.grade === 'crash') crashes++
    }
    if (steps % Math.round(0.25 / FIXED_DT) === 0) path.push([round(s.x), round(s.y), round(s.z), Math.round(kmh), s.grounded ? 1 : 0, Math.round(s.heading * 100) / 100])
    stuck = s.speed < 0.5 && s.grounded ? stuck + FIXED_DT : 0
    if (Math.hypot(s.x - features.hut.x, s.z - features.hut.z) < 60 || s.z > features.hut.z + 20 || stuck > 6) break
  }
  return {
    id,
    name,
    path,
    seconds: Math.round(t),
    end: [round(s.x), round(s.z)],
    valley: s.z > features.hut.z - 400,
    stuck: stuck > 6,
    topKmh: Math.round(top),
    meanKmh: Math.round(kmhSum / Math.max(1, steps)),
    airs,
    longestAir: Math.round(longest * 10) / 10,
    crashes,
    terrain: readGround(path.filter((p) => p[2] < shelfZ).map((p) => [p[0], p[2]] as Point)),
  }
}

/**
 * What the ground was like along the upper part of a ride (above the park shelf), every 10 m of path:
 * the fall-line pitch, how often it breaks, how much the hill rises either side, and what was close by.
 */
function readGround(points: Point[]) {
  const along: Point[] = []
  let carry = 0
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]
    const [bx, bz] = points[i]
    const d = Math.hypot(bx - ax, bz - az)
    for (let s = 10 - carry; s <= d; s += 10) along.push([ax + ((bx - ax) * s) / d, az + ((bz - az) * s) / d])
    carry = (carry + d) % 10
  }
  if (along.length < 6) return null
  const fall = (x: number, z: number) => {
    const gx = grid.heightAt(x + 5, z) - grid.heightAt(x - 5, z)
    const gz = grid.heightAt(x, z + 5) - grid.heightAt(x, z - 5)
    return { pitch: deg(Math.hypot(gx, gz) / 10), dir: [-gx, -gz] as Point }
  }
  const pitches = along.map(([x, z]) => fall(x, z).pitch)
  // Pitch over 40 m windows down the path, and how often one window differs from the next by 8 degrees or more.
  const windows: number[] = []
  for (let i = 0; i + 4 < along.length; i += 4) {
    const [ax, az] = along[i]
    const [bx, bz] = along[i + 4]
    windows.push(deg((grid.heightAt(ax, az) - grid.heightAt(bx, bz)) / Math.max(1, Math.hypot(bx - ax, bz - az))))
  }
  let breaks = 0
  for (let i = 1; i < windows.length; i++) if (Math.abs(windows[i] - windows[i - 1]) >= 8) breaks++
  // Square to the travel: does the hill rise 6 m or more within 35 m on both sides (a chute, gully or couloir)?
  let walled = 0
  let relief = 0
  for (let i = 1; i < along.length - 1; i++) {
    const [x, z] = along[i]
    const dx = along[i + 1][0] - along[i - 1][0]
    const dz = along[i + 1][1] - along[i - 1][1]
    const l = Math.hypot(dx, dz) || 1
    const [px, pz] = [-dz / l, dx / l]
    const here = grid.heightAt(x, z)
    let left = -Infinity
    let right = -Infinity
    const hs: number[] = []
    for (let k = -60; k <= 60; k += 5) {
      const h = grid.heightAt(x + px * k, z + pz * k)
      hs.push(h)
      if (k < 0 && k >= -35) left = Math.max(left, h - here)
      if (k > 0 && k <= 35) right = Math.max(right, h - here)
    }
    if (left >= 6 && right >= 6) walled++
    // Relief across 120 m after taking out the straight tilt.
    const n = hs.length
    const mk = (n - 1) / 2
    const mh = hs.reduce((a, b) => a + b, 0) / n
    const slope = hs.reduce((sum, h, k) => sum + (k - mk) * (h - mh), 0) / hs.reduce((sum, _, k) => sum + (k - mk) ** 2, 0)
    const left2 = hs.map((h, k) => h - mh - slope * (k - mk))
    relief += Math.max(...left2) - Math.min(...left2)
  }
  const near = features.drops.filter((drop) => along.some(([x, z]) => Math.hypot(drop.x - x, drop.z - z) < 25))
  const km = (along.length * 10) / 1000
  const mean = pitches.reduce((a, b) => a + b, 0) / pitches.length
  return {
    metres: along.length * 10,
    pitchMean: round(mean),
    pitchSd: round(Math.sqrt(pitches.reduce((a, b) => a + (b - mean) ** 2, 0) / pitches.length)),
    steepShare: round(pitches.filter((p) => p > 35).length / pitches.length),
    breaksPerKm: round(breaks / km),
    walledShare: round(walled / Math.max(1, along.length - 2)),
    reliefMean: round(relief / Math.max(1, along.length - 2)),
    dropsNear: near.length,
    dropsPerKm: round(near.length / km),
  }
}

const round = (v: number) => Math.round(v * 10) / 10

function lineTarget(path: Point[]) {
  return (z: number) => {
    for (let i = 1; i < path.length; i++) if (z <= path[i][1]) return path[i - 1][0] + ((path[i][0] - path[i - 1][0]) * (z - path[i - 1][1])) / Math.max(1, path[i][1] - path[i - 1][1])
    return path[path.length - 1][0]
  }
}

const rides: Ride[] = []
const want = (id: string) => !only || only.includes(id)
for (const line of features.lines as MountainFeatures['lines']) {
  if (!want(line.id)) continue
  rides.push(ride(line.id, line.name, line.line[0][0], line.line[0][1] + 14, lineTarget(line.line)))
}
const lineStarts = features.lines.map((line) => line.line[0])
for (const point of features.dropPoints) {
  if (!want(point.id)) continue
  if (lineStarts.some(([x, z]) => Math.hypot(point.x - x, point.z - z) < 40)) continue
  const below = point.id === 'summit' ? features.mainLine : null
  // Off a start that is not a line: straight down to the shelf, then home on the nearest line, keeping to this side of the
  // park (riding into the side of a park feature stops you dead).
  const nearest = features.lines.reduce((a, b) => (Math.abs(lineTarget(b.line)(shelfZ) - point.x) < Math.abs(lineTarget(a.line)(shelfZ) - point.x) ? b : a))
  const home = lineTarget(nearest.line)
  const parkX = lineTarget(features.park.line)
  const clear = features.park.halfWidth + 20
  const side = point.x > parkX(shelfZ) ? 1 : -1
  const homeBeside = (z: number) => (side > 0 ? Math.max(home(z), parkX(z) + clear) : Math.min(home(z), parkX(z) - clear))
  const target = below ? (z: number) => features.mainLine[Math.min(features.mainLine.length - 1, Math.max(0, Math.round(z / 50)))][0] : (z: number) => (z < shelfZ ? point.x : homeBeside(z))
  rides.push(ride(point.id, point.name, point.x, point.z + startOffset, target))
}

const pad = (v: unknown, n: number) => String(v).padEnd(n)
console.log(`${pad('ride', 22)}${pad('s', 5)}${pad('top', 5)}${pad('mean', 5)}${pad('airs', 5)}${pad('long', 5)}${pad('crash', 6)}${pad('end', 7)}| ${pad('m', 6)}${pad('pitch', 6)}${pad('sd', 5)}${pad('>35', 5)}${pad('brk/km', 7)}${pad('walled', 7)}${pad('relief', 7)}${pad('drops/km', 8)}`)
for (const r of rides) {
  const g = r.terrain
  console.log(`${pad(r.name.slice(0, 21), 22)}${pad(r.seconds, 5)}${pad(r.topKmh, 5)}${pad(r.meanKmh, 5)}${pad(r.airs, 5)}${pad(r.longestAir, 5)}${pad(r.crashes, 6)}${pad(r.stuck ? 'STUCK' : r.valley ? 'hut' : 'short', 7)}| ${g ? `${pad(g.metres, 6)}${pad(g.pitchMean, 6)}${pad(g.pitchSd, 5)}${pad(g.steepShare, 5)}${pad(g.breaksPerKm, 7)}${pad(g.walledShare, 7)}${pad(g.reliefMean, 7)}${pad(g.dropsPerKm, 8)}` : '-'}`)
}
const all = rides.filter((r) => r.terrain)
const avg = (f: (r: Ride) => number) => round(all.reduce((a, r) => a + f(r), 0) / Math.max(1, all.length))
console.log(`mean of ${all.length} rides: pitch ${avg((r) => r.terrain!.pitchMean)}, sd ${avg((r) => r.terrain!.pitchSd)}, >35 ${avg((r) => r.terrain!.steepShare)}, breaks/km ${avg((r) => r.terrain!.breaksPerKm)}, walled ${avg((r) => r.terrain!.walledShare)}, relief ${avg((r) => r.terrain!.reliefMean)} m, drops/km ${avg((r) => r.terrain!.dropsPerKm)}, airs ${avg((r) => r.airs)}, crashes ${rides.reduce((a, r) => a + r.crashes, 0)}, stuck ${rides.filter((r) => r.stuck).length}, short ${rides.filter((r) => !r.valley).length}`)
if (outDir) {
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'rides.json'), JSON.stringify(rides))
  console.log(`rides.json -> ${outDir}`)
}
console.log(`${rides.length} rides in ${((Date.now() - started) / 1000).toFixed(1)} s`)
