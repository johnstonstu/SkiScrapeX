import type { MusicMood } from './musicState'

/**
 * The procedural score. A session is one synth "song": a key, a tempo, three
 * eight-bar sections (A, B and a bridge C) with their own chords, a lead
 * melody per section, and a form that strings the sections together. Every
 * pass through the form varies the melody, the arpeggio and the drums, so a
 * song runs several minutes before anything repeats, and the player moves on
 * to the next song after `SONG_PASSES` passes.
 *
 * Where the rider is (`MusicPlace`) changes the patterns: tree runs get a
 * plucked arp and a shaker, the alpine gets a high, sparse, echoing sound with
 * bells, the village gets swung hats and electric piano comping. Pure, so the
 * notes can be tested; `music.ts` and `musicVoices.ts` turn them into sound.
 */

export type MusicLayer = 'pad' | 'bass' | 'kick' | 'snare' | 'hat' | 'perc' | 'arp' | 'stab' | 'lead' | 'keys'

export const MUSIC_LAYERS: readonly MusicLayer[] = ['pad', 'bass', 'kick', 'snare', 'hat', 'perc', 'arp', 'stab', 'lead', 'keys']

/** Where on the mountain the music thinks the rider is. */
export type MusicPlace = 'open' | 'forest' | 'alpine' | 'village'

export const MUSIC_PLACES: readonly MusicPlace[] = ['open', 'forest', 'alpine', 'village']

export interface NoteEvent {
  layer: MusicLayer
  /** MIDI notes (several for chords); empty for unpitched drums. */
  notes: number[]
  /** 0 to 1. */
  velocity: number
  /** Length in 16th steps. */
  steps: number
  /** Hats: open rather than closed. Perc: pitch index for a tom fill (4 is a shaker). */
  variant?: number
  /** Start this many 16th steps late (swing). */
  offset?: number
}

export type SectionName = 'A' | 'B' | 'C'

export interface MusicSection {
  name: SectionName
  /** Scale degree (0-based) of the chord on each of the eight bars. */
  chords: readonly number[]
  /**
   * Lead melody over two bars on an eighth-note grid (16 slots): a chord-relative
   * scale step to start on that slot, or null to rest.
   */
  motif: readonly (number | null)[]
  /** Index into the arpeggio walks. */
  walk: number
  /** Drum groove variant (0 or 1). */
  groove: number
}

export interface MusicSession {
  seed: number
  /** MIDI note of the key's root in the bass octave. */
  root: number
  bpm: number
  /** Semitone offsets of the scale from the root. */
  scale: readonly number[]
  /** Chords of the A section (kept for callers that only want one progression). */
  progression: readonly number[]
  sections: Record<SectionName, MusicSection>
  /** Section order for one pass. */
  form: readonly SectionName[]
  /** Bars in one pass of the form. */
  passBars: number
  name: string
}

/** Passes through the form before the player moves on to the next song. */
export const SONG_PASSES = 3
export const BARS_PER_SECTION = 8

const NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10] as const
const DORIAN = [0, 2, 3, 5, 7, 9, 10] as const
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const ROOTS = [38, 40, 41, 43, 45] // D2, E2, F2, G2, A2
const TEMPOS = [92, 96, 100, 104, 108]

