import * as THREE from 'three'
import { orientedBox, type Building } from '../../world/buildings'
import { offsetRing, outwardNormal, ringArea, STOREY, styleFor, terraceUnits, WINDOWS, type BuildingStyle } from '../../world/buildingStyle'
import { HERO_BUILDINGS } from '../../world/corrections'
import { makeRandom } from '../../world/forest'
import type { Point2 } from '../../world/resort'
import type { Deck } from '../../world/village'
import { PUBLIC_BUILDING, propRing, type VillageProp } from '../../world/villageProps'
import { addDoorLamp, addProp, addStringLights } from './buildingProps'
import { patchBuildingMaterial } from './buildingShader'
import { chimneyDrift } from './chimneyDrift'
import { PLAIN, Shell, v3, type Attr4, type V3 } from './buildingShell'
import { placeAsset, type AssetSet } from './sceneryAssets'

// Village tones from the aerial photo: timber browns, barn red, grey board, tan stucco,
// and the ochre and cream of the base-area lodges on the 2023 trail map.
const WALLS = ['#8a6243', '#6b4a33', '#7a8088', '#8c3b2b', '#c2a684', '#5f4636', '#b08a52', '#cdbd97'].map((c) => new THREE.Color(c))
const SNOW = new THREE.Color('#eef3f7')
const SNOW_SHADE = new THREE.Color('#dfe7ee')
const ICE = new THREE.Color('#d2e6f2')
const TRIM = new THREE.Color('#3b2e26')
const SOFFIT = new THREE.Color('#4d3c2f')
const STONE = new THREE.Color('#8a837a')
const CAP = new THREE.Color('#2f2b28')
const RAIL = new THREE.Color('#3a2c22')
const WOOD = new THREE.Color('#5a4332')
/** Eave snow lip past the wall line, metres. */
export const ROOF_OVERHANG = 0.9
/** Flat-roof snow slab thickness above the eaves, metres. */
export const ROOF_SNOW_DEPTH = 0.55
/** Roof slab, rafters plus the snow load on them, metres. */
const ROOF_THICK = 0.42
/** Dressed (near) meshes inside this distance of a cluster's footprints, metres. */
const NEAR_LOD = 260
/** Cluster cells: each cell is one near and one far mesh, so detail follows the camera. */
const CLUSTER = 320

export type BuildingDetail = 'full' | 'mid' | 'lite'

export interface BuildingViewOptions {
  /** Low ('lite') drops icicles, balcony railings, benches and café lights; Medium ('mid') halves the icicles. */
  detail?: BuildingDetail
  /** Ground for snow banks, doors and plinths; flat at each building's base without it. */
  heightAt?: (x: number, z: number) => number
  /** Decks the village view draws: no snow bank against those walls. */
  decks?: Deck[]
  /** Racks, tables, woodpiles and the like (world/villageProps.ts), drawn with their building. */
  props?: VillageProp[]
}

export function isHeroBuilding(name: string | null | undefined): boolean {
  return Boolean(name && HERO_BUILDINGS.has(name))
}

/** Hero buildings modelled in Blender (buildings.glb), by OSM name. */
const MODELLED: Record<string, string> = { 'Gunbarrel Saloon': 'gunbarrel', 'Apex Mountain Inn': 'apex_inn' }

/**
 * Buildings in clusters, each with a dressed mesh drawn within NEAR_LOD of
 * it, over one plain mesh of every shell whose shader leaves out the clusters
 * drawn dressed: one draw call for the plain village plus one per dressed
 * cluster in view. Walls carry their
 * cladding, windows and doors in the shader (buildingShader.ts); the dressed
 * mesh adds roof slabs with soffits and fascia, snow lips, icicles, chimneys,
 * dormers, balconies, door canopies and lamps, café lights, snow banked
 * against the walls, and the props by each building (buildingProps.ts).
 * Collision stays on the world index. With `models`, hero buildings are the
 * hand-built ones instead of shells: each model's origin is its footprint
 * centroid on the lowest ground under it (tools/blender/build_buildings.py).
 */
