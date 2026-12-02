import { describe, expect, it } from 'vitest'
import { FIXED_DT, SURFACES, createSkiState, createSteadySlope, stepSkier, type SkiEnv, type SkiInput, type SkiState } from '../src/sim'
import { LEGS, legEffects, legPose, readLegs, type LegInput } from '../src/sim/legs'
import { FREESTYLE, heldPose, newAir, stepRotation, trickName, trickPoints } from '../src/sim/freestyle'
import { hopToLine } from '../src/sim/skier'
import { createTwoStick, type Sticks } from '../src/player/twoStick'
import { describe as describeLegs, phaseTarget } from '../src/ui/legsHud'

/**
 * Two-stick skis (experimental, sim/legs.ts): each stick one ski. `npm run tune` prints the
 * wider tables (tuning/twoStick.test.ts).
 */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function rider(pitch: number, kmh: number, heading = 0) {
  const slope = createSteadySlope(pitch, { width: 8000, depth: 8000 })
  const s = createSkiState({ x: 3000, z: 200, heading })
  s.y = slope.sampleTerrain(s.x, s.z)!.height
  const v = kmh / 3.6
  const c = Math.cos((pitch * Math.PI) / 180)
  s.vx = -Math.sin(heading) * c * v
  s.vz = Math.cos(heading) * c * v
  s.vy = -Math.sin((pitch * Math.PI) / 180) * v
  s.speed = v
  return { s, slope }
}

/** Pad axes from per-ski values: fore is + toward the tip (up on the stick, which the pad reports as -y). */
const ski = (tipL: number, tipR: number, foreL = 0, foreR = foreL): Sticks => ({ lx: tipL, ly: -foreL, rx: tipR, ry: -foreR })

/** Thumbs through the game's own reader, 60 frames a second, two sim steps a frame. */
function play(s: SkiState, terrain: ReturnType<typeof rider>['slope']['sampleTerrain'], thumbs: (t: number) => Sticks, seconds: number, each?: () => void, env: SkiEnv = {}) {
  const reader = createTwoStick()
  for (let t = 0; t < seconds; t += 1 / 60) {
    const read = reader.read(thumbs(t), t)
    const input: SkiInput = { steer: read.steer, brake: 0, tuck: read.tuck, jump: read.jump, noPop: read.noPop, pitch: read.pitch, legs: read.legs }
    for (let k = 0; k < 2; k++) {
      stepSkier(s, input, terrain, FIXED_DT, env)
      each?.()
    }
  }
}

