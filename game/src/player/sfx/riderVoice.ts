import { SHAPES, type Key, type Shape, type Utterance } from './voice'
import { shoutKeys, woohooKeys } from './crowd'
import type { SfxRide, SfxSkier } from './mix'

/**
 * The rider's own voice: the "oof" of a fall and the groan after a bad one, a
 * "whoa" on a landing that nearly went wrong, a shout or a laugh after
 * stomping something big, breathing hard at the bottom of a long run, and the
 * small noises of someone standing about or riding a chair (a sniff, a sigh,
 * a "phew").
 *
 * Two halves, both plain numbers: `riderKeys` writes each sound for
 * `voice.ts`, and `createRiderDirector` decides when the rider makes one. The
 * director is deliberately sparing: one sound at a time, cooldowns on each
 * kind, chances below one, never the same sound twice running, so the voice
 * stays a detail and does not become a catchphrase.
 */

export type RiderSound =
  | 'oof' | 'ugh' | 'agh' | 'groan' | 'ow' | 'whoa' | 'hup'
  | 'yeah' | 'woo' | 'woohoo' | 'laugh' | 'yes'
  | 'breathIn' | 'breathOut' | 'sniff' | 'sigh' | 'phew'

/** Who the rider is, as a voice: speaking pitch (Hz) and size of the throat (1 a man). */
export interface RiderVoiceSpec {
  pitch: number
  tract: number
}

export const RIDER_VOICE: RiderVoiceSpec = { pitch: 116, tract: 1 }

const ringing = (shape: Shape): Shape => ({ f: shape.f, b: [shape.b[0], shape.b[1] * 0.8, 70, 110, 200] })
/** Air through the nose: soft, wide resonances. */
const NOSE: Shape = { f: [500, 1500, 2600, 3600, 4600], b: [300, 400, 450, 550, 700] }

