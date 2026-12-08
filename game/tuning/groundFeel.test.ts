/**
 * Ground-feel probe, part of `npm run tune` (not CI). MEASURES on-snow riding feel; it changes nothing.
 * Every scenario runs for each set-up: gear (skis, snowboard) x controls (regular stick, steer + body
 * at three body positions) x snow (groomed, powder, ice).
 *
 *   npm run tune -- groundFeel                       all scenarios
 *   GF=turns,brake npm run tune -- groundFeel        some (turns|linked|straight|brake|traverse|moguls, or A..F)
 *
 * Scenarios:  A turns     held turn from the fall line, five entry speeds
 *             B linked    alternating full sticks for 30 s at three hold times
 *             C straight  straight runs, upright and tucked, to terminal speed
 *             D brake     full brake from speed; and no brake, full stick held (turn to a traverse)
 *             E traverse  stick centred, skis 70 deg off the fall line
 *             F moguls    a synthetic mogul field: straight, linked, with and without a held crouch
 *
 * Set-ups (filter with env, comma lists):
 *   GEAR=skis,board
 *   CTRL=stick,key,body0,bodyIn,bodyOut   (key is the keyboard, scenario A only; `body` = the three body ones)
 *     stick   = regular controls with the analogue stick: feel 'arcade', directionalSteering false, no legs.
 *     key     = regular controls on the keyboard: the same with directionalSteering true and the key ramp.
 *     body0 / bodyIn / bodyOut = steer + body (two-stick path, `createTwoStick().read(..., 'body')`):
 *       left stick x = steer, right stick x = neutral / full lean into the turn / full lean out of it.
 *       Where the stick is centred (C, D brake, E) the lean has no effect, so only body0 runs.
 *   SNOW=groomed,powder,ice
 * Knobs (all optional, for re-running after a tuning change):
 *   A_SPEEDS="30,50,70,90,110"  A_T=3  B_HOLDS="1.2,0.8,2.0"  B_T=30  C_T=90  D_SPEEDS="40,60,80"
 *   MOGUL_PITCH=22  MOGUL_T=12  MOGUL_PERIOD=0.9  MOGUL_KMH=35
 *   STICK_RATE=0      stick/lean slew in units per second (0 = instant); KEY_RATE=8 for the keyboard ramp
 *   <KIND>_<PARAM>=n  surface override, KIND in GROOMED|POWDER|ICE, PARAM in MU LATMAX MAXEDGE DEPTH VPLANE CHATTER WASHOUT
 *                     e.g. ICE_LATMAX=1.5 GROOMED_WASHOUT=5
 *   SKI_R SKI_F BOARD_R BOARD_F   sidecut radius and float scale of the two gears
 *   SET="PHYSICS.x=1,LEGS.y=2,FEEL.arcade.z=3,BOARD.w=4"   set any numeric field of PHYSICS / LEGS / FEEL / BOARD for this run
 *   VAR=carve,board   switch on the OFF-by-default feel variants (env.carveHold / env.boardFeel) on every rig
 *   A_DIR="1"         scenario A steer direction(s), comma list e.g. "1,-1" (-1 turns the other way)
 *
 * Definitions. Path angle = azimuth of the velocity from the fall line (what `heading` also is).
 * Lateral g and radius use the in-slope turn angle of the velocity (rate smoothed over 0.1 s) and the 3D speed.
 */
import { it } from 'vitest'
import { BOARD, FEEL, FIXED_DT, LEGS, PHYSICS, SURFACES, createSkiState, createSteadySlope, stepSkier } from '../src/sim'
import type { SampleTerrain, SkiEnv, SkiInput, SkiState, SurfaceKind, SurfaceParams } from '../src/sim'
import { createTwoStick } from '../src/player/twoStick'
import { BUMPS, bumpField, type Mogul } from '../src/world/moguls'

// ---------------------------------------------------------------- knobs
const deg = (r: number) => (r * 180) / Math.PI
const rad = (d: number) => (d * Math.PI) / 180
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const num = (name: string, def: number) => (process.env[name] !== undefined && process.env[name] !== '' ? Number(process.env[name]) : def)
const nums = (name: string, def: string) => (process.env[name] || def).split(',').filter(Boolean).map(Number)
const list = (name: string, def: string[]) => (process.env[name] ? process.env[name]!.split(',').filter(Boolean) : def)
const G = 9.81