export function createBuildingView(buildings: Building[], models: AssetSet | null = null, options: BuildingViewOptions = {}) {
  const group = new THREE.Group()
  group.name = 'buildings'
  const placed: THREE.Object3D[] = []
  const shells = buildings.filter((building) => {
    const asset = building.name ? MODELLED[building.name] : undefined
    const model = asset && models ? placeAsset(models, asset) : null
    if (!model) return true
    const [x, z] = centroid(building.ring)
    // `base` is 0.6 m below the lowest ground under the footprint.
    model.position.set(x, building.base + 0.6, z)
    model.name = asset!
    placed.push(model)
    return false
  })
  const detail = options.detail ?? 'full'
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  patchBuildingMaterial(material, detail === 'lite')
  const decks = deckEdges(shells, options.decks ?? [])

  // Cells of buildings and the props beside them (hero models' props too: they have no shell).
  const cells = new Map<string, { shells: Building[]; props: { prop: VillageProp; owner: Building }[] }>()
  const cellAt = (building: Building) => {
    const [x, z] = centroid(building.ring)
    const key = `${Math.floor(x / CLUSTER)},${Math.floor(z / CLUSTER)}`
    let cell = cells.get(key)
    if (!cell) cells.set(key, (cell = { shells: [], props: [] }))
    return cell
  }
  for (const building of shells) cellAt(building).shells.push(building)
  const byId = new Map(buildings.map((b) => [b.id, b]))
  for (const prop of options.props ?? []) {
    const owner = byId.get(prop.building)
    // Benches are the first thing Low drops.
    if (owner && !(detail === 'lite' && prop.kind === 'bench')) cellAt(owner).props.push({ prop, owner })
  }
  const geometries: THREE.BufferGeometry[] = []
  const vents: V3[] = []
  let nearTriangles = 0
  const list = [...cells.values()]
  const clusters = list.map(({ shells: inCell, props }, index) => {
    const geometry = buildMesh(inCell, true, detail, options.heightAt, decks, props, vents)
    geometries.push(geometry)
    nearTriangles += (geometry.index?.count ?? 0) / 3
    const near = new THREE.Mesh(geometry, material)
    near.name = `buildings-near-${index}`
    near.castShadow = true
    near.receiveShadow = true
    near.visible = false
    group.add(near)
    const xs = [...inCell.flatMap((b) => b.ring.map((p) => p[0])), ...props.map(({ prop }) => prop.x)]
    const zs = [...inCell.flatMap((b) => b.ring.map((p) => p[1])), ...props.map(({ prop }) => prop.z)]
    return { near, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
  })
  // Every shell plain, in one mesh and one draw call: its shader drops the clusters drawn
  // dressed nearby (flags in `hide`), so the rest of the village never costs more draws.
  const hide = new Float32Array(Math.max(1, Math.ceil(list.length / 4)) * 4)
  const farMaterial = new THREE.MeshLambertMaterial({ vertexColors: true })
  patchBuildingMaterial(farMaterial, detail === 'lite', hide)
  const farGeometry = buildFar(list.map((cell) => cell.shells), detail, options.heightAt, decks)
  geometries.push(farGeometry)
  const far = new THREE.Mesh(farGeometry, farMaterial)
  far.name = 'buildings-far'
  far.castShadow = true
  far.receiveShadow = true
  if (farGeometry.index?.count) group.add(far)
  if (placed.length) group.add(...placed)
  const drift = chimneyDrift(vents, detail === 'lite')
  if (drift) group.add(drift.mesh)

  return {
    object: group,
    /** Dressed-mesh triangles over every cluster, for budgets and tests. */
    nearTriangles,
    clusters: clusters.length,
    /** Which clusters are dressed right now (1) and so left out of the plain mesh. */
    hidden: hide,
    update(camera: { x: number; z: number }) {
      drift?.update(camera)
      clusters.forEach((cluster, i) => {
        const dx = Math.max(cluster.minX - camera.x, 0, camera.x - cluster.maxX)
        const dz = Math.max(cluster.minZ - camera.z, 0, camera.z - cluster.maxZ)
        cluster.near.visible = dx * dx + dz * dz < NEAR_LOD * NEAR_LOD
        hide[i] = cluster.near.visible ? 1 : 0
      })
    },
    dispose() {
      drift?.dispose()
      for (const geometry of geometries) geometry.dispose()
      material.dispose()
      farMaterial.dispose()
    },
  }
}

/** The plain shells of every cluster in one geometry, each vertex tagged with its cluster (`aCluster`). */
function buildFar(
  cells: Building[][],
  detail: BuildingDetail,
  heightAt: ((x: number, z: number) => number) | undefined,
  decks: Map<string, Set<number>>,
): THREE.BufferGeometry {
  const shell = new Shell()
  const tags: number[] = []
  cells.forEach((inCell, index) => {
    for (const building of inCell) addBuilding(shell, building, styleFor(building), false, detail, heightAt, decks.get(building.id) ?? null)
    while (tags.length < shell.positions.length / 3) tags.push(index)
  })
  const geometry = shell.geometry()
  geometry.setAttribute('aCluster', new THREE.Float32BufferAttribute(tags, 1))
  return geometry
}

function centroid(ring: Point2[]): Point2 {
  let x = 0
  let z = 0
  for (const [px, pz] of ring) {
    x += px
    z += pz
  }
  return [x / ring.length, z / ring.length]
}

/** Which wall of which building has a deck on it (the deck's inner edge lies along the wall). */
function deckEdges(buildings: Building[], decks: Deck[]): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>()
  for (const deck of decks) {
    const [a, b] = deck.corners
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2
    for (const building of buildings) {
      const ring = building.ring
      for (let i = 0; i < ring.length; i++) {
        const [px, pz] = ring[i]
        const [qx, qz] = ring[(i + 1) % ring.length]
        const ex = qx - px, ez = qz - pz
        const len2 = ex * ex + ez * ez
        if (len2 < 1) continue
        const t = ((mx - px) * ex + (mz - pz) * ez) / len2
        if (t < 0 || t > 1) continue
        const d = Math.abs((mx - px) * ez - (mz - pz) * ex) / Math.sqrt(len2)
        if (d < 0.2) {
          const set = out.get(building.id) ?? new Set<number>()
          set.add(i)
          out.set(building.id, set)
        }
      }
    }
  }
  return out
}

function buildMesh(
  buildings: Building[],
  dressed: boolean,
  detail: BuildingDetail,
  heightAt: ((x: number, z: number) => number) | undefined,
  decks: Map<string, Set<number>>,
  props: { prop: VillageProp; owner: Building }[],
  vents: V3[],
): THREE.BufferGeometry {
  const shell = new Shell()
  for (const building of buildings) addBuilding(shell, building, styleFor(building), dressed, detail, heightAt, decks.get(building.id) ?? null)
  for (const { prop, owner } of props) addProp(shell, prop, propGround(prop, heightAt, owner.base + 0.6))
  vents.push(...shell.vents)
  return shell.geometry()
}

