import * as THREE from 'three'
import type { GuestLane } from '../../world/villageGuests'
import { STEP, walkingCycle } from './footprints'

type Ground = (x: number, z: number) => number
const coats = [0xe24832, 0x20849c, 0xffad2b, 0x485f93, 0x47a986, 0xc54270, 0x529be4]
const lenses = [0x346c96, 0xc36536, 0x488e99, 0x6b578f]
const skin = [0xb76c49, 0xf0b789, 0x94573c, 0xc78b68, 0xf1c6a2]
const hats = [0xffca4e, 0xe7e5da, 0x203149, 0xef582c]
const ink = 0x182437

/** Walk at a constant pace, stop at each end and turn before stepping off. */
export function walkPose(length: number, seconds: number, seed: number) {
  const { speed, duration, leg, offset } = walkingCycle(length, seed)
  const t = (seconds + offset) % (2 * leg)
  const local = t % leg
  const turn = THREE.MathUtils.smoothstep(local - duration, 0.4, 1.45)
  const distance = Math.min(local * speed, length)
  const weight = Math.min(1, local * 4, Math.max(0, duration - local) * 4)
  return {
    along: t < leg ? distance : length - distance,
    yaw: Math.PI * (t < leg ? turn : 1 + turn),
    stride: Math.sin(distance * Math.PI / STEP) * weight,
    swing: Math.cos(distance * Math.PI / STEP) * weight,
  }
}

interface Walker { x: number; z: number; yaw: number; seed: number; pose: ReturnType<typeof walkPose> }

/** Signed attention toward the nearest passerby, falling away as they pass. */
export function greeting(actor: Walker, walkers: Walker[]) {
  const dx = Math.sin(actor.yaw), dz = Math.cos(actor.yaw)
  let nearest = 16, look = 0
  for (const other of walkers) {
    if (actor === other) continue
    const x = other.x - actor.x, z = other.z - actor.z
    const d = x*x + z*z, ahead = x*dx + z*dz
    if (d >= nearest || ahead < -0.8) continue
    nearest = d
    look = THREE.MathUtils.clamp((x*dz - z*dx) / 1.25, -1, 1)
      * THREE.MathUtils.smoothstep(ahead, -0.8, 0.65) * (1 - THREE.MathUtils.smoothstep(d, 5, 16))
  }
  return look
}

/** A brief exchange followed by quiet time. Partners share a clock, trading
 * the opening gesture on the next cycle. The listener answers with a nod. */
export function conversation(time: number, pair: number, right: boolean) {
  const period = 9 + (pair % 5) * 0.83
  const elapsed = time + pair * 3.71
  const t = elapsed % period
  const opens = (Math.floor(elapsed / period) % 2 === 1) === right
  const beat = (start: number, end: number, ease: number) =>
    THREE.MathUtils.smoothstep(t, start, start + ease) * (1 - THREE.MathUtils.smoothstep(t, end - ease, end))
  const look = (right ? -1 : 1) * beat(opens ? 0 : 0.45, opens ? 4.45 : 4.9, 0.65)
  const gesture = opens ? beat(0.65, 2.05, 0.46) : beat(2.65, 3.75, 0.43)
  const nod = opens ? beat(3.48, 4.04, 0.28) : beat(1.86, 2.46, 0.3)
  return { look, gesture, nod }
}

/** A rounded profile with tapered ends. Smooth shared normals turn the
 * light across sleeves, shoulders and helmets without another draw. */
