/**
 * The ride report the pause menu copies (Stu, 2026-12-06): enough about the build, the rider, the settings and
 * the last air for a note pasted into chat to be reproduced, with a line left for what felt wrong. Plain text,
 * no upload: it only goes where Stu pastes it.
 */
import type { AirReport, Approach } from '../app/rideLog'

export interface RideReport {
  version: string
  /** Short checksum of the terrain heights, when the mountain is loaded. */
  terrain?: string
  /** Local date and time, as the player's clock shows it. */
  when: string
  /** Where am I (ui/whereAmI.ts spotNote, without its version). */
  spot: string
  rider: string
  controls: string
  device: string
  assists: string
  camera: string
  /** The link query that sets the same assists. */
  link: string
  approach: Approach | null
  air: AirReport | null
  practice?: string[]
}

const kmh = (ms: number) => `${Math.round(ms * 3.6)} km/h`
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`
const side = (m: number) => (Math.abs(m) < 0.5 ? 'on its middle' : `${Math.abs(m).toFixed(1)} m ${m > 0 ? 'right' : 'left'} of its middle`)
const turned = (d: number) => (Math.abs(d) < 2 ? 'straight down its line' : `${Math.round(Math.abs(d))}° ${d > 0 ? 'right' : 'left'} of its line`)

/** The approach as a link: `?at=x,z,heading°,km/h` drops a rider there, rolling (main.ts `spawnOverride`). */
export function approachLink(approach: Approach): string {
  const s = approach.state
  return `?at=${s.x.toFixed(1)},${s.z.toFixed(1)},${((s.heading * 180) / Math.PI).toFixed(1)},${Math.round(s.speed * 3.6)}`
}

/** One sentence on the last air. */
export function airWords(air: AirReport): string {
  const parts: string[] = []
  const trim = Math.round((air.lipAfter - air.lipBefore) * 3.6)
  parts.push(`${air.what}.`)
  parts.push(`${air.runUp !== null ? `Run-up ${kmh(air.runUp)}, ` : ''}lip ${kmh(air.lipAfter)}${trim ? ` (park trim ${signed(trim)} km/h)` : ''}${air.offLine !== null ? `, ${turned(air.offLine)}` : ''}${air.offMiddle !== null ? `, ${side(air.offMiddle)}` : ''}.`)
  const spin = Math.round(air.spinAtLip)
  parts.push(`${spin ? `Spinning ${Math.abs(spin)}°/s ${spin > 0 ? 'right' : 'left'} off the lip` : 'No spin off the lip'}${air.popUp > 0.05 ? `, popped ${air.popUp.toFixed(1)} m/s` : ', no pop'}.`)
  const landing = [air.trick, air.grade, air.outcome ? `landed ${air.outcome}` : null].filter(Boolean).join(', ')
  parts.push(`${air.airTime.toFixed(1)} s in the air${landing ? `: ${landing}` : ''}${air.crashed ? ', crashed' : ''}.`)
  if (air.spinErr !== null || air.efh !== null) {
    const bits = [
      air.spinErr !== null ? `skis ${Math.round(air.spinErr)}° off the line` : null,
      air.flipErr !== null ? `${Math.round(air.flipErr)}° tipped` : null,
      air.efh !== null ? `impact ${air.efh.toFixed(1)} m` : null,
    ].filter(Boolean)
    parts.push(`Touchdown: ${bits.join(', ')}.`)
  }
  return parts.join(' ')
}

/** The report as copied: a few labelled lines, then a line for what happened. */
export function rideReport(r: RideReport): string {
  const lines = [
    `SkiScrapeX ride report: v${r.version}${r.terrain ? `, terrain ${r.terrain}` : ''}, ${r.when}`,
    `Where: ${r.spot}`,
    `Rider: ${r.rider}, ${r.controls}, ${r.device}`,
    `Assists: ${r.assists}`,
    `Camera: ${r.camera}`,
    `Last air: ${r.air ? airWords(r.air) : 'none yet'}`,
  ]
  if (r.approach) lines.push(`Run-up to retry: ${approachLink(r.approach)} (x, z, heading°, km/h), ${r.approach.lead.toFixed(1)} s before ${r.approach.what}`)
  lines.push(`Same assists: ?${r.link}`)
  if (r.practice) lines.push(...r.practice)
  lines.push('What happened: ')
  return lines.join('\n')
}