for (const assign of (process.env.SET ?? '').split(',').filter(Boolean)) {
  const [path, value] = assign.split('=')
  const keys = path.split('.')
  let node: any = { PHYSICS, LEGS, FEEL, BOARD }
  for (const k of keys.slice(0, -1)) node = node[k]
  if (node === undefined || typeof node[keys[keys.length - 1]] !== 'number') throw new Error(`SET: no numeric field ${path}`)
  node[keys[keys.length - 1]] = Number(value)
}

type Gear = 'skis' | 'board'
type Ctrl = 'stick' | 'key' | 'body0' | 'bodyIn' | 'bodyOut'
type Snow = 'groomed' | 'powder' | 'ice'
const GEARS: Record<Gear, NonNullable<SkiEnv['ski']>> = {
  skis: { sidecutRadius: num('SKI_R', 14), floatScale: num('SKI_F', 1) },
  board: { sidecutRadius: num('BOARD_R', 8), floatScale: num('BOARD_F', 1.35), board: true },
}
const SURF_PARAMS: Record<string, keyof SurfaceParams> = { MU: 'mu', LATMAX: 'latMax', MAXEDGE: 'maxEdgeDeg', DEPTH: 'depth', VPLANE: 'vPlane', CHATTER: 'chatter', WASHOUT: 'washoutRatio' }
function surface(kind: Snow): SurfaceParams {
  const p: any = { ...SURFACES[kind] }
  for (const [suffix, field] of Object.entries(SURF_PARAMS)) {
    const v = process.env[`${kind.toUpperCase()}_${suffix}`]
    if (v !== undefined && v !== '') p[field] = Number(v)
  }
  return p
}
const SURFS: Record<Snow, SurfaceParams> = { groomed: surface('groomed'), powder: surface('powder'), ice: surface('ice') }

const VARIANTS = list('VAR', [])
const STICK_RATE = num('STICK_RATE', 0)
const KEY_RATE = num('KEY_RATE', 8)

const GEAR_SEL = list('GEAR', ['skis', 'board']) as Gear[]
const CTRL_RAW = list('CTRL', ['stick', 'key', 'body0', 'bodyIn', 'bodyOut']).flatMap((c) => (c === 'body' ? ['body0', 'bodyIn', 'bodyOut'] : [c])) as Ctrl[]
const SNOW_SEL = list('SNOW', ['groomed', 'powder', 'ice']) as Snow[]
const ctrls = (allowed: Ctrl[]) => allowed.filter((c) => CTRL_RAW.includes(c))
const snows = (s: Snow[]) => s.filter((x) => SNOW_SEL.includes(x))

const SCEN: Record<string, string> = { a: 'turns', b: 'linked', c: 'straight', d: 'brake', e: 'traverse', f: 'moguls' }
const WANT = new Set(list('GF', Object.values(SCEN)).map((s) => SCEN[s.toLowerCase()] ?? s.toLowerCase()))
const want = (name: string) => WANT.has(name)
const LONG = 900_000

const CTRL_TAG: Record<Ctrl, string> = { stick: 'stick', key: 'key', body0: 'body 0', bodyIn: 'body in', bodyOut: 'body out' }

// ---------------------------------------------------------------- output
interface Col { n: string; w: number }
const out = (s: string) => process.stdout.write(s + '\n')
const fmt = (v: number | string, d: number, w: number) => (typeof v === 'string' ? v : Number.isFinite(v) ? v.toFixed(d) : 'nan').padStart(w)
const header = (cols: Col[]) => out(cols.map((c) => c.n.padStart(c.w)).join(' '))
const row = (cols: Col[], vals: string[]) => out(vals.map((v, i) => v.padStart(cols[i].w)).join(' '))
const setup = (gear: Gear, ctrl: Ctrl) => `${gear.padEnd(5)} ${CTRL_TAG[ctrl].padEnd(8)}`
const snowTag = (snow: Snow, pitch: number) => `${snow.padEnd(7)} ${String(pitch).padStart(2)}`
const t1 = (t: number | undefined) => (t === undefined ? '-' : t.toFixed(2))

// ---------------------------------------------------------------- rig
const slopes = new Map<number, ReturnType<typeof createSteadySlope>>()
function slopeFor(pitch: number) {
  if (!slopes.has(pitch)) slopes.set(pitch, createSteadySlope(pitch, { width: 6000, depth: 30000 }))
  return slopes.get(pitch)!
}

interface Extra { brake?: number; tuck?: boolean; jump?: boolean }
type Drive = (want: number, dt: number, t: number, extra: Extra, grounded: boolean) => SkiInput

