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

/** One stretch of a line's fall-line profile. */
export interface SegmentSpec {
  /** Named stretches of the main line become the zones in backcountry.json. */
  id?: string
  label?: string
  /** Map length down the line, metres. */
  length: number
  /** Pitch in degrees. Every line is scaled a little so they all lose `upperDrop` by the park shelf. */
  pitch: number
}

/** A line off the ridge: its own profile from the ridge to the park shelf, `across` metres from the main line. */
export interface LineSpec {
  id: string
  name: string
  across: number
  /** False where the line runs straight on into the glades, with no flat park shelf under it. */
  shelf?: boolean
  segments: SegmentSpec[]
}

/** A chute between two rock ribs. */
export interface ChuteSpec {
  across: number
  from: number
  to: number
  /** Width of snow between the ribs, metres. */
  width: number
  /** Height of the ribs, metres. */
  wall: number
  /** The chute swings this far either side over `bendLength` metres. */
  bend?: number
  bendLength?: number
  /** A narrows: `at` is 0..1 down the chute, `width` the snow left there. */
  choke?: { at: number; width: number }
}

/** A gully cut into the hill: a floor to ride and banks to turn on. */
export interface GullySpec {
  across: number
  from: number
  to: number
  floor: number
  wall: number
  depth: number
  swing: number
  swingLength: number
}

/**
 * A buttress or a basin: the big shapes of the face, tens of metres proud of it or sunk into it, running down
 * the fall line. Spurs carry the ridges you ride along with the hill falling away either side; basins hold the
 * couloirs and fan out into aprons below. Every one starts at the ridge (`below[0]`), is fullest between
 * `below[1]` and `below[2]`, and has faded into the face by `below[3]`.
 */
export interface MassifSpec {
  name: string
  across: number
  /** Metres at its fullest: positive stands proud (a spur), negative is sunk (a basin). */
  relief: number
  /** Half-width at the base, metres. */
  width: number
  below: [number, number, number, number]
  /** 0 is a rounded crest or floor, 1 a sharp one. */
  sharp?: number
  /** Share of the half-width that is flat: a basin's floor, a spur's broad top. */
  floor?: number
  /** It grows this much wider by its foot (0.5 is half as wide again). */
  widen?: number
}

/** A wall of fall-line spines. */
export interface SpineSpec {
  across: [number, number]
  below: [number, number]
  spacing: number
  height: number
}

/** Mounds on a jittered grid: pillows, mushrooms and knolls are the same shape at different sizes. */
export interface MoundSpec {
  id: string
  across: [number, number]
  below: [number, number]
  cell: number
  chance: number
  height: [number, number]
  radius: [number, number]
  /** How short the downhill side is next to the uphill side: smaller is a steeper nose. */
  nose: number
  /** Share of mounds that get a snow lip block on the nose, so they throw you. */
  lip?: number
}

/** A staircase of pillow drops straight down the fall line. */
export interface PillowLineSpec {
  across: number
  from: number
  count: number
  spacing: number
  width: number
  drop: [number, number]
}

/**
 * A band of rock across the fall line, broken into blocks you can drop, with doors between them to ride through:
 * the narrow way down on a grid too coarse for a narrow chute. Blocks stand on the hill like the cliff band's.
 */
export interface RockBandSpec {
  name: string
  /** West and east ends, metres across. */
  across: [number, number]
  /** Where its west end sits; `slant` metres further down at its east end. */
  below: number
  slant?: number
  /** Face height of its blocks, metres. */
  height: [number, number]
  /** Gaps to ride through: centre (metres across) and width of snow between the rocks. */
  doors: { at: number; width: number }[]
}

/** Snow-capped rocks stacked down a steep nose: a staircase of pillows, one or two to a step. */
export interface PillowStackSpec {
  name: string
  across: number
  below: number
  count: number
  /** Metres down the hill from one step to the next, and how far either side of the stack's line a pillow sits. */
  spacing: number
  spread: number
  drop: [number, number]
  width: [number, number]
}