/** Where a prop stands: between its centre's ground and its lowest corner's, a little sunk. */
function propGround(prop: VillageProp, heightAt: ((x: number, z: number) => number) | undefined, fallback: number): number {
  const centre = heightAt?.(prop.x, prop.z)
  if (!heightAt || !Number.isFinite(centre)) return fallback
  let low = centre as number
  for (const [x, z] of propRing(prop)) {
    const h = heightAt(x, z)
    if (Number.isFinite(h)) low = Math.min(low, h)
  }
  return ((centre as number) + low) / 2 - 0.05
}

function wallColour(building: Building): THREE.Color {
  if (building.wall) return new THREE.Color(building.wall)
  return WALLS[building.palette % WALLS.length].clone().multiplyScalar(0.9 + (building.palette % 3) * 0.05)
}

function addBuilding(
  shell: Shell,
  building: Building,
  style: BuildingStyle,
  dressed: boolean,
  detail: BuildingDetail,
  heightAt: ((x: number, z: number) => number) | undefined,
  deckWalls: Set<number> | null,
) {
  const { ring, base, eaves } = building
  const n = ring.length
  const wall = wallColour(building)
  const random = makeRandom(Math.floor(style.seed * 2 ** 31) + 17)
  const ground = (x: number, z: number) => {
    const h = heightAt?.(x, z)
    return Number.isFinite(h) ? (h as number) : base + 0.6
  }
  const top = eaves - base
  const cornerGround = ring.map(([x, z]) => Math.max(0, ground(x, z) - base))
  const floor0 = Math.max(...cornerGround)
  const sidingCode = style.siding + (style.twoTone ? 4 : 0)
  const door = building.door ?? null
  const doorPoint = door ? pointOnEdge(ring, door.edge, door.at) : null
  const doorV = doorPoint ? Math.max(0, ground(doorPoint[0], doorPoint[1]) - base) + 0.04 : 0
  const build: Attr4 = [style.seed, floor0, doorV, top]
  const terrace = building.type === 'terrace'

  // ---- Walls: each edge in panels of at most 9 m, so the plinth and snow follow the ground ----
  const doors: { x: number; z: number; nx: number; nz: number; edge: number; at: number; width: number }[] = []
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % n]
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 1e-3) continue
    const [nx, nz] = outwardNormal(ring, i)
    const out = v3(nx, 0, nz)
    const isDoorWall = door?.edge === i
    // Townhouse rows: one panel and one door per unit on the street wall.
    const units = isDoorWall && terrace ? terraceUnits(length) : 0
    const cuts: { from: number; to: number; doorU: number }[] = []
    if (units > 1) {
      for (let k = 0; k < units; k++) {
        const from = (length * k) / units, to = (length * (k + 1)) / units
        const doorU = from + (to - from) * (k % 2 === 0 ? 0.28 : 0.72)
        cuts.push({ from, to, doorU })
      }
    } else {
      const pieces = Math.max(1, Math.ceil(length / 9))
      for (let k = 0; k < pieces; k++) cuts.push({ from: (length * k) / pieces, to: (length * (k + 1)) / pieces, doorU: isDoorWall ? door!.at : -1 })
    }
    const face: Attr4 = [1, sidingCode, style.windows, -1]
    for (const cut of cuts) {
      const p0: Point2 = [ax + ((bx - ax) * cut.from) / length, az + ((bz - az) * cut.from) / length]
      const p1: Point2 = [ax + ((bx - ax) * cut.to) / length, az + ((bz - az) * cut.to) / length]
      const g0 = Math.max(0, ground(p0[0], p0[1]) - base)
      const g1 = Math.max(0, ground(p1[0], p1[1]) - base)
      const attr = { face: [face[0], face[1], face[2], cut.doorU] as Attr4, build }
      shell.poly(
        [v3(p0[0], base, p0[1]), v3(p1[0], base, p1[1]), v3(p1[0], eaves, p1[1]), v3(p0[0], eaves, p0[1])],
        wall,
        out,
        attr,
        [
          [cut.from, 0, length, g0],
          [cut.to, 0, length, g1],
          [cut.to, top, length, g1],
          [cut.from, top, length, g0],
        ],
      )
      if (cut.doorU >= 0 && (units > 1 || cut.doorU >= cut.from && cut.doorU <= cut.to)) {
        if (units > 1 || doors.length === 0) {
          const x = ax + ((bx - ax) * cut.doorU) / length
          const z = az + ((bz - az) * cut.doorU) / length
          doors.push({ x, z, nx, nz, edge: i, at: cut.doorU, width: style.windows === WINDOWS.shop ? 2.6 : 1.7 })
        }
      }
    }
  }

  // ---- Roof ----
  const eaveLines: { a: V3; b: V3; out: V3 }[] = []
  const pitchSlope = building.roof ? building.roof.rise / Math.max(building.roof.halfWidth, 1e-3) : 0
  if (building.roof) {
    addGableRoof(shell, building, style, wall, sidingCode, dressed, eaveLines, random)
  } else if (!addHipRoof(shell, building, style, dressed, eaveLines, random)) {
    addFlatRoof(shell, building, dressed)
  }

  if (!dressed) return

  // ---- Icicles along the eaves ----
  const icicleRate = detail === 'lite' ? 0 : style.icicles * (detail === 'mid' ? 0.5 : 1)
  if (icicleRate > 0) for (const line of eaveLines) addIcicles(shell, line.a, line.b, line.out, icicleRate, random)

  // ---- Door lamps and canopies ----
  for (const d of doors) {
    const side = d.at > 1.2 ? -1 : 1
    const lampX = d.x + -d.nz * side * (d.width / 2 + 0.3)
    const lampZ = d.z + d.nx * side * (d.width / 2 + 0.3)
    addDoorLamp(shell, lampX, lampZ, d.nx, d.nz, base + doorV + (style.windows === WINDOWS.garage ? 3.9 : 1.95))
    if (style.windows === WINDOWS.garage) continue
    const along: Point2 = [-d.nz, d.nx]
    const y = base + doorV + 2.32
    const depth = style.windows === WINDOWS.shop ? 1.6 : 1.15
    const half = d.width / 2
    const wallPoint = (s: number, o: number, dy: number) => v3(d.x + along[0] * s + d.nx * o, y + dy, d.z + along[1] * s + d.nz * o)
    // Shed roof sloping out from the wall: snow on top, boards underneath.
    const a = wallPoint(-half, 0.02, 0.32), b = wallPoint(half, 0.02, 0.32)
    const c = wallPoint(half, depth, 0.05), e = wallPoint(-half, depth, 0.05)
    const up = (p: V3, h: number) => v3(p.x, p.y + h, p.z)
    shell.poly([up(a, 0.16), up(b, 0.16), up(c, 0.16), up(e, 0.16)], SNOW, v3(0, 1, 0))
    shell.poly([a, b, c, e], SOFFIT, v3(0, -1, 0))
    shell.poly([e, c, up(c, 0.16), up(e, 0.16)], TRIM, v3(d.nx, 0, d.nz))
    shell.poly([a, e, up(e, 0.16), up(a, 0.16)], TRIM, v3(-along[0], 0, -along[1]))
    shell.poly([b, c, up(c, 0.16), up(b, 0.16)], TRIM, v3(along[0], 0, along[1]))
  }

  // ---- Café lights along the door wall of public buildings ----
  if (detail !== 'lite' && door && building.name && PUBLIC_BUILDING.test(building.name)) {
    const [ax, az] = ring[door.edge]
    const [bx, bz] = ring[(door.edge + 1) % n]
    const length = Math.hypot(bx - ax, bz - az)
    const [nx, nz] = outwardNormal(ring, door.edge)
    const inset = Math.min(0.6, length * 0.1)
    const ux = (bx - ax) / length, uz = (bz - az) / length
    const y = eaves - 0.18
    addStringLights(shell, v3(ax + ux * inset, y, az + uz * inset), v3(bx - ux * inset, y, bz - uz * inset), nx, nz)
  }

  // ---- Balconies on lodges and townhouse rows ----
  if (style.balconies) addBalconies(shell, building, floor0, ground, door, deckWalls, detail)

  // ---- Snow banked against the walls (less under decks and at doors) ----
  addSnowBank(shell, building, ground, deckWalls, doors, pitchSlope)
}

