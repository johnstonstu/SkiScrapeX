/**
 * Air matrix probe (not CI). Rides scripted inputs off every park kicker size at its intended lip
 * speed, with both control feels, and writes markdown tables to /tmp/air-matrix.md.
 *
 * 'arcade' = regular controls (SkiInput with feel 'arcade', no legs).
 * 'sim'    = steer + body: stick positions go through createTwoStick().read (style 'body') the way
 *            input.ts does, so the crouch, the flick pop, the throw and the flips are real reader output.
 *
 * Scripts are written as intent (steer, pitch, jump) and turned into either input path:
 *   arcade: the intent is the SkiInput.
 *   sim:    left stick x = steer. Right stick y: down (+1) while `jump` (the crouch, loads the tails);
 *           when `jump` ends, a flick through to up (-1) for two frames (the pop; the reader reports it a
 *           frame later and holds it 0.1 s); then right stick y = -pitch (down = back flip). A front flip
 *           (pitch +1) right after a flick gets a centred beat first, as the reader needs the stick let back.
 * `tLip` in the cue is seconds to the lip MINUS the sim's control lead (two frames, 0.033 s), so a release at
 * tLip = 0.025 pops at the lip in both feels.
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiInput, type SkiState } from '../src/sim'
import { buildParkOverlay, popTop, FEATURES, PRO_KICKER, BIG_KICKER, MEGA_KICKER, footprintOf, type FeatureSpec, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'
import { createTwoStick } from '../src/player/twoStick'

const deg = (r: number) => (r * 180) / Math.PI
const lines: string[] = []
const out = (s = '') => {
  lines.push(s)
  process.stdout.write(s + '\n')
}

type Feel = 'arcade' | 'sim'
const FRAME = 1 / 60
const STEPS = Math.round(FRAME / FIXED_DT)
const LEAD = 2 * FRAME
const REL = 0.025

interface Cue {
  /** Metres to the lip (negative before it). */
  toLip: number
  /** Seconds to the lip, less the control lead (so 0.025 releases at the lip in both feels). */
  tLip: number
  lead: number
  /** Seconds since takeoff (0 on the snow). */
  air: number
  spinDeg: number
  flipDeg: number
  absSpin: number
  s: SkiState
}
interface Intent {
  steer?: number
  pitch?: number
  jump?: boolean
  brake?: number
  /** Steer is zeroed for every sim step after takeoff is seen (so no air step sees it). */
  cut?: boolean
}
type Script = (c: Cue) => Intent

interface Sample {
  t: number
  spin: number
  spinRate: number
  flip: number
  flipRate: number
  cork: number
}

interface Row {
  air: number
  peak: number
  spinRate0: number
  flipRate0: number
  spin: number
  flip: number
  maxSr: number
  maxFr: number
  stepSr: number
  stepFr: number
  cork: number
  corkTime: number
  grade: string
  efh: number
  spinErr: number
  flipErr: number
  drift: number
  name: string
  kmhOut: number
  kmhLip: number
  yawRate: number
  offLine: number
  rev: number
  revF: number
  steerInAir: number
  dist: number
  flags: string[]
  trace: Sample[]
  landedAir: number
}

