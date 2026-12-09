import * as THREE from 'three'
import type { Booster } from '../../world/glide'

/** Chevrons per booster zone and how they are drawn, metres. */
const CHEVRONS = 3
const ARM = 6
const THICKNESS = 3.2
const SWEEP = 5
const LIFT = 0.3

/**
 * Booster zones on the glide tracks (world/glide.ts): a row of orange chevrons
 * painted on the snow, pointing the way the track runs. One merged mesh for the
 * paint, which pulses in `update`. The orange pole-and-banner gate that stood
 * over each zone is gone (Stu, 2026-12-09: "they kind of just are an eyesore");
 * the pulsing chevrons read from up the track on their own.
 */
export function createBoosterView(boosters: readonly Booster[], heightAt: (x: number, z: number) => number) {
  const group = new THREE.Group()
  group.name = 'boosters'
  const positions: number[] = []
  const indices: number[] = []
  const y = (x: number, z: number) => {
    const h = heightAt(x, z)
    return (Number.isFinite(h) ? h : 0) + LIFT
  }
  const quad = (corners: [number, number][]) => {
    const base = positions.length / 3
    for (const [x, z] of corners) positions.push(x, y(x, z), z)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  for (const b of boosters) {
    const sideX = b.dirZ
    const sideZ = -b.dirX
    const at = (along: number, across: number): [number, number] => [b.x + b.dirX * along + sideX * across, b.z + b.dirZ * along + sideZ * across]
    const gap = (b.length - SWEEP - THICKNESS) / (CHEVRONS - 1)
    for (let i = 0; i < CHEVRONS; i++) {
      const s = i * gap
      // Two arms meeting at the point, which leads down the track. Each arm is cut in two so it follows the snow.
      for (const side of [-1, 1]) {
        const mid = ARM / 2
        quad([at(s + SWEEP, 0), at(s + SWEEP + THICKNESS, 0), at(s + SWEEP / 2 + THICKNESS, side * mid), at(s + SWEEP / 2, side * mid)])
        quad([at(s + SWEEP / 2, side * mid), at(s + SWEEP / 2 + THICKNESS, side * mid), at(s + THICKNESS, side * ARM), at(s, side * ARM)])
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  const paint = new THREE.MeshBasicMaterial({
    color: 0xff9a1f,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const chevrons = new THREE.Mesh(geometry, paint)
  chevrons.name = 'booster-chevrons'
  chevrons.renderOrder = 2
  group.add(chevrons)


  return {
    object: group,
    /** Pulse the paint. `time` in seconds. */
    update(time: number) {
      paint.opacity = 0.7 + 0.22 * Math.sin(time * 5)
    },
    dispose() {
      geometry.dispose()
      paint.dispose()
    },
  }
}
