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
  /** Degrees the lens opens with speed (between `speedFrom` and `speedTo`), as the follow camera's does; off with camera shake off or reduced motion. */
  speedFov: 6,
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
  handRaise: 0.13,
  boardHandRaise: 0.12,
  /** Hands this much further forward (m) and this much wider on skis, toward the bottom corners. */
  handForward: 0.07,
  handWide: 1.15,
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
  /**
   * Riding switch the skis point up the hill, and so did the view: you rode blind.
   * Now the head turns over a shoulder toward where you are going, as a switch skier
   * does. The turn follows the direction of travel, up to `glance` radians from the
   * skis (about 150 degrees: the ski tails stay across the bottom corner, so it still
   * reads as looking back). A snowboarder's head swaps ends whole (`boardGlance`).
   */
  glance: 2.6,
  boardGlance: Math.PI,
  /** Speeds (m/s) between which the glance comes in: standing still there is no way to be going. */
  glanceSpeedFrom: 0.8,
  glanceSpeedTo: 2,
  /** Once the head is round on one shoulder it stays there until travel is this far past straight back (radians). */
  glanceHold: 0.2,
  /** Eyes level while looking back (radians down): the slope falls away ahead of you, so less look-down than riding forward. */
  glanceLookDown: 0.22,
  /** How fast the head turns, 1/s, round and back. */
  glanceEase: 5,
  /** A target that moves less than this in a frame (radians) is followed exactly rather than eased. */
  glanceFollow: 0.3,
  /** In a real air (not a hop round) with this much spin (radians) the head comes back to the skis, so the trick reads. */
  glanceSpinOut: 0.6,
}

/** Angle from `a` to `b`, wrapped into -pi..pi. */
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

export interface GlanceInput {
  /** Riding switch (the sim's own call, so a hockey stop or a skid riding forward never turns the head). */
  switch: boolean
  /** Direction of travel in the rider's own frame: radians from the skis' tips toward their right (+X). */
  travel: number
  /** Speed over the snow, m/s. */
  speed: number
  /** Riding a snowboard. */
  board?: boolean
  /** In a real air (null on the snow): radians spun and flipped so far, and whether it is a quick hop round. */
  air?: { spin: number; flip: number; quick: boolean } | null
  /** On a chair, crashed or otherwise not riding: no glance. */
  off?: boolean
}

/**
 * The head turn riding switch: how far (radians, about the body's up axis, + toward
 * the right) the view turns from the skis' tips to look where you are going. Keeps
 * which shoulder it is on (`side`), so straight back does not flick between them.
 */