function ride(spec: FeatureSpec, kmh: number, feel: Feel, script: Script): Row {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const lipZ = findLip(park.sampleTerrain, kmh)
  const s = createSkiState({ x: 200, z: 350, heading: 0 })
  s.y = park.sampleTerrain(200, 350)!.height
  s.vz = kmh / 3.6
  const reader = createTwoStick()
  let prevJump = false
  let flickT0 = -1
  const flags: string[] = []
  const trace: Sample[] = []

  let airAt = -1
  let landedAt = -1
  let takeoffY = 0
  let takeoffZ = 0
  let landX = 0
  let landZ = 0
  let flightPopUp = 0
  let lastSr = 0
  let lastFr = 0
  let nAir = 0
  let peak = 0
  let spinRate0 = 0
  let flipRate0 = 0
  let spin = 0
  let flip = 0
  let maxSr = 0
  let maxFr = 0
  let stepSr = 0
  let stepFr = 0
  let cork = 0
  let corkTime = 0
  let reversals = 0
  let reversalsF = 0
  let sigS = 0
  let sigF = 0
  let steerInAir = 0
  let kmhOut = 0
  let kmhLip = 0
  let yawRate = 0
  let offLine = 0
  let crashedSeen = false
  let lastYaw = 0
  let airTimeAtLand = 0
  let t = 0
  const total = 14
  try {
    for (let frame = 0; t < total; frame++) {
      t = frame * FRAME
      const airing = airAt >= 0 && landedAt < 0 && !s.grounded
      const air = airing ? Math.max(s.time - airAt, 1e-6) : 0
      const v = Math.max(Math.hypot(s.vx, s.vz), 1)
      const toLip = s.z - lipZ
      const cue: Cue = {
        toLip,
        tLip: -toLip / v - (feel === 'sim' ? LEAD : 0),
        lead: feel === 'sim' ? LEAD : 0,
        air,
        spinDeg: s.air ? deg(s.air.spin) : 0,
        flipDeg: s.air ? deg(s.air.flip) : 0,
        absSpin: s.air ? Math.abs(deg(s.air.spin)) : 0,
        s,
      }
      const intent: Intent = landedAt < 0 ? script(cue) : {}
      let input: SkiInput
      if (feel === 'arcade') {
        input = { steer: intent.steer ?? 0, brake: intent.brake ?? 0, tuck: false, feel: 'arcade', jump: intent.jump ?? false, pitch: intent.pitch ?? 0 }
      } else {
        const pitch = intent.pitch ?? 0
        let ry = 0
        if (intent.jump) {
          ry = 1
          prevJump = true
          flickT0 = -1
        } else {
          if (prevJump) {
            flickT0 = t
            prevJump = false
          }
          if (flickT0 >= 0 && t - flickT0 < FRAME * 1.5) ry = -1
          else if (flickT0 >= 0 && t - flickT0 < 0.1 && pitch > 0) ry = 0
          else ry = -pitch
        }
        const read = reader.read({ lx: intent.steer ?? 0, ly: 0, rx: 0, ry }, t, 1, 'body', s.grounded ? 'snow' : 'air')
        input = { steer: read.steer, brake: 0, tuck: read.tuck, jump: read.jump, noPop: read.noPop, pitch: read.pitch, legs: read.legs }
      }
      for (let k = 0; k < STEPS; k++) {
        // Hold the approach speed until 5 m before the lip.
        if (airAt < 0 && s.z < lipZ - 5) {
          const sp = Math.hypot(s.vx, s.vy, s.vz)
          const kk = kmh / 3.6 / sp
          s.vx *= kk
          s.vy *= kk
          s.vz *= kk
        }
        if (intent.cut && airAt >= 0 && input.steer !== 0) input = { ...input, steer: 0 }
        const wasGrounded = s.grounded
        if (wasGrounded && airAt < 0) lastYaw = s.yawRate ?? 0
        stepSkier(s, input, park.sampleTerrain, FIXED_DT)
        if (![s.x, s.y, s.z, s.vx, s.vy, s.vz, s.heading].every(Number.isFinite)) {
          flags.push('NaN in state')
          t = total
          break
        }
        if (!s.grounded && airAt < 0 && s.z > lipZ - 30) {
          airAt = s.time
          takeoffY = s.y
          takeoffZ = s.z
          yawRate = lastYaw
          offLine = deg(Math.atan2(-s.vx, s.vz))
          flightPopUp = s.air?.popUp ?? 0
          if (placed.window) snapLipSpeed(s, placed.window, 1, popTop(placed, flightPopUp))
          kmhLip = Math.hypot(s.vx, s.vz) * 3.6
        } else if (!s.grounded && airAt >= 0 && landedAt < 0) {
          const popUp = s.air?.popUp ?? 0
          if (popUp > flightPopUp + 0.05 && s.time - airAt < 0.25 && placed.window) {
            flightPopUp = popUp
            snapLipSpeed(s, placed.window, 1, popTop(placed, popUp))
            kmhLip = Math.hypot(s.vx, s.vz) * 3.6
          }
        }
        if (s.air && landedAt < 0) {
          const a = s.air
          if (airAt >= 0 && !wasGrounded && input.steer !== 0) steerInAir++
          const sr = deg(a.spinRate)
          const fr = deg(a.flipRate)
          if (![a.spin, a.spinRate, a.flip, a.flipRate, a.cork].every(Number.isFinite)) flags.push('NaN in air')
          if (nAir === 0) {
            spinRate0 = sr
            flipRate0 = fr
            if (Math.abs(sr) > 20) sigS = Math.sign(sr)
            if (Math.abs(fr) > 20) sigF = Math.sign(fr)
          } else {
            stepSr = Math.max(stepSr, Math.abs(sr - lastSr))
            stepFr = Math.max(stepFr, Math.abs(fr - lastFr))
            // A reversal: the rate was beyond 20 deg/s one way and is later beyond 20 deg/s the other (not only on adjacent steps).
            if (Math.abs(sr) > 20) {
              if (sigS !== 0 && Math.sign(sr) !== sigS) reversals++
              sigS = Math.sign(sr)
            }
            if (Math.abs(fr) > 20) {
              if (sigF !== 0 && Math.sign(fr) !== sigF) reversalsF++
              sigF = Math.sign(fr)
            }
          }
          nAir++
          lastSr = sr
          lastFr = fr
          maxSr = Math.max(maxSr, Math.abs(sr))
          maxFr = Math.max(maxFr, Math.abs(fr))
          peak = Math.max(peak, s.y - takeoffY)
          spin = deg(a.spin)
          flip = deg(a.flip)
          cork = Math.max(cork, Math.abs(a.cork))
          corkTime = a.corkTime
          airTimeAtLand = s.time - airAt
          trace.push({ t: s.time - airAt, spin, spinRate: sr, flip, flipRate: fr, cork: a.cork })
        }
        if (airAt >= 0 && landedAt < 0 && s.grounded && !s.air) {
          landedAt = s.time
          landX = s.x
          landZ = s.z
          kmhOut = Math.hypot(s.vx, s.vz) * 3.6
        }
        if (landedAt >= 0 && s.crashed > 0) crashedSeen = true
      }
      if (landedAt >= 0 && s.time - landedAt > 1.5) break
    }
  } catch (e) {
    flags.push('EXC ' + (e as Error).message)
  }
  const trick = s.trick
  return {
    air: landedAt >= 0 ? landedAt - airAt : Number.NaN,
    peak,
    spinRate0,
    flipRate0,
    spin,
    flip,
    maxSr,
    maxFr,
    stepSr,
    stepFr,
    cork,
    corkTime,
    grade: landedAt < 0 ? 'no landing' : crashedSeen ? 'crash' : trick?.grade ?? 'none',
    efh: trick?.efh ?? Number.NaN,
    spinErr: trick?.spinErrDeg ?? Number.NaN,
    flipErr: trick?.flipErrDeg ?? Number.NaN,
    drift: -(landX - 200),
    name: trick?.name ?? '-',
    kmhOut,
    kmhLip,
    yawRate: deg(yawRate),
    offLine,
    rev: reversals,
    revF: reversalsF,
    steerInAir,
    dist: landZ - takeoffZ,
    flags,
    trace,
    landedAir: airTimeAtLand,
  }
}

