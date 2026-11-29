/**
 * Button prompts that follow the input last used: a key cap on the keyboard,
 * the controller button on a pad, nothing (or other wording) on touch.
 *
 * `key('Esc', 'b')` writes both caps and the stylesheet (ui/prompts.css) shows
 * the one for the current input, from the body classes main.ts keeps up to
 * date: `pad-navigation` (a controller was used last), `pad-ps` (it is a
 * PlayStation pad) and `touch`. Nothing has to re-render when the player picks
 * up another device. For wording that differs per input, wrap each version in
 * `forInput`, or use the classes `for-keys`, `for-pad` and `for-touch`
 * directly in markup.
 */
export type InputMode = 'keys' | 'pad' | 'touch'

/** Controller buttons by role; the label shown depends on the pad (Xbox or PlayStation names). */
export type PadButton = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'view' | 'start' | 'r3' | 'dpad' | 'dpad-up' | 'dpad-down' | 'dpad-sides' | 'stick' | 'stick-up'

/** A key cap with its controller button. With no `button`, the cap only shows for the keyboard. */
export function key(keys: string, button?: PadButton): string {
  return `<kbd class="for-keys">${keys}</kbd>` + (button ? `<kbd class="for-pad" data-btn="${button}"></kbd>` : '')
}

/** A controller button on its own. */
export function padKey(button: PadButton): string {
  return `<kbd class="for-pad" data-btn="${button}"></kbd>`
}

/** One wording per input; only the current one shows. */
export function forInput(text: Partial<Record<InputMode, string>>): string {
  return (Object.keys(text) as InputMode[]).map((mode) => `<span class="for-${mode}">${text[mode]}</span>`).join('')
}

/** PlayStation pads name their buttons with shapes; everything else gets the Xbox letters. */
export function padFamily(id: string): 'ps' | 'xbox' {
  return /054c|playstation|dualsense|dualshock|ps[345]\b/i.test(id) ? 'ps' : 'xbox'
}