/** A built hit out on the mountain: park features on a short line down the fall line. */
export interface HitSpec {
  name: string
  across: number
  below: number
  /** Ids from the park's feature list, in a row across the hill. */
  features: string[]
}

/**
 * Fall-line relief over the upper mountain: ribs and runnels that run down the hill, so no stretch of a line is flat
 * from one side to the other. Two scales: broad ribs `spacing` metres apart, and finer runnels inside them.
 */
export interface ReliefSpec {
  /** Rib height, metres, and how far apart they sit across the hill and run down it. */
  height: number
  spacing: number
  length: number
  /** 0 is rounded swells, 1 is sharp crests with rounded troughs between. */
  sharp: number
  runnels: { height: number; spacing: number; length: number }
  /** Metres either side of the main line it reaches; past that it fades out on the walls. */
  reach: number
  /** Kept off the built hits by this many metres, so their benches stay benches. */
  clearOfHits: number
}

/**
 * Natural lips, found rather than placed: the generator looks for roll-overs on the finished ground, where the
 * hill breaks away steeper, and stands a lip block there. A share of them are short and tall, like a kicker
 * someone shaped. One try per cell at most.
 */
export interface NaturalLipSpec {
  cell: number
  chance: number
  across: [number, number]
  below: [number, number]
  /** The hill below must be at least this many degrees steeper than above. */
  minBreakDeg: number
  /** Pitch of the landing below the lip, degrees. */
  landing: [number, number]
  width: [number, number]
  height: [number, number]
  /** Share that are kickers: narrow, taller and with a short run-in. */
  kickers: number
  /** Metres to keep from any other drop, hit, drop-in, the park and the sled track. */
  clear: number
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
  /** The main line wanders this far either side on its way down, below the park shelf. Above it every line runs straight down the map. */
  meander: 170,

  /** Height every line loses between the ridge and the park shelf, metres. */
  upperDrop: 1170,

  /**
   * The lines off the ridge, west to east. Each has its own profile, so the pitch changes down a line and from
   * one line to the next. Lengths in a line add up to the same total; the ground between two lines blends them.
   */
  lines: [
    {
      id: 'spines', shelf: false, name: 'West spines', across: -640,
      segments: [{ length: 40, pitch: 30 }, { length: 520, pitch: 43 }, { length: 120, pitch: 20 }, { length: 180, pitch: 39 }, { length: 40, pitch: 28 }, { length: 160, pitch: 39 }, { length: 100, pitch: 15 }, { length: 200, pitch: 33 }, { length: 50, pitch: 20 }, { length: 290, pitch: 32 }],
    },
    {
      id: 'hourglass', shelf: false, name: 'The Hourglass', across: -380,
      segments: [{ length: 60, pitch: 36 }, { length: 420, pitch: 45 }, { length: 90, pitch: 12 }, { length: 330, pitch: 40 }, { length: 140, pitch: 20 }, { length: 240, pitch: 33 }, { length: 60, pitch: 20 }, { length: 360, pitch: 32 }],
    },
    {
      id: 'main', name: 'Main face', across: 0,
      segments: [
        { id: 'chutes', label: 'Summit chutes', length: 200, pitch: 43 },
        { id: 'knolls', label: 'Top knolls', length: 150, pitch: 29 },
        { id: 'face', label: 'Open face', length: 260, pitch: 40 },
        { id: 'roll', label: 'The roll', length: 90, pitch: 22 },
        { id: 'lower-face', label: 'Lower face', length: 200, pitch: 39 },
        { id: 'bench', label: 'Upper bench', length: 100, pitch: 8 },
        { id: 'cliffs', label: 'Cliff band', length: 240, pitch: 35 },
        { id: 'step', label: 'The step', length: 120, pitch: 22 },
        { id: 'pillows', label: 'Pillows', length: 340, pitch: 35 },
      ],
    },
    {
      id: 'trench', name: 'The Trench', across: 290,
      segments: [{ length: 80, pitch: 35 }, { length: 230, pitch: 37 }, { length: 60, pitch: 26 }, { length: 200, pitch: 38 }, { length: 50, pitch: 27 }, { length: 160, pitch: 36 }, { length: 120, pitch: 14 }, { length: 300, pitch: 39 }, { length: 180, pitch: 35 }, { length: 60, pitch: 22 }, { length: 260, pitch: 33 }],
    },
    {
      id: 'couloirs', shelf: false, name: 'Dogleg couloirs', across: 540,
      segments: [{ length: 50, pitch: 34 }, { length: 380, pitch: 45 }, { length: 110, pitch: 14 }, { length: 300, pitch: 40 }, { length: 160, pitch: 21 }, { length: 260, pitch: 33 }, { length: 60, pitch: 21 }, { length: 380, pitch: 32 }],
    },
    {
      id: 'east', shelf: false, name: 'East shoulder', across: 800,
      segments: [{ length: 300, pitch: 31 }, { length: 220, pitch: 44 }, { length: 140, pitch: 12 }, { length: 200, pitch: 39 }, { length: 40, pitch: 29 }, { length: 160, pitch: 39 }, { length: 220, pitch: 34 }, { length: 60, pitch: 22 }, { length: 360, pitch: 33 }],
    },
  ] as LineSpec[],

