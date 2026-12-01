import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'
import { HUT_DECK, HUT_SIZE, HUT_SLED } from '../../world/village'

/**
 * The Billy Goat Hut: the log cabin beside the top of Quickdraw, now the ski
 * patrol's. Built to its mapped footprint (`width` across the door end,
 * `depth` along the ridge), door and deck toward the lift: log walls, a
 * snow-loaded gable roof that reaches out over the deck, a stovepipe, the
 * hut's name under the gable, a "Ski Patrol / First Aid" board by the door and
 * a patrol snowmobile parked alongside. Origin on the ground at the middle of
 * the footprint, +Z out of the door.
 */
export function billyGoatHut(width: number = HUT_SIZE.width, depth: number = HUT_SIZE.depth) {
  const hut = new THREE.Group()
  const logs = new THREE.MeshStandardMaterial({ color: '#6e4a2f', roughness: 0.9 })
  const dark = new THREE.MeshStandardMaterial({ color: '#3a281b', roughness: 0.9 })
  const plank = new THREE.MeshStandardMaterial({ color: '#8a6a48', roughness: 0.9 })
  const snow = new THREE.MeshStandardMaterial({ color: '#eef3f7', roughness: 0.95 })
  const glass = new THREE.MeshStandardMaterial({ color: '#f3c46a', emissive: '#6a4410', roughness: 0.3 })
  const steel = new THREE.MeshStandardMaterial({ color: '#23262a', metalness: 0.5, roughness: 0.6 })
  const red = new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.5 })
  const w = width, d = depth, h = 2.7
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    hut.add(mesh)
    return mesh
  }
  // Log courses, ends crossing at the corners.
  for (let y = 0.15; y < h; y += 0.3) {
    for (const [sx, sz, len, rot] of [[0, d / 2, w + 0.5, 0], [0, -d / 2, w + 0.5, 0], [w / 2, 0, d + 0.5, Math.PI / 2], [-w / 2, 0, d + 0.5, Math.PI / 2]] as const) {
      add(new THREE.CylinderGeometry(0.15, 0.15, len, 7), logs, sx, y, sz).rotation.set(0, rot, Math.PI / 2)
    }
  }
  // Gable roof, ridge front to back, carried out over the deck as a porch.
  const rise = 1.9, eave = 0.6
  const back = -d / 2 - 0.5, front = d / 2 + HUT_DECK.porch
  const roofShape = new THREE.Shape([new THREE.Vector2(-w / 2 - eave, 0), new THREE.Vector2(w / 2 + eave, 0), new THREE.Vector2(0, rise)])
  add(new THREE.ExtrudeGeometry(roofShape, { depth: front - back, bevelEnabled: false }), dark, 0, h, back)
  const slope = Math.atan2(rise, w / 2 + eave)
  const plane = Math.hypot(rise, w / 2 + eave)
  for (const s of [-1, 1]) {
    const cap = add(new THREE.BoxGeometry(plane + 0.1, 0.4, front - back + 0.3), snow, s * (w / 4 + eave / 2), h + rise / 2 + 0.16, (front + back) / 2)
    cap.rotation.z = -s * slope
  }
  // Porch posts under the roof's front corners.
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.18, h - HUT_DECK.height, 0.18), dark, s * (w / 2 - 0.1), (h + HUT_DECK.height) / 2, d / 2 + HUT_DECK.porch - 0.2)
  // Deck: boards on a frame, a rail either side and across the front with a gap at the steps.
  const deckZ = d / 2 + HUT_DECK.depth / 2
  add(new THREE.BoxGeometry(w + 0.4, 0.12, HUT_DECK.depth), plank, 0, HUT_DECK.height, deckZ)
  add(new THREE.BoxGeometry(w + 0.4, HUT_DECK.height, 0.12), dark, 0, HUT_DECK.height / 2, d / 2 + HUT_DECK.depth)
  const railY = HUT_DECK.height + 0.95
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.08, 0.08, HUT_DECK.depth), plank, s * (w / 2 + 0.15), railY, deckZ)
    add(new THREE.BoxGeometry(0.2, 0.1, HUT_DECK.depth), snow, s * (w / 2 + 0.15), railY + 0.09, deckZ)
    // Front rail from the corner in to the steps.
    const span = w / 2 + 0.15 - 0.9
    add(new THREE.BoxGeometry(span, 0.08, 0.08), plank, s * (0.9 + span / 2), railY, d / 2 + HUT_DECK.depth - 0.05)
    add(new THREE.BoxGeometry(span, 0.1, 0.2), snow, s * (0.9 + span / 2), railY + 0.09, d / 2 + HUT_DECK.depth - 0.05)
    for (const px of [w / 2 + 0.15, 0.9]) add(new THREE.BoxGeometry(0.1, 0.95, 0.1), plank, s * px, HUT_DECK.height + 0.47, d / 2 + HUT_DECK.depth - 0.05)
  }
  // Two steps down to the snow.
  add(new THREE.BoxGeometry(1.7, 0.16, 0.4), plank, 0, 0.16, d / 2 + HUT_DECK.depth + 0.2)
  // Door, lit windows (front and both sides), stovepipe with a cap.
  const wallZ = d / 2 + 0.16
  add(new THREE.BoxGeometry(1.0, 2.0, 0.1), dark, -0.3, HUT_DECK.height + 1.0, wallZ)
  add(new THREE.BoxGeometry(1.1, 0.8, 0.08), glass, -w / 2 + 1.25, 1.75, wallZ)
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.8, 1.3), glass, s * (w / 2 + 0.16), 1.75, -0.6)
  add(new THREE.BoxGeometry(0.08, 0.08, 0.14), steel, 0.05, HUT_DECK.height + 1.0, wallZ + 0.03)
  add(new THREE.CylinderGeometry(0.11, 0.11, 1.5, 8), steel, w / 4, h + rise * 0.5 + 0.7, -d / 4)
  add(new THREE.ConeGeometry(0.22, 0.18, 8), steel, w / 4, h + rise * 0.5 + 1.5, -d / 4)
  // The name under the gable and the patrol board beside the door.
  const name = add(new THREE.PlaneGeometry(2.6, 0.5), paintedBoard('BILLY GOAT HUT', { width: 520, height: 100, back: '#3a281b', ink: '#f1e4c4', border: '#f1e4c4' }), 0, h + 0.55, d / 2 + HUT_DECK.porch + 0.02)
  name.userData.keep = true
  const patrol = add(new THREE.PlaneGeometry(1.5, 0.95), paintedBoard(['SKI PATROL', 'FIRST AID'], { width: 480, height: 304, back: '#f6f5f0', ink: '#b3201c', border: '#b3201c', cross: true }), w / 2 - 1.25, HUT_DECK.height + 1.55, wallZ + 0.07)
  patrol.userData.keep = true
  // A drift banked against the back wall, and a pair of skis leaning by the door.
  const drift = add(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), snow, 0, 0, -d / 2 - 0.4)
  drift.scale.set(w * 0.6, 1.3, 1.8)
  for (const i of [0, 1]) add(new THREE.BoxGeometry(0.09, 1.75, 0.02), red, -w / 2 + 0.35 + i * 0.14, HUT_DECK.height + 0.9, wallZ + 0.12).rotation.x = -0.12
  const sled = snowmobile({ red, black: steel, snow })
  sled.position.set(-(w / 2 + HUT_SLED.out), 0.18, HUT_SLED.z)
  sled.rotation.y = HUT_SLED.yaw
  hut.add(sled)
  hut.name = 'billy-goat-hut'
  return hut
}

