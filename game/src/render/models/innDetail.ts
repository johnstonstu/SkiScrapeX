import * as THREE from 'three'
import { ModelKit, modelMaterial, type P3 } from './modelKit'

const TIMBER = '#4a3222'
const DARK = '#33241a'
const SNOW = '#f1f5f8'

/** Middle and the way its broad side runs (level) of each flat-shaded box in a mesh (24 vertices apiece), in the frame of `root`. */
function boxes(root: THREE.Object3D, material: string): { middle: THREE.Vector3; along: THREE.Vector3 }[] {
  const found: { middle: THREE.Vector3; along: THREE.Vector3 }[] = []
  const inverse = root.matrixWorld.clone().invert()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || (mesh.material as THREE.Material).name !== material) return
    const position = mesh.geometry.getAttribute('position')
    const toRoot = inverse.clone().multiply(mesh.matrixWorld)
    for (let i = 0; i + 24 <= position.count; i += 24) {
      const points = Array.from({ length: 24 }, (_, j) => new THREE.Vector3().fromBufferAttribute(position, i + j).applyMatrix4(toRoot))
      const middle = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3())
      // Of the level edges from one corner, the longer (the longest is the diagonal).
      const edges = points.map((p) => p.clone().sub(points[0])).filter((e) => Math.abs(e.y) < 0.01 && e.length() > 0.01).sort((a, b) => b.length() - a.length())
      const along = edges.find((e) => e.length() < edges[0].length() - 0.001) ?? new THREE.Vector3(1, 0, 0)
      found.push({ middle, along: along.normalize() })
    }
  })
  return found
}

/**
 * The Apex Mountain Inn from buildings.glb has balconies with a front rail only
 * (its side rails were never joined up) and plain panes. This swaps those rails
 * for full ones on brackets, turns the window over each balcony into a door,
 * and gives every window a glazing bar and a snowy sill.
 */
export function finishInn(inn: THREE.Object3D): void {
  inn.updateMatrixWorld(true)
  const panes = boxes(inn, 'glass.001')
  const windows = panes.map((pane) => pane.middle)
  const decks = boxes(inn, 'plank_deck').map((deck) => deck.middle)
  let rails: THREE.Mesh | undefined
  inn.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.isMesh && (mesh.material as THREE.Material).name === 'log_dark') rails = mesh
  })
  if (!rails || !windows.length || !decks.length) return
  const k = new ModelKit()
  const doors = new Set<number>()
  for (const deck of decks) {
    let nearest = -1
    let best = Infinity
    windows.forEach((w, i) => {
      if (w.y < deck.y + 1 || w.y > deck.y + 2) return
      const d = (w.x - deck.x) ** 2 + (w.z - deck.z) ** 2
      if (d < best) {
        best = d
        nearest = i
      }
    })
    if (nearest < 0) continue
    doors.add(nearest)
    const wall = windows[nearest]
    const out = new THREE.Vector3(deck.x - wall.x, 0, deck.z - wall.z).normalize()
    const along = new THREE.Vector3(-out.z, 0, out.x)
    const yaw = Math.atan2(out.x, out.z)
    // `a` metres along the wall, `up` from the deck, `o` out from the wall.
    const at = (a: number, up: number, o: number): P3 => [wall.x + along.x * a + out.x * o, deck.y + up, wall.z + along.z * a + out.z * o]
    const beam = (colour: string, size: P3, a: number, up: number, o: number) => k.box(colour, size, at(a, up, o), 0, { turn: [0, yaw, 0] })
    const front = 1.36, half = 1.24
    beam(TIMBER, [2.62, 0.09, 0.12], 0, 1.05, front)
    beam(TIMBER, [2.5, 0.06, 0.06], 0, 0.2, front)
    beam(SNOW, [2.5, 0.05, 0.1], 0, 1.115, front)
    for (const s of [-1, 1]) {
      beam(TIMBER, [0.1, 0.09, front], s * half, 1.05, front / 2)
      beam(TIMBER, [0.06, 0.06, front], s * half, 0.2, front / 2)
      beam(TIMBER, [0.12, 1.2, 0.12], s * half, 0.56, front)
      beam(SNOW, [0.13, 0.06, 0.13], s * half, 1.19, front)
      for (let i = 1; i <= 4; i++) k.bar(TIMBER, at(s * half, 0.2, (i * front) / 5), at(s * half, 1.02, (i * front) / 5), 0.032, 0.032, 3, { open: true })
      // Brackets under the deck.
      k.bar(DARK, at(s * 0.95, -0.85, 0.06), at(s * 0.95, -0.08, 1.05), 0.06, 0.06, 4, { open: true })
      beam(DARK, [0.1, 0.9, 0.1], s * 0.95, -0.5, 0.07)
    }
    for (let i = 1; i <= 9; i++) k.bar(TIMBER, at(-half + (i * half) / 5, 0.2, front), at(-half + (i * half) / 5, 1.02, front), 0.032, 0.032, 3, { open: true })
    // The lower half of the balcony door, below the window.
    beam(DARK, [1.3, 0.72, 0.14], 0, 0.42, 0)
    for (const s of [-1, 1]) beam('#8a6a45', [0.48, 0.48, 0.05], s * 0.29, 0.45, 0.06)
  }
  windows.forEach((w, i) => {
    const yaw = -Math.atan2(panes[i].along.z, panes[i].along.x)
    const beam = (colour: string, size: P3, up: number) => k.box(colour, size, [w.x, w.y + up, w.z], 0, { turn: [0, yaw, 0] })
    beam(DARK, [0.06, 1.38, 0.19], 0)
    beam(DARK, [1.08, 0.05, 0.19], 0.28)
    if (doors.has(i)) return
    beam(SNOW, [1.38, 0.09, 0.34], -0.75)
  })
  const detail = new THREE.Mesh(k.build((_, n) => (n.y < -0.6 ? 0.7 : 1)), modelMaterial({ roughness: 0.85, polish: 0.2 }))
  detail.name = 'inn_balconies'
  inn.add(detail)
  rails.geometry.dispose()
  rails.removeFromParent()
}
