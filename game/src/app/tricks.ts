import type { TrickEvent } from '../sim'
import { escapeHtml } from './format'

/** A trick must score this much, and be new to the combo, to raise the multiplier. */
export const COMBO_MIN_POINTS = 100
/** Seconds on the snow, stopped or dawdling, before an open combo banks. */
export const COMBO_GROUND_TIME = 3
/**
 * The line combo (0.9.67): riding at `COMBO_FLOW_SPEED` m/s or more the ground clock stands
 * still, so a combo carries down a whole descent and banks only once the rider slows right
 * down (the clock runs fully under `COMBO_STOP_SPEED`) or crashes. First guesses.
 */
export const COMBO_FLOW_SPEED = 8
export const COMBO_STOP_SPEED = 3
/** A trick done again straight away scores this share of the last time. A different trick in between resets it. */
export const REPEAT_FACTOR = 0.7
/** A crash banks this share of the open combo's plain points and loses the multiplier. */
export const CRASH_KEEP = 0.5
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

/** The highest combo multiplier. */
export const MAX_MULTIPLIER = 5

/**
 * One line of advice for a park results card, from how the run scored: the
 * scoring rules a first run does not show (repeats score less, new tricks build
 * the multiplier). Null when there is nothing to teach.
 */
export function parkAdvice(stats: { repeats: number; repeatLoss: number; bestMultiplier: number }, tricksLanded: number): string | null {
  if (tricksLanded === 0) return 'Hold jump on the run-in and let go at the lip. Hold grab in the air.'
  if (stats.repeats >= 2 && stats.repeatLoss > 0)
    return `Repeats cost you ${stats.repeatLoss.toLocaleString()} points: the same trick twice in a row scores less each time. Change the grab, add a spin or take a rail.`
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
 * Add a trick to the open combo and return the points it scored. The same
 * trick again straight away scores `REPEAT_FACTOR` of the last time; a
 * different trick in between resets that, so the natural rhythm of a long
 * line is not punished. Only tricks new to the combo and worth
 * `COMBO_MIN_POINTS` raise the multiplier, so a string of small ollies or
 * the same trick again adds its points but not another ×1.
 */
export function addToCombo(combo: ComboState, name: string, basePoints: number): number {
  let streak = 0
  for (let i = combo.tricks.length - 1; i >= 0 && combo.tricks[i] === name; i--) streak++
  const points = Math.round(basePoints * Math.pow(REPEAT_FACTOR, streak))
  const seen = combo.tricks.includes(name)
  combo.tricks.push(name)
  combo.points += points
  if (!seen && points >= COMBO_MIN_POINTS) combo.counted++
  combo.multiplier = Math.min(MAX_MULTIPLIER, Math.max(1, combo.counted))
  return points
}

/**
 * Trick pop-ups and combos: each new trick shows with its points, tricks
 * chain into a combo, and the combo banks once the rider slows to a stop
 * (3 s on the snow at a crawl). Riding on at speed keeps it open. A bail
 * banks part of the points and loses the multiplier.
 */
export function createTrickFeed(
  element: HTMLElement,
  hooks: { onBank?: (points: number) => void; onCard?: (title: string, detail: string, kind: string) => void } = {},
) {
  let lastSeq = 0
  let timer = 0
  // Race formats are timed, not judged: tricks still happen but score nothing and pop nothing.
  let muted = false
  const combo = { tricks: [] as string[], counted: 0, multiplier: 1, points: 0, groundTime: 0, total: 0 }
  const stats = { landed: 0, perfect: 0, clean: 0, railMetres: 0, bestName: '', bestPoints: 0, repeats: 0, repeatLoss: 0, bestMultiplier: 1 }
  /** Pop a card: title, a small grade line, then points and the combo multiplier. */
  const show = (title: string, detail: string, kind: string, points = '', multiplier = 1) => {
    hooks.onCard?.(title, detail, kind)
    element.innerHTML =
      `<strong>${escapeHtml(title)}</strong><span class="trick-detail">${escapeHtml(detail)}</span>` +
      (points ? `<span class="trick-points">${escapeHtml(points)}${multiplier > 1 ? `<span class="trick-combo">×${multiplier}</span>` : ''}</span>` : '')
    // Restart the entry animation for every new card.
    element.className = ''
    void element.offsetWidth
    element.className = `on ${kind}`
    window.clearTimeout(timer)
    timer = window.setTimeout(() => (element.className = `out ${kind}`), 2200)
  }
  // The open line: a small pill under the card while a combo of two or more tricks is alive.
  const line = typeof document === 'undefined' ? null : document.createElement('div')
  if (line) {
    line.id = 'trick-line'
    element.after(line)
  }
  let lineText = ''
  const showLine = () => {
    const text = !muted && combo.tricks.length >= 2 ? `Line ×${combo.multiplier} · ${combo.points.toLocaleString()}` : ''
    if (!line || text === lineText) return
    lineText = text
    if (text) line.textContent = text
    line.className = text ? 'on' : ''
  }
  const drop = () => {
    combo.tricks = []
    combo.counted = 0
    combo.points = 0
    combo.multiplier = 1
    showLine()
  }
  return {
    show,
    stats,
    /** Points banked since the last `resetTotal`, plus any combo still open. */
    get total() {
      return combo.total + combo.points * combo.multiplier
    },
    resetTotal() {
      combo.total = 0
      drop()
      lastSeq = 0
      Object.assign(stats, { landed: 0, perfect: 0, clean: 0, railMetres: 0, bestName: '', bestPoints: 0, repeats: 0, repeatLoss: 0, bestMultiplier: 1 })
      window.clearTimeout(timer)
      element.className = ''
    },
    /** Lose the combo without banking it (a restart). */
    drop,
    /** A crash: bank `CRASH_KEEP` of the plain points, lose the multiplier. */
    crash() {
      if (!combo.tricks.length) return
      const banked = Math.round(combo.points * CRASH_KEEP)
      combo.total += banked
      if (banked > 0) hooks.onBank?.(banked)
      drop()
    },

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
    /** `spot`: where a park jump came down; the sweet spot scores a bonus. */
    onTrick(trick: TrickEvent | null, spot: LandingSpot | null = null) {
      if (!trick || trick.seq === lastSeq) return false
      lastSeq = trick.seq
      if (muted) return true
      navigator.vibrate?.(trick.grade === 'crash' ? 120 : trick.grade === 'perfect' ? [20, 40, 20] : 25)
      if (trick.grade === 'crash') {
        const kept = Math.round(combo.points * CRASH_KEEP)
        show('Bail!', trick.name, 'crash', kept > 0 ? `kept ${kept.toLocaleString()}` : '')
        this.crash()
        return true
      }
      const sweet = trick.kind === 'air' && spot === 'sweet'
      const full = Math.round(trick.points * (sweet ? 1 + SWEET_SPOT_BONUS : 1))
      const points = addToCombo(combo, trick.name, full)
      // The same trick again straight away scores less: say so, and count what it cost.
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
      const grade = trick.kind === 'rail'
        ? (trick.grade === 'sketchy' ? 'Slipped off' : 'Clean exit')
        : trick.grade === 'perfect' ? 'Perfect landing' : trick.grade === 'sketchy' ? 'Sketchy landing' : 'Clean landing'
      const note = trick.kind === 'air' && spot ? ` · ${SPOT_NOTE[spot]}${sweet ? ` +${Math.round(SWEET_SPOT_BONUS * 100)}%` : ''}` : ''
      showLine()
      show(trick.name, grade + note + (repeat ? ' · repeat, fewer points' : ''), trick.grade, `+${points.toLocaleString()}`, combo.multiplier)
      return true
    },
    /**
     * Call every step with whether the skier is on the snow (not air, not
     * rail), and whether a park feature is coming up on the line (the combo
     * then holds open much longer, so a run of features links). `speed` (m/s):
     * riding on at speed holds the combo open for the whole line; without it
     * the clock runs as it always did.
     */
    update(dt: number, onSnow: boolean, lineAhead = false, speed = 0) {
      if (!combo.tricks.length) return
      const flow = Math.max(0, Math.min(1, (COMBO_FLOW_SPEED - speed) / (COMBO_FLOW_SPEED - COMBO_STOP_SPEED)))
      if (onSnow) combo.groundTime += dt * Math.min(flow, lineAhead ? COMBO_LINE_SLOWDOWN : 1)
      if (combo.groundTime > COMBO_GROUND_TIME) {
        const banked = combo.points * combo.multiplier
        combo.total += banked
        hooks.onBank?.(banked)
        show(combo.multiplier > 1 ? `Combo ×${combo.multiplier}` : 'Banked', `${combo.total.toLocaleString()} total`, 'bank', `+${banked.toLocaleString()}`)
        drop()
      }
    },
  }
}