/** The keys of one rider sound. Each call varies it a little. */
export function riderKeys(sound: RiderSound, voice: RiderVoiceSpec, random: () => number): Utterance {
  const between = (a: number, b: number) => a + (b - a) * random()
  const B = voice.pitch * between(0.95, 1.06)
  const tract = voice.tract
  let keys: Key[]
  let jitter = 0.012
  let shimmer = 0.08
  switch (sound) {
    case 'oof': {
      // Air knocked out: a hard glottal start, a short rounded vowel, the lips closing on an "f".
      const d = between(0.22, 0.3)
      keys = [
        { t: 0, f0: 1.55 * B, av: 0, ah: 0.5, shape: 'uh', oq: 0.38, creak: 0.45 },
        { t: 0.012, av: 0.95, ah: 0.45 },
        { t: 0.06, shape: 'ou', f0: 1.4 * B, creak: 0.12, av: 0.85 },
        { t: 0.5 * d, shape: 'oo', f0: 1.12 * B, av: 0.45, ah: 0.55, af: 0.12, fric: 1500 },
        { t: 0.8 * d, av: 0, ah: 0.25, af: 0.3 },
        { t: d, ah: 0, af: 0 },
      ]
      jitter = 0.02
      break
    }
    case 'ugh': {
      // A grunt from the chest: "uh" dropping into fry, cut off at the throat.
      const d = between(0.2, 0.3)
      keys = [
        { t: 0, f0: 1.3 * B, av: 0, ah: 0.3, shape: 'uh', oq: 0.4, creak: 0.5 },
        { t: 0.015, av: 0.95 },
        { t: 0.06, f0: 1.2 * B, creak: 0.3 },
        { t: 0.75 * d, f0: 0.85 * B, av: 0.7, creak: 0.7, ah: 0.2 },
        { t: d - 0.02, av: 0.15, ah: 0.25 },
        { t: d, av: 0, ah: 0 },
      ]
      jitter = 0.025
      shimmer = 0.12
      break
    }
    case 'agh': {
      // Caught by surprise: a short, high "ah!" that drops away.
      keys = [
        { t: 0, f0: 2.2 * B, av: 0, ah: 0.4, shape: 'ah', oq: 0.38, creak: 0.4 },
        { t: 0.012, av: 0.95 },
        { t: 0.05, f0: 2.4 * B, creak: 0.1 },
        { t: 0.14, f0: 1.6 * B, av: 0.6, shape: 'uh' },
        { t: 0.2, av: 0, ah: 0.2, creak: 0.6 },
        { t: 0.24, ah: 0 },
      ]
      jitter = 0.02
      break
    }
    case 'groan': {
      // Lying in the snow after a bad one: a long "ohh" sinking into fry.
      const d = between(0.75, 1.05)
      keys = [
        { t: 0, f0: 1.35 * B, av: 0, ah: 0.35, shape: 'oh', oq: 0.6, tilt: 0.25 },
        { t: 0.07, av: 0.7, ah: 0.25 },
        { t: 0.35 * d, f0: 1.15 * B, shape: 'ou' },
        { t: 0.75 * d, f0: 0.9 * B, av: 0.55, creak: 0.35 },
        { t: d - 0.08, f0: 0.75 * B, av: 0.3, creak: 0.7, ah: 0.3 },
        { t: d, av: 0, ah: 0, creak: 0.7 },
      ]
      jitter = 0.018
      shimmer = 0.1
      break
    }
    case 'ow': {
      // "Ow": open "ah" closing to "oo", up and then straight down.
      const d = between(0.3, 0.4)
      keys = [
        { t: 0, f0: 1.8 * B, av: 0, ah: 0.3, shape: 'ah', oq: 0.42, creak: 0.3 },
        { t: 0.02, av: 0.95 },
        { t: 0.07, f0: 2.1 * B, creak: 0.05 },
        { t: 0.55 * d, shape: 'ou', f0: 1.6 * B, av: 0.8 },
        { t: d - 0.04, f0: 1.2 * B, av: 0.3, ah: 0.3, creak: 0.3 },
        { t: d, av: 0, ah: 0 },
      ]
      jitter = 0.018
      break
    }
    case 'whoa': {
      // Caught out on a landing: "whoa", up and over.
      const d = between(0.38, 0.5)
      keys = [
        { t: 0, f0: 1.5 * B, av: 0, ah: 0.3, shape: 'w', oq: 0.45 },
        { t: 0.03, av: 0.85 },
        { t: 0.12, f0: 2.05 * B, shape: 'oh', oq: 0.4 },
        { t: 0.65 * d, f0: 1.85 * B, shape: 'ou', av: 0.8 },
        { t: d - 0.05, f0: 1.4 * B, av: 0.35, ah: 0.3 },
        { t: d, av: 0, ah: 0 },
      ]
      jitter = 0.016
      break
    }
    case 'hup': {
      // Effort, getting up: a breath of "h", a short "uh", the lips shutting on it.
      keys = [
        { t: 0, f0: 1.45 * B, av: 0, ah: 0, shape: 'uh', oq: 0.5 },
        { t: 0.02, ah: 0.55 },
        { t: 0.06, av: 0.85, ah: 0.25 },
        { t: 0.13, f0: 1.35 * B, av: 0.8, shape: 'uh' },
        { t: 0.15, av: 0, ah: 0, shape: 'w' },
        { t: 0.2 },
      ]
      jitter = 0.016
      break
    }
    case 'yeah': {
      // A big "YEAH!" from the chest, gravel in it.
      const d = between(0.42, 0.55)
      const P = between(2.1, 2.5) * B
      keys = [
        { t: 0, f0: 0.82 * P, av: 0, shape: 'y', oq: 0.42, creak: 0.3 },
        { t: 0.025, av: 0.95 },
        { t: 0.11, shape: ringing(SHAPES.ae), f0: P, oq: 0.34, creak: 0.15 },
        { t: 0.6 * d, f0: 0.92 * P, av: 0.9 },
        { t: d - 0.06, f0: 0.66 * P, av: 0.4, ah: 0.35, creak: 0.45 },
        { t: d, av: 0, ah: 0 },
      ]
      jitter = 0.022
      shimmer = 0.1
      break
    }
    case 'woo': {
      // The same whoop the chair riders make.
      const u = shoutKeys({ shout: 'woo', delay: 0, seconds: between(0.5, 0.7), pitch: between(3.3, 3.9) * B, tract, level: 1 }, random)
      keys = [...u.keys]
      jitter = u.jitter ?? jitter
      shimmer = u.shimmer ?? shimmer
      break
    }
    case 'woohoo':
      keys = woohooKeys(between(3.25, 3.6) * B, between(0.68, 0.8), random)
      jitter = 0.02
      shimmer = 0.1
      break
    case 'laugh': {
      // "Ha-ha-ha": breathy pulses, each a puff of "h" into an "ah", falling a little.
      const pulses = 3 + Math.floor(random() * 2)
      const gap = between(0.16, 0.2)
      const P = between(1.7, 2.0) * B
      keys = [{ t: 0, f0: P, av: 0, ah: 0, shape: 'ah', oq: 0.55, tilt: 0.1 }]
      for (let i = 0; i < pulses; i++) {
        const at = i * gap
        const hz = P * (1 - i * 0.05)
        keys.push(
          { t: at + 0.005, ah: 0.55, av: 0 },
          { t: at + 0.035, av: 0.85, ah: 0.35, f0: hz * 1.04 },
          { t: at + 0.09, av: 0.6, f0: hz * 0.97 },
          { t: at + gap * 0.82, av: 0, ah: 0.08 },
        )
      }
      const end = pulses * gap
      keys.push({ t: end + 0.05, ah: 0, av: 0 })
      jitter = 0.02
      shimmer = 0.12
      break
    }
    case 'yes': {
      // "Yesss!": a glide into "eh", pushed up, held out on the "s".
      const P = between(1.9, 2.3) * B
      keys = [
        { t: 0, f0: 0.85 * P, av: 0, shape: 'y', oq: 0.42, creak: 0.25 },
        { t: 0.025, av: 0.95 },
        { t: 0.1, shape: ringing(SHAPES.eh), f0: P, creak: 0.05 },
        { t: 0.24, f0: 0.82 * P, av: 0.85, af: 0 },
        { t: 0.29, av: 0, af: 0.9, fric: 5600, ah: 0.1 },
        { t: 0.42, af: 0.7 },
        { t: 0.5, af: 0, ah: 0 },
      ]
      jitter = 0.018
      break
    }
    case 'breathIn': {
      // Through the mouth, pulled in hard: air hissing past the tongue, rising, then cut off.
      const d = between(0.45, 0.58)
      keys = [
        { t: 0, ah: 0, shape: 'ah', af: 0, fric: 2400 },
        { t: 0.62 * d, ah: 0.5, af: 0.1, shape: 'uh' },
        { t: d - 0.06, ah: 0.65, af: 0.15, shape: 'schwa' },
        { t: d, ah: 0, af: 0 },
      ]
      break
    }
    case 'breathOut': {
      // Out through an open mouth, with a touch of voice at the start when blowing hard.
      const d = between(0.5, 0.75)
      keys = [
        { t: 0, f0: 1.05 * B, av: 0, ah: 0, shape: 'ah', oq: 0.75, tilt: 0.5 },
        { t: 0.05, ah: 0.6, av: 0.12 },
        { t: 0.16, av: 0, shape: 'uh' },
        { t: 0.7 * d, ah: 0.25, shape: 'schwa' },
        { t: d, ah: 0 },
      ]
      break
    }
    case 'sniff': {
      // Cold nose: a pull of air through the nose, then let out through the mouth. (A sniff on
      // its own is so short and plain a noise that it reads as a whoosh, not a person.)
      const pull = between(0.3, 0.38)
      keys = [
        { t: 0, ah: 0, af: 0, fric: 2800, shape: NOSE },
        { t: 0.08, ah: 0.7, af: 0.2 },
        { t: pull - 0.06, ah: 0.5, af: 0.15 },
        { t: pull, ah: 0, af: 0 },
        { t: pull + between(0.1, 0.18), ah: 0, shape: 'ah' },
        { t: pull + 0.25, ah: 0.32 },
        { t: pull + 0.6, ah: 0 },
      ]
      break
    }
    case 'sigh': {
      // In, a beat, then a long "haah" let go and falling.
      const out = between(0.7, 0.95)
      keys = [
        { t: 0, ah: 0, shape: 'ah', af: 0, fric: 2400, f0: 1.25 * B, oq: 0.75, tilt: 0.45 },
        { t: 0.28, ah: 0.4, af: 0.06 },
        { t: 0.36, ah: 0, af: 0 },
        { t: 0.44, ah: 0.5, av: 0.3 },
        { t: 0.44 + out * 0.4, f0: 1.0 * B, av: 0.2, ah: 0.4, shape: 'uh' },
        { t: 0.44 + out * 0.85, f0: 0.85 * B, av: 0, ah: 0.18, shape: 'schwa' },
        { t: 0.44 + out, ah: 0 },
      ]
      jitter = 0.015
      break
    }
    case 'phew':
    default: {
      // "Phew": air through the lips, then a breathy, falling "yoo".
      keys = [
        { t: 0, af: 0, ah: 0, fric: 1500, shape: 'oo', f0: 1.5 * B, oq: 0.7, tilt: 0.35 },
        { t: 0.03, af: 0.55, ah: 0.2 },
        { t: 0.09, af: 0.15, av: 0.4, ah: 0.4, shape: 'y' },
        { t: 0.17, shape: 'oo', f0: 1.35 * B, af: 0 },
        { t: 0.4, f0: 1.0 * B, av: 0.15, ah: 0.3 },
        { t: 0.52, av: 0, ah: 0 },
      ]
    }
  }
  return { keys, tract, jitter, shimmer, peak: 0.9 }
}

