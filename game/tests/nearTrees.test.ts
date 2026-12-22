import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { nearTreePool } from '../src/render/scenery/nearTrees'
import { treeShapes } from '../src/render/scenery/treeShapes'
import type { Tree } from '../src/world/forest'

function stand(z: number, count = 48): Tree[] {
  return Array.from({ length: count }, (_, i) => ({
    x: 10 + i % 8, y: 0, z: z + Math.floor(i / 8), height: 11, rotation: 0, species: 0, tone: 0.8,
  }))
}

function forest(spatial: boolean) {
  const group = new THREE.Group()
  const shapes = treeShapes()
  const material = new THREE.MeshLambertMaterial()
  const pool = nearTreePool(group, shapes[0], material, spatial, tree =>
    new THREE.Matrix4().makeScale(11, 11, 11).setPosition(tree.x, tree.y, tree.z))
  return {
    pool, group,
    visible: () => group.children.filter(m => m.visible) as THREE.InstancedMesh[],
    dispose() {
      pool.dispose()
      shapes.forEach(g => g.dispose())
      material.dispose()
    },
  }
}

function frustum(camera: THREE.Camera) {
  camera.updateMatrixWorld()
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
}

describe('near forest rendering', () => {
  it('culls behind the camera independently of shadow casters and restores the view on a turn', () => {
    const view = forest(true)
    try {
      view.pool.fill([...stand(-100), ...stand(100)])
      const trees = view.visible()
      expect(trees).toHaveLength(2)
      const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200)
      const sun = new THREE.OrthographicCamera(-150, 150, 150, -150, 1, 300)
      sun.position.set(0, 100, 0)
      sun.lookAt(0, 0, 0)
      const light = frustum(sun)
      expect(trees.every(m => m.castShadow && light.intersectsObject(m))).toBe(true)
      for (const sign of [-1, 1]) {
        camera.lookAt(0, 0, sign)
        const sight = frustum(camera)
        const drawn = trees.filter(m => sight.intersectsObject(m))
        expect(drawn).toHaveLength(1)
        expect(drawn[0].count).toBe(48)
        expect(Math.sign(drawn[0].boundingSphere!.center.z)).toBe(sign)
      }
    } finally {
      view.dispose()
    }
    expect(view.group.children).toHaveLength(0)
  })

  it('keeps unchanged buffers and refits reused bounds across growth, departure and return', () => {
    const view = forest(true)
    try {
      const a = stand(-100), b = stand(100), c = stand(200, 54)
      view.pool.fill([...a, ...b])
      const fixed = view.visible().find(m => m.boundingSphere!.center.z < 0)!
      const version = fixed.instanceMatrix.version
      view.pool.fill([...c, ...a, ...b])
      expect(view.visible()).toContain(fixed)
      expect(fixed.instanceMatrix.version).toBe(version)
      view.pool.fill([...c, ...a])
      expect(view.visible().map(m => m.count).sort()).toEqual([48, 54])
      expect(fixed.instanceMatrix.version).toBe(version)
      for (let i = 0; i < 8; i++) {
        view.pool.fill([])
        expect(view.visible()).toHaveLength(0)
        view.pool.fill([...a, ...b])
        expect(view.group.children).toHaveLength(3)
        const positions: number[] = []
        for (const mesh of view.visible()) {
          const matrix = new THREE.Matrix4()
          for (let j = 0; j < mesh.count; j++) {
            mesh.getMatrixAt(j, matrix)
            const base = new THREE.Vector3().setFromMatrixPosition(matrix)
            positions.push(base.z)
            expect(mesh.boundingSphere!.containsPoint(base)).toBe(true)
          }
        }
        expect(positions.sort()).toEqual([...a, ...b].map(t => t.z).sort())
      }
    } finally {
      view.dispose()
    }
  })

  it('keeps a single batch when spatial splitting is off', () => {
    const view = forest(false)
    try {
      view.pool.fill([...stand(-100), ...stand(100)])
      expect(view.visible()).toHaveLength(1)
      expect(view.visible()[0].count).toBe(96)
    } finally {
      view.dispose()
    }
  })
})