/** What each control scheme hands the sim for a wanted steer (-1..1). */
function driver(ctrl: Ctrl): Drive {
  const reader = createTwoStick()
  let cur = 0
  const lean = ctrl === 'bodyIn' ? 1 : ctrl === 'bodyOut' ? -1 : 0
  return (wantSteer, dt, t, extra, grounded) => {
    const rate = ctrl === 'key' ? KEY_RATE : STICK_RATE
    cur = rate > 0 ? cur + Math.max(-rate * dt, Math.min(rate * dt, wantSteer - cur)) : wantSteer
    if (ctrl === 'stick') return { steer: cur, directionalSteering: false, brake: extra.brake ?? 0, tuck: Boolean(extra.tuck), jump: Boolean(extra.jump), feel: 'arcade' }
    if (ctrl === 'key') return { steer: cur, directionalSteering: cur !== 0, brake: extra.brake ?? 0, tuck: Boolean(extra.tuck), jump: Boolean(extra.jump), feel: 'arcade' }
    // Steer + body: left stick x is the steer, left stick up the tuck, right stick x the lean (+ into the turn, as the sign of the steer).
    const read = reader.read({ lx: cur, ly: extra.tuck ? -1 : 0, rx: lean * Math.sign(cur), ry: 0 }, t, 1, 'body', grounded ? 'snow' : 'air', true, false)
    return {
      steer: read.steer,
      directionalSteering: false,
      brake: extra.brake ?? 0,
      tuck: read.tuck,
      jump: Boolean(extra.jump) || read.jump,
      noPop: read.noPop && !extra.jump,
      pitch: read.pitch,
      legs: read.legs,
    }
  }
}

interface Rig { s: SkiState; env: SkiEnv; terrain: SampleTerrain; drive: Drive; t: number; pitch: number }
function makeRig(o: { pitch: number; kmh: number; gear: Gear; ctrl: Ctrl; snow: Snow; heading?: number; terrain?: SampleTerrain; z?: number }): Rig {
  const terrain = o.terrain ?? slopeFor(o.pitch).sampleTerrain
  const h = o.heading ?? 0
  const s = createSkiState({ x: 3000, z: o.z ?? 100, heading: h })
  s.y = terrain(s.x, s.z)!.height
  s.surface = SURFS[o.snow]
  const grade = Math.tan(rad(o.pitch))
  const fx = -Math.sin(h), fz = Math.cos(h), fy = -grade * fz
  const l = Math.hypot(fx, fy, fz), v = o.kmh / 3.6
  s.vx = (fx / l) * v; s.vy = (fy / l) * v; s.vz = (fz / l) * v
  s.speed = v
  const env: SkiEnv = { ski: GEARS[o.gear], sampleSurface: () => SURFS[o.snow] }
  if (VARIANTS.includes('carve')) env.carveHold = true
  if (VARIANTS.includes('board')) env.boardFeel = true
  return { s, env, terrain, drive: driver(o.ctrl), t: 0, pitch: o.pitch }
}
function tick(r: Rig, wantSteer: number, extra: Extra = {}) {
  stepSkier(r.s, r.drive(wantSteer, FIXED_DT, r.t, extra, r.s.grounded), r.terrain, FIXED_DT, r.env)
  r.t += FIXED_DT
}
const speed3 = (s: SkiState) => Math.hypot(s.vx, s.vy, s.vz)
const psiOf = (s: SkiState) => Math.atan2(-s.vx, s.vz)
/** Angle of the velocity from the fall line measured in the slope plane. */
const phiOf = (s: SkiState, pitch: number) => Math.atan2(-s.vx, -s.vy * Math.sin(rad(pitch)) + s.vz * Math.cos(rad(pitch)))
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN)

/** Counts 0 -> positive transitions of a value. */
function edge() {
  let was = false
  return (on: boolean) => { const rise = on && !was; was = on; return rise }
}

