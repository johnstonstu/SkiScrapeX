import * as THREE from 'three'
import type { SkipLane } from '../../world/skipLanes'

const LIFT = 0.3
/** The warning board up the trail: post height and board size, metres. */
const SIGN_POST = 2.6
const SIGN_W = 2.6
const SIGN_H = 1.5
const BLUE = 0x1aa3ff
/**
 * The lane's paint: a pale, lit blue so it shades with the snow around it
 * instead of glowing as a flat slab (eyesore list, 2026-12-09: "a flat,
 * saturated blue slab").
 */
const PAINT = 0x6fb2e8
const PAINT_OPACITY = 0.32

/** A canvas texture with a line or two of bold text on blue. */
function textTexture(lines: string[], width: number, height: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  g.fillStyle = '#0b6fb8'
  g.fillRect(0, 0, width, height)
  g.strokeStyle = '#ffffff'
  g.lineWidth = Math.round(height * 0.05)
  g.strokeRect(g.lineWidth, g.lineWidth, width - g.lineWidth * 2, height - g.lineWidth * 2)
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const size = (height * 0.62) / lines.length
  lines.forEach((line, i) => {
    let px = Math.round(i === 0 ? size : size * 0.8)
    g.font = `800 ${px}px Helvetica, Arial, sans-serif`
    // Shrink a line that would run past the border.
    const room = width * 0.88
    const wide = g.measureText(line).width
    if (wide > room) {
      px = Math.floor((px * room) / wide)
      g.font = `800 ${px}px Helvetica, Arial, sans-serif`
    }
    g.fillText(line, width / 2, (height * (i + 0.5)) / lines.length)
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/**
 * Lift lanes on the traverses (world/skipLanes.ts): a pale blue strip painted
 * down one side of the trail with white edges and up arrows, and a board up the
 * trail that warns it is coming. Distinct from the orange boosters in the middle
 * of the track. The pole-and-banner gate that stood over the lane's start went
 * the way of the booster gates (Stu, 2026-12-09: "they kind of just are an
 * eyesore"); the arrows and the board say where the lane is.
 */
export function createLiftLaneView(lanes: readonly SkipLane[], heightAt: (x: number, z: number) => number) {
  const group = new THREE.Group()
  group.name = 'lift-lanes'
  const y = (x: number, z: number) => {
    const h = heightAt(x, z)
    return (Number.isFinite(h) ? h : 0) + LIFT
  }
  const strip = { positions: [] as number[], indices: [] as number[] }
  const marks = { positions: [] as number[], indices: [] as number[] }
  const quad = (into: typeof strip, corners: [number, number][], lift = 0) => {
    const base = into.positions.length / 3
    for (const [x, z] of corners) into.positions.push(x, y(x, z) + lift, z)
    into.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const signs: { at: THREE.Vector3; yaw: number; base: THREE.Vector3 }[] = []

  for (const lane of lanes) {
    const pts = lane.points
    const across = (p: SkipLane['points'][number], d: number): [number, number] => [p.x - p.dirZ * d, p.z + p.dirX * d]
    const along = (p: SkipLane['points'][number], s: number, d: number): [number, number] => [p.x + p.dirX * s - p.dirZ * d, p.z + p.dirZ * s + p.dirX * d]
    const hw = lane.halfWidth
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      quad(strip, [across(a, -hw), across(b, -hw), across(b, hw), across(a, hw)])
      // Dashed white edges: every other piece.
      if (i % 2) for (const edge of [-hw, hw]) quad(marks, [across(a, edge - 0.18), across(b, edge - 0.18), across(b, edge + 0.18), across(a, edge + 0.18)], 0.02)
    }
    // Up arrows down the middle: a stem and a head, every 10 m.
    for (let i = 2; i < pts.length - 3; i += 4) {
      const p = pts[i]
      quad(marks, [along(p, 0, -0.45), along(p, 3.2, -0.45), along(p, 3.2, 0.45), along(p, 0, 0.45)], 0.02)
      quad(marks, [along(p, 3.0, -1.9), along(p, 5.2, 0), along(p, 5.2, 0), along(p, 3.0, 1.9)], 0.02)
    }
    const ground = y(lane.sign.x, lane.sign.z) - LIFT
    signs.push({ at: new THREE.Vector3(lane.sign.x, ground + SIGN_POST, lane.sign.z), yaw: Math.atan2(lane.sign.dirX, lane.sign.dirZ), base: new THREE.Vector3(lane.sign.x, ground, lane.sign.z) })
  }

  const disposables: { dispose(): void }[] = []
  const surface = (into: typeof strip, material: THREE.Material, name: string, order: number) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(into.positions, 3))
    geometry.setIndex(into.indices)
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.renderOrder = order
    disposables.push(geometry, material)
    group.add(mesh)
  }
  // Lit, so the paint takes the slope's light and shadow like the snow under it.
  const decal = (color: number, opacity: number, offset: number) =>
    new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset })
  const paint = decal(PAINT, PAINT_OPACITY, -2)
  surface(strip, paint, 'lift-lane-strip', 2)
  surface(marks, decal(0xffffff, 0.85, -3), 'lift-lane-marks', 3)
  for (const mesh of group.children) (mesh as THREE.Mesh).geometry.computeVertexNormals()

  if (lanes.length) {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.6 })
    const pole = new THREE.CylinderGeometry(0.1, 0.1, SIGN_POST, 6)
    pole.translate(0, SIGN_POST / 2, 0)
    const posts = new THREE.InstancedMesh(pole, white, signs.length)
    posts.name = 'lift-lane-posts'
    signs.forEach((s, i) => posts.setMatrixAt(i, m.makeTranslation(s.base.x, s.base.y, s.base.z)))
    posts.instanceMatrix.needsUpdate = true
    group.add(posts)
    disposables.push(pole, white)

    // Boards: one textured box each, the text on both faces.
    const signTex = textTexture(['LIFT LANE', 'Quickdraw · 100 m'], 512, 288)
    const edge = new THREE.MeshStandardMaterial({ color: BLUE, roughness: 0.6 })
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissive: 0x0b3a66, emissiveIntensity: 0.2 })
    const box = new THREE.BoxGeometry(1, 1, 0.08)
    // BoxGeometry orders the four rim faces before the two printed faces.
    // Each contiguous material can be submitted once across all instances.
    box.clearGroups()
    box.addGroup(0, 24, 0)
    box.addGroup(24, 12, 1)
    const boards = new THREE.InstancedMesh(box, [edge, signMat], signs.length)
    boards.name = 'lift-lane-signs'
    signs.forEach((s, i) => boards.setMatrixAt(i, m.compose(s.at, q.setFromAxisAngle(up, s.yaw), new THREE.Vector3(SIGN_W, SIGN_H, 1))))
    boards.instanceMatrix.needsUpdate = true
    group.add(boards)
    disposables.push(box, signTex, edge, signMat)
  }

  return {
    object: group,
    /** Pulse the paint. `time` in seconds. */
    update(time: number) {
      paint.opacity = PAINT_OPACITY + 0.06 * Math.sin(time * 3)
    },
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}
