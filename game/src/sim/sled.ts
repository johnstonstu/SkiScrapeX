import type { SampleTerrain, SurfaceSample } from './slopes'
import type { Vec3 } from './vec'

/**
 * The snowmobile: a tracked sled that drives anywhere the snow is not too steep.
 * Like the ski model it reads only `sampleTerrain(x, z)`, so it does not know about Three.js.
 *
 * The model is a point on the snow with a heading. Each step the drive, the brake, gravity
 * along the slope and drag act along the sled; the skis and the track hold it sideways
 * until the side slope is too steep; steering turns the heading at a rate that needs some
 * speed (a sled cannot pivot on the spot). The engine is power limited (slower as it climbs)
 * and the track is grip limited (past about 35 degrees it digs in and slides back).
 * Over a crest it leaves the snow and flies until it lands.
 */

export const SLED = {
  /** Engine power per kilogram, W/kg: sets top speed on the flat and how fast it climbs. */
  power: 110,
  /** Most the track can push, as a share of the weight pressing into the snow (grip limit). */
  trackGrip: 0.74,
  /** Most the drive can add at low speed, m/s² (a standing start). */
  launch: 7.5,
  /** Rolling drag of the track and skis in snow, m/s². */
  rolling: 0.45,
  /** Air drag: decel = k v². Top speed on the flat about 110 km/h. */
  aero: 0.0032,
  /** Engine braking with the throttle closed, m/s². */
  engineBrake: 0.9,
  /** Brake decel, m/s². */
  brake: 7,
  /** Reverse: top speed and pull, m/s and m/s². */
  reverseSpeed: 4.5,
  reversePull: 3,
  /** Sideways hold of the skis and track, as a share of the weight into the snow. */
  sideGrip: 0.95,
  // Feel (2026-11-30, first guess): sideGrip now also limits turning, so the sled holds a turn
  // up to about 0.9 g and drifts its tail out past that instead of turning on rails.
  /** How fast the turn rate follows the bars, 1/s (a sled has weight to swing round). */
  yawResponse: 7,
  /** Turning can ask this much more sideways pull than the grip gives: the margin is the drift (first guess). */
  driftMargin: 1.2,
  /** A sideways slide scrubs speed: m/s² per m/s of slide (first guess), so a drift costs you. */
  driftScrub: 0.35,
  /**
   * In the air: throttle spins the track and lifts the nose, the brake stops it and drops
   * the nose (rad/s², first guesses). A nose far from the snow's angle lands hard.
   */
  airNoseUp: 1.1,
  airNoseDown: 1.6,
  airPitchMax: 0.7,
  /** Landing knock per radian of nose mismatch per m/s of speed. */
  pitchKnock: 0.25,
  /** Turn rate at the best speed, rad/s, and the speed where steering reaches it. */
  turnRate: 1.55,
  turnFullSpeed: 7,
  /** Turn rate falls to this share at top speed. */
  turnAtSpeed: 0.5,
  /** A step up the sled can climb in one go, metres; more is a wall (a cliff face, a block). */
  stepUp: 0.7,
  /** Above the snow by this much the sled is flying. */
  airGap: 0.08,
  /** Half the length and width of the footprint, metres (for its pitch and roll on the snow). */
  halfLength: 1.45,
  halfWidth: 0.55,
} as const

export interface SledInput {
  /** 0..1 */
  throttle: number
  /** 0..1: brake while moving forward, reverse once stopped. */
  brake: number
  /** -1..1: positive turns to the rider's right (heading increases). */
  steer: number
}

