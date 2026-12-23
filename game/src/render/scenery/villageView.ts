import * as THREE from 'three'
import { CAR_BODIES, distantCar, parkedCar } from '../models/parkedCar'
import { modelMaterial } from '../models/modelKit'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Village } from '../../world/village'
import type { GuestLane } from '../../world/villageGuests'
import { createGuestView } from './guestView'
import { createFootprints } from './footprints'
import { mergeStatic } from '../mergeStatic'
import { billyGoatHut } from './summitHut'
import { dressPatio, patioMotion, patioSigns, type PatioSign } from './patio'

type HeightAt = (x: number, z: number) => number
export type VillageDetail = 'full' | 'mid' | 'lite'

/** Cars within this of the camera are the detailed model, metres. */
const CAR_NEAR = 45

/**
 * Parked cars (instanced: painted shell plus unpainted glass, tyres and a
 * snow cap), decks with posts and railings, patio tables, and the Billy Goat
 * Hut on the summit. Low keeps public patios and the hut; Medium thins cars and skips
 * prop shadows; High keeps full fidelity. Props distance-cull past ~420 m.
 */
export function createVillageView(
  village: Village,
  heightAt: HeightAt,
  options: { detail?: VillageDetail; lanes?: GuestLane[] } = {},
) {
  const group = new THREE.Group()
  group.name = 'village'
  const props = new THREE.Group()
  props.name = 'village-props'
  group.add(props)
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x)
  const detail = options.detail ?? 'full'
  const showProps = detail !== 'lite'
  const full = detail === 'full'
  const castPropShadows = full
  const guests = options.lanes?.length ? keep(createGuestView(options.lanes, heightAt, !showProps)) : null
  if (guests) group.add(guests.mesh)
  const prints = options.lanes?.some(l => !l.queue) ? keep(createFootprints(options.lanes, heightAt, !showProps)) : null
  if (prints) group.add(prints.mesh)

  let propCx = 0
  let propCz = 0
  let propCount = 0
  const noteProp = (x: number, z: number) => {
    propCx += x
    propCz += z
    propCount++
  }

  // ---- Cars (skipped on Low / lite to cut village draws at load) ----
  // Two shapes for each body: a detailed one for the few cars close by, a light one
  // (fewer triangles than the plain boxes it replaces) for the rest of the car park.
  const carLots: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; at: { x: number; z: number; matrix: THREE.Matrix4; colour: THREE.Color }[] }[] = []
  if (showProps) {
    const paint = keep(modelMaterial({ roughness: 0.82, polish: 0.24 }))
    const placement = new THREE.Object3D()
    // Medium keeps about half the cars to cut instance count and load.
    const cars = full ? village.cars : village.cars.filter((_, i) => i % 2 === 0)
    CAR_BODIES.forEach((body, index) => {
      const at = cars.filter((c) => c.body === index).map((car) => {
        placement.position.set(car.x, heightAt(car.x, car.z), car.z)
        placement.rotation.set(0, car.heading, 0)
        placement.updateMatrix()
        noteProp(car.x, car.z)
        return { x: car.x, z: car.z, matrix: placement.matrix.clone(), colour: new THREE.Color(car.colour) }
      })
      if (!at.length) return
      const near = new THREE.InstancedMesh(keep(parkedCar(body)), paint, Math.min(at.length, 48))
      const far = new THREE.InstancedMesh(keep(distantCar(body)), paint, at.length)
      at.forEach((car, i) => {
        far.setMatrixAt(i, car.matrix)
        far.setColorAt(i, car.colour)
      })
      near.setMatrixAt(0, at[0].matrix)
      near.setColorAt(0, at[0].colour)
      near.count = 0
      near.frustumCulled = false
      near.name = 'parked-cars'
      far.name = 'parked-cars-far'
      for (const mesh of [near, far]) {
        mesh.castShadow = castPropShadows
        mesh.receiveShadow = true
        props.add(mesh)
        keep(mesh)
      }
      // Bounds of the whole car park: which cars are in it changes as the camera moves.
      far.computeBoundingSphere()
      carLots.push({ near, far, at })
    })
  }
  const sortedAt = new THREE.Vector2(Infinity, Infinity)
  /** Hand the cars near the camera to the detailed mesh, once every few metres of travel. */
  const sortCars = (x: number, z: number) => {
    if (sortedAt.distanceToSquared(new THREE.Vector2(x, z)) < 9) return
    sortedAt.set(x, z)
    for (const { near, far, at } of carLots) {
      let n = 0
      let f = 0
      for (const car of at) {
        const close = (car.x - x) ** 2 + (car.z - z) ** 2 < CAR_NEAR ** 2 && n < near.instanceMatrix.count
        const mesh = close ? near : far
        const i = close ? n++ : f++
        mesh.setMatrixAt(i, car.matrix)
        mesh.setColorAt(i, car.colour)
      }
      near.count = n
      far.count = f
      near.visible = n > 0
      for (const mesh of [near, far]) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
      }
    }
  }

  // ---- Decks and patios ----
  const deckParts: THREE.BufferGeometry[] = []
  const signs: PatioSign[] = []
  for (const deck of village.decks) {
    if (!showProps && !deck.patio) continue
    const [a, b, , d] = deck.corners
    const ux = b[0] - a[0], uz = b[1] - a[1]
    const length = Math.hypot(ux, uz)
    const ox = d[0] - a[0], oz = d[1] - a[1]
    const depth = Math.hypot(ox, oz)
    const cx = (a[0] + b[0]) / 2 + ox / 2
    const cz = (a[1] + b[1]) / 2 + oz / 2
    noteProp(cx, cz)
    const floor = deck.floor
    // Local frame: X along the wall, Y up, Z outward (kept right-handed).
    const outward = new THREE.Vector3(ox / depth, 0, oz / depth)
    const up = new THREE.Vector3(0, 1, 0)
    const along = new THREE.Vector3(ux / length, 0, uz / length)
    if (along.clone().cross(up).dot(outward) < 0) along.negate()
    const toWorld = new THREE.Matrix4().makeBasis(along, up, outward).setPosition(cx, 0, cz)
    const box = (w: number, h: number, dz: number, x: number, y: number, z: number, colour: THREE.Color) => {
      const g = new THREE.BoxGeometry(w, h, dz).translate(x, y, z)
      colourise(g, colour)
      deckParts.push(g.applyMatrix4(toWorld))
    }
    const wood = new THREE.Color('#6b4a32'), snow = new THREE.Color('#e6edf2'), post = new THREE.Color('#5a3d29')
    box(length, 0.18, depth, 0, floor, 0, wood)
    box(length, 0.12, depth, 0, floor + 0.15, 0, snow)
    // Posts down to the ground at the outer corners and every 3 m.
    for (let s = -length / 2 + 0.2; s <= length / 2 - 0.2 + 1e-6; s += Math.max(2.8, (length - 0.4) / Math.ceil((length - 0.4) / 3))) {
      const wx = cx + along.x * s + outward.x * (depth / 2 - 0.15)
      const wz = cz + along.z * s + outward.z * (depth / 2 - 0.15)
      const ground = heightAt(wx, wz)
      const h = Math.max(0.3, floor - ground + 0.3)
      box(0.18, h, 0.18, s, floor - h / 2, depth / 2 - 0.15, post)
    }
    // Railings on the three open sides.
    box(length, 0.08, 0.08, 0, floor + 1.0, depth / 2 - 0.05, wood)
    box(length, 0.12, 0.1, 0, floor + 1.08, depth / 2 - 0.05, snow)
    for (const side of [-1, 1]) box(0.08, 0.08, depth, side * (length / 2 - 0.05), floor + 1.0, 0, wood)
    // Dense balusters only on High — Medium keeps the rail line without the spindles.
    if (full || deck.patio) {
      for (let s = -length / 2; s <= length / 2 + 1e-6; s += 0.5) box(0.04, 1.0, 0.04, s, floor + 0.5, depth / 2 - 0.05, post)
    }
    if (deck.patio) {
      // Small drifts around the outer supports. Sample the ground independently
      // of the level deck so they stay planted on the slope at the inn.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const x = side * (length / 2 - 0.26 - i * 0.88)
          const z = depth / 2 + (i === 1 ? 0.15 : 0)
          const p = new THREE.Vector3(x, 0, z).applyMatrix4(toWorld)
          const bank = new THREE.SphereGeometry(1, 8, 4)
          bank.scale(1.04, 0.57 - i * 0.11, 0.68 - i * 0.07)
          bank.translate(x, heightAt(p.x, p.z) - 0.09, z)
          deckParts.push(colourise(bank, snow).applyMatrix4(toWorld))
        }
      }
      const frame = toWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, floor + 0.21, 0))
      dressPatio(deckParts, frame, length, detail === 'lite', deck.venue ?? '', signs)
    }
  }
  let patioTime: { value: number } | undefined
  if (deckParts.length) {
    const deckMaterial = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
    patioTime = patioMotion(deckParts, deckMaterial)
    const merged = keep(mergeGeometries(deckParts)!)
    for (const g of deckParts) g.dispose()
    const mesh = new THREE.Mesh(merged, deckMaterial)
    mesh.castShadow = mesh.receiveShadow = castPropShadows
    props.add(mesh)
  }
  const boards = patioSigns(signs)
  if (boards) {
    props.add(boards.mesh)
    keep(boards)
  }

  // ---- Billy Goat Hut ----
  if (village.hut) {
    const hut = billyGoatHut(village.hut, disposables)
    hut.position.set(village.hut.x, heightAt(village.hut.x, village.hut.z) - 0.2, village.hut.z)
    hut.rotation.y = village.hut.heading
    group.add(hut)
    hut.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true
    })
    // The painted boards keep their own meshes: merging drops their texture coordinates.
    mergeStatic(hut, (o) => Boolean((o as THREE.Mesh).material && 'map' in (o as THREE.Mesh).material && ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).map))
    hut.traverse((o) => {
      if (o instanceof THREE.Mesh) disposables.push(o.geometry)
    })
  }

  const centreX = propCount ? propCx / propCount : 0
  const centreZ = propCount ? propCz / propCount : 0
  // Hide cars/decks when the camera is far from the village cluster.
  const CULL = detail === 'lite' ? 225 : 420

  return {
    object: group,
    update(camera: { x: number; z: number }) {
      const now = performance.now() / 1000
      guests?.update(camera, now)
      prints?.update(camera, now)
      if (!props.children.length) return
      const dx = camera.x - centreX
      const dz = camera.z - centreZ
      props.visible = dx * dx + dz * dz < CULL * CULL
      if (props.visible && patioTime) patioTime.value = now
      if (props.visible && carLots.length) sortCars(camera.x, camera.z)
    },
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}

