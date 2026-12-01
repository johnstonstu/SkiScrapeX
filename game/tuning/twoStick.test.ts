/**
 * Two-stick skis probe, part of `npm run tune` (not CI). Plays the controller the way thumbs
 * would, through the same reader the game uses (player/twoStick.ts), and prints what each
 * technique does to the ride. Numbers to tune are in sim/legs.ts (LEGS) and player/twoStick.ts
 * (FLICK); the research behind them is game/research/two-stick-skiing.md.
 *
 * Tables:
 * - Linked turns on a 20° blue: speed, turn rate, skid and washout for each way of standing
 *   on the skis, against one stick.
 * - Wedge: speed over five seconds on a green and a blue.
 * - Butters: how far the skis swivel, and what scores.
 * - Long butters on a green, a blue and a black: the speed a butter keeps.
 * - Pops: the A button against a flick (ollie, nollie, a let go with no flick).
 * - Butter into a flick: the spin it carries.
 * - Leg poses off a medium kicker: the name, points and landing.
 */
import { it } from 'vitest'
import { FIXED_DT, SURFACES, createSkiState, createSteadySlope, stepSkier, type SkiInput, type SkiState, type SampleTerrain, type SkiEnv } from '../src/sim'
import { createTwoStick, type Sticks } from '../src/player/twoStick'
import { buildParkOverlay, FEATURES, footprintOf, type PlacedFeature } from '../src/world/park'

const deg = (r: number) => (r * 180) / Math.PI
const kmh = (ms: number) => ms * 3.6
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const f = (v: number, d = 1) => v.toFixed(d).padStart(6)

function rider(slope: { sampleTerrain: SampleTerrain }, pitch: number, speedKmh: number, heading = 0): SkiState {
  const s = createSkiState({ x: 3000, z: 200, heading })
  s.y = slope.sampleTerrain(s.x, s.z)!.height
  const v = speedKmh / 3.6
  s.vx = -Math.sin(heading) * Math.cos((pitch * Math.PI) / 180) * v
  s.vz = Math.cos(heading) * Math.cos((pitch * Math.PI) / 180) * v
  s.vy = -Math.sin((pitch * Math.PI) / 180) * v
  s.speed = v
  return s
}

/** Sticks (pad axes, y down) at time t, plus the A button. */
type Thumbs = (t: number, s: SkiState) => { sticks: Sticks; a?: boolean; brake?: number; grab?: boolean }

/** Play thumbs through the real reader at 60 frames a second, two sim steps a frame. */
function play(s: SkiState, thumbs: Thumbs, seconds: number, terrain: SampleTerrain, env: SkiEnv = {}, each?: (t: number, input: SkiInput) => void) {
  const reader = createTwoStick()
  const frame = 1 / 60
  for (let t = 0; t < seconds; t += frame) {
    const hand = thumbs(t, s)
    const read = reader.read(hand.sticks, t)
    const input: SkiInput = {
      steer: read.steer,
      brake: hand.brake ?? 0,
      tuck: read.tuck,
      jump: Boolean(hand.a) || read.jump,
      noPop: read.noPop && !hand.a,
      grab: hand.grab,
      grabKind: hand.grab ? 'mute' : undefined,
      pitch: read.pitch,
      legs: read.legs,
    }
    for (let k = 0; k < 2; k++) {
      stepSkier(s, input, terrain, FIXED_DT, env)
      each?.(t, input)
    }
  }
}

/** One stick, for the baseline: the same steer and nothing else. */
function playOne(s: SkiState, steer: (t: number) => number, seconds: number, terrain: SampleTerrain, each?: (t: number) => void, env: SkiEnv = {}) {
  const frame = 1 / 60
  for (let t = 0; t < seconds; t += frame) {
    const input: SkiInput = { steer: steer(t), brake: 0, tuck: false }
    for (let k = 0; k < 2; k++) {
      stepSkier(s, input, terrain, FIXED_DT, env)
      each?.(t)
    }
  }
}

