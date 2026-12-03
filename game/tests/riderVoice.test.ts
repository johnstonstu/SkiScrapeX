import { describe, expect, it } from 'vitest'
import { createRiderDirector, RIDER_LEVEL, RIDER_RULES, RIDER_VOICE, riderKeys, type RiderCue, type RiderFrame, type RiderSound } from '../src/player/sfx/riderVoice'
import { speak, VOICE_RATE, whistle, type Utterance } from '../src/player/sfx/voice'
import type { SfxRide } from '../src/player/sfx/mix'

const dice = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
}

/** Strength of the `hz` component over `samples` (Goertzel). */
function strength(samples: Float32Array, hz: number, rate = VOICE_RATE) {
  const w = (2 * Math.PI * hz) / rate
  const c = 2 * Math.cos(w)
  let s1 = 0, s2 = 0
  for (const x of samples) {
    const s0 = x + c * s1 - s2
    s2 = s1
    s1 = s0
  }
  return Math.sqrt(s1 * s1 + s2 * s2 - c * s1 * s2) / samples.length
}

describe('the voice', () => {
  it('makes the same sound from the same dice', () => {
    const u = riderKeys('yeah', RIDER_VOICE, dice(4))
    expect(Array.from(speak(u, dice(9)))).toEqual(Array.from(speak(u, dice(9))))
  })
  it('keeps the overtones in a high shout, so it does not turn into a whistle or an owl', () => {
    for (const [f0, tract] of [[420, 1], [650, 1.16], [760, 1.16]]) {
      const u: Utterance = { keys: [{ t: 0, f0, av: 0, shape: 'ou', oq: 0.32 }, { t: 0.05, av: 0.9 }, { t: 0.55, av: 0.9 }, { t: 0.6, av: 0 }], tract, jitter: 0, shimmer: 0, drift: 0 }
      const mid = speak(u, dice(1)).subarray(Math.round(0.15 * VOICE_RATE), Math.round(0.45 * VOICE_RATE))
      expect(strength(mid, 2 * f0) / strength(mid, f0)).toBeGreaterThan(0.25)
    }
  })
  it('whistles at the pitch it is given', () => {
    const samples = whistle([{ t: 0, hz: 2500, amp: 0 }, { t: 0.05, amp: 1 }, { t: 0.45, amp: 1 }, { t: 0.5, amp: 0 }], dice(2))
    const mid = samples.subarray(Math.round(0.1 * VOICE_RATE), Math.round(0.4 * VOICE_RATE))
    let crossings = 0
    for (let i = 1; i < mid.length; i++) if (mid[i - 1] < 0 !== mid[i] < 0) crossings++
    const hz = crossings / 2 / (mid.length / VOICE_RATE)
    expect(hz).toBeGreaterThan(2400)
    expect(hz).toBeLessThan(2600)
  })
})

describe('rider sounds', () => {
  const sounds = Object.keys(RIDER_LEVEL) as RiderSound[]
  it('are each short, finite, under full scale and quiet at both ends', () => {
    for (const sound of sounds) {
      for (let seed = 1; seed < 4; seed++) {
        const samples = speak(riderKeys(sound, RIDER_VOICE, dice(seed)), dice(seed + 10))
        const seconds = samples.length / VOICE_RATE
        expect(seconds, sound).toBeGreaterThan(0.15)
        expect(seconds, sound).toBeLessThan(1.5)
        // One expect per sound, not per sample: tens of thousands of expect calls
        // pushed this test past the 5 s timeout on the deploy runner.
        let peak = 0
        let finite = true
        for (const x of samples) {
          if (!Number.isFinite(x)) finite = false
          peak = Math.max(peak, Math.abs(x))
        }
        expect(finite, sound).toBe(true)
        expect(peak, sound).toBeGreaterThan(0.3)
        expect(peak, sound).toBeLessThanOrEqual(0.91)
        expect(Math.abs(samples[0]), sound).toBeLessThan(0.05)
        expect(Math.abs(samples[samples.length - 1]), sound).toBeLessThan(0.05)
      }
    }
  })
  it('vary a little each time', () => {
    const a = riderKeys('oof', RIDER_VOICE, dice(1))
    const b = riderKeys('oof', RIDER_VOICE, dice(2))
    expect(a.keys[a.keys.length - 1].t).not.toBe(b.keys[b.keys.length - 1].t)
  })
})

