import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Rail } from '../../sim'
import { FINISH_BOARD, jumpShape, rowSignSpots, type ParkFinish, type ParkOverlay, type ParkSignSpot, type PlacedFeature } from '../../world/park'
import { SnowMaterial } from '../../fx'
import type { Lighting } from '../lighting'
import { createStaticBatch } from './mergeStatic'

/** Distance to the closest part of the bounding sphere, including the run-in.
 * Leave a band between switches so a moving chair cannot toggle the mesh. */
export function distantParkSnow(distance: number, wasDistant: boolean) {
  return distance > (wasDistant ? 160 : 195)
}

/**
 * Meshes for terrain-park features: snow shapes sampled from the overlay,
 * rails as metal tubes on posts, boxes as plastic-topped slabs, and a board
 * at the park's edge above each row listing its choices (never in a lane).
 */
export function createParkView(
  overlay: ParkOverlay,
  baseHeight: (x: number, z: number) => number,
  lighting: Lighting,
  siteSigns: { name: string; layout: string; x: number; z: number; yaw: number }[],
  meshStep = 0.4,
  finishes: readonly ParkFinish[] = [],
) {
  const group = new THREE.Group()
  group.name = 'park'
  const disposables: { dispose(): void }[] = []
  const boards: THREE.Group[] = []
  const snowLevels: { mesh: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; bounds: THREE.Sphere }[] = []
  /** Each finish's line and its two boards, hidden until that park's run is on (`showFinish`). */
  const finishParts: THREE.Object3D[][] = finishes.map(() => [])
  const finishBoards = new Map<THREE.Object3D, number>()
  let finishShown: readonly number[] = []
  const face = new THREE.PlaneGeometry(1, 1)
  const signPost = new THREE.BoxGeometry(0.057, 1, 0.11)
  const left = signPost.clone().translate(-0.37, 0, 0)
  const right = signPost.translate(0.37, 0, 0)
  const frame = mergeGeometries([left, right])!
  left.dispose()
  right.dispose()
  const backing = new THREE.BoxGeometry(1, 1, 0.08)
  const timber = new THREE.MeshLambertMaterial({ color: 0x47372d })
  disposables.push(face, frame, backing, timber)
  const addSign = (texture: THREE.CanvasTexture, x: number, z: number, yaw: number, entrance = false) => {
    const ground = baseHeight(x, z)
    if (!Number.isFinite(ground)) {
      texture.dispose()
      return null
    }
    const paint = new THREE.MeshBasicMaterial({ map: texture })
    const width = entrance ? 4.2 : 3.4
    const height = entrance ? 1 : 0.62
    const rise = entrance ? 2.15 : 1.35
    const board = new THREE.Group()
    board.position.set(x, ground, z)
    board.rotation.y = yaw
    const posts = new THREE.Mesh(frame, timber)
    posts.position.y = rise / 2
    posts.scale.set(width, rise, 1)
    const back = new THREE.Mesh(backing, timber)
    back.position.y = rise
    back.scale.set(width + 0.04, height + 0.04, 1)
    const panel = new THREE.Mesh(face, paint)
    panel.position.set(0, rise, 0.06)
    panel.scale.set(width, height, 1)
    board.add(posts, back, panel)
    group.add(board)
    boards.push(board)
    disposables.push(texture, paint)
    return board
  }
  // Shaped park snow: groomed look, and no rock on the steep side walls.
  const snow = new SnowMaterial({
    sunDirection: lighting.sunDirection,
    sunColor: lighting.sunColor,
    skyColor: lighting.skyColor,
    groundColor: lighting.groundColor,
    fogColor: lighting.fogColor,
    fogDensity: lighting.fogDensity,
    corduroyDepth: 0.006,
  })
  snow.setSlopeBlend(80, 89, false)
  disposables.push(snow)

  for (const feature of overlay.features) {
    const geometry = featureGeometry(feature, overlay, baseHeight, meshStep)
    if (geometry) {
      disposables.push(geometry)
      const mesh = new THREE.Mesh(geometry, snow)
      // Low only. Use the same overlay and keep the original surface for
      // close approaches, physics, dye and rails. Small shapes stay intact.
      if (meshStep >= 0.55 && geometry.index!.count >= 6000) {
        const far = featureGeometry(feature, overlay, baseHeight, meshStep * 2.5)
        if (far) {
          geometry.computeBoundingSphere()
          disposables.push(far)
          snowLevels.push({ mesh, near: geometry, far, bounds: geometry.boundingSphere! })
        }
      }
      mesh.receiveShadow = true
      mesh.castShadow = true
      group.add(mesh)
    }
  }
  // Dye lines (Stu, 2026-12-02): the blue a park crew sprays across each takeoff's lip and each landing's knuckle,
  // so the edge of the lip and the start of the landing read from up the run-in and from the air.
  const dyeLines = dyeGeometry(overlay, baseHeight)
  if (dyeLines) {
    const dye = new THREE.MeshLambertMaterial({ color: 0x2a66d9, transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const mesh = new THREE.Mesh(dyeLines, dye)
    mesh.name = 'park-dye'
    mesh.renderOrder = 1
    disposables.push(dyeLines, dye)
    group.add(mesh)
  }
  for (const spot of rowSignSpots(overlay.features)) addSign(rowSignTexture(spot), spot.x, spot.z, spot.yaw)
  // The finish (Stu, 2026-12-02): a chequered line across the snow where a park run ends, with a board at each end of
  // it. It is there only while that park's run is on (Stu, 2026-12-03): free skiing past a park shows none.
  let finishPaint: THREE.MeshBasicMaterial | null = null
  finishes.forEach((finish, i) => {
    const line = finishGeometry(finish, overlay, baseHeight)
    if (line) {
      if (!finishPaint) {
        finishPaint = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
        // The hill is drawn coarser than it is ridden (5 m or 10 m triangles far off, on phones everywhere), and in a
        // dip that mesh lies above the true snow and buried the paint. So the paint is depth tested as if it lay a few
        // percent of its distance nearer the camera: nothing up close, enough at range to clear the coarse mesh.
        finishPaint.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
        vec4 finishPulled = projectionMatrix * vec4(mvPosition.xyz * ${(1 - FINISH_PAINT.pull).toFixed(3)}, 1.0);
        gl_Position.z = finishPulled.z / finishPulled.w * gl_Position.w;`,
          )
        }
        disposables.push(finishPaint)
      }
      const mesh = new THREE.Mesh(line, finishPaint)
      mesh.name = 'park-finish'
      mesh.renderOrder = 1
      mesh.visible = false
      disposables.push(line)
      group.add(mesh)
      finishParts[i].push(mesh)
    }
    // Facing up the hill, toward the rider coming down.
    const yaw = Math.atan2(-finish.dirX, -finish.dirZ)
    for (const across of [finish.left - FINISH_BOARD.outside, finish.right + FINISH_BOARD.outside]) {
      const board = addSign(finishSignTexture(), finish.x - finish.dirZ * across, finish.z + finish.dirX * across, yaw, true)
      if (!board) continue
      board.name = 'park-finish-board'
      board.visible = false
      finishBoards.set(board, i)
      finishParts[i].push(board)
    }
  })

  const metal = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.85, roughness: 0.3 })
  const post = new THREE.MeshStandardMaterial({ color: 0x2b2f35, metalness: 0.4, roughness: 0.6 })
  const boxTop = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.35 })
  const boxSide = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.6 })
  disposables.push(metal, post, boxTop, boxSide)
  // Rails, posts and boxes are static: bake them into one mesh per material
  // (a box segment used to cost six draw calls, one per face).
  const hardware = createStaticBatch()
  // The school bus (Stu, 2026-12-02): a box you ride on the roof, drawn as a bus.
  const buses = new Set(overlay.features.flatMap((f, i) => (f.spec.look === 'bus' ? [`rail/${i}`] : [])))
  for (const rail of overlay.rails) {
    if (buses.has(rail.id)) {
      const bus = createBus(rail, baseHeight)
      group.add(bus.object)
      disposables.push(...bus.disposables)
    } else if (rail.kind === 'box') addBox(hardware, rail, baseHeight, boxTop, boxSide)
    else addRail(hardware, rail, baseHeight, metal, post)
  }
  for (const mesh of hardware.build(true)) {
    mesh.name = 'park-hardware'
    mesh.receiveShadow = mesh.material === boxTop || mesh.material === boxSide
    disposables.push(mesh.geometry)
    group.add(mesh)
  }

  for (const site of siteSigns) {
    addSign(parkSignTexture(site.name, site.layout, '#ffdc69'), site.x, site.z, site.yaw, true)
  }

  return {
    object: group,
    /** Near-course signage stays in the scene without drawing the whole run at once. */
    update(camera: THREE.Vector3) {
      for (const level of snowLevels) {
        const distant = distantParkSnow(level.bounds.distanceToPoint(camera), level.mesh.geometry === level.far)
        level.mesh.geometry = distant ? level.far : level.near
      }
      for (const board of boards) {
        const finish = finishBoards.get(board)
        board.visible = (finish === undefined || finishShown.includes(finish)) && board.position.distanceToSquared(camera) < 105 ** 2
      }
    },
    /**
     * Show these finishes (their places in `finishes`) and hide the rest; none hides them all, as in free
     * skiing. More than one when a park's run can end on the park beside it too.
     */
    showFinish(indexes: readonly number[]) {
      finishShown = indexes
      finishParts.forEach((parts, i) => parts.forEach((part) => (part.visible = indexes.includes(i))))
    },
    dispose() {
      for (const item of disposables) item.dispose()
    },
  }
}

function parkSignTexture(name: string, detail: string, tone: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0e2c3c'
  ctx.fillRect(0, 0, 512, 128)
  ctx.fillStyle = tone
  ctx.fillRect(0, 0, 13, 128)
  ctx.strokeStyle = '#7da2ae'
  ctx.strokeRect(19, 6, 487, 116)
  ctx.fillStyle = '#eff9fb'
  ctx.font = '750 40px system-ui'
  ctx.fillText(name, 31, 55, 457)
  ctx.fillStyle = tone
  ctx.font = '650 24px system-ui'
  ctx.fillText(detail, 32, 99, 455)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const JUMP_TONE = '#ffdc69'
const SLIDE_TONE = '#96dfd7'

/**
 * A row board: one column per lane, left to right as the rider sees them, a
 * little arrow for the way to the lane, the feature, and how to ride it. The
 * main line's column is lit.
 */
function rowSignTexture(spot: ParkSignSpot) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 188
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0e2c3c'
  ctx.fillRect(0, 0, 1024, 188)
  ctx.strokeStyle = '#7da2ae'
  ctx.lineWidth = 3
  ctx.strokeRect(6, 6, 1012, 176)
  const n = Math.max(1, spot.columns.length)
  const w = 1012 / n
  spot.columns.forEach((column, i) => {
    const x0 = 6 + i * w
    const tone = column.slide ? SLIDE_TONE : JUMP_TONE
    if (column.lane === 0 && n > 1) {
      ctx.fillStyle = '#163f54'
      ctx.fillRect(x0 + 3, 9, w - 6, 170)
    }
    if (i > 0) {
      ctx.fillStyle = '#7da2ae'
      ctx.fillRect(x0 - 1, 24, 3, 140)
    }
    // Which way the lane is: left, straight on, right.
    const ax = x0 + 34
    const ay = 62
    ctx.fillStyle = tone
    ctx.beginPath()
    if (column.lane === 1) (ctx.moveTo(ax - 14, ay), ctx.lineTo(ax + 12, ay - 15), ctx.lineTo(ax + 12, ay + 15))
    else if (column.lane === 2) (ctx.moveTo(ax + 14, ay), ctx.lineTo(ax - 12, ay - 15), ctx.lineTo(ax - 12, ay + 15))
    else (ctx.moveTo(ax, ay - 15), ctx.lineTo(ax - 15, ay + 13), ctx.lineTo(ax + 15, ay + 13))
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#eff9fb'
    ctx.font = `750 ${n > 2 ? 44 : 52}px system-ui`
    ctx.fillText(column.name, x0 + 62, 78, w - 78)
    ctx.fillStyle = tone
    ctx.font = `650 ${n > 2 ? 32 : 36}px system-ui`
    ctx.fillText(column.detail, x0 + 24, 146, w - 40)
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function featureGeometry(f: PlacedFeature, overlay: ParkOverlay, baseHeight: (x: number, z: number) => number, step: number) {
  // A jump on a pad draws its graded run-in and run-out too.
  const from = -1 - (f.padBefore ?? 0)
  const span = f.footprint + 1 + (f.padAfter ?? 0) - from
  const us = Math.ceil(span / step)
  const vs = Math.ceil((f.halfWidth * 2) / step)
  const positions: number[] = []
  const heights: number[] = []
  for (let i = 0; i <= us; i++) {
    for (let j = 0; j <= vs; j++) {
      const u = from + i * span / us
      const v = -f.halfWidth + j * f.halfWidth * 2 / vs
      const x = f.x + f.dirX * u - f.dirZ * v
      const z = f.z + f.dirZ * u + f.dirX * v
      const o = overlay.heightAt(x, z)
      const base = baseHeight(x, z)
      heights.push(o)
      positions.push(x, (Number.isFinite(base) ? base : 0) + o + 0.03, z)
    }
  }
  const indices: number[] = []
  const row = vs + 1
  for (let i = 0; i < us; i++) {
    for (let j = 0; j < vs; j++) {
      const a = i * row + j
      const b = a + 1
      const c = a + row
      const d = c + 1
      if (Math.max(heights[a], heights[b], heights[c], heights[d]) < 0.02) continue
      indices.push(a, b, c, b, d, c)
    }
  }
  if (!indices.length) return null
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  // Face up: check the first triangle's winding.
  const p = (k: number) => new THREE.Vector3(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2])
  const n = new THREE.Vector3().subVectors(p(indices[1]), p(indices[0])).cross(new THREE.Vector3().subVectors(p(indices[2]), p(indices[0])))
  if (n.y < 0) for (let k = 0; k < indices.length; k += 3) [indices[k + 1], indices[k + 2]] = [indices[k + 2], indices[k + 1]]
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** How wide a dye line is sprayed, metres along the jump, and how far it lies over the drawn snow. */
const DYE = { lip: 0.4, knuckle: 0.3, lift: 0.07, inset: 0.25, step: 0.5 } as const

/** Where a jump's dye lines go: across it at `u` metres down its axis, `half` metres either side, `wide` along. */
export function dyeLineSpots(f: PlacedFeature): { u: number; half: number; wide: number }[] {
  if (!f.lip) return []
  const { ramp, knuckle } = jumpShape(f.spec, f.baseDeg ?? 0)
  const half = (f.spec.width ?? 6) / 2 - DYE.inset
  // The lip's line stops short of the edge: the last cell of drawn snow there is cut straight across the lip.
  const spots: { u: number; half: number; wide: number }[] = [{ u: ramp - 0.45 - DYE.lip, half, wide: DYE.lip }]
  if ((f.spec.deck ?? 0) > 3) spots.push({ u: knuckle - DYE.knuckle / 2, half, wide: DYE.knuckle })
  return spots
}

/** Every jump's dye lines as one mesh of thin strips lying on the shaped snow. */
function dyeGeometry(overlay: ParkOverlay, baseHeight: (x: number, z: number) => number) {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  for (const f of overlay.features) {
    for (const { u, half, wide } of dyeLineSpots(f)) {
      const across = Math.max(1, Math.ceil((half * 2) / DYE.step))
      const start = positions.length / 3
      for (let j = 0; j <= across; j++) {
        const v = -half + (j * half * 2) / across
        const point = (along: number) => {
          const x = f.x + f.dirX * along - f.dirZ * v
          const z = f.z + f.dirZ * along + f.dirX * v
          return new THREE.Vector3(x, baseHeight(x, z) + overlay.heightAt(x, z) + DYE.lift, z)
        }
        const a = point(u)
        const b = point(u + wide)
        // Lit like the snow under it: the normal is the strip's own, up from the slope along the jump.
        const down = b.clone().sub(a)
        const normal = new THREE.Vector3(-f.dirZ, 0, f.dirX).cross(down).normalize()
        if (normal.y < 0) normal.negate()
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z)
        normals.push(normal.x, normal.y, normal.z, normal.x, normal.y, normal.z)
        if (j < across) {
          const k = start + j * 2
          indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
        }
      }
    }
  }
  if (!indices.length || positions.some((n) => !Number.isFinite(n))) return null
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  return geometry
}

/**
 * The finish line: two rows of squares this big, a red edge either side, lying this far over the hill's snow (less
 * over shaped park snow, which is drawn finer), and depth tested this share of its distance nearer the camera.
 */
export const FINISH_PAINT = { square: 1.2, edge: 0.35, lift: 0.12, parkLift: 0.07, pull: 0.07 } as const
const FINISH_DARK = [0.07, 0.08, 0.1] as const
const FINISH_RED = [0.85, 0.15, 0.17] as const

/** A park's finish line: a chequered band across the snow between two red edges. */
function finishGeometry(f: ParkFinish, overlay: ParkOverlay, baseHeight: (x: number, z: number) => number) {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const { square, edge } = FINISH_PAINT
  const point = (along: number, across: number) => {
    const x = f.x + f.dirX * along - f.dirZ * across
    const z = f.z + f.dirZ * along + f.dirX * across
    const fill = overlay.heightAt(x, z)
    const lift = FINISH_PAINT.lift + (FINISH_PAINT.parkLift - FINISH_PAINT.lift) * Math.min(1, Math.max(0, fill) / 0.5)
    return [x, baseHeight(x, z) + fill + lift, z] as const
  }
  const quad = (u0: number, u1: number, v0: number, v1: number, color: readonly [number, number, number]) => {
    const k = positions.length / 3
    for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]] as const) {
      positions.push(...point(u, v))
      colors.push(...color)
    }
    indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
  }
  // The band starts on the finish and runs down the hill from it: crossing its top edge ends the run.
  const count = Math.max(2, Math.round((f.right - f.left) / square))
  const wide = (f.right - f.left) / count
  for (let i = 0; i < count; i++) {
    const v0 = f.left + i * wide
    quad(0, edge, v0, v0 + wide, FINISH_RED)
    quad(edge + square * 2, edge * 2 + square * 2, v0, v0 + wide, FINISH_RED)
    for (let row = 0; row < 2; row++) if ((i + row) % 2 === 0) quad(edge + row * square, edge + (row + 1) * square, v0, v0 + wide, FINISH_DARK)
  }
  if (!indices.length || positions.some((n) => !Number.isFinite(n))) return null
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}

function finishSignTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#d8262c'
  ctx.fillRect(0, 0, 512, 128)
  // A chequered strip along the bottom, as on the race finish banner.
  for (let i = 0; i < 32; i++) {
    for (let row = 0; row < 2; row++) {
      ctx.fillStyle = (i + row) % 2 ? '#1b1f24' : '#ffffff'
      ctx.fillRect(i * 16, 96 + row * 16, 16, 16)
    }
  }
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '900 76px system-ui, sans-serif'
  ctx.fillText('FINISH', 256, 52)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

type Batch = ReturnType<typeof createStaticBatch>

function addRail(batch: Batch, rail: Rail, baseHeight: (x: number, z: number) => number, metal: THREE.Material, postMaterial: THREE.Material) {
  const points = rail.points.map((p) => new THREE.Vector3(p.x, p.y - 0.04, p.z))
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.05), points.length * 2, 0.045, 8)
  batch.add(tube, metal, new THREE.Matrix4())
  tube.dispose()
  const postGeometry = new THREE.CylinderGeometry(0.04, 0.05, 1, 6)
  const addPost = (top: THREE.Vector3) => {
    const ground = baseHeight(top.x, top.z)
    if (!Number.isFinite(ground)) return
    const height = Math.max(0.1, top.y - ground + 0.3)
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(top.x, ground - 0.3 + height / 2, top.z),
      new THREE.Quaternion(),
      new THREE.Vector3(1, height, 1),
    )
    batch.add(postGeometry, postMaterial, matrix)
  }
  for (let i = 0; i < points.length; i += 4) addPost(points[i])
  addPost(points[points.length - 1])
  postGeometry.dispose()
}

function addBox(batch: Batch, rail: Rail, baseHeight: (x: number, z: number) => number, top: THREE.Material, side: THREE.Material) {
  const place = new THREE.Object3D()
  for (let i = 1; i < rail.points.length; i++) {
    const a = rail.points[i - 1]
    const b = rail.points[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    const ground = Math.min(baseHeight(a.x, a.z), baseHeight(b.x, b.z))
    const midY = (a.y + b.y) / 2
    const depth = Math.max(0.2, midY - ground + 0.3)
    place.position.set((a.x + b.x) / 2, midY - depth / 2, (a.z + b.z) / 2)
    place.lookAt(b.x, b.y - depth / 2, b.z)
    place.updateMatrix()
    const slab = new THREE.BoxGeometry(rail.width, depth, length + 0.02)
    // BoxGeometry groups: +x, -x, +y (the plastic top), -y, +z, -z.
    for (const [index, faces] of slab.groups.entries()) {
      const part = faceGroup(slab, faces.start, faces.count)
      batch.add(part, index === 2 ? top : side, place.matrix)
      part.dispose()
    }
    slab.dispose()
  }
}

/** Side of a school bus: yellow, a band of dark windows, black rub rails and the lettering. */
function busSideTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f2b705'
  ctx.fillRect(0, 0, 1024, 256)
  // Windows: a row of panes with yellow pillars between.
  ctx.fillStyle = '#1b2530'
  for (let x = 40; x < 980; x += 78) ctx.fillRect(x, 26, 66, 82)
  ctx.fillStyle = '#20262c'
  for (const y of [132, 176, 214]) ctx.fillRect(0, y, 1024, 7)
  ctx.fillStyle = '#20262c'
  ctx.font = '700 40px system-ui'
  ctx.fillText('SCHOOL BUS', 380, 166)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/**
 * A school bus under a box's slide line: the roof is the slide (at the box
 * top), the body hangs below it along the slope, on four half-buried wheels.
 */
function createBus(rail: Rail, baseHeight: (x: number, z: number) => number) {
  const object = new THREE.Group()
  object.name = 'park-bus'
  const a = rail.points[0]
  const b = rail.points[rail.points.length - 1]
  const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  const width = rail.width
  const height = 2.5
  const sideTexture = busSideTexture()
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.55 })
  const side = new THREE.MeshStandardMaterial({ map: sideTexture, roughness: 0.55 })
  const roof = new THREE.MeshStandardMaterial({ color: 0xe9e4d2, roughness: 0.5 })
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 })
  // Box faces: +x, -x (the sides), +y (roof), -y, +z, -z (the ends).
  const shell = new THREE.BoxGeometry(width, height, length)
  shell.clearGroups()
  shell.addGroup(0, 12, 0)
  shell.addGroup(12, 6, 1)
  shell.addGroup(18, 18, 2)
  const body = new THREE.Mesh(shell, [side, roof, yellow])
  body.position.y = -height / 2
  const wheel = new THREE.CylinderGeometry(0.5, 0.5, 0.35, 14).rotateZ(Math.PI / 2)
  const wheels = new THREE.Group()
  for (const along of [-length / 2 + 2, length / 2 - 2.4]) {
    for (const across of [-width / 2 + 0.12, width / 2 - 0.12]) {
      const w = new THREE.Mesh(wheel, rubber)
      w.position.set(across, -height - 0.1, along)
      wheels.add(w)
    }
  }
  const frame = new THREE.Group()
  frame.add(body, wheels)
  // Centre of the roof, facing down the slide.
  frame.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.02, (a.z + b.z) / 2)
  frame.lookAt(b.x, b.y - 0.02, b.z)
  object.add(frame)
  for (const mesh of [body]) {
    mesh.castShadow = true
    mesh.receiveShadow = true
  }
  void baseHeight
  return { object, disposables: [body.geometry, wheel, sideTexture, yellow, side, roof, rubber] as { dispose(): void }[] }
}

/** One group of an indexed geometry as its own indexed geometry (shares nothing). */
function faceGroup(geometry: THREE.BufferGeometry, start: number, count: number) {
  const part = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute.clone())
  part.setIndex(Array.from(geometry.index!.array.slice(start, start + count)))
  return part
}
