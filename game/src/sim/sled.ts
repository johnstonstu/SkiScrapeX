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
 *
 * Loose snow (2026-12-01) turns it from a car into something closer to a ski. Where the stage
 * says the snow ahead is loose (`env.looseDepth`), the sled settles into it when slow and rides
 * up on top as it speeds up (planing), pays drag for the snow it packs and pushes, and its skis
 * float, so it turns mostly by rolling onto its edge: the lean sets the turn, like an edged ski,
 * and on a sidehill a sled left flat falls off down the hill unless it is leaned into the slope.
 * Packed snow (the sled trail, crust, old tracks) still rides on the skis as before.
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
  // Loose snow (2026-12-01, first guesses, tuned against bot runs on the backcountry face).
  /** Loose snow this deep or more handles as full powder, metres. */
  powderDepth: 0.3,
  /** Share of the loose snow a stopped sled settles into (down on its belly). */
  sinkShare: 0.85,
  /** Speed where riding up on top halves the sink, m/s (about 25 km/h). */
  planeSpeed: 7,
  /** Seconds for the sink to follow. */
  sinkTime: 0.35,
  /** Packing snow under the belly: m/s² per m² of sink (slow going when it is down in it). */
  compaction: 8,
  /** The nose and skis pushing snow aside: m/s² per metre of sink per (m/s)². */
  plow: 0.03,
  /** A spinning track digs itself in when slow, metres a second. */
  dig: 0.2,
  /** From a stop in loose snow the track slips until it has some speed: share of its grip lost. */
  softLaunch: 0.25,
  /** Side grip lost in loose snow, as a share. */
  softSideGrip: 0.12,
  /** Side grip an edge adds in loose snow, leaned into the push it holds (times the sine of the lean). */
  edgeGrip: 0.4,
  /** Most lean onto the edge in loose snow and on packed snow, radians (about 34 and 10 degrees). */
  leanSoft: 0.6,
  leanFirm: 0.18,
  /** How fast the lean follows, 1/s (the weight goes over in about a fifth of a second). */
  leanResponse: 5,
  /** Share of the lean a sidehill needs that the rider puts in unasked; the player adds the rest. */
  sidehillAssist: 0.75,
  /** In loose snow the skis float: the bars keep this share of their bite. */
  barsInPowder: 0.35,
  /** The gas lifts the skis from low speed (a wheelie): most lift, radians, and how fast it comes up, 1/s. */
  liftMax: 0.14,
  liftResponse: 6,
  /** Speed by which the gas no longer lifts the skis, m/s. */
  liftSpeed: 9,
  /** In the air the bars lean the sled over (a whip), radians; landing still leaned over knocks this much per radian per m/s. */
  airLeanMax: 0.5,
  rollKnock: 0.2,
} as const

export interface SledInput {
  /** 0..1 */
  throttle: number
  /** 0..1: brake while moving forward, reverse once stopped. */
  brake: number
  /** -1..1: positive turns to the rider's right (heading increases). */
  steer: number
  /** Parking brake: the brake holds the sled and never reverses it. */
  park?: boolean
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
  /** Leaned onto its edge, radians from flat on the snow: + is the rider's right side down. */
  roll: number
  /** How deep it rides in loose snow, metres. */
  sink: number
  /** Loose snow ahead of it, metres (0 on packed snow), smoothed. */
  depth: number
  /** 0 on packed snow .. 1 in deep loose snow: how much it handles like a ski. */
  powder: number
  /** Skis lifted off the snow on the gas, radians (a wheelie). */
  lift: number
  /** 0..1, carving hard on its edge in loose snow (the spray and the sound read it). */
  carve: number
  /** Gravity across the sled, m/s² (+ pulls to the rider's right): what a sidehill lean holds against. */
  sidePull: number
}

