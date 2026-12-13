/**
 * Air control schemes for the regular controls, to ride one after another (Stu, 2026-12-09: "the end of
 * each run on the menu, choose a different control scheme ... just for the test previews").
 *
 * - `classic`: a direction held in the crouch winds up a spin by how long it is held;
 *   back or forward flips only when pushed after the crouch begins.
 * - `hold` ("Hold through"): crouched at a lip, the stick as it stands is the trick, and how far it is
 *   pushed sets its spin speed. On a controller the right stick picks the grab.
 * - `trick` ("Trick stick"): the same rules on the right stick, which needs no crouch. The left stick only
 *   ever steers, tucks and brakes, and in the air picks the grab. Controller only; keys and touch ride `hold`.
 * - `bumper` ("Bumper pop"): `trick` with an extra pop button on LB / L1. Y / △ cycles the camera.
 * - `left` ("Left stick"): steer through the approach, then set the trick with the left stick as
 *   you release crouch at the lip or within 140 ms after takeoff. Keys and touch ride `hold`.
 * In flight the left stick's vertical axis adjusts rotation
 * speed slightly, except while that axis is being used to pick a grab.
 *
 * The picker shows in test builds (`VITE_TEST_BUILD=1`) and on the local dev server, where a link can also
 * name a scheme (`?air=hold`). The live game shows no picker and ignores the link (main.ts; Stu, 2026-12-12).
 * The choice is kept on this device under its own key, apart from the saved settings. Steer + body
 * controls are not changed by any of them.
 *
 * Pure but for the storage it is handed.
 */
export type AirScheme = 'classic' | 'hold' | 'trick' | 'bumper' | 'left'

export const usesTrickStick = (scheme: AirScheme) => scheme === 'trick' || scheme === 'bumper'

export const effectiveAirScheme = (scheme: AirScheme, pad: boolean): AirScheme =>
  !pad && (usesTrickStick(scheme) || scheme === 'left') ? 'hold' : scheme

export interface AirSchemeInfo {
  id: AirScheme
  name: string
  /** One line for the picker's button. */
  short: string
  /** How to ride it, a line each. */
  how: string[]
}

const AIR_POSTURE = 'In flight, left stick up tucks for a slightly faster rotation, down extends for a slightly slower rotation, and center gives your normal rate.'
const TRICK_HOW = [
  'At the lip, push the right stick sideways to spin, forward or back to flip, or diagonally to cork. You can do this while standing tall.',
  'How far you push at the lip sets the spin speed. The rotation carries through the jump after you release the stick.',
  AIR_POSTURE,
  'Grab with either trigger. Left stick up or down changes the grab.',
  'Keys and touch use B · Hold through.',
]

export const AIR_SCHEMES: readonly AirSchemeInfo[] = [
  {
    id: 'classic',
    name: 'A · Current',
    short: 'Wind up by timing',
    how: [
      'Spin: hold a direction in the crouch. How long you hold it sets how hard it throws at the lip.',
      'Flip: start the crouch, then push back or forward and hold through takeoff. Wind up a spin and flip together to cork.',
      AIR_POSTURE,
      'Grab: a trigger, with the left stick up or down to pick which.',
    ],
  },
  {
    id: 'hold',
    name: 'B · Hold through',
    short: 'The stick at the lip is the trick',
    how: [
      'Crouch, and whatever the left stick is doing as you leave the lip is the trick: sideways spins, back is a backflip, forward a front flip, a corner corks.',
      'How far you push at the lip sets the spin speed. The rotation carries through the jump after you release the stick.',
      AIR_POSTURE,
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
  {
    id: 'left',
    name: 'E · Left stick',
    short: 'Steer in, set the trick with the left stick',
    how: [
      'Steer with the left stick on the approach. Hold A / × to crouch, then aim the left stick as you release at the lip.',
      'If the stick is centered at takeoff, you can set the trick within 140 ms. Sideways spins, up or down flips, and a diagonal corks.',
      'How far you push sideways sets spin speed. Once set, the rotation direction is locked and left or right tweaks the pose.',
      AIR_POSTURE,
      'Grab with either trigger. Left stick up or down changes the grab.',
      'LB / L1 cycles the camera.',
      'Keys and touch use B · Hold through.',
    ],
  },
]

export const isAirScheme = (value: unknown): value is AirScheme => AIR_SCHEMES.some((scheme) => scheme.id === value)

const KEY = 'skiscrapex.airScheme'

/** The scheme a link names for this visit (`?air=classic|hold|trick|bumper|left`, or `a` through `e`). */
export function linkAirScheme(search: URLSearchParams): AirScheme | undefined {
  const value = search.get('air')?.toLowerCase()
  const byLetter: Partial<Record<string, AirScheme>> = { a: 'classic', b: 'hold', c: 'trick', d: 'bumper', e: 'left' }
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