function pointOnEdge(ring: Point2[], edge: number, at: number): Point2 {
  const [ax, az] = ring[edge]
  const [bx, bz] = ring[(edge + 1) % ring.length]
  const length = Math.hypot(bx - ax, bz - az) || 1
  return [ax + ((bx - ax) * at) / length, az + ((bz - az) * at) / length]
}

function addGableRoof(
  shell: Shell,
  building: Building,
  style: BuildingStyle,
  wall: THREE.Color,
  sidingCode: number,
  dressed: boolean,
  eaveLines: { a: V3; b: V3; out: V3 }[],
  random: () => number,
) {
  const { centre, axis, halfLength, halfWidth, rise } = building.roof!
  const eaves = building.eaves
  const side: Point2 = [-axis[1], axis[0]]
  const slope = rise / Math.max(halfWidth, 1e-3)
  const overhang = ROOF_OVERHANG + (building.type === 'chalet' ? 0.25 : 0)
  const L = halfLength + overhang * 0.8
  const W = halfWidth + overhang
  const drop = overhang * slope
  const at = (along: number, across: number, y: number) =>
    v3(centre[0] + axis[0] * along + side[0] * across, y, centre[1] + axis[1] * along + side[1] * across)
  const ridgeY = eaves + rise
  const thick = dressed ? ROOF_THICK : 0.3
  for (const sign of [1, -1]) {
    const out = v3(side[0] * sign, 0, side[1] * sign)
    const upOut = v3(side[0] * sign * slope, 1, side[1] * sign * slope)
    const downOut = v3(-side[0] * sign * slope, -1, -side[1] * sign * slope)
    // Underside (soffit and the roof seen from below) and the snow on top.
    shell.poly([at(-L, 0, ridgeY), at(L, 0, ridgeY), at(L, sign * W, eaves - drop), at(-L, sign * W, eaves - drop)], SOFFIT, downOut)
    shell.poly([at(-L, 0, ridgeY + thick), at(L, 0, ridgeY + thick), at(L, sign * W, eaves - drop + thick), at(-L, sign * W, eaves - drop + thick)], SNOW, upOut)
    // Fascia under the snow along the eave.
    shell.poly([at(-L, sign * W, eaves - drop), at(L, sign * W, eaves - drop), at(L, sign * W, eaves - drop + thick), at(-L, sign * W, eaves - drop + thick)], dressed ? TRIM : SOFFIT, out)
    if (!dressed) continue
    // Snow rolling over the eave edge.
    const lipTop = eaves - drop + thick
    const p0 = at(-L, sign * W, lipTop), p1 = at(L, sign * W, lipTop)
    const p2 = at(L, sign * (W + 0.13), lipTop - 0.1), p3 = at(-L, sign * (W + 0.13), lipTop - 0.1)
    const p4 = at(L, sign * (W + 0.07), lipTop - 0.27), p5 = at(-L, sign * (W + 0.07), lipTop - 0.27)
    shell.poly([p0, p1, p2, p3], SNOW, upOut)
    shell.poly([p3, p2, p4, p5], SNOW_SHADE, out)
    eaveLines.push({ a: at(-L + 0.3, sign * (W + 0.07), lipTop - 0.27), b: at(L - 0.3, sign * (W + 0.07), lipTop - 0.27), out })
  }
  // Gable ends: the wall triangle, and bargeboards along both rakes.
  for (const end of [-1, 1]) {
    const out = v3(axis[0] * end, 0, axis[1] * end)
    const g0 = at(end * halfLength, -halfWidth, eaves)
    const g1 = at(end * halfLength, halfWidth, eaves)
    const apex = at(end * halfLength, 0, ridgeY)
    const span = halfWidth * 2
    const gableAttr = { face: [2, sidingCode % 4, style.windows, -1] as Attr4, build: [style.seed, 0, 0, rise] as Attr4 }
    // u runs left to right as seen from outside.
    const flip = end > 0
    shell.poly([g0, g1, apex], wall, out, gableAttr, [
      [flip ? span : 0, 0, span, -9],
      [flip ? 0 : span, 0, span, -9],
      [halfWidth, rise, span, -9],
    ])
    for (const sign of [1, -1]) {
      const eave = at(end * L, sign * W, eaves - drop)
      const ridge = at(end * L, 0, ridgeY)
      shell.poly([eave, ridge, v3(ridge.x, ridge.y + thick, ridge.z), v3(eave.x, eave.y + thick, eave.z)], dressed ? TRIM : SOFFIT, out)
    }
  }
  if (!dressed) return
  // Chimneys on the ridge, stone with a dark cap and snow on it.
  for (let k = 0; k < style.chimneys; k++) {
    if (halfWidth < 2.6) break
    const along = halfLength * (k === 0 ? (random() < 0.5 ? 0.38 : -0.38) : -0.1)
    const across = halfWidth * 0.22 * (random() < 0.5 ? 1 : -1)
    const roofAt = ridgeY - Math.abs(across) * slope
    const h = ridgeY + 1.05 - roofAt + 0.3
    const c = at(along, across, roofAt - 0.3 + h / 2)
    if (k === 0 && (style.seed < 0.46 || style.windows === WINDOWS.shop)) shell.vents.push(at(along, across, ridgeY + 1.26))
    shell.box(c, v3(0.36, h / 2, 0.36), axis, STONE, STONE, { face: [4, 0, 0, -1], build: [style.seed, 0, 0, 0] })
    shell.box(at(along, across, roofAt - 0.3 + h + 0.06), v3(0.46, 0.06, 0.46), axis, CAP, SNOW)
    shell.box(at(along, across, roofAt - 0.3 + h + 0.16), v3(0.4, 0.05, 0.4), axis, SNOW, SNOW)
  }
  // Dormers along long lodge roofs, both slopes.
  if (style.dormers && halfLength >= 6 && halfWidth >= 4.2) {
    const height = 1.45, width = 2.0, peak = 0.75
    const a0 = halfWidth - 0.55
    const roofY = (a: number) => eaves + rise * (1 - a / halfWidth)
    const count = Math.floor((halfLength * 2 - 2.5) / 5.2)
    if (count >= 1 && (height + peak) / slope < halfWidth - 1) {
      const spacing = (halfLength * 2) / count
      for (const sign of [1, -1]) {
        for (let k = 0; k < count; k++) {
          const along = -halfLength + spacing * (k + 0.5)
          const out = v3(side[0] * sign, 0, side[1] * sign)
          const along3 = v3(axis[0], 0, axis[1])
          const yb = roofY(a0)
          const yt = yb + ROOF_THICK + height
          const fl = at(along - width / 2, sign * a0, yb), fr = at(along + width / 2, sign * a0, yb)
          const tl = at(along - width / 2, sign * a0, yt), tr = at(along + width / 2, sign * a0, yt)
          const flip = sign < 0
          shell.poly([fl, fr, tr, tl], wall, out, { face: [2, sidingCode % 4, style.windows, -1], build: [style.seed, 0, 0, ROOF_THICK + height] }, [
            [flip ? width : 0, 0, width, -9],
            [flip ? 0 : width, 0, width, -9],
            [flip ? 0 : width, ROOF_THICK + height, width, -9],
            [flip ? width : 0, ROOF_THICK + height, width, -9],
          ])
          const ridgeFront = at(along, sign * (a0 + 0.2), yt + peak)
          shell.poly([tl, tr, at(along, sign * a0, yt + peak)], wall, out)
          // Cheeks down to the main roof.
          const back = a0 - (ROOF_THICK + height) / slope
          shell.poly([fl, tl, at(along - width / 2, sign * back, yt)], wall, along3.clone().negate())
          shell.poly([fr, tr, at(along + width / 2, sign * back, yt)], wall, along3)
          // Snowy dormer roof back into the main roof.
          const ridgeBack = at(along, sign * (a0 - (height + peak) / slope), yt + peak)
          const meet = a0 - (height - 0.1) / slope
          for (const s of [-1, 1]) {
            const eaveFront = at(along + s * (width / 2 + 0.28), sign * (a0 + 0.2), yt - 0.12)
            const eaveBack = at(along + s * (width / 2 + 0.28), sign * meet, yt - 0.12)
            const lift = (p: V3) => v3(p.x, p.y + 0.16, p.z)
            shell.poly([lift(ridgeFront), lift(ridgeBack), lift(eaveBack), lift(eaveFront)], SNOW, v3(0, 1, 0))
            shell.poly([eaveFront, ridgeFront, lift(ridgeFront), lift(eaveFront)], TRIM, out)
          }
        }
      }
    }
  }
}