describe('two-stick skis: the ski model', () => {
  it('both sticks together ski exactly like one stick', () => {
    const steer = (t: number) => (t < 1 ? 0 : Math.sin(t * 2.4) * 0.9)
    const brake = (t: number) => (t > 6 && t < 6.6 ? 1 : 0)
    const a = rider(20, 45)
    const b = rider(20, 45)
    for (let t = 0; t < 9; t += FIXED_DT) {
      const one: SkiInput = { steer: steer(t), brake: brake(t), tuck: false }
      const legs: LegInput = { tip: [steer(t), steer(t)], fore: [0, 0] }
      stepSkier(a.s, one, a.slope.sampleTerrain, FIXED_DT)
      stepSkier(b.s, { ...one, legs }, b.slope.sampleTerrain, FIXED_DT)
    }
    for (const key of ['x', 'y', 'z', 'vx', 'vz', 'speed', 'heading', 'edgeAngle', 'skid'] as const) expect(b.s[key]).toBe(a.s[key])
    expect(b.s.legs).not.toBeNull()
    expect(a.s.legs).toBeNull()
  })

  it('reads one ski per stick: turn, fore, twist, stem, wedge and splay', () => {
    expect(readLegs({ tip: [0.7, 0.7], fore: [0, 0] })).toMatchObject({ turn: 0.7, twist: 0, stem: 0, splay: 0, press: 0 })
    const twist = readLegs({ tip: [0, 0], fore: [0.8, -0.8] })
    expect(twist.twist).toBeCloseTo(0.8)
    expect(twist.fore).toBeCloseTo(0)
    expect(readLegs({ tip: [1, -1], fore: [0, 0] })).toMatchObject({ turn: 0, wedge: 1, stem: 1 })
    expect(readLegs({ tip: [-1, 1], fore: [0, 0] }).splay).toBe(1)
    expect(readLegs({ tip: [0.1, 0], fore: [0.6, 0.6] }).press).toBe(1)
    expect(readLegs({ tip: [0, 0], fore: [-0.6, -0.6] }).press).toBe(-1)
  })

  it('fore and aft by turn phase: tips bite at the top, the tails let go at the bottom', () => {
    const turn = readLegs({ tip: [0.8, 0.8], fore: [0.6, 0.6] })
    const back = readLegs({ tip: [0.8, 0.8], fore: [-0.6, -0.6] })
    const ctx = { speed: 12, pressHeld: 0, buttering: false }
    const topForward = legEffects(turn, { ...ctx, progress: -0.8 })
    const topBack = legEffects(back, { ...ctx, progress: -0.8 })
    expect(topForward.grip).toBeGreaterThan(1)
    expect(topForward.yaw).toBeGreaterThan(1)
    expect(topBack.yaw).toBeLessThan(1)
    const bottomForward = legEffects(turn, { ...ctx, progress: 0.8 })
    expect(bottomForward.grip).toBeLessThan(1)
    // The readout's target follows the same story: forward at the top, back to release.
    expect(phaseTarget(-0.8)).toBeGreaterThan(0.4)
    expect(phaseTarget(0.9)).toBeLessThan(-0.3)
  })

  it('outside ski ahead tightens a turn and grips; behind opens it and slips', () => {
    const ctx = { speed: 12, pressHeld: 0, buttering: false, progress: 0 }
    const into = legEffects(readLegs({ tip: [0.8, 0.8], fore: [0.6, -0.6] }), ctx)
    const against = legEffects(readLegs({ tip: [0.8, 0.8], fore: [-0.6, 0.6] }), ctx)
    expect(into.yaw).toBeGreaterThan(1)
    expect(into.grip).toBeGreaterThan(1)
    expect(against.yaw).toBeLessThan(1)
    expect(against.grip).toBeLessThan(1)
    // On the snow: linked turns hold a tighter, slower line with the outside ski ahead.
    const line = (d: number) => {
      const { s, slope } = rider(20, 40)
      let speed = 0, n = 0, minX = Infinity, maxX = -Infinity
      const side = (t: number) => (Math.floor(t / 1.1) % 2 === 0 ? 1 : -1)
      play(s, slope.sampleTerrain, (t) => ski(0.7 * side(t), 0.7 * side(t), d * side(t), -d * side(t)), 10, () => {
        speed += s.speed
        n += 1
        minX = Math.min(minX, s.x)
        maxX = Math.max(maxX, s.x)
      })
      return { speed: speed / n, width: maxX - minX }
    }
    const ahead = line(0.6)
    const behind = line(-0.6)
    expect(ahead.speed).toBeLessThan(behind.speed - 1)
    expect(ahead.width).toBeLessThan(behind.width)
  })

  it('more grip holds an edge on ice for longer before it washes out', () => {
    const washout = (d: number) => {
      const { s, slope } = rider(30, 60)
      let wash = 0
      const side = (t: number) => (Math.floor(t / 1.0) % 2 === 0 ? 1 : -1)
      play(s, slope.sampleTerrain, (t) => ski(side(t), side(t), d * side(t), -d * side(t)), 10, () => {
        if (s.washout > 0) wash += FIXED_DT
      }, { sampleSurface: () => SURFACES.ice })
      return wash
    }
    expect(washout(0.6)).toBeLessThan(washout(0) - 0.5)
  })

  it('a wedge (both sticks pointed in) stops on a green but cannot hold a blue', () => {
    const wedge = (pitch: number) => {
      const { s, slope } = rider(pitch, 20)
      play(s, slope.sampleTerrain, () => ski(1, -1), 4)
      return s.speed * 3.6
    }
    expect(wedge(10)).toBeLessThan(1)
    expect(wedge(20)).toBeGreaterThan(12)
  })

  it('a butter swivels round the pressed end, through switch, and scores when it settles', () => {
    const { s, slope } = rider(8, 15)
    let turned = 0, last = s.heading, wentSwitch = false
    const names: string[] = []
    play(s, slope.sampleTerrain, (t) => ski(t >= 0.5 && t < 1.7 ? 1 : 0, t >= 0.5 && t < 1.7 ? 1 : 0, t < 3.2 ? 0.85 : 0), 4, () => {
      turned += wrap(s.heading - last)
      last = s.heading
      wentSwitch ||= s.ridingSwitch
      if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
    })
    expect(turned * (180 / Math.PI)).toBeGreaterThan(250)
    expect(wentSwitch).toBe(true)
    expect(names).toEqual(['Nose Butter 360'])
    expect(s.trick).toMatchObject({ kind: 'snow', points: LEGS.butterPoints * 2 })
  })

  it('a butter about holds its speed on a blue, slows on a green and still gains on a black', () => {
    // Nose press half a second, then a full 360 swivel: km/h as the swivel starts and as it stops.
    const butter = (pitch: number) => {
      const { s, slope } = rider(pitch, 20)
      const speeds: number[] = []
      let frames = 0
      play(s, slope.sampleTerrain, (t) => ski(t >= 0.5 ? 1 : 0, t >= 0.5 ? 1 : 0, 0.85), 2, () => {
        if (++frames === 60 || frames === 240) speeds.push(s.speed * 3.6)
      })
      expect(s.legs!.buttering).toBe(true)
      return speeds[1] - speeds[0]
    }
    expect(butter(8)).toBeLessThan(-3)
    expect(Math.abs(butter(15))).toBeLessThan(3)
    expect(butter(22)).toBeGreaterThan(3)
  })

  it('both sticks up is a nose press, never a tuck: the tuck is on a button', () => {
    const slope = rider(10, 10)
    play(slope.s, slope.slope.sampleTerrain, () => ski(0, 0, 0.9), 1)
    expect(slope.s.legs!.press).toBe(1)
    expect(slope.s.tuck).toBe(false)
  })
})

