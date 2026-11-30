import * as THREE from 'three'
import '../../ui/binoculars.css'
import { aimAt, aimDir, castToSnow, formatDistance, nextTarget, pickTarget, type DropTarget, type LookGround, type Pick, type Vec3 } from '../binoculars'

/**
 * The binoculars screen: a twin-lens view from the rider's eye that scans and zooms the mountain,
 * with a reticle that says where you would drop in. Physics is paused while it is up (main.ts skips play).
 *
 * Controls (each shown on screen for the input last used):
 * - Keys: WASD / arrows aim, mouse drag aims, wheel or Z / X zoom, Q / E previous / next start, Enter or Space drop in, Esc or V put them away.
 * - Pad: left or right stick aims, RT / LT zoom, LB / RB previous / next start, A drop in, B put them away.
 * - Touch: drag to aim, pinch or − / + to zoom, ‹ / › starts, Drop in, ✕.
 */
export interface BinocularsOptions {
  camera: THREE.PerspectiveCamera
  root: HTMLElement
  /** The rider, hidden while the glasses are up. */
  rider: THREE.Object3D
  onDrop(drop: { x: number; z: number; heading: number; name: string }): void
  onClose(): void
  /** A short UI sound: open, close, move, select, fail. */
  sound?(kind: 'open' | 'close' | 'move' | 'select' | 'fail'): void
}

export interface BinocularsView {
  readonly open: boolean
  /** Raise the glasses at `eye`, first looking toward `look` (a point on the mountain). */
  show(eye: Vec3, look: Vec3, ground: LookGround, targets: readonly DropTarget[]): void
  hide(): void
  /** One frame: read held input, move the aim, re-pick, draw the reticle. */
  frame(dt: number): void
  /** Drop in where the reticle is (A on the pad comes here from the menu poll). */
  confirm(): void
  /** Where the scenery should be detailed: between the eye and the aim point as the zoom grows. */
  readonly focus: THREE.Vector3
  /** Vertical field of view now, degrees (smaller is more zoom). */
  readonly fov: number
  readonly pick: Pick | null
  /** For tests and captures: aim the glasses straight at a point. */
  lookAt(x: number, y: number, z: number, fovDeg?: number): void
  /** For tests and captures: flick to the next start. */
  flick(way: 1 | -1): void
}

export const FOV = { wide: 46, tight: 2.6, start: 34 }
/** Full stick turns this many view-widths a second. */
const AIM_RATE = 1.05
/** Full trigger zooms by e^this a second. */
const ZOOM_RATE = 1.7
const KEYS_AIM: Record<string, [number, number]> = {
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
}