function colourise(geometry: THREE.BufferGeometry, colour: THREE.Color) {
  const n = geometry.getAttribute('position').count
  const colours = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colour.toArray(colours, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

/** Car facing +Z: painted lower body and pillars, and an unpainted set (glass, tyres, lights, snow on the roof). */
export function carParts(length: number, width: number, height: number, cabin: number, pickup = false) {
  const painted: THREE.BufferGeometry[] = []
  const plain: THREE.BufferGeometry[] = []
  const white = new THREE.Color(1, 1, 1)
  const add = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, c: THREE.Color = white) => list.push(colourise(g, c))
  const ride = 0.32
  const bodyH = height * 0.48
  add(painted, new THREE.BoxGeometry(width, bodyH, length).translate(0, ride + bodyH / 2, 0))
  const cabinLength = pickup ? length * 0.4 : length * cabin
  const cabinZ = pickup ? length * 0.12 : -length * 0.05
  const cabinH = height - ride - bodyH
  // Glass all round, a painted roof on top.
  add(plain, new THREE.BoxGeometry(width * 0.9, cabinH * 0.9, cabinLength).translate(0, ride + bodyH + cabinH * 0.45, cabinZ), new THREE.Color('#1d2833'))
  add(painted, new THREE.BoxGeometry(width * 0.92, 0.08, cabinLength * 1.02).translate(0, ride + bodyH + cabinH * 0.92, cabinZ))
  // Snow on the roof and hood.
  add(plain, new THREE.BoxGeometry(width * 0.86, 0.16, cabinLength * 0.95).translate(0, ride + bodyH + cabinH + 0.04, cabinZ), new THREE.Color('#eef3f7'))
  add(plain, new THREE.BoxGeometry(width * 0.85, 0.08, length * 0.22).translate(0, ride + bodyH + 0.02, length * 0.36), new THREE.Color('#e3eaf0'))
  if (pickup) add(plain, new THREE.BoxGeometry(width * 0.85, 0.22, length * 0.36).translate(0, ride + bodyH + 0.02, -length * 0.3), new THREE.Color('#e3eaf0'))
  // Tyres and lights.
  const tyre = new THREE.Color('#15181c')
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(plain, new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10).rotateZ(Math.PI / 2).translate(sx * (width / 2 - 0.1), 0.34, sz * length * 0.32), tyre)
    }
    add(plain, new THREE.BoxGeometry(0.3, 0.12, 0.05).translate(sx * (width / 2 - 0.25), ride + bodyH * 0.7, length / 2 + 0.01), new THREE.Color('#f4f1d8'))
    add(plain, new THREE.BoxGeometry(0.3, 0.12, 0.05).translate(sx * (width / 2 - 0.25), ride + bodyH * 0.7, -length / 2 - 0.01), new THREE.Color('#9b1c1c'))
  }
  return { painted: mergeGeometries(painted)!, plain: mergeGeometries(plain)! }
}