// Sticks are pad axes: x right +, y DOWN +. `ski(tipL, tipR, foreL, foreR)` takes fore as + tip (up on the stick).
const ski = (tipL: number, tipR: number, foreL = 0, foreR = foreL): Sticks => ({ lx: tipL, ly: -foreL, rx: tipR, ry: -foreR })

it('two-stick skis: linked turns on a blue', () => {
  const pitch = 20
  const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
  const half = 1.1
  const side = (t: number) => (Math.floor(t / half) % 2 === 0 ? 1 : -1)
  const into = (t: number) => (t % half) / half
  const T = 0.7
  const variants: [string, (t: number) => Sticks][] = [
    ['sticks together', (t) => ski(T * side(t), T * side(t))],
    ['tips early, tails late', (t) => { const p = into(t); const fore = p < 0.45 ? 0.65 : p > 0.75 ? -0.5 : 0; return ski(T * side(t), T * side(t), fore) }],
    ['tails early, tips late', (t) => { const p = into(t); const fore = p < 0.45 ? -0.5 : p > 0.6 ? 0.65 : 0; return ski(T * side(t), T * side(t), fore) }],
    ['weight forward', (t) => ski(T * side(t), T * side(t), 0.5)],
    ['weight back', (t) => ski(T * side(t), T * side(t), -0.5)],
    ['outside ski ahead', (t) => { const d = 0.6 * side(t); return ski(T * side(t), T * side(t), d, -d) }],
    ['outside ski behind', (t) => { const d = -0.6 * side(t); return ski(T * side(t), T * side(t), d, -d) }],
    ['stem (outside further)', (t) => { const d = 0.3 * side(t); return ski(T * side(t) + d, T * side(t) - d) }],
    ['inside ski further', (t) => { const d = -0.3 * side(t); return ski(T * side(t) + d, T * side(t) - d) }],
  ]
  const rows: string[] = []
  const measure = (name: string, run: (s: SkiState, each: () => void) => void) => {
    const s = rider(slope, pitch, 40)
    let n = 0, speed = 0, maxSpeed = 0, skid = 0, wash = 0, rate = 0, lastHeading = s.heading, minX = Infinity, maxX = -Infinity
    run(s, () => {
      n += 1
      speed += s.speed
      maxSpeed = Math.max(maxSpeed, s.speed)
      skid += s.skid
      if (s.washout > 0) wash += FIXED_DT
      rate += Math.abs(wrap(s.heading - lastHeading)) / FIXED_DT
      lastHeading = s.heading
      minX = Math.min(minX, s.x)
      maxX = Math.max(maxX, s.x)
    })
    rows.push(`${name.padEnd(24)} ${f(kmh(speed / n))} ${f(kmh(maxSpeed))} ${f(deg(rate / n), 0)} ${f(skid / n, 2)} ${f(wash, 2)} ${f(maxX - minX)}`)
  }
  measure('one stick', (s, each) => playOne(s, (t) => T * side(t), 13.2, slope.sampleTerrain, each))
  for (const [name, sticks] of variants) measure(name, (s, each) => play(s, (t) => ({ sticks: sticks(t) }), 13.2, slope.sampleTerrain, {}, each))
  process.stdout.write(`\nLinked turns, 20° blue from 40 km/h, ${half} s a turn, sticks at ${T} (13 s)\n`)
  process.stdout.write(`${'how'.padEnd(24)} ${'km/h'.padStart(6)} ${'max'.padStart(6)} ${'°/s'.padStart(6)} ${'skid'.padStart(6)} ${'wash s'.padStart(6)} ${'width'.padStart(6)}\n${rows.join('\n')}\n`)
})