export interface SledState {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Map bearing, radians. 0 faces +Z, positive turns right (as the skier). */
  heading: number
  /** Signed speed along the heading on the snow, m/s (negative in reverse). */
  forward: number
  /** Full speed, m/s. */
  speed: number
  grounded: boolean
  /** Seconds in the air on the current jump (0 on the snow). */
  airTime: number
  /** Smoothed engine: 0 idle, 1 flat out. */
  rpm: number
  /** Throttle being asked for, 0..1, smoothed (what the exhaust note follows). */
  load: number
  /** The track is spinning in the snow: more power than grip. */
  spinning: boolean
  /** Metres the track has turned, for drawing the lugs. */
  trackTravel: number
  /** Steering shown on the bars, -1..1, smoothed. */
  steerShown: number
  /** Turn rate now, rad/s (follows the bars with some lag). */
  yawRate: number
  /** Sideways speed on the snow, m/s: the tail drifting out of a hard turn. */
  slip: number
  /** In the air, the nose above (+) or below (-) where it took off, radians; 0 on the snow. */
  airPitch: number
  airPitchRate: number
  /** Up direction of the footprint on the snow (smoothed), for drawing and the rider. */
  up: Vec3
  /** Last landing or knock, m/s into the snow or wall; the view and sound read and clear it. */
  impact: number
  /** Hit something it cannot drive over this step (tree, wall, map edge). */
  blocked: boolean
  time: number
}

export interface SledEnv {
  /** A tree trunk or a building at a point, inside `radius`. */
  blocked?: (x: number, z: number, radius: number) => boolean
}

const G = 9.81
const STEP = 1 / 120

export function createSled(x: number, z: number, heading: number, sample: SampleTerrain): SledState {
  const ground = sample(x, z)
  return {
    x,
    y: ground?.height ?? 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    forward: 0,
    speed: 0,
    grounded: true,
    airTime: 0,
    rpm: 0,
    load: 0,
    spinning: false,
    trackTravel: 0,
    steerShown: 0,
    yawRate: 0,
    slip: 0,
    airPitch: 0,
    airPitchRate: 0,
    up: ground ? { ...ground.normal } : { x: 0, y: 1, z: 0 },
    impact: 0,
    blocked: false,
    time: 0,
  }
}

/** Put a parked sled somewhere else, standing still on the snow. */
export function placeSled(state: SledState, x: number, z: number, heading: number, sample: SampleTerrain): void {
  Object.assign(state, createSled(x, z, heading, sample), { time: state.time, trackTravel: state.trackTravel })
}

/** Tangent axes on the snow for a heading: forward along the bearing, side to the rider's right. */
export function sledAxes(heading: number, n: Vec3) {
  const fx = -Math.sin(heading)
  const fz = Math.cos(heading)
  const forward = norm({ x: fx, y: -(n.x * fx + n.z * fz) / Math.max(0.05, n.y), z: fz })
  // right = forward × up
  const side = norm({ x: forward.y * n.z - forward.z * n.y, y: forward.z * n.x - forward.x * n.z, z: forward.x * n.y - forward.y * n.x })
  return { forward, side }
}

/** Footprint up: the plane through the snow under the nose, tail and both sides. */
export function footprintUp(sample: SampleTerrain, x: number, z: number, heading: number, fallback: Vec3): Vec3 {
  const fx = -Math.sin(heading)
  const fz = Math.cos(heading)
  const sx = -fz
  const sz = fx
  const L = SLED.halfLength
  const W = SLED.halfWidth
  const nose = sample(x + fx * L, z + fz * L)
  const tail = sample(x - fx * L, z - fz * L)
  const left = sample(x - sx * W, z - sz * W)
  const right = sample(x + sx * W, z + sz * W)
  if (!nose || !tail || !left || !right) return fallback
  // Slopes along and across, from the four heights; the normal is (-dh/dx, 1, -dh/dz).
  const along = (nose.height - tail.height) / (2 * L)
  const across = (right.height - left.height) / (2 * W)
  // d h / d x = along * fx + across * sx (the two axes are orthonormal on the map).
  const dhdx = along * fx + across * sx
  const dhdz = along * fz + across * sz
  return norm({ x: -dhdx, y: 1, z: -dhdz })
}

/**
 * Advance the sled by `dt` seconds (sub-stepped). Returns false when the sled is off the map
 * (it is put back where it was).
 */
export function stepSled(state: SledState, input: SledInput, sample: SampleTerrain, dt: number, env: SledEnv = {}): boolean {
  state.blocked = false
  let left = Math.min(dt, 0.1)
  let onMap = true
  while (left > 1e-6) {
    const h = Math.min(STEP, left)
    onMap = substep(state, input, sample, h, env) && onMap
    left -= h
  }
  state.speed = Math.hypot(state.vx, state.vy, state.vz)
  return onMap
}