export interface SledEnv {
  /** A tree trunk or a building at a point, inside `radius`. */
  blocked?: (x: number, z: number, radius: number) => boolean
  /** Loose snow at a point, metres (0 on packed snow). Without it the snow is packed everywhere. */
  looseDepth?: (x: number, z: number) => number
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
    roll: 0,
    sink: 0,
    depth: 0,
    powder: 0,
    lift: 0,
    carve: 0,
    sidePull: 0,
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
  // The snow it is about to ride into: ahead of the skis (behind it in reverse), not its own fresh track.
  if (env.looseDepth) {
    const ahead = state.forward < -0.5 ? -1.6 : 1.6
    const loose = Math.max(0, env.looseDepth(state.x - Math.sin(state.heading) * ahead, state.z + Math.cos(state.heading) * ahead))
    state.depth += (loose - state.depth) * Math.min(1, Math.min(dt, 0.1) / 0.2)
  } else state.depth = 0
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
    s.sidePull = gs
    const sp = Math.abs(vf)
    // Loose snow: settle in when slow, ride up on top when fast; a spinning track digs itself in.
    const powder = clamp(s.depth / SLED.powderDepth, 0, 1)
    s.powder = powder
    if (s.depth > 0.02) {
      const settle = (s.depth * SLED.sinkShare) / (1 + (Math.hypot(vf, vs) / SLED.planeSpeed) ** 2)
      s.sink += (settle - s.sink) * Math.min(1, h / SLED.sinkTime)
      if (s.spinning && sp < 4) s.sink = Math.min(s.depth, s.sink + SLED.dig * h)
    } else s.sink = Math.max(0, s.sink - h * 1.5)
    // The gas lifts the skis from low speed; they come down as it gets going.
    const liftWant = throttle > 0 && vf > -0.5 ? throttle * SLED.liftMax * clamp(1 - sp / SLED.liftSpeed, 0, 1) : 0
    s.lift += (liftWant - s.lift) * Math.min(1, h * SLED.liftResponse * (liftWant > s.lift ? 1 : 1.5))
    const skisUp = clamp(s.lift / SLED.liftMax, 0, 1)
    // The drive: power limited, launch capped, grip capped (a track slips a while from a stop in loose snow).
    const reversing = brake > 0 && throttle === 0 && vf < 0.6 && !input.park
    let drive = 0
    if (throttle > 0) drive = throttle * Math.min(SLED.launch, SLED.power / Math.max(2.5, sp))
    else if (reversing) drive = vf > -SLED.reverseSpeed ? -brake * SLED.reversePull : 0
    const grip = SLED.trackGrip * press * (1 - SLED.softLaunch * powder * clamp(1 - sp / 5, 0, 1))
    s.spinning = Math.abs(drive) > grip
    drive = clamp(drive, -grip, grip)
    // Resistances along the sled, against the motion: rolling, air, engine braking, the brake, and the snow it packs and pushes.
    const snow = s.sink > 0.005 ? SLED.compaction * s.sink * s.sink * Math.min(1, sp / 2) + SLED.plow * s.sink * vf * vf * (1 - 0.5 * skisUp) : 0
    const resist = SLED.rolling + SLED.aero * vf * vf + snow + (throttle === 0 && !reversing ? SLED.engineBrake * Math.min(1, sp / 3) : 0) + (!reversing && brake > 0 ? brake * SLED.brake : 0)
    const along = drive + gf
    vf += along * h
    // Drag and brakes only slow the sled; they never push it back.
    const slow = resist * h
    if (Math.abs(vf) <= slow) {
      // Stopped: the brake and the track hold it unless gravity beats static grip.
      vf = Math.abs(along) > SLED.trackGrip * press * 0.9 ? vf : 0
    } else vf -= Math.sign(vf) * slow
    // Sideways: gravity across the slope, and the slide left from turning, against the grip of the skis and track.
    // Loose snow holds less, unless the sled is leaned into the push it needs (a turn, or the hill on a sidehill).
    const push = vf * s.yawRate - gs
    const edge = push * s.roll > 0 ? SLED.edgeGrip * powder * Math.abs(Math.sin(s.roll)) : 0
    const sideGrip = SLED.sideGrip * (1 - SLED.softSideGrip * powder) + edge
    vs += gs * h
    const hold = sideGrip * press * h
    vs -= Math.sign(vs) * Math.min(hold, Math.abs(vs))
    s.slip = vs
    if (vf > 0) vf = Math.max(0, vf - SLED.driftScrub * Math.min(6, Math.abs(vs)) * h)
    // Back into the world on these axes; the turn below swings the sled under the velocity, so
    // next step part of it is sideways and the grip has to bring it round.
    s.vx = forward.x * vf + side.x * vs
    s.vy = forward.y * vf + side.y * vs
    s.vz = forward.z * vf + side.z * vs
    // The lean: the bars send the weight over (more in loose snow, where it is how a sled turns), and
    // on a sidehill the rider tips it into the slope by themselves, most of the way.
    const moving = vf > 0 ? smoothstep(1.5, 7, vf) : 0
    const room = (SLED.leanFirm + (SLED.leanSoft - SLED.leanFirm) * powder) * moving
    const balance = clamp(Math.atan2(-gs, press), -0.6, 0.6) * (vf > 0 ? smoothstep(1, 4, vf) : 0) * (0.3 + 0.7 * powder)
    const rollWant = clamp(steer * room + SLED.sidehillAssist * balance, -0.8, 0.8)
    s.roll += (rollWant - s.roll) * Math.min(1, h * SLED.leanResponse)
    // Steering: the bars need speed, are softer at the top end and reversed in reverse, and lose their
    // bite when the skis float in loose snow or lift on the gas. In loose snow the lean turns it: like an
    // edged ski the turn is the lean, and a sled flat on a sidehill falls off down the slope.
    const authority = Math.min(1, sp / SLED.turnFullSpeed) * (1 - (1 - SLED.turnAtSpeed) * clamp((sp - SLED.turnFullSpeed) / 21, 0, 1))
    const gripTurn = (sideGrip * press * SLED.driftMargin) / Math.max(1, sp)
    const bite = (1 - (1 - SLED.barsInPowder) * powder) * (1 - 0.6 * skisUp)
    const bars = steer * Math.min(SLED.turnRate * authority, gripTurn) * bite * Math.sign(vf || 1)
    const edged = vf > 0 ? (powder * smoothstep(1.5, 5, vf) * (press * Math.tan(s.roll) + gs)) / Math.max(vf, 3) : 0
    const wantYaw = clamp(bars + edged, -gripTurn, gripTurn)
    s.yawRate += (wantYaw - s.yawRate) * Math.min(1, h * SLED.yawResponse)
    s.heading = wrap(s.heading + s.yawRate * h)
    s.forward = vf
    s.carve = powder * clamp(Math.abs(s.roll) / 0.45, 0, 1) * smoothstep(4, 12, vf)
    s.trackTravel += (s.spinning ? Math.sign(drive) * Math.max(Math.abs(vf), 6) : vf) * h
  } else {
    s.vy -= G * h
    const drag = SLED.aero * s.speed
    s.vx -= s.vx * drag * h
    s.vz -= s.vz * drag * h
    s.airTime += h
    s.spinning = false
    s.sink = 0
    s.lift = Math.max(0, s.lift - h * 0.6)
    s.carve = 0
    s.airPitchRate += (throttle * SLED.airNoseUp - brake * SLED.airNoseDown - s.airPitchRate * 1.5) * h
    s.airPitch = clamp(s.airPitch + s.airPitchRate * h, -SLED.airPitchMax, SLED.airPitchMax)
    // The bars lean it over in the air (a whip); let go and it comes back level.
    s.roll += (steer * SLED.airLeanMax - s.roll) * Math.min(1, h * 2.5)
    s.trackTravel += throttle * 12 * h
  }

  // Engine note: follows the track speed, flares when the track spins or flies, and labours when it is down in deep snow.
  const bog = s.grounded && throttle > 0 ? clamp(s.sink / 0.3, 0, 1) * clamp(1 - Math.abs(s.forward) / 8, 0, 1) : 0
  const wantRpm = clamp(0.12 + (Math.abs(s.forward) / 28) * 0.75 + throttle * (s.grounded && !s.spinning ? 0.15 : 0.45) + bog * 0.2, 0, 1)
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
    // Landing: lose the speed into the snow, keep the rest. Nose first or still leaned over knocks harder,
    // and in loose snow the sled buries itself (deeper still nose first) and loses speed to it.
    const n = next.normal
    const into = -(s.vx * n.x + s.vy * n.y + s.vz * n.z)
    const flat = Math.hypot(s.vx, s.vz)
    s.impact = Math.max(s.impact, into + Math.abs(s.airPitch) * SLED.pitchKnock * flat + Math.abs(s.roll) * SLED.rollKnock * flat)
    const powder = clamp(s.depth / SLED.powderDepth, 0, 1)
    const noseIn = Math.max(0, -s.airPitch - 0.15)
    s.sink = Math.min(s.depth, Math.min(0.25, Math.max(0, into) * 0.03) + noseIn * 0.5 * powder)
    const keep = 1 - Math.min(0.45, noseIn * 1.4 * powder)
    s.vx *= keep
    s.vy *= keep
    s.vz *= keep
    s.airPitch = 0
    s.airPitchRate = 0
    s.yawRate = 0
    s.roll *= 0.5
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
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const angleDiff = (a: number, b: number) => wrap(a - b)
