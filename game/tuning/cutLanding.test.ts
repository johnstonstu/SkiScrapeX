/**
 * Cut-landing probe, part of `npm run tune` (not CI). Stu (2026-12-06) wants landings that forgive more, but
 * first: why does a cut across Claim Jumper's Mega crash? Rides the live Mega on the regular controls (arcade
 * feel, park pace on as in the game) straight and cut 12, 25 and 35 degrees each way, on skis and a board, and
 * prints for each touchdown where on the landing it came down (metres down the axis and across it, against the
 * landing's flat top width), how the snow tilts there (down the axis and sideways), how hard it was (efh, the
 * fall height the legs take) and how far the skis were off the line (spin error), with the grade and the limit
 * that failed. CUT_TRACE=<deg> prints the last half second of that cut's air.
 */
import { existsSync } from 'node:fs'
import { it } from 'vitest'
import { loadApexWorld } from '../tests/apexWorld'
import { apexParkSites, buildParkOverlay, placeFeatures, type PlacedFeature } from '../src/world/park'
import { FEEL, FIXED_DT, FREESTYLE, SURFACES, createSkiState, gradeLanding, stepSkier, type SkiEnv, type SkiInput, type SkiState } from '../src/sim'
import { createParkPace } from '../src/app/parkPace'
import { SKI_MODELS } from '../src/ui/riderPanel'

const DATA = 'public/data/'
const hasData = existsSync(`${DATA}features.json`) && existsSync(`${DATA}heights.f32`)
const deg = (r: number) => (r * 180) / Math.PI
const out = (s: string) => process.stdout.write(s + '\n')

export interface CutResult {
  cut: number
  model: string
  takeoff: { across: number; along: number; speed: number } | null
  /** Airs before the Mega's lip (off a pad's side bank), as metres down the axis where they took off. */
  early: number[]
  touch: { along: number; across: number; downDeg: number; sideDeg: number; efh: number; spinErr: number; flipErr: number; grade: string; why: string } | null
  crashed: boolean
}

/**
 * Ride at the Mega `cut` degrees off its axis (positive: coming from its left, heading right), through the
 * middle of the lip, on the regular controls with no input in the air.
 */