/**
 * A hipped band for footprints that are not boxes (L, T and stepped plans):
 * slopes rise from every eave to an inset ring with a snowy flat top, so the
 * roof reads pitched from the ground instead of as a flat slab.
 */
function addHipRoof(
  shell: Shell,
  building: Building,
  style: BuildingStyle,
  dressed: boolean,
  eaveLines: { a: V3; b: V3; out: V3 }[],
  random: () => number,
): boolean {
  const { ring, eaves } = building
  const box = orientedBox(ring)
  const slope = Math.tan((30 * Math.PI) / 180)
  let inset: Point2[] | null = null
  let depth = Math.min(4.2, Math.max(1.4, box.halfWidth * 0.6))
  for (let tries = 0; tries < 5 && !inset; tries++, depth *= 0.72) inset = depth >= 1 ? offsetRing(ring, depth) : null
  if (!inset) return false
  depth /= 0.72
  let overhang = ROOF_OVERHANG
  let outer = offsetRing(ring, -overhang)
  if (!outer) outer = offsetRing(ring, -(overhang /= 2))
  if (!outer) return false
  const eaveY = eaves - overhang * slope
  const topY = eaves + depth * slope
  const thick = dressed ? ROOF_THICK : 0.3
  const n = ring.length
  const up = (p: Point2, y: number) => v3(p[0], y, p[1])
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const [nx, nz] = outwardNormal(ring, i)
    const out = v3(nx, 0, nz)
    const upOut = v3(nx * slope, 1, nz * slope)
    const downOut = v3(-nx * slope, -1, -nz * slope)
    shell.poly([up(outer[i], eaveY + thick), up(outer[j], eaveY + thick), up(inset[j], topY + thick), up(inset[i], topY + thick)], SNOW, upOut)
    shell.poly([up(outer[i], eaveY), up(outer[j], eaveY), up(ring[j], eaves), up(ring[i], eaves)], SOFFIT, downOut)
    shell.poly([up(outer[i], eaveY), up(outer[j], eaveY), up(outer[j], eaveY + thick), up(outer[i], eaveY + thick)], dressed ? TRIM : SOFFIT, out)
    if (dressed) {
      const length = Math.hypot(outer[j][0] - outer[i][0], outer[j][1] - outer[i][1])
      if (length > 1.2) {
        const lip = (p: Point2, o: number, dy: number) => v3(p[0] + nx * o, eaveY + thick + dy, p[1] + nz * o)
        shell.poly([lip(outer[i], 0, 0), lip(outer[j], 0, 0), lip(outer[j], 0.12, -0.1), lip(outer[i], 0.12, -0.1)], SNOW, upOut)
        shell.poly([lip(outer[i], 0.12, -0.1), lip(outer[j], 0.12, -0.1), lip(outer[j], 0.06, -0.26), lip(outer[i], 0.06, -0.26)], SNOW_SHADE, out)
        const ux = (outer[j][0] - outer[i][0]) / length, uz = (outer[j][1] - outer[i][1]) / length
        const a = lip(outer[i], 0.06, -0.26), b = lip(outer[j], 0.06, -0.26)
        eaveLines.push({ a: v3(a.x + ux * 0.35, a.y, a.z + uz * 0.35), b: v3(b.x - ux * 0.35, b.y, b.z - uz * 0.35), out })
      }
    }
  }
  // The snowy flat top.
  const contour = inset.map(([x, z]) => new THREE.Vector2(x, z))
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    shell.poly([up(inset[i], topY + thick), up(inset[j], topY + thick), up(inset[k], topY + thick)], SNOW, v3(0, 1, 0))
  }
  if (!dressed) return true
  // Chimneys or vents through the top.
  const area = Math.abs(ringArea(inset))
  const count = Math.min(style.chimneys + (area > 300 ? 1 : 0), 3)
  const [cx, cz] = centroid(inset)
  for (let k = 0; k < count; k++) {
    const t = count === 1 ? 0 : (k / (count - 1) - 0.5) * 1.2
    const x = cx + box.axis[0] * box.halfLength * 0.5 * t
    const z = cz + box.axis[1] * box.halfLength * 0.5 * t
    if (!pointInPolygon(x, z, inset)) continue
    const h = 1.1 + random() * 0.4
    if (k === 0 && style.seed < 0.46) shell.vents.push(v3(x, topY + thick + h + 0.01, z))
    shell.box(v3(x, topY + thick + h / 2 - 0.2, z), v3(0.36, h / 2, 0.36), box.axis, STONE, STONE, { face: [4, 0, 0, -1], build: [style.seed, 0, 0, 0] })
    shell.box(v3(x, topY + thick + h - 0.14, z), v3(0.46, 0.06, 0.46), box.axis, CAP, SNOW)
    shell.box(v3(x, topY + thick + h - 0.04, z), v3(0.4, 0.05, 0.4), box.axis, SNOW, SNOW)
  }
  return true
}