// ---------------------------------------------------------------- A: held turn from the fall line
const A_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow    pit', w: 10 }, { n: 'stk', w: 3 }, { n: 'km/h', w: 4 },
  { n: 't30', w: 5 }, { n: 't60', w: 5 }, { n: 't85', w: 5 },
  { n: 'gPk', w: 4 }, { n: 'gMn', w: 4 }, { n: 'R60 m', w: 6 }, { n: 'atk°', w: 4 }, { n: 'skid', w: 4 },
  { n: 'wo', w: 2 }, { n: 'cr', w: 2 }, { n: 'grip', w: 4 }, { n: 'chat', w: 4 }, { n: 'v60', w: 4 }, { n: 'vEnd', w: 4 },
]
function turnRow(gear: Gear, ctrl: Ctrl, snow: Snow, pitch: number, kmh: number, steer: number): string[] {
  const T = num('A_T', 3)
  const r = makeRig({ pitch, kmh, gear, ctrl, snow })
  const n = Math.round(T / FIXED_DT)
  const phi: number[] = [phiOf(r.s, pitch)], spd: number[] = [speed3(r.s)]
  const marks: Record<number, number> = {}
  let psi = 0, last = psiOf(r.s), peakAtk = 0, peakSkid = 0, wo = 0, cr = 0, peakGrip = 0, peakChat = 0, v60 = NaN, dist60 = 0, dphi60 = 0
  const rise = edge(), crash = edge()
  let prevPhi = phi[0]
  for (let i = 1; i <= n; i++) {
    tick(r, steer)
    const s = r.s
    psi += wrap(psiOf(s) - last); last = psiOf(s)
    const p = phi[i - 1] + wrap(phiOf(s, pitch) - prevPhi); prevPhi = phiOf(s, pitch)
    phi.push(p); spd.push(speed3(s))
    const a = Math.abs(deg(psi))
    for (const m of [30, 60, 85]) if (a >= m && marks[m] === undefined) { marks[m] = i * FIXED_DT; if (m === 60) v60 = speed3(s) * 3.6 }
    if (marks[60] === undefined) { dist60 += speed3(s) * FIXED_DT; dphi60 += Math.abs(p - phi[i - 1]) }
    peakAtk = Math.max(peakAtk, Math.abs(deg(wrap(s.heading - psiOf(s)))))
    peakSkid = Math.max(peakSkid, s.skid); peakGrip = Math.max(peakGrip, s.gripRatio); peakChat = Math.max(peakChat, s.chatter)
    if (rise(s.washout > 0)) wo++
    if (crash(s.crashed > 0)) cr++
  }
  const w = 12
  const gs: number[] = []
  for (let i = w; i <= n; i++) gs.push((spd[i] * Math.abs(phi[i] - phi[i - w])) / (w * FIXED_DT) / G)
  const end = marks[85] !== undefined ? Math.round(marks[85] / FIXED_DT) : n
  const gTurn = gs.slice(0, Math.max(1, end - w + 1))
  return [
    setup(gear, ctrl), snowTag(snow, pitch), steer.toFixed(1), String(kmh),
    t1(marks[30]), t1(marks[60]), t1(marks[85]),
    fmt(Math.max(...gs), 2, 4), fmt(mean(gTurn), 2, 4), marks[60] === undefined ? '-' : fmt(dist60 / dphi60, 1, 6),
    fmt(peakAtk, 0, 4), fmt(peakSkid, 2, 4), String(wo), String(cr), fmt(peakGrip, 1, 4), fmt(peakChat, 2, 4),
    marks[60] === undefined ? '-' : fmt(v60, 0, 4), fmt(spd[n] * 3.6, 0, 4),
  ]
}
it.skipIf(!want('turns'))('A turns', () => {
  out(`\n=== A. HELD TURN FROM THE FALL LINE (${num('A_T', 3)} s held). t30/60/85 = s for the path to turn that far (- = never); gPk/gMn = path lateral g (mean up to 85 deg or the whole hold);`)
  out('    R60 = mean path radius over the first 60 deg; atk = peak angle skis vs path; skid, grip, chat = peaks; wo = washouts started; cr = crashes; v60/vEnd km/h at 60 deg and at the end')
  const speeds = nums('A_SPEEDS', '30,50,70,90,110')
  header(A_COLS)
  const dirs = nums('A_DIR', '1')
  const cases: [Snow, number, number[]][] = [['groomed', 15, [1, 0.5]], ['groomed', 25, [1, 0.5]], ['powder', 15, [1]], ['ice', 15, [1]]]
  for (const [snow, pitch, sticks] of cases) {
    if (!snows([snow]).length) continue
    for (const dir of dirs) for (const stick of sticks) for (const gear of GEAR_SEL) for (const ctrl of ctrls(['stick', 'key', 'body0', 'bodyIn', 'bodyOut'])) {
      if (ctrl === 'key' && stick !== 1) continue
      const steer = stick * dir
      for (const kmh of speeds) row(A_COLS, turnRow(gear, ctrl, snow, pitch, kmh, steer))
    }
  }
}, LONG)

