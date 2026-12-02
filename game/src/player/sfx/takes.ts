import type { Shout } from './crowd'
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
  | 'crowd.woohoo' | 'crowd.woo' | 'crowd.yeww' | 'crowd.ooh' | 'crowd.whistle'
  | 'rider.oof' | 'rider.ugh' | 'rider.whoa' | 'rider.yeah' | 'rider.woohoo' | 'rider.laugh' | 'rider.groan'

/** File names (no extension) of each slot's takes, under `audio/voices/`. */
export const TAKE_FILES: Record<TakeSlot, readonly string[]> = {
  'crowd.woohoo': [],
  'crowd.woo': [],
  'crowd.yeww': [],
  'crowd.ooh': [],
  'crowd.whistle': [],
  'rider.oof': [],
  'rider.ugh': [],
  'rider.whoa': [],
  'rider.yeah': [],
  'rider.woohoo': [],
  'rider.laugh': [],
  'rider.groan': [],
}

export const TAKE_URL = (file: string) => `audio/voices/${file}.mp3`

/** Decoded takes by slot; slots fill in as their files arrive. */
export type TakeBank = Partial<Record<TakeSlot, AudioBuffer[]>>

/** The recorded slot for a shout from the chair, if there is one. */
export const CROWD_TAKE: Partial<Record<Shout, TakeSlot>> = {
  woohoo: 'crowd.woohoo',
  woo: 'crowd.woo',
  yeww: 'crowd.yeww',
  ooh: 'crowd.ooh',
  whistle: 'crowd.whistle',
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
