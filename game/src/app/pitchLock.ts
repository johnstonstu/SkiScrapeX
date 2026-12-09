/**
 * Up or down held into the air is not a flip: a tuck (W) or the brake (S) held off a jump or a roller
 * must not turn the rider over, so pitch held from the snow reads as nothing until it is let go and
 * pushed again.
 *
 * One exception, on the regular controls: pitch pushed once crouched and held into the pop is a flip
 * being wound up (`FREESTYLE.flipThrowMin`). The sim knows which it was (`SkiState.flipLock`: held
 * from before the crouch, or no pop at all, is the tuck or the brake), so on the first frame of the
 * air its answer is taken. Without this the game zeroed that pitch for the whole air: a wound-up flip
 * was thrown but could not be held on into a double, and spin and flip held together off the lip
 * never corked, though the sim and its tests did both (found reviewing the merged 0.9.86, 2026-12-09).
 *
 * The hold-through air schemes (`SkiInput.airScheme: 'hold'`) read the stick as it stands at the lip,
 * so nothing is zeroed for them. Steer + body keeps the plain rule.
 *
 * Pure: no DOM.
 */
export interface PitchLockState {
  grounded: boolean
  /** In a real air (not on a rail). */
  air: unknown
  /** The sim's own lock: this pitch was held from before the crouch, or the takeoff had no pop. */
  flipLock: boolean
}

export interface PitchLockOptions {
  /** A hold-through air scheme is on: the sim decides what a held stick means. */
  hold?: boolean
  /** Steer + body controls. */
  twoStick?: boolean
}

/** Pitch past this is a deliberate push (the sim's `FREESTYLE.pressThreshold`). */
const PUSHED = 0.5

export function createPitchLock() {
  let locked = false
  /** The next frame off the snow is the first of its air. */
  let fresh = true
  return {
    /** The pitch to hand the sim this frame. */
    apply(pitch: number, state: PitchLockState | null | undefined, options: PitchLockOptions = {}): number {
      if (!state || state.grounded) {
        locked = Boolean(pitch)
        fresh = true
        return pitch
      }
      if (locked && !pitch) locked = false
      if (fresh) {
        fresh = false
        if (locked && !options.twoStick && state.air && !state.flipLock && Math.abs(pitch) > PUSHED) locked = false
      }
      return locked && !options.hold ? 0 : pitch
    },
    get locked() {
      return locked
    },
  }
}
