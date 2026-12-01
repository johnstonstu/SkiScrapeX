import * as THREE from 'three'
import { sledAxes, type SledState } from '../../sim/sled'

/**
 * The snowmobile, built in code: a long-track mountain sled with a hood, windscreen, bars,
 * seat, two skis on their spindles, a track with moving lugs, and a rack at the back that
 * carries the rider's skis or board while they drive.
 *
 * It moves on its suspension (2026-12-01): each ski rides its own shock over the snow under it,
 * hangs down in the air and folds up on a landing; the body leans onto the inside edge of the
 * track in a powder turn (and rolls out a little on packed snow), squats and lifts its skis on
 * the gas, and settles down into loose snow when slow.
 *
 * Local frame as the rider's root: +Z forward, +Y up, +X to the rider's left. The origin is
 * the middle of the footprint on the snow.
 */

/** Where the rider's root sits on the seat (the sit pose puts the hips 0.5 above it). */
export const SLED_SEAT = new THREE.Vector3(0, 0.44, -0.2)
/** Handlebar grips, left then right, in the sled's frame. */
export const SLED_GRIPS = [new THREE.Vector3(0.36, 1.03, 0.34), new THREE.Vector3(-0.36, 1.03, 0.34)] as const
/** Footrests on the running boards, left then right. */
export const SLED_FEET = [new THREE.Vector3(0.36, 0.36, 0.12), new THREE.Vector3(-0.36, 0.36, 0.12)] as const

export interface SledLook {
  body: string
  accent: string
  /** Gear on the rack. */
  gear: 'skis' | 'snowboard' | 'none'
  gearColour: string
}

const TRACK_FRONT = 0.42
const TRACK_BACK = -2.02
const LUG_STEP = 0.16

