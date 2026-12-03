/**
 * A human voice made from numbers, for the shouts, grunts and breaths in the
 * game. It is a formant synthesizer in the Klatt style, cut down to what
 * those sounds need: the vocal folds as a glottal flow pulse, the throat and
 * mouth as a cascade of resonators, breath and hiss as noise.
 *
 * It runs sample by sample rather than as a Web Audio graph, because what
 * makes a voice sound like a person is small and per cycle: no two glottal
 * cycles have quite the same length (jitter) or strength (shimmer), the folds
 * open for longer in a soft voice and snap shut in a shout, a grunt drops into
 * slow irregular pulses (vocal fry), and the breath through the folds comes in
 * puffs with each opening. An oscillator through filters has none of that and
 * sounds like a horn.
 *
 * A sound is written as keys: targets at points in time (pitch, voicing,
 * breath, hiss, mouth shape), eased from one to the next. Pure and
 * deterministic given `random`, so tests can measure it and the sound lab
 * renders the same every time; `engine.ts` wraps the samples in an AudioBuffer.
 */

/** Formants (Hz) and their bandwidths (Hz) for one mouth shape, for an adult man. */
export interface Shape {
  f: readonly [number, number, number, number, number]
  b: readonly [number, number, number, number, number]
}

const shape = (f1: number, f2: number, f3: number, f4 = 3450, f5 = 4250, b: [number, number, number, number, number] = [75, 95, 150, 230, 300]): Shape => ({
  f: [f1, f2, f3, f4, f5],
  b,
})

/**
 * Mouth shapes: vowels (men's averages from Hillenbrand et al. 1995) and the
 * glides w and y.
 */
export const SHAPES = {
  /** "ee" as in beet. */
  ee: shape(342, 2322, 3000, 3650),
  /** "ih" as in bit. */
  ih: shape(427, 2034, 2684),
  /** "eh" as in bet. */
  eh: shape(580, 1799, 2605),
  /** "a" as in bat: the vowel of a shouted "yeah". */
  ae: shape(660, 1800, 2550),
  /** "ah" as in father. */
  ah: shape(768, 1333, 2522),
  /** "aw" as in bought. */
  aw: shape(652, 997, 2538),
  /** "oh" as in boat. */
  oh: shape(497, 910, 2459),
  /** "oo" as in book. */
  ou: shape(469, 1122, 2434),
  /** "oo" as in boot. */
  oo: shape(378, 997, 2343),
  /** "uh" as in but. */
  uh: shape(623, 1200, 2550),
  /** The neutral, relaxed vowel. */
  schwa: shape(520, 1480, 2500),
  w: shape(300, 650, 2200),
  y: shape(280, 2100, 3000),
} as const satisfies Record<string, Shape>

export type ShapeName = keyof typeof SHAPES

/** One target in time. Anything left out keeps easing toward its next key. */
export interface Key {
  /** Seconds from the start. */
  t: number
  /** Voice pitch, Hz. */
  f0?: number
  /** Voicing, 0..1. */
  av?: number
  /** Breath through the folds (aspiration, an "h"), 0..1. */
  ah?: number
  /** Hiss at the teeth or lips (frication), 0..1. */
  af?: number
  /** Where the hiss rings, Hz: about 1400 for an "f", 3000 "sh", 5500 "s". */
  fric?: number
  /** Mouth shape. */
  shape?: ShapeName | Shape
  /** How much of each cycle the folds are open: 0.35 pressed (a shout) to 0.8 breathy. */
  oq?: number
  /** Extra softening of the overtones, 0 to 1. */
  tilt?: number
  /** Vocal fry: the voice drops into slow, irregular pulses, 0..1. */
  creak?: number
}

export interface Utterance {
  keys: readonly Key[]
  /** Size of the throat and mouth: 1 a man, about 1.17 a woman. Scales every resonance. */
  tract?: number
  /** Cycle to cycle wobble of the pitch, as a fraction: 0.005 calm, 0.02 a strained shout. */
  jitter?: number
  /** Cycle to cycle wobble of the loudness, as a fraction. */
  shimmer?: number
  /** Slow, irregular wander of the pitch, as a fraction. */
  drift?: number
  /** Vibrato depth (fraction) and rate (Hz) once a note is held. */
  tremor?: { depth: number; hz: number }
  /** Peak level of the result; leave out to keep the raw level. */
  peak?: number
}

/** Rate the voice is made at. Nothing in a voice above about 11 kHz matters; the browser resamples. */
export const VOICE_RATE = 24000
/** Samples between updates of the slowly moving controls (formants, levels). */
const CONTROL = 24

type Param = 'f0' | 'av' | 'ah' | 'af' | 'fric' | 'oq' | 'tilt' | 'creak'
const DEFAULTS: Record<Param, number> = { f0: 120, av: 0, ah: 0, af: 0, fric: 4000, oq: 0.6, tilt: 0, creak: 0 }

const smooth = (k: number) => k * k * (3 - 2 * k)