function findLip(sample: ReturnType<typeof buildParkOverlay>['sampleTerrain'], kmh: number): number {
  const s = createSkiState({ x: 200, z: 350, heading: 0 })
  s.y = sample(200, 350)!.height
  s.vz = kmh / 3.6
  for (let t = 0; t < 10; t += FIXED_DT) {
    stepSkier(s, { steer: 0, brake: 0, tuck: false, feel: 'arcade' }, sample, FIXED_DT)
    if (!s.grounded && s.z > 380) return s.z
  }
  return 400
}

/** The intended lip speed: the middle of the jump's landing window (parkPace AIM 0.5). */
function intended(spec: FeatureSpec): { kmh: number; lo: number; hi: number } {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const [lo, hi] = placed.window!
  return { kmh: ((lo + hi) / 2) * 3.6, lo: lo * 3.6, hi: hi * 3.6 }
}

// ---- scenario building blocks ------------------------------------------------------------------
const crouch = (c: Cue) => c.air === 0 && c.toLip > -8 && c.tLip > REL
const wind = (c: Cue) => (c.toLip > -6 ? 1 : 0)

const A: [string, Script][] = [
  ['A1 roll off', () => ({})],
  ['A2 tap 0.05 s', (c) => ({ jump: c.air === 0 && c.tLip > REL && c.tLip < REL + 0.05 })],
  ['A3 held 0.5 s, lip', (c) => ({ jump: c.air === 0 && c.tLip > REL && c.tLip < REL + 0.5 })],
  ['A4 held 0.5 s, off 0.2 s early', (c) => ({ jump: c.air === 0 && c.tLip > 0.2 && c.tLip < 0.7 })],
  ['A5 held, off 0.08 s after', (c) => ({ jump: (c.air === 0 && c.tLip < 0.5) || (c.air > 0 && c.air < Math.max(0.08 - c.lead, 0.01)) })],
]
const B: [string, Script][] = [
  ['B1 pop + pitch -1 all air', (c) => ({ jump: crouch(c), pitch: c.air > 0 ? -1 : 0 })],
  ['B2 pop + pitch -1 0.5 s', (c) => ({ jump: crouch(c), pitch: c.air > 0 && c.air < 0.5 ? -1 : 0 })],
  ['B3 pitch -1 crouched 0.2 s pre-lip, 0.6 s air', (c) => ({ jump: crouch(c), pitch: (c.air === 0 && c.tLip < 0.2) || (c.air > 0 && c.air < 0.6) ? -1 : 0 })],
  ['B4 pop + front flip 0.5 s', (c) => ({ jump: crouch(c), pitch: c.air > 0 && c.air < 0.5 ? 1 : 0 })],
]
const C: [string, Script][] = [
  ['C1 steer1+pitch-1 at takeoff', (c) => ({ jump: crouch(c), ...(c.air > 0 && c.absSpin < 450 ? { steer: 1, pitch: -1 } : {}) })],
  ['C2 steer1, pitch-1 +0.25 s', (c) => ({ jump: crouch(c), ...(c.air > 0 && c.absSpin < 450 ? { steer: 1, pitch: c.air >= 0.25 ? -1 : 0 } : {}) })],
  ['C3 windup, then pitch-1 steer1', (c) => ({ jump: crouch(c), steer: c.air === 0 ? wind(c) : c.absSpin < 450 ? 1 : 0, pitch: c.air > 0 && c.absSpin < 450 ? -1 : 0 })],
]
/**
 * F rows. `pre` = seconds before the lip the pitch is pushed (crouch starts 8 m out). `key` = pitch -1 comes
 * with brake 1, as the Down key sends both on the regular controls (a front flip is Up: no brake).
 */
