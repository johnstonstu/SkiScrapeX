import { SHAPES, speak, whistle, type Key, type Shape, type Utterance, type WhistleKey } from './voice'

/**
 * People on a chairlift cheering a landing below them: whoops, a "woohoo", a
 * "yeww", a "yeah", a whistle through the fingers, the "ohh" of a watched
 * crash, and mittens clapping. Like every game sound these are synthesized;
 * the voices come from `voice.ts`, written here as the pitch gesture and the
 * mouth movements of each shout. The plan (who shouts what, and when) and the
 * keys are plain numbers, so they can be unit tested; `createCrowd` plays them.
 */

/** How much the riders make of it. `ooh` is the wince at a crash. */
export type CheerSize = 'small' | 'medium' | 'big' | 'ooh'
export type Shout = 'woo' | 'woohoo' | 'yeww' | 'yeah' | 'ooh' | 'whistle'

export interface CheerVoice {
  shout: Shout
  /** Seconds after the cheer starts. */
  delay: number
  seconds: number
  /** The highest pitch of the shout, Hz (of the whistle, for a whistle). */
  pitch: number
  /** Size of the mouth and throat: 1 is a man, about 1.16 a woman. Scales the resonances. */
  tract: number
  level: number
}

export interface ClapRun {
  delay: number
  count: number
  /** Seconds between claps. */
  gap: number
  level: number
  /** 0 is thick mittens (a low thud), 1 thin gloves (a brighter pat). */
  bright: number
  /** Ski poles knocked together instead of hands. */
  poles: boolean
}

export interface CheerPlan {
  voices: CheerVoice[]
  claps: ClapRun[]
  /** The whole chair goes off at once: a recorded group cheer sits under the single voices, if one has loaded. */
  group?: { delay: number; level: number }
  /** Until the last sound has finished. */
  seconds: number
}

/** People take a beat to react to a landing. */
const REACTION = 0.22

/**
 * Pitch ranges (Hz) and lengths (s). Whoops sit in a shouted chest voice
 * rather than a thin falsetto: pitched up near 600 Hz a man's "woo" reads as
 * an owl or a sob, not a cheer. `woman: null` is a shout only the men make: a
 * woman's "woohoo" came out as a crowing rooster at every pitch tried.
 */
const PITCH: Record<Shout, { man: [number, number]; woman: [number, number] | null; seconds: [number, number] }> = {
  woo: { man: [390, 500], woman: [580, 690], seconds: [0.5, 0.8] },
  woohoo: { man: [370, 430], woman: null, seconds: [0.66, 0.8] },
  yeww: { man: [350, 460], woman: [500, 660], seconds: [0.7, 1.0] },
  yeah: { man: [225, 300], woman: [360, 460], seconds: [0.36, 0.55] },
  ooh: { man: [185, 240], woman: [310, 390], seconds: [0.75, 1.1] },
  // Through the fingers: the same for anyone.
  whistle: { man: [2300, 3100], woman: [2300, 3100], seconds: [0.5, 0.95] },
}

/**
 * Who on a chair of `riders` people does what for a cheer of this size.
 * `random` returns 0..1.
 */
