import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { canSee, cheerSize } from '../src/app/chairCheer'
import { createCrowd, planCheer, shoutKeys, shoutSamples, woohooKeys, type CheerVoice, type Shout } from '../src/player/sfx/crowd'
import { VOICE_RATE, type Key } from '../src/player/sfx/voice'
import { chairSeats, createLiftView, sampleRide } from '../src/render/scenery/liftView'
import type { Lift } from '../src/world/resort'

const dice = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
}
const air = (points: number, grade: 'perfect' | 'clean' | 'sketchy' | 'crash' = 'clean', airTime = 1) => ({ kind: 'air' as const, grade, points, airTime, railMetres: 0 })

describe('who cheers what', () => {
  it('ignores a hop, whoops at a jump, and saves the whole chair for a big trick', () => {
    expect(cheerSize(air(40, 'clean', 0.55))).toBeNull()
    expect(cheerSize(air(130))).toBe('small')
    expect(cheerSize(air(560))).toBe('medium')
    expect(cheerSize(air(1400, 'perfect', 1.8))).toBe('big')
  })
  it('gives a sketchy landing one whoop at most and a crash out of the air a wince', () => {
    expect(cheerSize(air(700, 'sketchy'))).toBe('small')
    expect(cheerSize(air(0, 'crash', 1.2))).toBe('ooh')
    expect(cheerSize(air(0, 'crash', 0.3))).toBeNull()
  })
  it('cheers a long clean rail, not a slip', () => {
    expect(cheerSize({ kind: 'rail', grade: 'clean', points: 200, airTime: 0, railMetres: 8 })).toBe('small')
    expect(cheerSize({ kind: 'rail', grade: 'sketchy', points: 60, airTime: 0, railMetres: 8 })).toBeNull()
  })
  it('riders face up the line: they see a skier ahead of the chair, not one well behind it', () => {
    expect(canSee({ dx: 0, dz: -40, facingX: 0, facingZ: -1 })).toBe(true)
    expect(canSee({ dx: 6, dz: 5, facingX: 0, facingZ: -1 })).toBe(true)
    expect(canSee({ dx: 0, dz: 40, facingX: 0, facingZ: -1 })).toBe(false)
  })
})