// ---------------------------------------------------------------- B: linked turns
const B_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow    pit', w: 10 }, { n: 'hold', w: 4 },
  { n: 'settle', w: 6 }, { n: 'vMin', w: 4 }, { n: 'vMax', w: 4 }, { n: 'lag s', w: 5 }, { n: 'x/n', w: 5 }, { n: 'swing°', w: 6 }, { n: 'width m', w: 7 }, { n: 'wo', w: 3 }, { n: 'cr', w: 2 },
]
function linkedRow(gear: Gear, ctrl: Ctrl, snow: Snow, pitch: number, hold: number): string[] {
  const T = num('B_T', 30), win = Math.min(10, T)
  const r = makeRig({ pitch, kmh: 40, gear, ctrl, snow })
  const n = Math.round(T / FIXED_DT)
  const rise = edge(), crash = edge()
  let wo = 0, cr = 0
  const sp: number[] = [], xs: number[] = [], psis: number[] = [], ts: number[] = []
  const reversals: number[] = []
  let side = 1
  for (let i = 0; i < n; i++) {
    const t = i * FIXED_DT
    const k = Math.floor(t / hold + 1e-9)
    const w = k % 2 === 0 ? 1 : -1
    if (w !== side) { reversals.push(i); side = w }
    tick(r, w)
    sp.push(speed3(r.s) * 3.6); xs.push(r.s.x); psis.push(psiOf(r.s)); ts.push(t)
    if (rise(r.s.washout > 0)) wo++
    if (crash(r.s.crashed > 0)) cr++
  }
  const from = Math.round((T - win) / FIXED_DT)
  const lags: number[] = []
  let total = 0
  const swings: number[] = []
  const cuts = [0, ...reversals, n]
  for (let c = 0; c + 1 < cuts.length; c++) {
    if (cuts[c] >= from) swings.push(Math.max(...psis.slice(cuts[c], cuts[c + 1]).map((p) => Math.abs(deg(p)))))
  }
  for (let c = 0; c < reversals.length; c++) {
    const i0 = reversals[c]
    if (i0 < from) continue
    total++
    const sgn = Math.sign(psis[i0 - 1])
    if (Math.abs(deg(psis[i0 - 1])) < 1) continue
    const i1 = c + 1 < reversals.length ? reversals[c + 1] : n
    for (let i = i0; i < i1; i++) if (psis[i] * sgn <= 0) { lags.push((i - i0) * FIXED_DT); break }
  }
  const tail = sp.slice(from), xt = xs.slice(from)
  return [
    setup(gear, ctrl), snowTag(snow, pitch), hold.toFixed(1),
    fmt(mean(tail), 0, 6), fmt(Math.min(...tail), 0, 4), fmt(Math.max(...tail), 0, 4),
    lags.length ? fmt(mean(lags), 2, 5) : '-', `${lags.length}/${total}`, fmt(mean(swings), 0, 6),
    fmt(Math.max(...xt) - Math.min(...xt), 1, 7), String(wo), String(cr),
  ]
}
it.skipIf(!want('linked'))('B linked', () => {
  const T = num('B_T', 30)
  out(`\n=== B. LINKED TURNS: start 40 km/h on the fall line, full stick alternating every hold s for ${T} s. Stats over the last ${Math.min(10, T)} s: settle = mean km/h, vMin/vMax;`)
  out('    lag = mean seconds from stick reversal to the path crossing the fall line (x/n = reversals that crossed before the next one); swing = mean peak path angle per half-turn; width = x range; wo/cr over the whole run')
  header(B_COLS)
  const cases: [Snow, number][] = [['groomed', 15], ['groomed', 25], ['powder', 20], ['ice', 15]]
  for (const [snow, pitch] of cases) {
    if (!snows([snow]).length) continue
    for (const hold of nums('B_HOLDS', '1.2,0.8,2.0')) for (const gear of GEAR_SEL) for (const ctrl of ctrls(['stick', 'body0', 'bodyIn', 'bodyOut'])) {
      row(B_COLS, linkedRow(gear, ctrl, snow, pitch, hold))
    }
  }
}, LONG)

