import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'
import { HUT_DECK, HUT_SLED, type Hut } from '../../world/village'

/**
 * The Billy Goat Hut on the Quickdraw summit: a small log cabin built to its
 * OSM footprint, door wall toward the lift top (+Z here), with the name under
 * the gable, a "Ski Patrol / First Aid" board beside the door, a snowy deck
 * with a railing and steps, and the patrol snowmobile parked alongside.
 * Everything is a plain mesh; the caller merges them by material.
 */
export function billyGoatHut(hut: Pick<Hut, 'width' | 'depth'>, disposables: { dispose(): void }[]): THREE.Group {
  const group = new THREE.Group()
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x)
  const logs = keep(new THREE.MeshStandardMaterial({ color: '#6e4a2f', roughness: 0.9 }))
  const dark = keep(new THREE.MeshStandardMaterial({ color: '#3a281b', roughness: 0.9 }))
  const plank = keep(new THREE.MeshStandardMaterial({ color: '#7d5b3c', roughness: 0.92 }))
  const snow = keep(new THREE.MeshStandardMaterial({ color: '#eef3f7', roughness: 0.95 }))
  const glass = keep(new THREE.MeshStandardMaterial({ color: '#f3c46a', emissive: '#6a4410', roughness: 0.3 }))
  const metal = keep(new THREE.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.6, roughness: 0.5 }))
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.rotation.y = ry
    group.add(mesh)
    return mesh
  }

  // A little inside the footprint: the logs' round ends stick out past the corners.
  const w = Math.max(4, hut.width - 0.5), d = Math.max(4, hut.depth - 0.5), h = 2.7
  const front = d / 2
  for (let y = 0.15; y < h; y += 0.3) {
    for (const [sx, sz, len, rot] of [[0, front, w + 0.4, 0], [0, -front, w + 0.4, 0], [w / 2, 0, d + 0.4, Math.PI / 2], [-w / 2, 0, d + 0.4, Math.PI / 2]] as const) {
      const log = add(new THREE.CylinderGeometry(0.15, 0.15, len, 7), logs, sx, y, sz)
      log.rotation.set(0, rot, Math.PI / 2)
    }
  }
  // Gable roof, ridge front to back so the gable end faces the lift.
  const rise = 1.7
  const over = 0.5
  const roofShape = new THREE.Shape([new THREE.Vector2(-w / 2 - over, 0), new THREE.Vector2(w / 2 + over, 0), new THREE.Vector2(0, rise)])
  add(new THREE.ExtrudeGeometry(roofShape, { depth: d + 0.9, bevelEnabled: false }).translate(0, h, -(d + 0.9) / 2), dark, 0, 0, 0)
  const slope = Math.atan2(rise, w / 2 + over)
  const plane = Math.hypot(rise, w / 2 + over)
  for (const s of [-1, 1]) {
    const cap = add(new THREE.BoxGeometry(plane, 0.38, d + 1.1), snow, s * (w / 4 + over / 2), h + rise / 2 + 0.13, 0)
    cap.rotation.z = -s * slope
  }
  add(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 8), metal, w * 0.28, h + rise * 0.6 + 0.4, -d * 0.15)

  // Door wall: door left of centre, patrol board right of it; windows on the side walls.
  const doorX = -w * 0.22
  add(new THREE.BoxGeometry(0.95, 2.0, 0.1), dark, doorX, 1.45, front + 0.16)
  for (const side of [-1, 1]) {
    for (const along of [-0.22, 0.22]) add(new THREE.BoxGeometry(0.08, 0.7, 1.0), glass, side * (w / 2 + 0.16), 1.55, along * d)
  }
  add(new THREE.BoxGeometry(1.0, 0.7, 0.08), glass, -w * 0.25, 1.55, -front - 0.16)
  const patrol = add(new THREE.PlaneGeometry(1.5, 1.0), board(patrolCanvas(), keep), w * 0.24, 1.75, front + 0.2)
  patrol.name = 'patrol-sign'
  // Name under the gable, above the door line.
  const name = add(new THREE.PlaneGeometry(2.6, 0.55), board(nameCanvas('BILLY GOAT HUT'), keep), 0, h + 0.5, front + 0.47)
  name.name = 'hut-name'

  // The deck: plank floor level with the door sill, a skin of snow, railing with a gap for the steps.
  const floor = 0.55
  const dw = w + 0.6
  const deckZ = front + 0.2 + HUT_DECK / 2
  add(new THREE.BoxGeometry(dw, 0.16, HUT_DECK), plank, 0, floor - 0.08, deckZ)
  add(new THREE.BoxGeometry(dw - 0.2, 0.05, HUT_DECK - 0.3), snow, 0.05, floor + 0.02, deckZ + 0.1)
  const edge = front + 0.2 + HUT_DECK
  for (const px of [-dw / 2 + 0.08, dw / 2 - 0.08]) {
    for (const pz of [front + 0.3, edge - 0.08]) add(new THREE.BoxGeometry(0.14, floor + 1.0, 0.14), plank, px, (floor + 1.0) / 2, pz)
  }
  // Side rails, and the front rail either side of the steps.
  for (const px of [-dw / 2 + 0.08, dw / 2 - 0.08]) add(new THREE.BoxGeometry(0.08, 0.08, HUT_DECK), plank, px, floor + 0.95, deckZ)
  const gap = 1.3
  const leftLen = doorX - gap / 2 + dw / 2
  const rightLen = dw / 2 - (doorX + gap / 2)
  add(new THREE.BoxGeometry(leftLen, 0.08, 0.08), plank, -dw / 2 + leftLen / 2, floor + 0.95, edge - 0.08)
  add(new THREE.BoxGeometry(rightLen, 0.08, 0.08), plank, dw / 2 - rightLen / 2, floor + 0.95, edge - 0.08)
  for (const px of [doorX - gap / 2, doorX + gap / 2]) add(new THREE.BoxGeometry(0.12, floor + 1.0, 0.12), plank, px, (floor + 1.0) / 2, edge - 0.08)
  for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(gap - 0.1, 0.12, 0.35), plank, doorX, floor * (1 - (i + 1) / 3), edge + 0.18 + i * 0.35)
  // Skis stood in the snow by the rail, a patrol habit.
  const ski = keep(new THREE.MeshStandardMaterial({ color: '#d23a2a', roughness: 0.5 }))
  for (const [i, lean] of [[0, 0.08], [1, -0.05]] as const) {
    const s = add(new THREE.BoxGeometry(0.09, 1.75, 0.02), ski, dw / 2 - 0.5 - i * 0.14, 0.75, edge + 0.25)
    s.rotation.z = lean
  }

  // Drift banked against the uphill (back) wall.
  const drift = add(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), snow, 0, 0, -front - 0.4)
  drift.scale.set(w * 0.6, 1.2, 1.6)

  const sled = snowmobile(keep)
  sled.position.set(hut.width / 2 + HUT_SLED.x, 0.2, hut.depth / 2 - HUT_SLED.length / 2 + HUT_SLED.z)
  sled.rotation.y = 0.12
  group.add(sled)
  group.name = 'billy-goat-hut'
  return group
}

