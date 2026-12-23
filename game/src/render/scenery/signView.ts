import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'
import { TRAIL_FACE, distantTrailSign, trailSign } from '../models/trailSign'
import { modelMaterial } from '../models/modelKit'
import type { Peak, Run } from '../../world/resort'
import { isUnnamedRun, pointAlong } from '../../world/resort'
import { gladeEntry } from '../../world/glades'

export const SYMBOL: Record<string, { shape: 'circle' | 'square' | 'diamond' | 'double'; color: string }> = {
  novice: { shape: 'circle', color: '#2e9e4a' },
  easy: { shape: 'circle', color: '#2e9e4a' },
  intermediate: { shape: 'square', color: '#2266c4' },
  advanced: { shape: 'diamond', color: '#111' },
  expert: { shape: 'double', color: '#111' },
  freeride: { shape: 'double', color: '#111' },
}

/** Trail-head signs (name and difficulty) at the top of each named run, plus peak labels. */
export interface PlaceLabel {
  name: string
  x: number
  z: number
  /** Height to float the label at, metres in the local frame. */
  y: number
  /** False: only the floating label, no timber board on the ground (the place carries its own name). */
  board?: boolean
}

/** How far down its run a trail-head board stands, and how far to the skier's right, metres. */
const SIGN = { along: 6, aside: 9, facing: 8, crowd: 30, crowdedAlong: 34, apart: 12, step: 14, tries: 5 } as const

/**
 * Where each run's trail-head board stands: a few metres down the run on the
 * skier's right. Where several runs start together (the top of Quickdraw, a
 * fork), each board moves further down its own run, so the boards fan out with
 * the runs instead of standing in one clump, and no two boards stand within
 * `apart` metres (Stu, 2026-11-28: at the top "the signage can be fixed, there's
 * just a lot of overlapping things").
 */
export function trailSignSpots(runs: readonly Run[]): Map<string, { x: number; z: number; x0: number; z0: number; x1: number; z1: number }> {
  const heads: { name: string; line: [number, number][] }[] = []
  const seen = new Set<string>()
  for (const run of runs) {
    if (run.kind !== 'line' || isUnnamedRun(run.name) || seen.has(run.name) || !run.parts[0] || run.parts[0].length < 2) continue
    seen.add(run.name)
    heads.push({ name: run.name, line: run.parts[0] })
  }
  const at = (line: [number, number][], along: number) => {
    const [x0, z0] = pointAlong(line, along)
    const [x1, z1] = pointAlong(line, along + SIGN.facing)
    const length = Math.hypot(x1 - x0, z1 - z0) || 1
    return { x: x0 - ((z1 - z0) / length) * SIGN.aside, z: z0 + ((x1 - x0) / length) * SIGN.aside, x0, z0, x1, z1 }
  }
  const spots = new Map<string, ReturnType<typeof at>>()
  for (const head of heads) {
    const [sx, sz] = head.line[0]
    const crowded = heads.some((other) => other !== head && Math.hypot(other.line[0][0] - sx, other.line[0][1] - sz) < SIGN.crowd)
    let along: number = crowded ? SIGN.crowdedAlong : SIGN.along
    let spot = at(head.line, along)
    for (let i = 0; i < SIGN.tries && [...spots.values()].some((o) => Math.hypot(o.x - spot.x, o.z - spot.z) < SIGN.apart); i++) {
      along += SIGN.step
      spot = at(head.line, along)
    }
    spots.set(head.name, spot)
  }
  return spots
}

/** Boards within this of the camera are the detailed model, metres, and how many can be at once. */
const SIGN_NEAR = { within: 55, most: 16 } as const

