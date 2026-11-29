import type { GrabKind, SkiInput } from '../sim'
import { createGamepadInput, type MenuCommand } from './gamepad'
import { createHoldTap } from './holdTap'
import { rampKeySteer, type KeyChange } from './keySteer'
import { touchModeAfter } from './touchMode'

export interface ControlOptions {
  /** 0.5 to 1.5: how quickly keys and sticks reach full edge. */
  steering: number
  invertPitch: boolean
}

export interface Controls {
  /** `airborne`: the rider is off the snow, so a squeeze of LT is a left-hand grab rather than the brake. */
  read(context?: { airborne: boolean }): SkiInput
  pollGamepad(inMenu: boolean): MenuCommand[]
  setOptions(options: ControlOptions): void
  /** A gamepad is the most recently used input. */
  readonly gamepad: boolean
  /** The active pad's id string, for naming its buttons (ui/prompts.ts). */
  readonly padId: string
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
  clear(): void
  dispose(): void
}

export type Action = 'reset' | 'camera' | 'debug' | 'map' | 'runs' | 'skip' | 'style' | 'settings' | 'challenges' | 'title' | 'pause' | 'player' | 'prevTrack' | 'nextTrack' | 'markerSet' | 'markerBack' | `slope${number}`

/** Full stick deflection, CSS pixels (position control: offset maps straight to edge). */
const STICK_RANGE_PX = 60
/** Vertical offset past which the stick means tuck (up) or brake (down). */
const STICK_VERTICAL_PX = 28
/** The vertical push must be at least this share of the sideways push to count (about 55° off vertical). Guess, tune in play. */
const STICK_VERTICAL_SHARE = 0.7
/** Keyboard steering ramps like an analog stick: a tap is a light edge, a hold commits. */
const KEY_RISE = 11
const KEY_RELEASE = 10

