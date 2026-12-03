/**
 * Two feels for the same mountain.
 *
 * - `sim`: the baseline numbers in `FREESTYLE`. Steer + body controls ride this: what the rider
 *   gets out is what the thumbs put in (a thrown spin keeps going, a pop is an ollie's worth).
 * - `arcade`: the regular controls (one stick, keys, touch). Bigger pops, air that answers at
 *   once, a longer snap to a landable angle, and landings that forgive more and cost less.
 *
 * Each number scales (or replaces) its baseline. The snow itself (grip, turn shape, speed) is the
 * same in both for now: only the pop, the air and the landing differ.
 */
export interface Feel {
  /** Pop speed, times the baseline. */
  pop: number
  /** Share of full rotation authority with no wind-up (baseline `FREESTYLE.airAuthority`). */
  airAuthority: number
  /** How fast spins and flips pick up and stop, times the baseline. */
  rotationAccel: number
  /** Seconds before landing in which rotation snaps to a landable angle (baseline `FREESTYLE.assistWindow`). */
  assistWindow: number
  /** Landing grades: how far off (spin and flip, degrees) and how hard (fall height) each allows, times the baseline. */
  landingSlack: number
  /** Share of the speed a sketchy landing would scrub that it still scrubs. */
  sketchyScrub: number
}

export type FeelName = 'sim' | 'arcade'

export const FEEL: Readonly<Record<FeelName, Feel>> = {
  sim: { pop: 1, airAuthority: 0.6, rotationAccel: 1, assistWindow: 0.6, landingSlack: 1, sketchyScrub: 1 },
  arcade: { pop: 1.3, airAuthority: 0.9, rotationAccel: 1.35, assistWindow: 0.85, landingSlack: 1.3, sketchyScrub: 0.5 },
}
