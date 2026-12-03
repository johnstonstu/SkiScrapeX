/**
 * Remappable keyboard controls (Settings > Controls > Keys).
 *
 * The input code (player/input.ts) reads fixed key codes: arrows and WASD to
 * steer, Space to jump and so on. A remap does not touch that code. Each key
 * press is translated first: a key the player bound to a control arrives as
 * that control's first default key, and a default key the player replaced is
 * dropped. Keys nobody changed pass through as they are, so Escape, Enter and
 * the menu keys always work.
 */

export type ControlId =
  | 'steerLeft'
  | 'steerRight'
  | 'tuck'
  | 'brake'
  | 'jump'
  | 'grabLeft'
  | 'grabRight'
  | 'marker'
  | 'reset'
  | 'camera'
  | 'map'

export interface ControlDef {
  id: ControlId
  label: string
  /** The keys it has out of the box. The first is the code the input code reads. */
  defaults: readonly string[]
}

export const CONTROLS: readonly ControlDef[] = [
  { id: 'steerLeft', label: 'Steer left', defaults: ['ArrowLeft', 'KeyA'] },
  { id: 'steerRight', label: 'Steer right', defaults: ['ArrowRight', 'KeyD'] },
  { id: 'tuck', label: 'Tuck, lean forward', defaults: ['ArrowUp', 'KeyW'] },
  { id: 'brake', label: 'Brake, lean back', defaults: ['ArrowDown', 'KeyS'] },
  { id: 'jump', label: 'Jump (hold to load)', defaults: ['Space'] },
  { id: 'grabLeft', label: 'Grab, left hand', defaults: ['KeyJ', 'ShiftLeft', 'ShiftRight'] },
  { id: 'grabRight', label: 'Grab, right hand', defaults: ['KeyK'] },
  { id: 'marker', label: 'Session marker', defaults: ['KeyB'] },
  { id: 'reset', label: 'Restart run', defaults: ['KeyR'] },
  { id: 'camera', label: 'Camera', defaults: ['KeyC'] },
  { id: 'map', label: 'Resort map', defaults: ['KeyM'] },
]

/** Two key slots per control. A control missing here keeps its defaults. */
export type KeyBindings = Partial<Record<ControlId, string[]>>

/** Slots shown per control in the settings list. */
export const SLOTS = 2

/** Keys that cannot be bound: they open menus, go back or select. */
export const RESERVED = new Set(['Escape', 'Enter', 'Tab', 'NumpadEnter', 'MetaLeft', 'MetaRight', 'ContextMenu', 'F5', 'F11', 'F12'])

const byId = new Map(CONTROLS.map((control) => [control.id, control]))

/** The keys a control answers to now. */
export function keysFor(bindings: KeyBindings, id: ControlId): string[] {
  return bindings[id] ?? [...byId.get(id)!.defaults]
}

/** Only known controls with lists of key code strings, as saved settings may hold anything. */
export function cleanBindings(raw: unknown): KeyBindings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const clean: KeyBindings = {}
  for (const [id, keys] of Object.entries(raw as Record<string, unknown>)) {
    if (!byId.has(id as ControlId) || !Array.isArray(keys)) continue
    const codes = keys.filter((code): code is string => typeof code === 'string' && code.length > 0 && !RESERVED.has(code))
    clean[id as ControlId] = [...new Set(codes)].slice(0, 3)
  }
  return clean
}

/**
 * Bind `code` to a control's slot. The key leaves any other control that had
 * it, so one key never does two things. Returns the new bindings.
 */
export function bindKey(bindings: KeyBindings, id: ControlId, slot: number, code: string): KeyBindings {
  if (RESERVED.has(code)) return bindings
  const next: KeyBindings = {}
  for (const control of CONTROLS) {
    const keys = keysFor(bindings, control.id)
    if (keys.includes(code) && control.id !== id) next[control.id] = keys.filter((key) => key !== code)
    else if (bindings[control.id]) next[control.id] = [...keys]
  }
  const own = [...keysFor(next, id)]
  const at = Math.min(slot, own.length)
  own[at] = code
  next[id] = own.filter((key, i) => key !== code || i === at)
  return tidy(next)
}

/** Clear one slot. */
export function unbindKey(bindings: KeyBindings, id: ControlId, slot: number): KeyBindings {
  const keys = keysFor(bindings, id)
  if (slot >= keys.length) return bindings
  return tidy({ ...bindings, [id]: keys.filter((_, i) => i !== slot) })
}

/** Drop entries that are back to the defaults, so a later change to the defaults reaches them. */
function tidy(bindings: KeyBindings): KeyBindings {
  const out: KeyBindings = {}
  for (const control of CONTROLS) {
    const keys = bindings[control.id]
    if (!keys) continue
    const same = keys.length === control.defaults.length && keys.every((key, i) => key === control.defaults[i])
    if (!same) out[control.id] = keys
  }
  return out
}

/**
 * A translator from the key pressed to the key code the input code reads:
 * the code itself, another code, or null to ignore the press.
 */
export function createKeyMap(bindings: KeyBindings): (code: string) => string | null {
  const bound = new Map<string, string>()
  const dropped = new Set<string>()
  for (const control of CONTROLS) {
    const keys = bindings[control.id]
    if (!keys) continue
    for (const key of control.defaults) if (!keys.includes(key)) dropped.add(key)
  }
  for (const control of CONTROLS) {
    for (const key of keysFor(bindings, control.id)) if (!bound.has(key)) bound.set(key, control.defaults[0])
  }
  return (code) => bound.get(code) ?? (dropped.has(code) ? null : code)
}

/** A short name for a key code, for the settings list and prompts. */
export function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`
  const names: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Space: 'Space',
    ShiftLeft: 'L Shift',
    ShiftRight: 'R Shift',
    ControlLeft: 'L Ctrl',
    ControlRight: 'R Ctrl',
    AltLeft: 'L Alt',
    AltRight: 'R Alt',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backspace: 'Backspace',
    CapsLock: 'Caps Lock',
  }
  return names[code] ?? code
}
