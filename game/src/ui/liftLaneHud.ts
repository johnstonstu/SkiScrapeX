/**
 * On-screen side of a lift lane (world/skipLanes.ts): while the rider is in
 * one, a pill near the top says which button to hold, and fills as it is held.
 */
export function createLiftLaneHud(root: HTMLElement) {
  const pill = document.createElement('div')
  pill.id = 'lift-lane'
  pill.setAttribute('role', 'status')
  pill.setAttribute('aria-live', 'polite')
  pill.hidden = true
  pill.innerHTML = '<span class="lane-glyph" aria-hidden="true">⤴</span><span class="lane-text"><strong>Lift lane</strong><small></small></span>'
  root.append(pill)
  const sub = pill.querySelector('small')!
  let shown = ''
  let shownHold = -1
  return {
    /** Every frame: in a lane or not, the hold 0..1 and the button's name. */
    update(inLane: boolean, progress: number, key: string) {
      if (pill.hidden === inLane) pill.hidden = !inLane
      if (!inLane) return
      const text = `Hold ${key} to ride Quickdraw up`
      if (text !== shown) {
        shown = text
        sub.textContent = text
      }
      const p = Math.round(progress * 50) / 50
      if (p !== shownHold) {
        shownHold = p
        pill.style.setProperty('--hold', p.toFixed(2))
        pill.classList.toggle('holding', p > 0)
      }
    },
  }
}