/** Steer + body: left stick steers, right stick is the weight. Pad axes, y positive down. */
const body = (steer: number, leanX = 0, weight = 0): Sticks => ({ lx: steer, ly: 0, rx: leanX, ry: -weight })
function playBody(s: SkiState, terrain: ReturnType<typeof rider>['slope']['sampleTerrain'], thumbs: (t: number) => Sticks, seconds: number, each?: (read: ReturnType<ReturnType<typeof createTwoStick>['read']>) => void, board = false) {
  const reader = createTwoStick()
  for (let t = 0; t < seconds; t += 1 / 60) {
    const read = reader.read(thumbs(t), t, 1, 'body', !s.grounded, !board, true)
    const input: SkiInput = { steer: read.steer, brake: 0, tuck: read.tuck, jump: read.jump, noPop: read.noPop, pitch: read.pitch, legs: read.legs }
    for (let k = 0; k < 2; k++) {
      stepSkier(s, input, terrain, FIXED_DT, {})
      each?.(read)
    }
  }
}

describe('two-stick skis: steer + body', () => {
  const turned = (leanX: number, seconds = 0.8) => {
    const { s, slope } = rider(15, 45)
    playBody(s, slope.sampleTerrain, () => body(0.8, leanX), seconds)
    return { deg: Math.abs(wrap(s.heading)) * (180 / Math.PI), kmh: s.speed * 3.6 }
  }

  it('the left stick alone skis exactly like one stick', () => {
    const a = rider(15, 40)
    const b = rider(15, 40)
    playBody(a.s, a.slope.sampleTerrain, (t) => body(Math.sin(t * 2) * 0.9), 3)
    for (let t = 0; t < 3; t += 1 / 60) for (let k = 0; k < 2; k++) stepSkier(b.s, { steer: Math.sin(t * 2) * 0.9, brake: 0, tuck: false, jump: false }, b.slope.sampleTerrain, FIXED_DT, {})
    expect(a.s.x).toBeCloseTo(b.s.x, 6)
    expect(a.s.z).toBeCloseTo(b.s.z, 6)
  })

  it('leaning into the turn tightens it; leaning out skids and scrubs speed', () => {
    const plain = turned(0), out = turned(-1)
    // Before the skis reach the traverse, which is as far as any turn goes.
    expect(turned(1, 0.35).deg).toBeGreaterThan(turned(0, 0.35).deg * 1.25)
    expect(out.kmh).toBeLessThan(plain.kmh - 4)
  })

  it('the right stick flicks the pop; the left stick held through a crouch picks the way round', () => {
    const hop = (steer: number, crouch: number) => {
      const { s, slope } = rider(8, 25)
      const tricks: string[] = []
      let flew = 0
      playBody(s, slope.sampleTerrain, (t) => {
        const weight = t < 0.5 ? 0 : t < 0.5 + crouch ? -0.95 : t < 0.5 + crouch + 0.15 ? 0.8 : 0
        return body(t >= 0.5 && t < 0.5 + crouch + 0.15 ? steer : 0, 0, weight)
      }, 3, () => {
        if (!s.grounded) flew += FIXED_DT
        if (s.trick && tricks[tricks.length - 1] !== `${s.trick.name}|${s.trick.grade}`) tricks.push(`${s.trick.name}|${s.trick.grade}`)
      })
      return { flew, tricks, sw: s.ridingSwitch }
    }
    const straight = hop(0, 0.4)
    expect(straight.flew).toBeGreaterThan(0.35)
    expect(straight.sw).toBe(false)
    const thrown = hop(0.9, 0.4)
    expect(thrown.sw).toBe(true)
    expect(thrown.tricks).toEqual(['180|clean'])
  })

  it('a press on the right stick butters with the left', () => {
    const { s, slope } = rider(8, 15)
    const names: string[] = []
    playBody(s, slope.sampleTerrain, (t) => body(t >= 0.5 && t < 1.7 ? 1 : 0, 0, t < 3.2 ? 0.85 : 0), 4, () => {
      if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
    })
    expect(names).toEqual(['Nose Butter 360'])
  })

  it('in the air the right stick poses the legs', () => {
    const reader = createTwoStick()
    const pose = (rx: number, ry: number) => legPose(readLegs(reader.read({ lx: 0, ly: 0, rx, ry }, 0, 1, 'body', true).legs)).pose
    // Still held down from a nollie flick at takeoff: no pose until the stick has been back to the middle.
    expect(pose(0, 1)).toBeNull()
    expect(pose(0, 0)).toBeNull()
    expect(pose(-1, 0)).toBe('cross')
    expect(pose(1, 0)).toBe('spread')
    // Back and forward are the flip now, not a pose.
    expect(pose(0, 1)).toBeNull()
    expect(pose(0, -1)).toBeNull()
    expect(pose(0, 0)).toBeNull()
  })

  it('in the air the right stick flips and the left stick only spins', () => {
    const reader = createTwoStick()
    const air = (lx: number, ly: number, rx: number, ry: number, t: number) => reader.read({ lx, ly, rx, ry }, t, 1, 'body', 'air')
    // Up from the ollie flick at takeoff: no front flip until the stick has come back or gone through.
    reader.read({ lx: 0, ly: 0, rx: 0, ry: -1 }, -0.02, 1, 'body', 'snow')
    expect(air(0, 0, 0, -1, 0).pitch).toBe(0)
    expect(air(0, 0, 0, -1, 0.1).pitch).toBe(0)
    // Pulled straight through to the back: a backflip, with no stop in the middle needed.
    expect(air(0, 0, 0, 0.9, 0.12).pitch).toBeCloseTo(-0.9)
    expect(air(0, 0, 0, 0, 0.2).pitch).toBe(0)
    expect(air(0, 0, 0, -0.9, 0.3).pitch).toBeCloseTo(0.9)
    // The left stick's up and down does not flip: it is the tuck and the grab choice.
    const left = air(0, -1, 0, 0, 0.4)
    expect(left.pitch).toBe(0)
    expect(left.choose).toBe(1)
    expect(air(0, 1, 0, 0, 0.5).choose).toBe(-1)
    // The left stick spins, and with the right stick back as well it is both at once (the cork).
    const both = air(0.8, 0, 0, 0.9, 0.6)
    expect(both.steer).toBeCloseTo(0.8)
    expect(both.pitch).toBeCloseTo(-0.9)
    // Further sideways than back is a pose, not a flip; further back than sideways is a flip, not a pose.
    const posed = air(0, 0, -1, 0.5, 0.7)
    expect(posed.pitch).toBe(0)
    expect(legPose(readLegs(posed.legs)).pose).toBe('cross')
    const flipped = air(0, 0, -0.5, 1, 0.8)
    expect(flipped.pitch).toBeCloseTo(-1)
    expect(legPose(readLegs(flipped.legs)).pose).toBeNull()
  })

  it('a pull back in the very frame of takeoff still flips after a flick', () => {
    const reader = createTwoStick()
    reader.read({ lx: 0, ly: 0, rx: 0, ry: -0.8 }, 0, 1, 'body', 'snow', true, true)
    expect(reader.read({ lx: 0, ly: 0, rx: 0, ry: 1 }, 0.02, 1, 'body', 'air', true, true).pitch).toBeCloseTo(-1)
  })

  it('a manual or a tuck held off a lip does not flip', () => {
    const manual = createTwoStick()
    manual.read({ lx: 0, ly: 0, rx: 0, ry: 0.6 }, 0, 1, 'body', 'snow', true, true)
    expect(manual.read({ lx: 0, ly: 0, rx: 0, ry: 0.6 }, 0.1, 1, 'body', 'air', true, true).pitch).toBe(0)
    expect(manual.read({ lx: 0, ly: 0, rx: 0, ry: 0.9 }, 0.2, 1, 'body', 'air', true, true).pitch).toBe(0)
    const tucked = createTwoStick()
    tucked.read({ lx: 0, ly: -1, rx: 0, ry: 0 }, 0, 1, 'body', 'snow')
    const off = tucked.read({ lx: 0, ly: -1, rx: 0, ry: 0 }, 0.1, 1, 'body', 'air')
    expect(off.pitch).toBe(0)
    expect(off.tuck).toBe(true)
  })

  it('the thumb can go from the flick straight round to a pose; a lean held off a lip is not one', () => {
    const flicked = createTwoStick()
    flicked.read({ lx: 0, ly: 0, rx: 0, ry: -0.9 }, 0, 1, 'body', 'air')
    expect(legPose(readLegs(flicked.read({ lx: 0, ly: 0, rx: -1, ry: 0 }, 0.1, 1, 'body', 'air').legs)).pose).toBe('cross')
    const leaning = createTwoStick()
    leaning.read({ lx: 0.8, ly: 0, rx: -1, ry: 0 }, 0, 1, 'body', 'snow')
    expect(legPose(readLegs(leaning.read({ lx: 0, ly: 0, rx: -1, ry: 0 }, 0.1, 1, 'body', 'air').legs)).pose).toBeNull()
  })

  it('on a snowboard the right stick does not pose the legs', () => {
    const reader = createTwoStick()
    reader.read({ lx: 0, ly: 0, rx: 0, ry: 0 }, 0, 1, 'body', 'air', false)
    expect(legPose(readLegs(reader.read({ lx: 0, ly: 0, rx: -1, ry: 0 }, 0.1, 1, 'body', 'air', false).legs)).pose).toBeNull()
    expect(legPose(readLegs(reader.read({ lx: 0.8, ly: 0, rx: 0, ry: 1 }, 0.2, 1, 'body', 'air', false).legs)).pose).toBeNull()
  })

  it('on a rail the right stick presses the nose or tail and helps the balance', () => {
    const reader = createTwoStick()
    expect(reader.read({ lx: 0, ly: 0, rx: 0, ry: -0.8 }, 0, 1, 'body', 'rail').pitch).toBeCloseTo(0.8)
    expect(reader.read({ lx: 0, ly: 0, rx: 0, ry: 0.6 }, 0.1, 1, 'body', 'rail').pitch).toBeCloseTo(-0.6)
    // Right back is the crouch for the pop off, not also a tail press.
    const crouched = createTwoStick().read({ lx: 0, ly: 0, rx: 0, ry: 0.9 }, 0.15, 1, 'body', 'rail')
    expect(crouched.pitch).toBe(0)
    expect(crouched.jump).toBe(true)
    // The left stick does not press: the weight is the right stick's.
    expect(reader.read({ lx: 0, ly: -0.8, rx: 0, ry: 0 }, 0.2, 1, 'body', 'rail').pitch).toBe(0)
    expect(reader.read({ lx: 0.2, ly: 0, rx: 0.6, ry: 0 }, 0.3, 1, 'body', 'rail').steer).toBeCloseTo(0.7)
    // On the snow the right stick's sideways is lean, not steer.
    expect(reader.read({ lx: 0.2, ly: 0, rx: 0.6, ry: 0 }, 0.4, 1, 'body', 'snow').steer).toBeCloseTo(0.2)
  })

  it('left stick up tucks; the right stick never does', () => {
    const reader = createTwoStick()
    expect(reader.read({ lx: 0, ly: -0.9, rx: 0, ry: 0 }, 0, 1, 'body').tuck).toBe(true)
    expect(reader.read({ lx: 0, ly: 0, rx: 0, ry: -0.9 }, 0.1, 1, 'body').tuck).toBe(false)
  })
})

