/**
 * Rail feel probe (not CI): `npm run tune -- railFeel`. Pure sim, a few seconds. Writes /tmp/rail-feel.md.
 *
 * Rides at a park rail or box on a steady slope from a spread of offsets, approach angles and speeds, on
 * both rail feels ('arcade' = regular controls, 'sim' = steer + body), with drivers that stand in for hands:
 *   hands   nothing at all
 *   pd      a perfect, instant balancer (what the park bot does)
 *   stick   a person on a stick: sees the lean 0.18 s late, pushes in proportion
 *   hot     a person who over-corrects: 0.25 s late, slams the stick
 *   key     a person on keys: 0.2 s late, taps the key against the lean (the real key ramp, 11/s up, 10/s down)
 * The rail's wobble runs on the sim clock, so every case is ridden from several clock phases.
 *
 * `RF=entry|balance|exit|gear` picks sections; `SET="RAIL_FEEL.arcade.hold=0.8,RAIL_FEEL.arcade.gain=6"` tries values.
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiEnv, type SkiInput } from '../src/sim'
import { FREESTYLE, RAIL_FEEL } from '../src/sim/freestyle'
import { railLength } from '../src/sim/rails'
import { buildParkOverlay, FEATURES, footprintOf, type PlacedFeature } from '../src/world/park'

type Feel = 'arcade' | 'sim'
type Driver = 'hands' | 'pd' | 'stick' | 'hot' | 'key'
type Exit = 'end' | 'leanEnd' | 'pop' | 'popLean' | 'fall'
type SpinChannel = 'shared' | 'trick' | 'body'

const lines: string[] = []
const out = (s = '') => {
  lines.push(s)
  process.stdout.write(s + '\n')
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const PHASES = [0, 0.17, 0.39, 0.61, 0.83, 1.07, 1.31, 1.59]

for (const pair of (process.env.SET ?? '').split(',').filter(Boolean)) {
  const [path, value] = pair.split('=')
  const keys = path.split('.')
  let target: Record<string, unknown> = { FREESTYLE, RAIL_FEEL } as unknown as Record<string, unknown>
  for (const k of keys.slice(0, -1)) target = target[k] as Record<string, unknown>
  target[keys[keys.length - 1]] = Number(value)
}

interface Opts {
  feel: Feel
  id: string
  kmh: number
  /** Metres right of the rail's line at its start. */
  offset: number
  /** Approach heading, degrees to the right of the rail. */
  angle: number
  driver: Driver
  phase: number
  exit?: Exit
  board?: boolean
  /** Steer held from before the catch for this long after it (the steer that lined you up). */
  carry?: number
  /** Steer + body: balance with the right stick (the body), so the left stick winds nothing. */
  body?: boolean
  channel?: SpinChannel
  throwDir?: number
}