const fRows = (tag: string, pre: number, key: boolean): [string, Script, Feel[]][] => {
  const pre0 = (c: Cue, v: number) => (c.air === 0 && c.toLip > -8 && c.tLip < pre + REL ? v : 0)
  const brakeOf = (p: number) => (key && p < 0 ? 1 : 0)
  const mk = (p: (c: Cue) => number, jump: (c: Cue) => boolean): Script => (c) => ({ jump: jump(c), pitch: p(c), brake: brakeOf(p(c)) })
  const pop = (c: Cue) => crouch(c)
  const held = (c: Cue) => (c.air === 0 && c.toLip > -8) || (c.air > 0 && c.air < Math.max(0.08 - c.lead, 0.01))
  return [
    [`F1${tag} pitch-1 pre-lip, all air`, mk((c) => (c.air > 0 ? -1 : pre0(c, -1)), pop), ['arcade']],
    [`F2${tag} as F1, off 0.15 s after`, mk((c) => (c.air > 0 ? (c.air < 0.15 ? -1 : 0) : pre0(c, -1)), pop), ['arcade']],
    [`F3${tag} pitch+1 pre-lip, off 0.15 s after`, mk((c) => (c.air > 0 ? (c.air < 0.15 ? 1 : 0) : pre0(c, 1)), pop), ['arcade']],
    [`F4${tag} as F2, jump held, off 0.08 s after`, mk((c) => (c.air > 0 ? (c.air < 0.15 ? -1 : 0) : pre0(c, -1)), held), ['arcade']],
  ]
}
const F: [string, Script, Feel[]][] = [
  ...fRows('k', 0.35, true),
  ...fRows('p', 0.35, false),
  ...fRows('s', 0.25, true),
  ['F5 down(brake+pitch-1) from 20 m, crouch 8 m, all air', (c) => ({ jump: crouch(c), brake: c.air === 0 && c.toLip > -20 ? 1 : 0, pitch: c.air > 0 || c.toLip > -20 ? -1 : 0 }), ['arcade']],
]
const G = (name: string, hold: number): [string, Script, Feel[]] => [
  name,
  (c) => ({ jump: crouch(c), steer: c.air === 0 ? wind(c) : hold > 0 && c.air < hold ? 1 : 0, cut: hold === 0 }),
  ['arcade'],
]
const Gs: [string, Script, Feel[]][] = [G('G1 windup, steer off at takeoff frame', 0), G('G2 windup, steer kept 0.1 s', 0.1), G('G3 windup, steer kept 0.2 s', 0.2), G('G4 windup, steer kept 0.5 s', 0.5)]
const carve = (dir: number) => (c: Cue) => (c.air === 0 && c.toLip > -15 ? dir : 0)
const D: [string, Script][] = [
  ['D1 carve .4 15 m, off at takeoff', (c) => ({ steer: carve(0.4)(c) })],
  ['D2 carve .4, held in air', (c) => ({ steer: c.air === 0 ? carve(0.4)(c) : 0.4 })],
  ['D3 carve .4 then windup same way', (c) => ({ jump: crouch(c), steer: c.air === 0 ? (c.toLip > -6 ? 1 : carve(0.4)(c)) : 0 })],
  ['D4 carve -.4 then windup other way', (c) => ({ jump: crouch(c), steer: c.air === 0 ? (c.toLip > -6 ? 1 : carve(-0.4)(c)) : 0 })],
  ['D5 plain windup', (c) => ({ jump: crouch(c), steer: c.air === 0 ? wind(c) : 0 })],
]
const E: [string, Script, Feel[]][] = [
  ['E1 stick right all air', (c) => ({ steer: c.air > 0 ? 1 : 0 }), ['arcade', 'sim']],
  ['E2 stick right to 270 then off', (c) => ({ steer: c.air > 0 && c.absSpin < 270 ? 1 : 0 }), ['arcade', 'sim']],
  ['E3 full windup, nothing in air', (c) => ({ jump: crouch(c), steer: c.air === 0 ? wind(c) : 0 }), ['arcade', 'sim']],
  ['E4 sideways flick throw at lip', (c) => ({ jump: crouch(c), steer: c.air === 0 && c.tLip <= REL ? 1 : 0 }), ['sim']],
  ['E5 stick right to 200 then off', (c) => ({ steer: c.air > 0 && c.absSpin < 200 ? 1 : 0 }), ['sim']],
]