/** Four-chord cells per mode; a section is two cells. */
const MODES: { scale: readonly number[]; mode: string; weight: number; cells: readonly (readonly number[])[] }[] = [
  {
    scale: NATURAL_MINOR,
    mode: 'minor',
    weight: 3,
    cells: [
      [0, 5, 2, 6], // i VI III VII
      [0, 3, 5, 4], // i iv VI v
      [0, 5, 3, 4], // i VI iv v
      [5, 6, 0, 0], // VI VII i i
      [0, 2, 5, 6], // i III VI VII
      [3, 4, 0, 5], // iv v i VI
      [0, 6, 5, 6], // i VII VI VII
      [5, 3, 0, 4], // VI iv i v
    ],
  },
  {
    scale: DORIAN,
    mode: 'dorian',
    weight: 2,
    cells: [
      [0, 3, 0, 6], // i IV i VII
      [3, 6, 0, 0], // IV VII i i
      [0, 2, 3, 6], // i III IV VII
      [0, 1, 3, 3], // i ii IV IV
      [6, 3, 0, 4], // VII IV i v
    ],
  },
  {
    scale: MAJOR,
    mode: 'major',
    weight: 1,
    cells: [
      [0, 4, 5, 3], // I V vi IV
      [5, 3, 0, 4], // vi IV I V
      [3, 4, 0, 0], // IV V I I
      [0, 5, 3, 4], // I vi IV V
    ],
  },
]
const FORMS: readonly (readonly SectionName[])[] = [
  ['A', 'A', 'B', 'A'],
  ['A', 'B', 'A', 'B', 'C', 'B'],
  ['A', 'A', 'B', 'B', 'C', 'A'],
  ['A', 'B', 'C', 'A', 'B', 'B'],
  ['A', 'B', 'B', 'C', 'A'],
]
/** Lead rhythms on the eighth-note grid over two bars: `x` a note, `.` rest. */
const LEAD_RHYTHMS = ['x.x.x...x..x....', 'x...x.x.x.......', '..x.x.x...x.x...', 'x.xx..x.x...x...', 'x..x..x.....x.x.', '.x.x.x..x.......']
/** Arpeggio walks over the chord (0 root, 1 third, 2 fifth, 3 the root an octave up). */
const WALKS: readonly (readonly number[])[] = [
  [0, 1, 2, 1, 0, 2, 1, 2],
  [0, 2, 3, 2, 1, 2, 3, 2],
  [0, 1, 2, 3, 2, 1, 2, 1],
  [3, 2, 1, 0, 1, 2, 1, 2],
]

/** Small seeded generator so a session (and a test) is repeatable. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length)]

/** A two-bar melody: mostly chord tones (0, 2, 4), passing steps on the off-beats, ending on the root. */
function makeMotif(rand: () => number): (number | null)[] {
  const rhythm = pick(rand, LEAD_RHYTHMS)
  const out: (number | null)[] = []
  let at = pick(rand, [0, 2, 4])
  for (let i = 0; i < 16; i++) {
    if (rhythm[i] !== 'x') {
      out.push(null)
      continue
    }
    const strong = i % 2 === 0
    const moves = strong ? [-2, 0, 2, 2, -2, 4] : [-1, 1, 1, -1]
    at = Math.max(-2, Math.min(7, at + pick(rand, moves)))
    // Strong slots land on chord tones.
    if (strong && ![0, 2, 4, 7].includes(at)) at += at > 3 ? -1 : 1
    out.push(at)
  }
  // Close the phrase on the root.
  for (let i = 15; i >= 0; i--) {
    if (out[i] !== null) {
      out[i] = 0
      break
    }
  }
  return out
}

/** Key, tempo, sections and form for one song. */
export function createMusicSession(seed: number): MusicSession {
  const rand = mulberry32(seed)
  const root = pick(rand, ROOTS)
  const bpm = pick(rand, TEMPOS)
  const weighted = MODES.flatMap((m) => Array.from({ length: m.weight }, () => m))
  const mode = pick(rand, weighted)
  const cells = [...mode.cells].sort(() => rand() - 0.5)
  const cell = (i: number) => cells[i % cells.length]
  const section = (name: SectionName, chords: number[]): MusicSection => ({ name, chords, motif: makeMotif(rand), walk: Math.floor(rand() * WALKS.length), groove: rand() < 0.5 ? 0 : 1 })
  const sections = {
    A: section('A', [...cell(0), ...cell(0)]),
    B: section('B', [...cell(1), ...cell(2)]),
    C: section('C', [...cell(3), ...cell(0)]),
  }
  const form = pick(rand, FORMS)
  return {
    seed,
    root,
    bpm,
    scale: mode.scale,
    progression: sections.A.chords,
    sections,
    form,
    passBars: form.length * BARS_PER_SECTION,
    name: `${NOTE_NAMES[root % 12]} ${mode.mode}, ${bpm} bpm`,
  }
}

/** Bars in the whole song (all passes), after which the player moves on. */
export const songBars = (session: MusicSession) => session.passBars * SONG_PASSES

/**
 * Where `bar` falls in the song: section, bar inside it, which pass, and
 * `take`: how many times this section has played before in the song (each
 * take varies the drums, the arpeggio and the tune).
 */