describe('two-stick skis: pops and spins', () => {
  const air = (thumbs: (t: number) => Sticks, pitch = 12, kmh = 30) => {
    const { s, slope } = rider(pitch, kmh)
    let flew = 0
    const tricks: string[] = []
    play(s, slope.sampleTerrain, thumbs, 3, () => {
      if (!s.grounded) flew += FIXED_DT
      if (s.trick && tricks[tricks.length - 1] !== `${s.trick.name}|${s.trick.grade}`) tricks.push(`${s.trick.name}|${s.trick.grade}`)
    })
    return { s, flew, tricks }
  }
  /** Load the tails (or tips) from 0.5 s to 0.8 s, then move to `to` over `over` seconds. */
  const flick = (from: number, to: number, over: number, sideways = (_t: number) => 0) => (t: number) => {
    const fore = t < 0.5 ? 0 : t < 0.8 ? from : t < 0.8 + over ? from + ((to - from) * (t - 0.8)) / over : t < 0.8 + over + 0.1 ? to : 0
    return ski(sideways(t), sideways(t), fore)
  }

  it('a flick down then up pops an ollie; up then down a nollie', () => {
    const ollie = air(flick(-0.95, 0.7, 0.06))
    expect(ollie.flew).toBeGreaterThan(0.35)
    const nollie = air(flick(0.95, -0.7, 0.06))
    expect(nollie.flew).toBeGreaterThan(0.35)
  })

  it('easing the sticks back, or letting go, stands up without a pop', () => {
    expect(air(flick(-0.95, 0.7, 0.5)).flew).toBe(0)
    expect(air(flick(-0.95, 0, 0.02)).flew).toBe(0)
  })

  it('a flick swung sideways throws a half turn on the flat and lands in line', () => {
    // The thumbs go from down-left to up-right in one movement.
    const thrown = air(flick(-0.95, 0.7, 0.06, (t) => (t < 0.8 ? -0.5 : t < 0.86 ? -0.5 + ((t - 0.8) / 0.06) * 1.1 : t < 1 ? 0.6 : 0)), 8, 25)
    expect(thrown.flew).toBeGreaterThan(0.35)
    expect(thrown.s.ridingSwitch).toBe(true)
    expect(thrown.tricks).toEqual(['180|clean'])
  })

  it('a butter flicked into the air carries its swivel round and keeps its name', () => {
    const { s, slope } = rider(8, 22)
    const tricks: string[] = []
    play(s, slope.sampleTerrain, (t) => {
      // Tail press, swivel 0.7 s, flick up out of it.
      const flickAt = 1.6
      if (t < 0.5) return ski(0, 0)
      if (t < flickAt) return ski(t >= 0.9 ? 1 : 0, t >= 0.9 ? 1 : 0, -0.9)
      if (t < flickAt + 0.06) return ski(0, 0, -0.9 + ((t - flickAt) / 0.06) * 1.6)
      if (t < flickAt + 0.15) return ski(0, 0, 0.7)
      return ski(0, 0)
    }, 3.5, () => {
      if (s.trick && tricks[tricks.length - 1] !== `${s.trick.name}|${s.trick.grade}`) tricks.push(`${s.trick.name}|${s.trick.grade}`)
    })
    expect(tricks).toEqual(['Tail Butter 360|clean'])
    expect(s.trick!.points).toBeGreaterThan(LEGS.butterPoints)
  })

  it('a butter let go across the path swivels on into line instead of stopping on its edges', () => {
    // Nose press, swivel long enough to stop about a quarter turn across, then hands off.
    for (const pitch of [8, 15]) {
      const { s, slope } = rider(pitch, 20)
      const names: string[] = []
      let crashed = false
      play(s, slope.sampleTerrain, (t) => (t < 0.5 ? ski(0, 0, 0.9) : t < 1.6 ? ski(1, 1, 0.9) : ski(0, 0)), 3, () => {
        crashed ||= s.crashed > 0
        if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
      })
      expect(crashed).toBe(false)
      expect(s.speed * 3.6).toBeGreaterThan(15)
      expect(Math.abs(wrap(s.heading + (s.ridingSwitch ? Math.PI : 0) - Math.atan2(-s.vx, s.vz))) * (180 / Math.PI)).toBeLessThan(12)
      expect(names).toEqual(['Nose Butter 360'])
    }
  })

  it('a flick a moment after letting a butter go still carries it into the air', () => {
    const { s, slope } = rider(8, 20)
    const tricks: string[] = []
    play(s, slope.sampleTerrain, (t) => (t < 0.5 ? ski(0, 0, 0.9) : t < 1.6 ? ski(1, 1, 0.9) : t < 1.8 ? ski(0, 0) : t < 1.95 ? ski(0, 0, -0.8) : ski(0, 0)), 4.5, () => {
      if (s.trick && tricks[tricks.length - 1] !== `${s.trick.name}|${s.trick.grade}`) tricks.push(`${s.trick.name}|${s.trick.grade}`)
    })
    expect(tricks).toEqual(['Nose Butter 360|clean'])
    expect(s.speed * 3.6).toBeGreaterThan(15)
  })

  it('hops round to the next heading in line with the travel', () => {
    expect(hopToLine(1, 0)).toBeCloseTo(Math.PI)
    // Butter already a third of the way round: the hop finishes the half turn.
    expect(hopToLine(1, Math.PI / 3)).toBeCloseTo((2 * Math.PI) / 3)
    // Past a quarter turn (now switch, measured from the new stance): finish it.
    expect(hopToLine(1, -Math.PI / 3)).toBeCloseTo(Math.PI / 3)
    expect(hopToLine(-1, 0.1)).toBeCloseTo(-Math.PI - 0.1)
  })

  it('the sticks apart in the air pose the legs, named and scored like a grab', () => {
    expect(legPose(readLegs({ tip: [1, -1], fore: [0, 0] })).pose).toBe('cross')
    expect(legPose(readLegs({ tip: [-1, 1], fore: [0, 0] })).pose).toBe('spread')
    expect(legPose(readLegs({ tip: [0, 0], fore: [1, -1] })).pose).toBe('daffy')
    expect(legPose(readLegs({ tip: [0.3, 0.2], fore: [0, 0] })).pose).toBeNull()
    const flown = newAir(0)
    flown.time = 1.2
    const plain = trickPoints(flown, 'clean')
    flown.poses = { cross: 0.8, daffy: 0.1 }
    expect(heldPose(flown)).toEqual({ pose: 'cross', time: 0.8 })
    expect(trickPoints(flown, 'clean')).toBeGreaterThan(plain + 250)
    expect(trickName(Math.PI * 2, 0, 'mute', false, 0, 'cross')).toBe('360 Iron Cross Mute')
    expect(trickName(0, 0, null, false, 0, null, 'Nollie')).toBe('Nollie Air')
  })

  it('the sticks centred in a spin keep it going (momentum)', () => {
    const { s, slope } = rider(25, 50)
    // Push off a steep roll-over is not needed: give the rider a long air and spin with the sticks, then let go.
    s.grounded = false
    s.vy = 6
    s.air = newAir(0)
    s.legs = null
    let t = 0
    const reader = createTwoStick()
    for (; t < 0.9; t += FIXED_DT) {
      const read = reader.read(ski(t < 0.3 ? 1 : 0, t < 0.3 ? 1 : 0), t)
      stepSkier(s, { steer: read.steer, brake: 0, tuck: false, legs: read.legs }, slope.sampleTerrain, FIXED_DT)
      if (!s.air) break
    }
    expect(s.air).not.toBeNull()
    expect(Math.abs(s.air!.spinRate)).toBeGreaterThan(3)
  })
})