function substep(s: SledState, input: SledInput, sample: SampleTerrain, h: number, env: SledEnv): boolean {
  s.time += h
  const throttle = clamp(input.throttle, 0, 1)
  const brake = clamp(input.brake, 0, 1)
  const steer = clamp(input.steer, -1, 1)
  s.steerShown += (steer - s.steerShown) * Math.min(1, h * 10)
  s.load += (throttle - s.load) * Math.min(1, h * 8)

  const here = sample(s.x, s.z)
  if (!here) return false

  if (s.grounded) {
    const n = here.normal
    const { forward, side } = sledAxes(s.heading, n)
    let vf = s.vx * forward.x + s.vy * forward.y + s.vz * forward.z
    let vs = s.vx * side.x + s.vy * side.y + s.vz * side.z
    // Gravity along the snow, and how hard the sled presses into it.
    const gf = -G * forward.y
    const gs = -G * side.y
    const press = G * n.y
    // The drive: power limited, launch capped, grip capped.
    const reversing = brake > 0 && throttle === 0 && vf < 0.6
    let drive = 0
    if (throttle > 0) drive = throttle * Math.min(SLED.launch, SLED.power / Math.max(2.5, Math.abs(vf)))
    else if (reversing) drive = vf > -SLED.reverseSpeed ? -brake * SLED.reversePull : 0
    const grip = SLED.trackGrip * press
    s.spinning = Math.abs(drive) > grip
    drive = clamp(drive, -grip, grip)
    // Resistances along the sled, against the motion.
    const resist = SLED.rolling + SLED.aero * vf * vf + (throttle === 0 && !reversing ? SLED.engineBrake * Math.min(1, Math.abs(vf) / 3) : 0) + (!reversing && brake > 0 ? brake * SLED.brake : 0)
    const along = drive + gf
    vf += along * h
    // Drag and brakes only slow the sled; they never push it back.
    const slow = resist * h
    if (Math.abs(vf) <= slow) {
      // Stopped: the brake and the track hold it unless gravity beats static grip.
      vf = Math.abs(along) > grip * 0.9 ? vf : 0
    } else vf -= Math.sign(vf) * slow
    // Sideways: gravity across the slope, and the slide left from turning, against the grip of the skis and track.
    vs += gs * h
    const hold = SLED.sideGrip * press * h
    vs -= Math.sign(vs) * Math.min(hold, Math.abs(vs))
    s.slip = vs
    if (vf > 0) vf = Math.max(0, vf - SLED.driftScrub * Math.min(6, Math.abs(vs)) * h)
    // Back into the world on these axes; the turn below swings the sled under the velocity, so
    // next step part of it is sideways and the grip has to bring it round.
    s.vx = forward.x * vf + side.x * vs
    s.vy = forward.y * vf + side.y * vs
    s.vz = forward.z * vf + side.z * vs
    // Steering: needs speed, softer at the top end, reversed in reverse; the turn rate builds and eases.
    const sp = Math.abs(vf)
    const authority = Math.min(1, sp / SLED.turnFullSpeed) * (1 - (1 - SLED.turnAtSpeed) * clamp((sp - SLED.turnFullSpeed) / 21, 0, 1))
    const gripTurn = (SLED.sideGrip * press * SLED.driftMargin) / Math.max(1, sp)
    const wantYaw = steer * Math.min(SLED.turnRate * authority, gripTurn) * Math.sign(vf || 1)
    s.yawRate += (wantYaw - s.yawRate) * Math.min(1, h * SLED.yawResponse)
    s.heading = wrap(s.heading + s.yawRate * h)
    s.forward = vf
    s.trackTravel += (s.spinning ? Math.sign(drive) * Math.max(Math.abs(vf), 6) : vf) * h
  } else {
    s.vy -= G * h
    const drag = SLED.aero * s.speed
    s.vx -= s.vx * drag * h
    s.vz -= s.vz * drag * h
    s.airTime += h
    s.spinning = false
    s.airPitchRate += (throttle * SLED.airNoseUp - brake * SLED.airNoseDown - s.airPitchRate * 1.5) * h
    s.airPitch = clamp(s.airPitch + s.airPitchRate * h, -SLED.airPitchMax, SLED.airPitchMax)
    s.trackTravel += throttle * 12 * h
  }

  // Engine note: follows the track speed, and flares when the track spins or flies.
  const wantRpm = clamp(0.12 + Math.abs(s.forward) / 28 * 0.75 + throttle * (s.grounded && !s.spinning ? 0.15 : 0.45), 0, 1)
  s.rpm += (wantRpm - s.rpm) * Math.min(1, h * (wantRpm > s.rpm ? 6 : 3))

  const px = s.x
  const py = s.y
  const pz = s.z
  const nx = s.x + s.vx * h
  const nz = s.z + s.vz * h
  const next = sample(nx, nz)
  if (!next) {
    stop(s)
    return false
  }
  // Trees and buildings: a knock back and a stop.
  if (env.blocked?.(nx + -Math.sin(s.heading) * 1.2 * Math.sign(s.forward || 1), nz + Math.cos(s.heading) * 1.2 * Math.sign(s.forward || 1), 0.7)) {
    bump(s)
    return true
  }
  let ny = s.y + s.vy * h
  if (s.grounded) {
    // A wall: more step up than the sled can climb.
    if (next.height - py > SLED.stepUp + Math.max(0, s.vy * h)) {
      bump(s)
      return true
    }
    if (ny > next.height + SLED.airGap && s.vy > -1) {
      // Over a crest: keep the velocity and fly.
      s.grounded = false
      s.airTime = 0
    } else {
      ny = next.height
      reproject(s, next)
    }
  } else if (ny <= next.height) {
    // Landing: lose the speed into the snow, keep the rest.
    const n = next.normal
    const into = -(s.vx * n.x + s.vy * n.y + s.vz * n.z)
    s.impact = Math.max(s.impact, into + Math.abs(s.airPitch) * SLED.pitchKnock * Math.hypot(s.vx, s.vz))
    s.airPitch = 0
    s.airPitchRate = 0
    s.yawRate = 0
    ny = next.height
    s.grounded = true
    reproject(s, next)
    // The sled swings round toward where it is going on a landing.
    const travel = Math.atan2(-s.vx, s.vz)
    if (Math.hypot(s.vx, s.vz) > 2 && Math.abs(angleDiff(travel, s.heading)) < Math.PI / 2) s.heading = wrap(s.heading + angleDiff(travel, s.heading) * 0.5)
  } else if (next.height - ny > SLED.stepUp && py - next.height < 0) {
    // Flew into a face.
    bump(s)
    return true
  }
  s.x = nx
  s.z = nz
  s.y = ny
  s.up = blendUp(s.up, footprintUp(sample, s.x, s.z, s.heading, next.normal), s.grounded ? Math.min(1, h * 14) : Math.min(1, h * 1.5))
  void px
  void pz
  return true
}

/** Keep the speed but lay the velocity onto the snow. */
function reproject(s: SledState, ground: SurfaceSample) {
  const n = ground.normal
  const into = s.vx * n.x + s.vy * n.y + s.vz * n.z
  if (into < 0) {
    s.vx -= n.x * into
    s.vy -= n.y * into
    s.vz -= n.z * into
  }
}

function bump(s: SledState) {
  s.impact = Math.max(s.impact, Math.abs(s.forward) + Math.max(0, -s.vy))
  s.blocked = true
  // A small knock back, then still.
  const back = -Math.sign(s.forward || 1) * Math.min(1.5, Math.abs(s.forward) * 0.15)
  s.vx = -Math.sin(s.heading) * back
  s.vz = Math.cos(s.heading) * back
  s.vy = 0
  s.forward = back
}

function stop(s: SledState) {
  s.vx = s.vy = s.vz = 0
  s.forward = 0
  s.blocked = true
}

function blendUp(a: Vec3, b: Vec3, t: number): Vec3 {
  return norm({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
}

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / l, y: v.y / l, z: v.z / l }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const angleDiff = (a: number, b: number) => wrap(a - b)