/** How loud each sound is against the others (the bus sets the whole voice against the mountain). */
export const RIDER_LEVEL: Record<RiderSound, number> = {
  oof: 0.8, ugh: 0.75, agh: 0.7, groan: 0.5, ow: 0.65, whoa: 0.6, hup: 0.45,
  yeah: 0.85, woo: 0.68, woohoo: 0.78, laugh: 0.6, yes: 0.8,
  breathIn: 0.32, breathOut: 0.38, sniff: 0.34, sigh: 0.42, phew: 0.45,
}

/** A sound the director wants made: `delay` seconds from now. */
export interface RiderCue {
  sound: RiderSound
  utterance: Utterance
  delay: number
  level: number
}

/** What the director needs to know each frame. */
export interface RiderFrame {
  /** Clock, seconds. */
  t: number
  skier: Pick<SfxSkier, 'speed' | 'grounded' | 'mode' | 'carveLoad' | 'crashed' | 'rail'>
  ride: SfxRide | null
  /** The rider fell this frame, at this speed (m/s); null otherwise. */
  fell: number | null
  /** Into a tree (a worse fall). */
  tree?: boolean
  /** A trick or jump landed this frame. */
  landed: { kind: 'air' | 'rail' | 'snow'; grade: string; points: number; airTime: number; efh: number } | null
  /** People on a chair are cheering right now. */
  crowd?: boolean
}