export function rideCut(cut: number, model: 'skis' | 'snowboard', opts: { pace?: number; trace?: boolean; offset?: number; tuck?: boolean } = {}): CutResult {
  const world = loadApexWorld()
  const claim = apexParkSites(world.resort.parks, world.resort.runs, world.grid.heightAt, world.resort.lifts).find((s) => s.name === 'Claim Jumper')!
  const placed = placeFeatures(claim, claim.layout, world.grid.heightAt)
  const overlay = buildParkOverlay(placed, world.grid.sampleTerrain, world.grid.heightAt)
  const mega = overlay.features.find((f) => f.spec.label === 'Mega table') as PlacedFeature
  const env: SkiEnv = { rails: overlay.rails, sampleSurface: () => SURFACES.park, ski: SKI_MODELS[model === 'skis' ? 'park' : 'snowboard'], assist: true }
  const lip = mega.lip!
  // Right of the axis (skier's right going down) is (-dirZ, dirX).
  const rx = -mega.dirZ, rz = mega.dirX
  const a = (cut * Math.PI) / 180
  // Coming from the left heading right: the travel direction turned toward the right by `cut`.
  const dx = mega.dirX * Math.cos(a) + rx * Math.sin(a)
  const dz = mega.dirZ * Math.cos(a) + rz * Math.sin(a)
  const off = opts.offset ?? 0
  const lipX = lip.x + rx * off, lipZ = lip.z + rz * off
  const back = 40
  const s: SkiState = createSkiState({ x: lipX - dx * back, z: lipZ - dz * back, heading: Math.atan2(-dx, dz) })
  const g = overlay.sampleTerrain(s.x, s.z)!
  s.y = g.height
  const speed = (mega.window![0] + mega.window![1]) / 2 - 2
  const slopeY = -(g.normal.x * dx + g.normal.z * dz) / g.normal.y
  const n = Math.hypot(dx, slopeY, dz)
  ;[s.vx, s.vy, s.vz, s.speed] = [(dx / n) * speed, (slopeY / n) * speed, (dz / n) * speed, speed]
  const pace = createParkPace()
  const input: SkiInput = { steer: 0, brake: 0, tuck: Boolean(opts.tuck), feel: 'arcade' }
  let takeoff: CutResult['takeoff'] = null
  let touch: CutResult['touch'] = null
  let crashed = false
  const early: number[] = []
  const lipAlong = (lip.x - mega.x) * mega.dirX + (lip.z - mega.z) * mega.dirZ
  const trace: string[] = []
  for (let t = 0; t < 9 && !touch; t += FIXED_DT) {
    // Hold the cut line on the run-in: steer onto a point 12 m on along it, hands off for the last 8 m.
    const toLip = (lipX - s.x) * dx + (lipZ - s.z) * dz
    if (s.grounded && toLip > 8) {
      const tx = lipX - dx * Math.max(0, toLip - 12), tz = lipZ - dz * Math.max(0, toLip - 12)
      const len = Math.hypot(tx - s.x, tz - s.z) || 1
      const travel = Math.hypot(s.vx, s.vz) || 1
      const right = ((tx - s.x) * -s.vz + (tz - s.z) * s.vx) / (len * travel)
      input.steer = Math.max(-1, Math.min(1, right * 3))
    } else input.steer = 0
    if (!s.grounded) input.tuck = false
    const before = { vx: s.vx, vy: s.vy, vz: s.vz, heading: s.heading, air: s.air ? { ...s.air } : null, grounded: s.grounded }
    stepSkier(s, input, overlay.sampleTerrain, FIXED_DT, env)
    pace.step(s, input, overlay.features, overlay.rails, FIXED_DT, opts.pace ?? 1)
    if (before.grounded && !s.grounded && !takeoff && s.crashed <= 0) {
      const along = (s.x - mega.x) * mega.dirX + (s.z - mega.z) * mega.dirZ
      if (Math.abs(along - lipAlong) < 3) takeoff = { across: (s.x - lip.x) * rx + (s.z - lip.z) * rz, along, speed: s.speed }
      else early.push(along)
    }
    if (s.crashed > 0 && !takeoff) break
    if (opts.trace && !s.grounded) trace.push(`${t.toFixed(2)} y ${s.y.toFixed(2)} across ${((s.x - mega.x) * rx + (s.z - mega.z) * rz).toFixed(1)} along ${((s.x - mega.x) * mega.dirX + (s.z - mega.z) * mega.dirZ).toFixed(1)} vy ${s.vy.toFixed(1)}`)
    if (!before.grounded && s.grounded && takeoff && before.air && before.air.time > 0.5) {
      const ground = overlay.sampleTerrain(s.x, s.z)!
      const nrm = ground.normal
      const landing = gradeLanding({ x: before.vx, y: before.vy, z: before.vz }, nrm, s.heading - (s.pivot ?? 0), before.air, false, FEEL.arcade)
      const along = (s.x - mega.x) * mega.dirX + (s.z - mega.z) * mega.dirZ
      const across = (s.x - mega.x) * rx + (s.z - mega.z) * rz
      // The snow's tilt: down the axis, and sideways (positive falls away to the right).
      const downDeg = deg(Math.atan2(-(nrm.x * mega.dirX + nrm.z * mega.dirZ), nrm.y))
      const sideDeg = deg(Math.atan2(-(nrm.x * rx + nrm.z * rz), nrm.y))
      const slack = FEEL.arcade.landingSlack
      const upright = landing.flipErrDeg < 18 * slack && landing.spinErrDeg < 28 * slack
      const sketchyEfh = FREESTYLE.efhSketchy * slack * (upright ? FREESTYLE.efhUprightBonus : 1)
      const why =
        landing.grade !== 'crash'
          ? ''
          : landing.spinErrDeg >= 55 * slack
            ? `sideways: skis ${landing.spinErrDeg.toFixed(0)} deg off the line (limit ${(55 * slack).toFixed(0)})`
            : landing.flipErrDeg >= 60 * slack
              ? `tipped: ${landing.flipErrDeg.toFixed(0)} deg (limit ${(60 * slack).toFixed(0)})`
              : `too hard: efh ${landing.efh.toFixed(1)} m (limit ${sketchyEfh.toFixed(1)} m${upright ? ', upright' : ''})`
      touch = { along, across, downDeg, sideDeg, efh: landing.efh, spinErr: landing.spinErrDeg, flipErr: landing.flipErrDeg, grade: landing.grade, why }
      crashed = s.crashed > 0
    }
  }
  if (opts.trace) out(trace.slice(-40).join('\n'))
  return { cut, model, takeoff, early, touch, crashed }
}