export function sectionAt(session: MusicSession, bar: number): { section: MusicSection; barInSection: number; pass: number; take: number } {
  const b = Math.max(0, Math.floor(bar))
  const pass = Math.floor(b / session.passBars)
  const inPass = b % session.passBars
  const slot = Math.floor(inPass / BARS_PER_SECTION)
  const name = session.form[slot]
  const perPass = session.form.filter((n) => n === name).length
  const before = session.form.slice(0, slot).filter((n) => n === name).length
  return { section: session.sections[name], barInSection: inPass % BARS_PER_SECTION, pass, take: pass * perPass + before }
}

/** MIDI note of scale degree `degree` (may exceed the scale, wraps by octaves) above `base`. */
export function scaleNote(session: MusicSession, degree: number, base = session.root): number {
  const n = session.scale.length
  const octave = Math.floor(degree / n)
  const index = ((degree % n) + n) % n
  return base + octave * 12 + session.scale[index]
}

/** Scale degree of the chord on `bar`. */
export const chordDegree = (session: MusicSession, bar: number) => {
  const { section, barInSection } = sectionAt(session, bar)
  return section.chords[barInSection]
}

/** Triad (root, third, fifth) on the bar's chord degree, `octaves` above the bass root. */
export function chordNotes(session: MusicSession, bar: number, octaves = 1): number[] {
  const degree = chordDegree(session, bar)
  const base = session.root + 12 * octaves
  return [scaleNote(session, degree, base), scaleNote(session, degree + 2, base), scaleNote(session, degree + 4, base)]
}

/** 16-step patterns: `x` full, `o` soft, `.` rest. */
const pattern = (p: string) => [...p].map((c) => (c === 'x' ? 1 : c === 'o' ? 0.55 : 0))
type Grooves = Record<MusicMood, readonly [number[], number[]]>

const KICK: Grooves = {
  ambient: [pattern('................'), pattern('................')],
  cruise: [pattern('x.......x.......'), pattern('x.......x.o.....')],
  drive: [pattern('x...x...x...x...'), pattern('x...x...x...x..o')],
  freestyle: [pattern('x.....x...x..o..'), pattern('x..o..x...x.....')],
}
const SNARE: Grooves = {
  ambient: [pattern('................'), pattern('................')],
  cruise: [pattern('............o...'), pattern('....o.......o...')],
  drive: [pattern('....x.......x...'), pattern('....x.......x..o')],
  freestyle: [pattern('....x..o....x..o'), pattern('....x.......x.o.')],
}
const HAT: Grooves = {
  ambient: [pattern('................'), pattern('................')],
  cruise: [pattern('..x...x...x...x.'), pattern('..x.o.x...x.o.x.')],
  drive: [pattern('xoxoxoxoxoxoxoxo'), pattern('xoxoxoxoxoxoxoxo')],
  freestyle: [pattern('x.x.xox.x.xox.xx'), pattern('x.xox.x.x.xox.x.')],
}
const BASS: Grooves = {
  ambient: [pattern('x...............'), pattern('x...............')],
  cruise: [pattern('x.....x.x.......'), pattern('x.....x...x.o...')],
  drive: [pattern('x.x.x.x.x.x.x.x.'), pattern('x.x.x.x.x.x.xox.')],
  freestyle: [pattern('x..x..x...x.o...'), pattern('x..x..x...x.....')],
}
const STAB: Record<MusicMood, number[]> = {
  ambient: pattern('................'),
  cruise: pattern('................'),
  drive: pattern('................'),
  freestyle: pattern('..x..x....x.....'),
}
/** Arpeggio rhythm per mood; the note walks the chord. */
const ARP: Record<MusicMood, number[]> = {
  ambient: pattern('x.....o...o.....'),
  cruise: pattern('x.o.x.o.x.o.x.o.'),
  drive: pattern('xoxoxoxoxoxoxoxo'),
  freestyle: pattern('................'),
}
/** Electric piano comping (the village, and the B sections when cruising). */
const KEYS: Record<MusicMood, number[]> = {
  ambient: pattern('x.......o.......'),
  cruise: pattern('..x...x....o..x.'),
  drive: pattern('..x.....x.....x.'),
  freestyle: pattern('......x.......x.'),
}
const SHAKER = pattern('..o.x.o...o.x.o.')

