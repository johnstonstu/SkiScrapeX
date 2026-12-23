import * as THREE from 'three'
import { CAR_BODIES, distantCar, parkedCar } from '../models/parkedCar'
import { modelMaterial } from '../models/modelKit'

/** Cars within this of the camera are the detailed model, metres. */
const CAR_NEAR = 45

export interface ParkedCar {
  x: number
  y: number
  z: number
  heading: number
  colour: number | string
  /** Index into CAR_BODIES. */
  body: number
}

/**
 * Parked cars, instanced, with two shapes for each body: a detailed one for
 * the few close by and a light one for the rest. Call `sort` with the camera's
 * position as it moves.
 */
export function createCarPark(cars: ParkedCar[], castShadow: boolean) {
  const object = new THREE.Group()
  object.name = 'car-park'
  const paint = modelMaterial({ roughness: 0.82, polish: 0.24 })
  const disposables: { dispose(): void }[] = [paint]
  const lots: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; at: { x: number; z: number; matrix: THREE.Matrix4; colour: THREE.Color }[] }[] = []
  const placement = new THREE.Object3D()
  CAR_BODIES.forEach((body, index) => {
    const at = cars.filter((car) => car.body === index).map((car) => {
      placement.position.set(car.x, car.y, car.z)
      placement.rotation.set(0, car.heading, 0)
      placement.updateMatrix()
      return { x: car.x, z: car.z, matrix: placement.matrix.clone(), colour: new THREE.Color(car.colour) }
    })
    if (!at.length) return
    const near = new THREE.InstancedMesh(parkedCar(body), paint, Math.min(at.length, 48))
    const far = new THREE.InstancedMesh(distantCar(body), paint, at.length)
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
      mesh.castShadow = castShadow
      mesh.receiveShadow = true
      object.add(mesh)
      disposables.push(mesh.geometry, mesh)
    }
    // Bounds of the whole car park: which cars are in it changes as the camera moves.
    far.computeBoundingSphere()
    lots.push({ near, far, at })
  })
  const sortedAt = new THREE.Vector2(Infinity, Infinity)
  return {
    object,
    /** Hand the cars near the camera to the detailed mesh, once every few metres of travel. */
    sort(x: number, z: number) {
      if ((sortedAt.x - x) ** 2 + (sortedAt.y - z) ** 2 < 9) return
      sortedAt.set(x, z)
      for (const { near, far, at } of lots) {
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
    },
    dispose() {
      for (const item of disposables) item.dispose()
    },
  }
}