export function planCheer(size: CheerSize, riders: number, random: () => number): CheerPlan {
  const between = (a: number, b: number) => a + (b - a) * random()
  const pick = <T>(options: readonly T[]) => options[Math.min(options.length - 1, Math.floor(random() * options.length))]
  const people = Math.max(1, Math.round(riders))
  const voices: CheerVoice[] = []
  const claps: ClapRun[] = []
  const voice = (shout: Shout, delay: number, level: number) => {
    const range = PITCH[shout]
    const woman = random() < 0.45 && range.woman !== null
    const [low, high] = woman && range.woman ? range.woman : range.man
    voices.push({
      shout,
      delay: REACTION + delay,
      seconds: between(range.seconds[0], range.seconds[1]),
      pitch: between(low, high),
      tract: (woman ? 1.16 : 1) * between(0.96, 1.05),
      level,
    })
  }
  const clap = (delay: number, count: number, level: number, poles = false) =>
    claps.push({ delay: REACTION + delay, count, gap: poles ? between(0.15, 0.19) : between(0.2, 0.26), level, bright: random(), poles })

  if (size === 'ooh') {
    const count = Math.min(people, 2)
    for (let i = 0; i < count; i++) voice('ooh', i * between(0.04, 0.16), i ? 0.4 : 0.55)
  } else if (size === 'small') {
    voice(pick(['woo', 'woo', 'woohoo', 'woohoo', 'yeww', 'whistle'] as const), 0, 0.6)
    if (people > 1 && random() < 0.35) clap(between(0.25, 0.5), 4, 0.5)
  } else if (size === 'medium') {
    const first = pick(['woo', 'woohoo', 'woohoo', 'yeww'] as const)
    voice(first, 0, 0.7)
    if (people > 1) voice(pick(first === 'woohoo' ? (['yeah', 'woo', 'whistle'] as const) : (['yeah', 'woohoo', 'whistle'] as const)), between(0.12, 0.35), 0.5)
    clap(between(0.3, 0.55), 5 + Math.floor(random() * 3), 0.55)
    // Someone joins in late, which is also what carries the cheer over your head as you pass under.
    if (people > 2 && random() < 0.5) voice(pick(['woo', 'woohoo', 'whistle'] as const), between(1.1, 1.5), 0.45)
  } else {
    const order = pick([
      ['woohoo', 'yeww', 'yeah'],
      ['yeww', 'woo', 'whistle'],
      ['woo', 'woohoo', 'yeah'],
      ['woohoo', 'whistle', 'woo'],
    ] as const)
    const count = Math.min(people, 3)
    // The whole chair going off: louder than any one rider's whoop.
    for (let i = 0; i < count; i++) voice(order[i], i * between(0.1, 0.3), i ? 0.8 : 1.05)
    clap(between(0.3, 0.5), 7 + Math.floor(random() * 4), 0.6)
    if (people > 1) clap(between(0.4, 0.7), 6, 0.45, random() < 0.5)
    if (people > 2) voice(pick(['woo', 'woohoo', 'yeww', 'whistle'] as const), between(1.3, 1.8), 0.7)
  }
  // A full chair on a big one. Decided without a draw, so the plan is the same with or without it.
  const group = size === 'big' && people > 2 ? { delay: REACTION + 0.08, level: 0.6 } : undefined
  const seconds = Math.max(
    ...voices.map((v) => v.delay + v.seconds),
    ...claps.map((c) => c.delay + c.count * c.gap),
  ) + 0.1
  return { voices, claps, group, seconds }
}

/** A shape with the upper resonances narrowed: the ring of a voice pushed out to carry. */
const ringing = (shape: Shape): Shape => ({ f: shape.f, b: [shape.b[0], shape.b[1] * 0.8, 70, 110, 200] })

/**
 * "Woo-HOO!" peaking at `P` Hz over `d` seconds: a "woo" held a moment, a
 * breath of "h", and the "HOO" jumping up and falling straight away; now and
 * then "woo-hoo-hoo". Held out flat on its high note, two beats like this
 * turn into a rooster crowing, so the top note never sits still. Shared by the
 * chair and the rider.
 */