export function createGlance(knobs = FIRST_PERSON) {
  let side = 1
  let yaw = 0
  let lastWant = 0
  return {
    get yaw() {
      return yaw
    },
    /** The turn the head wants this instant, before easing. */
    want(input: GlanceInput): number {
      if (input.off || !input.switch) return 0
      const travel = wrap(input.travel)
      const away = Math.abs(travel)
      // The shoulder: the side the travel is on, held until it is clearly past straight back.
      if (Math.sign(travel) !== side && Math.PI - away > knobs.glanceHold) side = Math.sign(travel) || side
      // Travel measured round the held shoulder, 0 to 2 pi.
      const round = side > 0 ? (travel + 2 * Math.PI) % (2 * Math.PI) : (2 * Math.PI - travel) % (2 * Math.PI)
      const most = input.board ? knobs.boardGlance : knobs.glance
      // Up to `most` round, and no further than the travel: a skid or a hop round with the
      // head on the travel keeps the view still while the skis come round under it.
      let share = ramp(knobs.glanceSpeedFrom, knobs.glanceSpeedTo, input.speed)
      const air = input.air
      if (air && !air.quick) share *= 1 - ramp(knobs.glanceSpinOut * 0.5, knobs.glanceSpinOut, Math.abs(air.spin))
      if (air) share *= 1 - ramp(knobs.levelFlipFrom, knobs.levelFlipTo, Math.abs(air.flip))
      return side * Math.min(round, most) * share
    },
    /**
     * Radians to turn the view this frame, eased. The ease runs the short way round,
     * so swapping shoulders swings through straight down the hill, never up it.
     */
    step(input: GlanceInput, dt: number, snap = false): number {
      const want = this.want(input)
      if (snap) yaw = want
      else {
        // A smooth change of the target (the travel moving under a head on it, a spin
        // ramping the glance out) is followed exactly, so a hop round keeps the view
        // still; a jump (switch on or off, a shoulder swap) is eased.
        const moved = wrap(want - lastWant)
        if (Math.abs(moved) < knobs.glanceFollow) yaw = wrap(yaw + moved)
        yaw = wrap(yaw + wrap(want - yaw) * (1 - Math.exp(-knobs.glanceEase * dt)))
      }
      lastWant = want
      return yaw
    },
  }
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

/** The next lip in helmet-camera space, before the usual orientation easing.
 * Lift only when it would be high in the picture. Fade out before takeoff so
 * the rider can see the tips and the snow immediately under them again. */
export function jumpSightLift(x: number, y: number, z: number, distance: number, speed: number, board: boolean) {
  if (z >= 0 || distance >= 40 || distance <= 3 || speed <= 3) return 0
  const centred = 1 - ramp(0.3, 0.8, Math.abs(x / z))
  const approach = ramp(3, 10, distance) * (1 - ramp(28, 40, distance)) * ramp(3, 8, speed)
  const above = Math.atan2(y, -z)
  return centred * approach * Math.max(0, Math.min(board ? 0.2 : 0.16, above - 0.46))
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

/** Degrees the first-person lens opens at this speed (m/s). */
export function firstPersonSpeedFov(speed: number, knobs = FIRST_PERSON): number {
  return knobs.speedFov * ramp(knobs.speedFrom, knobs.speedTo, speed)
}

/** The pitch the view wants this instant, before easing. */
export function wantedLookDown(input: FirstPersonInput, knobs = FIRST_PERSON): number {
  if (input.airTime !== null && input.airTime >= knobs.minAir) {
    return Math.max(knobs.airLookDown, input.board ? knobs.boardLookDown : 0) + (input.grab ? knobs.grabLookDown : 0)
  }
  const t = Math.min(1, Math.max(0, (input.speed - knobs.speedFrom) / (knobs.speedTo - knobs.speedFrom)))
  return (input.board ? knobs.boardLookDown : knobs.lookDown) - knobs.speedLift * t * t * (3 - 2 * t)
}

/** A stable heading along travel and a modest downward angle toward the landing.
 * Ignore the body's roll and yaw entirely, even halfway around a cork. */
export function airSight(vx: number, vy: number, vz: number, remaining: number, gravity: number) {
  const horizontal = Math.hypot(vx, vz)
  if (horizontal < 2) return null
  const time = Number.isFinite(remaining) ? Math.min(4, Math.max(0, remaining)) : 0
  const fall = 0.5 * gravity * time - vy
  return {
    yaw: Math.atan2(-vx, -vz),
    down: Math.min(0.65, Math.max(0.22, Math.atan2(fall, horizontal) + 0.15)),
  }
}

export function createFirstPersonView(knobs = FIRST_PERSON) {
  let down = knobs.lookDown
  /** The skis' pitch with the bumps taken out, radians. */
  let slowPitch: number | null = null
  let shortPitch = 0
  return {
    /**
     * Extra radians to look down so the view nods less than the skis over bumps.
     * `pitch` is how far the skis point above level, radians.
     */
    steadyPitch(pitch: number, input: FirstPersonInput, dt: number, snap = false): number {
      const flip = ramp(knobs.levelFlipFrom, knobs.levelFlipTo, Math.abs(input.flip ?? 0))
      if (snap || slowPitch === null) slowPitch = shortPitch = pitch
      else {
        slowPitch += (pitch - slowPitch) * Math.max(flip, 1 - Math.exp(-knobs.pitchFollow * dt))
        // Smooth the fast part of a mogul hit independently. Release for
        // intentional rotations and real jumps, keeping short hops steady.
        const air = input.airTime !== null && input.airTime >= knobs.minAir
        shortPitch += (pitch - shortPitch) * (air ? 1 : Math.max(flip, 1 - Math.exp(-15 * dt)))
      }
      const target = slowPitch + knobs.bumpPitch * (shortPitch - slowPitch)
      return (pitch - target) * (1 - flip)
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