// ---------------------------------------------------------------- C: straight run
const C_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow    pit', w: 10 }, { n: 'pos', w: 6 }, { n: 'v5', w: 4 }, { n: 'v10', w: 4 }, { n: 'v20', w: 4 }, { n: 'v end', w: 5 }, { n: 'dV last10', w: 9 }, { n: 'm run', w: 6 }, { n: 'mode', w: 8 },
]
function straightRow(gear: Gear, ctrl: Ctrl, snow: Snow, pitch: number, tuck: boolean): string[] {
  const T = num('C_T', 90)
  const r = makeRig({ pitch, kmh: 20, gear, ctrl, snow })
  const at = (sec: number) => Math.round(sec / FIXED_DT)
  const rec: Record<number, number> = {}
  const n = at(T)
  let x0 = r.s.z
  for (let i = 1; i <= n; i++) {
    tick(r, 0, { tuck })
    for (const sec of [5, 10, 20, T - 10, T]) if (i === at(sec)) rec[sec] = speed3(r.s) * 3.6
  }
  const q = (sec: number) => (rec[sec] === undefined ? '-' : fmt(rec[sec], 0, 4))
  return [
    setup(gear, ctrl), snowTag(snow, pitch), tuck ? 'tucked' : 'upright', q(5), q(10), q(20), fmt(rec[T], 0, 5),
    rec[T - 10] === undefined ? '-' : fmt(rec[T] - rec[T - 10], 1, 9), fmt(r.s.z - x0, 0, 6), r.s.mode,
  ]
}
it.skipIf(!want('straight'))('C straight', () => {
  out(`\n=== C. STRAIGHT RUN from 20 km/h, stick centred: km/h after 5/10/20 s; v end = speed at ${num('C_T', 90)} s (terminal if dV last10 ~ 0); m run = horizontal metres`)
  header(C_COLS)
  for (const pitch of [10, 15, 25]) for (const snow of snows(['groomed', 'powder', 'ice'])) for (const gear of GEAR_SEL) for (const ctrl of ctrls(['stick', 'body0'])) for (const tuck of [false, true]) {
    row(C_COLS, straightRow(gear, ctrl, snow, pitch, tuck))
  }
}, LONG)

// ---------------------------------------------------------------- D: stopping
const D1_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow    pit', w: 10 }, { n: 'km/h', w: 4 }, { n: 'stops', w: 5 }, { n: 'stop s', w: 6 }, { n: 'dist m', w: 6 }, { n: 'drift m', w: 7 }, { n: 'peak g', w: 6 }, { n: 'mean g', w: 6 }, { n: 'v end', w: 5 },
]
function brakeRow(gear: Gear, ctrl: Ctrl, snow: Snow, pitch: number, kmh: number): string[] {
  const r = makeRig({ pitch, kmh, gear, ctrl, snow })
  const v0 = speed3(r.s), x0 = r.s.x
  const n = Math.round(15 / FIXED_DT), w = 30
  const hist: number[] = [v0]
  let dist = 0, peak = 0, stopAt: number | undefined
  for (let i = 1; i <= n; i++) {
    const { x, y, z } = r.s
    tick(r, 0, { brake: 1 })
    dist += Math.hypot(r.s.x - x, r.s.y - y, r.s.z - z)
    const v = speed3(r.s)
    hist.push(v)
    if (i >= w) peak = Math.max(peak, (hist[i - w] - v) / (w * FIXED_DT) / G)
    if (v < 1 / 3.6) { stopAt = i * FIXED_DT; break }
  }
  const vEnd = hist[hist.length - 1]
  return [
    setup(gear, ctrl), snowTag(snow, pitch), String(kmh), stopAt !== undefined ? 'yes' : 'NO', stopAt !== undefined ? fmt(stopAt, 2, 6) : '>15', fmt(dist, 1, 6),
    fmt(Math.abs(r.s.x - x0), 1, 7), fmt(peak, 2, 6), stopAt !== undefined ? fmt((v0 - vEnd) / stopAt / G, 2, 6) : '-', fmt(vEnd * 3.6, 0, 5),
  ]
}
const D2_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow    pit', w: 10 }, { n: 'km/h', w: 4 }, { n: 'v2', w: 4 }, { n: 'v4', w: 4 }, { n: 'v6', w: 4 }, { n: 'path6°', w: 6 }, { n: 'skis6°', w: 6 }, { n: 'skid6', w: 5 }, { n: 'wo', w: 2 },
]
function holdRow(gear: Gear, ctrl: Ctrl, snow: Snow, pitch: number, kmh: number): string[] {
  const r = makeRig({ pitch, kmh, gear, ctrl, snow })
  const rec: Record<number, number> = {}
  let psi = 0, last = psiOf(r.s), wo = 0
  const rise = edge()
  const n = Math.round(6 / FIXED_DT)
  for (let i = 1; i <= n; i++) {
    tick(r, 1)
    psi += wrap(psiOf(r.s) - last); last = psiOf(r.s)
    if (rise(r.s.washout > 0)) wo++
    for (const sec of [2, 4, 6]) if (i === Math.round(sec / FIXED_DT)) rec[sec] = speed3(r.s) * 3.6
  }
  return [setup(gear, ctrl), snowTag(snow, pitch), String(kmh), fmt(rec[2], 0, 4), fmt(rec[4], 0, 4), fmt(rec[6], 0, 4), fmt(deg(psi), 0, 6), fmt(deg(r.s.heading), 0, 6), fmt(r.s.skid, 2, 5), String(wo)]
}
it.skipIf(!want('brake'))('D brake', () => {
  const speeds = nums('D_SPEEDS', '40,60,80')
  const cases: [Snow, number][] = [['groomed', 10], ['groomed', 15], ['groomed', 25], ['ice', 15], ['powder', 15]]
  out('\n=== D1. FULL BRAKE (brake=1, steer 0) from speed on the fall line, until < 1 km/h or 15 s. dist = 3D metres along the slope; drift = sideways x; peak g = best decel over 0.25 s; mean g = v0/stop time')
  header(D1_COLS)
  for (const [snow, pitch] of cases) {
    if (!snows([snow]).length) continue
    for (const gear of GEAR_SEL) for (const ctrl of ctrls(['stick', 'body0'])) for (const kmh of speeds) row(D1_COLS, brakeRow(gear, ctrl, snow, pitch, kmh))
  }
  out('\n=== D2. NO BRAKE, FULL STICK HELD (steer 1) for 6 s from speed on the fall line: km/h at 2/4/6 s; path6 = path angle from the fall line at 6 s; skis6 = heading')
  header(D2_COLS)
  for (const [snow, pitch] of cases) {
    if (!snows([snow]).length) continue
    for (const gear of GEAR_SEL) for (const ctrl of ctrls(['stick', 'body0', 'bodyIn', 'bodyOut'])) for (const kmh of speeds) row(D2_COLS, holdRow(gear, ctrl, snow, pitch, kmh))
  }
}, LONG)