describe('two-stick skis: the readout', () => {
  it('names what the sticks are doing', () => {
    const { s } = rider(10, 20)
    stepSkier(s, { steer: 0, brake: 0, tuck: false, legs: { tip: [0, 0], fore: [0, 0] } }, createSteadySlope(10, { width: 8000, depth: 8000 }).sampleTerrain, FIXED_DT)
    const legs = s.legs!
    legs.buttering = true
    legs.press = 1
    legs.butter = Math.PI / 2
    expect(describeLegs(s, legs, null, true)[0]).toBe('Nose butter 90°')
    legs.buttering = false
    legs.press = 0
    expect(describeLegs(s, legs, 'tails', true)[0]).toBe('Ollie ready')
    legs.tech = readLegs({ tip: [1, -1], fore: [0, 0] })
    expect(describeLegs(s, legs, null, true)[0]).toBe('Wedge')
  })
})

describe('steer + body: flips', () => {
  const fly = (windup: number, steer: number, pitch: number, seconds = 0.9) => {
    const air = newAir(windup)
    air.timeToLand = 5
    for (let t = 0; t < seconds; t += FIXED_DT) stepRotation(air, { steer, pitch, grab: false, momentum: true }, FIXED_DT, false)
    return air
  }

  it('the stick straight back flips even out of a thrown spin, and the spin eases off', () => {
    const air = fly(1, 0, -1)
    expect(Math.abs(air.flip)).toBeGreaterThan(3.5)
    expect(Math.abs(air.spinRate)).toBeLessThan(0.1)
    expect(air.corkTime).toBe(0)
    // As much flip as with no spin thrown at all.
    expect(Math.abs(air.flip)).toBeCloseTo(Math.abs(fly(0, 0, -1).flip), 5)
  })

  it('let go mid-flip, it carries round to upright and stops there without coasting past', () => {
    const air = newAir(0)
    air.timeToLand = 5
    let past = 0
    for (let t = 0; t < 2.5; t += FIXED_DT) {
      stepRotation(air, { steer: 0, pitch: Math.abs(air.flip) < 5.4 && t < 2 ? -1 : 0, grab: false, momentum: true }, FIXED_DT, false)
      past = Math.max(past, Math.abs(air.flip) - Math.PI * 2)
    }
    expect(Math.abs(air.flip)).toBeCloseTo(Math.PI * 2, 1)
    expect(past).toBeLessThan(0.12)
    expect(Math.abs(air.flipRate)).toBeLessThan(0.2)
  })

  it('let go, a spin still keeps going; on the diagonal it corks', () => {
    expect(fly(1, 0, 0).spinRate).toBeCloseTo(FREESTYLE.spinRateMax, 5)
    const cork = fly(1, 1, -1)
    expect(cork.corkTime).toBeGreaterThan(0.3)
    expect(Math.abs(cork.flip)).toBeLessThan(0.3)
  })
})

