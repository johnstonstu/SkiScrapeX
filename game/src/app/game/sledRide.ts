import * as THREE from 'three'
import type { SkiInput, SkiState, SampleTerrain, SurfaceSample } from '../../sim'
import type { Spawn } from '../../sim/slopes'
import { createSled, placeSled, stepSled, type SledEnv, type SledInput, type SledState } from '../../sim/sled'
import { autopilot, nearestIndex, pursue } from '../../sim/sledPilot'
import { createSledView, SLED_SEAT, type SledLook } from '../../render/scenery/sledView'
import type { SledRiderPose } from '../../render/rider/skierLiftPose'
import type { Point2 } from '../../world/resort'
import type { GameState } from './state'
import '../../ui/sled.css'

/** Where a location keeps its snowmobile: parked at `home`, and the track it can ride up on its own. */
export interface SledHome {
  home: Spawn
  /** The sled track from the bottom to the top, if the location has one. */
  track: readonly Point2[] | null
}

export interface SledHooks {
  /** The location's scene root the sled is drawn in (read when a stage is set). */
  root(): THREE.Object3D
  /** Put the rider on foot at a spot (the sled stays where it is). */
  spawnAt(at: Spawn): void
  /** Throw the rider off at a spot, sliding at (vx, vz), crashed (a hard hit at speed). */
  thrown(at: Spawn, vx: number, vz: number, speed: number): void
  /** A short fade with a message, then `then` (physics waits). */
  transition(message: string, seconds: number, then: () => void): void
  /** A short card. */
  show(title: string, detail: string): void
  /** Which button the prompts name. */
  input(): 'keys' | 'pad' | 'touch'
  /** Follow camera: the tight style while driving (the steady style holds the view down the hill). */
  setDriving(on: boolean): void
  blocked(x: number, z: number, radius: number): boolean
  /** Loose snow at a point, metres (0 on packed snow): where the sled rides like a ski. */
  looseDepth(x: number, z: number): number
  /** The rider's skis or board, for the rack. */
  gear(): { kind: 'skis' | 'snowboard'; colour: string }
  /** Ask for the sled action (the prompt is a button on touch screens). */
  press(): void
}

/** Into a tree or a wall faster than this, m/s (about 40 km/h), the rider goes over the bars. */
const THROW_SPEED = 11
/** Close enough to the parked sled to get on, metres. */
const REACH = 10
/** Slower than this on foot to get on or call the sled, m/s. */
const ON_FOOT_SLOW = 2.5
/** Fast-forward on the sled track ride. */
const AUTO_SPEEDUP = 4
/** Called from closer than this, the sled drives over by itself, metres; farther, it is brought (a short fade). */
const CALL_DRIVE = 60
/** Seconds a called sled has to reach you, and to keep closing in, before it is brought instead. */
const CALL_TIME = 7
const CALL_STALL = 1.5

/**
 * The snowmobile on a location that has one: parked at the hut, ridden anywhere, and able to
 * ride itself up the sled track (fast-forward) so getting back to the top is quick.
 *
 * One sled per session. Getting off leaves it where it stopped. Stopped away from it, the same
 * button calls it: from nearby it drives over by itself and you get on when it pulls up; from far
 * away, or if it has not reached you within a few seconds (stuck, blocked, too slow), it is
 * brought to you (a short fade). A spawn of any kind (a restart, the marker, a drop-in or the
 * binoculars) ends a ride and leaves the sled parked where it was.
 */
