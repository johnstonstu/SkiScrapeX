/**
 * The resort's one sign system, shared by every painted sign on the mountain
 * (render/scenery/signFaces.ts) and by the menus, map and HUD that show the
 * same things (Stu, 2026-12-23: "unified, I think there's a bit of different
 * signage all over the place").
 *
 * - One typeface: the UI's own stack (ui/theme.css `--font`), so a run name
 *   on a board and in a menu are the same letters. Two weights: names and
 *   notices at 800, the line under them at 650.
 * - One panel: a flat ground, a keyline inset from the edge in the ink colour,
 *   and the words. Rounded keyline corners, square outer edge.
 * - Names as the trail map writes them ("Top of Quickdraw", "Billy Goat Hut");
 *   notices in capitals ("AREA BOUNDARY", "LIFT LANE", "FINISH").
 * - One colour per job, below. A colour means the same thing everywhere.
 *
 * No DOM and no Three.js here, so the rules are unit tested.
 */

/** ui/theme.css `--font`. Kept equal by tests/signKit.test.ts. */
export const SIGN_FONT = '"Inter var", Inter, "Segoe UI Variable Display", "Segoe UI Variable Text", "Segoe UI", -apple-system, "SF Pro Display", system-ui, Roboto, sans-serif'

export const SIGN_WEIGHT = { name: 800, detail: 650 } as const
export type SignWeight = keyof typeof SIGN_WEIGHT

export function signFont(px: number, weight: SignWeight = 'name'): string {
  return `${SIGN_WEIGHT[weight]} ${Math.round(px)}px ${SIGN_FONT}`
}

/** Grounds and inks, one pair per job. */
export const SIGN_COLOURS = {
  /** Wayfinding: trail heads, the summit board, place names, floating labels. */
  cream: '#f3eee1',
  ink: '#1d2730',
  /** Lift information: the same navy enamel as the Quickdraw Quad panel. */
  lift: '#1b2a6b',
  liftInk: '#ffffff',
  /** Terrain parks. */
  park: '#0f2c3b',
  parkInk: '#eff9fb',
  parkLine: '#7da2ae',
  parkJump: '#ffd25a',
  parkSlide: '#8fdcd3',
  /** Caution: area boundary, radar trap. */
  caution: '#f5b21a',
  cautionInk: '#15181b',
  /** Racing: finish, start and timing. */
  race: '#d42a2f',
  raceInk: '#ffffff',
  raceDark: '#1b1f24',
  raceGold: '#f0c419',
  /** Hill starts: timed runs in lift navy's brighter cousin, park attack in the park orange. */
  timed: '#1f5fbf',
  attack: '#e0661c',
  /** Patrol and first aid. */
  patrol: '#f6f5f0',
  patrolRed: '#c81e1e',
  /** Routed timber: building names and the Tooth/Tusk signpost. */
  timber: '#4a3322',
  timberInk: '#f1e4c8',
} as const

/**
 * Trail difficulty, the one set of colours for boards, the map, the minimap
 * and the menus. Shapes carry the meaning too, for colour-blind players.
 */
export type RunShape = 'circle' | 'square' | 'diamond' | 'double'
export const RUN_COLOURS: Record<string, string> = {
  novice: '#2fa652',
  easy: '#2fa652',
  intermediate: '#2a73d6',
  advanced: '#14181c',
  expert: '#14181c',
  freeride: '#e0782f',
}
export const RUN_SHAPES: Record<string, RunShape> = {
  novice: 'circle',
  easy: 'circle',
  intermediate: 'square',
  advanced: 'diamond',
  expert: 'double',
  freeride: 'double',
}

/** The symbol painted on a board: freeride lines are double black there, as on the hill. */
export function boardSymbol(difficulty: string | null | undefined): { shape: RunShape; color: string } | null {
  const shape = difficulty ? RUN_SHAPES[difficulty] : undefined
  if (!shape) return null
  return { shape, color: difficulty === 'freeride' ? RUN_COLOURS.expert : RUN_COLOURS[difficulty!] }
}

/** Width the symbol takes at radius `r`, so text can start after it. */
export function symbolWidth(shape: RunShape, r: number): number {
  if (shape === 'double') return r * 2.9
  if (shape === 'diamond') return r * 1.6
  return r * 2
}

/** The keyline: inset, width and corner radius for a panel `h` tall, pixels. */
export function keyline(h: number) {
  return { inset: Math.max(5, Math.round(h * 0.07)), width: Math.max(3, Math.round(h * 0.035)), radius: Math.max(4, Math.round(h * 0.09)) }
}

/** The part of the canvas API the sign painters use. */
export interface SignContext {
  font: string
  fillStyle: string | CanvasGradient | CanvasPattern
  strokeStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  measureText(text: string): { width: number }
  fillRect(x: number, y: number, w: number, h: number): void
  fillText(text: string, x: number, y: number): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  arc(x: number, y: number, r: number, a0: number, a1: number): void
  roundRect(x: number, y: number, w: number, h: number, r: number): void
  fill(): void
  stroke(): void
}

/**
 * Set the sign font as large as fits `room` pixels wide, from `px` down to
 * `min`, and return the size used. Words are never squeezed narrower.
 */
export function fitText(g: SignContext, text: string, room: number, px: number, min = px * 0.4, weight: SignWeight = 'name'): number {
  let size = Math.round(px)
  g.font = signFont(size, weight)
  const wide = g.measureText(text).width
  if (wide > room && wide > 0) {
    size = Math.max(Math.round(min), Math.floor((size * room) / wide))
    g.font = signFont(size, weight)
  }
  return size
}

/** A flat ground with the inset keyline. */
export function panel(g: SignContext, w: number, h: number, ground: string, ink: string, x = 0, y = 0) {
  g.fillStyle = ground
  g.fillRect(x, y, w, h)
  stroke(g, w, h, ink, x, y)
}

/** Just the keyline, over a ground already painted (planks, timber). */
export function stroke(g: SignContext, w: number, h: number, ink: string, x = 0, y = 0, scale = Math.min(w, h)) {
  const k = keyline(scale)
  g.strokeStyle = ink
  g.lineWidth = k.width
  g.beginPath()
  g.roundRect(x + k.inset, y + k.inset, w - k.inset * 2, h - k.inset * 2, k.radius)
  g.stroke()
}

/** A difficulty symbol centred on (x, y), `r` its half height. */
export function drawSymbol(g: SignContext, symbol: { shape: RunShape | string; color: string }, x: number, y: number, r: number) {
  g.fillStyle = symbol.color
  if (symbol.shape === 'circle') {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  } else if (symbol.shape === 'square') {
    g.fillRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8)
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

/** Two rows of black and white checks across the bottom `cell * 2` pixels. */
export function chequer(g: SignContext, w: number, h: number, cell: number) {
  for (let i = 0; i * cell < w; i++) {
    for (let row = 0; row < 2; row++) {
      g.fillStyle = (i + row) % 2 ? SIGN_COLOURS.raceDark : '#ffffff'
      g.fillRect(i * cell, h - cell * (2 - row), cell, cell)
    }
  }
}