/** The old flat snow slab, for footprints too thin for a hipped band. */
function addFlatRoof(shell: Shell, building: Building, dressed: boolean) {
  const { ring, eaves } = building
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, z))
  const y = eaves + ROOF_SNOW_DEPTH
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    shell.poly([v3(ring[i][0], y, ring[i][1]), v3(ring[j][0], y, ring[j][1]), v3(ring[k][0], y, ring[k][1])], SNOW, v3(0, 1, 0))
  }
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % ring.length]
    const [nx, nz] = outwardNormal(ring, i)
    shell.poly([v3(ax, eaves, az), v3(bx, eaves, bz), v3(bx, y, bz), v3(ax, y, az)], dressed ? TRIM : SOFFIT, v3(nx, 0, nz))
  }
}

/** Icicles hanging from an eave line: clumps with gaps, mostly short, a few long. */
function addIcicles(shell: Shell, a: V3, b: V3, out: V3, perMetre: number, random: () => number) {
  const length = a.distanceTo(b)
  if (length < 0.5) return
  const dir = new THREE.Vector3().subVectors(b, a).divideScalar(length)
  const across = new THREE.Vector3(out.x, 0, out.z).normalize()
  let s = random() * 0.6
  while (s < length) {
    // About a third of the eave is bare.
    if (random() < 0.3) {
      s += 0.8 + random() * 2.2
      continue
    }
    const r = random()
    const long = r < 0.08 ? 0.5 + random() * 0.45 : r < 0.4 ? 0.22 + random() * 0.25 : 0.08 + random() * 0.14
    const radius = 0.035 + long * 0.05
    const p = v3(a.x + dir.x * s, a.y + 0.03, a.z + dir.z * s)
    const tip = v3(p.x + across.x * 0.02, p.y - long, p.z + across.z * 0.02)
    const ring: V3[] = []
    const normals: V3[] = []
    for (let k = 0; k < 3; k++) {
      const angle = (k / 3) * Math.PI * 2 + 0.4
      const ox = Math.cos(angle), oz = Math.sin(angle)
      ring.push(v3(p.x + ox * radius, p.y, p.z + oz * radius))
      normals.push(v3(ox, 0.2, oz).normalize())
    }
    // Wind each side so it faces outward.
    const tris: number[] = []
    for (let k = 0; k < 3; k++) {
      const i0 = k, i1 = (k + 1) % 3
      const e1 = new THREE.Vector3().subVectors(ring[i1], ring[i0])
      const e2 = new THREE.Vector3().subVectors(tip, ring[i0])
      const nrm = e1.cross(e2)
      const mid = v3((ring[i0].x + ring[i1].x) / 2 - p.x, 0, (ring[i0].z + ring[i1].z) / 2 - p.z)
      if (nrm.dot(mid) >= 0) tris.push(i0, i1, 3)
      else tris.push(i1, i0, 3)
    }
    shell.smooth([...ring, tip], [...normals, v3(0, -1, 0)], ICE, tris)
    s += (0.9 / perMetre) * (0.4 + random() * 0.9)
  }
}