  /** Below the park shelf every line shares one profile. Pitch is atan(drop / length). */
  zones: [
    { id: 'shelf', label: 'Park shelf', length: 90, drop: 10 },
    { id: 'glades', label: 'Glades', length: 700, drop: 280 },
    { id: 'gully', label: 'Gully', length: 800, drop: 200 },
    { id: 'runout', label: 'Runout', length: 700, drop: 60 },
  ] as ZoneSpec[],

  /**
   * The bowl: the side walls rise away from the main line beyond `flat` metres. The upper mountain is a wide
   * face (`upperFlat`), so its lines run straight down; from the park shelf the walls close in to funnel
   * everything to the hut. `ridgeFall` is how fast the ridge drops toward its ends. Past the outermost lines the
   * ground eases over `wallBlend` metres into one steady pitch.
   */
  bowl: { flat: 220, upperFlat: 700, curve: 0.0007, ridgeFall: 0.12, wallBlend: 330, crest: 30 },

  /**
   * The big shapes of the face, west to east: a basin under each couloir line and a spur between them, so a
   * line is a place with walls and crests beside it rather than a strip of one big pitch.
   */
  massif: [
    { name: 'West wall basin', across: -1005, relief: -30, width: 80, below: [0, 110, 600, 1250], floor: 0.2, widen: 0.4 },
    { name: 'West buttress', across: -800, relief: 30, width: 130, below: [40, 300, 900, 1350], sharp: 0.6 },
    { name: 'Hourglass rib', across: -520, relief: 26, width: 72, below: [20, 160, 700, 1060], sharp: 0.75 },
    { name: 'Hourglass basin', across: -380, relief: -36, width: 110, below: [0, 120, 650, 1120], floor: 0.3, widen: 0.5 },
    { name: 'Central buttress', across: -165, relief: 30, width: 85, below: [60, 300, 850, 1150], sharp: 0.6 },
    { name: 'Trench', across: 290, relief: -40, width: 82, below: [0, 100, 900, 1300], floor: 0.2, widen: 0.3 },
    { name: 'Trench rib', across: 412, relief: 30, width: 70, below: [20, 150, 800, 1150], sharp: 0.75 },
    { name: 'Couloir cirque', across: 545, relief: -30, width: 190, below: [0, 80, 480, 900], floor: 0.55, widen: 0.2 },
    { name: 'East shoulder', across: 800, relief: 30, width: 140, below: [80, 400, 900, 1350], sharp: 0.3 },
    { name: 'East wall rib', across: 960, relief: 25, width: 70, below: [40, 200, 700, 1100], sharp: 0.7 },
    { name: 'East wall basin', across: 1070, relief: -30, width: 80, below: [0, 100, 600, 1200], floor: 0.2, widen: 0.4 },
  ] as MassifSpec[],