// ---------------------------------------------------------------- E: traverse hold
const E_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow    pit', w: 10 }, { n: 'contour m', w: 9 }, { n: 'downhill m', w: 10 }, { n: 'down/contour', w: 12 }, { n: 'drop m', w: 6 }, { n: 'v0', w: 3 }, { n: 'v end', w: 5 }, { n: 'heading°', w: 8 }, { n: 'path°', w: 6 }, { n: 'skid', w: 4 },
]
function traverseRow(gear: Gear, ctrl: Ctrl, snow: Snow, pitch: number): string[] {
  const r = makeRig({ pitch, kmh: 40, gear, ctrl, snow, heading: rad(70) })
  const x0 = r.s.x, z0 = r.s.z, y0 = r.s.y
  const n = Math.round(5 / FIXED_DT)
  let peakSkid = 0
  for (let i = 0; i < n; i++) { tick(r, 0); peakSkid = Math.max(peakSkid, r.s.skid) }
  const contour = Math.abs(r.s.x - x0)
  const down = (r.s.z - z0) / Math.cos(rad(pitch))
  return [
    setup(gear, ctrl), snowTag(snow, pitch), fmt(contour, 1, 9), fmt(down, 1, 10), fmt(down / Math.max(0.01, contour), 2, 12), fmt(y0 - r.s.y, 1, 6),
    '40', fmt(speed3(r.s) * 3.6, 0, 5), fmt(deg(r.s.heading), 0, 8), fmt(deg(psiOf(r.s)), 0, 6), fmt(peakSkid, 2, 4),
  ]
}
it.skipIf(!want('traverse'))('E traverse', () => {
  out('\n=== E. TRAVERSE HOLD, stick centred, 5 s, from 40 km/h with the skis 70 deg off the fall line. contour = across-hill metres travelled; downhill = metres down the fall line (on the slope); drop = vertical; skid = peak')
  header(E_COLS)
  for (const snow of snows(['groomed', 'ice'])) for (const gear of GEAR_SEL) for (const ctrl of ctrls(['stick', 'body0'])) row(E_COLS, traverseRow(gear, ctrl, snow, 20))
}, LONG)

