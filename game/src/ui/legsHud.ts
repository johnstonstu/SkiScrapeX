import { LEGS, POSE_NAMES, type LegInput } from '../sim/legs'
import type { SkiState } from '../sim/skier'

/**
 * Steer + body readout (experimental; shown only while it is on and the controller is the
 * input). A pad seen from above with the skis or the board faint in the middle, turning with
 * the steer. The dot is the rider's weight, where the right stick has it: sideways across the
 * pad, tail to tip up it. In a turn the side of the pad on the inside of the turn lights up
 * (lean the dot toward it to tighten, away to skid) and a tick marks where the weight works
 * best for that part of the turn: on the tips as the edges bite, easing back through the finish
 * (the dot lights up on it). Under the pad, one word for what the weight is doing and the grip
 * and turn rate it gives. In a manual a meter beside the pad shows the balance: keep the marker
 * in the middle band by easing the stick (up the meter is further over the pressed end).
 */
const STEER_DEG = 22
/** How far the weight dot travels from the middle of the pad, in the drawing's units. */
const TRAVEL_X = 18
const TRAVEL_Y = 20

export interface LegsHudFrame {
  /** Steer + body controls are on and the controller is in use. */
  show: boolean
  legs: LegInput | undefined
  state: SkiState
  /** A flick pop loaded on the tails or the tips. */
  loaded: 'tails' | 'tips' | null
  /** Where the right stick has the weight: [sideways, tail to tip], each -1 to 1. */
  weight?: readonly [number, number]
  /** On a snowboard: one board is drawn. */
  board?: boolean
}

export function createLegsHud(root: HTMLElement) {
  const el = document.createElement('div')
  el.id = 'legs-hud'
  el.hidden = true
  el.setAttribute('aria-hidden', 'true')
  const ski = (x: number, cls: string) => `<rect class="${cls}" x="${x - 2.5}" y="-19" width="5" height="38" rx="2.5"/>`
  el.innerHTML =
    `<svg viewBox="-34 -32 68 64" width="68" height="64">` +
    `<rect class="legs-pad" x="-26" y="-28" width="52" height="56" rx="10"/>` +
    `<line class="legs-in" x1="0" y1="-17" x2="0" y2="17"/>` +
    `<g class="legs-gear">${ski(-5, 'legs-ski')}${ski(5, 'legs-ski')}<rect class="legs-board" x="-5" y="-21" width="10" height="42" rx="5"/></g>` +
    `<line class="legs-target" x1="-20" y1="0" x2="20" y2="0"/>` +
    `<circle class="legs-weight" cx="0" cy="0" r="4.5"/>` +
    `<g class="legs-balance"><rect class="legs-track" x="30" y="-26" width="6" height="52" rx="3"/>` +
    `<rect class="legs-zone" x="30" y="-9" width="6" height="18"/>` +
    `<rect class="legs-mark" x="27.5" y="-2" width="11" height="4" rx="2"/></g></svg><b></b><small></small>`
  root.append(el)
  const gear = el.querySelector<SVGGElement>('.legs-gear')!
  const inside = el.querySelector<SVGLineElement>('.legs-in')!
  const target = el.querySelector<SVGLineElement>('.legs-target')!
  const dot = el.querySelector<SVGCircleElement>('.legs-weight')!
  const mark = el.querySelector<SVGRectElement>('.legs-mark')!
  const word = el.querySelector('b')!
  const detail = el.querySelector('small')!
  const last = new Map<object, string>()
  const set = (key: object, value: string, write: () => void) => {
    if (last.get(key) === value) return
    last.set(key, value)
    write()
  }

  return {
    update({ show, legs, state, loaded, weight = [0, 0], board = false }: LegsHudFrame) {
      if (!show || !legs) {
        if (!el.hidden) el.hidden = true
        return
      }
      if (el.hidden) el.hidden = false
      el.classList.toggle('board', board)
      const ls = state.legs
      const grounded = state.grounded && !state.rail && state.crashed <= 0
      const steer = Math.max(-1, Math.min(1, (legs.tip[0] + legs.tip[1]) / 2))
      const deg = (steer * STEER_DEG).toFixed(1)
      set(gear, deg, () => gear.setAttribute('transform', `rotate(${deg})`))
      const cx = (Math.max(-1, Math.min(1, weight[0])) * TRAVEL_X).toFixed(1)
      const cy = (-Math.max(-1, Math.min(1, weight[1])) * TRAVEL_Y).toFixed(1)
      set(dot, `${cx} ${cy}`, () => {
        dot.setAttribute('cx', cx)
        dot.setAttribute('cy', cy)
      })
      const [text, sub, kind] = describe(state, ls, loaded, grounded)
      set(word, text, () => (word.textContent = text))
      set(detail, sub, () => (detail.textContent = sub))
      set(el, kind, () => (el.dataset.state = kind))
      // The inside of the turn, and where the weight works best in this part of it.
      const tech = ls?.tech
      const turning = Boolean(grounded && tech && tech.turning > 0.5 && tech.press === 0 && !ls?.buttering)
      const side = turning && Math.abs(steer) > 0.05 ? Math.sign(steer) : 0
      set(inside, String(side), () => {
        inside.setAttribute('x1', String(side * 23))
        inside.setAttribute('x2', String(side * 23))
        inside.style.opacity = side === 0 ? '0' : '0.9'
      })
      const aim = turning && ls ? phaseTarget(ls.progress) : 0
      const onTarget = turning && tech ? Math.abs(tech.fore - aim) < 0.2 : false
      const ty = (-aim * TRAVEL_Y).toFixed(1)
      set(target, ty, () => {
        target.setAttribute('y1', ty)
        target.setAttribute('y2', ty)
      })
      // A manual's balance: up the meter is further over the pressed end.
      const manual = Boolean(grounded && ls?.manual && ls.press !== 0)
      el.classList.toggle('manual', manual)
      if (manual && ls) {
        const my = (-ls.balance * 24 - 2).toFixed(1)
        set(mark, my, () => mark.setAttribute('y', my))
        el.classList.toggle('tipping', Math.abs(ls.balance) > 0.6)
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
    const hint = ls.manual ? (ls.balance > 0.35 ? 'ease off' : ls.balance < -0.35 ? 'lean on it' : 'hold it there') : ''
    return [`${ls.press > 0 ? 'Nose' : 'Tail'} ${ls.manual ? 'manual' : 'press'}`, [hint, armed ? 'sideways to butter' : '', flick].filter(Boolean).join(' · '), 'press']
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
