import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'
import type { SummitBoard } from '../../world/summitBoard'
import { SYMBOL } from './signView'
import { paintedParts } from './paintedParts'
import { patchSightFade } from './forestView'

/** Panel size, metres: wide enough to read from the unload, one row per exit. */
const WIDTH = 3.0
const ROW = 0.36
const HEAD = 0.5
const FOOT = 1.0

/**
 * The summit direction board (`world/summitBoard.ts`): two timber posts, a
 * cap rail and one painted panel with a header and a row per exit, each with
 * an arrow the way the run goes, its difficulty symbol and its name.
 */
export function createSummitBoardView(board: SummitBoard, heightAt: (x: number, z: number) => number, title = 'TOP OF QUICKDRAW') {
  const group = new THREE.Group()
  group.name = 'summit-board'
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x)
  const ground = heightAt(board.x, board.z)
  group.position.set(board.x, (Number.isFinite(ground) ? ground : 0) - 0.15, board.z)
  group.rotation.y = board.yaw
  const height = HEAD + ROW * board.exits.length + 0.12
  const timber = 0x5d4330
  const parts: [THREE.BufferGeometry, number][] = []
  const top = FOOT + height
  for (const x of [-WIDTH / 2 - 0.05, WIDTH / 2 + 0.05]) {
    parts.push([new THREE.BoxGeometry(0.16, top + 0.15, 0.16).translate(x, (top + 0.15) / 2, 0), timber])
  }
  parts.push(
    [new THREE.BoxGeometry(WIDTH + 0.5, 0.12, 0.36).translate(0, top + 0.14, 0), timber],
    [new THREE.BoxGeometry(WIDTH + 0.5, 0.1, 0.34).translate(0, top + 0.25, 0), 0xeef3f7],
    [new THREE.BoxGeometry(WIDTH, height, 0.06).translate(0, FOOT + height / 2, -0.01), 0x7a5a3e],
  )
  const frame = new THREE.Mesh(keep(paintedParts(parts)), keep(new THREE.MeshLambertMaterial({ vertexColors: true })))
  const texture = keep(new THREE.CanvasTexture(boardCanvas(board, title)))
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  applyTextureBudget(texture)
  const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(WIDTH - 0.08, height - 0.08)), keep(new THREE.MeshLambertMaterial({ map: texture })))
  face.position.set(0, FOOT + height / 2, 0.025)
  face.name = 'summit-board-face'
  // Readable in front of the rider, clear of the chase view after passing it.
  patchSightFade(frame.material, false)
  patchSightFade(face.material, false)
  group.add(frame, face)
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true
  })
  return {
    object: group,
    dispose() {
      for (const item of disposables) item.dispose()
    },
  }
}

/** Header, then one row per exit: arrow, symbol, name. Left-to-right order as the runs fan out. */
export function boardCanvas(board: SummitBoard, title: string): HTMLCanvasElement {
  const rows = board.exits.length
  const px = 1024 / (WIDTH - 0.08)
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.round((HEAD + ROW * rows + 0.04) * px)
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f4efe2'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.strokeStyle = '#3b2e26'
  g.lineWidth = 12
  g.strokeRect(6, 6, canvas.width - 12, canvas.height - 12)
  const head = HEAD * px
  g.fillStyle = '#1f2a33'
  g.fillRect(6, 6, canvas.width - 12, head - 6)
  g.fillStyle = '#f4efe2'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `800 ${Math.round(head * 0.52)}px system-ui, sans-serif`
  g.fillText(title, canvas.width / 2, head / 2 + 3)
  const row = ROW * px
  board.exits.forEach((exit, i) => {
    const cy = head + row * (i + 0.5)
    if (i > 0) {
      g.strokeStyle = '#cbbfa6'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(24, head + row * i)
      g.lineTo(canvas.width - 24, head + row * i)
      g.stroke()
    }
    arrow(g, 70, cy, row * 0.36, exit.turn)
    const symbol = SYMBOL[exit.difficulty]
    if (symbol) drawSymbol(g, symbol, 150, cy, row * 0.3)
    g.fillStyle = '#1f2a33'
    g.textAlign = 'left'
    let size = Math.round(row * 0.62)
    g.font = `700 ${size}px system-ui, sans-serif`
    while (g.measureText(exit.name).width > canvas.width - 260 && size > 20) g.font = `700 ${(size -= 2)}px system-ui, sans-serif`
    g.fillText(exit.name, 240, cy + 2)
  })
  return canvas
}

/** An arrow pointing `turn` radians right of straight up (straight ahead). */
function arrow(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) {
  g.save()
  g.translate(x, y)
  g.rotate(turn)
  g.fillStyle = '#1f2a33'
  g.beginPath()
  g.moveTo(0, -r)
  g.lineTo(r * 0.75, -r * 0.15)
  g.lineTo(r * 0.28, -r * 0.15)
  g.lineTo(r * 0.28, r)
  g.lineTo(-r * 0.28, r)
  g.lineTo(-r * 0.28, -r * 0.15)
  g.lineTo(-r * 0.75, -r * 0.15)
  g.closePath()
  g.fill()
  g.restore()
}

function drawSymbol(g: CanvasRenderingContext2D, symbol: { shape: string; color: string }, x: number, y: number, r: number) {
  g.fillStyle = symbol.color
  if (symbol.shape === 'circle') {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  } else if (symbol.shape === 'square') {
    g.fillRect(x - r, y - r, r * 2, r * 2)
  } else {
    const count = symbol.shape === 'double' ? 2 : 1
    for (let i = 0; i < count; i++) {
      const cx = x + (i - (count - 1) / 2) * r * 1.3
      g.beginPath()
      g.moveTo(cx, y - r * 1.1)
      g.lineTo(cx + r * 0.8, y)
      g.lineTo(cx, y + r * 1.1)
      g.lineTo(cx - r * 0.8, y)
      g.closePath()
      g.fill()
    }
  }
}