/** When the rider makes noise: chances, cooldowns and pacing. */
export const RIDER_RULES = {
  /** Seconds between the start of one sound and the next, unless a fall interrupts. */
  gap: 0.6,
  /** A big trick: at least this many points, or this long in the air with a few points. */
  stompPoints: 850,
  stompAir: 2.2,
  stompChance: 0.7,
  /** With the chair already cheering, the rider is quieter about it. */
  stompChanceUnderCrowd: 0.35,
  stompCooldown: 12,
  /** "Whoa" on a sketchy landing from at least this high (m). */
  sketchyDrop: 1.2,
  sketchyChance: 0.45,
  sketchyCooldown: 8,
  /** A fall this fast (m/s) or into a tree may bring a groan or an "ow" while lying there. */
  badFall: 13,
  groanChance: 0.55,
  getUpChance: 0.35,
  /** Effort above which the rider breathes hard on stopping or sitting down. */
  winded: 0.55,
  /** Seconds standing still before the first small noise, and between them. */
  idleFirst: [5, 9] as const,
  idleEvery: [10, 20] as const,
  idlePerStop: 3,
  /** On a lift: first noise after loading, then every so often. */
  liftFirst: [1.5, 3] as const,
  liftEvery: [14, 28] as const,
  liftPerRide: 4,
} as const