/** Balconies with railings on the main floors of the long downhill (deck) wall, or the longest non-door wall. */
function addBalconies(
  shell: Shell,
  building: Building,
  floor0: number,
  ground: (x: number, z: number) => number,
  door: Building['door'],
  deckWalls: Set<number> | null,
  detail: BuildingDetail,
) {
  const { ring, base, eaves } = building
  const n = ring.length
  let edge = -1
  let best = -Infinity
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % n]
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 6) continue
    // Low ground in front of the wall means a view; decks mark the downhill side.
    const [nx, nz] = outwardNormal(ring, i)
    const drop = ground((ax + bx) / 2, (az + bz) / 2) - ground((ax + bx) / 2 + nx * 8, (az + bz) / 2 + nz * 8)
    const score = length * 0.1 + drop + (deckWalls?.has(i) ? 3 : 0) - (door?.edge === i ? 4 : 0)
    if (score > best) {
      best = score
      edge = i
    }
  }
  if (edge < 0) return
  const [ax, az] = ring[edge]
  const [bx, bz] = ring[(edge + 1) % n]
  const length = Math.hypot(bx - ax, bz - az)
  const ux = (bx - ax) / length, uz = (bz - az) / length
  const [nx, nz] = outwardNormal(ring, edge)
  const top = eaves - base
  const bays = Math.max(1, Math.floor((length - 0.8) / 3.0))
  const bw = length / bays
  const groundHere = Math.max(ground(ax, az), ground(bx, bz)) - base
  const depth = 1.35
  const railings = detail !== 'lite'
  for (let row = -2; row <= 6; row++) {
    const level = floor0 + row * STOREY
    if (level < groundHere + 1.8 || level + 2.5 > top - 0.2) continue
    for (let k = 0; k < bays; k += 2) {
      const span = Math.min(2, bays - k)
      const from = k * bw + 0.35
      const to = (k + span) * bw - 0.35
      if (door?.edge === edge && door.at > from - 1 && door.at < to + 1 && level < floor0 + 1) continue
      const y = base + level + 0.02
      const p = (s: number, o: number, dy: number) => v3(ax + ux * s + nx * o, y + dy, az + uz * s + nz * o)
      const out = v3(nx, 0, nz)
      const along = v3(ux, 0, uz)
      // Slab: snow on top, timber edge and underside.
      shell.poly([p(from, 0.02, 0.2), p(to, 0.02, 0.2), p(to, depth, 0.2), p(from, depth, 0.2)], SNOW, v3(0, 1, 0))
      shell.poly([p(from, 0.02, 0), p(to, 0.02, 0), p(to, depth, 0), p(from, depth, 0)], WOOD, v3(0, -1, 0))
      shell.poly([p(from, depth, 0), p(to, depth, 0), p(to, depth, 0.2), p(from, depth, 0.2)], WOOD, out)
      shell.poly([p(from, 0.02, 0), p(from, depth, 0), p(from, depth, 0.2), p(from, 0.02, 0.2)], WOOD, along.clone().negate())
      shell.poly([p(to, 0.02, 0), p(to, depth, 0), p(to, depth, 0.2), p(to, 0.02, 0.2)], WOOD, along)
      if (!railings) continue
      // Railings: balusters cut out in the shader; both faces drawn.
      const rail = (a: V3, b: V3, c: V3, d: V3, span: number, outward: V3) => {
        const attr = { face: [3, 0, 0, -1] as Attr4, build: [0, 0, 0, 1.05] as Attr4 }
        const walls: Attr4[] = [[0, 0, span, 0], [span, 0, span, 0], [span, 1.05, span, 0], [0, 1.05, span, 0]]
        shell.poly([a, b, c, d], RAIL, outward, attr, walls)
        shell.poly([a, b, c, d], RAIL, outward.clone().negate(), attr, walls)
      }
      const h0 = 0.2, h1 = 1.25
      rail(p(from, depth - 0.04, h0), p(to, depth - 0.04, h0), p(to, depth - 0.04, h1), p(from, depth - 0.04, h1), to - from, out)
      rail(p(from + 0.04, 0.05, h0), p(from + 0.04, depth - 0.04, h0), p(from + 0.04, depth - 0.04, h1), p(from + 0.04, 0.05, h1), depth, along.clone().negate())
      rail(p(to - 0.04, 0.05, h0), p(to - 0.04, depth - 0.04, h0), p(to - 0.04, depth - 0.04, h1), p(to - 0.04, 0.05, h1), depth, along)
      // A line of snow on the top rail.
      shell.poly([p(from, depth - 0.09, h1), p(to, depth - 0.09, h1), p(to, depth + 0.01, h1 + 0.05), p(from, depth + 0.01, h1 + 0.05)], SNOW, v3(0, 1, 0))
    }
  }
}

