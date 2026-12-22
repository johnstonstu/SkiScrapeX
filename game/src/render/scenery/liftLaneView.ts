import * as THREE from 'three'
import type { SkipLane } from '../../world/skipLanes'

const LIFT = 0.3
/** The gate over the lane's start: pole height and banner depth, metres. */
const GATE_HEIGHT = 4.6
const BANNER = 1.3
/** The warning board up the trail: post height and board size, metres. */
const SIGN_POST = 2.6
const SIGN_W = 2.6
const SIGN_H = 1.5
const BLUE = 0x1aa3ff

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
 * Lift lanes on the traverses (world/skipLanes.ts): a blue strip painted down
 * one side of the trail with white edges and up arrows, a blue banner over its
 * start ("Lift lane · Quickdraw") and a board up the trail that warns it is
 * coming. Distinct from the orange boosters in the middle of the track.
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
  const poles: THREE.Vector3[] = []
  const gates: { at: THREE.Vector3; yaw: number; width: number }[] = []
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
    const first = pts[0]
    let top = -Infinity
    for (const side of [-1, 1]) {
      const [px, pz] = across(first, side * (hw + 0.4))
      const ground = y(px, pz) - LIFT
      top = Math.max(top, ground)
      poles.push(new THREE.Vector3(px, ground, pz))
    }
    gates.push({ at: new THREE.Vector3(first.x, top + GATE_HEIGHT - BANNER / 2, first.z), yaw: Math.atan2(first.dirX, first.dirZ), width: hw * 2 + 0.8 })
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
  const decal = (color: number, opacity: number, offset: number) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset })
  const paint = decal(BLUE, 0.55, -2)
  surface(strip, paint, 'lift-lane-strip', 2)
  surface(marks, decal(0xffffff, 0.9, -3), 'lift-lane-marks', 3)

  if (lanes.length) {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.6 })
    const pole = new THREE.CylinderGeometry(0.1, 0.1, GATE_HEIGHT, 6)
    pole.translate(0, GATE_HEIGHT / 2, 0)
    const gatePoles = new THREE.InstancedMesh(pole, white, poles.length + signs.length)
    gatePoles.name = 'lift-lane-poles'
    poles.forEach((p, i) => gatePoles.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)))
    // Sign posts are the same pole, shorter.
    signs.forEach((s, i) => gatePoles.setMatrixAt(poles.length + i, m.compose(s.base, q.identity(), new THREE.Vector3(1, SIGN_POST / GATE_HEIGHT, 1))))
    gatePoles.instanceMatrix.needsUpdate = true
    group.add(gatePoles)
    disposables.push(pole, white)

    // Banners and boards: one textured box each, the text on both faces.
    const bannerTex = textTexture(['LIFT LANE · QUICKDRAW'], 1024, 128)
    const signTex = textTexture(['LIFT LANE', 'Quickdraw · 100 m'], 512, 288)
    const edge = new THREE.MeshStandardMaterial({ color: BLUE, roughness: 0.6 })
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.7, emissive: 0x0b3a66, emissiveIntensity: 0.25 })
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissive: 0x0b3a66, emissiveIntensity: 0.2 })
    const box = new THREE.BoxGeometry(1, 1, 0.08)
    // BoxGeometry orders the four rim faces before the two printed faces.
    // Each contiguous material can be submitted once across all instances.
    box.clearGroups()
    box.addGroup(0, 24, 0)
    box.addGroup(24, 12, 1)
    const banners = new THREE.InstancedMesh(box, [edge, bannerMat], gates.length)
    banners.name = 'lift-lane-banners'
    gates.forEach((g, i) => banners.setMatrixAt(i, m.compose(g.at, q.setFromAxisAngle(up, g.yaw), new THREE.Vector3(g.width, BANNER, 1))))
    banners.instanceMatrix.needsUpdate = true
    const boards = new THREE.InstancedMesh(box, [edge, signMat], signs.length)
    boards.name = 'lift-lane-signs'
    signs.forEach((s, i) => boards.setMatrixAt(i, m.compose(s.at, q.setFromAxisAngle(up, s.yaw), new THREE.Vector3(SIGN_W, SIGN_H, 1))))
    boards.instanceMatrix.needsUpdate = true
    group.add(banners, boards)
    disposables.push(box, bannerTex, signTex, edge, bannerMat, signMat)
  }

  return {
    object: group,
    /** Pulse the paint. `time` in seconds. */
    update(time: number) {
      paint.opacity = 0.45 + 0.15 * Math.sin(time * 3)
    },
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}