export function createSledRide(game: GameState, hooks: SledHooks) {
  let home: SledHome | null = null
  let sled: SledState | null = null
  let view: ReturnType<typeof createSledView> | null = null
  let sample: SampleTerrain | null = null
  let riding = false
  let auto = false
  let autoIndex = 0
  /** Seconds since the last get on or off: a press during the swing is ignored (counted every frame, on or off the sled). */
  let since = 99
  /** Just got on: hold the brake until the rider drives or steers. */
  let parked = false
  /** A sled on its way after a call: where the rider stood, how long it has been, and its best distance so far. */
  let call: { time: number; x: number; z: number; best: number; bestAt: number } | null = null
  const seat = new THREE.Vector3()
  const seatUp = new THREE.Vector3()
  const seatGround: SurfaceSample = { height: 0, normal: { x: 0, y: 1, z: 0 } }
  const env: SledEnv = { blocked: (x, z, r) => hooks.blocked(x, z, r), looseDepth: (x, z) => hooks.looseDepth(x, z) }
  /** The rider's body on the sled, eased (see `riderPose`). */
  const pose: SledRiderPose = { bars: 0, lean: 0, stand: 0, absorb: 0, fore: 0, sidehill: 0 }

  const prompt = document.createElement('div')
  prompt.id = 'sled-prompt'
  prompt.hidden = true
  // Each choice is a button, so the prompt works with a tap as well as its key.
  prompt.addEventListener('click', (event) => {
    const act = (event.target as Element | null)?.closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'sled') hooks.press()
    else if (act === 'auto') toggleAuto()
  })
  document.body.append(prompt)
  let promptText = ''
  const setPrompt = (text: string) => {
    if (text === promptText) return
    promptText = text
    prompt.hidden = !text
    prompt.innerHTML = text
  }
  const choice = (act: 'sled' | 'auto', label: string) => `<button type="button" data-act="${act}">${key(act)}${label}</button>`
  const key = (what: 'sled' | 'auto') => {
    const mode = hooks.input()
    if (mode === 'touch') return ''
    if (what === 'sled') return mode === 'pad' ? '<kbd>Y</kbd>' : '<kbd>E</kbd>'
    return mode === 'pad' ? '<kbd>B</kbd>' : '<kbd>Enter</kbd>'
  }

  function look(): SledLook {
    const gear = hooks.gear()
    return { body: '#d8442a', accent: '#1f2a33', gear: gear.kind, gearColour: gear.colour }
  }

  /** Set up for a stage: a sled at its home, or none. */
  function setStage(next: SledHome | null, sampler: SampleTerrain | null) {
    end()
    home = next
    sample = sampler
    if (view) {
      view.object.removeFromParent()
      view.dispose()
      view = null
    }
    sled = null
    if (!home || !sample) {
      setPrompt('')
      return
    }
    sled = createSled(home.home.x, home.home.z, home.home.heading, sample)
    const ground = sample
    view = createSledView(look(), (x, z) => ground(x, z)?.height ?? Number.NaN)
    hooks.root().add(view.object)
    view.update(sled, 0)
  }

  const distance = () => (sled ? Math.hypot(game.skier.x - sled.x, game.skier.z - sled.z) : Infinity)
  const onFootReady = () => game.skier.grounded && !game.skier.rail && game.skier.crashed <= 0 && game.skier.speed < ON_FOOT_SLOW && !game.ride && !game.pause && game.challenge.kind === 'free'

  function getOn() {
    if (!sled || !view) return
    riding = true
    auto = false
    call = null
    since = 0
    parked = true
    view.setLook({ gear: hooks.gear().kind, gearColour: hooks.gear().colour })
    hooks.setDriving(true)
    hooks.show('On the sled', hooks.input() === 'touch' ? 'Stick up to go, down to brake' : hooks.input() === 'pad' ? 'RT or A to go, LT to brake' : 'W to go, S to brake')
    writeSkier()
  }

  function getOff() {
    if (!sled || !riding) return
    riding = false
    auto = false
    since = 0
    hooks.setDriving(false)
    // Step off on the left, facing where the sled points; downhill if the sled was going up.
    const sx = Math.cos(sled.heading)
    const sz = Math.sin(sled.heading)
    const x = sled.x + sx * 1.6
    const z = sled.z + sz * 1.6
    sled.vx = sled.vy = sled.vz = 0
    sled.forward = 0
    sled.load = 0
    hooks.spawnAt({ x, z, heading: downhill(x, z) ?? sled.heading })
  }

  /**
   * A hard hit: the rider goes over the bars and slides on past, glancing off to the open side,
   * and the sled stays where it hit. Get up and press the sled button to get back on.
   */
  function throwOff(vx: number, vz: number, speed: number) {
    if (!sled) return
    riding = false
    auto = false
    since = 0
    hooks.setDriving(false)
    const sx = Math.cos(sled.heading)
    const sz = Math.sin(sled.heading)
    // The side with no tree or wall, else the left.
    const side = hooks.blocked(sled.x + sx * 1.8, sled.z + sz * 1.8, 0.6) && !hooks.blocked(sled.x - sx * 1.8, sled.z - sz * 1.8, 0.6) ? -1 : 1
    const x = sled.x + sx * 1.8 * side
    const z = sled.z + sz * 1.8 * side
    const keep = 0.35
    const out = speed * 0.18 * side
    hooks.thrown({ x, z, heading: sled.heading }, vx * keep + sx * out, vz * keep + sz * out, speed)
  }

  /** End a ride without moving the rider (a spawn is putting them somewhere). */
  function end() {
    if (!riding) return
    riding = false
    auto = false
    hooks.setDriving(false)
    if (sled) {
      sled.vx = sled.vy = sled.vz = 0
      sled.forward = 0
      sled.load = 0
    }
  }

  /**
   * Bring the parked sled next to the rider: to their right, else their left, else behind, wherever
   * is clear of trees. It points the way they face, or down the fall line on a steep slope (parked
   * across a steep slope it would slide off sideways).
   */
  function bringTo(x: number, z: number, heading: number) {
    if (!sled || !sample) return
    call = null
    const here = sample(x, z)
    const steep = here ? Math.acos(Math.min(1, here.normal.y)) > 0.2 : false
    const face = (steep ? downhill(x, z) : null) ?? heading
    const spots: [number, number][] = [
      [x - Math.cos(heading) * 2.4, z - Math.sin(heading) * 2.4],
      [x + Math.cos(heading) * 2.4, z + Math.sin(heading) * 2.4],
      [x + Math.sin(heading) * 3, z - Math.cos(heading) * 3],
    ]
    const [px, pz] = spots.find(([sx, sz]) => sample?.(sx, sz) && !hooks.blocked(sx, sz, 1.1)) ?? [x, z]
    placeSled(sled, px, pz, face, sample)
    view?.update(sled, 0)
  }

  /** Bring it now: a short fade, then the sled is beside you and you are on it. */
  function bringNow() {
    call = null
    hooks.transition('Your sled', 0.5, () => {
      bringTo(game.skier.x, game.skier.z, game.skier.heading)
      getOn()
    })
  }

  /** Call the sled: it drives over if it is close, else it is brought. */
  function startCall() {
    if (!sled) return
    const d = distance()
    if (d > CALL_DRIVE) return bringNow()
    call = { time: 0, x: game.skier.x, z: game.skier.z, best: d, bestAt: 0 }
    hooks.show('Your sled is coming', `${key('sled')} to bring it now`)
  }

  /** A called sled driving itself over; brought instead if it stalls or takes too long. */
  function stepCall(dt: number) {
    if (!call || !sled || !sample) return
    call.time += dt
    // You moved off: it stops where it is.
    if (Math.hypot(game.skier.x - call.x, game.skier.z - call.z) > 12 || !onFootReady()) {
      call = null
      sled.vx = sled.vy = sled.vz = 0
      sled.forward = 0
      sled.load = 0
      return
    }
    const d = distance()
    if (d < call.best - 1) {
      call.best = d
      call.bestAt = call.time
    }
    if (d < 5 && Math.abs(sled.forward) < 1) {
      getOn()
      return
    }
    if (call.time > CALL_TIME || call.time - call.bestAt > CALL_STALL) {
      bringNow()
      return
    }
    stepSled(sled, pursue(sled, game.skier.x, game.skier.z), sample, dt, env)
  }

  /** The sled button: get on, get off, or call the sled over. */
  function press() {
    if (!sled || since < 0.5) return
    if (riding) {
      if (Math.abs(sled.forward) > 6 || !sled.grounded) {
        hooks.show('Slow down first', 'Stop to get off the sled')
        return
      }
      getOff()
      return
    }
    if (!onFootReady()) {
      if (game.challenge.kind !== 'free') hooks.show('Sled', 'The sled is for free riding')
      else if (game.skier.speed >= ON_FOOT_SLOW) hooks.show('Stop first', 'Stop to call your sled')
      return
    }
    if (distance() <= REACH) getOn()
    else if (call) bringNow()
    else startCall()
  }

  /** Toggle riding up the sled track by itself. */
  function toggleAuto(): boolean {
    if (!riding || !sled || !home?.track) return false
    auto = !auto
    if (auto) {
      autoIndex = nearestIndex(home.track, sled.x, sled.z)
      if (autoIndex >= home.track.length - 3) {
        auto = false
        hooks.show('Top of the track', 'Get off and drop in')
        return true
      }
      hooks.show('Riding up the track', 'Steer or brake to take over')
    }
    return true
  }

  /** One frame on the sled. Returns false when not riding. */
  function step(dt: number, input: SkiInput): boolean {
    if (!riding || !sled || !sample) return false
    let control: SledInput = {
      throttle: input.tuck || input.jump || input.grab ? 1 : 0,
      brake: input.brake,
      steer: input.steer,
    }
    // Just on: the brake holds it (on a steep slope it would roll away) until you drive or steer.
    if (parked) {
      if (control.throttle > 0 || Math.abs(control.steer) > 0.2) parked = false
      else control = { throttle: 0, brake: 1, steer: 0, park: true }
    }
    let scale = 1
    if (auto && home?.track) {
      if (Math.abs(input.steer) > 0.35 || input.brake > 0.3) {
        auto = false
        hooks.show('Driving', 'Autopilot off')
      } else {
        const drive = autopilot(sled, home.track, autoIndex)
        autoIndex = drive.index
        if (drive.done) {
          auto = false
          control = { throttle: 0, brake: 1, steer: 0 }
          hooks.show('Top of the track', `Get off ${key('sled')} and drop in`)
        } else {
          control = drive.input
          scale = AUTO_SPEEDUP
        }
      }
    }
    for (let i = 0; i < scale; i++) {
      const vx = sled.vx
      const vz = sled.vz
      const fast = Math.abs(sled.forward)
      if (!stepSled(sled, control, sample, dt, env)) {
        hooks.show('Edge of the map', 'Turn back')
        break
      }
      if (sled.blocked && fast > THROW_SPEED) {
        throwOff(vx, vz, fast)
        return true
      }
    }
    writeSkier()
    return true
  }

  /** The skier rides along: the camera, the map and the sound follow it. */
  function writeSkier() {
    if (!sled || !view) return
    view.update(sled, 1 / 60)
    view.toWorld(SLED_SEAT, seat)
    view.seatUp(seatUp)
    const s: SkiState = game.skier
    s.x = seat.x
    s.y = seat.y
    s.z = seat.z
    s.vx = sled.vx
    s.vy = sled.vy
    s.vz = sled.vz
    s.heading = sled.heading
    s.speed = sled.speed
    s.grounded = sled.grounded
    s.air = null
    s.rail = null
    s.crashed = 0
    s.tuck = false
    s.jumpHeld = false
    s.popCharge = 0
    s.windup = 0
    s.edgeAngle = 0
    s.skid = 0
    s.chatter = sled.grounded ? Math.min(0.6, sled.speed / 60) : 0
    s.mode = 'still'
    s.ridingSwitch = false
    s.offMap = false
    s.pitch = Math.acos(Math.min(1, Math.abs(sled.up.y)))
  }

  /** Per frame, riding or not: a called sled on its way, the parked sled's look and the prompt. */
  function present(dt: number) {
    since += dt
    if (!sled || !view) {
      setPrompt('')
      return
    }
    if (call && !game.pause) stepCall(dt)
    if (!riding) view.update(sled, dt)
    if (riding) {
      if (auto) setPrompt(`<span>Riding up the track · steer to take over</span>${choice('auto', 'Stop')}`)
      else if (Math.abs(sled.forward) < 3 && sled.grounded) setPrompt(`${choice('sled', 'Get off')}${home?.track ? choice('auto', 'Ride up the track') : ''}`)
      else setPrompt('')
      prompt.classList.toggle('sled-auto', auto)
      return
    }
    prompt.classList.remove('sled-auto')
    if (!onFootReady()) {
      setPrompt('')
      return
    }
    setPrompt(choice('sled', distance() <= REACH ? 'Ride the sled' : call ? 'Bring it now' : 'Call your sled'))
  }

  /**
   * The rider's body on the sled: seated cruising on packed snow, up on the boards in loose snow,
   * over jumps and in hard turns; hanging off the inside of a lean, uphill foot forward on a
   * sidehill, weight forward on the gas and climbs, back on the brake, knees soaking up landings.
   */
  function riderPose(dt: number): SledRiderPose {
    if (!sled || !view) return pose
    const ease = (from: number, to: number, rate: number) => from + (to - from) * Math.min(1, dt * rate)
    const fast = Math.min(1, Math.max(0, (sled.speed - 2) / 6))
    const stand = !sled.grounded ? 1 : Math.min(1, sled.powder * fast * 1.2 + Math.abs(sled.roll) * 1.4 + (sled.speed > 16 ? 0.35 : 0))
    pose.stand = ease(pose.stand, stand, stand > pose.stand ? 4 : 1.5)
    pose.bars = sled.steerShown
    pose.lean = ease(pose.lean, sled.roll, 10)
    pose.absorb = ease(pose.absorb, view.compression, 18)
    // Forward over the bars on the gas, up a climb and with the skis lifting; back going down; ready in the air.
    const fore = sled.grounded ? Math.max(-1, Math.min(1, (sled.lift / 0.14) * 0.9 + climbGrade(sled) * 2.2 + sled.load * 0.15)) : 0.2
    pose.fore = ease(pose.fore, fore, 5)
    const uphill = sled.grounded && sled.speed > 1.5 ? Math.max(-1, Math.min(1, -sled.sidePull / 4)) * (0.4 + 0.6 * sled.powder) : 0
    pose.sidehill = ease(pose.sidehill, uphill, 3)
    return pose
  }

  /** Uphill grade along the sled, -1..1 (positive climbing). */
  function climbGrade(s: SledState): number {
    const fx = -Math.sin(s.heading)
    const fz = Math.cos(s.heading)
    // The snow's normal leans away from uphill: climbing when the heading points against it.
    return -(s.up.x * fx + s.up.z * fz) / Math.max(0.2, s.up.y)
  }

  function downhill(x: number, z: number): number | null {
    const g = sample?.(x, z)
    if (!g) return null
    const flat = Math.hypot(g.normal.x, g.normal.z)
    if (flat < 0.05) return null
    // Heading h faces (-sin h, cos h); the fall line is along (n.x, n.z).
    return Math.atan2(-g.normal.x, g.normal.z)
  }

  return {
    setStage,
    press,
    toggleAuto,
    step,
    present,
    end,
    bringTo,
    get riding() {
      return riding
    },
    get auto() {
      return auto
    },
    /** How fast game time runs for the camera: the fast-forward, and a quicker follow at sled speeds. */
    get cameraPace() {
      return riding ? (auto ? AUTO_SPEEDUP : 1) * 1.8 : 1
    },
    get state(): SledState | null {
      return sled
    },
    /** The rider on the seat: a ground sample under the seat's tilt (the sled's lean and pitch), for the rider's pose. */
    seatGround(): SurfaceSample {
      if (sled) {
        seatGround.height = sled.y
        seatGround.normal = { x: seatUp.x, y: seatUp.y, z: seatUp.z }
      }
      return seatGround
    },
    riderPose,
    /** A called sled is on its way. */
    get calling() {
      return Boolean(call)
    },
    /** For a teleport that keeps the sled: the binoculars may put the sled there too. */
    hasSled: () => Boolean(sled),
  }
}

export type SledRide = ReturnType<typeof createSledRide>
