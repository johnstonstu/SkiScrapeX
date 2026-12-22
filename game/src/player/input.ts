import type { GrabKind, SkiInput } from '../sim'
import { effectiveAirScheme, usesTrickStick, type AirScheme } from '../app/airScheme'
import { edgeResponse, verticalIntent } from './padFeel'
import { createGamepadInput, DEFAULT_GAMEPAD_OPTIONS, type GamepadOptions, type MenuCommand } from './gamepad'
import { createHoldTap } from './holdTap'
import { rampKeySteer, type KeyChange } from './keySteer'
import { createKeyMap, type KeyBindings } from './keyBindings'
import { touchModeAfter } from './touchMode'
import { dragStick, holdsAt, type HoldTarget } from './touchStick'
import { createTwoStick } from './twoStick'

export interface ControlOptions extends GamepadOptions {
  /** 0.5 to 1.5: how quickly keys and sticks reach full edge. */
  steering: number
  invertPitch: boolean
  /** Touch: which thumb has the buttons. Left mirrors the layout. */
  touchHand: 'right' | 'left'
  /** Touch: button size, a scale on the layout. */
  touchSize: number
  /** Touch: short buzzes on landings, rails and crashes where the phone can (Android). */
  vibrate: boolean
  /** Leg poses in the air on the right stick (skis only). */
  twoStickPoses: boolean
  /** Steer + body: the right stick held partway up or down is a manual (snowboard). */
  twoStickManuals: boolean
  /** Right-stick spin gain for schemes C and D, independent of ground steering. */
  trickSensitivity: number
  /** 0 disables controller vibration, 1 uses its full configured strength. */
  rumbleStrength: number
  controllerRumble: boolean
  /** Optional left and right mouse buttons for grabs on the play canvas. */
  mouseGrabs: boolean
}

type Hold = 'jump' | 'grabL' | 'grabR'
/** Seconds of steering on the stick after which the resting "Steer" stick stops showing. */
const GHOST_LEARNED_S = 12
const GHOST_KEY = 'skiscrapex.touchSteerSeconds'

export interface Controls {
  read(): SkiInput
  pollGamepad(inMenu: boolean): MenuCommand[]
  setOptions(options: Partial<ControlOptions>): void
  /** Where the rider is: steer + body reads the right stick as leg poses in the air and as presses and balance on a rail. */
  setWhere(where: 'snow' | 'air' | 'rail'): void
  /** Remapped keys (Settings > Controls > Keys). */
  setKeyBindings(bindings: KeyBindings): void
  /** A gamepad is the most recently used input. */
  readonly gamepad: boolean
  /** The active pad's id string, for naming its buttons (ui/prompts.ts). */
  readonly padId: string
  /** Raw left X/Y and right X/Y from the Gamepad API, including while menus are open. */
  readonly padAxes: readonly [number, number, number, number]
  /** Effective scheme for regular controls, including C/D's keyboard and touch fallback. */
  readonly airScheme: AirScheme
  /** Dual-rumble on the active pad when supported. */
  rumble(weak: number, strong: number, durationMs?: number): void
  /** Edge-triggered actions, cleared on read. */
  takeActions(): Set<Action>
  /** 0..1 while a marker button (D-pad up, B, or the touch flag) is held toward a drop. */
  markerProgress(): number
  push(action: Action): void
  /** On-screen stick and buttons showing; follows the input last used (`touchMode.ts`). */
  readonly touch: boolean
  /** Called when `touch` changes. */
  onTouchChange(listener: (touch: boolean) => void): void
  /** On a lift the touch Jump button is Skip (tap once for the top, again for the snow). */
  setRiding(riding: boolean): void
  /** In a lift lane: the touch Lift button shows. */
  setLiftLane(inLane: boolean): void
  /** Skip is held: B on a pad, Enter on keys, or the touch Lift button (lift lanes). */
  liftHeld(): boolean
  /** Two-stick skis are on and the controller is the input in use. */
  readonly twoStick: boolean
  /** Two-stick skis: a flick pop loaded on the tails or the tips, for the readout. */
  readonly flickLoaded: 'tails' | 'tips' | null
  /** Steer + body: where the right stick has the weight, [sideways, tail to tip], for the readout. */
  readonly bodyWeight: readonly [number, number]
  clear(): void
  dispose(): void
}

