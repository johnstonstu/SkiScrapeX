import * as THREE from 'three'
import type { Slope } from '../../sim'
import { fbm } from '../../world/apron'
import { compactTreeShapes, distantTree } from './treeShapes'

/** The practice line is on a synthetic slope. All relief is outside its bounds. */
export function practiceValley(slope: Slope, compact: boolean) {
  const group = new THREE.Group()
  group.name = 'Practice valley'
  const x = slope.originX + slope.width / 2
  const z = slope.originZ + slope.depth / 2
  const mountains = mountainBowl(Math.hypot(slope.depth, slope.width) / 2, compact)
  mountains.position.set(x, slope.sampleTerrain(x, z)!.height, z)
  group.add(mountains)
  const [spruce, fir] = compactTreeShapes()
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x192b34 })
  const trees = [spruce, fir, distantTree(3, true)]
  const stands: THREE.Matrix4[][] = [[], [], []]
  let seed = 21
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  // Staggered groves leave long, open sightlines across the park.
  for (let offset = 0; offset < slope.depth; offset += 8) {
    for (const side of [-1, 1]) {
      const grove = fbm(offset / 120, side * 4)
      const edge = 27 + 32 * grove
      for (let k = 0; k < 4; k++) {
        const near = k === 0 && grove > 0.28
        const tx = x + side * (near ? edge + random() * 14 : edge + 25 + random() * 95)
        const tz = slope.originZ + offset + random() * 8
        const ground = slope.sampleTerrain(tx, tz)
        if (!ground) continue
        const height = (near ? 6 : 10) + random() * 10
        const matrix = new THREE.Matrix4().makeRotationY(random() * Math.PI * 2)
        matrix.scale(new THREE.Vector3(height, height, height))
        matrix.setPosition(tx, ground.height - 0.22, tz)
        stands[near ? (random() < 0.58 ? 0 : 1) : 2].push(matrix)
      }
    }
  }
  stands.forEach((instances, i) => {
    const stand = new THREE.InstancedMesh(trees[i], material, instances.length)
    instances.forEach((matrix, j) => stand.setMatrixAt(j, matrix))
    stand.castShadow = i < 2
    group.add(stand)
  })
  return group
}

/** Three receding ridgelines with eroded spurs. One indexed mesh and one draw. */
function mountainBowl(inner: number, compact: boolean) {
  const cols = compact ? 280 : 480
  const rows = compact ? 12 : 18
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const levels = [
    { width: 1150, rise: 260, rock: '#6a8aa0', snow: '#c1d2dd' },
    { width: 1450, rise: 565, rock: '#8a9fb8', snow: '#e7f0f6' },
    { width: 1850, rise: 980, rock: '#9babbb', snow: '#f9fbff' },
  ]
  for (const level of levels) {
    const start = positions.length / 3
    const color = new THREE.Color(), rock = new THREE.Color(level.rock), snow = new THREE.Color(level.snow)
    for (let j = 0; j <= rows; j++) {
      const u = j / rows
      for (let i = 0; i < cols; i++) {
        const angle = i / cols * Math.PI * 2
        const x = Math.sin(angle), z = Math.cos(angle)
        const k = level.width / 400
        const spine = fbm(x * k + 13, z * k - 7)
        const folds = 1 - Math.abs(2 * fbm(x * 11 + u * 0.8, z * 11 - k + u) - 1)
        const detail = fbm(x * 48 + u, z * 48 + k - u * 2)
        const radius = inner + u * level.width * (0.72 + 0.3 * spine)
        const pass = 0.27 * Math.exp(-((x - 0.12) ** 2) * 18)
        const rise = level.rise * (0.36 + spine + 0.34 * folds + 0.16 * detail - pass)
        const y = -430 + u * (rise + 100) - (1 - u) * 80 * z
        positions.push(radius * x, y, radius * z)
        const snowCover = THREE.MathUtils.smoothstep(y / level.rise + detail * 0.62 - folds * 0.18, 0.02, 0.52)
        color.copy(rock).lerp(snow, snowCover).multiplyScalar(0.76 + 0.32 * detail)
        colors.push(color.r, color.g, color.b)
        if (j === rows) continue
        const a = start + j * cols + i, b = start + j * cols + (i + 1) % cols
        indices.push(a, a + cols, b, b, a + cols, b + cols)
      }
    }
    inner += level.width
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3f566d, flatShading: true }))
}
