import * as THREE from 'three'
import { createSkiState, type SkiInput } from '../sim'
import { createSkierView } from '../render/rider/skierView'
import { loadGarmentMaps, loadRiderAsset } from '../render/rider/riderSkin'
import type { Outfit } from './riderPanel'

const idle: SkiInput = { steer: 0, brake: 0, tuck: false }

/** Small lit preview of the current outfit for the Rider & gear menu. */
export function createRiderPreview(host: HTMLElement, options: { /** Whole rider with room around, and no stand: for a tall stage over the mountain (the drop-in pick). */ full?: boolean; /** Let a drag turn the rider (the Rider & gear stand). */ turn?: boolean } = {}) {
  const canvas = document.createElement('canvas')
  canvas.className = 'rider-preview-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  host.append(canvas)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40)
  if (options.full) {
    camera.fov = 26
    camera.position.set(2.5, 1.5, 5.6)
    camera.lookAt(0, 0.86, 0)
  } else {
    // Far enough back that the helmet clears the top of a wide stage and the caption chip.
    camera.position.set(1.7, 1.4, 3.85)
    camera.lookAt(0, 0.92, 0)
  }

  const hemi = new THREE.HemisphereLight(0xd7ecff, 0x3a4a3a, 1.15)
  const key = new THREE.DirectionalLight(0xfff2d8, 1.35)
  key.position.set(2.2, 4.5, 1.4)
  const fill = new THREE.DirectionalLight(0x9eb8ff, 0.45)
  fill.position.set(-2.5, 1.5, -1.2)
  scene.add(hemi, key, fill)

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 48),
    new THREE.MeshStandardMaterial({ color: 0xe8f2f7, roughness: 0.95, metalness: 0.02 }),
  )
  ground.rotation.x = -Math.PI / 2
  if (!options.full) scene.add(ground)

  const view = createSkierView()
  scene.add(view.object)
  // The wardrobe: fetch every style's maps now so picking one shows it textured.
  loadRiderAsset().then((asset) => loadGarmentMaps(asset)).catch(() => {})
  const state = createSkiState({ x: 0, y: 0, z: 0, heading: 0 })
  state.speed = 4
  state.grounded = true
  const groundSample = { height: 0, normal: { x: 0, y: 1, z: 0 } }

  let spinning = true
  let frame = 0
  /** The rider's turn on the stand: it spins slowly by itself, and a drag takes over for a moment. */
  let angle = 0
  let held = false
  let resumeAt = 0
  if (options.turn) {
    canvas.classList.add('turnable')
    let lastX = 0
    canvas.addEventListener('pointerdown', (event) => {
      held = true
      lastX = event.clientX
      canvas.setPointerCapture(event.pointerId)
    })
    canvas.addEventListener('pointermove', (event) => {
      if (!held) return
      angle += (event.clientX - lastX) * 0.012
      lastX = event.clientX
    })
    const release = () => {
      held = false
      resumeAt = performance.now() + 2500
    }
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', release)
  }
  let running = false
  let last = 0

  const resize = () => {
    const width = Math.max(180, host.clientWidth || 320)
    // A small phone's stage is under 200 px tall: draw to its real size so the rider is not cropped.
    const height = Math.max(120, host.clientHeight || 360)
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }

  const tick = (now: number) => {
    if (!running) return
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    frame += dt
    if (spinning && !held && now >= resumeAt) angle += dt * 0.45
    view.object.rotation.y = angle
    state.edgeAngle = Math.sin(frame * 1.1) * 0.18
    view.update(state, idle, groundSample, undefined, dt)
    renderer.render(scene, camera)
    requestAnimationFrame(tick)
  }

  resize()

  return {
    setOutfit(outfit: Outfit) {
      view.setColours(outfit)
    },
    setSpinning(on: boolean) {
      spinning = on
    },
    start() {
      if (running) return
      running = true
      last = performance.now()
      resize()
      // Turning a phone while the panel is open changes the stage's shape.
      window.addEventListener('resize', resize)
      requestAnimationFrame(tick)
    },
    stop() {
      running = false
      window.removeEventListener('resize', resize)
    },
    resize,
    dispose() {
      running = false
      window.removeEventListener('resize', resize)
      renderer.dispose()
      canvas.remove()
    },
  }
}