it('two-stick skis: hard turns on a black', () => {
  // Full sticks on a steep, fast and on firm snow: where grip runs out and the skis wash out.
  const rows: string[] = []
  for (const [label, pitch, start, snow] of [['28° groomed, 60 km/h', 28, 60, SURFACES.groomed], ['30° ice, 60 km/h', 30, 60, SURFACES.ice]] as const) {
    const env: SkiEnv = { sampleSurface: () => snow }
    const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
    const half = 1.0
    const side = (t: number) => (Math.floor(t / half) % 2 === 0 ? 1 : -1)
    const into = (t: number) => (t % half) / half
    const variants: [string, ((t: number) => Sticks) | null][] = [
      ['one stick', null],
      ['sticks together', (t) => ski(side(t), side(t))],
      ['tips early, tails late', (t) => { const p = into(t); return ski(side(t), side(t), p < 0.45 ? 0.65 : p > 0.75 ? -0.5 : 0) }],
      ['outside ski ahead', (t) => ski(side(t), side(t), 0.6 * side(t), -0.6 * side(t))],
      ['timing and outside ahead', (t) => { const p = into(t); const fore = p < 0.45 ? 0.65 : p > 0.75 ? -0.5 : 0; const d = 0.35 * side(t); return ski(side(t), side(t), fore + d, fore - d) }],
      ['inside ski further', (t) => (side(t) > 0 ? ski(0.6, 1) : ski(-1, -0.6))],
      ['tails early, tips late', (t) => { const p = into(t); return ski(side(t), side(t), p < 0.45 ? -0.5 : p > 0.6 ? 0.65 : 0) }],
    ]
    for (const [name, sticks] of variants) {
      const s = rider(slope, pitch, start)
      let n = 0, speed = 0, skid = 0, wash = 0, crashes = 0, wasCrashed = false
      const each = () => {
        n += 1
        speed += s.speed
        skid += s.skid
        if (s.washout > 0) wash += FIXED_DT
        if (s.crashed > 0 && !wasCrashed) crashes += 1
        wasCrashed = s.crashed > 0
      }
      if (sticks) play(s, (t) => ({ sticks: sticks(t) }), 10, slope.sampleTerrain, env, each)
      else playOne(s, (t) => side(t), 10, slope.sampleTerrain, each, env)
      rows.push(`${label.padEnd(24)} ${name.padEnd(26)} ${f(kmh(speed / n))} ${f(skid / n, 2)} ${f(wash, 2)} ${f(crashes, 0)}`)
    }
  }
  process.stdout.write(`\nHard turns, full sticks, ${'1.0'} s a turn (10 s)\n${''.padEnd(24)} ${'how'.padEnd(26)} ${'km/h'.padStart(6)} ${'skid'.padStart(6)} ${'wash s'.padStart(6)} ${'falls'.padStart(6)}\n${rows.join('\n')}\n`)
})

it('two-stick skis: wedge', () => {
  const rows: string[] = []
  for (const pitch of [6, 10, 15, 20]) {
    const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
    for (const [name, sticks] of [['full wedge', ski(1, -1)], ['half wedge', ski(0.55, -0.55)], ['RB brake', ski(0, 0)]] as const) {
      const s = rider(slope, pitch, 20)
      const speeds: number[] = []
      play(s, (t) => {
        if (Math.round(t * 60) % 60 === 0) speeds.push(kmh(s.speed))
        return { sticks, brake: name === 'RB brake' ? 1 : 0 }
      }, 5.01, slope.sampleTerrain)
      speeds.push(kmh(s.speed))
      rows.push(`${String(pitch).padStart(3)}°  ${name.padEnd(11)} ${speeds.map((v) => f(v)).join('')}`)
    }
  }
  process.stdout.write(`\nWedge from 20 km/h: speed each second (km/h)\n${rows.join('\n')}\n`)
})