export function createBinoculars(options: BinocularsOptions): BinocularsView {
  const { camera, rider } = options
  const layer = document.createElement('div')
  layer.id = 'binoculars'
  layer.hidden = true
  layer.innerHTML = `
    <svg class="bino-mask" aria-hidden="true" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <filter id="bino-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="9"/></filter>
        <mask id="bino-holes" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900"><rect width="1600" height="900" fill="#fff"/><g filter="url(#bino-soft)"><circle cx="610" cy="450" r="392" fill="#000"/><circle cx="990" cy="450" r="392" fill="#000"/></g></mask>
      </defs>
      <rect width="1600" height="900" fill="#05080c" mask="url(#bino-holes)"/>
    </svg>
    <div class="bino-reticle" aria-hidden="true"><span class="ring"></span><span class="tick n"></span><span class="tick s"></span><span class="tick e"></span><span class="tick w"></span></div>
    <div class="bino-mark" aria-hidden="true"></div>
    <div class="bino-zoom" aria-hidden="true"></div>
    <div class="bino-card" role="status" aria-live="polite"><strong class="bino-name"></strong><span class="bino-detail"></span></div>
    <p class="bino-prompts">
      <span class="for-keys"><kbd>WASD</kbd> / drag look · <kbd>Z</kbd><kbd>X</kbd> / wheel zoom · <kbd>Q</kbd><kbd>E</kbd> starts · <kbd>Enter</kbd> drop in · <kbd>Esc</kbd> back</span>
      <span class="for-pad"><kbd>L</kbd> look · <kbd>RT</kbd><kbd>LT</kbd> zoom · <kbd>LB</kbd><kbd>RB</kbd> starts · <kbd class="pad-a">A</kbd> drop in · <kbd class="pad-b">B</kbd> back</span>
    </p>
    <div class="bino-touch">
      <button type="button" class="bino-close" aria-label="Put the binoculars away">✕</button>
      <div class="bino-zoom-buttons"><button type="button" data-zoom="-1" aria-label="Zoom out">−</button><button type="button" data-zoom="1" aria-label="Zoom in">+</button></div>
      <div class="bino-flick"><button type="button" data-flick="-1" aria-label="Previous start">‹</button><button type="button" data-flick="1" aria-label="Next start">›</button></div>
      <button type="button" class="bino-drop">Drop in</button>
    </div>
  `
  options.root.append(layer)
  const $ = <T extends HTMLElement>(selector: string) => layer.querySelector<T>(selector)!
  const reticle = $('.bino-reticle')
  const mark = $('.bino-mark')
  const zoomLabel = $('.bino-zoom')
  const card = $('.bino-card')
  const nameLabel = $('.bino-name')
  const detailLabel = $('.bino-detail')
  const dropButton = $<HTMLButtonElement>('.bino-drop')

  let open = false
  let eye: Vec3 = { x: 0, y: 0, z: 0 }
  let ground: LookGround | null = null
  let targets: readonly DropTarget[] = []
  let yaw = 0
  let pitch = 0
  let fov: number = FOV.start
  let glide: { yaw: number; pitch: number; fov: number } | null = null
  let pick: Pick | null = null
  let flickedId: string | null = null
  let lastPickKey = ''
  const saved = { fov: 58, near: 0.25, riderVisible: true }
  const focus = new THREE.Vector3()
  const keys = new Set<string>()
  const pointers = new Map<number, { x: number; y: number }>()
  let pinchFrom = 0
  let wheel = 0
  let zoomHeld = 0
  const pad = { lb: false, rb: false }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return
    keys.add(event.code)
    if (event.repeat) return
    if (event.code === 'KeyQ') flick(-1)
    else if (event.code === 'KeyE') flick(1)
    else if (event.code === 'Space') confirm()
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) event.preventDefault()
  }
  const onKeyUp = (event: KeyboardEvent) => keys.delete(event.code)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', () => keys.clear())

  layer.addEventListener('pointerdown', (event) => {
    if (event.target instanceof HTMLButtonElement) return
    layer.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.size === 2) pinchFrom = pinchSpan()
  })
  layer.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId)
    if (!last) return
    if (pointers.size === 1) {
      // Drag the view: the scene follows the finger, so a drag right looks left.
      const perPixel = (fov * Math.PI) / 180 / Math.max(1, window.innerHeight)
      yaw -= (event.clientX - last.x) * perPixel
      pitch += (event.clientY - last.y) * perPixel
      glide = null
    }
    last.x = event.clientX
    last.y = event.clientY
    if (pointers.size === 2) {
      const span = pinchSpan()
      if (pinchFrom > 0 && span > 0) setFov(fov * (pinchFrom / span))
      pinchFrom = span
      glide = null
    }
  })
  const endPointer = (event: PointerEvent) => {
    pointers.delete(event.pointerId)
    pinchFrom = pointers.size === 2 ? pinchSpan() : 0
  }
  layer.addEventListener('pointerup', endPointer)
  layer.addEventListener('pointercancel', endPointer)
  layer.addEventListener('wheel', (event) => {
    event.preventDefault()
    wheel += event.deltaY
  }, { passive: false })
  for (const button of layer.querySelectorAll<HTMLButtonElement>('[data-zoom]')) {
    const way = Number(button.dataset.zoom)
    const release = () => (zoomHeld = 0)
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId)
      zoomHeld = way
      glide = null
    })
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', release)
  }
  for (const button of layer.querySelectorAll<HTMLButtonElement>('[data-flick]')) {
    button.addEventListener('click', () => flick(Number(button.dataset.flick) as 1 | -1))
  }
  dropButton.addEventListener('click', () => confirm())
  $('.bino-close').addEventListener('click', () => hide())

  function pinchSpan() {
    const [a, b] = [...pointers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  function setFov(next: number) {
    fov = Math.max(FOV.tight, Math.min(FOV.wide, next))
  }

  function show(at: Vec3, look: Vec3, on: LookGround, list: readonly DropTarget[]) {
    eye = { ...at }
    ground = on
    targets = list
    const aim = aimAt(eye, look.x, look.y, look.z)
    yaw = aim.yaw
    pitch = aim.pitch
    fov = FOV.start
    glide = null
    flickedId = null
    lastPickKey = ''
    saved.fov = camera.fov
    saved.near = camera.near
    saved.riderVisible = rider.visible
    rider.visible = false
    keys.clear()
    pointers.clear()
    wheel = zoomHeld = 0
    const held = readPad()
    pad.lb = held?.lb ?? false
    pad.rb = held?.rb ?? false
    open = true
    layer.hidden = false
    layer.classList.remove('up')
    void layer.offsetWidth
    layer.classList.add('up')
    options.sound?.('open')
    frame(0)
  }

  function hide() {
    if (!open) return
    open = false
    layer.hidden = true
    layer.classList.remove('up')
    camera.fov = saved.fov
    camera.near = saved.near
    camera.updateProjectionMatrix()
    rider.visible = saved.riderVisible
    keys.clear()
    pointers.clear()
    options.sound?.('close')
    options.onClose()
  }

  function flick(way: 1 | -1) {
    if (!open) return
    const next = nextTarget(eye, yaw, way, targets, flickedId ?? (pick?.kind === 'start' ? pick.target.id : null))
    if (!next || !ground) {
      options.sound?.('fail')
      return
    }
    flickedId = next.id
    const y = ground.heightAt(next.x, next.z) + 2
    const aim = aimAt(eye, next.x, y, next.z)
    const distance = Math.hypot(next.x - eye.x, next.z - eye.z)
    // Frame the start about 160 m across, so its line below can be read.
    const frameFov = Math.max(FOV.tight * 2, Math.min(22, (2 * Math.atan(80 / Math.max(80, distance)) * 180) / Math.PI))
    glide = { yaw: unwrapNear(aim.yaw, yaw), pitch: aim.pitch, fov: frameFov }
    options.sound?.('move')
  }

  function confirm() {
    if (!open || !pick) return
    if (pick.kind === 'none') {
      options.sound?.('fail')
      card.classList.remove('shake')
      void card.offsetWidth
      card.classList.add('shake')
      return
    }
    const drop = pick.kind === 'start'
      ? { x: pick.x, z: pick.z, heading: pick.heading, name: pick.target.name }
      : { x: pick.x, z: pick.z, heading: pick.heading, name: ground?.placeName?.(pick.x, pick.z) ?? 'Off piste' }
    options.sound?.('select')
    hide()
    options.onDrop(drop)
  }

  function readPad() {
    const pads = Array.from(navigator.getGamepads?.() ?? [])
    const p = pads.find((g) => g?.connected && g.axes.length >= 2 && g.buttons.length >= 10)
    if (!p) return null
    const axis = (i: number) => {
      const v = p.axes[i] ?? 0
      return Math.sign(v) * Math.max(0, (Math.abs(v) - 0.14) / 0.86)
    }
    const lx = axis(0), ly = axis(1), rx = axis(2), ry = axis(3)
    // Whichever stick is pushed further aims.
    const left = Math.hypot(lx, ly) >= Math.hypot(rx, ry)
    return {
      x: left ? lx : rx,
      y: left ? ly : ry,
      zoom: (p.buttons[7]?.value ?? 0) - (p.buttons[6]?.value ?? 0),
      lb: Boolean(p.buttons[4]?.pressed),
      rb: Boolean(p.buttons[5]?.pressed),
    }
  }

  function frame(dt: number) {
    if (!open || !ground) return
    // Held input: keys, the pad, the touch zoom buttons and the wheel.
    let ax = 0, ay = 0
    for (const [code, [kx, ky]] of Object.entries(KEYS_AIM)) {
      if (keys.has(code)) {
        ax += kx
        ay += ky
      }
    }
    let zoom = (keys.has('KeyZ') || keys.has('Equal') || keys.has('NumpadAdd') ? 1 : 0) - (keys.has('KeyX') || keys.has('Minus') || keys.has('NumpadSubtract') ? 1 : 0) + zoomHeld
    const held = readPad()
    if (held) {
      // Yaw grows to the right (toward -x when looking down +z), so stick right adds to it.
      ax += held.x
      ay += -held.y
      zoom += held.zoom
      if (held.lb && !pad.lb) flick(-1)
      if (held.rb && !pad.rb) flick(1)
      pad.lb = held.lb
      pad.rb = held.rb
    }
    const view = (fov * Math.PI) / 180
    if (ax || ay || zoom || wheel) glide = null
    yaw += Math.max(-1, Math.min(1, ax)) * view * AIM_RATE * dt
    pitch += Math.max(-1, Math.min(1, ay)) * view * AIM_RATE * dt
    if (zoom) setFov(fov * Math.exp(-Math.max(-1, Math.min(1, zoom)) * ZOOM_RATE * dt))
    if (wheel) {
      setFov(fov * Math.exp(wheel * 0.0015))
      wheel = 0
    }
    if (glide && dt > 0) {
      const k = 1 - Math.exp(-dt * 7)
      yaw += (glide.yaw - yaw) * k
      pitch += (glide.pitch - pitch) * k
      fov += (glide.fov - fov) * k
      if (Math.abs(glide.yaw - yaw) < 1e-4 && Math.abs(glide.pitch - pitch) < 1e-4) glide = null
    }
    pitch = Math.max(-1.2, Math.min(0.9, pitch))

    // The camera: at the eye, looking along the aim.
    const dir = aimDir(yaw, pitch)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.up.set(0, 1, 0)
    camera.lookAt(eye.x + dir.x, eye.y + dir.y, eye.z + dir.z)
    // Zoomed in, a tree or bump beside the eye would fill the view: clip what is close, up to a share of the way out.
    const hitAt = castToSnow(eye, dir, ground.heightAt, 2500)
    const near = fov < FOV.start * 0.6 && hitAt ? Math.max(saved.near, Math.min(60, Math.hypot(hitAt.x - eye.x, hitAt.z - eye.z) * 0.3)) : saved.near
    if (Math.abs(camera.fov - fov) > 1e-6 || camera.near !== near) {
      camera.fov = fov
      camera.near = near
      camera.updateProjectionMatrix()
    }

    pick = pickTarget(eye, dir, view, targets, ground, flickedId)
    if (pick.kind !== 'start' || pick.target.id !== flickedId) {
      if (!glide) flickedId = null
    }
    // Detail the scenery toward what is being looked at once the view is tight.
    const zoomShare = Math.max(0, Math.min(0.85, Math.log(FOV.start / fov) / Math.log(FOV.start / 5)))
    const toward = pick.kind === 'none' ? (pick.x === null ? null : { x: pick.x, z: pick.z! }) : { x: pick.x, z: pick.z }
    if (toward) focus.set(eye.x + (toward.x - eye.x) * zoomShare, eye.y, eye.z + (toward.z - eye.z) * zoomShare)
    else focus.set(eye.x, eye.y, eye.z)
    draw()
  }

  function draw() {
    if (!pick || !ground) return
    zoomLabel.textContent = `${(58 / fov).toFixed(fov > 12 ? 1 : 0)}×`
    const state = pick.kind
    layer.dataset.pick = state
    dropButton.disabled = state === 'none'
    // A mark on the snow where you would drop in (a snapped start is off the reticle's centre).
    if (pick.kind !== 'none' || pick.x !== null) {
      const x = pick.kind === 'none' ? pick.x! : pick.x
      const z = pick.kind === 'none' ? pick.z! : pick.z
      const p = new THREE.Vector3(x, ground.heightAt(x, z) + 1.5, z).project(camera)
      const onScreen = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1
      mark.hidden = !onScreen || state === 'none'
      if (onScreen) mark.style.transform = `translate(${((p.x + 1) / 2) * 100}vw, ${((1 - p.y) / 2) * 100}vh)`
    } else mark.hidden = true
    let name = ''
    let detail = ''
    if (pick.kind === 'start') {
      name = pick.target.name
      // Picked by aim through a ridge in the way: say so, it is still a fine place to go.
      const seen = castToSnow(eye, { x: pick.x - eye.x, y: ground.heightAt(pick.x, pick.z) + 2 - eye.y, z: pick.z - eye.z }, ground.heightAt, pick.distance + 200)
      const hidden = seen && Math.hypot(seen.x - eye.x, seen.z - eye.z) < pick.distance - 60
      detail = `${pick.target.hidden ? 'Spotted · ' : ''}Drop-in · ${formatDistance(pick.distance)}${hidden ? ' · behind the ridge' : ''}`
    } else if (pick.kind === 'spot') {
      name = ground.placeName?.(pick.x, pick.z) ?? 'Off piste'
      detail = `Off piste · ${Math.round(pick.slopeDeg)}° · ${formatDistance(pick.distance)}${pick.moved ? ' · nearest safe snow' : ''}`
    } else {
      name = pick.reason
      detail = pick.distance === null ? 'Aim at the snow' : formatDistance(pick.distance)
    }
    const key = `${state}|${name}|${detail}`
    if (key !== lastPickKey) {
      if (state === 'start' && !lastPickKey.startsWith(`start|${name}|`)) options.sound?.('move')
      lastPickKey = key
      nameLabel.textContent = name
      detailLabel.textContent = detail
    }
    reticle.dataset.pick = state
  }

  return {
    get open() {
      return open
    },
    get focus() {
      return focus
    },
    /** Vertical field of view now, degrees (smaller is more zoom). */
    get fov() {
      return fov
    },
    get pick() {
      return pick
    },
    show,
    hide,
    frame,
    confirm,
    lookAt(x, y, z, fovDeg) {
      const aim = aimAt(eye, x, y, z)
      yaw = aim.yaw
      pitch = aim.pitch
      if (fovDeg) setFov(fovDeg)
      glide = null
      frame(0)
    },
    flick(way) {
      flick(way)
    },
  }
}

/** The same angle as `angle`, moved by whole turns to sit within half a turn of `near`. */
function unwrapNear(angle: number, near: number): number {
  let a = angle
  while (a - near > Math.PI) a -= Math.PI * 2
  while (a - near < -Math.PI) a += Math.PI * 2
  return a
}