export function woohooKeys(P: number, d: number, random: () => number): Key[] {
  const between = (a: number, b: number) => a + (b - a) * random()
  const vowel = ringing(SHAPES.ou)
  const keys: Key[] = [
    { t: 0, f0: 0.55 * P, av: 0, ah: 0.2, shape: 'w', oq: 0.42, creak: 0.3 },
    { t: 0.035, av: 0.6 },
    { t: 0.09, creak: 0.12 },
    { t: 0.13, f0: between(0.65, 0.71) * P, shape: vowel, av: 0.85, oq: 0.34, ah: 0.15 },
  ]
  if (random() < 0.7) {
    const hoo = between(0.32, 0.37)
    const tail = d - hoo
    keys.push(
      { t: hoo - 0.12, f0: 0.72 * P, av: 0.8 },
      { t: hoo - 0.08, av: 0.05, ah: 0.6, creak: 0 },
      { t: hoo - 0.045, av: 0.15, ah: 0.45, f0: 0.95 * P },
      { t: hoo, av: 1, ah: 0.18, f0: P, oq: 0.3, creak: 0.25 },
      { t: hoo + tail * 0.28, f0: 0.97 * P, av: 0.95 },
      { t: d - 0.08, f0: 0.72 * P, av: 0.6, ah: 0.3, creak: 0.35 },
      { t: d, f0: 0.58 * P, av: 0, ah: 0.05 },
    )
  } else {
    // "woo-hoo-hoo": two short beats after the first.
    const k = d / 0.78
    keys.push(
      { t: 0.2 * k, f0: 0.72 * P, av: 0.8 },
      { t: 0.24 * k, av: 0.05, ah: 0.55, creak: 0 },
      { t: 0.27 * k, av: 0.15, ah: 0.4, f0: 0.95 * P },
      { t: 0.3 * k, av: 1, ah: 0.18, f0: P, oq: 0.3, creak: 0.2 },
      { t: 0.44 * k, f0: 0.95 * P, av: 0.9 },
      { t: 0.48 * k, av: 0.05, ah: 0.55 },
      { t: 0.51 * k, av: 0.15, ah: 0.4, f0: 0.9 * P },
      { t: 0.54 * k, av: 0.95, ah: 0.18, f0: 0.95 * P },
      { t: 0.7 * k, f0: 0.75 * P, av: 0.5, ah: 0.3, creak: 0.35 },
      { t: d, f0: 0.6 * P, av: 0, ah: 0.05 },
    )
  }
  return keys
}

/**
 * A shout as keys for the voice: the pitch gesture (a whoop swoops up and
 * falls away, a "woohoo" jumps up on its second half, a "yeww" slides down,
 * an "ohh" sinks) and the mouth moving from the opening sound to the vowel.
 * Each call varies the gesture a little, as people do.
 */