/** `heightAt` (snow height at a point, NaN off the map) lets each ski follow the snow under it. */
export function createSledView(look: SledLook, heightAt?: (x: number, z: number) => number) {
  const object = new THREE.Group()
  object.name = 'snowmobile'
  const body = new THREE.MeshStandardMaterial({ color: look.body, roughness: 0.35, metalness: 0.05 })
  const accent = new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.4 })
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.7 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2e31, roughness: 0.55, metalness: 0.2 })
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 })
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.8 })
  const glass = new THREE.MeshStandardMaterial({ color: 0x334455, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1c8, emissiveIntensity: 1.4, roughness: 0.2 })
  const tailLamp = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2010, emissiveIntensity: 0.9 })
  const gear = new THREE.MeshStandardMaterial({ color: look.gearColour, roughness: 0.45 })

  const chassis = new THREE.Group()
  object.add(chassis)
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    mesh.position.set(x, y, z)
    chassis.add(mesh)
    return mesh
  }

  // ---- Hood and belly: a loft of rounded sections from the nose back to the console ----
  const hood = loft(
    [
      { z: 1.86, w: 0.1, lo: 0.32, hi: 0.38 },
      { z: 1.62, w: 0.3, lo: 0.26, hi: 0.5 },
      { z: 1.28, w: 0.4, lo: 0.22, hi: 0.62 },
      { z: 0.92, w: 0.43, lo: 0.24, hi: 0.74 },
      { z: 0.62, w: 0.41, lo: 0.28, hi: 0.84 },
      { z: 0.4, w: 0.31, lo: 0.36, hi: 0.82 },
    ],
    0.12,
  )
  chassis.add(new THREE.Mesh(hood, body))
  // Side scoops and a stripe in the accent colour.
  for (const side of [1, -1]) {
    const stripe = box(0.02, 0.06, 0.8, accent, side * 0.425, 0.56, 1.02)
    stripe.rotation.x = -0.32
    const vent = box(0.02, 0.12, 0.24, black, side * 0.43, 0.42, 0.8)
    vent.rotation.x = -0.1
  }
  // Headlight and a dark grille under it.
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lamp)
  light.rotation.x = Math.PI / 2 - 0.35
  light.scale.set(1.5, 1, 0.6)
  light.position.set(0, 0.5, 1.6)
  chassis.add(light)
  box(0.3, 0.06, 0.1, black, 0, 0.31, 1.7).rotation.x = 0.6

  // Windscreen, tilted back from the cowl.
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.3), glass)
  screen.position.set(0, 1.03, 0.52)
  screen.rotation.x = -0.55
  chassis.add(screen)
  // Console between the bars and the seat.
  box(0.36, 0.1, 0.24, dark, 0, 0.86, 0.36).rotation.x = -0.2

  // ---- Tunnel, running boards, seat ----
  box(0.56, 0.1, TRACK_FRONT - TRACK_BACK + 0.1, dark, 0, 0.45, (TRACK_FRONT + TRACK_BACK) / 2)
  // Tunnel side panels in the body colour, so it reads as one machine from behind.
  for (const side of [1, -1]) box(0.012, 0.13, 1.5, body, side * 0.285, 0.47, -1.15)
  for (const side of [1, -1]) {
    box(0.2, 0.025, 1.3, metal, side * 0.37, 0.34, -0.22)
    // Footrest lip at the front of each board.
    box(0.2, 0.06, 0.03, metal, side * 0.37, 0.37, 0.43)
  }
  const seat = new THREE.Mesh(roundedBox(0.4, 0.22, 1.12, 0.07), black)
  seat.position.set(0, 0.74, -0.3)
  chassis.add(seat)
  // Rear: a grab bar, a snow flap and a tail light.
  box(0.5, 0.04, 0.04, metal, 0, 0.62, TRACK_BACK - 0.02)
  for (const side of [1, -1]) box(0.03, 0.14, 0.04, metal, side * 0.25, 0.54, TRACK_BACK - 0.02)
  const flap = box(0.5, 0.26, 0.015, black, 0, 0.3, TRACK_BACK - 0.08)
  flap.rotation.x = 0.12
  box(0.22, 0.04, 0.02, tailLamp, 0, 0.47, TRACK_BACK - 0.05)

  // ---- Track: side rails, rubber belt and lugs that move with it ----
  box(0.44, 0.34, TRACK_FRONT - TRACK_BACK - 0.2, rubber, 0, 0.18, (TRACK_FRONT + TRACK_BACK) / 2)
  for (const z of [TRACK_FRONT - 0.08, TRACK_BACK + 0.1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.44, 14), rubber)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(0, 0.19, z)
    chassis.add(wheel)
  }
  for (const side of [1, -1]) box(0.02, 0.06, TRACK_FRONT - TRACK_BACK - 0.3, metal, side * 0.215, 0.2, (TRACK_FRONT + TRACK_BACK) / 2)
  const runLength = TRACK_FRONT - TRACK_BACK - 0.3
  const lugCount = Math.floor(runLength / LUG_STEP)
  const lugs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.05, 0.035), rubber, lugCount * 2)
  lugs.frustumCulled = false
  chassis.add(lugs)
  const lugMatrix = new THREE.Matrix4()
  const placeLugs = (travel: number) => {
    const phase = ((travel % LUG_STEP) + LUG_STEP) % LUG_STEP
    for (let i = 0; i < lugCount; i++) {
      // Bottom run: still against the snow, so it moves back under a forward sled. Top run moves forward.
      const bottom = TRACK_BACK + 0.15 + ((i * LUG_STEP - phase + runLength) % runLength)
      const top = TRACK_BACK + 0.15 + ((i * LUG_STEP + phase) % runLength)
      lugMatrix.makeTranslation(0, -0.005, bottom)
      lugs.setMatrixAt(i, lugMatrix)
      lugMatrix.makeTranslation(0, 0.36, top)
      lugs.setMatrixAt(lugCount + i, lugMatrix)
    }
    lugs.instanceMatrix.needsUpdate = true
  }
  placeLugs(0)

  // ---- Front skis on spindles; they steer with the bars and ride their own shocks ----
  const skiGroups: THREE.Group[] = []
  const spindles: THREE.Mesh[] = []
  const shocks: THREE.Mesh[] = []
  for (const side of [1, -1]) {
    const ski = new THREE.Group()
    ski.position.set(side * 0.5, 0, 1.25)
    const blade = new THREE.Mesh(skiShape(), black)
    ski.add(blade)
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.8), metal)
    keel.position.set(0, 0.06, -0.05)
    ski.add(keel)
    chassis.add(ski)
    skiGroups.push(ski)
    // Spindle and A-arms from the ski up to the belly.
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 6), metal)
    spindle.position.set(side * 0.48, 0.22, 1.22)
    chassis.add(spindle)
    spindles.push(spindle)
    for (const [y, z] of [[0.3, 1.32], [0.22, 1.1]] as const) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 5), metal)
      arm.rotation.z = Math.PI / 2
      arm.rotation.y = side * 0.25
      arm.position.set(side * 0.32, y, z)
      chassis.add(arm)
    }
    // Shock.
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), accent)
    shock.position.set(side * 0.36, 0.38, 1.2)
    shock.rotation.z = side * 0.75
    chassis.add(shock)
    shocks.push(shock)
  }

  // ---- Handlebars: a riser and a bar with hand guards, turning with the steering ----
  const bars = new THREE.Group()
  bars.position.set(0, 0.92, 0.42)
  bars.rotation.x = -0.3
  chassis.add(bars)
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6), metal)
  riser.position.y = 0.08
  bars.add(riser)
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.78, 6), metal)
  bar.rotation.z = Math.PI / 2
  bar.position.y = 0.17
  bars.add(bar)
  for (const side of [1, -1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), black)
    grip.rotation.z = Math.PI / 2
    grip.position.set(side * 0.33, 0.17, 0)
    bars.add(grip)
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.16), accent)
    guard.position.set(side * 0.37, 0.18, 0.06)
    guard.rotation.y = side * -0.3
    bars.add(guard)
  }

  // ---- Rack on the tunnel behind the seat, the rider's gear strapped flat on it ----
  const rack = new THREE.Group()
  rack.position.set(0, 0.52, -1.5)
  rack.rotation.x = 0.08
  chassis.add(rack)
  for (const z of [0.42, -0.42]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 5), metal)
    rail.rotation.z = Math.PI / 2
    rail.position.set(0, 0.03, z)
    rack.add(rail)
    for (const side of [1, -1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5), metal)
      post.position.set(side * 0.24, 0, z)
      rack.add(post)
    }
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.05), accent)
    strap.position.set(0, 0.1, z)
    rack.add(strap)
  }
  const skisOnRack = new THREE.Group()
  for (const x of [0.06, -0.06]) {
    const ski = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 1.5), gear)
    ski.position.set(x, 0.07 + (x > 0 ? 0 : 0.02), -0.1)
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.02, 0.16), gear)
    tip.position.set(x, 0.1 + (x > 0 ? 0 : 0.02), -0.9)
    tip.rotation.x = -0.45
    skisOnRack.add(ski, tip)
  }
  const boardOnRack = new THREE.Mesh(roundedBox(0.27, 0.02, 1.45, 0.1), gear)
  boardOnRack.position.set(0, 0.075, -0.12)
  rack.add(skisOnRack, boardOnRack)

  const setLook = (next: Partial<SledLook>) => {
    if (next.body) body.color.set(next.body)
    if (next.accent) accent.color.set(next.accent)
    if (next.gearColour) gear.color.set(next.gearColour)
    if (next.gear) {
      skisOnRack.visible = next.gear === 'skis'
      boardOnRack.visible = next.gear === 'snowboard'
    }
  }
  setLook(look)

  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = child.material !== glass
    }
  })

  const basis = new THREE.Matrix4()
  const ax = new THREE.Vector3()
  const ay = new THREE.Vector3()
  const az = new THREE.Vector3()
  const pivot = new THREE.Vector3()
  const turned = new THREE.Vector3()
  const probe = new THREE.Vector3()
  let bob = 0
  let pitchShown = 0
  let squat = 0
  let bobV = 0
  let rollShown = 0
  let liftShown = 0
  let sinkShown = 0
  let outRoll = 0
  // Each ski's travel on its shock (metres, + folded up) and the speed of it; pitch to follow the snow.
  const travel = [0, 0]
  const travelV = [0, 0]
  const skiPitch = [0, 0]
  /** Snow under a point of the sled's frame (no suspension), minus that point's height: + the snow is higher. */
  const snowGap = (x: number, z: number) => {
    if (!heightAt) return 0
    probe.set(x, 0, z).applyMatrix4(object.matrixWorld)
    const h = heightAt(probe.x, probe.z)
    return Number.isFinite(h) ? h - probe.y : 0
  }
  return {
    object,
    setLook,
    /** The sled's world transform from its state; `dt` drives the suspension. */
    update(state: SledState, dt: number) {
      const { forward, side } = sledAxes(state.heading, state.up)
      basis.makeBasis(ax.set(-side.x, -side.y, -side.z), ay.set(state.up.x, state.up.y, state.up.z), az.set(forward.x, forward.y, forward.z))
      object.quaternion.setFromRotationMatrix(basis)
      object.position.set(state.x, state.y - 0.04, state.z)
      object.updateMatrixWorld(true)
      // A landing or a knock: the body drops on its springs and the skis fold up.
      if (state.impact > 0) {
        bobV -= Math.min(2.5, state.impact * 0.25)
        for (let i = 0; i < 2; i++) travelV[i] += Math.min(3, state.impact * 0.3)
        state.impact = 0
      }
      bobV += (-bob * 140 - bobV * 14) * dt
      bob += bobV * dt
      bob = Math.max(-0.12, Math.min(0.08, bob))
      // Each ski follows the snow under it on its shock (a bump folds it up, a dip lets it down),
      // tips the way the snow does, and hangs at full droop in the air.
      for (let i = 0; i < 2; i++) {
        const x = i === 0 ? 0.5 : -0.5
        const under = state.grounded ? snowGap(x, 1.25) + state.sink * 0.6 : -0.12
        const want = Math.max(-0.12, Math.min(0.17, under))
        travelV[i] += ((want - travel[i]) * 320 - travelV[i] * 24) * dt
        travel[i] = Math.max(-0.12, Math.min(0.19, travel[i] + travelV[i] * dt))
        const tilt = state.grounded ? Math.atan2(snowGap(x, 1.8) - snowGap(x, 0.7), 1.1) : -0.1
        skiPitch[i] = THREE.MathUtils.lerp(skiPitch[i], Math.max(-0.35, Math.min(0.35, tilt)), Math.min(1, dt * 16))
        skiGroups[i].position.y = travel[i]
        skiGroups[i].rotation.x = -skiPitch[i]
        spindles[i].position.y = 0.22 + travel[i]
        shocks[i].position.y = 0.38 + travel[i] * 0.5
        shocks[i].scale.y = Math.max(0.45, 1 - travel[i] * 1.6)
      }
      // Pitch: the gas squats the back; in the air the nose follows the gas and the brake; on the
      // gas from low speed the skis come up, about the back of the track.
      pitchShown = THREE.MathUtils.lerp(pitchShown, state.airPitch, Math.min(1, dt * 14))
      squat = THREE.MathUtils.lerp(squat, -state.load * 0.035 * (state.grounded ? 1 : 0.2), Math.min(1, dt * 6))
      liftShown = THREE.MathUtils.lerp(liftShown, state.grounded ? state.lift : 0, Math.min(1, dt * 10))
      // Lean: in loose snow the body goes over onto the inside edge of the track with the sim's lean;
      // on packed snow it only leans a little and rolls out of a hard turn on its springs.
      const turnPull = state.grounded ? state.forward * state.yawRate : 0
      outRoll = THREE.MathUtils.lerp(outRoll, THREE.MathUtils.clamp(-turnPull * 0.006, -0.08, 0.08), Math.min(1, dt * 5))
      const lean = state.roll * (0.3 + 0.7 * state.powder) + outRoll * (1 - state.powder)
      rollShown = THREE.MathUtils.lerp(rollShown, lean, Math.min(1, dt * 12))
      sinkShown = THREE.MathUtils.lerp(sinkShown, state.grounded ? state.sink : 0, Math.min(1, dt * 8))
      chassis.rotation.set(squat - pitchShown - liftShown, 0, rollShown)
      // Turn about the inside edge of the track (lean) and the back of it (skis up), so those stay on the snow.
      const liftShare = liftShown / (liftShown + Math.abs(pitchShown) + 0.02)
      pivot.set(-0.22 * Math.tanh(rollShown * 8), 0, TRACK_BACK * liftShare)
      turned.copy(pivot).applyEuler(chassis.rotation)
      chassis.position.set(pivot.x - turned.x, pivot.y - turned.y + bob - sinkShown * 0.85, pivot.z - turned.z)
      // Positive steer turns right; in this frame (+X left) that is a negative turn about +Y.
      const turn = -state.steerShown * 0.42
      bars.rotation.y = turn
      for (const ski of skiGroups) ski.rotation.y = turn * 0.6
      placeLugs(state.trackTravel)
    },
    /** A point in the sled's frame (on the moving body), in the world (call after `update`). */
    toWorld(local: THREE.Vector3, out: THREE.Vector3) {
      object.updateMatrixWorld(true)
      return out.copy(local).applyMatrix4(chassis.matrixWorld)
    },
    /** The body's up in the world, leaned and pitched as drawn (call after `update`). */
    seatUp(out: THREE.Vector3) {
      chassis.updateMatrixWorld(true)
      return out.setFromMatrixColumn(chassis.matrixWorld, 1).normalize()
    },
    /** 0..1: how far the body is down on its springs (a landing), for the rider's knees. */
    get compression() {
      return Math.max(0, Math.min(1, -bob / 0.1))
    },
    dispose() {
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose()
      })
      for (const mat of [body, accent, black, dark, rubber, metal, glass, lamp, tailLamp, gear]) mat.dispose()
    },
  }
}