it('two-stick skis: butters', () => {
  const pitch = 8
  const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
  const rows: string[] = []
  for (const speed of [8, 15, 25, 32]) {
    for (const end of [1, -1]) {
      for (const hold of [0.6, 1.2]) {
        const s = rider(slope, pitch, speed)
        let turned = 0, last = s.heading, lastTrick = ''
        play(s, (t) => {
          const fore = t < 2 + hold ? 0.85 * end : 0
          const tip = t >= 0.5 && t < 0.5 + hold ? 1 : 0
          return { sticks: ski(tip, tip, fore) }
        }, 4, slope.sampleTerrain, {}, () => {
          turned += wrap(s.heading - last)
          last = s.heading
          if (s.trick) lastTrick = `${s.trick.name} (${s.trick.points})`
        })
        rows.push(`${f(speed, 0)} km/h ${end > 0 ? 'nose' : 'tail'} ${hold.toFixed(1)} s  swivel ${f(deg(turned), 0)}°  switch ${s.ridingSwitch ? 'yes' : 'no '}  ${f(kmh(s.speed))} km/h  ${lastTrick}`)
      }
    }
  }
  process.stdout.write(`\nButters on an 8° slope: press 0.5 s, then full sideways (km/h at the start, then at the end)\n${rows.join('\n')}\n`)
})

it('two-stick skis: long butters', () => {
  const rows: string[] = []
  for (const pitch of [8, 15, 22]) {
    const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
    for (const hold of [1.5, 3]) {
      const s = rider(slope, pitch, 20)
      let turned = 0, last = s.heading, top = 0, during = 0, lastTrick = ''
      play(s, (t) => {
        const fore = t < hold + 0.6 ? 0.85 : 0
        const tip = t >= 0.5 && t < 0.5 + hold ? 1 : 0
        return { sticks: ski(tip, tip, fore) }
      }, hold + 1.6, slope.sampleTerrain, {}, (t) => {
        turned += wrap(s.heading - last)
        last = s.heading
        top = Math.max(top, s.speed)
        if (t < 0.5 + hold) during = s.speed
        if (s.trick) lastTrick = `${s.trick.name} (${s.trick.points})`
      })
      rows.push(`${f(pitch, 0)}° ${hold.toFixed(1)} s  swivel ${f(deg(turned), 0)}°  as it stops ${f(kmh(during))}  top ${f(kmh(top))}  end ${f(kmh(s.speed))} km/h  ${lastTrick}`)
    }
  }
  process.stdout.write(`\nLong butters from 20 km/h: nose press 0.5 s, then full sideways (the end is a second after)\n${rows.join('\n')}\n`)
})

it('two-stick skis: pops', () => {
  const pitch = 12
  const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
  const ways: [string, Thumbs][] = [
    ['A button, 0.3 s', (t) => ({ sticks: ski(0, 0), a: t >= 0.5 && t < 0.8 })],
    ['flick ollie (0.08 s)', (t) => ({ sticks: ski(0, 0, t >= 0.5 && t < 0.8 ? -0.95 : t >= 0.8 && t < 0.88 ? (t - 0.8) / 0.08 * 1.6 - 0.95 : t >= 0.88 && t < 1.0 ? 0.65 : 0) })],
    ['flick nollie (0.08 s)', (t) => ({ sticks: ski(0, 0, t >= 0.5 && t < 0.8 ? 0.95 : t >= 0.8 && t < 0.88 ? 0.95 - (t - 0.8) / 0.08 * 1.6 : t >= 0.88 && t < 1.0 ? -0.65 : 0) })],
    ['slow rise (0.5 s)', (t) => ({ sticks: ski(0, 0, t >= 0.5 && t < 0.8 ? -0.95 : t >= 0.8 && t < 1.3 ? (t - 0.8) / 0.5 * 1.6 - 0.95 : t >= 1.3 && t < 1.4 ? 0.65 : 0) })],
    ['tails let go (thumb off)', (t) => ({ sticks: ski(0, 0, t >= 0.5 && t < 0.8 ? -0.95 : 0) })],
    ['tuck then let go', (t) => ({ sticks: ski(0, 0, t >= 0.2 && t < 1.2 ? 0.95 : 0) })],
  ]
  const rows: string[] = []
  for (const [name, thumbs] of ways) {
    const s = rider(slope, pitch, 30)
    let air = 0, name2 = ''
    play(s, thumbs, 3, slope.sampleTerrain, {}, () => {
      if (!s.grounded) air += FIXED_DT
      if (s.trick) name2 = s.trick.name
    })
    rows.push(`${name.padEnd(26)} air ${f(air, 2)} s  ${name2}`)
  }
  process.stdout.write(`\nPops at 30 km/h on a 12° slope\n${rows.join('\n')}\n`)
})