/** A sparse track: values at the keys that set them, eased in between, held before the first and after the last. */
function track(keys: readonly Key[], pick: (key: Key) => number | undefined, fallback: number) {
  const ts: number[] = []
  const vs: number[] = []
  for (const key of keys) {
    const v = pick(key)
    if (v === undefined) continue
    ts.push(key.t)
    vs.push(v)
  }
  if (!ts.length) return () => fallback
  let at = 0
  return (t: number) => {
    if (t <= ts[0]) return vs[0]
    if (t >= ts[ts.length - 1]) return vs[vs.length - 1]
    while (at > 0 && ts[at] > t) at--
    while (at < ts.length - 2 && ts[at + 1] < t) at++
    const span = ts[at + 1] - ts[at]
    const k = span > 0 ? smooth((t - ts[at]) / span) : 1
    return vs[at] + (vs[at + 1] - vs[at]) * k
  }
}

const shapeOf = (s: ShapeName | Shape): Shape => (typeof s === 'string' ? SHAPES[s] : s)

/** A two-pole resonator, unity gain at 0 Hz (Klatt 1980). */
class Resonator {
  a = 1
  b = 0
  c = 0
  y1 = 0
  y2 = 0
  set(f: number, bw: number, rate: number) {
    const r = Math.exp((-Math.PI * bw) / rate)
    this.c = -r * r
    this.b = 2 * r * Math.cos((2 * Math.PI * f) / rate)
    this.a = 1 - this.b - this.c
  }
  run(x: number) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

/** Gaussian-ish noise from `random`: the sum of three uniforms, about unit variance. */
const gauss = (random: () => number) => (random() + random() + random() - 1.5) * 2

/** Length of an utterance, seconds: its last key. */
export const utteranceSeconds = (u: Utterance) => u.keys[u.keys.length - 1]?.t ?? 0

/** Make the samples of an utterance at `rate` Hz. */
export function speak(u: Utterance, random: () => number, rate = VOICE_RATE): Float32Array {
  const seconds = utteranceSeconds(u)
  const n = Math.max(1, Math.ceil(seconds * rate))
  const out = new Float32Array(n)
  const tract = u.tract ?? 1
  const jitter = u.jitter ?? 0.008
  const shimmer = u.shimmer ?? 0.06
  const driftSize = u.drift ?? 0.012
  const tremor = u.tremor ?? { depth: 0, hz: 5.5 }

  const tracks = {} as Record<Param, (t: number) => number>
  for (const p of Object.keys(DEFAULTS) as Param[]) tracks[p] = track(u.keys, (k) => k[p], DEFAULTS[p])
  const formant = [0, 1, 2, 3, 4].map((i) => ({
    f: track(u.keys, (k) => (k.shape ? shapeOf(k.shape).f[i] : undefined), SHAPES.schwa.f[i]),
    b: track(u.keys, (k) => (k.shape ? shapeOf(k.shape).b[i] : undefined), SHAPES.schwa.b[i]),
  }))

  const cascade = [0, 1, 2, 3, 4].map(() => new Resonator())
  const hiss = new Resonator()
  // Controls at the last and next update, eased between per sample.
  let av0 = 0, av1 = 0, ah0 = 0, ah1 = 0, af0 = 0, af1 = 0
  let tiltPole = 0
  // The glottis.
  let pos = 0
  let period = rate / Math.max(30, tracks.f0(0))
  let open = period * tracks.oq(0)
  let pulse = 0
  let lastFlow = 0
  let tilted = 0
  let alternate = 1
  // Slow wander of the pitch: a smoothed random walk, a few times a second.
  let wander = 0, wanderTarget = 0, nextWander = 0
  const tremorPhase = random() * Math.PI * 2
  // Noise colours.
  let breathLow = 0
  let hissPrev = 0, hissPrev2 = 0
  // DC and rumble out.
  let dcIn = 0, dcOut = 0
  const dcPole = 1 - (2 * Math.PI * 60) / rate

  const newCycle = (t: number) => {
    const f0 = Math.max(30, tracks.f0(t))
    if (t >= nextWander) {
      wanderTarget = gauss(random) * driftSize
      nextWander = t + 0.15 + random() * 0.2
    }
    wander += (wanderTarget - wander) * 0.12
    const vibrato = tremor.depth * Math.sin(2 * Math.PI * tremor.hz * t + tremorPhase)
    const creak = Math.max(0, Math.min(1, tracks.creak(t)))
    let hz = f0 * (1 + wander + vibrato) * (1 + gauss(random) * jitter * (1 + creak * 4))
    let oq = tracks.oq(t)
    let strength = 1 + gauss(random) * shimmer
    if (creak > 0) {
      // Vocal fry: long, ragged cycles that snap shut, every other one weaker.
      const fry = 38 + random() * 34
      hz = hz + (fry - hz) * creak * creak * (0.75 + random() * 0.25)
      oq *= 1 - 0.45 * creak
      alternate = -alternate
      strength *= 1 - creak * 0.45 * (alternate > 0 ? 1 : random())
    }
    period = rate / Math.max(25, hz)
    open = period * Math.max(0.15, Math.min(0.95, oq))
    pulse = Math.max(0, strength)
  }
  newCycle(0)

  for (let i = 0; i < n; i++) {
    if (i % CONTROL === 0) {
      const t = i / rate
      const next = Math.min(seconds, (i + CONTROL) / rate)
      av0 = tracks.av(t); av1 = tracks.av(next)
      ah0 = tracks.ah(t); ah1 = tracks.ah(next)
      af0 = tracks.af(t); af1 = tracks.af(next)
      const f0 = tracks.f0(t)
      let below = 0
      for (let k = 0; k < 5; k++) {
        let f = formant[k].f(t) * tract
        // The first resonance widens as the folds leak air.
        const bw = formant[k].b(t) * (k === 0 ? 0.7 + tracks.oq(t) * 0.6 : 1)
        // A shouter opens the jaw so the first resonance stays above the note, which is what
        // carries. Tuned right onto the note it would ring the fundamental alone: a whistle or an owl.
        let wide = bw
        if (k === 0) {
          f = Math.max(f, f0 * 1.12)
          wide = Math.max(bw, f0 * 0.15)
        }
        // Each resonance stays clear of the one below it.
        f = Math.max(f, below * 1.2)
        below = f
        cascade[k].set(Math.min(f, rate * 0.45), wide, rate)
      }
      tiltPole = Math.min(0.92, tracks.tilt(t) * 0.92)
      const fric = Math.min(rate * 0.42, tracks.fric(t))
      hiss.set(fric, Math.max(600, fric * 0.55), rate)
    }
    const k = (i % CONTROL) / CONTROL
    const av = av0 + (av1 - av0) * k
    const ah = ah0 + (ah1 - ah0) * k
    const af = af0 + (af1 - af0) * k
    const t = i / rate

    // Glottal flow: x^2 - x^3 across the open phase, closed after it.
    let flow = 0
    const openPhase = pos < open
    if (openPhase) {
      const x = pos / open
      flow = open * (x * x - x * x * x) * pulse
    }
    pos += 1
    if (pos >= period) {
      pos -= period
      newCycle(t)
    }
    // The flow's slope is what the mouth radiates; a soft voice loses its overtones.
    const source = flow - lastFlow
    lastFlow = flow
    tilted = tilted * tiltPole + source * (1 - tiltPole)
    // Breath through the folds comes in puffs, strongest while they are open.
    const white = random() * 2 - 1
    breathLow = breathLow * 0.35 + white * 0.65
    const breath = breathLow * ah * (openPhase || av < 0.05 ? 1 : 0.45)
    let x = tilted * av * 2.2 + breath * 0.5
    for (let r = 0; r < 5; r++) x = cascade[r].run(x)
    // Hiss at the teeth or lips: noise tipped toward the top, rung at `fric`.
    const tipped = white - 2 * hissPrev + hissPrev2
    hissPrev2 = hissPrev
    hissPrev = white
    const y = x + hiss.run(tipped) * af * 0.25
    dcOut = y - dcIn + dcPole * dcOut
    dcIn = y
    out[i] = dcOut
  }
  if (u.peak !== undefined) {
    let peak = 0
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]))
    if (peak > 0) {
      const g = u.peak / peak
      for (let i = 0; i < n; i++) out[i] *= g
    }
  }
  return out
}