export type SledView = ReturnType<typeof createSledView>

/** A smooth closed hull through rounded sections (`w` half-width, `lo`/`hi` bottom and top), nose first. */
function loft(sections: { z: number; w: number; lo: number; hi: number }[], round: number): THREE.BufferGeometry {
  const ring = 16
  const positions: number[] = []
  const indices: number[] = []
  for (const s of sections) {
    const cy = (s.lo + s.hi) / 2
    const hy = (s.hi - s.lo) / 2
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2
      // Superellipse: flat-ish sides and top, rounded corners.
      const c = Math.cos(a)
      const n = Math.sin(a)
      const e = 2 / (2 + round * 6)
      positions.push(Math.sign(c) * Math.abs(c) ** e * s.w, cy + Math.sign(n) * Math.abs(n) ** e * hy, s.z)
    }
  }
  for (let k = 0; k < sections.length - 1; k++) {
    for (let i = 0; i < ring; i++) {
      const a = k * ring + i
      const b = k * ring + ((i + 1) % ring)
      const c = a + ring
      const d = b + ring
      indices.push(a, c, b, b, c, d)
    }
  }
  // Caps.
  const capStart = positions.length / 3
  const first = sections[0]
  positions.push(0, (first.lo + first.hi) / 2, first.z + 0.04)
  const last = sections[sections.length - 1]
  positions.push(0, (last.lo + last.hi) / 2, last.z)
  for (let i = 0; i < ring; i++) {
    indices.push(capStart, i, (i + 1) % ring)
    const base = (sections.length - 1) * ring
    indices.push(capStart + 1, base + ((i + 1) % ring), base + i)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** A sled ski: a flat runner with an upturned tip, centred on its mount. */
function skiShape(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  // Side profile in (z, y): runner along the snow, tip curling up at the front.
  shape.moveTo(-0.55, 0)
  shape.lineTo(0.45, 0)
  shape.quadraticCurveTo(0.68, 0.0, 0.76, 0.2)
  shape.lineTo(0.72, 0.22)
  shape.quadraticCurveTo(0.64, 0.05, 0.42, 0.04)
  shape.lineTo(-0.55, 0.04)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: false, curveSegments: 6 })
  // Extruded along +Z in (x=z, y): turn it so the profile runs along the sled's Z and the width along X.
  geometry.rotateY(-Math.PI / 2)
  geometry.translate(-0.065, 0, 0)
  geometry.computeVertexNormals()
  return geometry
}

function roundedBox(w: number, h: number, d: number, radius: number): THREE.BufferGeometry {
  const r = Math.min(radius, w / 2, h / 2, d / 2) * 0.999
  const geometry = new THREE.BoxGeometry(w, h, d, 4, 4, 4)
  const p = geometry.attributes.position
  const v = new THREE.Vector3()
  const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const clamped = new THREE.Vector3(
      Math.max(-inner.x, Math.min(inner.x, v.x)),
      Math.max(-inner.y, Math.min(inner.y, v.y)),
      Math.max(-inner.z, Math.min(inner.z, v.z)),
    )
    const out = v.clone().sub(clamped)
    if (out.lengthSq() > 0) out.setLength(r)
    p.setXYZ(i, clamped.x + out.x, clamped.y + out.y, clamped.z + out.z)
  }
  geometry.computeVertexNormals()
  return geometry
}
