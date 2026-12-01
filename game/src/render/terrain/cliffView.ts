import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { outcropTop, topHeight, type Outcrop } from '../../world/cliffs'

/**
 * Rock outcrops: a snowy top that meets the slope at its uphill edge, then one
 * broken rock wall that runs down the left side, across the face at the lip
 * and back up the right side, so the corners turn instead of meeting at a
 * seam. The wall leans out as it drops (a buttress, not a slab), steps in and
 * out in bands so it has ledges, and is coloured by which way each facet
 * faces: anything that looks up holds snow. Snow rolls over the top edge in a
 * small cap, and drifts bank up against the foot where the rock meets the
 * slope. Flat-shaded triangles, vertex colours, all outcrops in one mesh.
 * Only the look: physics reads the outcrop top from world/cliffs.
 */
export const CLIFF_LOOK = {
  /** Metres the foot of a wall sits out from its top edge, per metre of wall height (sides; the face leans less). */
  sideLean: 0.22,
  faceLean: 0.12,
  /** Metres between rock rows down a wall (each row is one band of the rock). */
  rowHeight: 0.75,
  /** How far a band can sit in or stand out from the wall, metres. */
  bandDepth: 0.4,
  /** Wall perimeter points, metres apart (along the sides and across the face). */
  spacing: 1.1,
  /** Facets facing up past this (normal y) hold snow; between `snowSome` and it, a dusting. */
  snowFull: 0.62,
  snowSome: 0.4,
  /** Snow cap over the top edge: how far it rolls out and hangs down, metres (scaled by a per-point wobble). */
  capOut: 0.35,
  capDrop: 0.4,
  /** Drift against the foot: height up the rock and reach out onto the slope, metres (the face gets `faceDrift` of it). */
  driftHeight: 0.6,
  driftReach: 1.8,
  faceDrift: 0.45,
} as const

type V3 = [number, number, number]

/**
 * `snowMaterial` is the terrain's own snow material: the top, the caps and the
 * drifts are drawn with it so they carry the slope's snow, light and ski tracks
 * and meet it without a seam. Without one they fall back to vertex-coloured snow.
 */