const f = (v: number, d = 1) => (Number.isNaN(v) ? 'NaN' : v.toFixed(d))
const COMMON_HEAD = '| jump | feel | scenario | air s | peak m | spin0 °/s | spin ° | flip ° | max sr °/s | max fr °/s | step sr | step fr | cork | corkT s | grade | efh | spinErr | flipErr | drift m | trick | km/h out | rev |'
const COMMON_SEP = '|' + ' --- |'.repeat(22)
const common = (j: string, feel: Feel, name: string, r: Row) =>
  `| ${j} | ${feel} | ${name} | ${f(r.air, 2)} | ${f(r.peak, 2)} | ${f(r.spinRate0, 0)} | ${f(r.spin, 0)} | ${f(r.flip, 0)} | ${f(r.maxSr, 0)} | ${f(r.maxFr, 0)} | ${f(r.stepSr, 0)} | ${f(r.stepFr, 0)} | ${f(r.cork, 2)} | ${f(r.corkTime, 2)} | ${r.grade} | ${f(r.efh, 2)} | ${f(r.spinErr, 0)} | ${f(r.flipErr, 0)} | ${f(r.drift, 1)} | ${r.name} | ${f(r.kmhOut, 0)} | ${r.rev} |`

it('air matrix', () => {
  const jumps: [string, FeatureSpec][] = [
    ['S', FEATURES.kickerS],
    ['M', FEATURES.kickerM],
    ['L', FEATURES.kickerL],
    ['XL', FEATURES.kickerXL],
    ['Pro', PRO_KICKER],
    ['Big', BIG_KICKER],
    ['Mega', MEGA_KICKER],
  ]
  const feels: Feel[] = ['arcade', 'sim']
  const speeds = new Map<string, { kmh: number; lo: number; hi: number }>()
  for (const [j, spec] of jumps) speeds.set(j, intended(spec))
  const cache = new Map<string, Row>()
  const go = (j: string, spec: FeatureSpec, feel: Feel, key: string, script: Script) => {
    const r = ride(spec, speeds.get(j)!.kmh, feel, script)
    cache.set(`${j}|${feel}|${key}`, r)
    return r
  }
  const anomalies: string[] = []
  const check = (j: string, feel: Feel, name: string, r: Row) => {
    for (const fl of r.flags) anomalies.push(`${j} ${feel} ${name}: ${fl}`)
    if (r.stepSr > 600) anomalies.push(`${j} ${feel} ${name}: spin-rate step ${r.stepSr.toFixed(0)} deg/s per step`)
    if (r.stepFr > 600) anomalies.push(`${j} ${feel} ${name}: flip-rate step ${r.stepFr.toFixed(0)} deg/s per step`)
    if (r.rev > 0) anomalies.push(`${j} ${feel} ${name}: spin-rate reversals ${r.rev} (rate beyond 20 deg/s one way, later beyond 20 the other)`)
    if (r.revF > 0) anomalies.push(`${j} ${feel} ${name}: flip-rate reversals ${r.revF}`)
    if (r.grade === 'crash') anomalies.push(`${j} ${feel} ${name}: crash`)
    if (r.spinErr > 30 || r.flipErr > 30) anomalies.push(`${j} ${feel} ${name}: under-rotated spinErr ${r.spinErr.toFixed(0)} flipErr ${r.flipErr.toFixed(0)}`)
    if (name.startsWith('F5') && (Math.abs(r.flip) > 90 || r.maxFr > 60)) anomalies.push(`${j} ${feel} ${name}: flipped ${r.flip.toFixed(0)} deg, max fr ${r.maxFr.toFixed(0)}`)
    if (Number.isNaN(r.air)) anomalies.push(`${j} ${feel} ${name}: never landed / no takeoff`)
  }

  out('# Air matrix')
  out('')
  out('Jumps (all from FEATURES / park.ts): S, M, L, XL, Pro (PRO_KICKER), Big (BIG_KICKER), Mega (MEGA_KICKER). Not used: STEP_OVER and SIDE_HIT (not size-ladder kickers).')
  out('Slope: createSteadySlope(12). Lip speed = middle of the jump\'s landing window (parkPace AIM 0.5), approach speed held until 5 m before the lip, park lip-speed trim (snapLipSpeed) applied at takeoff as in the game.')
  out('Sign: spin/flip signed as the sim reports them (steer right = positive spin; pitch -1 = back flip = negative flip). drift: + = rider\'s right (-X). step sr / step fr: biggest single sim-step (1/120 s) change in rate, deg/s per step, takeoff step excluded (spin0 is the first air step).')
  out('')
  out('## Intended lip speeds')
  out('')
  out('| jump | spec label | height m | lip deg | deck m | window km/h | intended lip km/h |')
  out('| --- | --- | --- | --- | --- | --- | --- |')
  for (const [j, spec] of jumps) {
    const sp = speeds.get(j)!
    out(`| ${j} | ${spec.label} | ${spec.height} | ${spec.lipDeg} | ${spec.deck} | ${sp.lo.toFixed(1)}-${sp.hi.toFixed(1)} | ${sp.kmh.toFixed(1)} |`)
  }

  const group = (title: string, scen: [string, Script, Feel[]?][], head = COMMON_HEAD, sep = COMMON_SEP, fmt: (j: string, feel: Feel, name: string, r: Row) => string = common) => {
    out('')
    out(`## ${title}`)
    out('')
    out(head)
    out(sep)
    for (const [j, spec] of jumps) {
      for (const [name, script, only] of scen) {
        for (const feel of only ?? feels) {
          const r = go(j, spec, feel, name, script)
          check(j, feel, name, r)
          out(fmt(j, feel, name, r))
          if (process.env.TRACE && new RegExp(process.env.TRACE).test(`${j} ${name}`)) {
            out(`    trace ${j} ${feel} ${name} (t:flip,flipRate,spin,spinRate) ` + r.trace.filter((_, i) => i % 12 === 0).map((x) => `${x.t.toFixed(2)}:${x.flip.toFixed(0)},${x.flipRate.toFixed(0)},${x.spin.toFixed(0)},${x.spinRate.toFixed(0)}`).join(' '))
          }
        }
      }
    }
  }

  // Pop table first (from A1 and A3), computed through the same cache.
  const popRows: string[] = []
  for (const [j, spec] of jumps) {
    for (const feel of feels) {
      const roll = go(j, spec, feel, 'A1 roll off', A[0][1])
      const pop = go(j, spec, feel, 'A3 held 0.5 s, lip', A[2][1])
      popRows.push(`| ${j} | ${feel} | ${speeds.get(j)!.kmh.toFixed(1)} | ${roll.kmhLip.toFixed(1)} | ${f(roll.air, 2)} | ${f(roll.dist, 1)} | ${roll.grade} | ${pop.kmhLip.toFixed(1)} | ${f(pop.air, 2)} | ${f(pop.dist, 1)} | ${f(pop.peak, 2)} | ${pop.grade} |`)
    }
  }
  out('')
  out('## Jump -> lip speed, air time, distance (roll-off vs full pop)')
  out('')
  out('Distance = horizontal z from takeoff to touchdown, m. Full pop = crouch from 8 m, held 0.5 s, released at the lip (A3). lip km/h = speed right after the takeoff trim.')
  out('')
  out('| jump | feel | intended km/h | roll lip km/h | roll air s | roll dist m | roll grade | pop lip km/h | pop air s | pop dist m | pop peak m | pop grade |')
  out('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  popRows.forEach((r) => out(r))

  group('A. Pop', A)
  group('B. Flips', B)

  // B summary
  out('')
  out('### B summary: full flip completed and landed? (flip at last air step >= 330 deg and grade not crash)')
  out('')
  out('| jump | feel | scenario | flip ° | completed | grade | air s | backflip lands clean+ |')
  out('| --- | --- | --- | --- | --- | --- | --- | --- |')
  const shortest: Record<string, { air: number; j: string } | null> = { arcade: null, sim: null }
  const shortestAny: Record<string, { air: number; j: string; sc: string } | null> = { arcade: null, sim: null }
  for (const [j] of jumps) {
    for (const feel of feels) {
      for (const [name] of B) {
        const r = cache.get(`${j}|${feel}|${name}`)!
        const done = Math.abs(r.flip) >= 330
        const clean = (r.grade === 'perfect' || r.grade === 'clean') && done
        if (clean && (name.startsWith('B1') || name.startsWith('B2'))) {
          if (!shortestAny[feel] || r.air < shortestAny[feel]!.air) shortestAny[feel] = { air: r.air, j, sc: name }
        }
        out(`| ${j} | ${feel} | ${name} | ${f(r.flip, 0)} | ${done ? 'yes' : 'no'} | ${r.grade} | ${f(r.air, 2)} | ${clean ? 'yes' : 'no'} |`)
      }
    }
  }
  void shortest
  out('')
  for (const feel of feels) {
    const sh = shortestAny[feel]
    out(`Shortest air time on which a backflip (B1/B2) lands clean or better, ${feel}: ${sh ? `${sh.air.toFixed(2)} s (${sh.j}, ${sh.sc})` : 'none'}`)
  }

  // C with classification
  group('C. Cork', C, COMMON_HEAD + ' kind |', COMMON_SEP + ' --- |', (j, feel, name, r) => {
    const kind = r.cork >= 0.5 ? 'cork' : Math.abs(r.flip) >= 300 && Math.abs(r.spin) >= 150 ? 'flip+spin' : Math.abs(r.flip) >= 300 ? 'flip only' : Math.abs(r.spin) >= 150 ? 'spin only' : 'other'
    return common(j, feel, name, r) + ` ${kind} |`
  })

  // D
  group('D. Carve into the lip', D, '| jump | feel | scenario | yaw °/s at takeoff | spin0 °/s | takeoff dir ° (+right) | final spin ° | drift m | grade | air s | trick | km/h out | rev |', '|' + ' --- |'.repeat(13), (j, feel, name, r) =>
    `| ${j} | ${feel} | ${name} | ${f(r.yawRate, 0)} | ${f(r.spinRate0, 0)} | ${f(r.offLine, 1)} | ${f(r.spin, 0)} | ${f(r.drift, 1)} | ${r.grade} | ${f(r.air, 2)} | ${r.name} | ${f(r.kmhOut, 0)} | ${r.rev} |`,
  )

  group('E. Spins', E)

  const fmtF = (j: string, feel: Feel, name: string, r: Row) => {
    const a3 = cache.get(`${j}|${feel}|A3 held 0.5 s, lip`)!
    return common(j, feel, name, r) + ` ${f(r.kmhLip, 1)} | ${f(a3.kmhLip, 1)} | ${f(r.offLine, 1)} | ${r.revF} |`
  }
  group('F. Flip wind-up (arcade)', F, COMMON_HEAD + ' lip km/h | A3 lip km/h | takeoff dir ° | revF |', COMMON_SEP + ' --- | --- | --- | --- |', fmtF)
  group('G. Spin wind-up follow-through (arcade)', Gs, COMMON_HEAD + ' lip km/h | A3 lip km/h | takeoff dir ° | revF |', COMMON_SEP + ' --- | --- | --- | --- |', (j, feel, name, r) => fmtF(j, feel, name, r) + ` air steps with steer: ${r.steerInAir}`)

  const profile = (title: string, key: string, field: 'spinRate' | 'flipRate') => {
    out('')
    out(`### ${title}`)
    out('')
    out('| jump | air s | spin ° | flip ° | grade | ' + [-0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0].map((x) => `t${x.toFixed(1)}`).join(' | ') + ' |')
    out('|' + ' --- |'.repeat(14))
    for (const j of ['L', 'Pro', 'Mega']) {
      const r = cache.get(`${j}|sim|${key}`)!
      const cols = [-0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0].map((o) => {
        const tt = r.landedAir + o
        if (tt < 0 || !r.trace.length) return '-'
        const sm = r.trace.reduce((best, x) => (Math.abs(x.t - tt) < Math.abs(best.t - tt) ? x : best), r.trace[0])
        return sm[field].toFixed(0)
      })
      out(`| ${j} | ${f(r.air, 2)} | ${f(r.spin, 0)} | ${f(r.flip, 0)} | ${r.grade} | ${cols.join(' | ')} |`)
    }
  }
  profile('E1 (sim) spin-rate profile deg/s, last 0.8 s', 'E1 stick right all air', 'spinRate')
  profile('B1 (sim) flip-rate profile deg/s, last 0.8 s', 'B1 pop + pitch -1 all air', 'flipRate')

  // E3 profile, biggest and smallest jump
  out('')
  out('### E3 spin-rate profile (deg/s, sampled every 0.1 s from takeoff), smallest (S) and biggest (Mega) jump')
  out('')
  for (const j of ['S', 'Mega']) {
    for (const feel of feels) {
      const r = cache.get(`${j}|${feel}|E3 full windup, nothing in air`)!
      const cols: string[] = []
      for (let k = 0; k * 0.1 <= r.landedAir + 1e-6; k++) {
        const sm = r.trace.reduce((best, x) => (Math.abs(x.t - k * 0.1) < Math.abs(best.t - k * 0.1) ? x : best), r.trace[0])
        cols.push(`${(k * 0.1).toFixed(1)}:${sm ? sm.spinRate.toFixed(0) : '-'}`)
      }
      out(`- ${j} ${feel} (air ${f(r.air, 2)} s): ${cols.join('  ')}`)
    }
  }

  // E5 profile: last 0.8 s before landing
  out('')
  out('### E5 (sim) spin-rate profile, last 0.8 s before landing (deg/s; stick right to 200 deg then let go)')
  out('')
  out('| jump | air s | spin ° at stop | final spin ° | ' + [-0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0].map((x) => `t${x.toFixed(1)}`).join(' | ') + ' |')
  out('|' + ' --- |'.repeat(13))
  for (const [j] of jumps) {
    const r = cache.get(`${j}|sim|E5 stick right to 200 then off`)!
    const end = r.landedAir
    const cols = [-0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0].map((o) => {
      const tt = end + o
      if (tt < 0 || !r.trace.length) return '-'
      const sm = r.trace.reduce((best, x) => (Math.abs(x.t - tt) < Math.abs(best.t - tt) ? x : best), r.trace[0])
      return sm.spinRate.toFixed(0)
    })
    const stopped = r.trace.find((x) => Math.abs(x.spin) >= 200)
    out(`| ${j} | ${f(r.air, 2)} | ${stopped ? f(stopped.spin, 0) : 'never'} | ${f(r.spin, 0)} | ${cols.join(' | ')} |`)
  }

  out('')
  out('## Anomalies found by the probe')
  out('')
  if (anomalies.length === 0) out('none')
  for (const a of anomalies) out('- ' + a)

  writeFileSync('/tmp/air-matrix.md', lines.join('\n') + '\n')
}, 600000)