/** The lead note on `step`, if the melody has one there (eighth-note grid, two-bar motif). */
function leadAt(session: MusicSession, bar: number, step: number, mood: MusicMood, place: MusicPlace): NoteEvent | null {
  if (step % 2) return null
  const { section, barInSection, take } = sectionAt(session, bar)
  // The tune sits out the song's first eight bars while it settles (the alpine sings from the start).
  if (bar < BARS_PER_SECTION && place !== 'alpine') return null
  // Bars 6 and 7 of a section rest every other take, as a breath before the next one.
  if (barInSection >= 6 && take % 2 === 1) return null
  const slot = (barInSection % 2) * 8 + step / 2
  let offset = section.motif[slot]
  if (offset === null || offset === undefined) return null
  // Ambient plays one note in four, slow and ringing.
  if (mood === 'ambient' && slot % 4 !== 0) return null
  // The answer phrase (bars 2-3) varies the motif a step up, then resolves.
  if (barInSection % 4 >= 2 && slot < 12) offset += (take + section.walk) % 3 === 0 ? 2 : 1
  // Later takes move the tune: the third take sings it a third higher.
  if (take % 3 === 2) offset += 2
  const degree = chordDegree(session, bar) + offset
  const octave = place === 'alpine' || mood === 'ambient' ? 4 : 3
  const midi = scaleNote(session, degree, session.root + 12 * octave)
  const steps = mood === 'ambient' ? 6 : place === 'alpine' ? 4 : 2
  return { layer: 'lead', notes: [midi], velocity: mood === 'drive' ? 0.85 : 0.7, steps }
}

/** Does the lead sing on this bar, for this mood and place? */
function leadOn(session: MusicSession, bar: number, mood: MusicMood, place: MusicPlace): boolean {
  if (mood === 'freestyle') return false
  const { section, pass } = sectionAt(session, bar)
  if (mood === 'ambient') return section.name !== 'A' || place === 'alpine'
  // Cruising: the B and C sections, and A from the second pass. Driving: A and C (B is the arp's).
  if (mood === 'cruise') return section.name !== 'A' || pass > 0
  return section.name !== 'B'
}