export function shoutKeys(voice: CheerVoice, random: () => number): Utterance {
  const { shout, seconds: d, pitch: P, tract } = voice
  const between = (a: number, b: number) => a + (b - a) * random()
  let keys: Key[]
  let jitter = 0.016
  let shimmer = 0.09
  let tremor = 0.008
  switch (shout) {
    case 'woo': {
      // Up fast from a "w" to the top with a rasp on it, then either sagging the whole way down
      // or climbing on to the end ("wooOO"). Held flat up there it reads as a bird.
      const climb = random() < 0.3
      const vowel = ringing(random() < 0.6 ? SHAPES.ou : SHAPES.oh)
      const top = between(0.13, 0.18)
      keys = [
        { t: 0, f0: 0.55 * P, av: 0, ah: 0.25, shape: 'w', oq: 0.42, creak: 0.3 },
        { t: 0.035, av: 0.6 },
        { t: 0.09, creak: 0.12 },
        climb
          ? { t: top, f0: 0.88 * P, shape: vowel, av: 0.95, oq: 0.32, ah: 0.15, creak: 0.2 }
          : { t: top, f0: P, shape: vowel, av: 1, oq: 0.3, ah: 0.18, creak: 0.25 },
        climb ? { t: d * 0.85, f0: P, av: 0.9 } : { t: top + (d - top) * between(0.4, 0.5), f0: 0.9 * P, av: 0.9 },
        { t: d - 0.06, f0: (climb ? 0.85 : 0.68) * P, av: 0.5, ah: 0.3, creak: 0.3 },
        { t: d, f0: (climb ? 0.72 : 0.55) * P, av: 0, ah: 0.05 },
      ]
      tremor = 0
      jitter = 0.02
      shimmer = 0.1
      break
    }
    case 'woohoo':
      keys = woohooKeys(P, d, random)
      tremor = 0
      jitter = 0.02
      shimmer = 0.1
      break
    case 'yeww':
      // "ee" sliding back to "oo" while the pitch falls a long way.
      keys = [
        { t: 0, f0: 0.9 * P, av: 0, shape: 'y', oq: 0.5, ah: 0.15 },
        { t: 0.035, av: 0.85 },
        { t: 0.1, f0: P, shape: 'ee', oq: 0.42 },
        { t: 0.25, shape: 'ee' },
        { t: 0.65 * d, shape: 'ou', f0: between(0.66, 0.74) * P, av: 0.8 },
        { t: d - 0.08, f0: 0.55 * P, av: 0.45, ah: 0.25 },
        { t: d, f0: 0.5 * P, av: 0, ah: 0.1 },
      ]
      tremor = 0.012
      jitter = 0.014
      shimmer = 0.08
      break
    case 'yeah':
      // "y" opening wide to "a", pushed up then dropped, with gravel in it.
      keys = [
        { t: 0, f0: 0.85 * P, av: 0, shape: 'y', oq: 0.45, creak: 0.25 },
        { t: 0.03, av: 0.9 },
        { t: 0.12, shape: 'ae', f0: P, oq: 0.38, creak: 0.12 },
        { t: 0.6 * d, f0: 0.9 * P, av: 0.85 },
        { t: d - 0.06, f0: 0.68 * P, av: 0.4, ah: 0.35, creak: 0.4 },
        { t: d, av: 0, ah: 0.05 },
      ]
      jitter = 0.02
      shimmer = 0.1
      tremor = 0
      break
    case 'ooh':
    default:
      // "oh" closing to "oo" as it sinks: a wince.
      keys = [
        { t: 0, f0: P, av: 0, ah: 0.4, shape: 'oh', oq: 0.6 },
        { t: 0.06, av: 0.7, ah: 0.2 },
        { t: 0.5 * d, f0: 0.85 * P, shape: 'oo' },
        { t: d - 0.1, f0: 0.68 * P, av: 0.4, creak: 0.35, ah: 0.25 },
        { t: d, av: 0, ah: 0.05 },
      ]
      jitter = 0.012
      shimmer = 0.07
      tremor = 0
  }
  return { keys, tract, jitter, shimmer, tremor: { depth: tremor, hz: between(5.2, 6.4) }, peak: 0.9 }
}

/** A whistle through the fingers: one long rising blast, or two short ones with the second higher. */
export function whistleKeys(voice: CheerVoice, random: () => number): WhistleKey[] {
  const { pitch: P, seconds: d } = voice
  if (random() < 0.55) {
    return [
      { t: 0, hz: 0.6 * P, amp: 0 },
      { t: 0.025, amp: 0.7 },
      { t: 0.11, hz: 0.97 * P, amp: 1 },
      { t: d - 0.09, hz: 1.02 * P, amp: 0.92 },
      { t: d - 0.02, hz: 0.93 * P, amp: 0.3 },
      { t: d, amp: 0 },
    ]
  }
  const first = Math.max(0.2, d * 0.32)
  return [
    { t: 0, hz: 0.65 * P, amp: 0 },
    { t: 0.02, amp: 0.8 },
    { t: 0.08, hz: 0.9 * P, amp: 1 },
    { t: first - 0.03, hz: 0.92 * P, amp: 0.9 },
    { t: first, hz: 0.8 * P, amp: 0 },
    { t: first + 0.07, hz: 0.7 * P, amp: 0 },
    { t: first + 0.09, amp: 0.85 },
    { t: first + 0.16, hz: P, amp: 1 },
    { t: d - 0.08, hz: 1.03 * P, amp: 0.9 },
    { t: d - 0.02, hz: 0.95 * P, amp: 0.3 },
    { t: d, amp: 0 },
  ]
}

