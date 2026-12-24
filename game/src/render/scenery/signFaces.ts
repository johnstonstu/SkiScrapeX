/**
 * Every painted sign face on the mountain, drawn with the one sign kit
 * (ui/signKit.ts): one typeface, one keyline panel, one colour per job. The
 * views put these canvases on their own boards; `signs.html` shows them all
 * side by side.
 */
import { SIGN_COLOURS as C, boardSymbol, chequer, drawSymbol, fitText, keyline, panel, stroke, symbolWidth, type RunShape } from '../../ui/signKit'

type Symbol = { shape: RunShape | string; color: string } | null

function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return { c, g: c.getContext('2d')! }
}

/** Cream paint over three planks: faint joints and grain. */
function planks(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = C.cream
  g.fillRect(0, 0, w, h)
  g.lineWidth = 1.5
  g.strokeStyle = 'rgba(120, 92, 60, 0.13)'
  for (let i = 0; i < 15; i++) {
    const y = 5 + i * (h / 15)
    const sway = 3 * Math.sin(i * 2.4)
    g.beginPath()
    g.moveTo(0, y)
    g.bezierCurveTo(w / 3, y + sway, (2 * w) / 3, y - sway, w, y + sway * 0.5)
    g.stroke()
  }
  g.fillStyle = 'rgba(90, 66, 42, 0.28)'
  for (const y of [h / 3, (2 * h) / 3]) g.fillRect(0, y, w, 1.5)
}

/** Dark timber with grain, for routed lettering. */
function timber(g: CanvasRenderingContext2D, w: number, h: number, y0 = 0) {
  g.fillStyle = C.timber
  g.fillRect(0, y0, w, h)
  g.strokeStyle = 'rgba(20, 12, 6, 0.28)'
  g.lineWidth = 1.5
  for (let k = 0; k < 8; k++) {
    const y = y0 + (k + 0.5) * (h / 8)
    g.beginPath()
    g.moveTo(0, y)
    g.bezierCurveTo(w / 3, y - 3, (2 * w) / 3, y + 4, w, y)
    g.stroke()
  }
}

/**
 * A wayfinding face, 512 x 128: cream, the difficulty symbol, the name as
 * large as it fits. `board` is the timber trail-head board (planks under the
 * paint); otherwise it is the floating label seen from afar, the same face.
 */
export function wayfindingFace(text: string, symbol: Symbol, board = false): HTMLCanvasElement {
  const W = 512
  const H = 128
  const { c, g } = canvas(W, H)
  if (board) planks(g, W, H)
  else {
    g.fillStyle = C.cream
    g.fillRect(0, 0, W, H)
  }
  stroke(g, W, H, C.ink)
  const k = keyline(H)
  let left = k.inset + 22
  if (symbol) {
    const r = 30
    const width = symbolWidth(symbol.shape as RunShape, r)
    drawSymbol(g, symbol, left + width / 2, H / 2, r)
    left += width + 20
  }
  g.fillStyle = C.ink
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  fitText(g, text, W - left - k.inset - 18, 72, 30)
  g.fillText(text, left, H / 2 + 3)
  return c
}

/** One exit on the summit board. */
export interface BoardExit {
  name: string
  difficulty: string
  /** Radians right of straight ahead. */
  turn: number
}