export function createSignView(
  runs: Run[],
  peaks: Peak[],
  heightAt: (x: number, z: number) => number,
  places: PlaceLabel[] = [],
) {
  const group = new THREE.Group()
  group.name = 'signs'
  const disposables: { dispose(): void }[] = []
  const labels: THREE.Sprite[] = []
  const trailLabels = new Set<THREE.Sprite>()
  const seen = new Set<string>()
  // Timber and snow of every board are two instanced meshes, a detailed one for the
  // few near the camera and a light one for the rest; only the painted faces (one
  // texture each) stay separate, and hide when far away.
  const panel = new THREE.PlaneGeometry(TRAIL_FACE.width, TRAIL_FACE.height)
  disposables.push(panel)
  const boards: THREE.Matrix4[] = []
  const faces: THREE.Mesh[] = []

  const spots = trailSignSpots(runs)
  for (const run of runs) {
    if (run.kind !== 'line' || isUnnamedRun(run.name) || seen.has(run.name)) continue
    seen.add(run.name)
    const spot = spots.get(run.name)
    if (!spot) continue
    const { x, z, x0, z0, x1, z1 } = spot
    const ground = heightAt(x, z)
    if (!Number.isFinite(ground)) continue
    // A timber trail-head board facing skiers coming down from above.
    const face = trailBoard(run.name, SYMBOL[run.difficulty ?? ''] ?? null, panel, disposables, boards, new THREE.Vector3(x, ground - 0.15, z), Math.atan2(-(x1 - x0), -(z1 - z0)))
    group.add(face)
    faces.push(face)
    const sprite = label(run.name, SYMBOL[run.difficulty ?? ''] ?? null, disposables)
    sprite.position.set(x, ground + 3.0, z)
    group.add(sprite)
    labels.push(sprite)
    trailLabels.add(sprite)
  }
  // Glades: the same board at the top of each glade, facing skiers dropping in.
  for (const run of runs) {
    if (run.kind !== 'area' || !run.glade || seen.has(run.name)) continue
    const entry = gladeEntry(run.parts[0], heightAt)
    if (!entry) continue
    seen.add(run.name)
    const { x, z, ground, yaw } = entry
    const face = trailBoard(run.name, SYMBOL[run.difficulty ?? ''] ?? null, panel, disposables, boards, new THREE.Vector3(x, ground - 0.15, z), yaw)
    group.add(face)
    faces.push(face)
    const sprite = label(run.name, SYMBOL[run.difficulty ?? ''] ?? null, disposables)
    sprite.position.set(x, ground + 3.0, z)
    group.add(sprite)
    labels.push(sprite)
    trailLabels.add(sprite)
  }
  // Village place names: timber board at the doorline (same kit as trail heads),
  // with the floating label for distance. Faces the approach from +Z by default.
  for (const place of places) {
    if (place.board === false) continue
    const ground = heightAt(place.x, place.z)
    if (Number.isFinite(ground)) {
      const face = trailBoard(
        place.name,
        null,
        panel,
        disposables,
        boards,
        new THREE.Vector3(place.x, ground - 0.15, place.z),
        0,
      )
      group.add(face)
      faces.push(face)
    }
  }
  const paint = modelMaterial({ roughness: 0.86, polish: 0.2 })
  const near = new THREE.InstancedMesh(trailSign(), paint, Math.min(boards.length, SIGN_NEAR.most))
  const far = new THREE.InstancedMesh(distantTrailSign(), paint, boards.length)
  boards.forEach((matrix, i) => far.setMatrixAt(i, matrix))
  near.count = 0
  near.frustumCulled = false
  near.name = 'trail-signs'
  far.name = 'trail-signs-far'
  // Bounds of every board: which of them this mesh draws changes as the camera moves.
  if (boards.length) far.computeBoundingSphere()
  for (const mesh of [near, far]) {
    mesh.castShadow = true
    group.add(mesh)
    disposables.push(mesh.geometry, mesh)
  }
  disposables.push(paint)
  const sortedAt = new THREE.Vector3(Infinity, 0, 0)
  /** Hand the boards near the camera to the detailed mesh, once every few metres of travel. */
  const sortBoards = (camera: THREE.Vector3) => {
    if (sortedAt.distanceToSquared(camera) < 9) return
    sortedAt.copy(camera)
    let n = 0
    let f = 0
    for (const matrix of boards) {
      const e = matrix.elements
      const close = (e[12] - camera.x) ** 2 + (e[13] - camera.y) ** 2 + (e[14] - camera.z) ** 2 < SIGN_NEAR.within ** 2 && n < near.instanceMatrix.count
      if (close) near.setMatrixAt(n++, matrix)
      else far.setMatrixAt(f++, matrix)
    }
    near.count = n
    near.visible = n > 0
    far.count = f
    near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true
  }
  // Peak names read from afar; standing on the summit they hang overhead behind the HUD.
  const peakLabels: THREE.Sprite[] = []
  for (const peak of peaks) {
    const ground = heightAt(peak.x, peak.z)
    if (!Number.isFinite(ground)) continue
    const sprite = label(peak.ele ? `${peak.name} · ${Math.round(peak.ele)} m` : peak.name, null, disposables)
    sprite.scale.multiplyScalar(2.5)
    sprite.position.set(peak.x, ground + 12, peak.z)
    group.add(sprite)
    peakLabels.push(sprite)
  }

  for (const place of places) {
    const sprite = label(place.name, null, disposables)
    sprite.scale.multiplyScalar(1.4)
    sprite.position.set(place.x, place.y, place.z)
    group.add(sprite)
    labels.push(sprite)
  }

  return {
    object: group,
    /** Hide trail signs far from the camera so they do not clutter the view. */
    update(camera: THREE.Vector3) {
      sortBoards(camera)
      for (const sprite of labels) {
        const d = sprite.position.distanceToSquared(camera)
        // Trail heads: the board is readable up close, so the floating label only helps from afar.
        sprite.visible = d < 260 * 260 && d > (trailLabels.has(sprite) ? 60 * 60 : 7 * 7)
      }
      for (const sprite of peakLabels) {
        const dx = sprite.position.x - camera.x
        const dz = sprite.position.z - camera.z
        sprite.visible = dx * dx + dz * dz > 150 * 150
      }
      // Painted faces only up close: past 250 m they are a few pixels and the label takes over.
      for (const face of faces) face.visible = face.position.distanceToSquared(camera) < 250 * 250
    },
    dispose() {
      for (const item of disposables) item.dispose()
    },
  }
}

