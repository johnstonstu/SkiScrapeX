import * as THREE from 'three'
import type { Tree } from '../../world/forest'

// Each desktop chunk spans 192 m. Thirds let the camera skip stands behind
// the rider without splitting every species into dozens of tiny draws.
const CELL = 64
const SPLIT_TRIANGLES = 16_000
const MIN_CELL_TRIANGLES = 2_000

/** Keep scattered trees together, split dense stands only. No thinning or LOD changes. */
function stands(trees: Tree[], triangles: number, spatial: boolean): Tree[][] {
  if (!trees.length) return []
  if (!spatial || trees.length * triangles < SPLIT_TRIANGLES) return [trees]
  const cells = new Map<number, Tree[]>()
  for (const tree of trees) {
    const key = Math.floor(tree.x / CELL) * 65536 + Math.floor(tree.z / CELL)
    const cell = cells.get(key)
    if (cell) cell.push(tree)
    else cells.set(key, [tree])
  }
  const dense: Tree[][] = [], sparse: Tree[] = []
  for (const cell of cells.values()) {
    if (cell.length * triangles < MIN_CELL_TRIANGLES) sparse.push(...cell)
    else dense.push(cell)
  }
  if (sparse.length) dense.push(sparse)
  // Reuse the largest buffers for the largest stands as the near ring moves.
  return dense.sort((a, b) => b.length - a.length)
}

/** One reusable pool per species. Bounds are rebuilt on ring changes, never per frame.
 * Three tests them separately for the camera and the sun, so an offscreen tree
 * still throws a shadow onto a visible slope. */
export function nearTreePool(group: THREE.Group, shape: THREE.BufferGeometry, material: THREE.Material,
  spatial: boolean, matrixOf: (tree: Tree) => THREE.Matrix4) {
  const meshes: THREE.InstancedMesh[] = []
  // The planted forest is immutable. Reuse a stand across chunk transitions
  // only when its complete membership and instance order are unchanged.
  const members = new Map<THREE.InstancedMesh, Tree[]>()
  const color = new THREE.Color()
  const triangles = shape.getAttribute('position').count / 3
  function reserve(old: THREE.InstancedMesh | undefined, count: number) {
    if (old && old.instanceMatrix.count >= count) return old
    if (old) {
      group.remove(old)
      members.delete(old)
      old.dispose()
    }
    const mesh = new THREE.InstancedMesh(shape, material, Math.ceil(count * 1.4))
    mesh.castShadow = true
    mesh.frustumCulled = spatial
    group.add(mesh)
    return mesh
  }

  return {
    fill(trees: Tree[]) {
      const sets = stands(trees, triangles, spatial)
      const previous = new Map<Tree, THREE.InstancedMesh>()
      for (const [mesh, membersOfMesh] of members) previous.set(membersOfMesh[0], mesh)
      const retained = sets.map(set => {
        const mesh = previous.get(set[0])
        const old = mesh && members.get(mesh)
        if (old && old.length === set.length && set.every((tree, i) => tree === old[i])) return mesh
      })
      const free = meshes.filter(mesh => !retained.includes(mesh))
      free.sort((a, b) => b.instanceMatrix.count - a.instanceMatrix.count)
      let next = 0
      meshes.length = 0
      sets.forEach((set, index) => {
        const mesh = retained[index] ?? reserve(free[next++], set.length)
        meshes.push(mesh)
        if (retained[index]) return
        members.set(mesh, set)
        mesh.count = set.length
        mesh.visible = true
        set.forEach((tree, i) => {
          mesh.setMatrixAt(i, matrixOf(tree))
          mesh.setColorAt(i, color.setScalar(tree.tone))
        })
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
        if (spatial) mesh.computeBoundingSphere()
      })
      for (const mesh of free.slice(next)) {
        members.delete(mesh)
        mesh.visible = false
        mesh.count = 0
        meshes.push(mesh)
      }
    },
    dispose() {
      members.clear()
      for (const mesh of meshes) {
        group.remove(mesh)
        mesh.dispose()
      }
    },
  }
}
