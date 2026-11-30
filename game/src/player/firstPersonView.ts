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
  /**
   * Eyes level. The skis roll with every mogul and across a side hill, and the
   * view used to roll with them (on Kristi's bumps the horizon swung up to 39
   * degrees, 13 on average). A skier's head stays upright while the legs take
   * the terrain, so the view takes this share of its roll out, on the snow and
   * in plain airs: the horizon still leans a little with the hill. Deep tilts,
   * flips and a view looking almost straight down keep all of it (`level*`), so
   * tricks still turn the picture.
   */
  level: 0.75,
  /** Roll, radians, over which the levelling lets go (inverts, corks). */
  levelRollFrom: 0.8,
  levelRollTo: 1.3,
  /** Flip turned so far, radians, over which the levelling and the pitch steadying let go, so a flip tumbles the view. */
  levelFlipFrom: 0.3,
  levelFlipTo: 0.9,
  /** How straight up or down the view looks (|up component|) over which the levelling lets go: roll means nothing there. */
  levelSteepFrom: 0.9,
  levelSteepTo: 0.98,
  /**
   * The skis also pitch up and down over every bump and the head much less: the
   * view keeps this share of a quick change of pitch. Slow ones, onto a steeper
   * pitch or over a roll, come through whole within a second (`pitchFollow`, 1/s).
   */
  bumpPitch: 0.4,
  pitchFollow: 3,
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
  /** Radians of flip turned so far in this air (0 on the snow). */
  flip?: number
}

const ramp = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Share of the view's roll to take out this instant (0 to `level`). `roll` is the
 * picture's tilt in radians, `forwardUp` the up component of the line of sight.
 */
export function levelShare(roll: number, forwardUp: number, input: FirstPersonInput, knobs = FIRST_PERSON): number {
  const deep = ramp(knobs.levelRollFrom, knobs.levelRollTo, Math.abs(roll))
  const steep = ramp(knobs.levelSteepFrom, knobs.levelSteepTo, Math.abs(forwardUp))
  const flip = ramp(knobs.levelFlipFrom, knobs.levelFlipTo, Math.abs(input.flip ?? 0))
  return knobs.level * (1 - deep) * (1 - steep) * (1 - flip)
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
  /** The skis' pitch with the bumps taken out, radians. */
  let slowPitch: number | null = null
  return {
    /**
     * Extra radians to look down so the view nods less than the skis over bumps.
     * `pitch` is how far the skis point above level, radians.
     */
    steadyPitch(pitch: number, input: FirstPersonInput, dt: number, snap = false): number {
      const flip = ramp(knobs.levelFlipFrom, knobs.levelFlipTo, Math.abs(input.flip ?? 0))
      if (snap || slowPitch === null) slowPitch = pitch
      else slowPitch += (pitch - slowPitch) * Math.max(flip, 1 - Math.exp(-knobs.pitchFollow * dt))
      return (1 - knobs.bumpPitch) * (pitch - slowPitch) * (1 - flip)
    },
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