  /** Chutes: every one its own width, length and line. */
  chutes: [
    // Summit chutes on the main face.
    { across: -150, from: 26, to: 200, width: 34, wall: 22, bend: 8, bendLength: 170 },
    { across: -42, from: 22, to: 190, width: 58, wall: 20 },
    { across: 96, from: 28, to: 215, width: 27, wall: 26, bend: 12, bendLength: 190, choke: { at: 0.55, width: 20 } },
    { across: -252, from: 30, to: 175, width: 21, wall: 18, bend: 6, bendLength: 145 },
    // The Hourglass: wide in, a narrows in the middle, wide out.
    { across: -380, from: 44, to: 480, width: 66, wall: 30, bend: 16, bendLength: 440, choke: { at: 0.5, width: 22 } },
    // The dogleg couloirs: three that bend around rock.
    { across: 452, from: 44, to: 400, width: 24, wall: 28, bend: 16, bendLength: 180 },
    { across: 540, from: 40, to: 430, width: 42, wall: 26, bend: 24, bendLength: 390 },
    { across: 634, from: 48, to: 415, width: 30, wall: 30, bend: 12, bendLength: 240, choke: { at: 0.8, width: 21 } },

    // Out on the walls, past the outermost lines: a narrow couloir each side, off its own drop-in.
    { across: -1010, from: 30, to: 540, width: 23, wall: 28, bend: 14, bendLength: 260, choke: { at: 0.62, width: 20 } },
    { across: 1080, from: 32, to: 470, width: 26, wall: 26, bend: 18, bendLength: 470 },
    // A short dogleg off the West spines bench, and a slot through the Hourglass's lower pitch.
    { across: -880, from: 600, to: 930, width: 22, wall: 18, bend: 20, bendLength: 330 },
    { across: -470, from: 640, to: 900, width: 30, wall: 16, choke: { at: 0.45, width: 21 } },
  ] as ChuteSpec[],

  /** Steep gullies up high. */
  steepGullies: [
    { across: 290, from: 70, to: 775, floor: 9, wall: 26, depth: 12, swing: 38, swingLength: 200 },
    { across: -330, from: 1090, to: 1630, floor: 8, wall: 20, depth: 8, swing: 34, swingLength: 170 },
    // The far walls: a gully each side that carries on below the wall couloirs.
    { across: -1000, from: 600, to: 1320, floor: 7, wall: 22, depth: 10, swing: 30, swingLength: 230 },
    { across: 1060, from: 540, to: 1250, floor: 8, wall: 24, depth: 11, swing: 42, swingLength: 260 },
    // A shallow one down the East shoulder's lower pitch, through the knolls.
    { across: 700, from: 1090, to: 1600, floor: 7, wall: 18, depth: 6, swing: 26, swingLength: 150 },
  ] as GullySpec[],

  /** Spine walls. */
  spineWalls: [
    { across: [-810, -500], below: [50, 560], spacing: 36, height: 9 },
    { across: [-250, -70], below: [380, 600], spacing: 40, height: 5.5 },
  ] as SpineSpec[],

  /** Mounds: pillows, mushrooms and knolls. */
  mounds: [
    { id: 'pillows', across: [-210, 210], below: [1385, 1675], cell: 27, chance: 0.6, height: [1.8, 4.6], radius: [7, 11.5], nose: 0.55 },
    { id: 'tree-pillows', across: [-520, 620], below: [1810, 2080], cell: 36, chance: 0.4, height: [1.2, 2.6], radius: [5, 8], nose: 0.55 },
    { id: 'mushrooms-west', across: [-800, -500], below: [700, 905], cell: 62, chance: 0.55, height: [3.4, 5.6], radius: [10, 14], nose: 0.4, lip: 0.5 },
    { id: 'mushrooms-east', across: [430, 670], below: [560, 830], cell: 62, chance: 0.55, height: [3.4, 5.6], radius: [10, 14], nose: 0.4, lip: 0.5 },
    { id: 'knolls-top', across: [-200, 200], below: [215, 335], cell: 95, chance: 0.65, height: [3, 6], radius: [20, 32], nose: 0.6, lip: 0.6 },
    { id: 'knolls-snowfield', across: [660, 960], below: [50, 285], cell: 100, chance: 0.6, height: [3, 6.5], radius: [20, 34], nose: 0.6, lip: 0.5 },
    { id: 'knolls-apron', across: [-520, -250], below: [590, 715], cell: 100, chance: 0.6, height: [3, 6], radius: [20, 32], nose: 0.6, lip: 0.5 },
    { id: 'knolls-west', across: [-820, -430], below: [1180, 1660], cell: 110, chance: 0.6, height: [3, 7], radius: [22, 36], nose: 0.6, lip: 0.4 },
    { id: 'knolls-east', across: [440, 960], below: [1170, 1660], cell: 110, chance: 0.6, height: [3, 7], radius: [22, 36], nose: 0.6, lip: 0.4 },
  ] as MoundSpec[],