/** One point of a whistle. */
export interface WhistleKey {
  t: number
  hz?: number
  /** 0..1 */
  amp?: number
}

/**
 * A whistle through the fingers or the lips: nearly a pure tone (which is why
 * it is the one sound a synthesizer gets right), with the rush of the air
 * around it and the note wavering as the breath does.
 */
export function whistle(keys: readonly WhistleKey[], random: () => number, rate = VOICE_RATE, peak = 0.9): Float32Array {
  const seconds = keys[keys.length - 1]?.t ?? 0
  const n = Math.max(1, Math.ceil(seconds * rate))
  const out = new Float32Array(n)
  const hz = track(keys as readonly Key[], (k) => (k as WhistleKey).hz, 2400)
  const amp = track(keys as readonly Key[], (k) => (k as WhistleKey).amp, 0)
  const air = new Resonator()
  let phase = 0
  let wobble = 0, wobbleTarget = 0
  let flutter = 1, flutterTarget = 1
  let top = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    if (i % 240 === 0) {
      wobbleTarget = gauss(random) * 0.006
      flutterTarget = 1 + gauss(random) * 0.08
    }
    wobble += (wobbleTarget - wobble) * 0.004
    flutter += (flutterTarget - flutter) * 0.004
    const f = hz(t) * (1 + wobble)
    if (i % CONTROL === 0) air.set(f, f / 9, rate)
    phase += f / rate
    const a = amp(t) * flutter
    const white = random() * 2 - 1
    // The tone, a trace of its octave, the air rung at the note and a wide rush under it.
    const v = a * (Math.sin(2 * Math.PI * phase) + 0.045 * Math.sin(4 * Math.PI * phase) + air.run(white) * 0.22 * (0.6 + 0.4 * random()) + white * 0.018)
    out[i] = v
    top = Math.max(top, Math.abs(v))
  }
  if (top > 0) for (let i = 0; i < n; i++) out[i] *= peak / top
  return out
}