/** The summit board's face: an ink header with the place, then a row per exit: arrow, symbol, name. */
export function summitBoardFace(title: string, exits: readonly BoardExit[], width: number, head: number, row: number): HTMLCanvasElement {
  const { c, g } = canvas(width, Math.round(head + row * exits.length + row * 0.12))
  const H = c.height
  g.fillStyle = C.cream
  g.fillRect(0, 0, width, H)
  g.fillStyle = C.ink
  g.fillRect(0, 0, width, head)
  g.fillStyle = C.cream
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fitText(g, title, width * 0.9, head * 0.56)
  g.fillText(title, width / 2, head / 2 + 3)
  exits.forEach((exit, i) => {
    const cy = head + row * (i + 0.5) + row * 0.06
    if (i > 0) {
      g.strokeStyle = 'rgba(29, 39, 48, 0.18)'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(28, cy - row / 2)
      g.lineTo(width - 28, cy - row / 2)
      g.stroke()
    }
    arrow(g, 72, cy, row * 0.36, exit.turn)
    const symbol = boardSymbol(exit.difficulty)
    if (symbol) drawSymbol(g, symbol, 158, cy, row * 0.3)
    g.fillStyle = C.ink
    g.textAlign = 'left'
    fitText(g, exit.name, width - 270, row * 0.6, 20)
    g.fillText(exit.name, 240, cy + 2)
  })
  stroke(g, width, H, C.ink, 0, 0, head * 0.9)
  return c
}

