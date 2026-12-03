/**
 * On-screen key caps that follow Settings > Controls > Keys.
 *
 * Tips, hints, the tutorial and the pause menu write the default keys into
 * their markup (`<kbd>Space</kbd>`, `<kbd>W</kbd>`). Rather than thread the
 * bindings through every one of them, a remap relabels the caps in place: a
 * `<kbd>` whose whole text is a default key of a remapped control shows the
 * key now in that slot instead. A watcher catches caps written later (the
 * tips and the HUD are rewritten as you ski). Controller and touch caps are
 * left alone, and so are caps that are not a single key (`Esc · T`) and caps
 * already written from the bindings (class `key-fixed`).
 */
import { CONTROLS, keyName, keysFor, type KeyBindings } from '../player/keyBindings'

/** The cap a remap shows in place of each default key's cap, or null when nothing is remapped. */
export function capSwaps(bindings: KeyBindings): Map<string, string> | null {
  const swaps = new Map<string, string>()
  for (const control of CONTROLS) {
    if (!bindings[control.id]) continue
    const now = keysFor(bindings, control.id)
    control.defaults.forEach((code, slot) => {
      const next = now[slot] ?? now[0]
      const from = capName(code)
      const to = next ? capName(next) : 'unbound'
      if (from !== to) swaps.set(from, to)
    })
  }
  return swaps.size ? swaps : null
}

/** Each default key code of a remapped control and the code that now does its job (null: none). */
export function codeSwaps(bindings: KeyBindings): Map<string, string | null> {
  const swaps = new Map<string, string | null>()
  for (const control of CONTROLS) {
    if (!bindings[control.id]) continue
    const now = keysFor(bindings, control.id)
    control.defaults.forEach((code, slot) => {
      const next = now[slot] ?? now[0] ?? null
      if (next !== code) swaps.set(code, next)
    })
  }
  return swaps
}

/** Swap the key names in a line of keys such as `Space + A / D` or `Hold B · tap B`. */
export function swapKeyText(text: string, bindings: KeyBindings): string {
  const swaps = capSwaps(bindings)
  return swaps ? text.split(/(\s+)/).map((token) => swaps.get(token) ?? token).join('') : text
}

/** The cap text the game's markup uses for a key code (`Shift`, not `L Shift`). */
export function capName(code: string): string {
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift'
  return keyName(code)
}

const ORIGINAL = 'keyDefault'
type Swaps = Map<string, string> | null

function relabelOne(kbd: HTMLElement, swaps: Swaps, before: Swaps) {
  if (kbd.childElementCount || kbd.closest('.for-pad, .for-touch, .key-fixed')) return
  const text = kbd.textContent ?? ''
  let original = kbd.dataset[ORIGINAL]
  // Written over by the game since the last relabel: that text is the new original.
  if (original === undefined || (text !== original && text !== swaps?.get(original) && text !== before?.get(original))) original = text
  const next = swaps?.get(original)
  if (next) {
    kbd.dataset[ORIGINAL] = original
    if (text !== next) kbd.textContent = next
  } else if (kbd.dataset[ORIGINAL] !== undefined) {
    delete kbd.dataset[ORIGINAL]
    if (text !== original) kbd.textContent = original
  }
}

/** `before`: the swaps the caps may still show, while changing from one remap to another. */
export function relabel(root: Element, swaps: Swaps, before: Swaps = swaps) {
  if (root.tagName === 'KBD') relabelOne(root as HTMLElement, swaps, before)
  for (const kbd of root.querySelectorAll<HTMLElement>('kbd')) relabelOne(kbd, swaps, before)
}

/** Keep every key cap under `root` in step with the bindings. Call `set` when they change. */
export function createKeyLabels(root: HTMLElement) {
  let swaps: Map<string, string> | null = null
  let watching: MutationObserver | null = null
  return {
    set(bindings: KeyBindings) {
      const had = swaps
      swaps = capSwaps(bindings)
      if (swaps || had) relabel(root, swaps, had)
      if (swaps && !watching && typeof MutationObserver === 'function') {
        watching = new MutationObserver((records) => {
          if (!swaps) return
          for (const record of records) {
            const target = record.target instanceof Element ? record.target : record.target.parentElement
            if (target) relabel(target, swaps)
          }
        })
        watching.observe(root, { childList: true, subtree: true })
      } else if (!swaps && watching) {
        watching.disconnect()
        watching = null
      }
    },
  }
}
