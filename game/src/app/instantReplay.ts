import { PerspectiveCamera, Vector3, type Object3D } from 'three'
import type { createSkierView } from '../render/rider/skierView'
import { $ } from './dom'
import { createReplayTape } from './replayTape'
import '../ui/replay.css'

const speeds = [0.25, 0.5, 1, 2]
const views = ['Follow', 'Side', 'Fixed', 'Orbit']

/** Only the rider and camera play back. The simulation, live clock and scoring stay paused. */
export function createInstantReplay(
  rider: ReturnType<typeof createSkierView>,
  hide: readonly Object3D[],
  ground: (x: number, z: number) => number | undefined,
  blocked: (x: number, z: number) => boolean,
  restoreWorld: () => void,
) {
  const panel = $('#replay')
  const openButton = $('#btn-replay')
  const play = $('#replay-play'), angle = $('#replay-angle'), rate = $('#replay-rate')
  const last = $('#replay-last'), state = $('#replay-state'), trick = $('#replay-trick')
  const clock = $('#replay-time'), seek = $<HTMLInputElement>('#replay-seek')
  const tape = createReplayTape(rider.replayNodes)
  const camera = new PerspectiveCamera(50, 1, 0.18, 25000)
  const target = new Vector3()
  const fixed = new Vector3()
  let time = 0, duration = 0, speed = 1, view = 0, yaw = 0, height = 0
  let playing = false, anchor = false
  let markers: ReturnType<typeof tape.markers> = []
  let restore: (() => void) | undefined
  let drag: { x: number; y: number } | undefined

  function setPlaying(on: boolean) {
    playing = on
    play.textContent = playing ? 'Pause' : time >= duration ? 'Restart' : 'Play'
  }
  function jump(to: number, run = false) {
    time = Math.max(0, Math.min(duration, to))
    setPlaying(run)
  }
  function setView(index: number) {
    view = index
    angle.textContent = views[view]
    anchor = false
    yaw = view === 1 || view === 2 ? Math.PI / 2 : 0
    height = 0
  }
  function orbit(dx: number, dy = 0) {
    if (view !== 3) {
      view = 3
      angle.textContent = views[view]
    }
    yaw += dx
    height = Math.max(-1.8, Math.min(7, height + dy))
  }
  function frame(direction: number, aspect: number) {
    if (camera.aspect !== aspect) {
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    }
    target.copy(rider.object.position)
    // Leave room for the transport controls under the skis.
    target.y += aspect < 0.9 ? 0.18 : 0.48
    if (view === 2 && anchor) camera.position.copy(fixed)
    else {
      const heading = direction + yaw
      let distance = view === 2 ? 10 : view === 0 ? 6.6 : 5.5
      if (aspect < 0.9) distance *= 1.15
      const dx = Math.sin(heading), dz = -Math.cos(heading)
      for (let d = 1; d < distance; d += 0.7) {
        if (blocked(target.x + dx * d, target.z + dz * d)) {
          distance = Math.max(2, d - 0.7)
          break
        }
      }
      const x = target.x + dx * distance, z = target.z + dz * distance
      const floor = ground(x, z) ?? target.y - 3
      camera.position.set(x, Math.max(floor + 0.85, target.y + (view === 0 ? 2.7 : 1.9) + height), z)
      if (view === 2) {
        fixed.copy(camera.position)
        anchor = true
      }
    }
    camera.lookAt(target)
  }
  function draw(dt: number, aspect: number) {
    if (playing) {
      time = Math.min(duration, time + dt * speeds[speed])
      if (time === duration) setPlaying(false)
    }
    const sample = tape.draw(time)
    frame(sample.direction, aspect)
    seek.value = String(time)
    clock.textContent = time.toFixed(2) + ' / ' + duration.toFixed(2) + ' s'
    state.textContent = sample.phase + ' · ' + Math.round(sample.speed * 3.6) + ' km/h'
    const marker = markers.find(m => m.lead <= time && m.time + 0.9 >= time)
    trick.textContent = marker?.name || (document.body.classList.contains('pad-navigation') ? 'Bumpers step frames' : 'Drag to orbit')
    return camera
  }
  function open() {
    if (restore || tape.count < 2) return
    const first = rider.firstPersonDrawn
    const live = rider.replayNodes.map(n => ({
      n, position: n.position.clone(), rotation: n.quaternion.clone(), scale: n.scale.clone(), visible: n.visible,
    }))
    const hidden = hide.filter(n => n.visible)
    for (const n of hidden) n.visible = false
    if (first) rider.setFirstPerson(false)
    restore = () => {
      for (const { n, position, rotation, scale, visible } of live) {
        n.position.copy(position)
        n.quaternion.copy(rotation)
        n.scale.copy(scale)
        n.visible = visible
      }
      for (const n of hidden) n.visible = true
      if (first) rider.setFirstPerson(true)
      restoreWorld()
    }
    duration = tape.duration()
    markers = tape.markers()
    seek.max = String(duration)
    last.hidden = !markers.length
    $('#replay-marks').replaceChildren(...markers.map(m => {
      const tick = document.createElement('i')
      tick.style.left = (100 * m.time / duration) + '%'
      return tick
    }))
    setView(0)
    jump(markers.at(-1)?.lead ?? Math.max(0, duration - 5), !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    document.body.classList.add('replaying')
    panel.hidden = false
    play.focus()
  }
  function close() {
    if (!restore) return
    panel.hidden = true
    document.body.classList.remove('replaying')
    drag = undefined
    restore()
    restore = undefined
    openButton.focus()
  }
  openButton.addEventListener('click', open)
  $('#replay-close').addEventListener('click', close)
  seek.addEventListener('input', () => jump(seek.valueAsNumber))
  play.addEventListener('click', () => jump(time >= duration ? 0 : time, !playing))
  $('#replay-prev').addEventListener('click', () => jump(tape.step(time, -1)))
  $('#replay-next').addEventListener('click', () => jump(tape.step(time, 1)))
  last.addEventListener('click', () => jump(markers.at(-1)?.lead ?? 0, true))
  rate.addEventListener('click', () => {
    speed = (speed + 1) % speeds.length
    rate.textContent = speeds[speed] + '×'
  })
  angle.addEventListener('click', () => setView((view + 1) % views.length))
  $('#replay-left').addEventListener('click', () => orbit(-Math.PI / 8))
  $('#replay-right').addEventListener('click', () => orbit(Math.PI / 8))
  panel.addEventListener('pointerdown', event => {
    if (event.target !== panel) return
    panel.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY }
  })
  panel.addEventListener('pointermove', event => {
    if (!drag || !panel.hasPointerCapture(event.pointerId)) return
    orbit((event.clientX - drag.x) * 0.01, (event.clientY - drag.y) * 0.025)
    drag = { x: event.clientX, y: event.clientY }
  })
  panel.addEventListener('lostpointercapture', () => { drag = undefined })
  return {
    panel, draw, close, target,
    step(dir: number) { jump(tape.step(time, dir)) },
    capture: tape.capture,
    reset() { close(); tape.reset(); openButton.hidden = true },
    prepare() { openButton.hidden = tape.count < 2 },
  }
}
