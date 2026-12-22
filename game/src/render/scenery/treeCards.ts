/**
 * Forest card trial: painted tree cut-outs from the asset library
 * (forest-and-lift-04: spruce-heavy, ridge-fir, aspen-clump, pine-snags;
 * packed into one atlas by tools/assets/game_textures.py) drawn as two crossed,
 * alpha-tested quads in place of the low-poly near trees, on one short stretch
 * beside the Quickdraw. Trees keep their planted position, height, rotation
 * and collision; only how the near ones are drawn changes. Stand-ins past the
 * near ring are the usual cones.
 */
import * as THREE from 'three'
import { Species, type Tree } from '../../world/forest'
import { applyTextureBudget } from '../textureBudget'

export const TREE_CARD_ATLAS = 'textures/trees/cards.webp'
/** Share of the painted colour that shows unlit (see cardMaterial). */
export const CARD_GLOW = 0.35

/** UV rectangles in the atlas (v up from the bottom) and each cut-out's width over height. */
export const TREE_CARDS = [
  { name: 'spruce-heavy', u0: 0.0117, u1: 0.2376, v1: 1.0, aspect: 0.452 },
  { name: 'ridge-fir', u0: 0.25, u1: 0.5, v1: 0.2448, aspect: 2.043 },
  { name: 'aspen-clump', u0: 0.5, u1: 0.75, v1: 0.8841, aspect: 0.566 },
  { name: 'pine-snags', u0: 0.75, u1: 1.0, v1: 0.8047, aspect: 0.621 },
] as const
export const CARD = { spruce: 0, ridgeFir: 1, aspen: 2, snag: 3 } as const

/** Where the trial draws cards: a circle on the map, metres. */
export interface CardZone {
  x: number
  z: number
  radius: number
}

/** The trial stretch: this far either side of the point, around this elevation (m above sea level). */
export const TRIAL = { radius: 150, elevation: 1900, blend: 0.4 } as const

/** A stable 0..1 roll per tree, independent of the aspen pick. */
function edgeRoll(tree: Tree): number {
  const v = Math.sin(tree.rotation * 78.233 + tree.x * 0.013) * 43758.5453
  return v - Math.floor(v)
}

/**
 * The trial stretch beside a lift: centred on the lift line where it crosses
 * TRIAL.elevation (mixed spruce, fir, pine, snags and the first krummholz), or
 * null when the lift never reaches it. `elevationAt` is metres above sea level.
 */
export function trialZone(line: readonly (readonly [number, number])[], elevationAt: (x: number, z: number) => number): CardZone | null {
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 10))
    let previous = elevationAt(ax, az)
    for (let k = 1; k <= steps; k++) {
      const t = k / steps
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t
      const e = elevationAt(x, z)
      if (Number.isFinite(e) && Number.isFinite(previous) && (previous - TRIAL.elevation) * (e - TRIAL.elevation) <= 0) {
        return { x, z, radius: TRIAL.radius }
      }
      previous = e
    }
  }
  return null
}

/**
 * The card a tree in the zone wears, or -1 to keep its mesh. Spruce and fir
 * become the snow-loaded spruce; krummholz the wind-bent ridge fir; snags the
 * dead pine; about a third of the lodgepole pines become aspen clumps, so the
 * stretch's silhouettes vary. Snow ghosts keep their rime-pillar mesh.
 */
export function cardFor(tree: Tree, zone: CardZone | null): number {
  if (!zone) return -1
  const reach = Math.hypot(tree.x - zone.x, tree.z - zone.z) / zone.radius
  if (reach > 1) return -1
  // The outer part of the stretch blends into the mesh forest: fewer cards toward the edge,
  // picked per tree so the boundary is a scatter, not a line.
  if (reach > 1 - TRIAL.blend && edgeRoll(tree) > (1 - reach) / TRIAL.blend) return -1
  switch (tree.species) {
    case Species.Spruce:
    case Species.Fir:
      return CARD.spruce
    case Species.Krummholz:
      return CARD.ridgeFir
    case Species.Snag:
      return CARD.snag
    case Species.Pine:
      // A stable pick from the tree's own rotation (random per tree, fixed per seed).
      return Math.abs(Math.sin(tree.rotation * 12.9898)) < 0.35 ? CARD.aspen : -1
    default:
      return -1
  }
}

/** Two crossed quads, unit height, base at y = 0, `aspect` wide; normals up so both faces light alike. */
export function cardGeometry(card: (typeof TREE_CARDS)[number]): THREE.BufferGeometry {
  const half = card.aspect / 2
  const positions: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const base = positions.length / 3
    for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      positions.push(dx * half * s, y, dz * half * s)
      uvs.push(s < 0 ? card.u0 : card.u1, y * card.v1)
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(8).fill([0, 1, 0]).flat(), 3))
  geometry.setIndex(index)
  return geometry
}

/**
 * The shared card material: alpha-tested cut-outs. `onReady` runs once the
 * atlas has loaded; until then (or if it fails) the stretch keeps its mesh trees.
 */
export function cardMaterial(onReady: () => void) {
  // Alpha to coverage softens the cut-out edges with MSAA and keeps thin branches from
  // popping on and off as they shrink to under a pixel.
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true })
  // The cut-outs are painted for a flat, overcast light: in the game's sun and sky they come
  // out darker than the mesh forest beside them. Some of the painting shows unlit.
  material.emissive.setScalar(CARD_GLOW)
  const atlasReady = new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}${TREE_CARD_ATLAS}`)
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace
      applyTextureBudget(texture)
      material.map = texture
      material.emissiveMap = texture
      material.needsUpdate = true
      onReady()
    })
    .catch((error: unknown) => console.warn(`Tree cards ${TREE_CARD_ATLAS} failed to load; the trial stretch keeps its mesh trees.`, error))
  return Object.assign(material, { atlasReady })
}
