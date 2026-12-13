/**
 * Air control schemes for the regular controls, to ride one after another (Stu, 2026-12-09: "the end of
 * each run on the menu, choose a different control scheme ... just for the test previews").
 *
 * - `classic`: 0.9.86 as it was. A direction held in the crouch winds up a spin by how long it is held;
 *   back or forward flips only when pushed after the crouch began, and needs a fresh push in the air.
 * - `hold` ("Hold through"): crouched at a lip, the stick as it stands is the trick, and how far it is
 *   pushed sets the speed for the whole air. Held on it keeps turning at that speed; let go, it finishes
 *   the turn it is in. New rotations must begin within 0.30 s of takeoff. On a controller the right
 *   stick picks the grab.
 * - `trick` ("Trick stick"): the same rules on the right stick, which needs no crouch. The left stick only
 *   ever steers, tucks and brakes, and in the air picks the grab. Controller only; keys and touch ride `hold`.
 * - `bumper` ("Bumper pop"): `trick` with an extra pop button on LB / L1. Y / △ cycles the camera.
 *
 * The picker shows in test builds (`VITE_TEST_BUILD=1`) and on the local dev server, where a link can also
 * name a scheme (`?air=hold`). The live game shows no picker and ignores the link (main.ts; Stu, 2026-12-12).
 * The choice is kept on this device under its own key, apart from the saved settings. Steer + body
 * controls are not changed by any of them.
 *
 * Pure but for the storage it is handed.
 */
export type AirScheme = 'classic' | 'hold' | 'trick' | 'bumper'

export const usesTrickStick = (scheme: AirScheme) => scheme === 'trick' || scheme === 'bumper'

export const effectiveAirScheme = (scheme: AirScheme, pad: boolean): AirScheme =>
  !pad && usesTrickStick(scheme) ? 'hold' : scheme

export interface AirSchemeInfo {
  id: AirScheme
  name: string
  /** One line for the picker's button. */
  short: string
  /** How to ride it, a line each. */
  how: string[]
}

const TRICK_HOW = [
  'The left stick steers, tucks and brakes. The right stick spins and flips, even when you ride off the lip standing tall.',
  'How far you push the right stick sets the spin speed. Keep holding to keep turning, or let go to finish the turn you are in.',
  'Start spins, flips and corks at the lip or within 0.30 s of takeoff. A flip also needs enough airtime for a full turn.',
  'Grab with either trigger. Left stick up or down changes the grab.',
  'Keys and touch use B · Hold through.',
]

export const AIR_SCHEMES: readonly AirSchemeInfo[] = [
  {
    id: 'classic',
    name: 'A · Current',
    short: 'Wind up by timing',
    how: [
      'Spin: hold a direction in the crouch. How long you hold it sets how hard it throws.',
      'Flip: push back or forward after you crouch. Held from before the crouch it does nothing, and in the air it needs a fresh push.',
      'Grab: a trigger, with the left stick up or down to pick which.',
    ],
  },
  {
    id: 'hold',
    name: 'B · Hold through',
    short: 'The stick at the lip is the trick',
    how: [
      'Crouch, and whatever the left stick is doing as you leave the lip is the trick: sideways spins, back is a backflip, forward a front flip, a corner corks.',
      'The spin speed is set at the lip by how far the stick is pushed, and stays. In the air you only choose when it stops: keep holding to keep turning, let go and it finishes the turn it is in.',
      'Start spins, flips and corks at the lip or within 0.30 s of takeoff. A flip also needs enough airtime for a full turn.',
      'Near a park jump, holding back can set up a backflip without crouching.',
      'Grab: a trigger. The right stick up or down picks which, and moving it changes the grab.',
    ],
  },
  {
    id: 'trick',
    name: 'C · Trick stick',
    short: 'Tricks on the right stick',
    how: ['Hold A / × to crouch, then release to pop. LB / L1 cycles the camera.', ...TRICK_HOW],
  },
  {
    id: 'bumper',
    name: 'D · Bumper pop',
    short: 'Right-stick tricks with LB / L1 pop',
    how: ['Hold LB / L1 or A / × to crouch, then release to pop. Y / △ cycles the camera.', ...TRICK_HOW],
  },
]

export const isAirScheme = (value: unknown): value is AirScheme => AIR_SCHEMES.some((scheme) => scheme.id === value)

const KEY = 'skiscrapex.airScheme'

/** The scheme a link names for this visit (`?air=classic|hold|trick|bumper`, or `a`, `b`, `c`, `d`). */
export function linkAirScheme(search: URLSearchParams): AirScheme | undefined {
  const value = search.get('air')?.toLowerCase()
  const byLetter: Partial<Record<string, AirScheme>> = { a: 'classic', b: 'hold', c: 'trick', d: 'bumper' }
  if (value && Object.hasOwn(byLetter, value)) return byLetter[value]
  return isAirScheme(value) ? value : undefined
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** The scheme to ride: the link's, else the one picked on this device, else the current one. Outside test builds and links it is always the current one. */
export function readAirScheme(search: URLSearchParams, testBuild: boolean, store?: Store): AirScheme {
  const linked = linkAirScheme(search)
  if (linked) return linked
  if (!testBuild) return 'classic'
  try {
    const saved = store?.getItem(KEY)
    return isAirScheme(saved) ? saved : 'classic'
  } catch {
    return 'classic'
  }
}

export function writeAirScheme(scheme: AirScheme, store?: Store): void {
  try {
    store?.setItem(KEY, scheme)
  } catch {
    // Private mode: the pick holds until the page is closed.
  }
}

/** Whether the picker shows: a test build, or a link that names a scheme. */
export const airPickerOn = (search: URLSearchParams, testBuild: boolean) => testBuild || linkAirScheme(search) !== undefined
