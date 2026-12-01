import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'
import type { DirectionBoard } from '../../world/summitBoard'
import { drawDifficultySymbol, SYMBOL } from './signView'

/** Board width, row height and gap under the board in metres (`BOARD_HALF_WIDTH` is its solid), and the painted row in pixels. */
export const BOARD_HALF_WIDTH = 2.0
const ROW = { width: BOARD_HALF_WIDTH * 2, height: 0.5, clearance: 0.9, px: 96, canvasWidth: 768 } as const

/**
 * The direction board at a lift top (world/summitBoard.ts): two timber posts
 * and one painted face, a dark header with the lift's name over a row per
 * run: difficulty symbol, name and an arrow toward the run.
 */
export function createSummitBoardView(board: DirectionBoard, heightAt: (x: number, z: number) => number) {
  const group = new THREE.Group()
  group.name = 'summit-board'
  const ground = heightAt(board.x, board.z)
  if (!Number.isFinite(ground)) return { object: group, dispose() {} }
  const rows = board.entries.length + 1
  const tall = rows * ROW.height
  const timber = new THREE.MeshLambertMaterial({ color: 0x5d4330 })
  const snow = new THREE.MeshLambertMaterial({ color: 0xeef3f7 })
  const texture = new THREE.CanvasTexture(boardCanvas(board))
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  applyTextureBudget(texture)
  const face = new THREE.MeshLambertMaterial({ map: texture })
  const top = ROW.clearance + tall
  const parts: THREE.Mesh[] = []
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, top + 0.5, 0.2), timber)
    post.position.set(s * (ROW.width / 2 + 0.1), (top + 0.5) / 2 - 0.3, 0)
    parts.push(post)
  }
  const backing = new THREE.Mesh(new THREE.BoxGeometry(ROW.width, tall, 0.08), timber)
  backing.position.set(0, ROW.clearance + tall / 2, 0)
  const cap = new THREE.Mesh(new THREE.BoxGeometry(ROW.width + 0.7, 0.12, 0.4), timber)
  cap.position.set(0, top + 0.06, 0)
  const drift = new THREE.Mesh(new THREE.BoxGeometry(ROW.width + 0.6, 0.16, 0.46), snow)
  drift.position.set(0, top + 0.2, 0)
  const front = new THREE.Mesh(new THREE.PlaneGeometry(ROW.width, tall), face)
  front.position.set(0, ROW.clearance + tall / 2, 0.045)
  parts.push(backing, cap, drift, front)
  for (const part of parts) {
    part.castShadow = true
    group.add(part)
  }
  group.position.set(board.x, ground, board.z)
  group.rotation.y = board.yaw
  return {
    object: group,
    dispose() {
      for (const part of parts) part.geometry.dispose()
      timber.dispose()
      snow.dispose()
      face.dispose()
      texture.dispose()
    },
  }
}

/** Snap a turn to the nearest of the eight arrows a sign painter would use, degrees. */
export function arrowAngle(turn: number): number {
  return Math.round(turn / 45) * 45
}

function boardCanvas(board: DirectionBoard): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const rows = board.entries.length + 1
  canvas.width = ROW.canvasWidth
  canvas.height = rows * ROW.px
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f4efe2'
  g.fillRect(0, 0, canvas.width, canvas.height)
  // Header: the lift's name.
  g.fillStyle = '#26323b'
  g.fillRect(0, 0, canvas.width, ROW.px)
  g.fillStyle = '#f4efe2'
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  g.font = '800 50px system-ui, sans-serif'
  g.fillText(`TOP OF ${board.lift.toUpperCase()}`, canvas.width / 2, ROW.px / 2 + 3)
  g.textAlign = 'left'
  for (const [i, entry] of board.entries.entries()) {
    const y = (i + 1) * ROW.px, cy = y + ROW.px / 2
    g.strokeStyle = '#3b2e26'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(canvas.width, y)
    g.stroke()
    const symbol = SYMBOL[entry.difficulty ?? ''] ?? null
    let left = 26
    if (symbol) left = drawDifficultySymbol(g, symbol, left, cy, 0.9) + 20
    g.fillStyle = '#1f2a33'
    let size = 52
    g.font = `700 ${size}px system-ui, sans-serif`
    while (g.measureText(entry.name).width > canvas.width - left - 110 && size > 26) {
      size -= 2
      g.font = `700 ${size}px system-ui, sans-serif`
    }
    g.fillText(entry.name, left, cy + 3)
    // Arrow: up is straight ahead past the board, down is behind the reader.
    g.save()
    g.translate(canvas.width - 58, cy)
    g.rotate((arrowAngle(entry.turn) * Math.PI) / 180)
    g.strokeStyle = '#1f2a33'
    g.lineWidth = 11
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(0, 28)
    g.lineTo(0, -28)
    g.moveTo(-20, -8)
    g.lineTo(0, -28)
    g.lineTo(20, -8)
    g.stroke()
    g.restore()
  }
  g.strokeStyle = '#3b2e26'
  g.lineWidth = 10
  g.strokeRect(5, 5, canvas.width - 10, canvas.height - 10)
  return canvas
}
