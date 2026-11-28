/**
 * Course markers for a timed run, so the way down reads at a glance:
 *
 * - direction flags in pairs down both edges of every stretch with no gates,
 *   red on the racer's left and green on the right as on a real speed course,
 *   each a pennant pointing in at the lane;
 * - a blue dye line on the snow joining the flags of each edge;
 * - chevron boards on the outside of each hard bend;
 * - for runs with no race-day dressing of their own (timed runs, slaloms), a
 *   finish banner on two posts.
 *
 * Built when the run starts and removed when it ends, like the event dressing.
 * The marker over the next gate lives with the gates (goalsView.ts).
 */
import * as THREE from 'three'
import { bendBoards, edgeFlags, openSpans, type FlagFits } from '../../world/courseMarks'
import type { Gate } from '../../world/challenges'
import { pointAlong, polylineLength, type Point2 } from '../../world/resort'

type HeightAt = (x: number, z: number) => number

const LEFT_RED = 0xd8262c
const RIGHT_GREEN = 0x1f9d4d
const DYE_BLUE = 0x2f6fe0
const POLE_HEIGHT = 1.7
/** Pennant: this wide and tall, its top at the top of the pole. */
const PENNANT_WIDTH = 0.95
const PENNANT_HEIGHT = 0.6
const DYE_WIDTH = 0.32
/** Flags further apart than this along one edge are not joined by dye (a flag was left out between them). */
const DYE_MAX_GAP = 26

export interface CourseViewSpec {
  line: Point2[]
  gates: readonly Gate[]
  /** Half width of the flagged lane, metres. */
  halfWidth: number
  /** Leave this much of the top and bottom bare (start house, finish fencing), metres. */
  clearStart?: number
  clearEnd?: number
  /** A finish banner at the end of the line (runs without event dressing). */
  finish?: string
  /** Refuses a flag spot in trees, on a building or down a bank. */
  fits?: FlagFits
}