describe('the cheer itself', () => {
  it('uses no more voices than there are riders, and grows with the trick', () => {
    for (let seed = 1; seed < 40; seed++) {
      expect(planCheer('big', 1, dice(seed)).voices).toHaveLength(1)
      expect(planCheer('small', 4, dice(seed)).voices).toHaveLength(1)
      expect(planCheer('medium', 2, dice(seed)).voices).toHaveLength(2)
      expect(planCheer('medium', 4, dice(seed)).voices.length).toBeLessThanOrEqual(3)
      expect(planCheer('big', 2, dice(seed)).voices).toHaveLength(2)
      const big = planCheer('big', 4, dice(seed))
      expect(big.voices).toHaveLength(4)
      expect(big.claps.length).toBeGreaterThanOrEqual(2)
      expect(big.seconds).toBeLessThan(3.6)
      const wince = planCheer('ooh', 3, dice(seed))
      expect(wince.voices.every((v) => v.shout === 'ooh')).toBe(true)
      expect(wince.claps).toHaveLength(0)
    }
  })
  it('starts after a beat, as people do', () => {
    const plan = planCheer('medium', 2, dice(9))
    expect(Math.min(...plan.voices.map((v) => v.delay))).toBeGreaterThan(0.15)
  })

  it('gives the woohoo to the men: a woman\'s came out as a crowing rooster', () => {
    let woohoos = 0
    for (let seed = 1; seed < 200; seed++) {
      for (const size of ['small', 'medium', 'big'] as const) {
        for (const v of planCheer(size, 4, dice(seed)).voices) {
          if (v.shout !== 'woohoo') continue
          woohoos++
          expect(v.tract).toBeLessThan(1.1)
          expect(v.pitch).toBeGreaterThanOrEqual(370)
          expect(v.pitch).toBeLessThanOrEqual(430)
        }
      }
    }
    expect(woohoos).toBeGreaterThan(100)
  })
  it('mixes the shouts up: every kind turns up across a few cheers', () => {
    const seen = new Set<Shout>()
    for (let seed = 1; seed < 60; seed++) for (const v of planCheer('big', 4, dice(seed)).voices) seen.add(v.shout)
    expect([...seen].sort()).toEqual(['whistle', 'woo', 'woohoo', 'yeah', 'yeww'])
  })

  const voice = (shout: Shout, pitch: number, seconds = 0.8): CheerVoice => ({ shout, delay: 0, seconds, pitch, tract: 1, level: 0.6 })
  /** The pitch keys of a shout, in order. */
  const pitches = (keys: readonly Key[]) => keys.filter((k) => k.f0 !== undefined).map((k) => ({ t: k.t, f0: k.f0! }))
  it('a whoop swoops up, holds, and falls away', () => {
    for (let seed = 1; seed < 20; seed++) {
      const f = pitches(shoutKeys(voice('woo', 450), dice(seed)).keys)
      expect(f[0].f0).toBeLessThan(0.6 * 450)
      expect(Math.max(...f.map((k) => k.f0))).toBeGreaterThanOrEqual(450)
      expect(f[f.length - 1].f0).toBeLessThan(0.8 * 450)
    }
  })
  it('a woohoo jumps up after a breath of "h" and never sits on its top note', () => {
    let triples = 0
    for (let seed = 1; seed < 40; seed++) {
      const keys = woohooKeys(400, 0.74, dice(seed))
      const f = pitches(keys)
      const top = f.find((k) => k.f0 >= 400)!
      expect(top.t).toBeGreaterThan(0.24)
      // The "h": voicing drops away just before the jump.
      expect(keys.some((k) => k.av !== undefined && k.av <= 0.05 && k.t < top.t && k.t > top.t - 0.12)).toBe(true)
      // Held flat up there it crows: the top stretch is short and it falls off after.
      const high = f.filter((k) => k.f0 >= 0.95 * 400)
      expect(high[high.length - 1].t - high[0].t).toBeLessThan(0.3)
      expect(f[f.length - 1].f0).toBeLessThan(0.65 * 400)
      expect(keys[keys.length - 1].t).toBeCloseTo(0.74, 5)
      // Silent at both ends, plus one "h" per beat after the first.
      if (keys.filter((k) => k.av !== undefined && k.av <= 0.05).length >= 4) triples++
    }
    // Now and then "woo-hoo-hoo".
    expect(triples).toBeGreaterThan(3)
    expect(triples).toBeLessThan(25)
  })
  it('a yeww slides from "ee" to "oo" as the pitch drops', () => {
    const keys = shoutKeys(voice('yeww', 420, 0.9), dice(3)).keys
    const shapes = keys.filter((k) => k.shape).map((k) => k.shape)
    expect(shapes.indexOf('ee')).toBeGreaterThan(-1)
    expect(shapes.indexOf('ou')).toBeGreaterThan(shapes.indexOf('ee'))
    const f = pitches(keys)
    expect(f[f.length - 1].f0).toBeLessThan(0.6 * 420)
  })
  it('a wince only sinks', () => {
    const f = pitches(shoutKeys(voice('ooh', 220, 1), dice(3)).keys)
    for (let i = 1; i < f.length; i++) expect(f[i].f0).toBeLessThanOrEqual(f[i - 1].f0)
  })
  it('makes every shout finite, under full scale, and silent at both ends', () => {
    for (const shout of ['woo', 'woohoo', 'yeww', 'yeah', 'ooh', 'whistle'] as const) {
      for (const pitch of shout === 'whistle' ? [2300, 3100] : [200, 420, 700]) {
        const v = voice(shout, pitch)
        const samples = shoutSamples(v, dice(pitch))
        expect(samples.length / VOICE_RATE).toBeGreaterThan(0.3)
        expect(samples.length / VOICE_RATE).toBeLessThan(1.2)
        let peak = 0
        for (const x of samples) {
          expect(Number.isFinite(x)).toBe(true)
          peak = Math.max(peak, Math.abs(x))
        }
        expect(peak).toBeGreaterThan(0.3)
        expect(peak).toBeLessThanOrEqual(0.91)
        expect(Math.abs(samples[0])).toBeLessThan(0.05)
        expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.05)
      }
    }
  })
})