/** An arrow pointing `turn` radians right of straight up (straight ahead). */
function arrow(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) {
  g.save()
  g.translate(x, y)
  g.rotate(turn)
  g.fillStyle = C.ink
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

/**
 * A notice: one to three centred lines on a coloured ground with the keyline.
 * The first line is the notice in capitals at the name weight; later lines
 * are smaller, at the detail weight unless they are capitals too.
 */
export function noticeFace(lines: readonly string[], ground: string, ink: string, width = 512, height = 160): HTMLCanvasElement {
  const { c, g } = canvas(width, height)
  panel(g, width, height, ground, ink)
  const k = keyline(height)
  const room = width - k.inset * 2 - height * 0.18
  // Line heights: the first line takes the most.
  const shares = lines.length === 1 ? [1] : lines.length === 2 ? [0.58, 0.42] : [0.4, 0.33, 0.27]
  const inner = height - k.inset * 2 - height * 0.1
  let y = k.inset + height * 0.05
  g.fillStyle = ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  lines.forEach((line, i) => {
    const band = inner * shares[i]
    const weight = i === 0 || line === line.toUpperCase() ? 'name' : 'detail'
    fitText(g, line, room, band * (i === 0 ? 0.78 : 0.7), 10, weight)
    g.fillText(line, width / 2, y + band / 2 + 2)
    y += band
  })
  return c
}

/** A finish banner: race red, the word in white, a chequered strip along the bottom. */
export function finishFace(text = 'FINISH', width = 1024, height = 160): HTMLCanvasElement {
  const { c, g } = canvas(width, height)
  const cell = Math.round(height / 10)
  g.fillStyle = C.race
  g.fillRect(0, 0, width, height)
  chequer(g, width, height, cell)
  const top = height - cell * 2
  g.fillStyle = C.raceInk
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fitText(g, text, width * 0.88, top * 0.66, 12)
  g.fillText(text, width / 2, top / 2 + 3)
  // The keyline over the red only, clear of the checks.
  stroke(g, width, top, C.raceInk, 0, 0, top)
  return c
}

/** A start banner over a hill start: a coloured band, the words in white. */
export function bannerFace(text: string, ground: string, width = 1024, height = 96): HTMLCanvasElement {
  return noticeFace([text], ground, '#ffffff', width, height)
}

/** The park entry board: park ground, the park's name, a line on what is in it. */
export function parkFace(name: string, detail: string): HTMLCanvasElement {
  const W = 512
  const H = 128
  const { c, g } = canvas(W, H)
  panel(g, W, H, C.park, C.parkLine)
  const k = keyline(H)
  const left = k.inset + 18
  const room = W - left - k.inset - 14
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillStyle = C.parkInk
  fitText(g, name, room, 46, 22)
  g.fillText(name, left, H * 0.4)
  g.fillStyle = C.parkJump
  fitText(g, detail, room, 26, 14, 'detail')
  g.fillText(detail, left, H * 0.73)
  return c
}

/** One choice on a park row board. */
export interface RowColumn {
  /** 0 straight on (the main line), 1 left, 2 right. */
  lane: number
  name: string
  detail: string
  slide: boolean
}

/**
 * A park row board, 1024 x 188: one column per lane, left to right as the
 * rider sees them, an arrow the way to the lane, the feature and how to ride
 * it. The main line's column is lit.
 */
export function parkRowFace(columns: readonly RowColumn[]): HTMLCanvasElement {
  const W = 1024
  const H = 188
  const { c, g } = canvas(W, H)
  panel(g, W, H, C.park, C.parkLine)
  const k = keyline(H)
  const n = Math.max(1, columns.length)
  const inner = W - k.inset * 2
  const w = inner / n
  columns.forEach((column, i) => {
    const x0 = k.inset + i * w
    const tone = column.slide ? C.parkSlide : C.parkJump
    if (column.lane === 0 && n > 1) {
      g.fillStyle = 'rgba(125, 162, 174, 0.16)'
      g.fillRect(x0 + 6, k.inset + 6, w - 12, H - k.inset * 2 - 12)
    }
    if (i > 0) {
      g.fillStyle = C.parkLine
      g.fillRect(x0 - 1, 34, 2, H - 68)
    }
    const ax = x0 + 36
    const ay = 70
    g.fillStyle = tone
    g.beginPath()
    if (column.lane === 1) (g.moveTo(ax - 14, ay), g.lineTo(ax + 12, ay - 15), g.lineTo(ax + 12, ay + 15))
    else if (column.lane === 2) (g.moveTo(ax + 14, ay), g.lineTo(ax - 12, ay - 15), g.lineTo(ax - 12, ay + 15))
    else (g.moveTo(ax, ay - 15), g.lineTo(ax - 15, ay + 13), g.lineTo(ax + 15, ay + 13))
    g.closePath()
    g.fill()
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillStyle = C.parkInk
    fitText(g, column.name, w - 82, n > 2 ? 42 : 50, 20)
    g.fillText(column.name, x0 + 62, ay + 2)
    g.fillStyle = tone
    fitText(g, column.detail, w - 48, n > 2 ? 30 : 34, 16, 'detail')
    g.fillText(column.detail, x0 + 24, 136)
  })
  return c
}

/** White board, red keyline, red cross, "SKI PATROL" over it and "FIRST AID" under it. */
export function patrolFace(): HTMLCanvasElement {
  const W = 384
  const H = 256
  const { c, g } = canvas(W, H)
  panel(g, W, H, C.patrol, C.patrolRed)
  g.fillStyle = C.patrolRed
  g.fillRect(W / 2 - 28, 80, 56, 100)
  g.fillRect(W / 2 - 50, 102, 100, 56)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fitText(g, 'SKI PATROL', W * 0.78, 42)
  g.fillText('SKI PATROL', W / 2, 50)
  fitText(g, 'FIRST AID', W * 0.78, 36)
  g.fillText('FIRST AID', W / 2, 212)
  return c
}

/**
 * Routed timber lettering, one row per name, `rowHeight` pixels a row:
 * building names (the Billy Goat Hut, the village patios) and the signpost
 * boards. `ground: false` paints only the letters, for a sign whose timber is
 * modelled (the patio pergolas).
 */
export function timberFace(names: readonly string[], width = 512, rowHeight = 108, ground = true): HTMLCanvasElement {
  const { c, g } = canvas(width, rowHeight * names.length)
  names.forEach((name, i) => {
    const y = i * rowHeight
    if (ground) {
      timber(g, width, rowHeight, y)
      stroke(g, width, rowHeight, 'rgba(241, 228, 200, 0.55)', 0, y)
    }
    g.fillStyle = C.timberInk
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    fitText(g, name, width - keyline(rowHeight).inset * 2 - 40, rowHeight * 0.52, 14)
    g.fillText(name, width / 2, y + rowHeight / 2 + 3)
  })
  return c
}
