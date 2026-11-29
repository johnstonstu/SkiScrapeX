/**
 * The designer file for the backcountry mountain. The seed and the numbers here are
 * the whole mountain: `npm run gen:backcountry` turns them into the height grid.
 *
 * Positions use the mountain's own frame so they survive a reshuffle of the seed:
 *   `across`  metres from the main line, positive to the east (the rider's left looking down)
 *   `below`   metres down the hill from the summit ridge, measured on the map (not on the snow)
 * The generator resolves them to map x, z and writes them into backcountry.json.
 */

export interface ZoneSpec {
  id: string
  label: string
  /** Map length of the zone down the main line, metres. */
  length: number
  /** Height lost across it, metres. */
  drop: number
}

/** A step you ride off: a block stands on the hill, flush with the snow at its back and `drop` metres proud at its lip, so the landing below keeps its pitch. */
export interface StepSpec {
  name?: string
  across: number
  below: number
  /** Width of the lip across the hill, metres. */
  width: number
  /** Height of the face, metres. */
  drop: number
  /** How far uphill the build-up reaches, metres. Longer is a flatter run-in. */
  runIn: number
  /** Marked as a line on the map (the cliff band's named drops). */
  marked?: boolean
}

export interface DropPointSpec {
  id: string
  name: string
  across: number
  below: number
  /** Found by riding to it rather than listed from the start. */
  hidden?: boolean
}

export const DESIGN = {
  name: 'Backcountry',
  seed: 4127,
  /** Map size and cell, metres. */
  width: 4000,
  depth: 5200,
  step: 5,
  /** Metres above sea level of height 0 (the valley floor is a little above it). */
  originElevation: 900,
  /** Map z of the summit ridge on the main line, and the main line's x. */
  ridgeZ: 700,
  axisX: 2000,
  /** The main line wanders this far either side on its way down. */
  meander: 170,

  /** Top to bottom. Pitch is atan(drop / length). */
  zones: [
    { id: 'chutes', label: 'Summit chutes', length: 260, drop: 235 },
    { id: 'face', label: 'Open face', length: 470, drop: 330 },
    { id: 'bench', label: 'Upper bench', length: 110, drop: 12 },
    { id: 'cliffs', label: 'Cliff band', length: 260, drop: 165 },
    { id: 'pillows', label: 'Pillows', length: 520, drop: 240 },
    { id: 'shelf', label: 'Park shelf', length: 90, drop: 10 },
    { id: 'glades', label: 'Glades', length: 700, drop: 280 },
    { id: 'gully', label: 'Gully', length: 800, drop: 200 },
    { id: 'runout', label: 'Runout', length: 700, drop: 60 },
  ] as ZoneSpec[],

  /** The bowl: how fast the side walls rise away from the main line, and how far the ridge falls toward its ends. */
  bowl: { flat: 220, curve: 0.0007, ridgeFall: 0.2 },

  /** Rock ribs between the summit chutes: spacing across the hill and height, metres. */
  ribs: { spacing: 125, height: 28 },
  /** Fall-line spines on the west half of the open face. */
  spines: { from: -520, to: -170, spacing: 40, height: 5.5 },

  /** Wind lips on the open face: low steps that pop you into the pitch below. */
  windLips: [
    { across: 160, below: 370, width: 190, drop: 2.6, runIn: 26 },
    { across: -40, below: 500, width: 240, drop: 3.2, runIn: 30 },
    { across: 260, below: 610, width: 170, drop: 3.8, runIn: 32 },
    { across: -330, below: 690, width: 150, drop: 3, runIn: 28 },
  ] as StepSpec[],

  /** The cornice under the summit ridge, east of the main line. */
  cornice: { across: 210, below: 14, width: 150, drop: 4, runIn: 12 } as StepSpec,

  /** The cliff band: two tiers, growing from west to east, with clear snow between the drops to ride around. */
  cliffs: [
    { name: 'First Step', across: -340, below: 905, width: 70, drop: 3, runIn: 30, marked: true },
    { name: 'Second Step', across: -170, below: 925, width: 72, drop: 5, runIn: 36, marked: true },
    { name: 'The Middle', across: 10, below: 915, width: 76, drop: 7, runIn: 42, marked: true },
    { name: 'Big Brother', across: 195, below: 930, width: 80, drop: 9.5, runIn: 48, marked: true },
    { name: 'The Twelve', across: 385, below: 910, width: 86, drop: 12, runIn: 56, marked: true },
    // Lower tier: second hits in the gaps of the first.
    { across: -255, below: 1030, width: 60, drop: 4, runIn: 30 },
    { across: -80, below: 1045, width: 62, drop: 6, runIn: 36 },
    { across: 100, below: 1035, width: 64, drop: 8, runIn: 40 },
    { across: 290, below: 1050, width: 64, drop: 6, runIn: 36 },
  ] as StepSpec[],

  /** Pillow field: mounds on a jittered grid, steeper on their downhill side. */
  pillows: { cell: 27, chance: 0.6, height: [1.8, 4.6], radius: [7, 11.5], halfWidth: 430 },
  /** Pillow drops: blocks to hop off, scattered through the pillow field on a jittered grid. */
  pillowDrops: { cell: 58, chance: 0.62, width: [9, 18], height: [1.5, 3.6], halfWidth: 400 },
  /** Bigger natural hits in the pillow zone. */
  rollers: [
    { across: -120, below: 1250, width: 120, drop: 4.5, runIn: 34 },
    { across: 150, below: 1400, width: 130, drop: 5.5, runIn: 40 },
    { across: -40, below: 1540, width: 150, drop: 4, runIn: 36 },
  ] as StepSpec[],

  /** The gully: a natural halfpipe that snakes down the main line. */
  gully: { floor: 8, wall: 19, depth: 7.5, swing: 85, swingLength: 150 },

  /**
   * The park shoulder: a steady pitch that leaves the main line at the park shelf, swings out east
   * and comes back to the hut. `out` is how far east it swings; `startBelow`/`endBelow` are on the main line.
   */
  park: { startAcross: 250, endAcross: 170, out: 150, startBelow: 1650, endBelow: 3400, halfWidth: 32, shoulderSlopeDeg: 29 },

  /** The hut at the bottom, where every line ends and the sled track starts. */
  hut: { across: 60, below: 3470 },

  /** The sled track from the hut to the summit: never steeper than this. */
  sledTrack: { maxGradeDeg: 17, routeGradeDeg: 13.5, halfWidth: 6 },

  dropPoints: [
    { id: 'summit', name: 'Summit', across: 0, below: 9 },
    { id: 'face', name: 'Open face', across: -60, below: 275 },
    { id: 'cliffs', name: 'Cliff band', across: 20, below: 800 },
    { id: 'park', name: 'Park top', across: 250, below: 1655 },
    { id: 'west-ridge', name: 'West ridge', across: -820, below: 9, hidden: true },
  ] as DropPointSpec[],
}

export type Design = typeof DESIGN