// ---------------------------------------------------------------- F: moguls
/** A staggered mogul field down +Z, built the way world/moguls.ts lays a run: rows every 4.6 m, lanes 4.4 m apart, rows shifted half a lane. */
function mogulTerrain(pitch: number): SampleTerrain {
  const spec = BUMPS.mogul
  const bumps: Mogul[] = []
  const lanes = 27
  for (let row = 0; row < 140; row++) {
    const distance = 100 + spec.start + row * spec.row + Math.sin(row * 1.64) * 0.15
    for (let lane = 0; lane < lanes; lane++) {
      const idx = lane - (lanes - 1) / 2
      const shape = row * 1.73 + idx * 2.4 + 3000 * 0.015
      const side = idx * spec.laneGap + (row % 2 - 0.5) * spec.rowShift + 0.18 * Math.sin(shape)
      const stagger = 0.12 * Math.cos(shape * 1.2)
      bumps.push({
        x: 3000 - side, z: distance + stagger, dirX: 0, dirZ: 1,
        height: (spec.height + spec.heightVary * Math.sin(row * 0.45 + idx * 1.9)) * Math.min(1, 0.45 + row * 0.2),
        width: spec.width + 0.08 * Math.cos(shape), uphill: spec.uphill + 0.1 * Math.sin(shape), downhill: spec.downhill + 0.08 * Math.cos(shape * 0.61),
      })
    }
  }
  const field = bumpField(bumps)
  const base = slopeFor(pitch).sampleTerrain
  return (x, z) => { const b = base(x, z); return b ? field.apply(b, x, z) : b }
}
const F_COLS: Col[] = [
  { n: 'gear  ctrl', w: 14 }, { n: 'snow', w: 7 }, { n: 'pattern', w: 14 }, { n: 'v mean', w: 6 }, { n: 'v peak', w: 6 }, { n: 'v min', w: 5 }, { n: 'air %', w: 5 }, { n: 'takeoffs', w: 8 }, { n: 'longest s', w: 9 }, { n: 'crashes', w: 7 }, { n: 'run m', w: 6 },
]
function mogulRow(gear: Gear, ctrl: Ctrl, snow: Snow, terrain: SampleTerrain, pitch: number, pattern: 'straight' | 'linked' | 'linked+jump'): string[] {
  const T = num('MOGUL_T', 12), period = num('MOGUL_PERIOD', 0.9)
  const r = makeRig({ pitch, kmh: num('MOGUL_KMH', 35), gear, ctrl, snow, terrain, z: 60 })
  const n = Math.round(T / FIXED_DT)
  const sp: number[] = []
  const rise = edge(), crash = edge()
  let airSteps = 0, takeoffs = 0, crashes = 0, longest = 0, cur = 0
  const z0 = r.s.z
  let wasAir = false
  for (let i = 0; i < n; i++) {
    const t = i * FIXED_DT
    const w = pattern === 'straight' ? 0 : Math.floor(t / period + 1e-9) % 2 === 0 ? 1 : -1
    tick(r, w, { jump: pattern === 'linked+jump' })
    sp.push(speed3(r.s) * 3.6)
    const air = !r.s.grounded && !r.s.rail && r.s.crashed <= 0
    if (air) { airSteps++; cur += FIXED_DT; longest = Math.max(longest, cur) } else cur = 0
    if (air && !wasAir) takeoffs++
    wasAir = air
    if (crash(r.s.crashed > 0)) crashes++
    void rise
  }
  return [
    setup(gear, ctrl), snow.padEnd(7), pattern.padEnd(14), fmt(mean(sp), 0, 6), fmt(Math.max(...sp), 0, 6), fmt(Math.min(...sp), 0, 5),
    fmt((airSteps / n) * 100, 1, 5), String(takeoffs), fmt(longest, 2, 9), String(crashes), fmt(r.s.z - z0, 0, 6),
  ]
}
it.skipIf(!want('moguls'))('F moguls', () => {
  const pitch = num('MOGUL_PITCH', 22)
  out(`\n=== F. MOGULS: synthetic staggered field (world/moguls.ts BUMPS.mogul, 4.6 m rows, 4.4 m lanes), ${pitch} deg, ${num('MOGUL_T', 12)} s from ${num('MOGUL_KMH', 35)} km/h. linked = full stick every ${num('MOGUL_PERIOD', 0.9)} s; +jump = crouch held throughout (absorbs).`)
  out('    air % = share of time off the snow; takeoffs = ground to air transitions; longest = longest single air; crashes started; run = horizontal metres down the hill')
  header(F_COLS)
  const terrain = mogulTerrain(pitch)
  for (const snow of snows(['groomed', 'powder', 'ice'])) for (const gear of GEAR_SEL) {
    for (const ctrl of ctrls(['stick', 'body0'])) row(F_COLS, mogulRow(gear, ctrl, snow, terrain, pitch, 'straight'))
    for (const jumpPattern of ['linked', 'linked+jump'] as const) {
      for (const ctrl of ctrls(['stick', 'body0', 'bodyIn', 'bodyOut'])) row(F_COLS, mogulRow(gear, ctrl, snow, terrain, pitch, jumpPattern))
    }
  }
}, LONG)