it('two-stick skis: butter into a flick', () => {
  const pitch = 8
  const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
  const rows: string[] = []
  for (const diagonal of [true, false]) {
    for (const swivel of [0.25, 0.45, 0.7]) {
      const s = rider(slope, pitch, 22)
      let spin = 0, air = 0
      const names: string[] = []
      // Tail press, swivel with both sticks sideways, then flick up out of it: still sideways
      // (diagonal) or with the sticks back in the middle first (straight).
      play(s, (t) => {
        const start = 0.5, flick = start + 0.4 + swivel
        const side = t >= start + 0.4 ? 1 : 0
        if (t < start) return { sticks: ski(0, 0) }
        if (t < flick) return { sticks: ski(side, side, -0.9) }
        const keep = diagonal ? 0.9 : 0
        if (t < flick + 0.06) return { sticks: ski(keep, keep, -0.9 + ((t - flick) / 0.06) * 1.6) }
        if (t < flick + 0.15) return { sticks: ski(keep, keep, 0.7) }
        return { sticks: ski(0, 0) }
      }, 3.5, slope.sampleTerrain, {}, () => {
        if (s.air) spin = s.air.spin
        if (!s.grounded) air += FIXED_DT
        if (s.trick && names[names.length - 1] !== `${s.trick.name} (${s.trick.grade}, ${s.trick.points})`) names.push(`${s.trick.name} (${s.trick.grade}, ${s.trick.points})`)
      })
      rows.push(`${diagonal ? 'diagonal' : 'straight'} flick, swivel ${swivel.toFixed(2)} s  air ${f(air, 2)} s  spin ${f(deg(spin), 0)}°  ${names.join(' then ')}`)
    }
  }
  process.stdout.write(`\nTail butter into an ollie flick at 22 km/h\n${rows.join('\n')}\n`)
})

it('two-stick skis: leg poses off a medium kicker', () => {
  const slope = createSteadySlope(10, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const spec = FEATURES.kickerM
  const placed: PlacedFeature = { spec, x: 200, z: 200, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 6 }
  const park = buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const poses: [string, Sticks, number][] = [
    ['straight air', ski(0, 0), 0],
    ['Iron Cross, let go early', ski(1, -1), 0.35],
    ['Iron Cross, held to the snow', ski(1, -1), 9],
    ['Spread Eagle', ski(-1, 1), 0.35],
    ['Daffy', ski(0, 0, 1, -1), 0.35],
    ['spin right, let go (momentum)', ski(1, 1), 0.25],
  ]
  const rows: string[] = []
  for (const [name, sticks, hold] of poses) {
    const s = createSkiState({ x: 200, z: 150, heading: 0 })
    s.y = park.sampleTerrain(200, 150)!.height
    s.vz = 12
    s.speed = 12
    let air = 0, trick = '', spin = 0
    play(s, () => ({ sticks: !s.grounded && air < hold ? sticks : ski(0, 0) }), 6, park.sampleTerrain, { rails: park.rails }, () => {
      if (!s.grounded) air += FIXED_DT
      if (s.air) spin = s.air.spin
      if (s.trick && !trick) trick = `${s.trick.name}, ${s.trick.grade}, ${s.trick.points} pts`
    })
    rows.push(`${name.padEnd(30)} air ${f(air, 2)} s  spin ${f(deg(spin), 0)}°  ${trick}`)
  }
  process.stdout.write(`\nLeg poses off a medium kicker at 43 km/h\n${rows.join('\n')}\n`)
})