/**
 * Keyboard everywhere. On touch screens: a floating stick on the left
 * (left/right edge, up tuck, down brake; in the air it spins and flips) and
 * Jump / Grab on the right. Mapping follows the research notes in
 * game/research/ski-physics-and-freestyle.md (position control beats rate
 * control on touch).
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
  const options: ControlOptions = { steering: 1, invertPitch: false }
  const gamepad = createGamepadInput()
  const pad = gamepad.state
  let usingPad = false
  let grabKind: GrabKind = 'mute'
  let grabWasHeld = false
  let handsWere = 0
  // LT is the brake when squeezed on the snow and the left-hand grab when squeezed in the
  // air; each squeeze keeps the job it started with until it is let go.
  let leftTrigger: 'brake' | 'grab' | null = null
  // B on the keyboard and the touch flag: tap to go back to the marker, hold to drop one.
  const keyMarker = createHoldTap()
  const touchMarker = createHoldTap()
  let touchMarkerDown = false

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement && event.code !== 'Escape') return
    usingPad = false
    setTouch(touchModeAfter(touch, { kind: 'key', code: event.code }))
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return
    if (event.code === 'Enter' && event.target instanceof HTMLButtonElement) return
    if (!keys.has(event.code)) {
      keys.add(event.code)
      noteSteerKey(event.code)
    }
    tapped.add(event.code)
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault()
    if (event.repeat) return
    const action = keyActions[event.code]
    if (action) actions.add(action)
    if (/^Digit[1-9]$/.test(event.code)) actions.add(`slope${Number(event.code.slice(5))}`)
  }
  const onKeyUp = (event: KeyboardEvent) => {
    keys.delete(event.code)
    noteSteerKey(event.code)
  }
  const onPointer = (event: PointerEvent) => {
    usingPad = false
    setTouch(touchModeAfter(touch, { kind: 'pointer', pointerType: event.pointerType }))
  }
  const onBlur = () => {
    keys.clear()
    tapped.clear()
    steerChanges = []
    readWant = 0
    keySteer = 0
    grabWasHeld = false
    handsWere = 0
    leftTrigger = null
    keyMarker.cancel()
    touchMarker.cancel()
    touchMarkerDown = false
    stick.pointer = null
    stick.x = stick.y = 0
    base.classList.remove('on')
    thumb.classList.remove('on')
    held.clear()
    for (const button of layer.querySelectorAll('.hold.on')) button.classList.remove('on')
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('pointerdown', onPointer)

  // Touch layer: floating stick + two action buttons.
  const stick = { pointer: null as number | null, ox: 0, oy: 0, x: 0, y: 0 }
  const held = new Set<'jump' | 'grab'>()
  const layer = document.createElement('div')
  layer.id = 'touch'
  layer.hidden = !touch
  layer.innerHTML = `
    <div class="steer-zone" aria-label="Drag to steer; up to tuck, down to brake"><span class="base"></span><span class="thumb"></span></div>
    <button type="button" class="hold jump" data-hold="jump">Jump</button>
    <button type="button" class="hold grab" data-hold="grab">Grab</button>
    <button type="button" class="marker" aria-label="Session marker: tap to go back, hold to drop one here"><span aria-hidden="true">⚑</span></button>
  `
  root.append(layer)
  const zone = layer.querySelector<HTMLElement>('.steer-zone')!
  const base = layer.querySelector<HTMLElement>('.base')!
  const thumb = layer.querySelector<HTMLElement>('.thumb')!

  zone.addEventListener('pointerdown', (event) => {
    if (stick.pointer !== null) return
    stick.pointer = event.pointerId
    stick.ox = event.clientX
    stick.oy = event.clientY
    zone.setPointerCapture(event.pointerId)
    for (const el of [base, thumb]) {
      el.style.left = `${event.clientX}px`
      el.style.top = `${event.clientY}px`
      el.classList.add('on')
    }
    thumb.style.transform = 'translate(-50%, -50%)'
  })
  zone.addEventListener('pointermove', (event) => {
    if (event.pointerId !== stick.pointer) return
    const dx = event.clientX - stick.ox
    const dy = event.clientY - stick.oy
    stick.x = Math.max(-1, Math.min(1, dx / STICK_RANGE_PX))
    stick.y = Math.max(-1, Math.min(1, dy / STICK_RANGE_PX))
    const length = Math.hypot(dx, dy)
    const clampTo = Math.min(1, STICK_RANGE_PX / Math.max(length, 1))
    thumb.style.transform = `translate(-50%, -50%) translate(${dx * clampTo}px, ${dy * clampTo}px)`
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

  for (const button of layer.querySelectorAll<HTMLButtonElement>('[data-hold]')) {
    const kind = button.dataset.hold as 'jump' | 'grab'
    const release = () => {
      held.delete(kind)
      button.classList.remove('on')
    }
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId)
      held.add(kind)
      button.classList.add('on')
    })
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', release)
    button.addEventListener('contextmenu', (event) => event.preventDefault())
  }

  const markerButton = layer.querySelector<HTMLButtonElement>('.marker')!
  const releaseMarker = () => {
    touchMarkerDown = false
    markerButton.classList.remove('on')
  }
  markerButton.addEventListener('pointerdown', (event) => {
    markerButton.setPointerCapture(event.pointerId)
    touchMarkerDown = true
    markerButton.classList.add('on')
  })
  markerButton.addEventListener('pointerup', releaseMarker)
  markerButton.addEventListener('pointercancel', releaseMarker)
  markerButton.addEventListener('contextmenu', (event) => event.preventDefault())

  return {
    get touch() {
      return touch
    },
    onTouchChange(listener) {
      touchListeners.push(listener)
    },
    pollGamepad(inMenu) {
      const now = performance.now()
      const { commands, used } = gamepad.poll(now, inMenu, actions)
      if (used) usingPad = true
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
    read(context) {
      const now = performance.now()
      // Ramp over the real key times since the last read (at most 0.1 s back) and steer with the mean.
      const from = Math.max(lastRead, now - 100)
      lastRead = now
      const ramp = rampKeySteer(keySteer, readWant, steerChanges, from, now, KEY_RISE * options.steering, KEY_RELEASE)
      keySteer = ramp.value
      const keyMean = ramp.mean
      readWant = keyWant()
      steerChanges = []
      // Analog sticks (touch or gamepad): sensitivity scales the deflection needed for full edge.
      const analog = (v: number) => Math.max(-1, Math.min(1, v * options.steering))
      const stickX = stick.pointer !== null ? analog(stick.x) : analog(pad.x)
      const stickY = stick.pointer !== null ? stick.y : pad.y

      // A stick pushed mostly sideways is a turn, even if the thumb drifts down or up:
      // only a push within about 55° of vertical tucks or brakes, so a phone or pad
      // turn no longer catches the brake and skids out (keys already worked this way).
      const rawX = stick.pointer !== null ? stick.x : pad.x
      const vertical = Math.abs(stickY) * STICK_RANGE_PX > STICK_VERTICAL_PX && Math.abs(stickY) >= STICK_VERTICAL_SHARE * Math.abs(rawX)
      const up = has('ArrowUp') || has('KeyW') || (vertical && stickY < 0)
      if (pad.left <= 0.3) leftTrigger = null
      else if (!leftTrigger) leftTrigger = context?.airborne ? 'grab' : 'brake'
      const padBrake = leftTrigger === 'brake' ? pad.left : 0
      const down = has('ArrowDown') || has('KeyS') || (vertical && stickY > 0) || padBrake > 0.3
      const stickPitch = Math.abs(stickY) > 0.45 ? -stickY : 0
      const keyPitch = (has('ArrowUp') || has('KeyW') ? 1 : 0) - (has('ArrowDown') || has('KeyS') ? 1 : 0)
      // One hand each (Stu, 2026-11-29): LT or J (or Shift) grabs with the left hand, RT or K with the right.
      const leftHand = has('KeyJ') || has('ShiftLeft') || has('ShiftRight') || leftTrigger === 'grab'
      const rightHand = has('KeyK') || pad.right
      const touchGrab = held.has('grab')
      const grab = leftHand || rightHand || touchGrab
      const hands = (leftHand ? 1 : 0) | (rightHand ? 2 : 0)
      // The grab is chosen when it starts, from the hand and the direction held. Both hands is a
      // truck driver, also when the second hand joins mid-grab.
      if (grab && (!grabWasHeld || (hands === 3 && handsWere !== 3))) {
        const steerNow = keySteer || stickX
        grabKind = hands === 3
          ? 'truck'
          : hands === 1
            ? up ? 'nose' : down ? 'japan' : 'mute'
            : hands === 2
              ? up ? 'critical' : down ? 'tail' : 'safety'
              // The touch Grab button: one button, the stick picks the grab.
              : up ? 'japan' : down ? 'tail' : Math.abs(steerNow) > 0.3 ? 'safety' : 'mute'
      }
      grabWasHeld = grab
      handsWere = hands
      const brakeKey = has('ArrowDown') || has('KeyS')
      const jump = has('Space') || held.has('jump') || pad.jump
      tapped.clear()
      return {
        steer: keyMean !== 0 ? keyMean : stickX,
        directionalSteering: keyMean !== 0,
        brake: down ? Math.max(padBrake > 0.3 ? padBrake : 0, brakeKey || (vertical && stickY > 0) ? 1 : 0) : 0,
        tuck: up && !down,
        jump,
        grab,
        grabKind,
        pitch: (keyPitch !== 0 ? keyPitch : stickPitch) * (options.invertPitch ? -1 : 1),
      }
    },
    setOptions(next) {
      Object.assign(options, next)
    },
    get gamepad() {
      return usingPad
    },
    get padId() {
      return gamepad.id
    },
    rumble(weak, strong, durationMs) {
      gamepad.rumble(weak, strong, durationMs)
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
      layer.remove()
    },
  }
}