type Skier = RiderFrame['skier']
const skiing: Skier = { speed: 15, grounded: true, mode: 'carving', carveLoad: 1.4, crashed: 0, rail: null } as Skier
const standing: Skier = { speed: 0, grounded: true, mode: 'still', carveLoad: 1, crashed: 0, rail: null } as Skier
const lying: Skier = { speed: 0, grounded: true, mode: 'still', carveLoad: 1, crashed: 1, rail: null } as Skier

interface Heard { t: number; cue: RiderCue }

/** Run the director at 60 Hz from `from` to `to`; `frame` fills in each frame. */
function run(director: ReturnType<typeof createRiderDirector>, from: number, to: number, frame: (t: number) => Partial<RiderFrame>): Heard[] {
  const heard: Heard[] = []
  for (let i = Math.round(from * 60); i < Math.round(to * 60); i++) {
    const t = i / 60
    const cues = director.step({ t, skier: skiing, ride: null, fell: null, landed: null, ...frame(t) })
    for (const cue of cues) heard.push({ t, cue })
  }
  return heard
}
const at = (when: number, t: number) => Math.abs(t - when) < 1 / 120
const big = { kind: 'air' as const, grade: 'clean', points: 1200, airTime: 1.6, efh: 2 }
const names = (heard: Heard[]) => heard.map((h) => h.cue.sound)