/** Black chevrons on race yellow, pointing right (mirrored for a left bend). */
function chevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 128
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f0c419'
  g.fillRect(0, 0, 384, 128)
  g.fillStyle = '#1b1f24'
  for (let i = 0; i < 3; i++) {
    const x = 34 + i * 116
    g.beginPath()
    g.moveTo(x, 14)
    g.lineTo(x + 44, 14)
    g.lineTo(x + 92, 64)
    g.lineTo(x + 44, 114)
    g.lineTo(x, 114)
    g.lineTo(x + 48, 64)
    g.closePath()
    g.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function bannerTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 160
  const g = canvas.getContext('2d')!
  g.fillStyle = '#d8262c'
  g.fillRect(0, 0, 1024, 160)
  // A chequered strip along the bottom.
  for (let i = 0; i < 64; i++) {
    for (let row = 0; row < 2; row++) {
      g.fillStyle = (i + row) % 2 ? '#1b1f24' : '#ffffff'
      g.fillRect(i * 16, 128 + row * 16, 16, 16)
    }
  }
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '900 96px system-ui, sans-serif'
  g.fillText(text, 512, 66)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function createCourseView(spec: CourseViewSpec, heightAt: HeightAt) {
  const { line, halfWidth, fits } = spec
  const length = polylineLength(line)
  const group = new THREE.Group()
  group.name = 'course'
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x)

  const spans = openSpans(length, spec.gates, spec.clearStart ?? 0, length - (spec.clearEnd ?? 0))
  const flags = edgeFlags(line, spans, halfWidth, fits)

  // Flags: a pole and a pennant each, one instanced mesh per colour.
  const poleGeometry = keep(new THREE.CylinderGeometry(0.03, 0.035, POLE_HEIGHT, 6).translate(0, POLE_HEIGHT / 2, 0))
  // The pennant hangs off the pole toward +X; each instance is turned so +X points in at the lane.
  const pennantGeometry = keep(new THREE.BufferGeometry())
  pennantGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.03, POLE_HEIGHT, 0, 0.03, POLE_HEIGHT - PENNANT_HEIGHT, 0, PENNANT_WIDTH, POLE_HEIGHT - PENNANT_HEIGHT / 2, 0], 3),
  )
  pennantGeometry.computeVertexNormals()
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const position = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)
  const up = new THREE.Vector3(0, 1, 0)
  for (const side of [-1, 1] as const) {
    const mine = flags.filter((flag) => flag.side === side)
    if (!mine.length) continue
    const colour = side < 0 ? LEFT_RED : RIGHT_GREEN
    const material = keep(new THREE.MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.3, side: THREE.DoubleSide }))
    const poles = new THREE.InstancedMesh(poleGeometry, material, mine.length)
    const pennants = new THREE.InstancedMesh(pennantGeometry, material, mine.length)
    mine.forEach((flag, i) => {
      // Local +X to the inward normal: right of travel is (-dirZ, dirX), so inward is that times -side.
      const inX = flag.dirZ * side
      const inZ = -flag.dirX * side
      quaternion.setFromAxisAngle(up, Math.atan2(-inZ, inX))
      position.set(flag.x, heightAt(flag.x, flag.z) - 0.1, flag.z)
      matrix.compose(position, quaternion, one)
      poles.setMatrixAt(i, matrix)
      pennants.setMatrixAt(i, matrix)
    })
    poles.castShadow = true
    for (const mesh of [poles, pennants]) {
      // Instances run the length of the course: one bounding sphere would cull them wrongly.
      mesh.frustumCulled = false
      group.add(mesh)
      disposables.push(mesh)
    }
  }

  // Blue dye on the snow joining the flags of each edge.
  {
    const positions: number[] = []
    const indices: number[] = []
    const strip = (points: { x: number; z: number; dirX: number; dirZ: number }[]) => {
      const base = positions.length / 3
      points.forEach((p, i) => {
        const ax = -p.dirZ * (DYE_WIDTH / 2)
        const az = p.dirX * (DYE_WIDTH / 2)
        for (const k of [-1, 1]) {
          const x = p.x + ax * k
          const z = p.z + az * k
          positions.push(x, heightAt(x, z) + 0.05, z)
        }
        if (i) indices.push(base + (i - 1) * 2, base + i * 2, base + (i - 1) * 2 + 1, base + (i - 1) * 2 + 1, base + i * 2, base + i * 2 + 1)
      })
    }
    for (const side of [-1, 1] as const) {
      const mine = flags.filter((flag) => flag.side === side)
      let run: { x: number; z: number; dirX: number; dirZ: number }[] = []
      const flush = () => {
        if (run.length > 1) strip(run)
        run = []
      }
      mine.forEach((flag, i) => {
        const before = mine[i - 1]
        if (!before || flag.s - before.s > DYE_MAX_GAP || flag.s < before.s) {
          flush()
          run.push(flag)
          return
        }
        // Follow the snow between two flags: a point every 3 m or so.
        const steps = Math.max(1, Math.round((flag.s - before.s) / 3))
        for (let k = 1; k <= steps; k++) {
          const t = k / steps
          const s = before.s + (flag.s - before.s) * t
          const out = before.out + (flag.out - before.out) * t
          const [cx, cz] = pointAlong(line, s)
          const dirX = before.dirX + (flag.dirX - before.dirX) * t
          const dirZ = before.dirZ + (flag.dirZ - before.dirZ) * t
          const n = Math.hypot(dirX, dirZ) || 1
          run.push({ x: cx - (dirZ / n) * side * out, z: cz + (dirX / n) * side * out, dirX: dirX / n, dirZ: dirZ / n })
        }
      })
      flush()
    }
    if (indices.length) {
      const geometry = keep(new THREE.BufferGeometry())
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      const material = keep(
        new THREE.MeshBasicMaterial({ color: DYE_BLUE, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      )
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = 'course-dye'
      mesh.frustumCulled = false
      mesh.renderOrder = 1
      group.add(mesh)
    }
  }

  // Chevron boards on the outside of each hard bend.
  const boards = bendBoards(line, halfWidth + 2, fits, spec.clearStart ?? 0, length - (spec.clearEnd ?? 0))
  if (boards.length) {
    const boardGeometry = keep(new THREE.PlaneGeometry(2.7, 0.9))
    const postGeometry = keep(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6).translate(0, 0.95, 0))
    const postMaterial = keep(new THREE.MeshLambertMaterial({ color: 0x2a2d31 }))
    const right = keep(chevronTexture())
    const left = keep(right.clone())
    left.wrapS = THREE.RepeatWrapping
    left.repeat.x = -1
    left.offset.x = 1
    left.needsUpdate = true
    const materials = {
      [-1]: keep(new THREE.MeshLambertMaterial({ map: left, emissive: 0x4a3c06, side: THREE.DoubleSide })),
      [1]: keep(new THREE.MeshLambertMaterial({ map: right, emissive: 0x4a3c06, side: THREE.DoubleSide })),
    }
    for (const board of boards) {
      const y = heightAt(board.x, board.z)
      const mesh = new THREE.Mesh(boardGeometry, materials[board.turn])
      mesh.position.set(board.x, y + 1.45, board.z)
      mesh.rotation.y = board.yaw
      mesh.castShadow = true
      group.add(mesh)
      for (const k of [-1, 1]) {
        const post = new THREE.Mesh(postGeometry, postMaterial)
        post.position.set(board.x + Math.cos(board.yaw) * k * 1.2, y - 0.1, board.z - Math.sin(board.yaw) * k * 1.2)
        group.add(post)
      }
    }
  }

  // A finish banner across the end of the line.
  if (spec.finish) {
    const span = Math.max(12, halfWidth * 2)
    const [ex, ez] = line[line.length - 1]
    const [bx, bz] = pointAlong(line, Math.max(0, length - 6))
    const n = Math.hypot(ex - bx, ez - bz) || 1
    const dirX = (ex - bx) / n
    const dirZ = (ez - bz) / n
    const ends = [-1, 1].map((k) => ({ x: ex - dirZ * k * (span / 2), z: ez + dirX * k * (span / 2) }))
    const base = Math.max(...ends.map((e) => heightAt(e.x, e.z)))
    const banner = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(span, span * 0.16)),
      keep(new THREE.MeshLambertMaterial({ map: keep(bannerTexture(spec.finish)), side: THREE.DoubleSide })),
    )
    banner.position.set(ex, base + 4.2, ez)
    // Face up the hill, toward the racer coming down.
    banner.rotation.y = Math.atan2(-dirX, -dirZ)
    group.add(banner)
    const postGeometry = keep(new THREE.CylinderGeometry(0.1, 0.12, 1, 8).translate(0, 0.5, 0))
    const postMaterial = keep(new THREE.MeshLambertMaterial({ color: 0x2a2d31 }))
    for (const end of ends) {
      const post = new THREE.Mesh(postGeometry, postMaterial)
      const y = heightAt(end.x, end.z)
      post.position.set(end.x, y - 0.2, end.z)
      post.scale.y = base + 4.2 + span * 0.08 - y + 0.2
      post.castShadow = true
      group.add(post)
    }
  }

  return {
    object: group,
    /** Counts, for tests. */
    flags: flags.length,
    boards: boards.length,
    dispose() {
      for (const item of disposables) item.dispose()
    },
  }
}

export type CourseView = ReturnType<typeof createCourseView>
