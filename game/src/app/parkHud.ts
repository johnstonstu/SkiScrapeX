import type { Rail, SkiState } from '../sim'
import { approachAim, lipUnder, type PlacedFeature } from '../world/park'
import type { PaceCue } from './parkPace'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** The cue for a lip speed against a jump's window (all km/h). */
export function parkSpeedCue(kmh: number, low: number, high: number) {
  return kmh < low ? 'Build speed' : kmh > high ? 'Scrub speed' : 'On pace'
}

/** Hold the reduced map briefly across lane changes and gaps in a line. */
const LINE_HOLD_MS = 2600
const TAKEOFF_HOLD_MS = 240

function imminentApproach(distance: number, travel: number): boolean {
  return travel > 0 && distance <= travel * 2
}

export function railCue(balance: number) {
  const lean = Math.abs(balance)
  return {
    position: (clamp(balance, -1, 1) + 1) * 50,
    label: lean < 0.2 ? 'Centred' : balance < 0 ? 'Steer right' : 'Steer left',
    tone: lean > 0.72 ? 'danger' : lean > 0.38 ? 'caution' : 'ready',
  }
}

export function createParkHud(panel: HTMLElement) {
  const context = panel.querySelector<HTMLElement>('.park-cue-context')!
  const title = panel.querySelector<HTMLElement>('.park-cue-title')!
  const status = panel.querySelector<HTMLElement>('.park-cue-status')!
  const range = panel.querySelector<HTMLElement>('.park-cue-range')!
  const gauge = panel.querySelector<HTMLElement>('.park-cue-gauge')!
  /** The gauge spans 0 to the window's top plus its width; the band is the landing window. */
  let previousSpeed = -1, previousLow = -1, previousHigh = -1
  const placeGauge = (kmh: number, low: number, high: number) => {
    const max = high + (high - low)
    if (low !== previousLow || high !== previousHigh) {
      gauge.style.setProperty('--band-start', `${((low / max) * 100).toFixed(1)}%`)
      gauge.style.setProperty('--band-width', `${(((high - low) / max) * 100).toFixed(1)}%`)
      previousLow = low
      previousHigh = high
    } else if (kmh === previousSpeed) return
    previousSpeed = kmh
    gauge.style.setProperty('--cursor', `${(clamp(kmh / max, 0, 1) * 100).toFixed(1)}%`)
  }
  const setText = (node: HTMLElement, value: string) => {
    if (node.textContent !== value) node.textContent = value
  }
  const show = (phase: 'approach' | 'lip' | 'takeoff' | 'balance', kind: 'rail' | 'jump', tone: string,
    top: string, name: string, cue: string, detail: string) => {
    if (panel.dataset.phase !== phase) panel.dataset.phase = phase
    if (panel.dataset.kind !== kind) panel.dataset.kind = kind
    if (panel.dataset.tone !== tone) panel.dataset.tone = tone
    setText(context, top)
    setText(title, name)
    setText(status, cue)
    setText(range, detail)
    panel.hidden = false
  }
  let lineUntil = -Infinity
  let linkedAir = false
  let approachingJump: PlacedFeature | null = null
  let takeoffUntil = -Infinity
  return {
    /**
     * `cue` is the park assist's view of the next jump: its predicted lip
     * speed against the jump's landing window.
     */
    update(state: SkiState, features: PlacedFeature[], skiing: boolean, rails: readonly Rail[] = [], cue: PaceCue | null = null, now = performance.now()) {
      if (!skiing || state.crashed > 0) {
        panel.hidden = true
        lineUntil = -Infinity
        linkedAir = false
        approachingJump = null
        takeoffUntil = -Infinity
        return { line: false, priority: false }
      }
      if (!state.grounded && !state.rail) {
        if (approachingJump && linkedAir && lipUnder([approachingJump], state.x, state.z) && state.air) {
          takeoffUntil = now + TAKEOFF_HOLD_MS
          show('takeoff', 'jump', 'neutral', 'Airborne', approachingJump.spec.label, '', '')
        }
        approachingJump = null
        panel.hidden = now >= takeoffUntil
        if (linkedAir) lineUntil = now + LINE_HOLD_MS
        return { line: now < lineUntil, priority: linkedAir }
      }
      approachingJump = null
      takeoffUntil = -Infinity
      if (state.rail) {
        const rail = state.rail
        const cue = railCue(rail.balance)
        const stance = rail.press === 'nose' ? 'Nose press' : rail.press === 'tail' ? 'Tail press' : rail.style === '5050' ? '50/50' : 'Slide'
        show('balance', 'rail', cue.tone, 'Balance', rail.rail.kind === 'box' ? 'On the box' : 'On the rail', cue.label, stance)
        previousSpeed = -1
        gauge.style.setProperty('--cursor', `${cue.position.toFixed(1)}%`)
        linkedAir = true
        lineUntil = now + LINE_HOLD_MS
        return { line: true, priority: true }
      }
      const travel = Math.hypot(state.vx, state.vz)
      const lookAhead = Math.max(60, travel * 2)
      const aim = travel > 2 && (features.length || rails.length)
        ? approachAim(features, rails, state.x, state.z, state.vx / travel, state.vz / travel, lookAhead)
        : null
      const slide = aim?.kind === 'rail' && (!cue || aim.distance < cue.distance) ? aim : null
      if (slide) {
        show('approach', 'rail', 'ready', `${Math.ceil(slide.distance)} m ahead`, slide.label, 'Line up', '')
      } else if (cue) {
        const [low, high] = cue.feature.window!.map((v) => Math.round(v * 3.6))
        const lip = Math.round(cue.predicted * 3.6)
        const tone = lip < low ? 'caution' : lip > high ? 'danger' : 'ready'
        const atLip = cue.distance <= Math.max(2, travel * 0.22)
        approachingJump = cue.feature
        show(atLip ? 'lip' : 'approach', 'jump', tone, atLip ? 'At the lip' : `${Math.ceil(cue.distance)} m to lip`, cue.feature.spec.label,
          parkSpeedCue(lip, low, high), `Lip ~${lip} · ${low}–${high} km/h`)
        placeGauge(lip, low, high)
      } else if (aim) {
        show('approach', 'jump', 'ready', `${Math.ceil(aim.distance)} m to lip`, aim.label, 'Line up', '')
      } else {
        panel.hidden = true
        linkedAir = linkedAir && now < lineUntil && state.surface.kind === 'park'
        return { line: now < lineUntil, priority: false }
      }
      panel.classList.toggle('with-gauge', Boolean(cue && !slide))
      lineUntil = now + LINE_HOLD_MS
      const distance = slide?.distance ?? cue?.distance ?? aim!.distance
      const priority = imminentApproach(distance, travel)
      linkedAir = priority
      return { line: true, priority }
    },
  }
}
