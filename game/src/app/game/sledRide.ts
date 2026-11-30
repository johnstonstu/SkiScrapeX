import * as THREE from 'three'
import type { SkiInput, SkiState, SampleTerrain, SurfaceSample } from '../../sim'
import type { Spawn } from '../../sim/slopes'
import { createSled, placeSled, stepSled, type SledInput, type SledState } from '../../sim/sled'
import { autopilot, nearestIndex } from '../../sim/sledPilot'
import { createSledView, SLED_SEAT, type SledLook } from '../../render/scenery/sledView'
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
  /** A short fade with a message, then `then` (physics waits). */
  transition(message: string, seconds: number, then: () => void): void
  /** A short card. */
  show(title: string, detail: string): void
  /** Which button the prompts name. */
  input(): 'keys' | 'pad' | 'touch'
  /** Follow camera: the tight style while driving (the steady style holds the view down the hill). */
  setDriving(on: boolean): void
  blocked(x: number, z: number, radius: number): boolean
  /** The rider's skis or board, for the rack. */
  gear(): { kind: 'skis' | 'snowboard'; colour: string }
  /** Ask for the sled action (the prompt is a button on touch screens). */
  press(): void
}

/** Close enough to the parked sled to get on, metres. */
const REACH = 10
/** Slower than this on foot to get on or call the sled, m/s. */
const ON_FOOT_SLOW = 2.5
/** Fast-forward on the sled track ride. */
const AUTO_SPEEDUP = 4

/**
 * The snowmobile on a location that has one: parked at the hut, ridden anywhere, and able to
 * ride itself up the sled track (fast-forward) so getting back to the top is quick.
 *
 * One sled per session. Getting off leaves it where it stopped. Stopped far from it, the same
 * button calls it to you (a short fade). A spawn of any kind (a restart, the marker, a drop-in
 * or the binoculars) ends a ride and leaves the sled parked where it was.
 */
export function createSledRide(game: GameState, hooks: SledHooks) {
  let home: SledHome | null = null
  let sled: SledState | null = null
  let view: ReturnType<typeof createSledView> | null = null
  let sample: SampleTerrain | null = null
  let riding = false
  let auto = false
  let autoIndex = 0
  /** Seconds since the last get on or off: a press during the swing is ignored. */
  let since = 99
  const seat = new THREE.Vector3()
  const seatGround: SurfaceSample = { height: 0, normal: { x: 0, y: 1, z: 0 } }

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
    view = createSledView(look())
    hooks.root().add(view.object)
    view.update(sled, 0)
  }

  const distance = () => (sled ? Math.hypot(game.skier.x - sled.x, game.skier.z - sled.z) : Infinity)
  const onFootReady = () => game.skier.grounded && !game.skier.rail && game.skier.crashed <= 0 && game.skier.speed < ON_FOOT_SLOW && !game.ride && !game.pause && game.challenge.kind === 'free'

  function getOn() {
    if (!sled || !view) return
    riding = true
    auto = false
    since = 0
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

  /** Bring the parked sled next to the rider, pointing the way they face. */
  function bringTo(x: number, z: number, heading: number) {
    if (!sled || !sample) return
    // A couple of metres to the rider's right, on the snow.
    const rx = x - Math.cos(heading) * 2.4
    const rz = z - Math.sin(heading) * 2.4
    placeSled(sled, sample(rx, rz) ? rx : x, sample(rx, rz) ? rz : z, heading, sample)
    view?.update(sled, 0)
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
    else {
      hooks.transition('Your sled', 0.7, () => {
        bringTo(game.skier.x, game.skier.z, game.skier.heading)
        getOn()
      })
    }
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
    since += dt
    if (!riding || !sled || !sample) return false
    let control: SledInput = {
      throttle: input.tuck || input.jump || input.grab ? 1 : 0,
      brake: input.brake,
      steer: input.steer,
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
      if (!stepSled(sled, control, sample, dt, { blocked: hooks.blocked })) {
        hooks.show('Edge of the map', 'Turn back')
        break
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

  /** Per frame, riding or not: the parked sled's look and the prompt. */
  function present(dt: number) {
    if (!sled || !view) {
      setPrompt('')
      return
    }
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
    setPrompt(choice('sled', distance() <= REACH ? 'Ride the sled' : 'Call your sled'))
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
    /** The rider on the seat: a ground sample under the sled's tilt, for the rider's pose. */
    seatGround(): SurfaceSample {
      if (sled) {
        seatGround.height = sled.y
        seatGround.normal = sled.up
      }
      return seatGround
    },
    /** For a teleport that keeps the sled: the binoculars may put the sled there too. */
    hasSled: () => Boolean(sled),
  }
}

export type SledRide = ReturnType<typeof createSledRide>
