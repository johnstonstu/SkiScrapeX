import type { TrickEvent } from '../sim'
import { escapeHtml } from './format'

/** A trick must score this much, and be new to the combo, to raise the multiplier. */
export const COMBO_MIN_POINTS = 100
/** Seconds on the snow before an open combo banks. */
export const COMBO_GROUND_TIME = 3
/**
 * Riding on toward the next park feature, the combo stays open this much
 * longer (the ground clock runs at a quarter speed), so a whole line links.
 */
export const COMBO_LINE_SLOWDOWN = 0.25
/** Points for a jump landed in the sweet spot, as a share of the trick. */
export const SWEET_SPOT_BONUS = 0.25

/** Where a park jump came down, for the trick card. */
export type LandingSpot = 'sweet' | 'cased' | 'overshot'
const SPOT_NOTE: Record<LandingSpot, string> = { sweet: 'sweet spot', cased: 'cased', overshot: 'overshot' }
const SPOT_RESULT: Record<LandingSpot, { name: string; detail: string }> = {
  sweet: { name: 'Sweet spot', detail: 'Landed on the slope' },
  cased: { name: 'Cased the deck', detail: 'Build speed next time' },
  overshot: { name: 'Overshot', detail: 'Scrub before the lip' },
}

/** The highest combo multiplier. */
export const MAX_MULTIPLIER = 5

/**
 * One line of advice for a park results card, from how the run scored: the
 * scoring rules a first run does not show (repeats halve, new tricks build
 * the multiplier). Null when there is nothing to teach.
 */
export function parkAdvice(stats: { repeats: number; repeatLoss: number; bestMultiplier: number }, tricksLanded: number): string | null {
  if (tricksLanded === 0) return 'Hold jump on the run-in and let go at the lip. Hold grab in the air.'
  if (stats.repeats >= 2 && stats.repeatLoss > 0)
    return `Repeats cost you ${stats.repeatLoss.toLocaleString()} points: the same trick again scores half. Change the grab, add a spin or take a rail.`
  if (stats.bestMultiplier < 3) return `Your combo reached ×${stats.bestMultiplier} of ×${MAX_MULTIPLIER}. Each different trick in a line adds one.`
  return null
}

export interface ComboState {
  tricks: string[]
  /** Tricks that raised the multiplier. */
  counted: number
  multiplier: number
  points: number
}

/**
 * Add a trick to the open combo and return the points it scored. Repeats
 * halve each time. Only new tricks worth `COMBO_MIN_POINTS` raise the
 * multiplier, so a string of small ollies or the same trick again adds
 * its points but not another ×1.
 */
export function addToCombo(combo: ComboState, name: string, basePoints: number): number {
  const repeats = combo.tricks.filter((n) => n === name).length
  const points = Math.round(basePoints * Math.pow(0.5, repeats))
  combo.tricks.push(name)
  combo.points += points
  if (repeats === 0 && points >= COMBO_MIN_POINTS) combo.counted++
  combo.multiplier = Math.min(MAX_MULTIPLIER, Math.max(1, combo.counted))
  return points
}

/** One landed trick, for Park mode's highlights. */
export interface TrickHighlight {
  name: string
  points: number
  grade: string
  /** A park jump landed in the sweet spot. */
  sweet: boolean
  /** The combo multiplier it landed into. */
  multiplier: number
}

/** The best few tricks of a run, most points first, one of each name. */
export function trickHighlights(landed: readonly TrickHighlight[], count = 3): TrickHighlight[] {
  const best = new Map<string, TrickHighlight>()
  for (const trick of landed) if ((best.get(trick.name)?.points ?? -1) < trick.points) best.set(trick.name, trick)
  return [...best.values()].sort((a, b) => b.points - a.points).slice(0, count)
}

/**
 * Trick pop-ups and combos: each new trick shows with its points, tricks
 * chain into a combo, and the combo banks after 3 s on the ground. A bail
 * loses the combo.
 */
