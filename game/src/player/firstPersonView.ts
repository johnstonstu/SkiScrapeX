/**
 * First-person framing: how far the eyes look down, kept apart from Three.js so
 * it can be tested. The camera sits at the rider's eyes and looks along the
 * skis or board; this decides the pitch so the equipment is in the picture.
 */

/** Knobs for the first-person view. Angles in radians, distances in metres. */
export const FIRST_PERSON = {
  /** Vertical field of view, degrees. Wide, like a helmet camera, so the tips and both hands fit. */
  fov: 94,
  /** On a tall phone screen the lens opens up (to at most `maxFov`) so the picture is at least this wide, degrees; otherwise it is a slot. */
  minWideFov: 76,
  maxFov: 112,
  /** Look this far below the line of the skis while riding. */
  lookDown: 0.4,
  /** On a snowboard the nose is closer in, so the eyes go a little further down. */
  boardLookDown: 0.6,
  /** Less of it at speed: the eyes go further down the hill. */
  speedLift: 0.07,
  /** Speeds (m/s) between which `speedLift` comes in. */
  speedFrom: 9,
  speedTo: 24,
  /** In the air the eyes drop to the skis and the landing. */
  airLookDown: 0.6,
  /** A grab pulls the eyes a little further down, to the hand on the ski or board. */
  grabLookDown: 0.14,
  /** Hops shorter than this (bumps, rollers) do not move the view. */
  minAir: 0.16,
  /** How fast the pitch eases, 1/s: dropping after takeoff, and coming back up on landing. */
  easeDown: 5,
  easeUp: 3.2,
  /** The camera sits this far behind and above the eye point, just behind the head. The head and the body of the jacket are not drawn, so nothing is in the way. */
  back: 0.3,
  up: 0.04,
  /**
   * A snowboarder stands side-on with the head over the toe edge and near the
   * front foot, so from the eyes the nose is under the bottom of the picture. The
   * camera rides back toward the tail and in over the board (`boardCentre` of the
   * way from the eyes to the board's centre line), where the board runs up the
   * middle of the view from the front foot to the nose.
   */
  boardBack: 0.45,
  boardUp: -0.05,
  boardCentre: 0.5,
  /** How tightly the view follows the body, 1/s: on snow, and a little looser through a spin or flip. */
  follow: 14,
  airFollow: 11,
  /** Hands are raised this much (skis, snowboard) so the gloves and poles sit in the lower corners. */
  handRaise: 0.2,
  boardHandRaise: 0.12,
}

export interface FirstPersonInput {
  /** Speed over the snow, m/s. */
  speed: number
  /** Seconds in the air, or null on the snow. */
  airTime: number | null
  /** A grab is held. */
  grab: boolean
  /** Riding a snowboard. */
  board?: boolean
}

/** Vertical field of view for a screen of this width / height, degrees. */
export function firstPersonFov(aspect: number, knobs = FIRST_PERSON): number {
  const toRad = Math.PI / 360
  const forWidth = Math.atan(Math.tan(knobs.minWideFov * toRad) / Math.max(0.1, aspect)) / toRad
  return Math.min(knobs.maxFov, Math.max(knobs.fov, forWidth))
}

/** The pitch the view wants this instant, before easing. */
export function wantedLookDown(input: FirstPersonInput, knobs = FIRST_PERSON): number {
  if (input.airTime !== null && input.airTime >= knobs.minAir) {
    return Math.max(knobs.airLookDown, input.board ? knobs.boardLookDown : 0) + (input.grab ? knobs.grabLookDown : 0)
  }
  const t = Math.min(1, Math.max(0, (input.speed - knobs.speedFrom) / (knobs.speedTo - knobs.speedFrom)))
  return (input.board ? knobs.boardLookDown : knobs.lookDown) - knobs.speedLift * t * t * (3 - 2 * t)
}

export function createFirstPersonView(knobs = FIRST_PERSON) {
  let down = knobs.lookDown
  return {
    /** Radians to look below the line of the skis, eased. `snap` jumps straight there. */
    step(input: FirstPersonInput, dt: number, snap = false): number {
      const want = wantedLookDown(input, knobs)
      if (snap) down = want
      else down += (want - down) * (1 - Math.exp(-(want > down ? knobs.easeDown : knobs.easeUp) * dt))
      return down
    },
    /** How tightly the view should follow the body right now, 1/s. */
    followRate(input: FirstPersonInput): number {
      return input.airTime !== null && input.airTime >= knobs.minAir ? knobs.airFollow : knobs.follow
    },
  }
}