/** A patrol snowmobile, nose along +Z, about 3.2 m long, standing on y = 0. */
export function snowmobile(keep: <T extends { dispose(): void }>(x: T) => T): THREE.Group {
  const sled = new THREE.Group()
  const red = keep(new THREE.MeshStandardMaterial({ color: '#c3262d', roughness: 0.45, metalness: 0.1 }))
  const white = keep(new THREE.MeshStandardMaterial({ color: '#eceff1', roughness: 0.5 }))
  const black = keep(new THREE.MeshStandardMaterial({ color: '#1c1e21', roughness: 0.8 }))
  const shield = keep(new THREE.MeshStandardMaterial({ color: '#30404c', roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.7 }))
  const part = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    sled.add(mesh)
    return mesh
  }
  // Skis with turned-up tips and their struts.
  for (const sx of [-0.48, 0.48]) {
    part(new THREE.BoxGeometry(0.16, 0.05, 1.15), black, sx, 0.03, 0.95)
    part(new THREE.BoxGeometry(0.16, 0.05, 0.3), black, sx, 0.12, 1.6).rotation.x = -0.6
    part(new THREE.BoxGeometry(0.06, 0.4, 0.08), black, sx, 0.24, 0.95)
  }
  // Track tunnel and the track under it.
  part(new THREE.BoxGeometry(0.62, 0.32, 1.9), black, 0, 0.22, -0.55)
  // Hood: a side profile extruded across the sled, low at the nose, up to the bars.
  const profile = new THREE.Shape([
    new THREE.Vector2(0, 0), new THREE.Vector2(1.4, 0), new THREE.Vector2(1.45, 0.18),
    new THREE.Vector2(0.9, 0.48), new THREE.Vector2(0.15, 0.62), new THREE.Vector2(0, 0.55),
  ])
  const hood = part(new THREE.ExtrudeGeometry(profile, { depth: 1.0, bevelEnabled: false }).translate(0, 0, -0.5), red, 0, 0.32, 0.35)
  hood.rotation.y = -Math.PI / 2
  // White stripe along each side of the hood.
  for (const sx of [-0.505, 0.505]) part(new THREE.BoxGeometry(0.01, 0.08, 1.1), white, sx, 0.55, 1.0)
  // Seat, rear rack and bars.
  part(new THREE.BoxGeometry(0.5, 0.2, 1.15), black, 0, 0.5, -0.6)
  part(new THREE.BoxGeometry(0.6, 0.06, 0.4), red, 0, 0.42, -1.35)
  part(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), black, 0, 1.08, 0.3).rotation.z = Math.PI / 2
  part(new THREE.BoxGeometry(0.08, 0.3, 0.08), black, 0, 0.95, 0.32)
  const screen = part(new THREE.PlaneGeometry(0.62, 0.34), shield, 0, 1.12, 0.5)
  screen.rotation.x = -0.55
  // A skin of snow on the seat: it has been parked a while.
  part(new THREE.BoxGeometry(0.46, 0.04, 1.0), keep(new THREE.MeshStandardMaterial({ color: '#eef3f7', roughness: 0.95 })), 0, 0.62, -0.62)
  sled.name = 'patrol-snowmobile'
  return sled
}

