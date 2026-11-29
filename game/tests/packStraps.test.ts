import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createSkiState } from '../src/sim'
import { createSkierView } from '../src/render/rider/skierView'
import { JACKET_STYLES } from '../src/render/rider/riderSkin'
import { DEFAULT_OUTFIT } from '../src/ui/riderPanel'
import { LAB_POSES, stepLabPose } from '../src/tools/riderPoses'
import { readRiderAsset } from './riderGlb'

/**
 * Stu (2026-11-28): with some jackets the backpack straps and hoodie
 * drawstrings floated in front of the rider. The straps are now shaped to each
 * jacket and skinned with it; the drawstrings may only lift a little off the chest.
 */
const asset = readRiderAsset()
const POSES = ['Cruising', 'Tuck', 'Carve left', 'Mute grab']

function posed(jacketStyle: (typeof JACKET_STYLES)[number], label: string) {
  const view = createSkierView({ asset })
  view.setColours({ ...DEFAULT_OUTFIT, skiGraphic: 'solid', jacketStyle, backpack: true })
  const pose = LAB_POSES.find((p) => p.label === label)!
  const state = createSkiState({ x: 0, y: 0, z: 0, heading: 0 })
  for (let i = 0; i < 90; i++) stepLabPose(pose, state, view, i / 60, 1 / 60)
  view.object.updateMatrixWorld(true)
  return view
}

/** World positions of a skinned mesh's vertices in its current pose. */
function skinnedPoints(mesh: THREE.SkinnedMesh): THREE.Vector3[] {
  mesh.skeleton.update()
  const count = mesh.geometry.getAttribute('position').count
  const out: THREE.Vector3[] = []
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3()
    mesh.getVertexPosition(i, v)
    out.push(v.applyMatrix4(mesh.matrixWorld))
  }
  return out
}

describe('backpack straps', () => {
  for (const jacket of JACKET_STYLES) {
    it(`lie on the ${jacket} jacket in every pose`, () => {
      for (const label of POSES) {
        const view = posed(jacket, label)
        const meshes: THREE.SkinnedMesh[] = []
        view.object.traverse((o) => {
          if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.visible) meshes.push(o as THREE.SkinnedMesh)
        })
        const straps = meshes.find((m) => m.name === 'pack-straps')
        const coat = meshes.find((m) => m.name === `jacket_${jacket}`)
        expect(straps, `${jacket} ${label} straps`).toBeDefined()
        expect(coat).toBeDefined()
        // Each strap vertex keeps its gap to the jacket: its distance to the nearest jacket vertex
        // in the pose matches that in the bind pose (so it neither floats off nor sinks in).
        const restOf = (mesh: THREE.SkinnedMesh) => {
          const a = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
          return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i))
        }
        const nearest = (p: THREE.Vector3, cloud: THREE.Vector3[]) => Math.sqrt(Math.min(...cloud.map((q) => p.distanceToSquared(q))))
        const coatRest = restOf(coat!)
        const coatNow = skinnedPoints(coat!)
        const strapNow = skinnedPoints(straps!)
        let worst = 0
        let at = ''
        restOf(straps!).forEach((p, i) => {
          const off = Math.abs(nearest(strapNow[i], coatNow) - nearest(p, coatRest))
          if (off > worst) [worst, at] = [off, p.toArray().map((v) => v.toFixed(3)).join(',')]
        })
        if (process.env.STRAP_REPORT) console.log(jacket, label, worst.toFixed(4), at)
        // Within a few centimetres where the shoulder blends into the arm (most in a hunched grab); the box straps
        // these replace sat 5-10 cm off (or inside) the jacket in a tuck.
        expect(worst, `${jacket} ${label}`).toBeLessThan(0.04)
      }
    })
  }

  it('are hidden without a pack and in first person', () => {
    const view = posed('shell', 'Cruising')
    const straps = () => {
      let found: THREE.Object3D | undefined
      view.object.traverse((o) => (o.name === 'pack-straps' ? (found = o) : undefined))
      return found
    }
    expect(straps()?.visible).toBe(true)
    view.setColours({ ...DEFAULT_OUTFIT, skiGraphic: 'solid', jacketStyle: 'shell', backpack: false })
    expect(straps()?.visible).toBe(false)
  })
})

describe('hoodie drawstrings', () => {
  // Stu (2026-11-29, snowboard on the title screen): the strings still stood off the chest.
  // rider.glb models them 7 cm in front of the collar; the game seats them back on it.
  for (const label of ['Cruising', 'Tuck', 'Carve left', 'Standing']) {
    it(`lie on the hoodie when ${label.toLowerCase()}`, () => {
      const view = posed('hoodie', label)
      let coat: THREE.SkinnedMesh | undefined
      view.object.traverse((o) => (o.name === 'jacket_hoodie' ? (coat = o as THREE.SkinnedMesh) : undefined))
      const names = coat!.skeleton.bones.map((bone) => bone.name)
      const si = coat!.geometry.getAttribute('skinIndex')
      const sw = coat!.geometry.getAttribute('skinWeight')
      const onCord = (j: number) => [0, 1, 2, 3].some((k) => names[si.getComponent(j, k)]?.startsWith('cord_') && sw.getComponent(j, k) > 0.5)
      const now = skinnedPoints(coat!)
      const cord = now.filter((_, j) => onCord(j))
      expect(cord.length).toBeGreaterThan(10)
      // Distance from each cord vertex to the posed jacket surface (triangles without cord vertices).
      const index = coat!.geometry.getIndex()!
      const tris: THREE.Triangle[] = []
      for (let t = 0; t < index.count; t += 3) {
        const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]
        if (onCord(a) || onCord(b) || onCord(c)) continue
        tris.push(new THREE.Triangle(now[a], now[b], now[c]))
      }
      const closest = new THREE.Vector3()
      let worst = 0
      for (const p of cord) {
        let near = Infinity
        for (const tri of tris) near = Math.min(near, tri.closestPointToPoint(p, closest).distanceTo(p))
        worst = Math.max(worst, near)
      }
      // Measured to the far side of the cord (12 mm across) and its bead (22 mm across), so
      // up to 2.5 cm is lying on the jacket; a deep tuck pulls the jacket in 1.6 cm under the bead.
      // Before the fix the strings stood 7-9 cm off the collar.
      expect(worst, label).toBeLessThan(label === 'Tuck' ? 0.045 : 0.032)
    })
  }
})
