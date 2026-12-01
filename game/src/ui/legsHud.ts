import { LEGS, POSE_NAMES, type LegInput } from '../sim/legs'
import type { SkiState } from '../sim/skier'

/**
 * Two-stick skis readout (experimental; shown only while it is on and the controller is the
 * input). The two skis from above, over the speed. Each ski turns with its stick's sideways,
 * so a wedge shows the tips together, and its dot is the weight from tail to tip. In a turn a
 * tick marks where the weight works best for that part of it: on the tips as the edges bite,
 * easing back through the finish (the dots light up on it). Under the skis, one word for what
 * the sticks are doing and the grip and turn rate it gives next to the sticks held together.
 */
const SKEW_DEG = 18
/** How far the weight dot travels from the middle of a ski, in the drawing's units. */
const TRAVEL = 20
const X = [-11, 11] as const

export interface LegsHudFrame {
  /** Two-stick skis are on and the controller is in use. */
  show: boolean
  legs: LegInput | undefined
  state: SkiState
  /** A flick pop loaded on the tails or the tips. */
  loaded: 'tails' | 'tips' | null
  /** On a snowboard: one board is drawn. */
  board?: boolean
}

export function createLegsHud(root: HTMLElement) {
  const el = document.createElement('div')
  el.id = 'legs-hud'
  el.hidden = true
  el.setAttribute('aria-hidden', 'true')
  const ski = (x: number) =>
    `<g class="legs-ski"><rect x="${x - 4.5}" y="-28" width="9" height="56" rx="4.5"/>` +
    `<line class="legs-edge" x1="${x}" y1="-21" x2="${x}" y2="21"/>` +
    `<line class="legs-target" x1="${x - 7.5}" y1="0" x2="${x + 7.5}" y2="0"/>` +
    `<circle class="legs-weight" cx="${x}" cy="0" r="4"/></g>`
  el.innerHTML = `<svg viewBox="-34 -32 68 64" width="68" height="64">${ski(X[0])}${ski(X[1])}</svg><b></b><small></small>`
  root.append(el)
  const groups = Array.from(el.querySelectorAll<SVGGElement>('.legs-ski'))
  const edges = Array.from(el.querySelectorAll<SVGLineElement>('.legs-edge'))
  const targets = Array.from(el.querySelectorAll<SVGLineElement>('.legs-target'))
  const dots = Array.from(el.querySelectorAll<SVGCircleElement>('.legs-weight'))
  const word = el.querySelector('b')!
  const detail = el.querySelector('small')!
  const last = new Map<object, string>()
  const set = (key: object, value: string, write: () => void) => {
    if (last.get(key) === value) return
    last.set(key, value)
    write()
  }

  return {
    update({ show, legs, state, loaded, board = false }: LegsHudFrame) {
      if (!show || !legs) {
        if (!el.hidden) el.hidden = true
        return
      }
      if (el.hidden) el.hidden = false
      el.classList.toggle('board', board)
      const ls = state.legs
      const grounded = state.grounded && !state.rail && state.crashed <= 0
      for (let i = 0; i < 2; i++) {
        const tip = Math.max(-1, Math.min(1, legs.tip[i]))
        const fore = Math.max(-1, Math.min(1, legs.fore[i]))
        const deg = (tip * SKEW_DEG).toFixed(1)
        set(groups[i], deg, () => groups[i].setAttribute('transform', `rotate(${deg} ${X[i]} 0)`))
        const cy = (-fore * TRAVEL).toFixed(1)
        set(dots[i], cy, () => dots[i].setAttribute('cy', cy))
        // The edge it is tipped onto lights along that side, brighter the further over.
        const edge = Math.abs(tip) < 0.08 ? 'off' : `${X[i] + Math.sign(tip) * 3.4} ${Math.abs(tip).toFixed(2)}`
        set(edges[i], edge, () => {
          const on = edge !== 'off'
          edges[i].style.opacity = on ? String(0.25 + 0.75 * Math.abs(tip)) : '0'
          if (on) {
            const x = String(X[i] + Math.sign(tip) * 3.4)
            edges[i].setAttribute('x1', x)
            edges[i].setAttribute('x2', x)
          }
        })
      }
      const [text, sub, kind] = describe(state, ls, loaded, grounded)
      set(word, text, () => (word.textContent = text))
      set(detail, sub, () => (detail.textContent = sub))
      set(el, kind, () => (el.dataset.state = kind))
      // Where the weight works best in this part of the turn.
      const tech = ls?.tech
      const turning = Boolean(grounded && tech && tech.turning > 0.5 && tech.press === 0 && !ls?.buttering)
      const target = turning && ls ? phaseTarget(ls.progress) : 0
      const onTarget = turning && tech ? Math.abs(tech.fore - target) < 0.2 : false
      const ty = (-target * TRAVEL).toFixed(1)
      for (const line of targets) {
        set(line, ty, () => {
          line.setAttribute('y1', ty)
          line.setAttribute('y2', ty)
        })
      }
      el.classList.toggle('turning', turning)
      el.classList.toggle('on-target', onTarget)
    },
  }
}