function board(canvas: HTMLCanvasElement, keep: <T extends { dispose(): void }>(x: T) => T): THREE.Material {
  const texture = keep(new THREE.CanvasTexture(canvas))
  texture.colorSpace = THREE.SRGBColorSpace
  applyTextureBudget(texture)
  return keep(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }))
}

/** White board, red cross, "SKI PATROL" over it and "FIRST AID" under it. */
function patrolCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 256
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f6f5f0'
  g.fillRect(0, 0, 384, 256)
  g.strokeStyle = '#b81d22'
  g.lineWidth = 10
  g.strokeRect(5, 5, 374, 246)
  g.fillStyle = '#c81e1e'
  g.fillRect(164, 78, 56, 100)
  g.fillRect(142, 100, 100, 56)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '800 46px system-ui, sans-serif'
  g.fillText('SKI PATROL', 192, 44)
  g.font = '800 40px system-ui, sans-serif'
  g.fillText('FIRST AID', 192, 214)
  return canvas
}

/** Routed timber name board: pale letters on dark wood. */
function nameCanvas(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 108
  const g = canvas.getContext('2d')!
  g.fillStyle = '#4a3322'
  g.fillRect(0, 0, 512, 108)
  g.strokeStyle = '#2c1d12'
  g.lineWidth = 8
  g.strokeRect(4, 4, 504, 100)
  g.fillStyle = '#f1e4c8'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '800 60px Georgia, serif'
  g.fillText(text, 256, 58)
  return canvas
}
