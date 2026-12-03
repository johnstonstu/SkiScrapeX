import type { CrowdTake } from './crowd'
import type { RiderSound } from './riderVoice'

/**
 * Recorded voices: short takes under `public/audio/voices/` that stand in for
 * the synthesized voice (`voice.ts`) where a real throat is more convincing,
 * such as a "woohoo" from a chair or the "oof" of a fall. They are optional
 * and load after the first gesture: until a slot's takes have arrived, or if
 * they never do, the synthesized voice plays as before.
 *
 * The takes were generated with ElevenLabs sound effects (see
 * `public/audio/voices/README.md` for the prompts and the licence), trimmed,
 * levelled to match the synthesized voices and saved as small mono MP3s.
 */
export type TakeSlot =
  | 'crowd.woohoo' | 'crowd.woo' | 'crowd.yeww' | 'crowd.ooh' | 'crowd.whistle' | 'crowd.group' | 'crowd.claps'
  | 'rider.oof' | 'rider.ugh' | 'rider.whoa' | 'rider.yeah' | 'rider.woohoo' | 'rider.laugh' | 'rider.groan'

/** File names (no extension) of each slot's takes, under `audio/voices/`. */
export const TAKE_FILES: Record<TakeSlot, readonly string[]> = {
  'crowd.woohoo': ['crowd-woohoo-1', 'crowd-woohoo-3'],
  'crowd.woo': ['crowd-woo-1', 'crowd-woo-2', 'crowd-woo-3'],
  'crowd.yeww': ['crowd-yeww-1', 'crowd-yeww-3', 'crowd-yeww-4'],
  'crowd.ooh': ['crowd-ooh-1', 'crowd-ooh-2', 'crowd-ooh-3', 'crowd-ooh-4'],
  'crowd.whistle': ['crowd-whistle-1', 'crowd-whistle-2', 'crowd-whistle-3', 'crowd-whistle-4'],
  'crowd.group': ['crowd-group-1', 'crowd-group-2', 'crowd-group-3', 'crowd-group-4'],
  'crowd.claps': ['crowd-claps-1', 'crowd-claps-2'],
  'rider.oof': ['rider-oof-2', 'rider-oof-3', 'rider-oof-4'],
  'rider.ugh': ['rider-ugh-1', 'rider-ugh-2', 'rider-ugh-3', 'rider-ugh-4'],
  'rider.whoa': ['rider-whoa-1', 'rider-whoa-2', 'rider-whoa-3'],
  'rider.yeah': ['rider-yeah-1', 'rider-yeah-2'],
  'rider.woohoo': ['rider-woohoo-1'],
  'rider.laugh': ['rider-laugh-1', 'rider-laugh-2', 'rider-laugh-3'],
  'rider.groan': ['rider-groan-1', 'rider-groan-2', 'rider-groan-3'],
}

export const TAKE_URL = (file: string) => `audio/voices/${file}.mp3`

/** Decoded takes by slot; slots fill in as their files arrive. */
export type TakeBank = Partial<Record<TakeSlot, AudioBuffer[]>>

/** The recorded slot for a shout, a group cheer or mitten claps from the chair, if there is one. */
export const CROWD_TAKE: Partial<Record<CrowdTake, TakeSlot>> = {
  woohoo: 'crowd.woohoo',
  woo: 'crowd.woo',
  yeww: 'crowd.yeww',
  ooh: 'crowd.ooh',
  whistle: 'crowd.whistle',
  group: 'crowd.group',
  claps: 'crowd.claps',
}

/**
 * The recorded slot for a rider sound. Sounds with no recording of their own
 * borrow the nearest one, so the rider does not swap throats mid-run; the
 * breaths, sniffs and sighs stay synthesized (air, not voice).
 */
export const RIDER_TAKE: Partial<Record<RiderSound, TakeSlot>> = {
  oof: 'rider.oof',
  ugh: 'rider.ugh',
  hup: 'rider.ugh',
  agh: 'rider.whoa',
  whoa: 'rider.whoa',
  groan: 'rider.groan',
  ow: 'rider.groan',
  yeah: 'rider.yeah',
  yes: 'rider.yeah',
  woo: 'rider.woohoo',
  woohoo: 'rider.woohoo',
  laugh: 'rider.laugh',
}

/** Recorded takes against the synthesized voice they replace (both are levelled alike when made). */
export const TAKE_LEVEL = 1

/**
 * Which take to play: any but the one this slot played last, so the same
 * recording never comes twice running. `random` returns 0..1.
 */
export function pickTake(count: number, last: number | undefined, random: () => number): number {
  if (count <= 1) return 0
  const span = last === undefined || last >= count ? count : count - 1
  const pick = Math.min(span - 1, Math.floor(random() * span))
  return span === count ? pick : pick >= last! ? pick + 1 : pick
}