describe('steer + body: manuals', () => {
  it('the right stick held partway back is a tail manual at speed, standing, and it scores when let go', () => {
    const { s, slope } = rider(10, 60)
    const names: string[] = []
    let crouched = false
    let held = 0
    // A rider who eases the stick against the balance.
    playBody(s, slope.sampleTerrain, (t) => body(0, 0, t < 3 ? -(0.55 - 0.2 * (s.legs?.balance ?? 0)) : 0), 4, (read) => {
      crouched ||= read.jump
      if (s.legs?.manual && s.legs.press === -1) held++
      if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
    }, true)
    expect(crouched).toBe(false)
    expect(held / 120).toBeGreaterThan(2.8)
    expect(names).toEqual(['Tail Press'])
    expect(s.grounded).toBe(true)
  })

  it('forward is a nose manual', () => {
    const { s, slope } = rider(10, 60)
    playBody(s, slope.sampleTerrain, () => body(0, 0, 0.55), 0.5, undefined, true)
    expect(s.legs!.press).toBe(1)
    expect(s.legs!.manual).toBe(true)
  })

  it('held too far over it slips out and scrubs speed; held too lightly the board drops flat', () => {
    const over = rider(0, 60)
    playBody(over.s, over.slope.sampleTerrain, () => body(0, 0, -0.76), 2, undefined, true)
    expect(over.s.legs!.press).toBe(0)
    expect(over.s.legs!.dropped).toBe(true)
    expect(over.s.trick).toBeNull()
    const flat = rider(0, 60)
    playBody(flat.s, flat.slope.sampleTerrain, () => body(0, 0, 0), 2, undefined, true)
    expect(over.s.speed).toBeLessThan(flat.s.speed * 0.93)
    const light = rider(0, 60)
    playBody(light.s, light.slope.sampleTerrain, () => body(0, 0, -0.34), 2, undefined, true)
    expect(light.s.legs!.press).toBe(0)
    expect(light.s.speed).toBeGreaterThan(flat.s.speed * 0.98)
  })

  it('right back is still the crouch that loads the ollie, and the flick pops it', () => {
    const { s, slope } = rider(10, 40)
    let crouched = false
    let air = false
    playBody(s, slope.sampleTerrain, (t) => body(0, 0, t < 0.5 ? -0.95 : t < 0.6 ? 0.9 : 0), 1.2, (read) => {
      crouched ||= read.jump
      air ||= !s.grounded
    }, true)
    expect(crouched).toBe(true)
    expect(air).toBe(true)
  })

  it('skis manual and butter the same way: tails held partway back at speed, then the left stick right over', () => {
    const { s, slope } = rider(10, 60)
    const names: string[] = []
    let held = 0
    let buttered = false
    playBody(s, slope.sampleTerrain, (t) => body(t >= 1.2 && t < 2.65 ? 1 : 0, 0, t < 3 ? -(0.55 - 0.2 * (s.legs?.balance ?? 0)) : 0), 4.5, () => {
      if (s.legs?.manual && s.legs.press === -1) held++
      buttered ||= Boolean(s.legs?.buttering)
      if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
    })
    expect(held / 120).toBeGreaterThan(1)
    expect(buttered).toBe(true)
    expect(names).toEqual(['Tail Butter 360'])
    expect(s.crashed).toBe(0)
  })
})