function ride(o: Opts) {
  const pitch = 10
  const slope = createSteadySlope(pitch, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const spec = FEATURES[o.id]
  const feature: PlacedFeature = { spec, x: 200, z: 200, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([feature], slope.sampleTerrain, heightAt)
  const rail = park.rails[0]
  const length = railLength(rail)
  const startZ = rail.points[0].z
  const a = (o.angle * Math.PI) / 180
  const back = 14
  const x0 = 200 - o.offset + Math.tan(a) * back
  const s = createSkiState({ x: x0, z: startZ - back, heading: a })
  s.y = park.sampleTerrain(x0, startZ - back)!.height
  s.time = o.phase
  const v = o.kmh / 3.6
  const p = (pitch * Math.PI) / 180
  s.vz = Math.cos(p) * v * Math.cos(a)
  s.vx = -Math.sin(a) * v
  s.vy = -Math.sin(p) * v
  s.speed = v
  const env: SkiEnv = { rails: park.rails, feel: o.feel, ...(o.board ? { ski: { sidecutRadius: 8, floatScale: 1, board: true } } : {}) }
  const delay = o.driver === 'hot' ? 0.25 : o.driver === 'key' ? 0.2 : o.driver === 'stick' ? 0.18 : 0
  const seen: { b: number; r: number }[] = []
  let caught = false
  let b0 = 0
  let rate0 = 0
  let onFor = 0
  let maxB = 0
  let settledAt = -1
  let metres = 0
  let fellAt = -1
  let left = false
  let leftT = 0
  let crashed = false
  let keyValue = 0
  let stickValue = 0
  let jumpHeld = false
  let exitX = 0
  let style = ''
  let kmhOn = 0
  let catchS = 0
  let switchHeading = NaN
  const lean = o.exit === 'leanEnd' || o.exit === 'popLean' ? 0.45 : 0
  for (let t = 0; t < 14; t += FIXED_DT) {
    const input: SkiInput = { steer: 0, brake: 0, tuck: false, feel: o.feel }
    if (o.body || o.channel === 'body') input.spin = 0
    if (o.channel === 'trick') {
      input.airScheme = 'hold'
      input.trick = { x: 0, y: 0 }
    }
    if (s.rail) {
      seen.push({ b: s.rail.balance, r: s.rail.balanceRate })
      const lag = Math.round(delay / FIXED_DT)
      const view = seen.length > lag ? seen[seen.length - 1 - lag] : null
      const carry = o.carry && onFor < o.carry ? -Math.sign(o.angle || o.offset || 1) : 0
      if (o.exit === 'fall' && onFor > 0.25) input.steer = 1
      else if (carry) input.steer = carry
      else if (!view) input.steer = 0
      else if (o.driver === 'pd') input.steer = clamp(-(1.5 * (view.b - lean) + 0.4 * view.r), -1, 1)
      else if (o.driver === 'stick') {
        const want = clamp(-(2 * (view.b - lean) + 0.5 * view.r), -1, 1)
        stickValue += (want - stickValue) * Math.min(1, FIXED_DT / 0.05)
        input.steer = stickValue
      } else if (o.driver === 'hot') input.steer = clamp(-5 * (view.b - lean), -1, 1)
      else if (o.driver === 'key') {
        const lead = view.b - lean + 0.25 * view.r
        const want = Math.abs(lead) > 0.12 ? -Math.sign(lead) : 0
        if (want === 0) keyValue = Math.sign(keyValue) * Math.max(0, Math.abs(keyValue) - 10 * FIXED_DT)
        else if (Math.sign(want) !== Math.sign(keyValue)) keyValue = want * Math.min(1, (11 * 2) / 60)
        else keyValue = want * Math.min(1, Math.abs(keyValue) + 11 * FIXED_DT)
        input.steer = keyValue
      }
      // Pop off from the middle of the rail: crouch for 0.25 s, let go.
      if (o.exit === 'pop' || o.exit === 'popLean') {
        const at = length * 0.5
        const lead = 0.25 * Math.abs(s.rail.vs)
        jumpHeld = s.rail.s > at - lead && s.rail.s < at
        input.jump = jumpHeld
        if (o.throwDir && jumpHeld && s.rail.s > at - 0.08 * Math.abs(s.rail.vs)) {
          if (input.trick) input.trick.x = o.throwDir * 0.6
          else if (input.spin !== undefined) {
            input.spin = o.throwDir * 0.6
            input.steer = clamp(input.steer + input.spin, -1, 1)
          } else input.steer = o.throwDir
        }
      }
    }
    const before = s.rail?.balance ?? 0
    stepSkier(s, input, park.sampleTerrain, FIXED_DT, env)
    if (s.crashed > 0) crashed = true
    if (s.rail && !caught) {
      caught = true
      b0 = s.rail.balance
      rate0 = s.rail.balanceRate
      style = s.rail.style
      kmhOn = Math.abs(s.rail.vs) * 3.6
      catchS = s.rail.s
    }
    if (s.rail) {
      onFor += FIXED_DT
      metres = s.rail.metres
      maxB = Math.max(maxB, Math.abs(s.rail.balance))
      if (settledAt < 0 && onFor > 0.05 && Math.abs(s.rail.balance - lean) < 0.12 && Math.abs(s.rail.balanceRate) < 0.35) settledAt = onFor
    }
    if (caught && !s.rail && !left) {
      left = true
      if (Math.abs(before) > 0.97 && metres < length - 0.6 && o.exit !== 'pop' && o.exit !== 'popLean') fellAt = onFor
      exitX = s.x
    }
    if (left) {
      if (s.rail) {
        // Caught again (a pop that came back down on the rail): keep riding.
        switchHeading = s.rail.headingOffset
        left = false
        leftT = 0
      } else if (s.grounded) {
        leftT += FIXED_DT
        if (leftT > 0.7) break
      }
    }
    if (!caught && s.z > startZ + length + 6) break
  }
  const trick = s.trick
  return {
    caught,
    b0,
    rate0,
    style,
    kmhOn,
    catchS,
    metres,
    onFor,
    maxB,
    settledAt,
    fell: fellAt >= 0,
    fellAt,
    toEnd: caught && metres >= length - 0.6,
    crashed,
    name: trick?.kind === 'rail' ? trick.name : '',
    grade: trick?.kind === 'rail' ? trick.grade : '',
    points: trick?.kind === 'rail' ? trick.points : 0,
    switchHeading,
    /** Metres sideways from the rail's line where the ride ended up. */
    side: Math.abs(s.x - 200),
    exitSide: Math.abs(exitX - 200),
    length,
  }
}

const pct = (n: number, d: number) => `${Math.round((100 * n) / Math.max(1, d))}%`
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-')
const want = (section: string) => !process.env.RF || process.env.RF.split(',').includes(section)
const FEELS: Feel[] = ['arcade', 'sim']

it('rail feel probe', () => {
  if (want('entry')) {
    out('## A. Entry: what the catch gives you (lean at catch / tip rate; MISS = no catch)')
    out('Perfect balancer, flat rail and box. Rows offset (m right of the line), columns approach angle (deg).')
    const offsets = [0, 0.3, 0.6, 0.8, 1.0]
    const angles = [0, 10, 20, 30, 40]
    for (const id of ['rail', 'box'])
      for (const kmh of [25, 40])
        for (const feel of FEELS) {
          out(`\n### ${id} ${kmh} km/h ${feel}`)
          out(`| offset | ${angles.map((x) => `${x} deg`).join(' | ')} |`)
          out(`| --- | ${angles.map(() => '---').join(' | ')} |`)
          for (const offset of offsets) {
            const cells = angles.map((angle) => {
              const r = ride({ feel, id, kmh, offset, angle, driver: 'pd', phase: 0 })
              return r.caught ? `${f(r.b0)} / ${f(r.rate0)}${r.toEnd ? '' : r.fell ? ' FELL' : ' short'}${r.style === 'slide' ? ' sl' : ''}` : 'MISS'
            })
            out(`| ${offset} | ${cells.join(' | ')} |`)
          }
        }
    out('\n### Opposite side and crossing (offset one side, heading across to the other), rail 25 km/h')
    out('| feel | offset | angle | result |')
    out('| --- | --- | --- | --- |')
    for (const feel of FEELS)
      for (const [offset, angle] of [[-0.3, 0], [-0.6, 0], [0.4, -20], [0.6, -30], [-0.4, 20], [-0.6, 30]] as [number, number][]) {
        const r = ride({ feel, id: 'rail', kmh: 25, offset, angle, driver: 'pd', phase: 0 })
        out(`| ${feel} | ${offset} | ${angle} | ${r.caught ? `${f(r.b0)} / ${f(r.rate0)}${r.toEnd ? '' : r.fell ? ' FELL' : ' short'}` : 'MISS'} |`)
      }
    out('\n### Steer carried over from the approach (full stick toward the rail held 0.15 / 0.3 s after the catch), rail 25 km/h, stick driver, 8 phases')
    out('| feel | entry | carry s | rode to end | fell | mean max lean |')
    out('| --- | --- | --- | --- | --- | --- |')
    for (const feel of FEELS)
      for (const [offset, angle] of [[0.3, 15], [0.5, 30]] as [number, number][])
        for (const carry of [0.15, 0.3]) {
          const rs = PHASES.map((phase) => ride({ feel, id: 'rail', kmh: 25, offset, angle, driver: 'stick', phase, carry }))
          out(`| ${feel} | ${offset} m ${angle} deg | ${carry} | ${pct(rs.filter((r) => r.toEnd).length, rs.length)} | ${pct(rs.filter((r) => r.fell).length, rs.length)} | ${f(mean(rs.map((r) => r.maxB)))} |`)
        }
  }

  if (want('balance')) {
    out('\n## B. Balance: who stays on')
    out('Each cell: 4 entries (straight; 0.4 m off; 0.3 m off the other side at 20 deg; 0.6 m off at 30 deg) x 8 clock phases = 32 rides.')
    out('| feel | feature | km/h | driver | caught | rode to end | fell off side | mean fall time s | mean max lean | settle s | crashed after |')
    out('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    const entries: [number, number][] = [[0, 0], [0.4, 0], [-0.3, -20], [0.6, 30]]
    for (const feel of FEELS)
      for (const id of ['box', 'rail', 'downRail', 'flatDownRail', 'longRail'])
        for (const kmh of id === 'longRail' ? [35] : [25, 40])
          for (const driver of ['hands', 'pd', 'stick', 'hot', 'key'] as Driver[]) {
            const rs = entries.flatMap(([offset, angle]) => PHASES.map((phase) => ride({ feel, id, kmh, offset, angle, driver, phase })))
            const on = rs.filter((r) => r.caught)
            const fell = on.filter((r) => r.fell)
            out(
              `| ${feel} | ${id} | ${kmh} | ${driver} | ${pct(on.length, rs.length)} | ${pct(on.filter((r) => r.toEnd).length, on.length)} | ${pct(fell.length, on.length)} | ${f(mean(fell.map((r) => r.fellAt)))} | ${f(mean(on.map((r) => r.maxB)))} | ${f(mean(on.filter((r) => r.settledAt >= 0).map((r) => r.settledAt)))} | ${pct(on.filter((r) => r.crashed).length, on.length)} |`,
            )
          }
    out('\n### Hands off from a dead straight entry: seconds on before falling (8 phases), and time on the feature')
    out('| feel | feature | km/h | ride time s | rode to end | fall times s |')
    out('| --- | --- | --- | --- | --- | --- |')
    for (const feel of FEELS)
      for (const id of ['box', 'rail', 'downRail', 'longRail']) {
        const kmh = id === 'longRail' ? 35 : 25
        const rs = PHASES.map((phase) => ride({ feel, id, kmh, offset: 0, angle: 0, driver: 'hands', phase }))
        out(`| ${feel} | ${id} | ${kmh} | ${f(mean(rs.map((r) => r.onFor)))} | ${pct(rs.filter((r) => r.toEnd).length, rs.length)} | ${rs.map((r) => (r.fell ? f(r.fellAt, 1) : '-')).join(' ')} |`)
      }
  }

  if (want('exit')) {
    out('\n## C. Getting off')
    out('Stick driver, straight entry and 0.4 m off, 8 phases each (16 rides). leanEnd/popLean hold a 0.45 lean. fall = stick slammed right after 0.25 s.')
    out('| feel | feature | exit | crashed | sketchy | clean | mean m off the line at the end | turned without asking | names |')
    out('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const feel of FEELS)
      for (const id of ['box', 'rail', 'downRail', 'flatDownRail'])
        for (const exit of ['end', 'leanEnd', 'pop', 'popLean', 'fall'] as Exit[]) {
          const rs = [0, 0.4].flatMap((offset) => PHASES.map((phase) => ride({ feel, id, kmh: 28, offset, angle: 0, driver: 'stick', phase, exit })))
          const on = rs.filter((r) => r.caught)
          const names = [...new Set(on.map((r) => r.name || '(none)'))].slice(0, 3).join('; ')
          out(
            `| ${feel} | ${id} | ${exit} | ${pct(on.filter((r) => r.crashed).length, on.length)} | ${pct(on.filter((r) => !r.crashed && r.grade === 'sketchy').length, on.length)} | ${pct(on.filter((r) => !r.crashed && r.grade === 'clean').length, on.length)} | ${f(mean(on.map((r) => r.side)))} | ${pct(on.filter((r) => /Switch-Up|swap|Out/.test(r.name)).length, on.length)} | ${names} |`,
          )
        }
  }

  if (want('exit')) {
    out('\n### Steer + body: popping off while balancing, by which stick balances (16 rides each)')
    out('| feature | balancing stick | turned without asking | names |')
    out('| --- | --- | --- | --- |')
    for (const id of ['box', 'rail', 'downRail', 'flatDownRail'])
      for (const body of [false, true]) {
        const rs = [0, 0.4].flatMap((offset) => PHASES.map((phase) => ride({ feel: 'sim', id, kmh: 28, offset, angle: 0, driver: 'stick', phase, exit: 'pop', body })))
        const on = rs.filter((r) => r.caught)
        out(`| ${id} | ${body ? 'right (body)' : 'left (steer)'} | ${pct(on.filter((r) => /Switch-Up|swap|Out/.test(r.name)).length, on.length)} | ${[...new Set(on.map((r) => r.name || '(none)'))].slice(0, 3).join('; ')} |`)
      }
  }

  if (want('exit')) {
    out('\n### Deliberate switch-ups')
    out('A 0.08 s throw before the same midpoint pop. Both directions from 8 phases, split between centered and 0.4 m off-center entries.')
    out('| feature | spin channel | clean switch-ups at requested heading | mean points gained over plain pop |')
    out('| --- | --- | --- | --- |')
    for (const id of ['box', 'rail', 'downRail', 'flatDownRail'])
      for (const channel of ['shared', 'trick', 'body'] as SpinChannel[]) {
        const results = PHASES.flatMap((phase, i) => [-1, 1].map((throwDir) => {
          const opts: Opts = { feel: channel === 'body' ? 'sim' : 'arcade', id, kmh: 28, offset: i < 4 ? 0 : 0.4, angle: 0, driver: 'stick', phase, exit: 'pop', channel }
          const plain = ride(opts)
          const r = ride({ ...opts, throwDir })
          const rightHeading = Math.abs(r.switchHeading - throwDir * Math.PI / 2) < 0.05
          return { turned: rightHeading && r.grade === 'clean' && r.name.endsWith(', Switch-Up'), gain: r.points - plain.points }
        }))
        out(`| ${id} | ${channel} | ${results.filter((r) => r.turned).length}/${results.length} | ${f(mean(results.map((r) => r.gain)), 0)} |`)
      }
  }

  if (want('speed')) {
    out('\n## E. Speed: how much of the feature you get (straight entry, perfect balancer, arcade)')
    out('The park pace assist brings you to rails at 32 km/h (9 m/s).')
    out('| feature | length m | km/h at start | caught | caught at m | km/h on | metres slid | seconds on |')
    out('| --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const id of ['box', 'rail', 'downRail', 'flatDownRail', 'longRail', 'bus'])
      for (const kmh of [20, 25, 32, 40, 50, 60]) {
        const r = ride({ feel: 'arcade', id, kmh, offset: 0, angle: 0, driver: 'pd', phase: 0 })
        out(`| ${id} | ${f(r.length, 1)} | ${kmh} | ${r.caught ? 'yes' : 'MISS'} | ${f(r.catchS, 1)} | ${f(r.kmhOn, 0)} | ${f(r.metres, 1)} | ${f(r.onFor)} |`)
      }
  }

  if (want('gear')) {
    out('\n## D. Skis against board (same rides, board flag on)')
    let same = 0
    let total = 0
    for (const feel of FEELS)
      for (const id of ['box', 'rail', 'downRail'])
        for (const phase of PHASES.slice(0, 4)) {
          const a = ride({ feel, id, kmh: 28, offset: 0.4, angle: 15, driver: 'stick', phase })
          const b = ride({ feel, id, kmh: 28, offset: 0.4, angle: 15, driver: 'stick', phase, board: true })
          total++
          if (Math.abs(a.b0 - b.b0) < 0.01 && Math.abs(a.maxB - b.maxB) < 0.01 && a.toEnd === b.toEnd && Math.abs(a.side - b.side) < 0.02) same++
          else if (total - same <= 3) out(`differs: ${feel} ${id} phase ${phase}: skis b0 ${f(a.b0)} max ${f(a.maxB)} end ${a.toEnd} side ${f(a.side)} | board b0 ${f(b.b0)} max ${f(b.maxB)} end ${b.toEnd} side ${f(b.side)}`)
        }
    out(`${same}/${total} rides identical between skis and board.`)
  }

  writeFileSync(process.env.OUT ?? '/tmp/rail-feel.md', lines.join('\n') + '\n')
}, 600000)
