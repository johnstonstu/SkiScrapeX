import { FIXED_DT, SURFACES, createSkiState, stepSkier, type SkiInput, type SkiState, type SkiEnv, type SampleTerrain } from '../src/sim'
import { buildParkOverlay, dropInSpawn, jumpOutcome, parkRideLine, placeFeatures, type ParkSite, type PlacedFeature } from '../src/world/park'
import { pointAlong, polylineLength, type Point2 } from '../src/world/resort'
import type { ApexWorld } from './apexWorld'
import { createParkPace } from '../src/app/parkPace'

export interface Hit { feature: PlacedFeature; lip: number; outcome: string | null; grade: string | null }

/**
 * A park bot: drop in at the top of a park and ride it hands-off (no
 * steering, no tuck or brake) with the park assist, as a player who just
 * points it down the main line. Optionally pops at each lip.
 */
export function rideMainLine(world: ApexWorld, site: ParkSite, layout = site.layout, opts: { pop?: boolean; seconds?: number; pace?: number; lane?: number; onStep?: (s: SkiState, terrain: SampleTerrain, features: PlacedFeature[]) => void } = {}) {
  const features = placeFeatures(site, layout, world.grid.heightAt)
  const overlay = buildParkOverlay(features, world.grid.sampleTerrain, world.grid.heightAt)
  const env: SkiEnv = { rails: overlay.rails, sampleSurface: () => SURFACES.park }
  const lane = opts.lane ?? 0
  const spawn = dropInSpawn(site)
  // A side lane: drop in on the main axis and line up with the lane before its first feature, as a player would.
  const laneSide = lane ? features.find((f) => f.lane === lane) : undefined
  if (laneSide) {
    const sx = -Math.cos(spawn.heading), sz = -Math.sin(spawn.heading)
    const off = (laneSide.x - spawn.x) * sx + (laneSide.z - spawn.z) * sz
    spawn.x += sx * off
    spawn.z += sz * off
  }
  const s = createSkiState(spawn)
  const g = overlay.sampleTerrain(s.x, s.z)!
  s.y = g.height
  // As createSkier does for a rolling spawn.
  const fwd = { x: -Math.sin(s.heading), z: Math.cos(s.heading) }
  const slopeY = -(g.normal.x * fwd.x + g.normal.z * fwd.z) / g.normal.y
  const len = Math.hypot(fwd.x, slopeY, fwd.z)
  s.vx = (fwd.x / len) * spawn.speed; s.vy = (slopeY / len) * spawn.speed; s.vz = (fwd.z / len) * spawn.speed; s.speed = spawn.speed
  const axis = site.featureLine!
  const dx = axis[1][0] - axis[0][0], dz = axis[1][1] - axis[0][1]
  const L = Math.hypot(dx, dz)
  const [ax, az] = site.dropIn ? (laneSide ? lanePoint(...axis[0]) : axis[0]) : laneSide ? [spawn.x, spawn.z] : axis[0]
  const main = features.filter((f) => (f.lane ?? 0) === lane && !f.companion)
  // A dogleg (Prospector): the rider follows the run-in round the bend as a player would, then lets it run.
  // A side lane: the rider steers to hold the lane down the run-in (a cross-slope drop-in drifts), then lets it run.
  const ride: Point2[] | null = site.dropIn
    ? parkRideLine(site).map(([x, z]) => (laneSide ? lanePoint(x, z) : [x, z]) as Point2)
    : laneSide ? [lanePoint(...axis[0]), lanePoint(...axis[axis.length - 1])] : null
  const firstAt = laneSide ? Math.hypot(laneSide.x - lanePoint(...axis[0])[0], laneSide.z - lanePoint(...axis[0])[1]) : 0
  const bendAt = site.dropIn ? polylineLength(site.dropIn) : 0
  const holdUntil = site.dropIn ? Infinity : firstAt - 12
  // A side lane: between features the rider steers back onto the lane (a rail exit or a cross-slope drifts),
  // and lets it run over the last 12 m to each feature and through it. Drift counts where it matters: at each feature.
  const laneStarts = laneSide ? main.map((f) => ((f.x - axis[0][0]) * dx + (f.z - axis[0][1]) * dz) / L) : []
  const laneEnds = laneSide ? main.map((f, i) => laneStarts[i] + f.footprint) : []
  const handsOff = (u: number) => laneStarts.some((a, i) => u > a - 12 && u < laneEnds[i] + 4)
  function lanePoint(x: number, z: number): Point2 {
    // Shift a point of the ride line over to the lane, square to the feature axis.
    const ux = dx / L, uz = dz / L
    const off = laneSide ? (-(laneSide.x - axis[0][0]) * uz + (laneSide.z - axis[0][1]) * ux) : 0
    return [x - uz * off, z + ux * off]
  }
  const hits: Hit[] = []
  let crashes = 0, maxDrift = 0, minKmh = Infinity, rails = 0
  const pace = createParkPace()
  let lastSeq = 0
  let wasDown = false
  const input: SkiInput = { steer: 0, brake: 0, tuck: false }
  let t = 0
  for (; t < (opts.seconds ?? 120); t += FIXED_DT) {
    const along = ((s.x - ax) * dx + (s.z - az) * dz) / L
    if (along > L - 3) break
    if (ride) {
      // Steer toward a point 14 m on along the ride line; measure drift from the line itself.
      let best = Infinity, at = 0
      const total = polylineLength(ride)
      for (let u = 0; u <= total; u += 1) {
        const [px, pz] = pointAlong(ride, u)
        const d = Math.hypot(px - s.x, pz - s.z)
        if (d < best) ((best = d), (at = u))
      }
      if (at > bendAt + 20 && (laneSide && !site.dropIn ? handsOff(at) : at > holdUntil)) maxDrift = Math.max(maxDrift, best)
      const [tx, tz] = pointAlong(ride, at + 14)
      const n = Math.hypot(tx - s.x, tz - s.z) || 1
      const travel = Math.hypot(s.vx, s.vz) || 1
      // Right of travel is (-vz, vx).
      const right = ((tx - s.x) * -s.vz + (tz - s.z) * s.vx) / (n * travel)
      const steering = laneSide && !site.dropIn ? !handsOff(at) : at < holdUntil
      input.steer = s.grounded && steering ? Math.max(-1, Math.min(1, right * (at < bendAt + 25 ? 3 : 1))) : 0
    } else {
      input.steer = 0
      maxDrift = Math.max(maxDrift, Math.abs((-(s.x - ax) * dz + (s.z - az) * dx) / L))
    }
    // On a rail it balances, as every player does: a rail meets you leaning the way you came at it. That goes for
    // the hands-off main line too: Okanagan's flat rail, met 0.6 m off centre and left to lean, turned the rider
    // 10 degrees on the way off (2026-12-02).
    if (s.rail) input.steer = Math.max(-1, Math.min(1, -(1.5 * s.rail.balance + 0.4 * s.rail.balanceRate)))
    if (t > 1) minKmh = Math.min(minKmh, s.speed * 3.6)
    // Pop: hold jump on the ramp, let go at the lip.
    if (opts.pop) {
      const next = main.find((f) => f.lip && ((f.lip.x - s.x) * f.dirX + (f.lip.z - s.z) * f.dirZ) > 0 && ((f.lip.x - s.x) * f.dirX + (f.lip.z - s.z) * f.dirZ) < 6)
      input.jump = Boolean(next) && s.grounded
    }
    stepSkier(s, input, overlay.sampleTerrain, FIXED_DT, env)
    pace.step(s, input, features, overlay.rails, FIXED_DT, opts.pace ?? 1)
    const landed = pace.takeLanding()
    if (landed && (landed.feature.lane ?? 0) === lane) hits.push({ feature: landed.feature, lip: landed.lipSpeed * 3.6, outcome: landed.outcome, grade: null })
    opts.onStep?.(s, overlay.sampleTerrain, features)
    if (s.crashed > 0 && !wasDown) crashes++
    wasDown = s.crashed > 0
    if (s.rail) rails++
    if (s.trick && s.trick.seq !== lastSeq) {
      lastSeq = s.trick.seq
      if (s.trick.kind === 'air' && hits.length) hits[hits.length - 1].grade = s.trick.grade
    }
  }
  return { features, main, hits, crashes, maxDrift, minKmh, rails, time: t, end: s }
}

