import * as THREE from 'three'

const FLAG_YELLOW = 0xffdc3a
/** Pole height, metres. Tall enough to read over a rider, short enough not to look like a gate. */
const POLE = 2.4
/** A faint beam over the flag so it can be found from down the hill. */
const BEAM = 40

/**
 * The session marker in the world: a yellow flag on a pole with a faint beam
 * above it. Unlit materials so it reads in flat light and in the trees.
 * Hidden until `place` is called.
 */
export function createMarkerFlag(parent: THREE.Object3D) {
  const group = new THREE.Group()
  group.name = 'session-marker'
  group.visible = false

  const poleMaterial = new THREE.MeshBasicMaterial({ color: 0x1b2a38, transparent: true })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, POLE, 6), poleMaterial)
  pole.position.y = POLE / 2
  group.add(pole)

  const cloth = new THREE.BufferGeometry()
  cloth.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.55, 0, 0.9, -0.27, 0], 3))
  const flagMaterial = new THREE.MeshBasicMaterial({ color: FLAG_YELLOW, side: THREE.DoubleSide, transparent: true })
  const flag = new THREE.Mesh(cloth, flagMaterial)
  flag.position.y = POLE
  group.add(flag)

  // A ring that pops out from the pole when the marker is dropped, drawn over the snow so a slope cannot bury it.
  const ringMaterial = new THREE.MeshBasicMaterial({ color: FLAG_YELLOW, transparent: true, opacity: 0, depthWrite: false, depthTest: false })
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.1, 32).rotateX(-Math.PI / 2), ringMaterial)
  ring.position.y = 0.3
  ring.renderOrder = 2
  group.add(ring)

  const beamMaterial = new THREE.MeshBasicMaterial({ color: FLAG_YELLOW, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending })
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, BEAM, 8, 1, true), beamMaterial)
  beam.position.y = POLE + BEAM / 2
  group.add(beam)

  parent.add(group)
  let age = 0
  let placed = false

  return {
    place(x: number, y: number, z: number, heading: number) {
      group.position.set(x, y, z)
      group.rotation.y = -heading
      placed = true
      age = 0
    },
    /** Pop the ring again (on a return). */
    pulse() {
      age = 0
    },
    hide() {
      placed = false
      group.visible = false
    },
    /** Wave the flag, pulse the ring after a drop or return, and fade the flag and beam near the rider and camera so they never block the view. */
    update(dt: number, riderX: number, riderZ: number, camera: { x: number; z: number }, shown = true) {
      group.visible = placed && shown
      if (!group.visible) return
      age += dt
      flag.rotation.y = Math.sin(age * 3.1) * 0.25
      const pop = Math.min(1, age / 0.9)
      ring.scale.setScalar(0.6 + pop * 2.4)
      ringMaterial.opacity = 0.8 * (1 - pop)
      ring.visible = pop < 1
      const near = Math.hypot(group.position.x - riderX, group.position.z - riderZ)
      // Standing on the marker (just back, or just dropped it), or the camera brushing past it,
      // the flag would cover the rider or the screen: ghost it.
      const nearCamera = Math.hypot(group.position.x - camera.x, group.position.z - camera.z)
      const solid = 0.18 + 0.82 * Math.min(1, Math.max(0, (near - 2.5) / 4), Math.max(0, (nearCamera - 3) / 5))
      poleMaterial.opacity = flagMaterial.opacity = solid
      poleMaterial.depthWrite = flagMaterial.depthWrite = solid > 0.95
      beamMaterial.opacity = 0.22 * Math.min(1, Math.max(0, (near - 6) / 20), Math.max(0, (nearCamera - 6) / 20))
      beam.visible = beamMaterial.opacity > 0.01
    },
    dispose() {
      group.removeFromParent()
      for (const mesh of [pole, flag, ring, beam]) {
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
      }
    },
  }
}