describe('steer + body: butters out of a manual', () => {
  const ease = (s: { legs?: { balance: number } | null }) => -(0.55 - 0.2 * (s.legs?.balance ?? 0))

  it('at speed the left stick right over swivels the board round the tail, and it scores', () => {
    const { s, slope } = rider(10, 60)
    const names: string[] = []
    let buttered = false
    const before = s.speed
    playBody(s, slope.sampleTerrain, (t) => body(t >= 0.6 && t < 2.05 ? 1 : 0, 0, t < 2.4 ? ease(s) : 0), 4, () => {
      buttered ||= Boolean(s.legs?.buttering)
      if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
    }, true)
    expect(buttered).toBe(true)
    expect(names).toEqual(['Tail Butter 360'])
    expect(s.crashed).toBe(0)
    expect(s.speed).toBeGreaterThan(before * 0.6)
  })

  it('a little left stick still steers the manual', () => {
    const { s, slope } = rider(10, 60)
    let buttered = false
    playBody(s, slope.sampleTerrain, (t) => body(t >= 0.6 ? 0.5 : 0, 0, ease(s)), 2, () => { buttered ||= Boolean(s.legs?.buttering) }, true)
    expect(buttered).toBe(false)
    expect(s.legs!.manual).toBe(true)
    expect(Math.abs(wrap(s.heading))).toBeGreaterThan(0.15)
  })
})