  /** Pillow lines: staircases of drops. */
  pillowLines: [
    { across: -700, from: 720, count: 6, spacing: 24, width: 13, drop: [1.6, 2.8] },
    { across: 230, from: 1230, count: 7, spacing: 22, width: 12, drop: [1.5, 2.6] },
    { across: 355, from: 1260, count: 5, spacing: 26, width: 15, drop: [2, 3.2] },
    { across: 735, from: 690, count: 8, spacing: 22, width: 12, drop: [1.5, 2.6] },
    { across: 805, from: 720, count: 6, spacing: 27, width: 15, drop: [2, 3.4] },
    { across: 880, from: 700, count: 7, spacing: 23, width: 13, drop: [1.6, 2.8] },
  ] as PillowLineSpec[],

  /** Rock bands with doors: drop a block or thread the slot between two. */
  rockBands: [
    { name: 'Face band', across: [-110, 170], below: 540, slant: 14, height: [3.5, 6.5], doors: [{ at: 2, width: 11 }, { at: 96, width: 9 }] },
    { name: 'Spine band', across: [-715, -565], below: 960, slant: -8, height: [3, 5.5], doors: [{ at: -640, width: 12 }] },
    { name: 'Hourglass gate', across: [-470, -290], below: 760, slant: 10, height: [4, 7.5], doors: [{ at: -398, width: 12 }, { at: -330, width: 9 }] },
    { name: 'Cirque band', across: [465, 625], below: 1060, slant: -12, height: [3.5, 6], doors: [{ at: 522, width: 11 }, { at: 588, width: 9 }] },
    { name: 'Shoulder band', across: [735, 885], below: 1120, slant: 10, height: [3.5, 7], doors: [{ at: 792, width: 12 }] },
    { name: 'West wall step', across: [-1048, -962], below: 572, height: [4, 6.5], doors: [{ at: -1004, width: 10 }] },
    { name: 'East wall step', across: [1028, 1112], below: 508, height: [3.5, 6], doors: [{ at: 1071, width: 10 }] },
  ] as RockBandSpec[],

  /** Pillow stacks on the steep noses where the spurs run out. */
  pillowStacks: [
    { name: 'Buttress pillows', across: -800, below: 1130, count: 7, spacing: 15, spread: 14, drop: [1.8, 3.6], width: [8, 14] },
    { name: 'Rib pillows', across: -520, below: 905, count: 6, spacing: 14, spread: 10, drop: [1.5, 3], width: [7, 12] },
    { name: 'Second Step pillows', across: -150, below: 880, count: 5, spacing: 14, spread: 10, drop: [1.6, 3.2], width: [8, 13] },
    { name: 'Trench rib pillows', across: 428, below: 840, count: 5, spacing: 15, spread: 9, drop: [1.6, 3], width: [7, 12] },
    { name: 'East rib pillows', across: 960, below: 880, count: 6, spacing: 15, spread: 12, drop: [1.8, 3.4], width: [8, 13] },
  ] as PillowStackSpec[],

  /** Ribs and runnels down the whole upper mountain. */
  relief: { height: 7, spacing: 95, length: 380, sharp: 0.65, runnels: { height: 2, spacing: 38, length: 150 }, reach: 1080, clearOfHits: 120 } as ReliefSpec,