function paddedShape(lite: boolean) {
  const sides = lite ? 5 : 8
  const positions = [0, -0.5, 0, 0, 0.5, 0]
  const indices: number[] = []
  for (const [y, radius] of [[-0.41, 0.44], [0.08, 0.54], [0.39, 0.45]]) {
    for (let i = 0; i < sides; i++) {
      const a = 2 * Math.PI * i / sides
      positions.push(Math.sin(a) * radius, y, Math.cos(a) * radius)
    }
  }
  for (let i = 0; i < sides; i++) {
    const a = 2 + i, b = 2 + (i + 1) % sides
    indices.push(0, b, a, 1, a + 2 * sides, b + 2 * sides)
    for (const row of [0, sides]) {
      const l = a + row, r = b + row
      indices.push(l, r, l + sides, r, r + sides, l + sides)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** All visible people, equipment and line dividers share one instance buffer. */
export function createGuestView(lanes: GuestLane[], ground: Ground, lite: boolean) {
  const shape = paddedShape(lite)
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = (shader) => {
    // Preserve straight edges on long pieces like skis and queue dividers.
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float span = max(length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      if (span > 0.78 && abs(position.y) > 0.3 && abs(position.y) < 0.49) {
        transformed.y = sign(position.y) * 0.49;
        transformed.xz *= 1.14;
      }`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight += diffuseColor.rgb * vec3(0.16, 0.19, 0.23);
      outgoingLight += vec3(0.014, 0.021, 0.032) * (0.7 + 0.3 * normal.y);
      #include <opaque_fragment>`)
  }
  const pieces = lite ? 30 : 40
  const capacity = lanes.reduce((n, l) => n + (l.queue ? (lite ? 8 : 10) * pieces + 18 : pieces), 0)
  const mesh = new THREE.InstancedMesh(shape, material, capacity)
  mesh.name = 'village-guests'
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const root = new THREE.Matrix4(), part = new THREE.Matrix4()
  const size = new THREE.Vector3(), tint = new THREE.Color()
  let count = 0
  function piece(x: number, y: number, z: number, w: number, h: number, d: number, color: number, pitch = 0) {
    part.makeRotationX(pitch).scale(size.set(w, h, d)).setPosition(x, y, z).premultiply(root)
    mesh.setMatrixAt(count, part)
    mesh.setColorAt(count++, tint.setHex(color))
  }

  const walkers: Walker[] = []
  function person(x: number, z: number, yaw: number, seed: number, time: number, look: number, walk?: Walker['pose'], gesture = 0, reply = 0) {
    const skiing = !walk
    const stride = walk?.stride ?? 0
    const idle = Math.sin(time * 1.65 + seed * 2.4)
    const scale = seed % 6 === 4 ? 0.81 : 0.94 + 0.035 * (seed % 4)
    const coat = coats[seed % coats.length], hat = hats[seed % hats.length]
    const pants = seed % 3 === 1 ? 0x354864 : seed % 3 === 2 ? 0x3b4148 : 0x283857
    const lean = skiing ? 0.075 + 0.035 * idle + 0.03 * reply : 0.02
    const shift = skiing ? 0.04 * Math.sin(time * (0.72 + 0.04 * (seed % 5)) + seed * 1.7) : 0.026 * (walk?.swing ?? 0)
    const sleeve = seed % 4 === 1 ? ink : seed % 4 === 2 ? hats[(seed + 1) % hats.length] : coat
    const hip = (skiing ? 0.86 - 0.026 * reply : 0.91) - stride * stride * 0.045
    root.makeRotationY(yaw).scale(size.setScalar(scale)).setPosition(x, ground(x, z) + 0.025, z)
    piece(0, 0, 0, 0.68, 0.015, 0.53, 0xabbfce)
    for (const side of [-1, 1]) {
      const foot = stride * side * 0.32
      const lift = Math.max(0, side * (walk?.swing ?? 0)) * 0.095
      const knee = foot * 0.5 + lean
      const px = side * 0.108
      piece(px + shift * 0.5, (hip + 0.48) / 2, knee / 2, 0.205, hip - 0.34, 0.22, pants, -knee * 2.4)
      piece(px, 0.31 + lift / 2, (knee + foot) / 2, 0.19, 0.45 - lift, 0.20, pants, (knee - foot) * 2.8)
      piece(px, 0.112 + lift, foot + 0.045, 0.18, 0.185, 0.36, 0x252b37)
      if (!lite) piece(px, 0.203 + lift, foot, 0.18, 0.065, 0.21, hat)
      if (skiing) {
        piece(px, 0.03, 0.06, 0.12, 0.05, 1.73, hat)
        if (!lite) piece(px, 0.064, 0.98, 0.15, 0.043, 0.22, hat, -0.46)
      }
    }
    // Turn from the waist toward a companion, leaving the skis planted.
    root.multiply(part.makeRotationY(look * 0.24 - stride * 0.1).setPosition(shift, 0, 0))
    for (const side of [-1, 1]) {
      const foot = stride * side * 0.32
      const wave = !skiing && seed % 2 ? Math.max(0, side * look) : 0
      const swing = skiing ? 0.46 + idle * side * 0.065 : -foot * 1.5 + 0.14
      const talk = Math.max(0, side * look) * gesture
      const upper = swing + wave * 0.68 + talk * 0.18
      const lower = swing + wave * (2.23 + Math.sin(time * 8) * 0.23) + talk * 0.62
      const elbowY = hip + 0.52 - 0.27 * Math.cos(upper), elbowZ = 0.27 * Math.sin(upper)
      const hand = elbowZ + 0.26 * Math.sin(lower), handY = elbowY - 0.26 * Math.cos(lower)
      piece(side * 0.252, (hip + 0.52 + elbowY)/2, elbowZ/2, 0.18, 0.36, 0.195, coat, -upper)
      piece(side * 0.27, (handY + elbowY)/2, (hand + elbowZ)/2, 0.165, 0.33, 0.17, sleeve, -lower)
      piece(side * 0.28, handY, hand, 0.145, 0.18, 0.16, ink, -lower)
      if (skiing) {
        piece(side * 0.31, handY - 0.45, hand - 0.16, 0.024, 1.12, 0.024, ink, 0.34)
        if (!lite) piece(side * 0.31, handY - 0.88, hand - 0.31, 0.12, 0.025, 0.12, ink, 0.34)
      }
    }
    const width = 0.48 + 0.025 * (seed % 3)
    piece(0, hip + 0.25, lean / 2, width, 0.73, 0.39, coat, lean * 1.6)
    piece(0, hip + 0.44, lean, width + 0.015, 0.125, 0.4, seed % 2 ? hat : ink)
    piece(0, hip + 0.565, lean, 0.385, 0.17, 0.36, ink)
    if (!lite) {
      piece(0, hip + 0.265, 0.204 + lean / 2, 0.022, 0.48, 0.03, ink, lean * 1.6)
      piece(0, hip + 0.515, -0.115, 0.42, 0.24, 0.26, coat)
    }
    if (seed % 3 === 0) piece(0, hip + 0.28, -0.18, 0.32, 0.46, 0.19, 0x384154)
    const nod = skiing ? 0.18 * reply : Math.abs(look) * Math.sin(time * 4.5 + seed) * 0.13
    root.multiply(part.makeTranslation(0, hip + 0.72, lean))
      .multiply(part.makeRotationY(idle * 0.17 + look * 0.87)).multiply(part.makeRotationX(nod))
    if (seed % 6 === 4) root.scale(size.setScalar(1.1))
    piece(0, 0, 0, 0.285, 0.295, 0.275, skin[seed % skin.length])
    piece(0, 0.015, 0.075, 0.315, 0.128, 0.2, ink)
    piece(0, 0.02, 0.144, 0.274, 0.095, 0.088, lenses[(seed * 3 + 1) % lenses.length])
    const beanie = !skiing || seed % 4 === 2
    piece(0, 0.11, -0.016, 0.34, 0.21, 0.35, hat)
    piece(0, 0.075, -0.006, 0.36, 0.078, 0.375, beanie ? coat : ink)
    if (!lite) piece(-0.03, 0.041, 0.185, 0.145, 0.022, 0.017, 0xbce7fa)
    if (beanie) piece(0, 0.234, -0.035, 0.122, 0.12, 0.122, coat)
  }

  function queue(lane: GuestLane, time: number, seed: number) {
    const dx = Math.sin(lane.yaw), dz = Math.cos(lane.yaw)
    const rows = lite ? 4 : 5
    for (let i = 0; i < rows * 2; i++) {
      const across = (i % 2 ? 0.57 : -0.57) + Math.sin(i * 4) * 0.09
      const along = lane.length - 0.95 - Math.floor(i / 2) * 2.21 - (i % 2) * 0.25
      const x = lane.x + dx * along + dz * across, z = lane.z + dz * along - dx * across
      const chat = conversation(time, seed + Math.floor(i / 2), i % 2 === 1)
      person(x, z, lane.yaw + 0.095 * Math.sin(i * 2), seed + i, time, chat.look, undefined, chat.gesture, chat.nod)
    }
    // Follow the grade between each pair of poles, leaving both ends open.
    for (const side of [-1, 1]) {
      let last = 0
      const step = lane.length / 4
      for (let j = 0; j <= 4; j++) {
        const x = lane.x + dx * step * j + dz * side * 1.35
        const z = lane.z + dz * step * j - dx * side * 1.35
        const y = ground(x, z)
        root.makeRotationY(lane.yaw).setPosition(x, y, z)
        piece(0, 0.54, 0, 0.075, 1.12, 0.075, 0xd7481d)
        if (j) piece(0, 0.92 + (last-y)/2, -step/2, 0.045, 0.064, Math.hypot(step, y-last), 0xf08622, Math.atan2(last-y, step))
        last = y
      }
    }
  }

  const attention = new Float32Array(lanes.length)
  let lastTime = -Infinity
  return {
    mesh,
    update(camera: { x: number; z: number }, time: number) {
      count = 0
      walkers.length = 0
      for (let i = 0; i < lanes.length; i++) {
        const l = lanes[i]
        if ((camera.x-l.x) ** 2 + (camera.z-l.z) ** 2 > (lite ? 105 : 175) ** 2) continue
        if (l.queue) queue(l, time, i * 5)
        else {
          const pose = walkPose(l.length, time, i + 1)
          walkers.push({ x: l.x + Math.sin(l.yaw) * pose.along, z: l.z + Math.cos(l.yaw) * pose.along,
            yaw: l.yaw + pose.yaw, seed: i + 1, pose })
        }
      }
      const dt = time - lastTime
      const blend = dt < 0 || dt > 0.5 ? 1 : 1 - Math.exp(-8 * dt)
      lastTime = time
      for (const w of walkers) {
        const i = w.seed - 1
        attention[i] += (greeting(w, walkers) - attention[i]) * blend
        person(w.x, w.z, w.yaw, w.seed, time, attention[i], w.pose)
      }
      mesh.visible = count > 0
      mesh.count = count
      if (count) {
        for (const attr of [mesh.instanceMatrix, mesh.instanceColor!]) {
          attr.clearUpdateRanges()
          attr.addUpdateRange(0, count * attr.itemSize)
          attr.needsUpdate = true
        }
      }
    },
    dispose() { mesh.dispose(); shape.dispose(); material.dispose() },
  }
}