/**
 * Snow banked against the walls: highest under the eaves (where roofs shed),
 * low at doors and under decks, sloping out to the ground over 1.5 m.
 */
function addSnowBank(
  shell: Shell,
  building: Building,
  ground: (x: number, z: number) => number,
  deckWalls: Set<number> | null,
  doors: { x: number; z: number; edge: number; at: number; width: number }[],
  slope: number,
) {
  const ring = building.ring
  const mid = offsetRing(ring, -0.6)
  const outer = offsetRing(ring, -1.6)
  if (!mid || !outer) return
  const n = ring.length
  const axis = building.roof?.axis ?? null
  const publicFront = building.name && PUBLIC_BUILDING.test(building.name)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const [ax, az] = ring[i]
    const [bx, bz] = ring[j]
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 0.4) continue
    const ux = (bx - ax) / length, uz = (bz - az) / length
    // Gable roofs drop their snow along the eave walls.
    const eaveWall = axis ? Math.abs(ux * axis[0] + uz * axis[1]) > 0.8 && slope > 0.5 : false
    const height = deckWalls?.has(i) ? 0.06 : eaveWall ? 0.62 : 0.34
    const stops = [0, length]
    const doorsHere = doors.filter((d) => d.edge === i)
    for (const d of doorsHere) stops.push(d.at - d.width / 2 - 0.5, d.at - d.width / 2, d.at + d.width / 2, d.at + d.width / 2 + 0.5)
    const spacing = publicFront ? 1.6 : 5
    for (let s = spacing; s < length; s += spacing) stops.push(s)
    const cuts = [...new Set(stops.filter((s) => s >= 0 && s <= length).map((s) => Math.round(s * 100) / 100))].sort((p, q) => p - q)
    const lerp = (p: Point2, q: Point2, t: number): Point2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    const [nx, nz] = outwardNormal(ring, i)
    const out = v3(nx, 0.6, nz)
    let prev: V3[] | null = null
    for (const s of cuts) {
      const t = s / length
      const atDoor = doorsHere.some((d) => Math.abs(s - d.at) <= d.width / 2 + 0.01)
      // Wind-scoured hollows between pillows of shed snow. Keep door sills clear.
      const drift = 0.21 * Math.sin(ax + s * ux + 0.6 * az) + 0.14 * Math.cos(az + s * uz * 1.8)
      const h = atDoor ? 0.03 : height * (1 + drift)
      const w = lerp(ring[i], ring[j], t)
      const m = lerp(mid[i], mid[j], t)
      const o = lerp(outer[i], outer[j], t)
      const row = [
        v3(w[0] + nx * 0.02, ground(w[0], w[1]) + h, w[1] + nz * 0.02),
        v3(m[0], ground(m[0], m[1]) + h * (0.73 + drift * 0.32) + 0.03, m[1]),
        v3(o[0], ground(o[0], o[1]) - 0.06, o[1]),
      ]
      if (prev) {
        shell.poly([prev[0], row[0], row[1], prev[1]], SNOW_SHADE, out)
        shell.poly([prev[1], row[1], row[2], prev[2]], SNOW, out)
      }
      prev = row
    }
  }
}

function pointInPolygon(x: number, z: number, ring: Point2[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]
    const [xj, zj] = ring[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}
