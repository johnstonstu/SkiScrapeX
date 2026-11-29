/**
 * Player feedback reports: what one report holds, the plain-text copy a
 * tester can paste anywhere, and sending it to the feedback sheet.
 *
 * Sending is a single cross-origin POST with a text/plain body (no CORS
 * preflight, which a Google Apps Script web app cannot answer). The response
 * is opaque, so a resolved fetch counts as sent. Anything that fails (offline,
 * no endpoint set, or the page sits in a sandboxed frame that blocks the
 * request, as the preview artifact does) goes to an outbox in localStorage
 * and the form shows the text to copy instead, so a report is never lost.
 * See docs/feedback.md and tools/feedback/Code.gs.
 */
import { readJson, writeJson } from './storage'

export const FEEDBACK_SCHEMA = 1

export interface FeedbackReport {
  schema: number
  /** Random id so a report retried from the outbox is not counted twice. */
  id: string
  /** ISO time the form was sent. */
  at: string
  build: string
  /** Page address without the hash, so a review link (`?at=`, `?park=`) comes along. */
  url: string
  /** Run, park or lift where the form was opened, and the HUD title then. */
  place: string
  title: string
  area: string
  mode: string
  ride: string
  input: string
  device: { mobile: boolean; touch: boolean; screen: string; ua: string }
  quality: string
  /** Where the skier stood: metres and heading in degrees, for `?at=x,z,heading`. */
  at_xz: [number, number, number] | null
  /** Seconds since the page loaded. */
  session: number
  answers: Record<string, string>
  text: string
  /** Optional, the tester's own choice. */
  name: string
  /** JPEG data URL of the view, if the tester kept it. */
  screenshot: string | null
}

export type FeedbackContext = Omit<FeedbackReport, 'schema' | 'id' | 'at' | 'answers' | 'text' | 'name' | 'screenshot'>

const OUTBOX_KEY = 'skiscrapex.feedbackOutbox'
const NAME_KEY = 'skiscrapex.feedbackName'
/** Keep the outbox small: screenshots are dropped from stored reports. */
const OUTBOX_MAX = 10
export const TEXT_MAX = 4000

export function newReport(context: FeedbackContext, answers: Record<string, string>, text: string, name: string, screenshot: string | null, now = new Date()): FeedbackReport {
  return {
    schema: FEEDBACK_SCHEMA,
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: now.toISOString(),
    ...context,
    answers: { ...answers },
    text: text.trim().slice(0, TEXT_MAX),
    name: name.trim().slice(0, 60),
    screenshot,
  }
}

/** A review link that puts a developer where the report was made. */
export function reviewLink(report: Pick<FeedbackReport, 'url' | 'at_xz'>): string {
  if (!report.at_xz) return ''
  try {
    const url = new URL(report.url)
    url.search = ''
    url.hash = ''
    // Commas left as they are so the link reads like the README's `?at=x,z,heading`.
    return `${url.toString()}?at=${report.at_xz.map((v) => Math.round(v)).join(',')}`
  } catch {
    return ''
  }
}

/** Human-readable report for pasting into a text or email when sending fails. */
export function reportText(report: FeedbackReport): string {
  const lines = [
    `SkiScrapex feedback · ${report.build} · ${report.at.slice(0, 16).replace('T', ' ')} UTC`,
    `Where: ${report.place || report.title || 'unknown'} (${report.area})`,
    `Mode: ${report.mode} · ${report.ride} · ${report.input}${report.device.mobile ? ' · phone' : ''} · graphics ${report.quality}`,
  ]
  const link = reviewLink(report)
  if (link) lines.push(`Spot: ${link}`)
  for (const [question, answer] of Object.entries(report.answers)) lines.push(`${question}: ${answer}`)
  if (report.text) lines.push('', report.text)
  if (report.name) lines.push('', `From: ${report.name}`)
  lines.push('', `id ${report.id}`)
  return lines.join('\n')
}

export function readOutbox(): FeedbackReport[] {
  const box = readJson<{ reports: FeedbackReport[] }>(OUTBOX_KEY, { reports: [] })
  return Array.isArray(box.reports) ? box.reports : []
}

function writeOutbox(reports: FeedbackReport[]): void {
  writeJson(OUTBOX_KEY, { reports: reports.slice(-OUTBOX_MAX) })
}

export function rememberedName(): string {
  return readJson<{ name: string }>(NAME_KEY, { name: '' }).name
}

export function rememberName(name: string): void {
  writeJson(NAME_KEY, { name: name.trim().slice(0, 60) })
}

type Fetch = (url: string, init: RequestInit) => Promise<unknown>

/** POST one report. Resolves true when the request went out. */
export async function postReport(endpoint: string, report: FeedbackReport, fetcher: Fetch = fetch): Promise<boolean> {
  if (!endpoint) return false
  try {
    await fetcher(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(report),
      keepalive: !report.screenshot,
    })
    return true
  } catch {
    return false
  }
}

/**
 * Send a report, then anything left in the outbox. A report that does not go
 * out is kept (without its screenshot) to try again next time.
 */
export async function sendReport(endpoint: string, report: FeedbackReport, fetcher: Fetch = fetch): Promise<boolean> {
  const sent = await postReport(endpoint, report, fetcher)
  const waiting = readOutbox().filter((old) => old.id !== report.id)
  if (!sent) {
    writeOutbox([...waiting, { ...report, screenshot: null }])
    return false
  }
  const left: FeedbackReport[] = []
  for (const old of waiting) if (!(await postReport(endpoint, old, fetcher))) left.push(old)
  writeOutbox(left)
  return true
}