/** Weight that works best at this point of the turn (-1 start, 0 fall line, 1 finish): tips as the edges bite, back to the tails to release. */
export function phaseTarget(progress: number): number {
  return Math.max(-0.5, Math.min(0.7, 0.1 - 0.6 * progress))
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}%`

/** One word for what the sticks are doing, a line under it, and the colour it reads in. */
export function describe(state: SkiState, ls: SkiState['legs'], loaded: 'tails' | 'tips' | null, grounded: boolean): [string, string, string] {
  if (state.crashed > 0 || state.rail) return ['', '', '']
  if (state.air) return ls?.pose ? [POSE_NAMES[ls.pose], 'legs apart: hold it, close to land', 'pose'] : ['', '', '']
  if (!ls || !grounded) return ['', '', '']
  const tech = ls.tech
  const flick = loaded === 'tails' ? 'flick up: ollie' : loaded === 'tips' ? 'flick down: nollie' : ''
  if (ls.buttering) {
    const deg = Math.round((Math.abs(ls.butter) * 180) / Math.PI)
    return [`${ls.press > 0 ? 'Nose' : 'Tail'} butter ${deg}°`, flick || 'sideways swivels', 'butter']
  }
  if (ls.press !== 0 && ls.pressTime > 0) {
    const armed = ls.pressHeld >= LEGS.butterArm && state.speed < LEGS.butterMaxSpeed
    return [`${ls.press > 0 ? 'Nose' : 'Tail'} press`, [armed ? 'sideways to butter' : '', flick].filter(Boolean).join(' · '), 'press']
  }
  if (loaded) return [loaded === 'tails' ? 'Ollie ready' : 'Nollie ready', flick, 'load']
  const numbers = gripLine(ls)
  if (state.washout > 0) return ['Washout', numbers, 'wash']
  if (tech.turning > 0 && tech.lean > 0.25) return ['Lean in', numbers, 'carve']
  if (tech.turning > 0 && tech.lean < -0.25) return ['Lean out', numbers || 'skids and scrubs', 'skid']
  if (tech.wedge > 0.3) return ['Wedge', 'tips in: slows you', 'skid']
  if (tech.stem > 0.3 && tech.turning > 0) return ['Stem', numbers, 'skid']
  if (tech.splay > 0.3) return [tech.turning > 0 ? 'Inside ski' : 'Splayed', numbers, 'wash']
  if (ls.pivotRate !== 0) return ['Pivot', 'one up, one down: skis swivel', 'skid']
  if (tech.turning > 0) {
    const into = Math.sign(tech.turn) * tech.twist
    if (into > 0.25) return ['Drive', numbers, 'carve']
    if (into < -0.25) return ['Counter', numbers, 'skid']
    return state.skid > 0.35 ? ['Skid', numbers, 'skid'] : ['Carve', numbers, 'carve']
  }
  return ['', '', '']
}

/** Grip and turn rate against the sticks held together, when they differ. */
function gripLine(ls: NonNullable<SkiState['legs']>): string {
  const grip = ls.grip - 1
  const yaw = ls.yaw - 1
  if (Math.abs(grip) < 0.03 && Math.abs(yaw) < 0.03) return ''
  return `grip ${signed(grip)} · turn ${signed(yaw)}`
}