/** A patrol snowmobile, nose toward +Z, sitting on the snow: about 3 m long. */
export function snowmobile(shared: { red: THREE.Material; black: THREE.Material; snow: THREE.Material }) {
  const sled = new THREE.Group()
  const { red, black, snow } = shared
  const steel = new THREE.MeshStandardMaterial({ color: '#8d949b', metalness: 0.6, roughness: 0.4 })
  const tint = new THREE.MeshStandardMaterial({ color: '#1d2a36', roughness: 0.2, transparent: true, opacity: 0.6 })
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    sled.add(mesh)
    return mesh
  }
  add(new THREE.BoxGeometry(0.5, 0.3, 1.7), black, 0, 0.15, -0.55) // track
  add(new THREE.BoxGeometry(0.62, 0.14, 1.9), red, 0, 0.38, -0.5) // tunnel
  add(new THREE.BoxGeometry(0.46, 0.2, 1.1), black, 0, 0.55, -0.55) // seat
  add(new THREE.BoxGeometry(0.5, 0.3, 0.12), black, 0, 0.72, -1.15) // backrest
  const hood = add(new THREE.BoxGeometry(0.95, 0.42, 1.0), red, 0, 0.5, 0.75)
  hood.rotation.x = 0.16
  add(new THREE.BoxGeometry(0.9, 0.2, 0.3), red, 0, 0.36, 1.3).rotation.x = 0.5
  add(new THREE.BoxGeometry(0.7, 0.42, 0.04), tint, 0, 0.92, 0.45).rotation.x = -0.5
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 6), black, 0, 0.9, 0.22).rotation.z = Math.PI / 2
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6), steel, 0, 0.72, 0.3).rotation.x = -0.4
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 0.05, 1.25), black, s * 0.52, 0.03, 1.0) // ski
    add(new THREE.BoxGeometry(0.14, 0.05, 0.25), black, s * 0.52, 0.09, 1.68).rotation.x = -0.5 // ski tip
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), steel, s * 0.4, 0.25, 0.95).rotation.z = s * 0.55 // strut
  }
  add(new THREE.BoxGeometry(0.5, 0.06, 0.45), steel, 0, 0.5, -1.35) // rack
  add(new THREE.BoxGeometry(0.42, 0.1, 1.0), snow, 0, 0.7, -0.55) // snow on the seat
  sled.name = 'snowmobile'
  return sled
}

/** A flat painted board: one or two lines of capitals, optionally under a first-aid cross. */
function paintedBoard(text: string | string[], style: { width: number; height: number; back: string; ink: string; border: string; cross?: boolean }) {
  const canvas = document.createElement('canvas')
  canvas.width = style.width
  canvas.height = style.height
  const g = canvas.getContext('2d')!
  g.fillStyle = style.back
  g.fillRect(0, 0, style.width, style.height)
  g.strokeStyle = style.border
  g.lineWidth = 8
  g.strokeRect(8, 8, style.width - 16, style.height - 16)
  const lines = Array.isArray(text) ? text : [text]
  let top = 16
  if (style.cross) {
    const cx = style.width / 2, cy = 82, arm = 46, thick = 30
    g.fillStyle = style.ink
    g.fillRect(cx - arm, cy - thick / 2, arm * 2, thick)
    g.fillRect(cx - thick / 2, cy - arm, thick, arm * 2)
    top = 140
  }
  g.fillStyle = style.ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const rowHeight = (style.height - top - 16) / lines.length
  for (const [i, line] of lines.entries()) {
    let size = Math.floor(rowHeight * 0.78)
    g.font = `800 ${size}px system-ui, sans-serif`
    while (g.measureText(line).width > style.width - 48 && size > 18) {
      size -= 2
      g.font = `800 ${size}px system-ui, sans-serif`
    }
    g.fillText(line, style.width / 2, top + rowHeight * (i + 0.5) + 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  applyTextureBudget(texture)
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 })
}