export type Action = 'reset' | 'retryPin' | 'camera' | 'debug' | 'map' | 'runs' | 'skip' | 'style' | 'settings' | 'challenges' | 'title' | 'pause' | 'player' | 'prevTrack' | 'nextTrack' | 'markerSet' | 'markerBack' | `slope${number}`

/** Full stick deflection, CSS pixels (position control: offset maps straight to edge). */
const STICK_RANGE_PX = 60
/** Vertical offset past which the stick means tuck (up) or brake (down). */
const STICK_VERTICAL_PX = 28
/** The vertical push must be at least this share of the sideways push to count (about 55° off vertical). Guess, tune in play. */
const STICK_VERTICAL_SHARE = 0.7
/** Keyboard steering ramps like an analog stick: a tap is a light edge, a hold commits. */
const KEY_RISE = 11
const KEY_RELEASE = 10

function grabDirection(pitch: number, previous: number, threshold: number): number {
  if (pitch > threshold - (previous === 1 ? 0.12 : 0)) return 1
  if (pitch < -threshold + (previous === -1 ? 0.12 : 0)) return -1
  return 0
}

/**
 * Keyboard everywhere. On touch screens: a floating stick on the left
 * (left/right edge, up tuck, down brake; in the air it spins and flips) and
 * Jump on the right, with a grab button for each hand in the air, like the
 * controller's triggers. Mapping follows the research notes in
 * game/research/ski-physics-and-freestyle.md (position control beats rate
 * control on touch). Left-handed players can mirror it (Settings > Controls).
 */