describe('when the rider speaks', () => {
  it('says nothing while just skiing along', () => {
    expect(run(createRiderDirector(dice(1)), 0, 90, () => ({}))).toHaveLength(0)
  })
  it('loses their breath at once in a fall, and may groan lying there after a hard one', () => {
    const director = createRiderDirector(dice(3))
    director.always(true)
    const heard = run(director, 0, 6, (t) => (t < 1 ? {} : { skier: lying, fell: at(1, t) ? 16 : null }))
    expect(heard).toHaveLength(2)
    expect(['oof', 'ugh']).toContain(heard[0].cue.sound)
    expect(heard[0].cue.delay).toBeLessThan(0.1)
    expect(['groan', 'ow']).toContain(heard[1].cue.sound)
    expect(heard[1].cue.delay).toBeGreaterThan(0.9)
    // A soft fall is only the first sound.
    const soft = createRiderDirector(dice(3))
    soft.always(true)
    const once = run(soft, 0, 6, (t) => (t < 1 ? {} : { skier: lying, fell: at(1, t) ? 6 : null }))
    expect(names(once).filter((s) => s === 'groan' || s === 'ow')).toHaveLength(0)
    expect(['oof', 'ugh', 'agh']).toContain(once[0].cue.sound)
  })
  it('sometimes says "hup" getting up', () => {
    const director = createRiderDirector(dice(5))
    director.always(true)
    const heard = run(director, 0, 8, (t) => (t < 1 ? {} : t < 4 ? { skier: lying, fell: at(1, t) ? 8 : null } : { skier: standing }))
    expect(names(heard)).toContain('hup')
  })
  it('shouts after a big stomp, but not after a small jump, and not again straight away', () => {
    const director = createRiderDirector(dice(7))
    director.always(true)
    const heard = run(director, 0, 30, (t) => ({
      landed: at(1, t) ? { ...big, points: 150, airTime: 0.7 } : at(3, t) || at(6, t) || at(3 + RIDER_RULES.stompCooldown + 1, t) ? big : null,
    }))
    expect(heard.map((h) => h.t)).toEqual([3, 3 + RIDER_RULES.stompCooldown + 1])
    for (const h of heard) {
      expect(['yeah', 'woo', 'woohoo', 'laugh', 'yes']).toContain(h.cue.sound)
      expect(h.cue.delay).toBeGreaterThan(0.2)
    }
    expect(heard[0].cue.sound).not.toBe(heard[1].cue.sound)
  })
  it('does not shout every time, and less when the chair is already cheering', () => {
    let alone = 0, cheered = 0
    for (let seed = 1; seed <= 300; seed++) {
      // Seeds spread out: the first draw of neighbouring small seeds is nearly the same number.
      const spread = Math.imul(seed, 0x9e3779b1)
      alone += run(createRiderDirector(dice(spread)), 0, 2, (t) => ({ landed: at(1, t) ? big : null })).length
      cheered += run(createRiderDirector(dice(spread)), 0, 2, (t) => ({ landed: at(1, t) ? big : null, crowd: true })).length
    }
    expect(alone / 300).toBeGreaterThan(0.6)
    expect(alone / 300).toBeLessThan(0.8)
    expect(cheered / 300).toBeGreaterThan(0.25)
    expect(cheered / 300).toBeLessThan(0.45)
  })
  it('says "whoa" on a sketchy landing from a height', () => {
    const director = createRiderDirector(dice(11))
    director.always(true)
    const heard = run(director, 0, 3, (t) => ({ landed: at(1, t) ? { ...big, grade: 'sketchy', efh: 1.6 } : null }))
    expect(heard).toHaveLength(1)
    expect(['whoa', 'agh']).toContain(heard[0].cue.sound)
  })
  it('stopped after a hard run: breathes hard, in then out, before the odd small noise', () => {
    const director = createRiderDirector(dice(13))
    director.exert(1)
    const heard = run(director, 0, 120, () => ({ skier: standing }))
    const breaths = heard.filter((h) => h.cue.sound === 'breathIn' || h.cue.sound === 'breathOut')
    expect(breaths.length).toBeGreaterThanOrEqual(6)
    breaths.forEach((h, i) => expect(h.cue.sound).toBe(i % 2 ? 'breathOut' : 'breathIn'))
    const idle = heard.filter((h) => !breaths.includes(h))
    expect(idle.length).toBeGreaterThan(0)
    expect(idle.length).toBeLessThanOrEqual(RIDER_RULES.idlePerStop)
    expect(idle[0].t).toBeGreaterThan(breaths[breaths.length - 1].t)
    for (const h of idle) expect(['sniff', 'sigh', 'phew']).toContain(h.cue.sound)
    for (let i = 1; i < idle.length; i++) expect(idle[i].cue.sound).not.toBe(idle[i - 1].cue.sound)
    // One at a time: each starts after the last has finished.
    for (let i = 1; i < heard.length; i++) {
      const last = heard[i - 1]
      const end = last.t + last.cue.delay + last.cue.utterance.keys[last.cue.utterance.keys.length - 1].t
      expect(heard[i].t + heard[i].cue.delay).toBeGreaterThan(end)
    }
  })
  it('stopped fresh: no hard breathing, and a while before the first small noise', () => {
    const heard = run(createRiderDirector(dice(17)), 0, 60, () => ({ skier: standing }))
    expect(names(heard).some((s) => s === 'breathIn' || s === 'breathOut')).toBe(false)
    expect(heard[0].t).toBeGreaterThanOrEqual(RIDER_RULES.idleFirst[0])
  })
  it('on a chair: a few small noises a ride, none while getting off', () => {
    const ride = (s: number, unloading = false): SfxRide => ({ aerial: true, s, total: 1200, speed: 5, towers: [], unloading })
    for (let seed = 1; seed < 20; seed++) {
      const director = createRiderDirector(dice(seed))
      const heard = run(director, 0, 240, (t) => ({ skier: standing, ride: t < 235 ? ride(t * 5) : ride(1175, true) }))
      expect(heard.length).toBeLessThanOrEqual(RIDER_RULES.liftPerRide)
      for (const h of heard) expect(h.t).toBeLessThan(235)
      for (const h of heard) expect(['sigh', 'phew', 'sniff', 'breathOut']).toContain(h.cue.sound)
    }
  })
  it('the arrival shot near the top of a lift is not someone sitting down: no sigh straight away', () => {
    const director = createRiderDirector(dice(19))
    director.exert(1)
    director.always(true)
    // The game opens 5.6 s from the top of Quickdraw.
    const heard = run(director, 0, 5.5, (t) => ({ skier: standing, ride: { aerial: true, s: 1172 + t * 5, total: 1200, speed: 5, towers: [], unloading: false } }))
    expect(heard).toHaveLength(0)
  })
})