/** The samples of one person's part in a cheer, made at `VOICE_RATE`. */
export function shoutSamples(voice: CheerVoice, random: () => number): Float32Array {
  return voice.shout === 'whistle' ? whistle(whistleKeys(voice, random), random, undefined, 0.75) : speak(shoutKeys(voice, random), random)
}

/** How loud each shout sits against the others once made: bright ones carry more. */
const MAKEUP: Record<Shout, number> = { woo: 1.1, woohoo: 0.95, yeww: 0.93, yeah: 1.05, ooh: 0.75, whistle: 0.6 }

/** What a recorded take can stand in for: one person's shout, the whole chair cheering, or a run of mitten claps. */
export type CrowdTake = Shout | 'group' | 'claps'

/** Recorded mitten claps against the synthesized run they replace. */
const CLAP_TAKE_LEVEL = 0.9

export interface CrowdTools {
  random: () => number
  burst(time: number, spec: { type?: BiquadFilterType; freq: number; q?: number; level: number; attack?: number; decay: number; out?: AudioNode }): void
  tone(time: number, spec: { freq: number; to?: number; level: number; attack?: number; decay: number; out?: AudioNode; bell?: boolean }): void
  /** Make a voice (a little later, a frame or two, so a cheer does not cost one frame) and play it at `time`. */
  voice(time: number, make: () => Float32Array, level: number, out: AudioNode): void
  /** Play a recorded take of this instead, if one has loaded; false when there is none. */
  take?(what: CrowdTake, time: number, level: number, out: AudioNode): boolean
}

export function createCrowd(tools: CrowdTools) {
  const { random } = tools

  /** A run of claps (mittens: more thud than slap) or ski poles knocked together. */
  function clapRun(time: number, run: ClapRun, out: AudioNode) {
    let at = time
    const pole = 2200 + random() * 700
    for (let i = 0; i < run.count; i++) {
      // People speed up a little and no two claps land the same.
      const level = run.level * (0.7 + random() * 0.3) * (i === 0 ? 0.8 : 1)
      if (run.poles) {
        tools.tone(at, { freq: pole * (0.99 + random() * 0.02), level: level * 0.4, attack: 0.001, decay: 0.07, bell: true, out })
        tools.tone(at, { freq: pole * 1.37, level: level * 0.2, attack: 0.001, decay: 0.04, out })
        tools.burst(at, { freq: 4200, q: 3, level: level * 0.3, decay: 0.012, out })
      } else {
        const body = 760 + run.bright * 1100 + random() * 120
        tools.burst(at, { freq: body, q: 1.3, level: level * 1.5, attack: 0.001, decay: 0.032 + random() * 0.012, out })
        tools.burst(at, { type: 'lowpass', freq: 330 + run.bright * 200, level: level * 0.5, attack: 0.001, decay: 0.05, out })
        tools.tone(at, { freq: 190, to: 120, level: level * 0.2, attack: 0.001, decay: 0.035, out })
      }
      at += run.gap * (1 - i * 0.012) + (random() - 0.5) * 0.03
    }
  }

  return {
    /** Play a whole cheer into `out`, starting at `time`. */
    play(time: number, plan: CheerPlan, out: AudioNode) {
      for (const voice of plan.voices) {
        const level = voice.level * MAKEUP[voice.shout]
        if (!tools.take?.(voice.shout, time + voice.delay, level, out)) tools.voice(time + voice.delay, () => shoutSamples(voice, random), level, out)
      }
      if (plan.group) tools.take?.('group', time + plan.group.delay, plan.group.level, out)
      // One recorded run of mitten claps covers the hands; poles knocked together are still made here.
      const hands = plan.claps.filter((run) => !run.poles)
      const recorded = hands.length > 0 && tools.take?.('claps', time + hands[0].delay, hands[0].level * CLAP_TAKE_LEVEL, out) === true
      for (const run of plan.claps) if (run.poles || !recorded) clapRun(time + run.delay, run, out)
    },
  }
}
