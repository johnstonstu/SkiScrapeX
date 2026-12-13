/**
 * HUD slots. The corners hold fixed readouts (run and clock, speed, pause,
 * map, touch buttons). Cards that come and go stack in two centre columns:
 * from the top (park cue, marker note, course cue, coaching card, trick feed)
 * and from the bottom (lift bar, run card, controls hint, beat strip,
 * sing-along). Each card keeps its CSS spot when that is free; when it would
 * land on something already on screen it drops below it (or rises above it at
 * the bottom), so nothing draws over anything else at any window size.
 *
 * Scores keep their horizontal slot at the side. Centred notices can stay in
 * place when there is no room above the rider, with overlapping cards fading.
 */

export interface Box {
  l: number
  t: number
  r: number
  b: number
}

export const GAP = 8

const overlaps = (a: Box, b: Box) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1

/** How far down `box` must move (0 or more) so it overlaps none of `blockers`. */
export function dropBelow(box: Box, blockers: readonly Box[], gap = GAP): number {
  let dy = 0
  for (let guard = 0; guard < 32; guard++) {
    const moved = { ...box, t: box.t + dy, b: box.b + dy }
    const hit = blockers.find((other) => overlaps(moved, other))
    if (!hit) return dy
    dy = hit.b + gap - box.t
  }
  return dy
}

/** How far up `box` must move (0 or more) so it overlaps none of `blockers`. */
export function riseAbove(box: Box, blockers: readonly Box[], gap = GAP): number {
  let dy = 0
  for (let guard = 0; guard < 32; guard++) {
    const moved = { ...box, t: box.t - dy, b: box.b - dy }
    const hit = blockers.find((other) => overlaps(moved, other))
    if (!hit) return dy
    dy = box.b - (hit.t - gap)
  }
  return dy
}

/** Corner pieces that never move; everything else keeps clear of them. */
export const FIXED = ['#hud', '#speedo', '#legs-hud', '#buttons', '#map-panel', '#debug', '#touch .hold', '#touch .marker', '#touch .steer-ghost', '.pocket.on', '.pocket-peek.on']
/** Top centre column, in stacking order. */
export const TOP = ['#hint', '#marker-note', '#course-cue', '#coach', '#trick']
/** Bottom centre column, in stacking order from the bottom edge up. */
export const BOTTOM = ['#ride', '#run-card', '#help', '#beat-strip', '.sing-line']
/** Lowest a centred notice may be pushed before cards yield to it instead. */
export const TRICK_FLOOR = 0.4
const sideFeed = (el: HTMLElement) => el.matches('#trick.score, body.park-line #trick')

function shown(el: HTMLElement): boolean {
  if (el.hidden) return false
  for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden') return false
    if (node === el && Number(style.opacity) < 0.05 && !el.matches('#trick.on, #help[data-state="show"]')) return false
  }
  const rect = el.getBoundingClientRect()
  return rect.width > 2 && rect.height > 2
}

/** The painted box: border box less padding for the unboxed readouts whose padding is only a soft scrim. */
function ink(el: HTMLElement): Box {
  const rect = el.getBoundingClientRect()
  if (!el.matches('#hud, #speedo, #trick') || sideFeed(el)) return { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom }
  const style = getComputedStyle(el)
  const px = (v: string) => parseFloat(v) || 0
  return { l: rect.left + px(style.paddingLeft), t: rect.top + px(style.paddingTop), r: rect.right - px(style.paddingRight), b: rect.bottom - px(style.paddingBottom) }
}

/** Visible HUD boxes by selector, for the overlap check (scripts/hud-overlaps.mjs). `faded` cards are yielding to the trick feed. */
export function hudBoxes(): { sel: string; box: Box; faded: boolean }[] {
  const out: { sel: string; box: Box; faded: boolean }[] = []
  for (const sel of [...FIXED, ...TOP, ...BOTTOM]) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) if (shown(el)) out.push({ sel, box: ink(el), faded: el.classList.contains('hud-yield') })
  }
  return out
}

export function createHudLayout(every = 100) {
  let last = -Infinity
  const moved = new Set<HTMLElement>()
  const yielding = new Set<HTMLElement>()

  function reset() {
    for (const el of moved) {
      el.style.top = ''
      el.style.bottom = ''
    }
    moved.clear()
  }

  function place() {
    reset()
    const fixed: Box[] = []
    for (const sel of FIXED) for (const el of document.querySelectorAll<HTMLElement>(sel)) if (shown(el)) fixed.push(ink(el))

    const placed: Box[] = [...fixed]
    const yieldNow = new Set<HTMLElement>()
    const topCards: { el: HTMLElement; box: Box }[] = []
    for (const sel of TOP) {
      const el = document.querySelector<HTMLElement>(sel)
      if (!el || !shown(el)) continue
      const box = ink(el)
      const dy = dropBelow(box, placed)
      if (sel === '#trick' && !sideFeed(el) && box.t + dy > innerHeight * TRICK_FLOOR) {
        // No room above the rider: the centred notice keeps its spot and cards under it fade.
        for (const card of topCards) if (overlaps(box, card.box)) yieldNow.add(card.el)
        placed.push(box)
        continue
      }
      if (dy > 0.5) {
        el.style.top = `${parseFloat(getComputedStyle(el).top) + dy}px`
        moved.add(el)
      }
      const at = { ...box, t: box.t + dy, b: box.b + dy }
      placed.push(at)
      topCards.push({ el, box: at })
    }

    for (const sel of BOTTOM) {
      const el = document.querySelector<HTMLElement>(sel)
      if (!el || !shown(el)) continue
      const box = ink(el)
      const dy = riseAbove(box, placed)
      if (dy > 0.5) {
        el.style.bottom = `${parseFloat(getComputedStyle(el).bottom) + dy}px`
        moved.add(el)
      }
      placed.push({ ...box, t: box.t - dy, b: box.b - dy })
    }

    for (const el of yielding) if (!yieldNow.has(el)) el.classList.remove('hud-yield')
    for (const el of yieldNow) el.classList.add('hud-yield')
    yielding.clear()
    for (const el of yieldNow) yielding.add(el)
  }

  return {
    /** Call every frame; it re-lays the HUD a few times a second. */
    update(now: number) {
      if (now - last < every) return
      last = now
      place()
    },
    /** Lay out now, for screenshots and resizes. */
    place,
  }
}
