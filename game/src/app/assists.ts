/**
 * The park assists one at a time (Stu, 2026-12-06). "Landing assist" used to switch two things together:
 * the park's speed help into jumps (app/parkPace.ts) and spins and flips finishing on a landable stop by
 * themselves (`SkiEnv.assist`). They are separate settings now, with a camera option that holds its heading
 * through an air, so each can be judged on its own.
 *
 * Each one can also be set by a link for one visit, without changing what is saved, so a ride can be
 * compared A, then B, then A again: `?pace=full|half|off`, `?spinfinish=on|off`, `?aircam=travel|hold`.
 *
 * Pure: no DOM.
 */

/** How much the park eases your speed toward a jump's sweet spot: on the run-in and at the lip. */
export type PaceAssist = 'full' | 'half' | 'off'
/** What the follow camera's heading does in the air: follow the line of travel, or hold the heading from the takeoff. */
export type AirCamera = 'travel' | 'hold'

export interface AssistSettings {
  paceAssist: PaceAssist
  /** Spins and flips come round to a landable stop just before touchdown. */
  spinAssist: boolean
  airCamera: AirCamera
}

export const ASSIST_DEFAULTS: AssistSettings = { paceAssist: 'full', spinAssist: true, airCamera: 'travel' }

/** The park pace's strength for each setting (`stepParkPace`). */
export const PACE_STRENGTH: Readonly<Record<PaceAssist, number>> = { full: 1, half: 0.5, off: 0 }

const PACES: readonly PaceAssist[] = ['full', 'half', 'off']
const AIR_CAMERAS: readonly AirCamera[] = ['travel', 'hold']

export const isPaceAssist = (value: unknown): value is PaceAssist => PACES.includes(value as PaceAssist)
export const isAirCamera = (value: unknown): value is AirCamera => AIR_CAMERAS.includes(value as AirCamera)

/** The link's query names, in the order a link is written. */
const PARAM = { paceAssist: 'pace', spinAssist: 'spinfinish', airCamera: 'aircam' } as const

/** What a link sets for this visit (only the ones it names, and only values it knows). */
export function linkAssists(search: URLSearchParams): Partial<AssistSettings> {
  const out: Partial<AssistSettings> = {}
  const pace = search.get(PARAM.paceAssist)?.toLowerCase()
  if (isPaceAssist(pace)) out.paceAssist = pace
  const spin = search.get(PARAM.spinAssist)?.toLowerCase()
  if (spin === 'on' || spin === 'off') out.spinAssist = spin === 'on'
  const cam = search.get(PARAM.airCamera)?.toLowerCase()
  if (isAirCamera(cam)) out.airCamera = cam
  return out
}

/** The query that sets these values, e.g. `pace=half&spinfinish=on&aircam=hold`. */
export function assistQuery(values: AssistSettings): string {
  return `${PARAM.paceAssist}=${values.paceAssist}&${PARAM.spinAssist}=${values.spinAssist ? 'on' : 'off'}&${PARAM.airCamera}=${values.airCamera}`
}

/** One line for a ride report: each assist and whether a link set it. */
export function assistWords(values: AssistSettings, linked: Partial<AssistSettings>): string {
  const mark = (key: keyof AssistSettings) => (key in linked ? ' (link)' : '')
  return [
    `speed into jumps ${values.paceAssist}${mark('paceAssist')}`,
    `spin finishing ${values.spinAssist ? 'on' : 'off'}${mark('spinAssist')}`,
    `air camera ${values.airCamera === 'hold' ? 'holds heading' : 'follows travel'}${mark('airCamera')}`,
  ].join(', ')
}

/**
 * Link-set values for one visit over saved settings. `apply` puts them on the live settings; `forSave` is
 * what to write when a setting changes: the saved values back in place of the link's, except a setting the
 * player has just changed by hand, which is theirs from then on.
 */
export function createLinkOverrides<S extends AssistSettings>(settings: S, linked: Partial<AssistSettings>) {
  const saved: Partial<AssistSettings> = {}
  const live = { ...linked }
  for (const key of Object.keys(linked) as (keyof AssistSettings)[]) {
    ;(saved as Record<string, unknown>)[key] = settings[key]
    ;(settings as Record<string, unknown>)[key] = linked[key]
  }
  return {
    /** The values the link still holds (a setting changed by hand drops out). */
    get linked(): Partial<AssistSettings> {
      return live
    },
    forSave(next: S, changed?: string): S {
      if (changed && changed in live) {
        delete (live as Record<string, unknown>)[changed]
        delete (saved as Record<string, unknown>)[changed]
      }
      return { ...next, ...saved }
    },
  }
}