  /** Lips found on the roll-overs, all over the upper mountain. */
  naturalLips: { cell: 58, chance: 0.8, across: [-1150, 1150], below: [70, 1660], minBreakDeg: 5, landing: [24, 44], width: [10, 32], height: [1.3, 3.2], kickers: 0.25, clear: 32 } as NaturalLipSpec,

  /** Wind lips and roll-overs: low steps where a bench or a roll breaks into the pitch below. */
  windLips: [
    { across: -20, below: 352, width: 180, drop: 2.6, runIn: 24 },
    { across: 120, below: 480, width: 150, drop: 3, runIn: 28 },
    { across: 0, below: 702, width: 230, drop: 3.4, runIn: 26 },
    { across: -640, below: 684, width: 170, drop: 3, runIn: 24 },
    { across: -390, below: 574, width: 130, drop: 3.2, runIn: 22 },
    { across: 290, below: 902, width: 150, drop: 3.2, runIn: 24 },
    { across: 545, below: 544, width: 150, drop: 3.4, runIn: 22 },
    { across: 800, below: 664, width: 190, drop: 3.6, runIn: 26 },
    { across: -640, below: 1162, width: 160, drop: 2.6, runIn: 22 },
    { across: 540, below: 1002, width: 170, drop: 2.8, runIn: 24 },
    { across: -60, below: 1362, width: 200, drop: 2.6, runIn: 22 },
  ] as StepSpec[],

  /** Cornices under the ridge, between the drop-ins. */
  cornices: [
    { across: 210, below: 14, width: 150, drop: 4, runIn: 12 },
    { across: -515, below: 14, width: 110, drop: 3.4, runIn: 11 },
    { across: 410, below: 14, width: 90, drop: 3.6, runIn: 11 },
    { across: 900, below: 16, width: 120, drop: 3, runIn: 12 },
    // Beside the starts on the walls and the spines: drop the cornice or take the roll-in.
    { across: -598, below: 14, width: 60, drop: 3.2, runIn: 11 },
    { across: -940, below: 16, width: 50, drop: 3.4, runIn: 11 },
    { across: 1032, below: 18, width: 46, drop: 3, runIn: 11 },
  ] as StepSpec[],

  /** The cliff band: two tiers, growing from west to east, with clear snow between the drops to ride around. */
  cliffs: [
    { name: 'First Step', across: -340, below: 1045, width: 70, drop: 3, runIn: 30, marked: true },
    { name: 'Second Step', across: -170, below: 1065, width: 72, drop: 5, runIn: 36, marked: true },
    { name: 'The Middle', across: 10, below: 1055, width: 76, drop: 7, runIn: 42, marked: true },
    { name: 'Big Brother', across: 195, below: 1070, width: 80, drop: 9.5, runIn: 48, marked: true },
    { name: 'The Twelve', across: 385, below: 1050, width: 86, drop: 12, runIn: 56, marked: true },
    // Lower tier: second hits in the gaps of the first.
    { across: -255, below: 1170, width: 60, drop: 4, runIn: 30 },
    { across: -80, below: 1185, width: 62, drop: 6, runIn: 36 },
    { across: 100, below: 1175, width: 64, drop: 8, runIn: 40 },
    { across: 290, below: 1190, width: 64, drop: 6, runIn: 36 },
    // The east shoulder's cliffs, under the hanging snowfield.
    { across: 745, below: 390, width: 62, drop: 8, runIn: 40 },
    { across: 860, below: 420, width: 70, drop: 10.5, runIn: 46 },
    // Where the east couloir lets go.
    { across: 634, below: 436, width: 26, drop: 4.5, runIn: 22 },
  ] as StepSpec[],

  /** Pillow drops: blocks to hop off, scattered through the pillow field on a jittered grid. */
  pillowDrops: { cell: 58, chance: 0.62, width: [9, 18], height: [1.5, 3.6], halfWidth: 230 },
  /** Bigger natural hits in the pillow zone. */
  rollers: [
    { across: -120, below: 1420, width: 120, drop: 4.5, runIn: 34 },
    { across: 150, below: 1520, width: 130, drop: 5.5, runIn: 40 },
    { across: -40, below: 1620, width: 150, drop: 4, runIn: 36 },
  ] as StepSpec[],

