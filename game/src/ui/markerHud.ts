/**
 * On-screen side of the session marker: a short note when one is dropped or
 * used, a ring that fills while the button is held, and a quick wash on a
 * return so the jump in place reads as deliberate.
 */
export function createMarkerHud(root: HTMLElement) {
  const note = document.createElement('div')
  note.id = 'marker-note'
  note.setAttribute('role', 'status')
  note.setAttribute('aria-live', 'polite')
  note.hidden = true
  note.innerHTML = '<span class="marker-glyph" aria-hidden="true">⚑</span><span class="marker-text"><strong></strong><small></small></span>'
  const hold = document.createElement('div')
  hold.id = 'marker-hold'
  hold.setAttribute('aria-hidden', 'true')
  hold.innerHTML = '<span class="marker-glyph">⚑</span>'
  const wash = document.createElement('div')
  wash.id = 'marker-wash'
  wash.setAttribute('aria-hidden', 'true')
  root.append(note, hold, wash)
  const title = note.querySelector('strong')!
  const sub = note.querySelector('small')!
  let hideAt = 0
  let shownHold = -1

  return {
    show(kind: 'set' | 'back' | 'info', heading: string, detail = '', now = performance.now()) {
      title.textContent = heading
      sub.textContent = detail
      sub.hidden = !detail
      note.dataset.kind = kind
      note.hidden = false
      // Restart the entrance animation on a repeat note.
      note.classList.remove('in')
      void note.offsetWidth
      note.classList.add('in')
      hideAt = now + (kind === 'info' ? 2200 : 1800)
    },
    flash() {
      wash.classList.remove('on')
      void wash.offsetWidth
      wash.classList.add('on')
    },
    /** Every frame: hold progress 0..1 and the time. */
    update(progress: number, now = performance.now()) {
      if (!note.hidden && now >= hideAt) note.hidden = true
      const p = Math.round(progress * 50) / 50
      if (p !== shownHold) {
        shownHold = p
        hold.classList.toggle('on', p > 0.12)
        hold.style.setProperty('--hold', p.toFixed(2))
        root.style.setProperty('--marker-hold', p.toFixed(2))
      }
    },
  }
}