/**
 * Decides when the rider makes a sound. `step` once a frame returns the
 * sounds to start now (usually none).
 */
export function createRiderDirector(random: () => number, voice: RiderVoiceSpec = RIDER_VOICE) {
  const R = RIDER_RULES
  const between = (range: readonly [number, number]) => range[0] + (range[1] - range[0]) * random()
  // The sound lab can make every chance come up, to show each reaction where it happens.
  let always = false
  const chance = (p: number) => always || random() < p
  let last: RiderSound | null = null
  let busyUntil = -1
  let lastT: number | null = null
  let effort = 0
  let wasCrashed = false
  let lastFall = -10
  let nextStomp = 0
  let nextSketchy = 0
  // Standing still.
  let still = 0
  let idleAt = 0
  let idleCount = 0
  let breaths = 0
  let nextBreath = 0
  let breathIn = false
  // On a lift.
  let riding = false
  let liftAt = 0
  let liftCount = 0

  const cue = (out: RiderCue[], t: number, sound: RiderSound, delay = 0, level = 1): RiderCue => {
    const utterance = riderKeys(sound, voice, random)
    const seconds = utterance.keys[utterance.keys.length - 1].t
    const made = { sound, utterance, delay, level: RIDER_LEVEL[sound] * level }
    out.push(made)
    busyUntil = Math.max(busyUntil, t + delay + seconds + R.gap)
    last = sound
    return made
  }
  /** One of `options`, not the one just made if there is a choice. */
  const choose = (options: readonly RiderSound[]): RiderSound => {
    const fresh = options.filter((o) => o !== last)
    const from = fresh.length ? fresh : options
    return from[Math.min(from.length - 1, Math.floor(random() * from.length))]
  }

  return {
    /** How winded the rider is, 0..1.5. */
    get effort() { return effort },
    /** Add effort (a long run just ended), or take it away, for the sound lab and tests. */
    exert(amount: number) { effort = Math.max(0, Math.min(1.5, effort + amount)) },
    /** Every chance comes up (cooldowns still hold): for the sound lab. */
    always(on: boolean) { always = on },
    step(frame: RiderFrame): RiderCue[] {
      const out: RiderCue[] = []
      const { t, skier, ride } = frame
      const dt = lastT === null ? 0 : Math.max(0, Math.min(0.1, t - lastT))
      lastT = t
      const free = t >= busyUntil

      // Effort: hard, fast skiing builds it, rest lets it go.
      const moving = !ride && skier.grounded && skier.crashed <= 0 && skier.speed > 1
      if (moving) {
        const work = Math.min(1, skier.speed / 22) * (0.35 + 0.65 * Math.min(1, Math.max(0, (skier.carveLoad - 1) / 1.4)))
        effort = Math.min(1.5, effort + dt * (work * 0.045 - 0.004))
      } else effort = Math.max(0, effort - dt * (ride ? 0.012 : 0.006))

      // A fall: the air knocked out, maybe a groan while lying there.
      if (frame.fell !== null && t - lastFall > 2.5) {
        lastFall = t
        const speed = frame.fell
        const hard = Math.min(1, speed / 16)
        const bad = speed >= R.badFall || Boolean(frame.tree)
        busyUntil = t
        cue(out, t, choose(bad ? ['oof', 'ugh', 'oof'] : ['oof', 'ugh', 'agh']), 0.02 + random() * 0.04, 0.6 + hard * 0.4)
        if (bad && chance(R.groanChance)) cue(out, t, choose(['groan', 'groan', 'ow']), 0.95 + random() * 0.4, 0.9)
        effort = Math.min(1.5, effort + 0.15)
      }
      const crashed = skier.crashed > 0
      if (wasCrashed && !crashed && !ride && free && t - lastFall > 1.2 && chance(R.getUpChance)) cue(out, t, 'hup')
      wasCrashed = crashed

      // Landings.
      const landed = frame.landed
      if (landed && !crashed && frame.fell === null) {
        const big = landed.kind === 'air' && landed.grade !== 'crash' && landed.grade !== 'sketchy' && (landed.points >= R.stompPoints || (landed.airTime >= R.stompAir && landed.points >= 300))
        if (big) effort = Math.min(1.5, effort + 0.05)
        if (big && t >= nextStomp && free) {
          nextStomp = t + R.stompCooldown
          if (chance(frame.crowd ? R.stompChanceUnderCrowd : R.stompChance)) cue(out, t, choose(['yeah', 'woo', 'woohoo', 'laugh', 'yes']), 0.22 + random() * 0.2)
        } else if (landed.kind === 'air' && landed.grade === 'sketchy' && landed.efh >= R.sketchyDrop && t >= nextSketchy && free) {
          nextSketchy = t + R.sketchyCooldown
          if (chance(R.sketchyChance)) cue(out, t, choose(['whoa', 'whoa', 'agh']), 0.05 + random() * 0.08, 0.9)
        }
      }

      // On a lift.
      if (ride && !riding) {
        // A ride that starts part-way up is the arrival shot, not someone sitting down.
        const loading = ride.s < ride.total - ride.speed * 8
        liftCount = 0
        liftAt = t + between(R.liftFirst)
        breaths = loading && effort >= R.winded ? 2 + Math.floor(random() * 2) : 0
        nextBreath = t + 0.8
        breathIn = false
        if (!loading) liftAt = t + between(R.liftEvery)
      }
      riding = Boolean(ride)
      if (ride) {
        const fast = ride.speed > 12 || ride.unloading
        if (breaths > 0 && t >= nextBreath && free && !fast) {
          breathIn = !breathIn
          cue(out, t, breathIn ? 'breathIn' : 'breathOut', 0, 0.55 + Math.min(1, effort) * 0.45)
          if (!breathIn) breaths--
          nextBreath = t + (breathIn ? 0.75 : 1.6) + random() * 0.4
        } else if (t >= liftAt && free && !fast && liftCount < R.liftPerRide) {
          const first = liftCount === 0
          const options: RiderSound[] = first && effort > 0.3 ? ['sigh', 'phew'] : ['sniff', 'breathOut', 'sniff', 'sigh']
          // The first one only sometimes: not every ride starts with a sigh.
          if (!first || chance(0.6)) cue(out, t, choose(options))
          liftCount++
          liftAt = t + between(R.liftEvery)
        }
        still = 0
        return out
      }

      // Standing still.
      const stopped = skier.grounded && !crashed && skier.speed < 0.6 && !skier.rail
      if (!stopped) {
        if (skier.speed > 1.5 || crashed) {
          still = 0
          idleCount = 0
          breaths = 0
        }
        return out
      }
      if (still === 0) {
        idleAt = t + between(R.idleFirst)
        breaths = effort >= R.winded ? 3 + Math.floor(Math.min(1, effort) * 2) : 0
        nextBreath = t + 0.5
        breathIn = false
      }
      still += dt
      if (breaths > 0) {
        if (t >= nextBreath && free) {
          breathIn = !breathIn
          cue(out, t, breathIn ? 'breathIn' : 'breathOut', 0, 0.5 + Math.min(1, effort) * 0.5)
          if (!breathIn) {
            breaths--
            effort *= 0.85
          }
          // Hard breaths come quick; they slow as the rider gets their wind back.
          const pace = 1 + (1 - Math.min(1, effort)) * 0.8
          nextBreath = t + (breathIn ? 0.55 : 0.95) * pace + random() * 0.2
          idleAt = Math.max(idleAt, nextBreath + 3)
        }
      } else if (t >= idleAt && free && idleCount < R.idlePerStop) {
        cue(out, t, choose(['sniff', 'sigh', 'sniff', 'phew']))
        idleCount++
        idleAt = t + between(R.idleEvery)
      }
      return out
    },
    reset() {
      lastT = null
      busyUntil = -1
      wasCrashed = false
      still = 0
      riding = false
      breaths = 0
    },
  }
}

export type RiderDirector = ReturnType<typeof createRiderDirector>