  /** Built hits out on the mountain, on the benches where a line eases before it drops away again. */
  hits: [
    { name: 'Spine bench', across: -640, below: 590, features: ['kickerL'] },
    { name: 'Hourglass exit', across: -380, below: 492, features: ['kickerM', 'kickerL'] },
    { name: 'Trench bench', across: 290, below: 800, features: ['kickerL', 'kickerXL'] },
    { name: 'Couloir bench', across: 540, below: 448, features: ['stepDown'] },
    { name: 'Shoulder bench', across: 800, below: 545, features: ['kickerXL'] },
    { name: 'The step', across: -90, below: 1250, features: ['kickerL', 'kickerXL'] },
    { name: 'West step', across: -640, below: 1070, features: ['kickerM'] },
  ] as HitSpec[],

  /** The gully: a natural halfpipe that snakes down the main line. */
  gully: { floor: 8, wall: 19, depth: 7.5, swing: 85, swingLength: 150 },

  /**
   * The park shoulder: a steady pitch that leaves the main line at the park shelf, swings out east
   * and comes back to the hut. `out` is how far east it swings; `startBelow`/`endBelow` are on the main line.
   */
  park: { startAcross: 250, endAcross: 170, out: 150, startBelow: 1730, endBelow: 3480, halfWidth: 32, shoulderSlopeDeg: 29 },

  /** The hut at the bottom, where every line ends and the sled track starts. */
  hut: { across: 60, below: 3550 },

  /** The sled track from the hut to the summit: never steeper than this. */
  sledTrack: { maxGradeDeg: 17, routeGradeDeg: 13.5, halfWidth: 6 },

  /** One drop-in per line along the ridge, then starts further down. */
  dropPoints: [
    { id: 'summit', name: 'Summit', across: 0, below: 9 },
    { id: 'spines', shelf: false, name: 'West spines', across: -640, below: 10 },
    { id: 'hourglass', shelf: false, name: 'The Hourglass', across: -380, below: 10 },
    { id: 'trench', name: 'The Trench', across: 290, below: 10 },
    { id: 'couloirs', shelf: false, name: 'Dogleg couloirs', across: 540, below: 10 },
    { id: 'east', shelf: false, name: 'East shoulder', across: 800, below: 10 },
    { id: 'face', name: 'Open face', across: -40, below: 345 },
    { id: 'cliffs', name: 'Cliff band', across: 20, below: 930 },
    { id: 'pillows', name: 'Pillows', across: 0, below: 1365 },
    { id: 'park', name: 'Park top', across: 250, below: 1735 },
    { id: 'west-ridge', name: 'West ridge', across: -980, below: 9, hidden: true },
    // Second-tier starts: the wall couloirs, and a start above each bench so its hits can be lapped.
    { id: 'west-couloir', name: 'West wall couloir', across: -1010, below: 12 },
    { id: 'east-couloir', name: 'East wall couloir', across: 1080, below: 12 },
    { id: 'slot', name: 'The Slot', across: -252, below: 12 },
    { id: 'spine-bench', name: 'Spine bench', across: -640, below: 520 },
    { id: 'hanging-snowfield', name: 'Hanging snowfield', across: 800, below: 455 },
    { id: 'trench-bench', name: 'Trench bench', across: 290, below: 720 },
    { id: 'far-east', name: 'Far east gully', across: 1060, below: 565, hidden: true },
    // On the spurs: drop the cornice onto a crest with the hill falling away either side. The chute down the
    // central buttress from its top, and one above the face band's doors.
    { id: 'hourglass-rib', name: 'Hourglass rib', across: -520, below: 4 },
    { id: 'buttress-chute', name: 'Buttress chute', across: -150, below: 14 },
    { id: 'trench-rib', name: 'Trench rib', across: 412, below: 4 },
    { id: 'rock-doors', name: 'Rock doors', across: 30, below: 470 },
  ] as DropPointSpec[],
}

export type Design = typeof DESIGN
