/**
 * Error capture (issue #56). Uncaught errors, rejected promises and any throw
 * inside a frame are kept in a short log, and a small note on screen says
 * something went wrong, with a button that copies a report (version, browser,
 * screen and each error with its stack) for a bug report or the feedback form.
 * Nothing is sent anywhere. The frame loop catches its own throws and carries
 * on (app/game/frameLoop.ts), so one bad frame cannot freeze the game.
 *
 * The log and the report text are pure; `installErrorCapture` adds the
 * listeners and the note.
 */
import { VERSION } from './version'

export interface CapturedError {
  message: string
  /** First lines of the stack, without the message line. */
  stack: string
  count: number
  /** ms since page load, from the clock passed to `add`. */
  first: number
  last: number
}

/** Stack lines kept per error: enough to find the place, short enough to paste. */
const STACK_LINES = 8

/** Turns whatever was thrown (an Error, a string, a rejected value) into a message and a stack. */
export function describeError(thrown: unknown): { message: string; stack: string } {
  if (thrown instanceof Error) {
    const message = `${thrown.name && thrown.name !== 'Error' ? `${thrown.name}: ` : ''}${thrown.message || String(thrown)}`
    const lines = (thrown.stack ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
    // V8 starts the stack with "Name: message"; Firefox and Safari do not.
    if (lines[0] && lines[0].includes(thrown.message) && !/[@(]/.test(lines[0])) lines.shift()
    return { message, stack: lines.slice(0, STACK_LINES).join('\n') }
  }
  if (typeof thrown === 'string') return { message: thrown, stack: '' }
  try {
    return { message: JSON.stringify(thrown) ?? String(thrown), stack: '' }
  } catch {
    return { message: String(thrown), stack: '' }
  }
}

/**
 * True when an error event came from the game's own scripts: same origin, or
 * no file at all (inline, eval, cross-origin "Script error."). Browser
 * extensions inject scripts from their own scheme and are not the game's.
 */
export function fromOwnScript(filename: string | undefined, origin: string): boolean {
  if (!filename) return true
  if (/^(chrome|moz|safari|safari-web)-extension:/.test(filename)) return false
  try {
    return new URL(filename, origin).origin === origin
  } catch {
    return true
  }
}

/**
 * True for the bare "Script error." a browser reports when it hides an error's
 * detail: a cross-origin script, or a script the browser itself put in the
 * page. Firefox and Chrome on iOS inject their own scripts into every page
 * (autofill, reader view, translation) and WebKit reports their throws this
 * way, with no file, line or error object. The game's own scripts are same
 * origin, so their errors always come with a real message.
 */
export function hiddenBrowserError(message: string | undefined, error: unknown): boolean {
  return error == null && /^script error\.?$/i.test((message ?? '').trim())
}

/** "file.js:12:5" for an error event, or '' when it names no file. */
export function errorPlace(filename: string | undefined, line?: number, column?: number): string {
  if (!filename) return ''
  const file = filename.split(/[?#]/)[0].split('/').pop() || filename
  return `${file}${line ? `:${line}` : ''}${line && column ? `:${column}` : ''}`
}

/** The errors so far, one entry per distinct message and place, oldest first, at most `limit`. */
export function createErrorLog(limit = 20) {
  const entries: CapturedError[] = []
  return {
    entries: entries as readonly CapturedError[],
    get total() {
      return entries.reduce((sum, entry) => sum + entry.count, 0)
    },
    /** Adds one occurrence; `isNew` is true the first time this message and place are seen. */
    add(message: string, stack: string, now: number): { entry: CapturedError; isNew: boolean } {
      const place = stack.split('\n')[0] ?? ''
      const known = entries.find((entry) => entry.message === message && (entry.stack.split('\n')[0] ?? '') === place)
      if (known) {
        known.count++
        known.last = now
        return { entry: known, isNew: false }
      }
      const entry: CapturedError = { message: message.slice(0, 500), stack, count: 1, first: now, last: now }
      entries.push(entry)
      // Keep the first errors (usually the cause) and the latest; drop from the middle.
      if (entries.length > limit) entries.splice(Math.floor(limit / 2), 1)
      return { entry, isNew: true }
    },
  }
}
export type ErrorLog = ReturnType<typeof createErrorLog>

export interface ReportContext {
  version: string
  /** ISO time the report was made. */
  at: string
  page: string
  agent: string
  screen: string
}

/** Plain text a player can paste into a bug report. */
export function errorReport(entries: readonly CapturedError[], context: ReportContext): string {
  const lines = [
    `SkiScrapeX ${context.version} error report`,
    `Time: ${context.at}`,
    `Page: ${context.page}`,
    `Browser: ${context.agent}`,
    `Screen: ${context.screen}`,
    '',
  ]
  if (!entries.length) lines.push('No errors recorded.')
  for (const entry of entries) {
    const when = `${(entry.first / 1000).toFixed(1)} s${entry.count > 1 ? ` (x${entry.count}, last ${(entry.last / 1000).toFixed(1)} s)` : ''}`
    lines.push(`[${when}] ${entry.message}`)
    if (entry.stack) lines.push(...entry.stack.split('\n').map((line) => `    ${line}`))
  }
  return lines.join('\n')
}

// --- On the page -------------------------------------------------------------

let log: ErrorLog | null = null
let onNew: ((entry: CapturedError) => void) | null = null
let onRepeat: (() => void) | null = null

/**
 * Records a thrown value. Works before `installErrorCapture` too (it then only
 * logs to the console). Each distinct error reaches the console once, so a
 * throw repeated every frame does not flood it.
 */
export function captureError(thrown: unknown, where = '') {
  const { message, stack } = describeError(thrown)
  const text = where ? `${where}: ${message}` : message
  if (!log) {
    console.error(thrown)
    return
  }
  const { entry, isNew } = log.add(text, stack, typeof performance === 'undefined' ? 0 : performance.now())
  if (isNew) {
    if (where) console.error(`${where}:`, thrown)
    else console.error(thrown)
    onNew?.(entry)
  } else onRepeat?.()
}

/** The report for whatever has been captured so far (for the feedback form, #163). */
export function currentErrorReport(): string {
  return errorReport(log?.entries ?? [], pageContext())
}

function pageContext(): ReportContext {
  return {
    version: VERSION,
    at: new Date().toISOString(),
    page: `${location.pathname}${location.search}`,
    agent: navigator.userAgent,
    screen: `${innerWidth}x${innerHeight} @${devicePixelRatio}x`,
  }
}

/** Listens for uncaught errors and shows the note. Call once, as early as possible. */
export function installErrorCapture() {
  if (log) return
  log = createErrorLog()
  const errors = log

  const note = document.createElement('div')
  note.id = 'error-note'
  note.setAttribute('role', 'status')
  note.hidden = true
  note.innerHTML =
    '<span class="error-note-text"></span>' +
    '<span class="error-note-buttons">' +
    '<button type="button" data-error="copy">Copy details</button>' +
    '<button type="button" data-error="hide" aria-label="Hide">Hide</button>' +
    '</span>'
  const text = note.querySelector('.error-note-text') as HTMLElement
  const copy = note.querySelector('[data-error="copy"]') as HTMLButtonElement
  let manual: HTMLTextAreaElement | null = null

  const refresh = () => {
    const total = errors.total
    text.textContent = `Something went wrong${total > 1 ? ` (${total > 999 ? '999+' : total} errors)` : ''}. The game is still running.`
  }
  const show = () => {
    refresh()
    copy.textContent = 'Copy details'
    if (!note.isConnected) document.body.append(note)
    note.hidden = false
  }
  onNew = show
  onRepeat = () => {
    if (!note.hidden) refresh()
  }

  note.addEventListener('click', (event) => {
    const action = (event.target as HTMLElement).closest<HTMLElement>('[data-error]')?.dataset.error
    if (action === 'hide') {
      note.hidden = true
      manual?.remove()
      manual = null
    } else if (action === 'copy') {
      const report = currentErrorReport()
      const fallback = () => {
        // No clipboard (an insecure page, or the browser said no): show the text selected, ready to copy.
        manual?.remove()
        manual = document.createElement('textarea')
        manual.readOnly = true
        manual.value = report
        manual.setAttribute('aria-label', 'Error details')
        note.append(manual)
        manual.select()
        copy.textContent = 'Select and copy'
      }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(report).then(() => (copy.textContent = 'Copied'), fallback)
      } else fallback()
    }
  })
  // Keys pressed in the note's buttons are for the buttons, not the skier.
  note.addEventListener('keydown', (event) => event.stopPropagation())

  window.addEventListener('error', (event) => {
    if (!fromOwnScript(event.filename, location.origin)) return
    if (hiddenBrowserError(event.message, event.error)) {
      // Not the game's: no note, but leave a trace for anyone debugging.
      console.warn('Ignored a browser error with no detail (an injected or cross-origin script):', event.message)
      return
    }
    if (event.error != null) captureError(event.error, '')
    else {
      // No error object, so no stack: keep the place the browser gave instead.
      const place = errorPlace(event.filename, event.lineno, event.colno)
      captureError(place ? `${event.message} @ ${place}` : event.message, '')
    }
  })
  window.addEventListener('unhandledrejection', (event) => captureError(event.reason, 'Unhandled promise'))
}