describe('riders on the chairs', () => {
  it('leaves most chairs empty, seats people together, and rarely fills a chair', () => {
    let occupied = 0, full = 0, total = 0
    for (let lap = 0; lap < 40; lap++) {
      for (let chair = 0; chair < 79; chair++) {
        const mask = chairSeats(0, chair, lap, 4)
        total++
        if (!mask) continue
        occupied++
        if (mask === 0b1111) full++
        // Taken seats are next to each other, from one end of the bench.
        expect([0b1, 0b11, 0b111, 0b1111, 0b1000, 0b1100, 0b1110]).toContain(mask)
      }
    }
    expect(occupied / total).toBeGreaterThan(0.3)
    expect(occupied / total).toBeLessThan(0.5)
    expect(full / occupied).toBeLessThan(0.15)
    expect(chairSeats(1, 5, 0, 3)).toBeLessThan(8)
  })
  it('changes who is on a chair each trip up', () => {
    const laps = new Set(Array.from({ length: 12 }, (_, lap) => chairSeats(0, 11, lap, 4)))
    expect(laps.size).toBeGreaterThan(1)
  })

  const lift: Lift = {
    id: 'q', name: 'Quickdraw', type: 'chair_lift', seats: 4,
    bottom: [0, 0], top: [0, -600], line: [[0, 0], [0, -600]],
    towers: [[0, -100], [0, -200], [0, -300], [0, -400], [0, -500]],
  } as Lift
  const heightAt = (_x: number, z: number) => -z * 0.3

  it('finds occupied chairs on the way up, follows one, and keeps the player\'s own chair clear', () => {
    const view = createLiftView([lift], heightAt)
    view.update(1)
    const all = view.ridersNear(0, 90, -300, 1000)
    expect(all.length).toBeGreaterThan(3)
    for (const chair of all) {
      expect(chair.riders).toBeGreaterThan(0)
      // Going up: facing the top, on the up side of the line, 6 m or more above the snow.
      expect(chair.facingZ).toBeLessThan(-0.9)
      expect(chair.y - heightAt(chair.x, chair.z)).toBeGreaterThan(1.5)
    }
    const nearest = view.ridersNear(0, 90, -300, 1000)[0]
    const before = new THREE.Vector3(), after = new THREE.Vector3()
    expect(view.chairSeat(nearest.id, before)).toBe(true)
    expect(before.distanceTo(new THREE.Vector3(nearest.x, nearest.y, nearest.z))).toBeLessThan(0.01)
    view.update(2)
    expect(view.chairSeat(nearest.id, after)).toBe(true)
    // Two seconds at 5 m/s up the line.
    expect(before.distanceTo(after)).toBeGreaterThan(8)
    expect(after.z).toBeLessThan(before.z)
    // Ride that chair: nobody shares it.
    const path = view.ride('q')!
    const probe = new THREE.Vector3()
    let s = 0
    while (s < path.total && (sampleRide(path, s, probe), probe.z) > after.z) s += 0.25
    view.update(0, undefined, { liftId: 'q', s })
    expect(view.ridersNear(0, 90, -300, 1000).some((chair) => chair.id === nearest.id)).toBe(false)
    // Long after it has gone over the top, the name no longer points at a chair.
    view.update(0)
    for (let i = 0; i < 200; i++) view.update(2)
    expect(view.chairSeat(nearest.id, after)).toBe(false)
    view.dispose()
  })

  it('adds the whole chair cheering only for a big one on a full chair', () => {
    const random = () => 0.5
    expect(planCheer('big', 4, random).group).toBeDefined()
    expect(planCheer('big', 2, random).group).toBeUndefined()
    expect(planCheer('medium', 4, random).group).toBeUndefined()
    expect(planCheer('ooh', 4, random).group).toBeUndefined()
  })

  it('plays recorded claps in place of the mitten runs, and falls back when none has loaded', () => {
    const plan = planCheer('big', 4, () => 0.5)
    const hands = plan.claps.filter((run) => !run.poles).reduce((n, run) => n + run.count, 0)
    const count = (loaded: boolean) => {
      let bursts = 0
      const asked: string[] = []
      const crowd = createCrowd({
        random: () => 0.5,
        burst: () => void bursts++,
        tone: () => {},
        voice: () => {},
        take: (what) => (asked.push(what), loaded),
      })
      crowd.play(0, plan, {} as AudioNode)
      return { bursts, asked }
    }
    const without = count(false)
    const withTakes = count(true)
    expect(without.asked).toContain('group')
    expect(without.asked).toContain('claps')
    expect(without.bursts).toBeGreaterThanOrEqual(hands * 2)
    expect(withTakes.bursts).toBeLessThan(without.bursts)
    expect(withTakes.asked.filter((what) => what === 'claps')).toHaveLength(1)
  })
})