/**
 * A trail-head board standing at `at` facing `yaw`: its timber goes in `boards`
 * (models/trailSign.ts), and the painted face with the run's symbol and name,
 * which has its own texture, is returned.
 */
function trailBoard(
  text: string,
  symbol: { shape: string; color: string } | null,
  panel: THREE.BufferGeometry,
  disposables: { dispose(): void }[],
  boards: THREE.Matrix4[],
  at: THREE.Vector3,
  yaw: number,
): THREE.Mesh {
  const matrix = new THREE.Matrix4().makeRotationY(yaw).setPosition(at)
  boards.push(matrix)
  const texture = new THREE.CanvasTexture(signCanvas(text, symbol, true))
  texture.colorSpace = THREE.SRGBColorSpace
  applyTextureBudget(texture)
  // Boards are mostly read at a slant, from up the run.
  texture.anisotropy = Math.max(texture.anisotropy, 4)
  const face = new THREE.MeshLambertMaterial({ map: texture })
  disposables.push(texture, face)
  const front = new THREE.Mesh(panel, face)
  front.applyMatrix4(matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, TRAIL_FACE.y, TRAIL_FACE.z)))
  return front
}

export function label(
  text: string,
  symbol: { shape: string; color: string } | null,
  disposables: { dispose(): void }[],
): THREE.Sprite {
  const texture = new THREE.CanvasTexture(signCanvas(text, symbol))
  texture.colorSpace = THREE.SRGBColorSpace
  applyTextureBudget(texture)
  const material = new THREE.SpriteMaterial({ map: texture, fog: true })
  disposables.push(texture, material)
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(4, 1, 1)
  return sprite
}

/**
 * The painted sign face: cream with the difficulty symbol and the name. A floating
 * label has a dark border; a `board` has planks and grain under the paint, a
 * routed line inside its timber frame, and the name as large as it fits.
 */
function signCanvas(text: string, symbol: { shape: string; color: string } | null, board = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const g = canvas.getContext('2d')!
  if (board) paintPlanks(g)
  else {
    g.fillStyle = '#f4efe2'
    g.strokeStyle = '#3b2e26'
    g.lineWidth = 8
    g.beginPath()
    g.roundRect(4, 4, 504, 120, 14)
    g.fill()
    g.stroke()
  }
  let left = board ? 26 : 28
  if (symbol) {
    g.fillStyle = symbol.color
    const cy = 64
    if (symbol.shape === 'circle') {
      g.beginPath()
      g.arc(left + 30, cy, 30, 0, Math.PI * 2)
      g.fill()
    } else if (symbol.shape === 'square') {
      g.fillRect(left, cy - 30, 60, 60)
    } else {
      const diamonds = symbol.shape === 'double' ? 2 : 1
      for (let i = 0; i < diamonds; i++) {
        const cx = left + 30 + i * 42
        g.beginPath()
        g.moveTo(cx, cy - 34)
        g.lineTo(cx + 26, cy)
        g.lineTo(cx, cy + 34)
        g.lineTo(cx - 26, cy)
        g.closePath()
        g.fill()
      }
      left += (diamonds - 1) * 42
    }
    left += 78
  }
  g.fillStyle = '#1f2a33'
  let size = board ? 80 : 54
  const weight = board ? 800 : 700
  g.font = `${weight} ${size}px system-ui, sans-serif`
  while (g.measureText(text).width > 512 - left - (board ? 20 : 24) && size > 26) {
    size -= 2
    g.font = `${weight} ${size}px system-ui, sans-serif`
  }
  g.textBaseline = 'middle'
  g.fillText(text, left, 66)
  return canvas
}

/** Cream paint over three planks: faint joints and grain, then a routed line round the edge. */
function paintPlanks(g: CanvasRenderingContext2D) {
  g.fillStyle = '#f4efe2'
  g.fillRect(0, 0, 512, 128)
  g.lineWidth = 1.5
  g.strokeStyle = 'rgba(120, 92, 60, 0.13)'
  for (let i = 0; i < 15; i++) {
    const y = 5 + i * 8.6
    const sway = 3 * Math.sin(i * 2.4)
    g.beginPath()
    g.moveTo(0, y)
    g.bezierCurveTo(170, y + sway, 340, y - sway, 512, y + sway * 0.5)
    g.stroke()
  }
  g.fillStyle = 'rgba(90, 66, 42, 0.28)'
  for (const y of [42, 85]) g.fillRect(0, y, 512, 1.5)
  g.strokeStyle = '#5a4430'
  g.lineWidth = 4
  g.beginPath()
  g.roundRect(9, 9, 494, 110, 8)
  g.stroke()
}
