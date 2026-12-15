import { Quaternion, type Object3D } from 'three'
import type { SkiState } from '../sim'

const stride = 11
const hz = 30
const seconds = 16
const capacity = hz * seconds + 2
const delta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

/** Local transforms include the actual animation springs, grab IK and equipment. */
export function savePose(nodes: readonly Object3D[], pose: Float32Array = new Float32Array(nodes.length * stride)) {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i], p = i * stride
    node.position.toArray(pose, p)
    node.quaternion.toArray(pose, p + 3)
    node.scale.toArray(pose, p + 7)
    pose[p + 10] = Number(node.visible)
  }
  return pose
}

export function applyPose(nodes: readonly Object3D[], a: Float32Array, b = a, t = 0) {
  const mix = (i: number) => a[i] + t * (b[i] - a[i])
  const end = new Quaternion()
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i], p = i * stride
    node.position.set(mix(p), mix(p + 1), mix(p + 2))
    node.quaternion.fromArray(a, p + 3).slerp(end.fromArray(b, p + 3), t).normalize()
    node.scale.set(mix(p + 7), mix(p + 8), mix(p + 9))
    node.visible = Boolean((t < 0.5 ? a : b)[p + 10])
  }
}

type Frame = {
  pose: Float32Array
  time: number
  direction: number
  speed: number
  phase: string
  trick: string
}
type Rider = Pick<SkiState, 'vx' | 'vz' | 'speed' | 'heading' | 'rail' | 'grounded' | 'crashed' | 'trick'>

/** Circular storage. Never keep a reference to live physics or world objects in a frame. */
export function createReplayTape(nodes: readonly Object3D[]) {
  const frames: Frame[] = []
  let first = 0, count = 0, next = 0, lastEvent: number | undefined
  const at = (index: number) => frames[(first + index) % capacity]
  const start = () => count ? at(0).time : 0
  const duration = () => count ? at(count - 1).time - start() : 0
  function reset() {
    first = count = next = 0
    lastEvent = undefined
  }
  function capture(time: number, rider: Rider) {
    const previous = count ? at(count - 1) : null
    if (previous && (time < previous.time || time - previous.time > 0.5)) reset()
    if (count && time + 1e-6 < next) return
    next = (count && time - next < 1 / hz ? next : time) + 1 / hz
    while (count && (time - start() > seconds + 1e-6 || count >= capacity)) {
      first = (first + 1) % capacity
      count--
    }
    const slot = (first + count) % capacity
    const frame = frames[slot] ??= { pose: new Float32Array(nodes.length * stride), time, direction: 0, speed: 0, phase: '', trick: '' }
    savePose(nodes, frame.pose)
    frame.time = time
    frame.speed = rider.speed
    const moving = Math.hypot(rider.vx, rider.vz) > 1
    const direction = moving ? Math.atan2(-rider.vx, rider.vz) : count && previous ? previous.direction : rider.heading
    frame.direction = previous && count ? previous.direction + delta(previous.direction, direction) * (1 - Math.exp(-8 * (time - previous.time))) : direction
    frame.phase = rider.crashed > 0 ? 'Fall' : rider.rail ? 'Rail' : rider.grounded ? 'Snow' : 'Air'
    const event = rider.trick
    frame.trick = count && event && event.seq !== lastEvent && !event.hop ? event.name : ''
    lastEvent = event?.seq
    count++
  }
  function index(time: number) {
    let lo = 0, hi = count
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (at(mid).time <= start() + time + 1e-7) lo = mid
      else hi = mid
    }
    return lo
  }
  function draw(time: number) {
    const i = index(time)
    const a = at(i), b = at(Math.min(i + 1, count - 1))
    const t = a === b ? 0 : Math.max(0, Math.min(1, (start() + time - a.time) / (b.time - a.time)))
    applyPose(nodes, a.pose, b.pose, t)
    return { direction: a.direction + (b.direction - a.direction) * t, speed: a.speed + (b.speed - a.speed) * t, phase: a.phase }
  }
  function markers() {
    const list = []
    for (let i = 0; i < count; i++) {
      const frame = at(i)
      if (!frame.trick) continue
      let begin = i
      while (begin && ['Rail', 'Air', 'Fall'].includes(at(begin - 1).phase)) begin--
      list.push({ name: frame.trick, time: frame.time - start(), lead: Math.max(0, at(begin).time - start() - 0.75) })
    }
    return list
  }
  function step(time: number, dir: number) {
    // A hundredth-second slider can round a sample either way. Treat the
    // displayed frame as current so a step always advances the readout.
    const i = index(time + 0.005)
    const offset = dir < 0 && at(i).time < start() + time - 0.005 ? 0 : dir
    return at(Math.min(count - 1, Math.max(0, i + offset))).time - start()
  }
  return { reset, capture, duration, draw, markers, step, get count() { return count } }
}
