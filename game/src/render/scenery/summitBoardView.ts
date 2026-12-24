import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'
import type { SummitBoard } from '../../world/summitBoard'
import { summitBoardFace } from './signFaces'
import { paintedParts } from './paintedParts'
import { patchSightFade } from './forestView'
import { signPaint } from './signPaint'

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
export function createSummitBoardView(board: SummitBoard, heightAt: (x: number, z: number) => number, title = 'Top of Quickdraw') {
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
  const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(WIDTH - 0.08, height - 0.08)), keep(signPaint(texture)))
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
  const px = 1024 / (WIDTH - 0.08)
  return summitBoardFace(title, board.exits, 1024, HEAD * px, ROW * px)
}