export function createControls(root: HTMLElement): Controls {
  const keys = new Set<string>()
  // Keys pressed since the last read. A tap that goes down and up between two
  // frames still counts as held for one read, so a slow frame cannot drop it.
  const tapped = new Set<string>()
  const has = (code: string) => keys.has(code) || tapped.has(code)
  // Steer key changes with their times since the last read, for the time-based ramp.
  const steerKeyCodes = new Set(['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD'])
  const keyWant = () => (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0)
  let steerChanges: KeyChange[] = []
  let readWant = 0
  const noteSteerKey = (code: string) => {
    if (steerKeyCodes.has(code)) steerChanges.push({ t: performance.now(), want: keyWant() })
  }
  const actions = new Set<Action>()
  let touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch')
  const touchListeners: ((touch: boolean) => void)[] = []
  const setTouch = (next: boolean) => {
    if (next === touch) return
    touch = next
    layer.hidden = !touch
    if (!touch) onBlur()
    for (const listener of touchListeners) listener(touch)
  }
  const keyActions: Record<string, Action> = {
    KeyR: 'reset',
    KeyV: 'retryPin',
    KeyC: 'camera',
    Backquote: 'debug',
    KeyI: 'debug',
    KeyM: 'map',
    KeyT: 'runs',
    KeyO: 'style',
    KeyG: 'settings',
    KeyH: 'challenges',
    KeyP: 'player',
    BracketLeft: 'prevTrack',
    BracketRight: 'nextTrack',
    Enter: 'skip',
    Escape: 'pause',
  }
  let keySteer = 0
  let lastRead = performance.now()
  let lastStickRead = 0
  const options: ControlOptions = { ...DEFAULT_GAMEPAD_OPTIONS, steering: 1, invertPitch: false, touchHand: 'right', touchSize: 1, vibrate: true, twoStickPoses: true, twoStickManuals: false, trickSensitivity: 1, rumbleStrength: 1, controllerRumble: true, mouseGrabs: false }
  const twoStick = createTwoStick()
  let where: 'snow' | 'air' | 'rail' = 'snow'
  let padJumpWas = false
  let verticalHeld = 0
  let padJumpLetGo = -Infinity
  let jumpCancelled = false
  const gamepad = createGamepadInput()
  const pad = gamepad.state
  let usingPad = false
  let inMenu = false
  const padLocked = () => usingPad && !inMenu && !options.twoStick && options.airScheme !== 'classic' && (pad.jump || padJumpWas || where === 'air')
  let grabKind: GrabKind = 'mute'
  let handsWere = 0
  let grabZoneWas = 0
  const playCanvas = root.querySelector<HTMLCanvasElement>('#view')
  let mouseHands = 0
  // B on the keyboard and the touch flag: tap to go back to the marker, hold to drop one.
  const keyMarker = createHoldTap()
  const touchMarker = createHoldTap()
  let touchMarkerDown = false

  // Remapped keys arrive as the key code the code below reads (keyBindings.ts).
  let keyMap = createKeyMap({})
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement && event.code !== 'Escape') return
    const code = keyMap(event.code)
    if (code === null) return
    const action = keyActions[code]
    if (padLocked()) {
      if (!event.repeat && action) actions.add(action)
      return
    }
    usingPad = false
    setTouch(touchModeAfter(touch, { kind: 'key', code }))
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return
    if (event.code === 'Enter' && event.target instanceof HTMLButtonElement) return
    if (!keys.has(code)) {
      keys.add(code)
      noteSteerKey(code)
    }
    tapped.add(code)
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) event.preventDefault()
    if (event.repeat) return
    if (action) actions.add(action)
    if (/^Digit[1-9]$/.test(code)) actions.add(`slope${Number(code.slice(5))}`)
  }
  const onKeyUp = (event: KeyboardEvent) => {
    const code = keyMap(event.code)
    if (code === null) return
    keys.delete(code)
    noteSteerKey(code)
  }
  const onPointer = (event: PointerEvent) => {
    if (padLocked()) return
    usingPad = false
    setTouch(touchModeAfter(touch, { kind: 'pointer', pointerType: event.pointerType }))
  }
  const pressMouse = (event: MouseEvent) => {
    if (!options.mouseGrabs || inMenu) return
    if (event.button === 0) mouseHands |= 1
    if (event.button === 2) mouseHands |= 2
  }
  const releaseMouse = (event: MouseEvent) => {
    // A pair of buttons on one mouse produces only one pointerup. Use the whole MouseEvent mask.
    mouseHands &= event.buttons
  }
  const mouseMenu = (event: MouseEvent) => {
    if (options.mouseGrabs && !inMenu) event.preventDefault()
  }
  const onBlur = () => {
    twoStick.reset()
    keys.clear()
    tapped.clear()
    steerChanges = []
    readWant = 0
    keySteer = 0
    handsWere = 0
    grabZoneWas = 0
    mouseHands = 0
    padJumpWas = false
    padJumpLetGo = -Infinity
    jumpCancelled = true
    gamepad.rearm()
    verticalHeld = 0
    keyMarker.cancel()
    touchMarker.cancel()
    touchMarkerDown = false
    stick.pointer = null
    stick.x = stick.y = 0
    base.classList.remove('on')
    thumb.classList.remove('on')
    thumbs.clear()
    showHeld()
    releaseLift()
    releaseMarker()
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('pointerdown', onPointer)
  window.addEventListener('mouseup', releaseMouse)
  playCanvas?.addEventListener('mousedown', pressMouse)
  playCanvas?.addEventListener('contextmenu', mouseMenu)

  // Touch layer: a floating stick, Jump, a grab button per hand (in the air) and the marker flag.
  const stick = { pointer: null as number | null, ox: 0, oy: 0, x: 0, y: 0 }
  /** Each finger on the action buttons and what it holds now (it can slide between them). */
  const thumbs = new Map<number, Hold[]>()
  const held = new Set<Hold>()
  let riding = false
  let skipFired = false
  let steerSeconds = 0
  try {
    steerSeconds = Number(localStorage.getItem(GHOST_KEY)) || 0
  } catch {
    // Private mode: show the resting stick each visit.
  }
  let steerSaved = steerSeconds
  const layer = document.createElement('div')
  layer.id = 'touch'
  layer.hidden = !touch
  layer.innerHTML = `
    <div class="steer-zone" aria-label="Drag to steer; up to tuck, down to brake"><span class="base"></span><span class="thumb"></span></div>
    <div class="steer-ghost" aria-hidden="true"><span class="ring"></span><span class="dot"></span><span class="ghost-label">Drag to steer</span></div>
    <button type="button" class="hold grab grab-l" data-hold="grabL" aria-label="Grab, left hand"><span class="hand">L</span><span class="word">Grab</span></button>
    <button type="button" class="hold grab grab-r" data-hold="grabR" aria-label="Grab, right hand"><span class="hand">R</span><span class="word">Grab</span></button>
    <button type="button" class="hold jump" data-hold="jump"><span class="ski-word">Jump</span><span class="ride-word">Skip ▸▸</span></button>
    <button type="button" class="lift-lane" aria-label="Hold to ride Quickdraw back to the top"><span class="lane-glyph" aria-hidden="true">⤴</span><span class="lane-word">Lift</span></button>
    <button type="button" class="marker" aria-label="Session marker: tap to go back, hold to drop one here"><span aria-hidden="true">⚑</span></button>
  `
  root.append(layer)
  const zone = layer.querySelector<HTMLElement>('.steer-zone')!
  const base = layer.querySelector<HTMLElement>('.base')!
  const thumb = layer.querySelector<HTMLElement>('.thumb')!
  const holdButtons = [...layer.querySelectorAll<HTMLButtonElement>('[data-hold]')]
  const capture = (el: Element, pointerId: number) => {
    try {
      el.setPointerCapture(pointerId)
    } catch {
      // A pointer the browser already let go of (or a synthetic one in tests).
    }
  }
  const placeStick = () => {
    for (const el of [base, thumb]) {
      el.style.left = `${stick.ox}px`
      el.style.top = `${stick.oy}px`
    }
  }

  zone.addEventListener('pointerdown', (event) => {
    if (stick.pointer !== null) return
    stick.pointer = event.pointerId
    stick.ox = event.clientX
    stick.oy = event.clientY
    stick.x = stick.y = 0
    capture(zone, event.pointerId)
    placeStick()
    base.classList.add('on')
    thumb.classList.add('on')
    thumb.style.transform = 'translate(-50%, -50%)'
  })
  zone.addEventListener('pointermove', (event) => {
    if (event.pointerId !== stick.pointer) return
    const next = dragStick(stick.ox, stick.oy, event.clientX, event.clientY, STICK_RANGE_PX)
    Object.assign(stick, next)
    placeStick()
    thumb.style.transform = `translate(-50%, -50%) translate(${event.clientX - stick.ox}px, ${event.clientY - stick.oy}px)`
  })
  const endStick = (event: PointerEvent) => {
    if (event.pointerId !== stick.pointer) return
    stick.pointer = null
    stick.x = stick.y = 0
    base.classList.remove('on')
    thumb.classList.remove('on')
  }
  zone.addEventListener('pointerup', endStick)
  zone.addEventListener('pointercancel', endStick)

  /** The action buttons a finger at (x, y) is on. Hidden buttons (grabs on the ground) do not count. */
  const holdsUnder = (x: number, y: number): Hold[] => {
    const targets: HoldTarget<Hold>[] = []
    for (const button of holdButtons) {
      if (getComputedStyle(button).pointerEvents === 'none') continue
      const r = button.getBoundingClientRect()
      if (!r.width) continue
      targets.push({ kind: button.dataset.hold as Hold, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2 })
    }
    return holdsAt(x, y, targets, ['grabL', 'grabR'])
  }
  const showHeld = () => {
    held.clear()
    for (const kinds of thumbs.values()) for (const kind of kinds) held.add(kind)
    for (const button of holdButtons) button.classList.toggle('on', held.has(button.dataset.hold as Hold))
  }
  for (const button of holdButtons) {
    button.addEventListener('pointerdown', (event) => {
      capture(button, event.pointerId)
      const under = holdsUnder(event.clientX, event.clientY)
      thumbs.set(event.pointerId, under.length ? under : [button.dataset.hold as Hold])
      if (riding && button.dataset.hold === 'jump') {
        // On a lift Jump is Skip: one press, one skip, at the press.
        actions.add('skip')
        skipFired = true
      }
      showHeld()
    })
    button.addEventListener('pointermove', (event) => {
      if (!thumbs.has(event.pointerId)) return
      const was = thumbs.get(event.pointerId)!
      const now = holdsUnder(event.clientX, event.clientY)
      // Sliding off every button keeps the last one held (a thumb drifts); sliding onto another swaps.
      if (!now.length || (now.length === was.length && now.every((k, i) => k === was[i]))) return
      thumbs.set(event.pointerId, now)
      showHeld()
    })
    const release = (event: PointerEvent) => {
      if (!thumbs.delete(event.pointerId)) return
      showHeld()
    }
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', release)
    button.addEventListener('contextmenu', (event) => event.preventDefault())
  }

  const liftButton = layer.querySelector<HTMLButtonElement>('.lift-lane')!
  let touchLiftDown = false
  const releaseLift = () => {
    touchLiftDown = false
    liftButton.classList.remove('on')
  }
  liftButton.addEventListener('pointerdown', (event) => {
    capture(liftButton, event.pointerId)
    touchLiftDown = true
    liftButton.classList.add('on')
  })
  liftButton.addEventListener('pointerup', releaseLift)
  liftButton.addEventListener('pointercancel', releaseLift)
  liftButton.addEventListener('contextmenu', (event) => event.preventDefault())

  const markerButton = layer.querySelector<HTMLButtonElement>('.marker')!
  const releaseMarker = () => {
    touchMarkerDown = false
    markerButton.classList.remove('on')
  }
  markerButton.addEventListener('pointerdown', (event) => {
    capture(markerButton, event.pointerId)
    touchMarkerDown = true
    markerButton.classList.add('on')
  })
  markerButton.addEventListener('pointerup', releaseMarker)
  markerButton.addEventListener('pointercancel', releaseMarker)
  markerButton.addEventListener('contextmenu', (event) => event.preventDefault())

  const applyLayout = () => {
    layer.classList.toggle('left-hand', options.touchHand === 'left')
    layer.style.setProperty('--touch-scale', String(options.touchSize))
    layer.classList.toggle('learned', steerSeconds >= GHOST_LEARNED_S)
  }
  applyLayout()

  return {
    get touch() {
      return touch
    },
    onTouchChange(listener) {
      touchListeners.push(listener)
    },
    get twoStick() {
      return options.twoStick && usingPad
    },
    get flickLoaded() {
      return twoStick.loaded
    },
    get bodyWeight() {
      return twoStick.weight
    },
    setLiftLane(inLane) {
      layer.classList.toggle('lane', inLane)
      if (!inLane) releaseLift()
    },
    liftHeld() {
      return pad.skip || keys.has('Enter') || keys.has('NumpadEnter') || touchLiftDown
    },
    setRiding(next) {
      if (next === riding) return
      riding = next
      layer.classList.toggle('riding', riding)
    },
    pollGamepad(menu) {
      inMenu = menu
      const now = performance.now()
      const { commands, used, changed } = gamepad.poll(now, inMenu, actions, options)
      if (changed || inMenu) verticalHeld = 0
      if (changed && padJumpWas) jumpCancelled = true
      if (used) usingPad = true
      else if (!gamepad.connected && !padLocked()) usingPad = false
      if (inMenu) {
        keyMarker.cancel()
        touchMarker.cancel()
      } else {
        for (const press of [keyMarker.update(has('KeyB'), now), touchMarker.update(touchMarkerDown, now)]) {
          if (press === 'tap') actions.add('markerBack')
          else if (press === 'hold') actions.add('markerSet')
        }
      }
      return commands
    },
    read() {
      const now = performance.now()
      // Ramp over the real key times since the last read (at most 0.1 s back) and steer with the mean.
      const from = Math.max(lastRead, now - 100)
      lastRead = now
      const ramp = rampKeySteer(keySteer, readWant, steerChanges, from, now, KEY_RISE * options.steering, KEY_RELEASE)
      keySteer = ramp.value
      const keyMean = ramp.mean
      readWant = keyWant()
      steerChanges = []
      // Two-stick skis: the controller's two sticks are the two skis (twoStick.ts), unless keys are steering.
      const legsOn = options.twoStick && usingPad && stick.pointer === null && keyMean === 0
      const legs = legsOn ? twoStick.read({ lx: pad.x, ly: pad.y, rx: pad.rx, ry: pad.ry }, now / 1000, options.steering, 'body', where, options.twoStickPoses, options.twoStickManuals) : null
      if (!legsOn) twoStick.reset()
      // Analog sticks (touch or gamepad): sensitivity scales the deflection needed for full edge.
      const analog = (v: number) => Math.max(-1, Math.min(1, v * options.steering))
      const stickX = stick.pointer !== null ? analog(stick.x) : analog(pad.x)
      const stickY = stick.pointer !== null ? stick.y : pad.y

      // A stick pushed mostly sideways is a turn, even if the thumb drifts down or up:
      // only a push within about 55° of vertical tucks or brakes, so a phone or pad
      // turn no longer catches the brake and skids out (keys already worked this way).
      const rawX = stick.pointer !== null ? stick.x : pad.x
      const ridingPad = !legs && stick.pointer === null && where === 'snow' && !inMenu
      const vertical = legs ? 0 : verticalIntent(rawX, stickY, ridingPad ? verticalHeld : 0, STICK_VERTICAL_PX / STICK_RANGE_PX, STICK_VERTICAL_SHARE)
      verticalHeld = ridingPad ? vertical : 0
      const up = has('ArrowUp') || has('KeyW') || (vertical && stickY < 0) || (legs !== null && legs.choose > 0)
      const padBrake = pad.brake
      const down = has('ArrowDown') || has('KeyS') || (vertical && stickY > 0) || padBrake > 0.3 || (legs !== null && legs.choose < 0)
      const stickPitch = Math.abs(stickY) > 0.45 ? -stickY : 0
      const keyPitch = (has('ArrowUp') || has('KeyW') ? 1 : 0) - (has('ArrowDown') || has('KeyS') ? 1 : 0)
      // One hand each (Stu, 2026-11-29): LT or J (or Shift) grabs with the left hand, RT or K with the right.
      const leftHand = has('KeyJ') || has('ShiftLeft') || has('ShiftRight') || pad.leftGrab
      const rightHand = has('KeyK') || pad.right
      // Touch: a grab button for each hand, the same grabs as the triggers.
      const leftAny = leftHand || held.has('grabL') || (mouseHands & 1) !== 0
      const rightAny = rightHand || held.has('grabR') || (mouseHands & 2) !== 0
      const grab = leftAny || rightAny
      const hands = (leftAny ? 1 : 0) | (rightAny ? 2 : 0)
      // The grab is chosen when it starts, from the hand and the direction held. Both hands is a
      // truck driver, also when the second hand joins mid-grab.
      // The test air schemes on a controller: the stick that is not spinning picks the grab, and moving it
      // while holding changes the grab. Hold through spins on the left stick, so the right one picks;
      // with a trick stick it is the other way round.
      const padOnly = usingPad && (padLocked() || (stick.pointer === null && keyMean === 0))
      const scheme = effectiveAirScheme(options.airScheme, padOnly)
      const trickStick = !legs && usesTrickStick(scheme)
      const freeStick = options.airScheme === 'hold' && padOnly
      const liveGrab = !legs && (freeStick || trickStick || scheme === 'left')
      const leftVertical = Math.abs(pad.y) >= STICK_VERTICAL_SHARE * Math.abs(pad.x) * (grabZoneWas === 0 ? 1 : 0.8)
      const grabPitch = freeStick ? -pad.ry : leftVertical ? -pad.y : 0
      const grabZone = liveGrab
        ? grabDirection(grabPitch, grabZoneWas, freeStick ? 0.5 : STICK_VERTICAL_PX / STICK_RANGE_PX)
        : up ? 1 : down ? -1 : 0
      const handChanged = hands !== handsWere && (liveGrab || options.mouseGrabs || hands === 3)
      const directionChanged = liveGrab && grabZone !== grabZoneWas
      if (grab && (handsWere === 0 || handChanged || directionChanged)) {
        grabKind = hands === 3
          ? 'truck'
          : hands === 1
            ? grabZone > 0 ? 'nose' : grabZone < 0 ? 'japan' : 'mute'
            : grabZone > 0 ? 'critical' : grabZone < 0 ? 'tail' : 'safety'
      }
      handsWere = hands
      grabZoneWas = grab ? grabZone : 0
      const brakeKey = has('ArrowDown') || has('KeyS')
      // On a lift the touch Jump button is Skip, so it must not also crouch on the snow after.
      if (!held.has('jump')) skipFired = false
      const jump = has('Space') || (held.has('jump') && !skipFired) || pad.jump
      // Learn when the player has found the stick: the resting "Drag to steer" stick then goes.
      if (stick.pointer !== null && steerSeconds < GHOST_LEARNED_S) {
        steerSeconds += Math.min(0.1, (now - (lastStickRead || now)) / 1000)
        if (steerSeconds >= GHOST_LEARNED_S || steerSeconds - steerSaved > 2) {
          steerSaved = steerSeconds
          try {
            localStorage.setItem(GHOST_KEY, steerSeconds.toFixed(1))
          } catch {
            // Storage full or blocked: it is only a hint.
          }
          layer.classList.toggle('learned', steerSeconds >= GHOST_LEARNED_S)
        }
      }
      lastStickRead = stick.pointer !== null ? now : 0
      tapped.clear()
      const noPop = jumpCancelled
      jumpCancelled = false
      if (padJumpWas && !pad.jump && !noPop) padJumpLetGo = now
      padJumpWas = pad.jump
      if (legs) {
        // A let go of within the last moment pops even if the sticks just stood up.
        const pitch = legs.pitch * (options.invertPitch ? -1 : 1)
        return {
          steer: legs.steer,
          spin: legs.spin,
          directionalSteering: false,
          brake: padBrake > 0.3 ? padBrake : 0,
          tuck: legs.tuck || pad.tuck,
          jump: jump || legs.jump,
          noPop: noPop || (legs.noPop && !pad.jump && now - padJumpLetGo > 150),
          grab,
          grabKind: grab ? grabKind : undefined,
          pitch,
          legs: legs.legs,
        }
      }
      return {
        steer: keyMean !== 0 ? keyMean : ridingPad && !jump && !padLocked() ? analog(edgeResponse(pad.x)) : stickX,
        railSteer: keyMean !== 0 ? Math.sign(keyMean) : rawX,
        directionalSteering: keyMean !== 0,
        brake: down ? Math.max(padBrake > 0.3 ? padBrake : 0, brakeKey || (vertical && stickY > 0) ? 1 : 0) : 0,
        tuck: up && !down,
        jump,
        noPop,
        grab,
        grabKind: grab ? grabKind : undefined,
        pitch: (keyPitch !== 0 ? keyPitch : stickPitch) * (options.invertPitch ? -1 : 1),
        // The regular controls ride the arcade feel; steer + body (above) the simulated one.
        feel: 'arcade',
        airScheme: scheme === 'classic' ? 'classic' : 'hold',
        popStick: scheme === 'left' ? { x: pad.x, y: -pad.y * (options.invertPitch ? -1 : 1) } : undefined,
        trick: trickStick ? { x: Math.max(-1, Math.min(1, pad.rx * options.trickSensitivity)), y: (Math.abs(pad.ry) > 0.3 ? -pad.ry : 0) * (options.invertPitch ? -1 : 1) } : undefined,
      }
    },
    setWhere(next) {
      if (next !== where) verticalHeld = 0
      where = next
      if (next === 'snow' && !gamepad.connected && !padLocked()) usingPad = false
    },
    setOptions(next) {
      const changingScheme = next.airScheme !== undefined && next.airScheme !== options.airScheme
      const changingMode = next.twoStick !== undefined && next.twoStick !== options.twoStick
      if (changingScheme || changingMode) onBlur()
      if (next.mouseGrabs === false) mouseHands = 0
      Object.assign(options, next)
      applyLayout()
    },
    setKeyBindings(bindings) {
      keyMap = createKeyMap(bindings)
      onBlur()
    },
    get gamepad() {
      return usingPad
    },
    get padId() {
      return gamepad.id
    },
    get padAxes() {
      return gamepad.rawAxes
    },
    get airScheme() {
      return effectiveAirScheme(options.airScheme, usingPad)
    },
    rumble(weak, strong, durationMs = 80) {
      if (usingPad || !touch) {
        if (options.controllerRumble && options.rumbleStrength > 0) gamepad.rumble(weak * options.rumbleStrength, strong * options.rumbleStrength, durationMs)
        return
      }
      // Phones have one motor and no strength: buzz only for the bigger moments, shorter for softer ones.
      if (options.vibrate && strong >= 0.4 && 'vibrate' in navigator) navigator.vibrate(Math.round(Math.min(200, durationMs * strong)))
    },
    push(action) {
      actions.add(action)
    },
    markerProgress() {
      const now = performance.now()
      return Math.max(gamepad.markerProgress(now), keyMarker.progress(now), touchMarker.progress(now))
    },
    takeActions() {
      const taken = new Set(actions)
      actions.clear()
      return taken
    },
    clear: onBlur,
    dispose() {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('mouseup', releaseMouse)
      playCanvas?.removeEventListener('mousedown', pressMouse)
      playCanvas?.removeEventListener('contextmenu', mouseMenu)
      layer.remove()
    },
  }
}