it.skipIf(!hasData)('cut landings on the Mega: where and why they crash', () => {
  const world = loadApexWorld()
  const claim = apexParkSites(world.resort.parks, world.resort.runs, world.grid.heightAt, world.resort.lifts).find((s) => s.name === 'Claim Jumper')!
  const overlay = buildParkOverlay(placeFeatures(claim, claim.layout, world.grid.heightAt), world.grid.sampleTerrain, world.grid.heightAt)
  const mega = overlay.features.find((f) => f.spec.label === 'Mega table')!
  out(`Mega: width ${mega.spec.width} m, knuckle ${mega.knuckle?.toFixed(1)} m, toe ${mega.toe?.toFixed(1)} m down its axis, window ${(mega.window![0] * 3.6).toFixed(0)}-${(mega.window![1] * 3.6).toFixed(0)} km/h, room ${mega.sideRoom?.map((v) => v.toFixed(1)).join('/') ?? '-'}`)
  // The landing's cross-section a third of the way down it: where its flat top ends and the side falls away.
  const u = (mega.knuckle! + mega.toe!) / 2
  const row: string[] = []
  for (let v = -20; v <= 20; v += 2) {
    const x = mega.x + mega.dirX * u - mega.dirZ * v, z = mega.z + mega.dirZ * u + mega.dirX * v
    const sample = overlay.sampleTerrain(x, z)!
    row.push(`${v}:${deg(Math.atan2(-(sample.normal.x * -mega.dirZ + sample.normal.z * mega.dirX), sample.normal.y)).toFixed(0)}`)
  }
  out(`side tilt across the landing at ${u.toFixed(0)} m (across m: deg, + falls right): ${row.join(' ')}`)
  const runs: { label: string; model: 'skis' | 'snowboard'; cut: number; opts: Parameters<typeof rideCut>[2] }[] = []
  for (const model of ['skis', 'snowboard'] as const) for (const cut of [0, 12, -12, 20, -20, 25, -25, 30, -30, 35, -35]) runs.push({ label: '', model, cut, opts: {} })
  for (const cut of [25, -25]) for (const offset of [-6, 6]) runs.push({ label: `off ${offset}`, model: 'skis', cut, opts: { offset } })
  for (const cut of [0, 25, -25]) runs.push({ label: 'tuck, no pace', model: 'skis', cut, opts: { pace: 0, tuck: true } })
  for (const { label, model, cut, opts } of runs) {
    {
      const r = rideCut(cut, model, { ...opts, trace: process.env.CUT_TRACE === String(cut) && model === 'skis' && !label })
      const t = r.touch
      out(
        `${model.padEnd(9)} cut ${String(cut).padStart(3)}${label ? ` ${label}` : ''}: ${r.early.length ? `side-bank air at ${r.early.map((u) => u.toFixed(0)).join(', ')} m; ` : ''}lip ${r.takeoff ? `${(r.takeoff.speed * 3.6).toFixed(0)} km/h ${r.takeoff.across.toFixed(1)} m across` : 'none'} | ` +
          (t
            ? `down ${t.along.toFixed(1)} m across ${t.across.toFixed(1)} m | snow ${t.downDeg.toFixed(0)} deg down, ${t.sideDeg.toFixed(0)} deg sideways | efh ${t.efh.toFixed(1)} m spin err ${t.spinErr.toFixed(0)} flip ${t.flipErr.toFixed(0)} | ${t.grade}${t.why ? ` (${t.why})` : ''}${r.crashed ? ' CRASHED' : ''}`
            : 'no Mega landing'),
      )
    }
  }
}, 120000)