describe('steer + body: a manual through the air', () => {
  it('ridden off a roll and held on landing is one long manual', () => {
    const { s, slope } = rider(10, 50)
    const names: string[] = []
    let kicked = false
    let flew = 0
    let longest = 0
    playBody(s, slope.sampleTerrain, (t) => {
      if (t >= 1.2 && !kicked) {
        kicked = true
        s.vy += 3.5
        s.y += 0.05
        s.grounded = false
      }
      return body(0, 0, t < 3 ? -(0.55 - 0.2 * (s.legs?.balance ?? 0)) : 0)
    }, 4, () => {
      if (!s.grounded) flew += FIXED_DT
      longest = Math.max(longest, s.legs?.pressTime ?? 0)
      if (s.trick && names[names.length - 1] !== s.trick.name) names.push(s.trick.name)
    }, true)
    expect(flew).toBeGreaterThan(0.2)
    expect(longest).toBeGreaterThan(2)
    expect(names[names.length - 1]).toBe('Tail Press')
  })
})

describe('steer + body: slipping out of a manual is a slash', () => {
  it('swings the board across and back, scrubs a lot of speed, and rides on', () => {
    const { s, slope } = rider(0, 60)
    let across = 0
    let slashed = false
    playBody(s, slope.sampleTerrain, (t) => body(0, 0, t < 1.5 ? -0.76 : 0), 3.5, () => {
      if (s.legs!.slash > 0) slashed = true
      if (slashed) across = Math.max(across, Math.abs(wrap(s.heading)) * (180 / Math.PI))
    }, true)
    const flat = rider(0, 60)
    playBody(flat.s, flat.slope.sampleTerrain, () => body(0, 0, 0), 3.5, undefined, true)
    expect(slashed).toBe(true)
    expect(across).toBeGreaterThan(45)
    expect(s.crashed).toBe(0)
    expect(s.speed).toBeLessThan(flat.s.speed * 0.72)
    expect(s.speed).toBeGreaterThan(flat.s.speed * 0.4)
    expect(Math.abs(wrap(s.heading)) * (180 / Math.PI)).toBeLessThan(12)
  })
})