export function createCliffView(outcrops: Outcrop[], heightAt: (x: number, z: number) => number, snowMaterial?: THREE.Material) {
  const positions: number[] = []
  const colours: number[] = []
  const snowPositions: number[] = []
  const L = CLIFF_LOOK
  const snow = new THREE.Color('#f4f7fa')
  const snowShade = new THREE.Color('#e6edf3')
  const rockLight = new THREE.Color('#b3aea4')
  const rockMid = new THREE.Color('#8c867d')
  const rockDark = new THREE.Color('#615c55')
  const lichen = new THREE.Color('#7f7a5f')
  const colour = new THREE.Color()

  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const pushTri = (a: V3, b: V3, c: V3, col: THREE.Color) => {
    positions.push(...a, ...b, ...c)
    for (let k = 0; k < 3; k++) colours.push(col.r, col.g, col.b)
  }
  /** Facet normal's up component, taking the side that faces `out` (walls) or up. */
  const facing = (a: V3, b: V3, c: V3, out: [number, number]) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len, ny /= len, nz /= len
    if (nx * out[0] + nz * out[1] + ny * 0.2 < 0) ny = -ny
    return ny
  }
  /** A rock facet: snow where it faces up, banded rock where it does not. */
  const rockTri = (a: V3, b: V3, c: V3, out: [number, number], band: number, seed: number) => {
    const up = facing(a, b, c, out)
    const n = hash(band * 7.3 + seed, Math.floor((a[0] + a[2]) * 0.7))
    if (up > L.snowFull) colour.copy(snowShade).lerp(snow, n)
    else {
      // Bands alternate lighter and darker; a few patches of lichen.
      const strata = hash(band * 3.7 + seed, 2.1)
      colour.copy(rockDark).lerp(rockMid, 0.3 + 0.7 * strata).lerp(rockLight, 0.45 * n)
      if (n > 0.86) colour.lerp(lichen, 0.35)
      if (up > L.snowSome) colour.lerp(snow, (0.75 * (up - L.snowSome)) / (L.snowFull - L.snowSome))
    }
    pushTri(a, b, c, colour)
  }
  /** Snow facets are wound to face `toward` (up for the top and drifts, out and up for the caps), so their normals light right. */
  const snowTri = (a: V3, b: V3, c: V3, shade: number, toward: V3 = [0, 1, 0]) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const dot = (uy * vz - uz * vy) * toward[0] + (uz * vx - ux * vz) * toward[1] + (ux * vy - uy * vx) * toward[2]
    if (dot < 0) [b, c] = [c, b]
    if (snowMaterial) snowPositions.push(...a, ...b, ...c)
    else pushTri(a, b, c, colour.copy(snowShade).lerp(snow, shade))
  }

  for (const o of outcrops) {
    const half = o.width / 2
    // World position from local (across right of downhill, back uphill from the lip, height).
    const world = (across: number, back: number, y: number): V3 => [o.x - o.dirZ * across - o.dirX * back, y, o.z + o.dirX * across - o.dirZ * back]
    /** Local (across, back) step to a world xz step. */
    const toWorld = (da: number, db: number): [number, number] => [-o.dirZ * da - o.dirX * db, o.dirX * da - o.dirZ * db]
    const groundXZ = (x: number, z: number) => {
      const h = heightAt(x, z)
      return Number.isFinite(h) ? h : o.lipGround
    }
    const ground = (across: number, back: number) => {
      const [x, , z] = world(across, back, 0)
      return groundXZ(x, z)
    }
    const lipBack = (across: number) => {
      // Same edge as the physics footprint.
      for (let b = -1; b <= o.depth; b += 0.1) {
        const [x, , z] = world(across, b, 0)
        if (outcropTop(o, x, z) !== null) return b
      }
      return 0
    }
    const backEdge = (across: number) => o.depth * (1 - 0.35 * (across / half) ** 4)
    const nu = Math.max(4, Math.round(o.width / 1.2))
    const nv = Math.max(3, Math.round(o.depth / 1.5))
    const us = Array.from({ length: nu + 1 }, (_, i) => -half + (o.width * i) / nu)
    const topAt = (u: number, b: number) => Math.max(topHeight(o, b, u), ground(u, b)) + 0.05

    // Snowy top, a few centimetres proud so it never z-fights the terrain.
    const top = us.map((u) => {
      const b0 = lipBack(u)
      const b1 = backEdge(u)
      return Array.from({ length: nv + 1 }, (_, j) => {
        const b = b0 + ((b1 - b0) * j) / nv
        return world(u, b, topAt(u, b))
      })
    })
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const shade = 0.6 + 0.4 * hash(i + o.seed, j)
        snowTri(top[i][j], top[i + 1][j], top[i][j + 1], shade)
        snowTri(top[i + 1][j], top[i + 1][j + 1], top[i][j + 1], shade)
      }
    }

    // The wall's top edge, in order: up the left side from the back to the lip,
    // across the face, and back up the right side. Points on the top's own edge
    // where they line up with it, so the wall and the top share their edge.
    interface Edge { p: V3; out: [number, number]; face: number }
    const edge: Edge[] = []
    const sideSteps = Math.max(2, Math.round((o.depth * 0.65) / L.spacing))
    const sidePoint = (sign: number, k: number): Edge => {
      const u = sign * half
      const b0 = lipBack(u)
      const b = b0 + ((backEdge(u) - b0) * k) / sideSteps
      // Toward the lip the side turns to face downhill a little, rounding the corner.
      const turn = 0.35 * (1 - k / sideSteps) ** 2
      const [ox, oz] = toWorld(sign * (1 - turn), -turn)
      const l = Math.hypot(ox, oz)
      return { p: world(u, b, topAt(u, b)), out: [ox / l, oz / l], face: turn }
    }
    for (let k = sideSteps; k > 0; k--) edge.push(sidePoint(-1, k))
    for (let i = 0; i <= nu; i++) {
      const u = us[i]
      // The end columns turn toward the sides.
      const t = u / half
      const sideways = Math.sign(t) * Math.max(0, Math.abs(t) - 0.6) * 1.6
      const [ox, oz] = toWorld(sideways, -1)
      const l = Math.hypot(ox, oz)
      edge.push({ p: top[i][0], out: [ox / l, oz / l], face: 1 - Math.min(1, Math.abs(sideways)) * 0.5 })
    }
    for (let k = 1; k <= sideSteps; k++) edge.push(sidePoint(1, k))

    // Rows down the wall. Each perimeter point drops to its own foot, out from the
    // top edge by the lean, and buried half a metre in the snow there.
    const height = (e: Edge) => {
      const g = groundXZ(e.p[0] + e.out[0] * 0.8, e.p[2] + e.out[1] * 0.8)
      return Math.max(0.2, e.p[1] - g)
    }
    const tallest = Math.max(...edge.map(height))
    const rows = Math.max(2, Math.round(tallest / L.rowHeight))
    const wall = edge.map((e, k) => {
      const h = height(e)
      const lean = (L.faceLean * e.face + L.sideLean * (1 - e.face)) * h * (0.7 + 0.6 * hash(k * 1.3 + o.seed, 4.4))
      // Buttresses and gullies: runs of points that stand out or sit back together.
      const column = (hash(Math.floor(k / 2) * 5.7 + o.seed, 1) - 0.45) * 0.9
      const footX = e.p[0] + e.out[0] * lean, footZ = e.p[2] + e.out[1] * lean
      const footY = groundXZ(footX, footZ) - 0.5
      return Array.from({ length: rows + 1 }, (_, r) => {
        const t = r / rows
        // Bands: each row sits in or stands out, partly as a whole stratum and partly in
        // blocks of a few points, so the steps between rows read as broken ledges.
        const stratum = hash(r * 2.9 + o.seed, 0.7) - 0.5
        const block = hash(r * 4.1 + o.seed, Math.floor((k + r) / 3)) - 0.5
        const band = r === 0 ? 0 : (0.8 * stratum + 1.2 * block) * L.bandDepth
        const jitter = r === 0 ? 0 : (hash(k * 3.1 + o.seed, r) - 0.5) * 0.5
        const push = band + jitter + column * Math.sin(t * Math.PI)
        // Rows drop a little faster near the top, so the upper bands are taller and the lower ones stack up.
        const drop = Math.pow(t, 0.85)
        const x = e.p[0] + (footX - e.p[0]) * t + e.out[0] * push
        const z = e.p[2] + (footZ - e.p[2]) * t + e.out[1] * push
        return [x, e.p[1] + (footY - e.p[1]) * drop, z] as V3
      })
    })
    for (let k = 0; k < edge.length - 1; k++) {
      const out: [number, number] = [edge[k].out[0] + edge[k + 1].out[0], edge[k].out[1] + edge[k + 1].out[1]]
      for (let r = 0; r < rows; r++) {
        const a = wall[k][r], b = wall[k + 1][r], c = wall[k][r + 1], d = wall[k + 1][r + 1]
        rockTri(a, c, b, out, r, o.seed + Math.floor(k / 3))
        rockTri(b, c, d, out, r, o.seed + Math.floor(k / 3))
      }
    }

    // Snow cap rolling over the top edge: out and down from the edge, thicker
    // in places and gone where the wind has scoured it (mostly on the face).
    for (let k = 0; k < edge.length - 1; k++) {
      const cap = (e: Edge, kk: number) => {
        const s = hash(kk * 1.9 + o.seed, 7.7)
        const size = (s < 0.25 * e.face ? 0 : 0.5 + s) * (1 - 0.4 * e.face)
        return [
          e.p,
          [e.p[0] + e.out[0] * L.capOut * size, e.p[1] - 0.08 * size, e.p[2] + e.out[1] * L.capOut * size] as V3,
          [e.p[0] + e.out[0] * L.capOut * 0.6 * size, e.p[1] - L.capDrop * size, e.p[2] + e.out[1] * L.capOut * 0.6 * size] as V3,
        ]
      }
      const a = cap(edge[k], k), b = cap(edge[k + 1], k + 1)
      const toward: V3 = [edge[k].out[0], 0.6, edge[k].out[1]]
      for (let s = 0; s < 2; s++) {
        const shade = 0.5 + 0.5 * hash(k + s, o.seed)
        snowTri(a[s], b[s], a[s + 1], shade, toward)
        snowTri(b[s], b[s + 1], a[s + 1], shade, toward)
      }
    }

    // Drifts banked against the foot: from a point up the rock, over a soft
    // crest, out onto the slope. Low on the face (it is the landing), deeper
    // along the sides, deepest toward the uphill end where snow piles in.
    const drift = (e: Edge, k: number, foot: V3) => {
      const s = hash(k * 2.3 + o.seed, 9.1)
      // Small rocks get small drifts, so the snow never swallows them.
      const scale = Math.min(1, height(e) / 3)
      const deep = L.driftHeight * scale * (0.5 + 0.8 * s) * (e.face * L.faceDrift + (1 - e.face))
      const reach = L.driftReach * (0.4 + 0.6 * scale) * (0.6 + 0.6 * s) * (e.face * 0.6 + (1 - e.face))
      const g = groundXZ(foot[0], foot[2])
      const at = (d: number) => {
        const x = foot[0] + e.out[0] * d, z = foot[2] + e.out[1] * d
        return groundXZ(x, z)
      }
      const crest = reach * 0.3
      return [
        [foot[0] - e.out[0] * 0.15, g + deep, foot[2] - e.out[1] * 0.15] as V3,
        [foot[0] + e.out[0] * crest, at(crest) + deep * 0.7, foot[2] + e.out[1] * crest] as V3,
        // The outer edge dips just under the slope, so the terrain hides the seam.
        [foot[0] + e.out[0] * reach, at(reach) - 0.1, foot[2] + e.out[1] * reach] as V3,
      ]
    }
    const footOf = (k: number): V3 => {
      // Where the wall passes through the snow surface.
      const col = wall[k]
      for (let r = 1; r <= rows; r++) {
        const p = col[r]
        if (p[1] <= groundXZ(p[0], p[2])) return p
      }
      return col[rows]
    }
    const drifts = edge.map((e, k) => drift(e, k, footOf(k)))
    for (let k = 0; k < edge.length - 1; k++) {
      const a = drifts[k], b = drifts[k + 1]
      for (let s = 0; s < 2; s++) {
        const shade = 0.55 + 0.45 * hash(k * 1.7, s + o.seed)
        snowTri(a[s], b[s], a[s + 1], shade)
        snowTri(b[s], b[s + 1], a[s + 1], shade)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
  const rock = new THREE.Mesh(geometry, material)
  rock.name = 'cliff-rock'
  rock.castShadow = true
  rock.receiveShadow = true
  const group = new THREE.Group()
  group.name = 'cliffs'
  group.add(rock)
  if (snowMaterial && snowPositions.length) {
    // Shared corners welded so the snow rolls smoothly from the top over the cap.
    let snowGeometry = new THREE.BufferGeometry()
    snowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(snowPositions, 3))
    snowGeometry = mergeVertices(snowGeometry, 1e-3)
    snowGeometry.computeVertexNormals()
    // The ground under it is level as far as the snow rules go: steep cap and drift
    // faces stay snow instead of turning to slope rock.
    const count = snowGeometry.getAttribute('position').count
    const ground = new Int8Array(count * 3)
    for (let i = 0; i < count; i++) ground[i * 3 + 1] = 127
    snowGeometry.setAttribute('aGround', new THREE.Int8BufferAttribute(ground, 3, true))
    snowGeometry.computeBoundingSphere()
    const snowMesh = new THREE.Mesh(snowGeometry, snowMaterial)
    snowMesh.name = 'cliff-snow'
    snowMesh.castShadow = true
    snowMesh.receiveShadow = true
    group.add(snowMesh)
  }
  return group
}