export function fmtRide(name: string, r: ReturnType<typeof rideMainLine>) {
  const lines = r.hits.map((h) => `  ${h.feature.spec.label.padEnd(22)} lip ${h.lip.toFixed(0)} km/h window ${(h.feature.window![0] * 3.6).toFixed(0)}-${(h.feature.window![1] * 3.6).toFixed(0)} ${h.outcome} ${h.grade}`)
  return `${name}: main ${r.main.map((f) => f.spec.kind[0]).join('')} jumps hit ${r.hits.length}/${r.main.filter((f) => f.lip).length} rails ${r.rails} crashes ${r.crashes} drift ${r.maxDrift.toFixed(1)} m min ${r.minKmh.toFixed(0)} km/h time ${r.time.toFixed(1)}s\n${lines.join('\n')}`
}

/**
 * Ride at one jump `cut` degrees off its axis (positive: from its left, heading right) through its lip,
 * `offset` metres right of the middle, on the regular controls with the park pace on (as the game does), and
 * hands-off for the last 8 m and in the air. Stops `after` seconds past the first touchdown of the jump's air.
 * For the cut-landing probe (tuning/cutLanding.test.ts) and the camera framing test.
 */
export function rideAcross(
  world: ApexWorld,
  site: ParkSite,
  label: string,
  cut: number,
  opts: { offset?: number; pace?: number; ski?: SkiEnv['ski']; after?: number; onStep?: (s: SkiState, terrain: SampleTerrain, features: PlacedFeature[], phase: 'run-in' | 'air' | 'landed') => void } = {},
) {
  const placed = placeFeatures(site, site.layout, world.grid.heightAt)
  const overlay = buildParkOverlay(placed, world.grid.sampleTerrain, world.grid.heightAt)
  const jump = overlay.features.find((f) => f.spec.label === label && (f.lane ?? 0) === 0)!
  const env: SkiEnv = { rails: overlay.rails, sampleSurface: () => SURFACES.park, ski: opts.ski, assist: true }
  const lip = jump.lip!
  const rx = -jump.dirZ, rz = jump.dirX
  const a = (cut * Math.PI) / 180
  const dx = jump.dirX * Math.cos(a) + rx * Math.sin(a)
  const dz = jump.dirZ * Math.cos(a) + rz * Math.sin(a)
  const lipX = lip.x + rx * (opts.offset ?? 0), lipZ = lip.z + rz * (opts.offset ?? 0)
  const s = createSkiState({ x: lipX - dx * 40, z: lipZ - dz * 40, heading: Math.atan2(-dx, dz) })
  const g = overlay.sampleTerrain(s.x, s.z)!
  s.y = g.height
  const speed = (jump.window![0] + jump.window![1]) / 2 - 2
  const slopeY = -(g.normal.x * dx + g.normal.z * dz) / g.normal.y
  const n = Math.hypot(dx, slopeY, dz)
  ;[s.vx, s.vy, s.vz, s.speed] = [(dx / n) * speed, (slopeY / n) * speed, (dz / n) * speed, speed]
  const pace = createParkPace()
  const input: SkiInput = { steer: 0, brake: 0, tuck: false, feel: 'arcade' }
  const lipAlong = (lip.x - jump.x) * jump.dirX + (lip.z - jump.z) * jump.dirZ
  let phase: 'run-in' | 'air' | 'landed' = 'run-in'
  let landedAt = Infinity
  for (let t = 0; t < 10 && t < landedAt + (opts.after ?? 0); t += FIXED_DT) {
    const toLip = (lipX - s.x) * dx + (lipZ - s.z) * dz
    if (s.grounded && phase === 'run-in' && toLip > 8) {
      const tx = lipX - dx * Math.max(0, toLip - 12), tz = lipZ - dz * Math.max(0, toLip - 12)
      const len = Math.hypot(tx - s.x, tz - s.z) || 1
      const travel = Math.hypot(s.vx, s.vz) || 1
      input.steer = Math.max(-1, Math.min(1, (((tx - s.x) * -s.vz + (tz - s.z) * s.vx) / (len * travel)) * 3))
    } else input.steer = 0
    const wasGrounded = s.grounded
    stepSkier(s, input, overlay.sampleTerrain, FIXED_DT, env)
    pace.step(s, input, overlay.features, overlay.rails, FIXED_DT, opts.pace ?? 1)
    if (phase === 'run-in' && wasGrounded && !s.grounded) {
      const along = (s.x - jump.x) * jump.dirX + (s.z - jump.z) * jump.dirZ
      if (Math.abs(along - lipAlong) < 3) phase = 'air'
    } else if (phase === 'air' && s.grounded) {
      phase = 'landed'
      landedAt = t
    }
    opts.onStep?.(s, overlay.sampleTerrain, overlay.features, phase)
  }
  return { jump, end: s, phase }
}