/** Every note to start on one step. Deterministic for a session, mood, place, bar and step. */
export function composeStep(session: MusicSession, mood: MusicMood, bar: number, step: number, place: MusicPlace = 'open'): NoteEvent[] {
  const out: NoteEvent[] = []
  const { section, barInSection, take } = sectionAt(session, bar)
  const chord = chordNotes(session, bar, 1)
  // Grooves alternate per take, so the drums change when the music comes round again.
  const groove = (section.groove + take) % 2
  const swing = place === 'village' && step % 2 === 1 ? 0.33 : 0
  const lastBar = barInSection === BARS_PER_SECTION - 1

  // Pads: a new chord each bar (every two bars when ambient or alpine, held through).
  const slowPad = mood === 'ambient' || (place === 'alpine' && mood !== 'freestyle')
  if (step === 0 && (!slowPad || bar % 2 === 0)) {
    const lift = place === 'alpine' ? 3 : place === 'forest' ? 1 : 2
    out.push({ layer: 'pad', notes: chordNotes(session, bar, lift), velocity: mood === 'ambient' ? 0.8 : 0.6, steps: slowPad ? 32 : 16 })
  }

  const bassHit = BASS[mood][groove][step]
  if (bassHit && !(place === 'alpine' && mood === 'cruise' && step > 0)) {
    // Drive bounces root and octave; freestyle answers with the fifth.
    const octave = mood === 'drive' && step % 4 === 2 ? 12 : 0
    const fifth = mood === 'freestyle' && step === 10 ? 7 : 0
    out.push({ layer: 'bass', notes: [chord[0] - 12 + octave + fifth], velocity: bassHit, steps: mood === 'ambient' ? 16 : mood === 'drive' ? 2 : 3 })
  }

  // The alpine drops most of the kit when cruising: kick on one, no hats.
  const sparse = place === 'alpine' && mood === 'cruise'
  const kick = KICK[mood][groove][step]
  if (kick && !(sparse && step > 0)) out.push({ layer: 'kick', notes: [], velocity: kick, steps: 1 })
  const snare = SNARE[mood][groove][step]
  if (snare && !sparse) out.push({ layer: 'snare', notes: [], velocity: snare, steps: 1, offset: swing })
  const hat = HAT[mood][groove][step]
  if (hat && !sparse) {
    if (place === 'forest' && mood === 'cruise') {
      // Tree runs: a soft shaker in place of the hats.
      if (SHAKER[step]) out.push({ layer: 'perc', notes: [], velocity: SHAKER[step] * 0.8, steps: 1, variant: 4 })
    } else {
      const open = (mood === 'cruise' && step === 14) || (mood === 'freestyle' && step === 15)
      out.push({ layer: 'hat', notes: [], velocity: hat, steps: 1, variant: open ? 1 : 0, offset: swing })
    }
  }
  if (STAB[mood][step]) out.push({ layer: 'stab', notes: chordNotes(session, bar, 2), velocity: STAB[mood][step], steps: 1 })

  const arpHit = ARP[mood][step]
  if (arpHit && !(place === 'village' && mood === 'cruise' && step % 4 !== 0)) {
    const walk = WALKS[(section.walk + take) % WALKS.length]
    const octave = mood === 'ambient' || place === 'alpine' ? 3 : 2
    const tones = [...chordNotes(session, bar, octave), chordNotes(session, bar, octave)[0] + 12]
    const slow = mood === 'ambient' || place === 'forest'
    out.push({ layer: 'arp', notes: [tones[walk[(step >> 1) % walk.length]]], velocity: arpHit * (mood === 'ambient' ? 0.6 : 1), steps: slow ? 6 : 2, offset: swing })
  }

  const keysOn = place === 'village' || (mood === 'cruise' && section.name === 'B')
  if (keysOn && KEYS[mood][step]) out.push({ layer: 'keys', notes: chordNotes(session, bar, 2), velocity: KEYS[mood][step] * (place === 'village' ? 1 : 0.7), steps: mood === 'ambient' ? 8 : 3, offset: swing })

  if (leadOn(session, bar, mood, place)) {
    const lead = leadAt(session, bar, step, mood, place)
    if (lead) out.push(lead)
  }

  // Drive: a tom fill closes every fourth bar. Freestyle: a clap-shaker on the offbeats.
  if (mood === 'drive' && bar % 4 === 3 && step >= 12) out.push({ layer: 'perc', notes: [], velocity: 0.7 + (step - 12) * 0.08, steps: 1, variant: 15 - step })
  if (mood === 'freestyle' && step % 4 === 2) out.push({ layer: 'perc', notes: [], velocity: 0.45, steps: 1, variant: 4 })
  // Cruise: an open hat lifts into the next section.
  if (mood === 'cruise' && lastBar && step === 14 && !sparse) out.push({ layer: 'hat', notes: [], velocity: 0.8, steps: 1, variant: 1 })
  return out
}

/** Layer levels per mood. The player cross-fades between these over a beat from the bar line. */
export const MOOD_MIX: Record<MusicMood, Record<MusicLayer, number>> = {
  ambient: { pad: 1, bass: 0.5, kick: 0, snare: 0, hat: 0, perc: 0, arp: 0.55, stab: 0, lead: 0.5, keys: 0.55 },
  cruise: { pad: 0.8, bass: 0.75, kick: 0.6, snare: 0.4, hat: 0.4, perc: 0.5, arp: 0.5, stab: 0, lead: 0.6, keys: 0.6 },
  drive: { pad: 0.55, bass: 0.95, kick: 0.95, snare: 0.8, hat: 0.65, perc: 0.7, arp: 0.6, stab: 0, lead: 0.55, keys: 0.4 },
  freestyle: { pad: 0.4, bass: 0.95, kick: 0.95, snare: 0.85, hat: 0.7, perc: 0.6, arp: 0, stab: 0.75, lead: 0, keys: 0.35 },
}

/** Echo per place: the alpine rings out, the trees and the village are closer. */
export const PLACE_ECHO: Record<MusicPlace, { wet: number; feedback: number }> = {
  open: { wet: 0.28, feedback: 0.32 },
  forest: { wet: 0.3, feedback: 0.36 },
  alpine: { wet: 0.42, feedback: 0.45 },
  village: { wet: 0.18, feedback: 0.24 },
}