export function createTrickFeed(
  element: HTMLElement,
  hooks: { onBank?: (points: number) => void; onCard?: (title: string, detail: string, kind: string) => void } = {},
) {
  let lastSeq = 0
  let timer = 0
  let landingVisible = false
  let deferredNotice: (() => void) | undefined
  // Race formats are timed, not judged: tricks still happen but score nothing and pop nothing.
  let muted = false
  const combo = { tricks: [] as string[], counted: 0, multiplier: 1, points: 0, groundTime: 0, total: 0 }
  const stats = { landed: 0, perfect: 0, clean: 0, railMetres: 0, bestName: '', bestPoints: 0, repeats: 0, repeatLoss: 0, bestMultiplier: 1 }
  /** Every trick landed since `resetTotal`, in order: Park mode's results pick the best few. */
  const landed: TrickHighlight[] = []
  let line: HTMLElement | null = null
  let fill: HTMLElement | null = null
  let remaining = -1
  const lineMarkup = () => {
    const n = combo.tricks.length
    if (!n) return ''
    const value = (combo.points * combo.multiplier).toLocaleString()
    return `<span class="trick-line"><span>${n === 1 ? 'Line' : n + ' linked'} ×${combo.multiplier}</span><b>${value}</b><i><i></i></i></span>`
  }
  const paintClock = () => {
    const percent = Math.max(0, Math.round(100 * (1 - combo.groundTime / COMBO_GROUND_TIME)))
    if (!fill || percent === remaining) return
    remaining = percent
    fill.style.transform = `scaleX(${percent / 100})`
  }
  const bindLine = () => {
    line = element.querySelector?.<HTMLElement>('.trick-line')
    fill = line?.querySelector<HTMLElement>('i i') ?? null
    remaining = -1
    paintClock()
  }
  /** Live scores use the side feed. Other notices keep their usual spot. */
  const showCard = (title: string, detail: string, kind: string, options: {
    points?: string; multiplier?: number; ms?: number; score?: boolean; takeoffSpeed?: number; live?: boolean
  } = {}) => {
    const { points, multiplier = 1, ms = 2200, score, takeoffSpeed } = options
    landingVisible = takeoffSpeed !== undefined
    // A goal notice or a short air can share the open line. An actual bank
    // (a scored bank card) has already cashed it in.
    const live = options.live || (combo.tricks.length > 0 && (kind === 'landing' || (kind === 'bank' && !score)))
    const classes = score || live ? `${kind} score` : kind
    const takeoff = takeoffSpeed === undefined ? '' : `<span class="trick-takeoff">Takeoff ${Math.round(takeoffSpeed * 3.6)} km/h</span>`
    hooks.onCard?.(title, detail, kind)
    element.innerHTML =
      `<strong>${escapeHtml(title)}</strong><span class="trick-detail">${escapeHtml(detail)}</span>` +
      (points ? `<span class="trick-points">${escapeHtml(points)}${multiplier > 1 ? `<span class="trick-combo">×${multiplier}</span>` : ''}</span>` : '') + takeoff +
      (live ? lineMarkup() : '')
    bindLine()
    // Restart the entry animation for every new card.
    element.className = ''
    void element.offsetWidth
    element.className = `on ${classes}`
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      element.className = `out ${classes}`
      landingVisible = false
      const notice = deferredNotice
      deferredNotice = undefined
      if (notice) notice()
      else if (combo.tricks.length) {
        element.innerHTML = lineMarkup()
        element.className = 'on score line-only'
        bindLine()
      }
    }, ms)
  }
  const drop = () => {
    if (element.className === 'on score line-only') element.className = ''
    line?.remove()
    line = fill = null
    combo.tricks = []
    combo.counted = 0
    combo.points = 0
    combo.multiplier = 1
  }
  return {
    show(title: string, detail: string, kind: string, points?: string, multiplier?: number, ms?: number) {
      if (landingVisible && kind === 'bank') {
        deferredNotice = () => showCard(title, detail, kind, { points, multiplier, ms })
        return
      }
      deferredNotice = undefined
      showCard(title, detail, kind, { points, multiplier, ms })
    },
    stats,
    /** Tricks landed this run, in order (Park mode's highlights). */
    landed,
    /** Points banked since the last `resetTotal`, plus any combo still open. */
    get total() {
      return combo.total + combo.points * combo.multiplier
    },
    resetTotal() {
      combo.total = 0
      drop()
      lastSeq = 0
      Object.assign(stats, { landed: 0, perfect: 0, clean: 0, railMetres: 0, bestName: '', bestPoints: 0, repeats: 0, repeatLoss: 0, bestMultiplier: 1 })
      landed.length = 0
      window.clearTimeout(timer)
      landingVisible = false
      deferredNotice = undefined
      element.className = ''
    },
    /** Lose the combo without banking it (a crash or a restart). */
    drop,
    /** Bank the open combo now, without a card: the end of a park run or a lap. */
    bankNow() {
      if (!combo.tricks.length) return
      const banked = combo.points * combo.multiplier
      combo.total += banked
      hooks.onBank?.(banked)
      drop()
    },
    /** Mute trick cards and combos (race formats). Tricks are still reported as new. */
    setMuted(on: boolean) {
      muted = on
      if (on) drop()
    },
    /** Let this trick pass unscored and unannounced (stepping off a lift). */
    skip(trick: TrickEvent) {
      lastSeq = trick.seq
    },
    /** `spot` and `takeoffSpeed` describe a park landing, including an unscored short air. */
    onTrick(trick: TrickEvent | null, spot: LandingSpot | null = null, takeoffSpeed?: number) {
      if (!trick || trick.seq === lastSeq) {
        if (!muted && spot && takeoffSpeed !== undefined) {
          const { name, detail } = SPOT_RESULT[spot]
          showCard(name, detail, 'landing', { score: true, takeoffSpeed })
        }
        return false
      }
      lastSeq = trick.seq
      if (muted) return true
      if (trick.grade === 'crash') {
        showCard('Bail!', trick.name, 'crash', { score: true })
        drop()
        return true
      }
      const sweet = trick.kind === 'air' && spot === 'sweet'
      const full = Math.round(trick.points * (sweet ? 1 + SWEET_SPOT_BONUS : 1))
      const points = addToCombo(combo, trick.name, full)
      // A trick already in this combo scores half each time: say so, and count what it cost.
      const repeat = points < full
      stats.landed++
      if (repeat) {
        stats.repeats++
        stats.repeatLoss += full - points
      }
      stats.bestMultiplier = Math.max(stats.bestMultiplier, combo.multiplier)
      // A hop 180 on plain snow joins an open combo but does not hold it open.
      if (!trick.hop || combo.tricks.length === 1) combo.groundTime = 0
      if (trick.kind === 'rail') stats.railMetres += trick.railMetres
      else if (trick.grade === 'perfect') stats.perfect++
      else if (trick.grade === 'clean') stats.clean++
      if (points > stats.bestPoints) {
        stats.bestName = trick.name
        stats.bestPoints = points
      }
      const grade = trick.kind === 'snow'
        ? 'On the snow'
        : trick.kind === 'rail'
        ? (trick.slipped ? 'Slipped off' : trick.grade === 'sketchy' ? 'Sketchy landing' : 'Clean exit')
        : trick.grade === 'perfect' ? 'Perfect landing' : trick.grade === 'sketchy' ? 'Sketchy landing' : 'Clean landing'
      const note = trick.kind === 'air' && spot ? ` · ${SPOT_NOTE[spot]}${sweet ? ` +${Math.round(SWEET_SPOT_BONUS * 100)}%` : ''}` : ''
      landed.push({ name: trick.name, points, grade: trick.grade, sweet, multiplier: combo.multiplier })
      showCard(trick.name, grade + note + (repeat ? ' · repeat, half points' : ''), trick.grade, {
        points: `+${points.toLocaleString()}`, score: true, live: true,
        takeoffSpeed: trick.kind === 'air' ? takeoffSpeed : undefined,
      })
      return true
    },
    /**
     * Call every step with whether the skier is on the snow (not air, not
     * rail), and whether a park feature is coming up on the line (the combo
     * then holds open much longer, so a run of features links).
     */
    update(dt: number, onSnow: boolean, lineAhead = false) {
      if (!combo.tricks.length) return
      if (onSnow) combo.groundTime += dt * (lineAhead ? COMBO_LINE_SLOWDOWN : 1)
      paintClock()
      if (combo.groundTime > COMBO_GROUND_TIME) {
        const banked = combo.points * combo.multiplier
        combo.total += banked
        hooks.onBank?.(banked)
        showCard(combo.multiplier > 1 ? `Combo ×${combo.multiplier}` : 'Banked', `${combo.total.toLocaleString()} total`, 'bank', {
          points: `+${banked.toLocaleString()}`, score: true,
        })
        drop()
      }
    },
  }
}
