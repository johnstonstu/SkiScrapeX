import type { Rail, SampleTerrain } from '../sim'
import { pointAlong, polylineLength, type Point2 } from './resort'

/**
 * Terrain park features. Each feature is an analytic height overlay (added
 * to the LiDAR ground inside `sampleTerrain`) and/or a rail polyline.
 * Features are placed along a park line from a swappable layout preset.
 *
 * Kicker shapes follow the jump-design notes in
 * game/research/ski-physics-and-freestyle.md: circular transition to the
 * lip, straight last stretch, flat deck, landing under about 30 degrees.
 */
export type FeatureKind = 'kicker' | 'roller' | 'box' | 'rail' | 'downRail' | 'flatDownRail' | 'stepDown' | 'halfpipe'

export interface FeatureSpec {
  kind: FeatureKind
  /** Label shown on the sign, e.g. "Medium tabletop". */
  label: string
  /** Kicker / step-down: lip height, lip angle, deck length, landing angle. */
  height?: number
  lipDeg?: number
  deck?: number
  landingDeg?: number
  /**
   * How much the table climbs from the lip to the knuckle, metres above the slope it stands on: a big jump's
   * table runs flatter than the hill, so its knuckle stands high and the landing under it is long and steep.
   */
  rise?: number
  /** Width of a jump or roller, or length of a rail or box. */
  width?: number
  length?: number
  /**
   * A rail with a mini kicker beside it (Stu, 2026-12-02: miss the start of the
   * long rail and you can still get on it): `at` metres down the rail, `offset`
   * metres out from it on the side away from the main line, yawed `yawDeg` in
   * toward it so a straight pop carries you over onto the rail.
   */
  sideHit?: { at: number; offset: number; yawDeg: number }
  /** Drawn as something other than a plain box (the school bus, Stu 2026-12-02). */
  look?: 'bus'
  /** A tall box: metres of snow landing banked up behind it, so the drop off the end is onto a slope. */
  dropLanding?: number
  /**
   * Set when a jump is seated on the hill (`gradeOf`), never in a listed spec: degrees up from its pad at which
   * the takeoff's arc starts. Where the run-in is flatter than the pad (a bench above a pitch) the transition
   * picks up from the run-in instead of first diving to the pad's slope and coming back up.
   */
  entryDeg?: number
}

export interface PlacedFeature {
  spec: FeatureSpec
  /** Local origin on the park line and the downhill direction. */
  x: number
  z: number
  dirX: number
  dirZ: number
  /** Distance along the feature axis it occupies, metres. */
  footprint: number
  /** Half width across the axis. */
  halfWidth: number
  /** Fall of the ground along the axis, degrees (set when the overlay is built). */
  baseDeg?: number
  /** Lane: 0 is the main line on the park's drop-in axis, 1 left of it, 2 right. */
  lane?: number
  /** The row this feature stands in, shared by the side-by-side choices (see `ParkRow`). */
  row?: ParkRow
  /** Set on a feature that rides with another (the mini kicker beside a long rail): no sign column, no pacing. */
  companion?: boolean
  /** A later feature in its lane's list for the row (see `LayoutSlot`): 1 for the second, and so on. */
  listed?: number
  /** Jumps, set when the overlay is built: the lip in world space, where the deck ends (knuckle) and the landing ends (toe), metres along the axis. */
  lip?: { x: number; y: number; z: number }
  knuckle?: number
  toe?: number
  /** Jumps: lip speeds (m/s) that land between the knuckle and the toe, from the shape on this slope. */
  window?: [number, number]
  /**
   * Jumps, set when the overlay is built: the pad the jump is built on. The snow is filled up to one straight
   * line down the axis, level across (see `gradeOf`), so the jump has the shape its window was worked out for
   * and a cross slope under it does not tip riders off to one side.
   */
  grade?: JumpGrade
  /** Metres of shaped snow before the feature's start and after its end (a jump's graded run-in and run-out). */
  padBefore?: number
  padAfter?: number
  /**
   * Main-line jumps: how far out the jump's snow may reach on each side before a side lane's feature, metres
   * (left, right). Past it the pad's fill stops in a steep pushed bank (`BANK_SLOPE`), so a big table on a cross
   * slope does not pile its knuckle over the rail beside it (Claim Jumper's Mega and long rail, Stu 2026-12-06).
   */
  sideRoom?: [number, number]
}

/** The straight, level pad under a jump: the reference line's height at the feature's start and its fall per metre. */
export interface JumpGrade {
  y0: number
  tan: number
  /** How far the line sits above the ground at the feature's start, metres. */
  lift: number
}

/** Size presets for kickers, from small (about 4 m gap) to the Claim Jumper's big line. */
export const KICKERS: Record<'S' | 'M' | 'L' | 'XL', FeatureSpec> = {
  S: { kind: 'kicker', label: 'Small tabletop', height: 1.1, lipDeg: 10, deck: 3, landingDeg: 26, width: 5 },
  M: { kind: 'kicker', label: 'Medium tabletop', height: 1.7, lipDeg: 16, deck: 6, landingDeg: 29, width: 6 },
  // Stu (2026-12-02): the bigger jumps nearly twice as wide (L was 7 m, XL 8, Pro 9, Big 12, Mega 13).
  L: { kind: 'kicker', label: 'Large tabletop', height: 2.4, lipDeg: 20, deck: 9, landingDeg: 31, width: 11 },
  XL: { kind: 'kicker', label: 'XL gap jump', height: 3.2, lipDeg: 23, deck: 13, landingDeg: 32, width: 14 },
}

/** Claim Jumper's biggest table: more lip, a longer gap and a long, steep landing for real air. */
export const PRO_KICKER: FeatureSpec = { kind: 'kicker', label: 'Pro gap jump', height: 3.8, lipDeg: 25, deck: 16, landingDeg: 38, rise: 1, width: 16 }

/**
 * The big line (Stu, 2026-12-02): tables two to two and a half times the Pro
 * gap, hit at 70 to 80 km/h for doubles. Lip speeds sit in the 60s km/h; the
 * ramp takes the rest. Decks of 34 and 40 m that climb a little off the hill
 * to a high knuckle, and landings of 38 to 40 degrees, as steep as a real big
 * air's: after three seconds of air a rider is coming down at about 48, and
 * anything much flatter is a slap that takes a third of the speed.
 */
export const BIG_KICKER: FeatureSpec = { kind: 'kicker', label: 'Big air table', height: 6, lipDeg: 25, deck: 34, landingDeg: 39, rise: 2.5, width: 20 }
export const MEGA_KICKER: FeatureSpec = { kind: 'kicker', label: 'Mega table', height: 6.5, lipDeg: 27, deck: 40, landingDeg: 40, rise: 3, width: 22 }

/**
 * A small, steep kicker for getting back onto a long rail from beside it. Its lip stands half a metre over the
 * rail: at 1.1 m a slow rider came across under the rail's top (2026-12-02).
 */
export const SIDE_HIT: FeatureSpec = { kind: 'kicker', label: 'Rail side hit', height: 1.4, lipDeg: 26, deck: 0, landingDeg: 25, width: 2.4 }

/** The halfpipe (Okanagan, Stu 2026-12-02): flat bottom, two walls with a near-vertical top, decks on both sides. */
export const HALFPIPE: FeatureSpec = { kind: 'halfpipe', label: 'Halfpipe', height: 5, width: 15, length: 150 }
/** Transition radius of the pipe walls, metres: a little more than the wall height leaves the top just short of vertical. */
const PIPE_RADIUS = 5.6
/** Flat deck along the top of each wall, metres. */
const PIPE_DECK = 3
/** The walls grow from nothing over this many metres at the pipe's mouth and fall away over the same at its end. */
const PIPE_MOUTH = 14

/**
 * Quarter-pipe step-over: a short, steep, curved kick that throws you up more
 * than out, over a deck onto a landing (Prospector).
 */
export const STEP_OVER: FeatureSpec = { kind: 'kicker', label: 'Quarter-pipe step-over', height: 2.2, lipDeg: 43, deck: 5, landingDeg: 30, width: 7 }

export const FEATURES: Record<string, FeatureSpec> = {
  ...Object.fromEntries(Object.entries(KICKERS).map(([k, v]) => [`kicker${k}`, v])),
  rollerS: { kind: 'roller', label: 'Roller', height: 1.5, length: 12, width: 8 },
  rollerL: { kind: 'roller', label: 'Big roller', height: 3, length: 30, width: 10 },
  // Longer jibs (Stu, 2026-12-01): room for a spin on, a switch-up and a spin off.
  box: { kind: 'box', label: 'Flat box', height: 0.6, length: 9, width: 0.5 },
  rail: { kind: 'rail', label: 'Flat rail', height: 0.8, length: 10, width: 0.08 },
  downRail: { kind: 'downRail', label: 'Down rail', height: 1.4, length: 11, width: 0.08 },
  flatDownRail: { kind: 'flatDownRail', label: 'Flat-down rail', height: 1.1, length: 10, width: 0.08 },
  stepDown: { kind: 'stepDown', label: 'Step-down', height: 1.2, lipDeg: 20, deck: 3, landingDeg: 26, width: 7 },
  kickerPro: PRO_KICKER,
  kickerBig: BIG_KICKER,
  kickerMega: MEGA_KICKER,
  stepOver: STEP_OVER,
  // The long rail down Claim Jumper's left lane, with a side hit halfway down to get back on.
  longRail: { kind: 'rail', label: 'Long rail', height: 0.9, length: 46, width: 0.08, sideHit: { at: 18, offset: 2.4, yawDeg: 14 } },
  halfpipe: HALFPIPE,
  // Stu (2026-12-02): a school bus on the right side of the bottom third, ridden like a giant box.
  bus: { kind: 'box', label: 'School bus', height: 2.9, length: 12, width: 2.5, look: 'bus', dropLanding: 12 },
}

/**
 * One feature, or a row of side-by-side choices. In a row the first feature
 * is the main line, on the park's drop-in axis; the second sits in the lane
 * to the rider's left and the third in the lane to the right. Every park
 * keeps the same plan (Stu, 2026-11-27): ride straight and the main line
 * flows from feature to feature with no turning; the left lane is the jib
 * line and the right lane the bigger jumps, a turn away. A side lane's entry
 * may be a list: features one after another down that lane, beside a long main jump.
 */
export type LayoutSlot = string | (string | string[])[]

export interface ParkLayout {
  id: string
  label: string
  features: LayoutSlot[]
  /** Least metres of open run-in from the drop-in to the first row (Claim Jumper: the first roller stays empty). */
  runIn?: number
  /** Least metres of flat snow between rows; `MIN_GAP` when unset. */
  gap?: number
  /**
   * Size each jump's table to the speed a coasting rider brings to it, instead of slowing the rider to suit the
   * jump (Stu, 2026-12-02: speeds toward the end of Claim Jumper felt high and low). The lip and landing keep
   * their angles; the table, the lip's height and the landing grow or shrink together (`fitJump`).
   */
  fit?: boolean
  /**
   * How far down their row the shorter side-lane features start, as a share of the room the row's longest
   * feature leaves them (0 level with its start, 1 level with its end). Part way down gives a rider landing the
   * main line room to cut across to a side feature, and back again after it.
   */
  stagger?: number
}

/** Swappable lineups. Each park picks one; the menu can switch them live. */
export const LAYOUTS: ParkLayout[] = [
  { id: 'jumps', label: 'Jump line', features: ['kickerS', 'kickerM', 'kickerL'] },
  {
    id: 'big',
    label: 'Big air',
    features: ['rollerS', ['kickerM', 'kickerS', 'kickerL'], ['kickerL', 'box', 'kickerXL'], ['kickerL', 'rail', 'kickerXL'], ['kickerXL', 'downRail', 'kickerPro']],
  },
  { id: 'jib', label: 'Jib line', features: ['box', 'rail', 'downRail', 'flatDownRail'] },
  { id: 'mixed', label: 'Mixed', features: ['rollerS', 'kickerM', 'box', 'rail', 'kickerL', 'downRail'] },
  { id: 'rollers', label: 'Rollers', features: ['rollerS', 'rollerS', 'rollerL', 'rollerS', 'stepDown'] },
  { id: 'progression', label: 'Progression', features: ['rollerS', 'kickerS', 'box', 'kickerS', 'rail'] },
  {
    id: 'lanes',
    label: 'Lane choice',
    features: [
      'rollerS',
      ['kickerS', 'box', 'kickerM'],
      ['kickerM', 'rail', 'kickerL'],
      ['kickerM', 'flatDownRail', 'kickerL'],
      ['kickerL', 'downRail', 'kickerXL'],
    ],
  },
  // Stu (2026-11-24): every station offers two or three features to choose from.
  {
    id: 'claimJumper',
    label: 'Claim Jumper',
    // Stu (2026-12-02): drop in off Rookie's Trail, leave the first roller empty, then the big line straight
    // down the middle (a Mega and two Big tables, coasted at 75 to 87 km/h with no braking between them), the
    // long rail with its side hit and three more rails on the left, Pro gaps and the school bus on the right.
    // Rows spread out more than the other parks: tables this long take three rows to fill the line, and the room
    // between them is for changing lanes.
    runIn: 80,
    gap: 28,
    // Tables sized to the speed you bring, and the side features part way down each row so there is room to
    // cut across to them after a landing (Stu, 2026-12-02).
    fit: true,
    stagger: 0.6,
    features: [
      ['kickerMega', 'longRail', 'kickerPro'],
      // Two rails fit down the left beside the Big table.
      ['kickerBig', ['downRail', 'rail'], 'kickerPro'],
      // The school bus on the right, in the bottom quarter. A second Big table rather than a Pro gap: a rider
      // coasting out of two clean landings is doing 85 km/h, more than a Pro gap can be stretched to take.
      ['kickerBig', 'flatDownRail', 'bus'],
    ],
  },
  {
    id: 'prospector',
    label: 'Prospector',
    // Progression: jumps and jibs take turns down the main line, all jibs on the left, a step-over on the right.
    features: [
      ['box', 'rail', 'kickerS'],
      ['kickerS', 'box', 'kickerM'],
      ['rail', 'downRail', 'stepOver'],
      ['kickerM', 'box', 'kickerL'],
      ['flatDownRail', 'downRail', 'kickerM'],
      ['kickerM', 'rail', 'kickerL'],
    ],
  },
  {
    id: 'aerial',
    label: 'Aerial Site',
    // The aerials venue: kickers down the middle, a softer line left, the big tables right.
    features: [['kickerM', 'kickerS', 'kickerL'], ['kickerL', 'kickerM', 'kickerXL'], ['kickerL', 'kickerM', 'kickerXL']],
  },
  {
    id: 'okanagan',
    label: 'Okanagan',
    features: [
      ['rollerS', 'box', 'rollerL'],
      ['kickerS', 'rail', 'kickerM'],
      ['box', 'downRail', 'kickerM'],
      ['kickerM', 'rail', 'kickerL'],
      ['rail', 'box', 'kickerM'],
      ['kickerM', 'flatDownRail', 'kickerL'],
    ],
  },
  // Stu (2026-12-02) wants Okanagan Park switchable to a halfpipe. The pipe's shape and its air assist are in
  // (FEATURES.halfpipe, parkPace keepAirInPipe), but wall landings still bail: the landing grade wants the
  // body matched to the wall, so the layout stays off the menu until that sim pass.
  {
    id: 'nuggets',
    label: 'Little Nuggets',
    features: [['rollerS', 'box', 'rollerS'], ['box', 'rollerS', 'rail'], ['kickerS', 'box', 'rollerS']],
  },
]

/** Lane names for the HUD and signs, by lane index. */
export const LANE_NAMES = ['Main line', 'Left lane', 'Right lane'] as const

/**
 * Apex parks from the OSM terrain-park ways. Unnamed ways are matched by OSM
 * way id against the resort map (T-Bar area), not by length.
 */
export interface ParkSite {
  id: string
  name: string
  line: Point2[]
  layout: string
  /**
   * The straight drop-in axis the features sit on (see `dropInLine`): the
   * rider starts at its top, facing straight down it, already rolling.
   */
  featureLine?: Point2[]
  /**
   * A run-in from the drop-in to the top of `featureLine` when the two are not
   * on one straight line (Prospector's dogleg off Rookie's Trail): the rider
   * starts at its first point and rides it down to the features.
   */
  dropIn?: Point2[]
  /** Speed the pacing assumes at the top of `featureLine`, m/s; `DROP_IN_SPEED` when unset. */
  entrySpeed?: number
  /** Metres either side of the axis kept clear of buildings; `PARK_BUILDING_CLEARANCE` when unset. */
  clearance?: number
  /** Surface lifts whose tracks run beside the park: no feature is placed on one (`placeFeatures`). */
  tracks?: Point2[][]
}

export const DEFAULT_LAYOUT: Record<string, string> = {
  'Claim Jumper': 'claimJumper',
  Prospector: 'prospector',
  'Aerial Site': 'aerial',
  'Okanagan Park': 'okanagan',
  'Little Nuggets': 'nuggets',
  'Boarder Cross': 'rollers',
}

/**
 * The line under a park's name on its entry board: what is in it, in the
 * order a rider meets it ("Rollers · Jumps · Rails · Boxes"). The board used
 * to show the layout's name, which for a park's own lineup is the park's name
 * again ("Aerial Site / Aerial Site").
 */
export function parkSignDetail(features: readonly Pick<PlacedFeature, 'spec'>[]): string {
  const words: Record<FeatureKind, string> = {
    kicker: 'Jumps', stepDown: 'Jumps', roller: 'Rollers', box: 'Boxes', rail: 'Rails', downRail: 'Rails', flatDownRail: 'Rails', halfpipe: 'Halfpipe',
  }
  const seen: string[] = []
  for (const { spec } of features) {
    const word = words[spec.kind]
    if (word && !seen.includes(word)) seen.push(word)
  }
  return seen.join(' · ') || 'Terrain park'
}

/** Official names for OSM park ways that lack a name tag (or use a generic one). */
export const PARK_WAY_NAMES: Record<string, string> = {
  'way/374339369': 'Okanagan Park',
  // Stu: this park is the aerial site; Prospector is the blue run beside Claim Jumper (trace L2).
  'way/374339370': 'Aerial Site',
  'way/1105323712': 'Little Nuggets',
  'way/374339381': 'Claim Jumper',
  'way/374339374': 'Boarder Cross',
}

export function parkSitesFromLines(
  lines: { name: string | null; line: Point2[]; osmId: string }[],
  heightAt?: (x: number, z: number) => number,
): ParkSite[] {
  return lines.map((l) => {
    const fromWay = PARK_WAY_NAMES[l.osmId]
    const name = fromWay ?? (l.name === 'Park' ? 'Little Nuggets' : l.name ?? 'Park')
    const site: ParkSite = { id: l.osmId, name, line: l.line, layout: DEFAULT_LAYOUT[name] ?? 'mixed' }
    site.featureLine = straightAxis(l.line, heightAt)
    return site
  })
}

/** The drop-in axis from the terrain when there is one, else the chord from the park's start to its end. */
function straightAxis(line: Point2[], heightAt?: (x: number, z: number) => number, avoid: Point2[][] = []): Point2[] {
  const found = heightAt ? dropInLine(line, heightAt, { avoid }) : null
  return found ?? [line[0], line[line.length - 1]]
}

/** Least distance between two parks' drop-in axes, metres: room for both parks' outer lanes and their features. */
export const PARK_CLEARANCE = 34

/** Distance from a point to a polyline, metres. */
function distanceToLine(line: Point2[], x: number, z: number): number {
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    const dx = bx - ax
    const dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z))
  }
  return best
}

/**
 * The straight drop-in line for a park: the longest chord of its mapped line
 * that stays within `maxDev` metres of it and falls all the way down (no flat
 * or uphill stretch), so the rider drops in on one axis and can hit the main
 * line of features without turning. Null when nothing straight is long enough.
 */
export function dropInLine(
  line: Point2[],
  heightAt: (x: number, z: number) => number,
  options: { maxDev?: number; minDeg?: number; minLength?: number; maxFlat?: number; avoid?: Point2[][]; clearance?: number } = {},
): Point2[] | null {
  const { avoid = [], clearance = PARK_CLEARANCE } = options
  const tooClose = (x: number, z: number) => avoid.some((other) => distanceToLine(other, x, z) < clearance)
  // A short flat (a natural deck, as on the Aerial Site) is allowed if the line falls steadily overall.
  const { maxDev = 16, minDeg = 4, minLength = 80, maxFlat = 20 } = options
  const total = polylineLength(line)
  const step = 5
  const pts: Point2[] = []
  for (let s = 0; s <= total; s += step) pts.push(pointAlong(line, s))
  const minDrop = Math.tan((minDeg * Math.PI) / 180) * 10
  let best: [number, number] | null = null
  let bestLength = minLength
  for (let i = 0; i < pts.length; i++) {
    for (let j = pts.length - 1; j > i; j--) {
      const [ax, az] = pts[i]
      const [bx, bz] = pts[j]
      const length = Math.hypot(bx - ax, bz - az)
      if (length <= bestLength) break
      const dx = (bx - ax) / length
      const dz = (bz - az) / length
      let ok = true
      for (let k = i + 1; k < j && ok; k++) if (Math.abs(-(pts[k][0] - ax) * dz + (pts[k][1] - az) * dx) > maxDev) ok = false
      // Falls the whole way: every 10 m along the chord drops at least `minDeg`, but for up to `maxFlat` m of level ground.
      let flat = 0
      for (let u = 0; u + 10 <= length && ok; u += 5) {
        const h0 = heightAt(ax + dx * u, az + dz * u)
        const h1 = heightAt(ax + dx * (u + 10), az + dz * (u + 10))
        if (!(h0 - h1 >= minDrop)) {
          flat += 5
          if (!(h0 - h1 >= -0.2) || flat > maxFlat) ok = false
        }
      }
      if (ok && heightAt(ax, az) - heightAt(bx, bz) < Math.tan((8 * Math.PI) / 180) * length) ok = false
      // Keep clear of a neighbouring park's lanes.
      for (let u = 0; u <= length && ok && avoid.length; u += 5) if (tooClose(ax + dx * u, az + dz * u)) ok = false
      if (ok) {
        best = [i, j]
        bestLength = length
        break
      }
    }
  }
  return best ? [pts[best[0]], pts[best[1]]] : null
}

/** A park laid on a run line, drawn downhill, its axis from that line. */
export function parkOnRun(name: string, line: Point2[], heightAt: (x: number, z: number) => number): ParkSite {
  const downhill = heightAt(...line[0]) >= heightAt(...line[line.length - 1]) ? line : [...line].reverse()
  return { id: `run/${name}`, name, line: downhill, layout: DEFAULT_LAYOUT[name] ?? 'mixed', featureLine: straightAxis(downhill, heightAt) }
}

/**
 * A park side by side with another (Prospector on Claim Jumper's skier's
 * left, as at Apex): its axis runs parallel to the neighbour's,
 * `PARK_CLEARANCE` metres over (`side` -1 left, +1 right), from the top for
 * at most `maxLength` metres and only as far as it keeps falling. `line` is
 * the mapped run, kept for the park snow and the trail map.
 */
export function parkBeside(
  name: string,
  line: Point2[],
  neighbour: ParkSite,
  heightAt: (x: number, z: number) => number,
  side: -1 | 1 = -1,
  maxLength = 230,
): ParkSite {
  const site = parkOnRun(name, line, heightAt)
  const axis = neighbour.featureLine ?? [neighbour.line[0], neighbour.line[neighbour.line.length - 1]]
  const [ax, az] = axis[0]
  const [bx, bz] = axis[axis.length - 1]
  const length = Math.hypot(bx - ax, bz - az)
  const dx = (bx - ax) / length
  const dz = (bz - az) / length
  // Right of travel is (-dz, dx).
  const ox = -dz * side * PARK_CLEARANCE
  const oz = dx * side * PARK_CLEARANCE
  const span = Math.min(length, maxLength)
  const offset: Point2[] = [[ax + ox, az + oz], [ax + ox + dx * span, az + oz + dz * span]]
  site.featureLine = dropInLine(offset, heightAt, { maxDev: 1, minLength: 60 }) ?? offset
  return site
}

/** The green traverse above Claim Jumper and Prospector that both now drop in from (Stu, 2026-12-02). */
export const ROOKIES_TRAIL = "Rookie's Trail"
/** Rough spots on Rookie's Trail for each drop-in; the start is the nearest point on the trail. */
const CLAIM_JUMPER_DROP_IN: Point2 = [1833, 752]
const PROSPECTOR_DROP_IN: Point2 = [1761, 698]
/** Prospector's lower leg runs parallel to Claim Jumper this far to its skier's left, metres. */
const PROSPECTOR_OFFSET = 54
/** Where Prospector's dogleg comes round, metres down Claim Jumper's axis, and how long its lower leg runs. */
const PROSPECTOR_BEND = 110
const PROSPECTOR_LEG = 250

/** The point on a polyline nearest (x, z). */
export function closestOnLine(line: Point2[], x: number, z: number): Point2 {
  let best: Point2 = line[0]
  let bestD = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    const dx = bx - ax
    const dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    const px = ax + dx * t
    const pz = az + dz * t
    const d = Math.hypot(px - x, pz - z)
    if (d < bestD) ((bestD = d), (best = [px, pz]))
  }
  return best
}

/** True when a straight line falls at least `minDrop` metres from end to end and never climbs more than 0.2 m over 10 m. */
function fallsAllTheWay(a: Point2, b: Point2, heightAt: (x: number, z: number) => number, minDrop = 10): boolean {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const dx = (b[0] - a[0]) / length
  const dz = (b[1] - a[1]) / length
  for (let u = 0; u + 10 <= length; u += 5) {
    if (heightAt(a[0] + dx * (u + 10), a[1] + dz * (u + 10)) - heightAt(a[0] + dx * u, a[1] + dz * u) > 0.2) return false
  }
  return heightAt(...a) - heightAt(...b) >= minDrop
}

/**
 * Claim Jumper from Rookie's Trail (Stu, 2026-12-02): the drop-in moves up
 * onto the traverse and the axis runs straight from there to the bottom of
 * the old line, so the central jump line reaches almost to Rookie's.
 */
export function claimJumperFromRidge(site: ParkSite, ridge: Point2[], heightAt: (x: number, z: number) => number): ParkSite {
  const axis = site.featureLine ?? [site.line[0], site.line[site.line.length - 1]]
  const top = closestOnLine(ridge, ...CLAIM_JUMPER_DROP_IN)
  const end = axis[axis.length - 1]
  if (!fallsAllTheWay(top, end, heightAt)) return site
  // The wide big line reaches about 27 m out each side.
  // The right lane's jumps stand 35 m out: at 30 a shack slid aside landed on the second Pro gap's run-out (2026-12-23).
  return { ...site, featureLine: [top, end], clearance: 53 }
}

/**
 * Prospector on Claim Jumper's skier's left with a dogleg (Stu, 2026-12-02):
 * it drops in off Rookie's Trail further along, runs down across the slope,
 * comes round onto a lower leg parallel to Claim Jumper `PROSPECTOR_OFFSET`
 * metres over, and its features sit on that lower leg. `line` becomes the
 * whole run (drop-in, bend, bottom) for the snow and the trail map.
 */
export function prospectorDogleg(
  name: string,
  ridge: Point2[],
  claimJumper: ParkSite,
  heightAt: (x: number, z: number) => number,
): ParkSite | null {
  const axis = claimJumper.featureLine
  if (!axis) return null
  const [ax, az] = axis[0]
  const [bx, bz] = axis[axis.length - 1]
  const length = Math.hypot(bx - ax, bz - az)
  const dx = (bx - ax) / length
  const dz = (bz - az) / length
  // Left of travel is (dz, -dx).
  const bend: Point2 = [ax + dx * PROSPECTOR_BEND + dz * PROSPECTOR_OFFSET, az + dz * PROSPECTOR_BEND - dx * PROSPECTOR_OFFSET]
  const span = Math.min(PROSPECTOR_LEG, length - PROSPECTOR_BEND - 20)
  const leg = dropInLine([bend, [bend[0] + dx * span, bend[1] + dz * span]], heightAt, { maxDev: 1, minLength: 60 })
  if (!leg) return null
  const top = closestOnLine(ridge, ...PROSPECTOR_DROP_IN)
  if (!fallsAllTheWay(top, leg[0], heightAt)) return null
  const dropIn: Point2[] = [top, leg[0]]
  // The pacing starts where the dogleg comes round: coasting down the upper leg, less what the turn scrubs.
  let v2 = DROP_IN_SPEED ** 2
  const upper = polylineLength(dropIn)
  for (let s = 0; s < upper; s += 1) {
    const [x0, z0] = pointAlong(dropIn, s)
    const [x1, z1] = pointAlong(dropIn, s + 1)
    v2 = coast(v2, heightAt(x0, z0) - heightAt(x1, z1), 1)
  }
  return {
    id: `run/${name}`,
    name,
    line: [top, leg[0], leg[1]],
    layout: DEFAULT_LAYOUT[name] ?? 'mixed',
    featureLine: leg,
    dropIn,
    entrySpeed: Math.sqrt(v2) * 0.8,
  }
}

/** Lifts that pull riders along the snow, so their line has to be kept open. */
const SURFACE_LIFT = /t-?bar|platter|drag|carpet|rope_tow/i
/** Least open snow between a park feature's edge and a surface lift's track, metres. */
export const TRACK_CLEARANCE = 8

/** A park moved beside a lift starts this much further up it, metres, so its run-out ends short of the Gunbarrel Saloon. */
const TRACK_UPHILL = 28

/**
 * A park whose lanes would cover a surface lift's track, moved to run alongside the lift instead, every
 * feature of its own layout `TRACK_CLEARANCE` metres clear (Stu, 2026-12-22: the T-Bar pulled riders up
 * through Okanagan Park's right lane of jumps). A park already clear keeps its axis.
 */
export function parkClearOfTracks(site: ParkSite, tracks: Point2[][], heightAt: (x: number, z: number) => number): ParkSite {
  const axis = site.featureLine
  if (!axis || !tracks.length) return site
  const kept: ParkSite = { ...site, tracks }
  const [ax, az] = axis[0]
  const [bx, bz] = axis[axis.length - 1]
  const length = Math.hypot(bx - ax, bz - az)
  const placed = placeFeatures(site, site.layout, heightAt)
  const covers = (track: Point2[]) =>
    placed.some((f) => {
      const reach = featureWidth(f.spec) / 2 + TRACK_CLEARANCE
      for (let u = 0; u <= f.footprint; u += 2) if (distanceToLine(track, f.x + f.dirX * u, f.z + f.dirZ * u) < reach) return true
      return false
    })
  const track = tracks.find(covers)
  if (!track) return kept
  // Lift lines run uphill: turn this one round, the way the park is ridden.
  const [tx, tz] = track[track.length - 1]
  const [ex, ez] = track[0]
  const run = Math.hypot(ex - tx, ez - tz)
  const dx = (ex - tx) / run
  const dz = (ez - tz) / run
  // The park goes to the side of the lift its axis is on, the lanes on that side of it reaching as far as they need.
  const side = Math.sign(-((ax + bx) / 2 - tx) * dz + ((az + bz) / 2 - tz) * dx) || 1
  const reach = Math.max(
    ...placed.map((f) => -side * (-(f.x - ax) * ((bz - az) / length) + (f.z - az) * ((bx - ax) / length)) + featureWidth(f.spec) / 2),
  )
  const v = side * (reach + TRACK_CLEARANCE)
  const top = Math.max(0, (ax - tx) * dx + (az - tz) * dz - TRACK_UPHILL)
  const at = (u: number): Point2 => [tx + dx * u - dz * v, tz + dz * u + dx * v]
  const moved: Point2[] = [at(top), at(top + length)]
  return fallsAllTheWay(moved[0], moved[1], heightAt) ? { ...kept, featureLine: moved } : kept
}

/**
 * Every Apex park: the mapped ones, Claim Jumper from Rookie's Trail, and
 * Prospector doglegging in on its left (or, without Rookie's Trail, beside it).
 */
export function apexParkSites(
  parks: { name: string | null; line: Point2[]; osmId: string }[],
  runs: { name: string; kind: string; parts: Point2[][] }[],
  heightAt: (x: number, z: number) => number,
  lifts: readonly { type: string; line: Point2[] }[] = [],
): ParkSite[] {
  const tracks = lifts.filter((lift) => SURFACE_LIFT.test(lift.type)).map((lift) => lift.line)
  const sites = parkSitesFromLines(parks, heightAt).map((site) => parkClearOfTracks(site, tracks, heightAt))
  const ridge = runs.find((run) => run.name === ROOKIES_TRAIL && run.kind === 'line')?.parts[0]
  const index = sites.findIndex((site) => site.name === 'Claim Jumper')
  if (ridge && index >= 0) sites[index] = claimJumperFromRidge(sites[index], ridge, heightAt)
  const claimJumper = sites[index]
  const prospectorRun = runs.find((run) => run.name === 'Prospector' && run.kind === 'line')
  if (prospectorRun) {
    const dogleg = ridge && claimJumper ? prospectorDogleg('Prospector', ridge, claimJumper, heightAt) : null
    sites.push(
      dogleg ??
        (claimJumper
          ? parkBeside('Prospector', prospectorRun.parts[0], claimJumper, heightAt)
          : parkOnRun('Prospector', prospectorRun.parts[0], heightAt)),
    )
  }
  return sites
}

/** The whole ride of a park from its drop-in to the bottom of its features. */
export function parkRideLine(site: ParkSite): Point2[] {
  const axis = site.featureLine ?? site.line
  return site.dropIn ? [...site.dropIn.slice(0, -1), ...axis] : axis
}

/** A park run finishes this many metres past the end of its last feature's landing (Park mode, Stu 2026-12-02). */
export const PARK_RUNOUT = 25

/** A park run ends this far short of the end of its line (app/session.ts), metres. */
export const PARK_FINISH_SLACK = 10

/** Distance along a polyline to the point on it nearest (x, z). */
function distanceAlong(line: Point2[], x: number, z: number): number {
  let best = Infinity
  let at = 0
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    const dx = bx - ax
    const dz = bz - az
    const length = Math.hypot(dx, dz)
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (length * length || 1)))
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z)
    if (d < best) ((best = d), (at = walked + t * length))
    walked += length
  }
  return at
}

/**
 * The line a park run is scored on: from the drop-in to `PARK_RUNOUT` metres
 * past the end of the last feature, so the run ends soon after the last
 * landing instead of at the bottom of the run-out. `features` are the park's
 * placed features (`placeFeatures`); with none it is the whole ride line.
 */
export function parkFinishLine(site: ParkSite, features: readonly PlacedFeature[]): Point2[] {
  const line = parkRideLine(site)
  const total = polylineLength(line)
  if (!features.length) return line
  let last = 0
  for (const feature of features) {
    const start = distanceAlong(line, feature.x, feature.z)
    last = Math.max(last, start + feature.footprint)
  }
  // The session finishes `PARK_FINISH_SLACK` short of the end of its line (session.ts); keep that slack.
  const end = last + PARK_RUNOUT + PARK_FINISH_SLACK
  if (end >= total - 5) return line
  const cut: Point2[] = [line[0]]
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const segment = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
    if (walked + segment >= end) break
    cut.push(line[i])
    walked += segment
  }
  cut.push(pointAlong(line, end))
  return cut
}

/** Two parks this close, metres between their feature lines somewhere along them, sit side by side. */
const PARKS_BESIDE = 80

/**
 * True when two parks sit side by side (Prospector on Claim Jumper's left, 54 m over): a rider
 * can cut across from one to the other's lanes mid-run.
 */
export function parksBeside(a: ParkSite, b: ParkSite): boolean {
  const lineA = a.featureLine ?? a.line
  const lineB = b.featureLine ?? b.line
  for (const line of [lineA, lineB]) {
    const other = line === lineA ? lineB : lineA
    const length = polylineLength(line)
    for (let u = 0; u <= length; u += 10) {
      const [x, z] = pointAlong(line, u)
      const [cx, cz] = closestOnLine(other, x, z)
      if (Math.hypot(cx - x, cz - z) < PARKS_BESIDE) return true
    }
  }
  return false
}

/** The parks whose finish lines a run in `site` can end on: its own, and those of the parks beside it. */
export function parkFinishNames(site: ParkSite, sites: readonly ParkSite[]): string[] {
  return [site.name, ...sites.filter((other) => other !== site && parksBeside(site, other)).map((other) => other.name)]
}

/** Where a park run ends: a line across the park at (x, z), square to `dir`, from `left` to `right` metres across (left is negative). */
export interface ParkFinish {
  x: number
  z: number
  dirX: number
  dirZ: number
  left: number
  right: number
}

/** The finish line reaches this far past the outermost feature on each side, and no further than this from the axis, metres. */
const FINISH_MARGIN = 5
const FINISH_REACH = 45

/**
 * The finish of a park run, for the line painted on the snow (Stu, 2026-12-02: "a finish line
 * kind of thing ... that you know you got to make it to"). It is where the session ends the run:
 * `PARK_FINISH_SLACK` short of the end of `parkFinishLine`, across every lane of the park.
 */
export function parkFinishSpot(site: ParkSite, features: readonly PlacedFeature[]): ParkFinish | null {
  const line = parkFinishLine(site, features)
  const length = polylineLength(line)
  if (!features.length || length < PARK_FINISH_SLACK * 3) return null
  const at = length - PARK_FINISH_SLACK
  const [x, z] = pointAlong(line, at)
  const [bx, bz] = pointAlong(line, at - 8)
  const n = Math.hypot(x - bx, z - bz) || 1
  const dirX = (x - bx) / n
  const dirZ = (z - bz) / n
  let left = -8
  let right = 8
  for (const f of features) {
    const half = (f.spec.width ?? 6) / 2 + FINISH_MARGIN
    for (const u of [0, f.footprint]) {
      const px = f.x + f.dirX * u - x
      const pz = f.z + f.dirZ * u - z
      const across = -px * dirZ + pz * dirX
      left = Math.min(left, across - half)
      right = Math.max(right, across + half)
    }
  }
  return { x, z, dirX, dirZ, left: Math.max(-FINISH_REACH, left), right: Math.min(FINISH_REACH, right) }
}

/** The finish boards stand this far outside each end of the line, and want this much room from a tree, metres. */
export const FINISH_BOARD = { outside: 1.5, room: 3 } as const

/**
 * Pull each end of a finish line in out of the trees, so the line stops at the edge of the open
 * snow and its boards are not hidden in the forest. `blocked(x, z, room)`: something stands
 * within `room` metres. The middle 20 m is always kept.
 */
export function trimFinish(finish: ParkFinish, blocked: (x: number, z: number, room: number) => boolean): ParkFinish {
  const blockedAt = (across: number) => blocked(finish.x - finish.dirZ * across, finish.z + finish.dirX * across, FINISH_BOARD.room)
  let { left, right } = finish
  while (left < -10 && blockedAt(left - FINISH_BOARD.outside)) left += 1
  while (right > 10 && blockedAt(right + FINISH_BOARD.outside)) right -= 1
  return { ...finish, left: Math.min(-10, left), right: Math.max(10, right) }
}

/** No building stands within this many metres of a park's drop-in axis (a park can ask for more, see `ParkSite.clearance`). */
export const PARK_BUILDING_CLEARANCE = 22
/** The clear zone runs from this far above the top of the axis to this far past its end (the run-out), metres. */
const PARK_ZONE_ABOVE = 10
const PARK_ZONE_BELOW = 40

/** How far a footprint reaches into a park's clear zone: its least and greatest offset right of the axis, or null when it is clear. */
function inParkZone(points: { x: number; z: number }[], axis: Point2[], clearance: number): { min: number; max: number } | null {
  const [ax, az] = axis[0]
  const [bx, bz] = axis[axis.length - 1]
  const length = Math.hypot(bx - ax, bz - az) || 1
  const dx = (bx - ax) / length
  const dz = (bz - az) / length
  let min = Infinity
  let max = -Infinity
  let inside = false
  for (const p of points) {
    const u = (p.x - ax) * dx + (p.z - az) * dz
    // Right of travel is (-dz, dx).
    const v = -(p.x - ax) * dz + (p.z - az) * dx
    min = Math.min(min, v)
    max = Math.max(max, v)
    if (u > -PARK_ZONE_ABOVE && u < length + PARK_ZONE_BELOW && Math.abs(v) < clearance) inside = true
  }
  return inside ? { min, max } : null
}

/** Trees keep out of a feature's lane from this far above it to this far past it, and this far outside its edges, metres. */
export const LANE_TREES = { above: 30, below: 30, beside: 2 } as const

/** True where a tree may stand: not in the run-in, on the takeoff or on the landing of any placed park feature. */
export function clearOfFeatures(features: readonly Pick<PlacedFeature, 'x' | 'z' | 'dirX' | 'dirZ' | 'footprint' | 'halfWidth'>[], x: number, z: number): boolean {
  return !features.some((f) => {
    const u = (x - f.x) * f.dirX + (z - f.z) * f.dirZ
    const v = (z - f.z) * f.dirX - (x - f.x) * f.dirZ
    return u > -LANE_TREES.above && u < f.footprint + LANE_TREES.below && Math.abs(v) < f.halfWidth + LANE_TREES.beside
  })
}

/**
 * Mapped buildings with any that stand in a park's lanes slid sideways, square
 * to the park's axis, until they are `clearance` metres clear of it: a cabin
 * beside the park, not on a landing (Stu hit one, 2026-11-28). A building goes
 * to the side most of it is already on, or the other side when that would put
 * it in the park next door. Buildings clear of every park are returned as is.
 */
export function buildingsClearOfParks<T extends { points: { x: number; z: number }[] }>(
  buildings: T[],
  sites: Pick<ParkSite, 'line' | 'featureLine' | 'clearance'>[],
  fallback = PARK_BUILDING_CLEARANCE,
): T[] {
  const zones = sites.map((site) => ({ axis: site.featureLine ?? [site.line[0], site.line[site.line.length - 1]], clearance: site.clearance ?? fallback }))
  const blockedBy = (points: { x: number; z: number }[]) => zones.find((zone) => inParkZone(points, zone.axis, zone.clearance))
  return buildings.map((building) => {
    const zone = blockedBy(building.points)
    if (!zone) return building
    const { axis, clearance } = zone
    const reach = inParkZone(building.points, axis, clearance)!
    const [ax, az] = axis[0]
    const [bx, bz] = axis[axis.length - 1]
    const length = Math.hypot(bx - ax, bz - az) || 1
    const rightX = -(bz - az) / length
    const rightZ = (bx - ax) / length
    const slide = (by: number) => building.points.map((p) => ({ ...p, x: p.x + rightX * by, z: p.z + rightZ * by }))
    // To the right: the nearest wall ends up `clearance` right of the axis. To the left likewise.
    const toRight = slide(clearance - reach.min + 0.5)
    const toLeft = slide(-clearance - reach.max - 0.5)
    const [first, second] = reach.min + reach.max >= 0 ? [toRight, toLeft] : [toLeft, toRight]
    return { ...building, points: blockedBy(first) && !blockedBy(second) ? second : first }
  })
}

/** Speed the rider drops into a park with, m/s (about 22 km/h): rolling, never a standing start. */
export const DROP_IN_SPEED = 6

/** Where a park run starts: the top of its drop-in axis, facing straight down it, with the drop-in speed. */
export function dropInSpawn(site: ParkSite): { x: number; z: number; heading: number; speed: number } {
  const axis = site.dropIn ?? site.featureLine ?? site.line
  const [x, z] = axis[0]
  const [ax, az] = pointAlong(axis, 10)
  return { x, z, heading: Math.atan2(-(ax - x), az - z), speed: DROP_IN_SPEED }
}

/**
 * Lay a lineup on the park's drop-in axis. With the terrain, rows are paced:
 * each sits where a rider coming straight down the main line with no input
 * reaches its lip at a speed that lands it (see `pacedRows`).
 */
export function placeFeatures(site: ParkSite, layoutId: string, heightAt?: (x: number, z: number) => number): PlacedFeature[] {
  const layout = LAYOUTS.find((l) => l.id === layoutId) ?? LAYOUTS[0]
  const line = site.featureLine ?? site.line
  const placed = placeLineup(
    line,
    layout.features,
    undefined,
    heightAt ? { heightAt, entrySpeed: site.entrySpeed ?? DROP_IN_SPEED, runIn: layout.runIn, gap: layout.gap, fit: layout.fit, stagger: layout.stagger } : undefined,
  )
  if (!site.tracks?.length) return placed
  // A wider layout picked for a park beside a lift leaves out what would stand on the lift's track.
  const onTrack = (f: PlacedFeature) => {
    const reach = featureWidth(f.spec) / 2 + TRACK_CLEARANCE / 2
    for (let u = 0; u <= f.footprint; u += 2) if (site.tracks!.some((track) => distanceToLine(track, f.x + f.dirX * u, f.z + f.dirZ * u) < reach)) return true
    return false
  }
  return placed.filter((f) => !onTrack(f))
}

/** The demo park's lineup: a long progression from rollers to XL jumps, with a jib between most kickers. */
export const DEMO_LINEUP: LayoutSlot[] = [
  'rollerS', 'kickerS', 'box', 'kickerS', 'rail', 'rollerS', 'kickerM', 'flatDownRail', 'kickerM', 'downRail',
  'rollerL', 'kickerM', 'box', 'stepDown', 'kickerL', 'rail', 'kickerL', 'downRail', 'rollerS', 'kickerL',
  'flatDownRail', 'kickerXL', 'rollerS', 'kickerXL',
]

/** Least lateral gap between side-by-side lane choices, metres (centre to centre). */
export const LANE_SPACING = 9

/**
 * Least flat snow between the edges of two side-by-side features, metres.
 * Stu (2026-11-30): park flow. A real park keeps a few metres of flat between
 * side-by-side jumps so each line reads on its own; at 9 m a Pro table and
 * the Pro table beside it touched, one wide kicker of snow.
 */
export const LANE_GAP = 4

/** Width of a feature's snow across its axis, metres: a jump or roller's width, a rail or box's take-on ramp. */
export function featureWidth(spec: FeatureSpec): number {
  if (isSlide(spec)) {
    const ramp = Math.max(2.8, (spec.width ?? 0) + 0.6)
    // A rail with a side hit is as wide as the hit reaches, on both sides so the lane stays centred on the rail.
    return spec.sideHit ? ramp + 2 * (spec.sideHit.offset + (SIDE_HIT.width ?? 2.4) / 2) : ramp
  }
  // A jump's snow runs on down its side walls (see `overlayHeight`): count them, so the flat between lanes is real
  // flat and a rider beside a wide, tall table is not thrown off its wall (2026-12-02).
  return spec.kind === 'kicker' || spec.kind === 'stepDown' ? 2 * jumpHalfReach(spec) : spec.width ?? 6
}

/**
 * How far a jump's snow reaches from its axis on flat ground: the wall beside the deck, or the wider landing
 * and its gentler shoulder half way down, whichever is further.
 */
function jumpHalfReach(spec: FeatureSpec): number {
  const half = (spec.width ?? 6) / 2
  const height = (spec.height ?? 1) + (spec.rise ?? 0)
  return Math.max(half + height / WALL_SLOPE, half * (1 + (LANDING_FAN - 1) / 2) + height / 2 / SHOULDER_SLOPE)
}

/**
 * How far a side-lane feature's snow reaches toward the main line, metres. A rail's side hit stands on its
 * outer side, so on the inner side the rail needs only its own take-on ramp.
 */
function innerHalf(spec: FeatureSpec): number {
  return isSlide(spec) && spec.sideHit ? Math.max(2.8, (spec.width ?? 0) + 0.6) / 2 : featureWidth(spec) / 2
}

/** One row of side-by-side choices along a park's axis. */
export interface ParkRow {
  /** Row number down the park, from 0. */
  index: number
  /** Where the row starts on the axis, and the axis direction there. */
  x: number
  z: number
  dirX: number
  dirZ: number
  /** Lane offsets for the whole park, metres: left lane to the left, right lane to the right of the axis. */
  left: number
  right: number
  /** The park's outer edges, metres left and right of the axis: the widest snow of any row's outer lane. */
  leftEdge: number
  rightEdge: number
  /** The side the row boards stand on: -1 left of the axis (the default), 1 right. See `parkSignSides`. */
  signSide?: -1 | 1
}

/**
 * Lane offsets for a lineup: as close as `LANE_SPACING`, as far apart as the
 * widest row needs for `LANE_GAP` of flat between neighbours. Lanes stay
 * straight down the whole park, so a lane is one line from top to bottom.
 */
export function laneOffsets(rows: FeatureSpec[][]): { left: number; right: number } {
  let left = LANE_SPACING
  let right = LANE_SPACING
  for (const [main, l, r] of rows) {
    const half = featureWidth(main) / 2
    if (l) left = Math.max(left, half + innerHalf(l) + LANE_GAP)
    if (r) right = Math.max(right, half + innerHalf(r) + LANE_GAP)
  }
  return { left, right }
}

/** Offset of a lane from the main line, metres to the rider's right: main 0, left lane negative, right lane positive. */
export function laneOffset(lane: number, offsets: { left: number; right: number } = { left: LANE_SPACING, right: LANE_SPACING }): number {
  return lane === 0 ? 0 : lane === 1 ? -offsets.left : offsets.right
}

/**
 * How far a feature's snow reaches either side of its axis, metres: its width
 * and the steep side walls down from its top (a 6.5 m deck needs 4 m of wall,
 * which used to be cut off square at 2 m and drew as a jagged cliff).
 */
export function featureReach(spec: FeatureSpec): number {
  if (isSlide(spec)) return Math.max(2.5, (spec.width ?? 0) + 0.6) / 2 + 2
  if (spec.kind === 'halfpipe') return pipeHalfWidth(spec) + 2
  if (spec.kind === 'kicker' || spec.kind === 'stepDown') return Math.max((spec.width ?? 6) / 2 + 2, jumpHalfReach(spec) + 0.5)
  return (spec.width ?? 6) / 2 + 2
}

/** Pacing input for `placeLineup`: the ground under the line and the speed the rider starts with. */
export interface Pacing {
  heightAt: (x: number, z: number) => number
  entrySpeed: number
  /** Least run-in before the first row and least gap between rows, metres (see `ParkLayout`). */
  runIn?: number
  gap?: number
  fit?: boolean
  stagger?: number
}

/** Least metres of snow between two features listed one after another in a lane. */
const LANE_LIST_GAP = 12

/** Metres of run-in from the drop-in to the first feature, and the least room between features. */
const RUN_IN = 24
const MIN_GAP = 10

/**
 * Lay feature ids along a line. A slot may be a row of side-by-side choices
 * (main line first, then left and right lanes). Without pacing the rows are
 * spread evenly with at least `gap` metres between them.
 */
export function placeLineup(line: Point2[], featureIds: LayoutSlot[], gap?: number, pacing?: Pacing): PlacedFeature[] {
  const total = polylineLength(line)
  // A lane's entry may itself be a list: features one after another down that lane, beside the row's main jump.
  const lanes = featureIds
    .map((slot) =>
      (Array.isArray(slot) ? slot : [slot])
        .map((entry) => (Array.isArray(entry) ? entry : [entry]).map((id) => FEATURES[id]).filter(Boolean))
        .filter((list) => list.length > 0),
    )
    .filter((row) => row.length > 0)
  const rows = lanes.map((row) => row.map((list) => list[0]))
  let footprints = rows.map((row) => Math.max(...row.map((spec) => footprintOf(spec))))
  let starts: number[]
  /** Coasting speed at each row's start, m/s (paced lineups). */
  let speeds: number[] = []
  if (pacing) {
    // Pacing may swap a row's main jump for one fitted to the speed there (`Pacing.fit`).
    ;({ starts, speeds } = pacedRows(line, rows, pacing))
    footprints = rows.map((row) => Math.max(...row.map((spec) => footprintOf(spec))))
  } else {
    const used = footprints.reduce((a, b) => a + b, 0)
    gap ??= Math.max(14, (total - 40 - used) / Math.max(1, rows.length))
    starts = []
    let at = 32
    for (let i = 0; i < rows.length; i++) {
      if (at + footprints[i] > total - 5) break
      starts.push(at)
      at += footprints[i] + gap
    }
  }
  /** Place every row with the lanes this far out; `fitted` gets each row as placed (side jumps sized to their speed). */
  const place = (offsets: { left: number; right: number }, fitted: FeatureSpec[][]) => {
    const placed: PlacedFeature[] = []
    const shared: ParkRow[] = []
    starts.forEach((at, i) => {
      const row = rows[i]
      const [x, z] = pointAlong(line, at)
      const [x2, z2] = pointAlong(line, at + Math.min(footprints[i], 10))
      const length = Math.hypot(x2 - x, z2 - z) || 1
      const dirX = (x2 - x) / length
      const dirZ = (z2 - z) / length
      const sideX = -dirZ
      const sideZ = dirX
      const here: ParkRow = { index: i, x, z, dirX, dirZ, ...offsets, leftEdge: 0, rightEdge: 0 }
      shared.push(here)
      fitted[i] = row.slice()
      row.forEach((first, lane) => {
        const lateral = laneOffset(lane, offsets)
        const list = [first, ...(lane > 0 ? (lanes[i][lane] ?? []).slice(1) : [])]
        // Later features in a lane are dropped while the lane's list is longer than the row's main jump leaves room for.
        let room = footprints[i] - list.reduce((sum, spec) => sum + footprintOf(spec), 0)
        while (list.length > 1 && room < (list.length - 1) * LANE_LIST_GAP) room += footprintOf(list.pop()!)
        // A side feature shorter than the row's longest starts part way down the row (see `ParkLayout.stagger`);
        // a list of them is spread down it, with the longer waits before each and a shorter one after the last.
        const stagger = lane > 0 ? pacing?.stagger ?? 0 : 0
        const step = list.length > 1 ? (room * 2) / (2 * list.length + 1) : Math.max(0, room) * stagger
        let down = 0
        list.forEach((listed, n) => {
          // The main jump's snow stops short of each side lane's feature (`PlacedFeature.sideRoom`).
          if (n === 0 && lane > 0 && placed.length) {
            const main = placed.find((p) => p.row === here && p.lane === 0)
            if (main) {
              const room = Math.abs(lateral) - innerHalf(listed) - BANK_FLAT
              main.sideRoom = lane === 1 ? [room, main.sideRoom?.[1] ?? Infinity] : [main.sideRoom?.[0] ?? Infinity, room]
            }
          }
          let spec = listed
          down += n === 0 || list.length > 1 ? step : 0
          const fitting = n === 0 && lane > 0 && pacing?.fit && isJump(spec) && speeds[i] !== undefined
          if (fitting && list.length === 1) {
            // As on the main line: the first spot down the lane where the pad sits well.
            let best = Infinity
            let bestDown = down
            for (let d = down; d <= down + PAD_SEARCH && at + d + footprintOf(spec) <= total - 5; d += 3) {
              const px = x + sideX * lateral + dirX * d
              const pz = z + sideZ * lateral + dirZ * d
              const fault = padFault(gradeOf(spec, px, pz, dirX, dirZ, pacing.heightAt), px, pz, dirX, dirZ, pacing.heightAt)
              if (fault < best - 0.05) ((best = fault), (bestDown = d))
              if (fault <= 1) break
            }
            down = bestDown
          }
          const fx = x + sideX * lateral + dirX * down
          const fz = z + sideZ * lateral + dirZ * down
          if (fitting) {
            // Coast down the lane from level with the row's start to this jump, then fit it to that speed
            // (unless that would run it off the bottom of the park).
            const h = (u: number) => pacing.heightAt(x + sideX * lateral + dirX * u, z + sideZ * lateral + dirZ * u)
            let v2 = speeds[i] ** 2
            for (let u = 0; u < down; u += 1) v2 = coast(v2, h(u) - h(u + 1), 1)
            const sized = fitJump(spec, fx, fz, dirX, dirZ, pacing.heightAt, v2)
            if (at + down + footprintOf(sized) <= total - 5) spec = sized
            fitted[i][lane] = spec
          }
          placed.push({
            spec,
            x: fx,
            z: fz,
            dirX,
            dirZ,
            lane,
            row: here,
            // A side feature may start part way down the row: its own length, not the row's.
            footprint: lane > 0 ? footprintOf(spec) : footprints[i],
            halfWidth: featureReach(spec),
            ...(n > 0 ? { listed: n } : {}),
          })
          if (spec.sideHit) placed.push(sideHitFor(spec, fx, fz, dirX, dirZ, lane, here))
          down += footprintOf(listed)
        })
      })
    })
    // The park's outer edges, from the features as placed.
    const all = [...fitted.filter(Boolean), ...rows.slice(starts.length)]
    const edge = (lane: number) =>
      Math.max(...all.map((row) => (row[lane] ? Math.abs(laneOffset(lane, offsets)) + featureWidth(row[lane]) / 2 : featureWidth(row[0]) / 2)))
    const leftEdge = edge(1)
    const rightEdge = edge(2)
    for (const row of shared) Object.assign(row, { leftEdge, rightEdge })
    return placed
  }
  let fitted: FeatureSpec[][] = []
  let placed = place(laneOffsets(rows), fitted)
  if (pacing?.fit) {
    // Side jumps sized to their speed can be wider than the ones listed: set the lanes out again for those.
    const sized = [...fitted, ...rows.slice(starts.length)]
    fitted = []
    placed = place(laneOffsets(sized), fitted)
  }
  return placed
}

/**
 * The mini kicker beside a long rail: `at` metres down the slide, out on the
 * side away from the main line, its axis turned in toward the rail.
 */
function sideHitFor(rail: FeatureSpec, x: number, z: number, dirX: number, dirZ: number, lane: number, row: ParkRow): PlacedFeature {
  const hit = rail.sideHit!
  // Away from the main line: left of travel for the left lane, right for the right lane.
  const out = lane === 2 ? 1 : -1
  const yaw = (hit.yawDeg * Math.PI) / 180 * -out
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  // Turn the axis toward the rail: rotate (dirX, dirZ) in the ground plane.
  const hx = dirX * c - dirZ * s
  const hz = dirX * s + dirZ * c
  const { ramp } = kickerRamp(SIDE_HIT, 0)
  // The lip comes level with `at` down the slide, `offset` out from the rail.
  const along = railRampLength(rail) + hit.at - ramp
  const lipX = x + dirX * (along + ramp) - dirZ * hit.offset * out
  const lipZ = z + dirZ * (along + ramp) + dirX * hit.offset * out
  return {
    spec: SIDE_HIT,
    x: lipX - hx * ramp,
    z: lipZ - hz * ramp,
    dirX: hx,
    dirZ: hz,
    lane,
    row,
    companion: true,
    footprint: footprintOf(SIDE_HIT),
    halfWidth: (SIDE_HIT.width ?? 2.4) / 2 + 1,
  }
}

/** Upright drag over mass (1/m), as in the sim: ½ ρ CdA / m. */
const DRAG_K = (0.5 * 1.05 * 0.66) / 80
const PARK_MU = 0.03
const G = 9.81

/** Speed squared after `ds` metres of snow falling `drop` metres, with snow friction and upright drag. */
export function coast(v2: number, drop: number, ds: number): number {
  return Math.max(0.25, v2 + 2 * G * drop - 2 * PARK_MU * G * ds - 2 * DRAG_K * v2 * ds)
}

/** Speed (m/s) a rider at `v` reaches at a point `ds` metres ahead and `drop` metres lower, coasting straight. */
export function coastTo(v: number, drop: number, ds: number): number {
  return Math.sqrt(coast(v * v, drop, ds))
}

function isJump(spec: FeatureSpec) {
  return spec.kind === 'kicker' || spec.kind === 'stepDown'
}

function isSlide(spec: FeatureSpec) {
  return spec.kind === 'box' || spec.kind === 'rail' || spec.kind === 'downRail' || spec.kind === 'flatDownRail'
}

/** Slide speeds that ride a box or rail cleanly with no input, m/s. */
const SLIDE_SPEED: [number, number] = [4, 10]

/**
 * Where each row starts along the line, walking down it with a coasting
 * rider: the main-line feature goes where its lip speed sits in the middle
 * of its landing window (a rail or box once the rider is rolling at slide
 * speed), at least `MIN_GAP` after the last. Rows that no longer fit are
 * dropped. Landings lose a little speed; the rest of a feature rides like
 * the slope under it.
 */
function pacedRows(line: Point2[], rows: FeatureSpec[][], pacing: Pacing): { starts: number[]; speeds: number[] } {
  const total = polylineLength(line)
  const h = (s: number) => {
    const [x, z] = pointAlong(line, s)
    return pacing.heightAt(x, z)
  }
  const starts: number[] = []
  const speeds: number[] = []
  /** The jump as it would stand at `at` metres down the line: its pad and the lip speed a coasting rider brings. */
  const jumpAt = (spec: FeatureSpec, at: number, speed2: number) => {
    const [x, z] = pointAlong(line, at)
    const [x2, z2] = pointAlong(line, at + 10)
    const length = Math.hypot(x2 - x, z2 - z) || 1
    const grade = gradeOf(spec, x, z, (x2 - x) / length, (z2 - z) / length, pacing.heightAt)
    const ramp = kickerRamp(grade.spec, grade.baseDeg).ramp
    // Up the transition: the lip stands `height` above the pad at the end of the ramp.
    const lip = Math.sqrt(coast(speed2, grade.tan * ramp - grade.lift - (spec.height ?? 1), ramp))
    return { grade, lip, x, z, dirX: (x2 - x) / length, dirZ: (z2 - z) / length }
  }
  let s = 0
  let v2 = pacing.entrySpeed ** 2
  let earliest = pacing.runIn ?? RUN_IN
  for (const row of rows) {
    let main = row[0]
    let footprint = Math.max(...row.map((spec) => footprintOf(spec)))
    let chosen = -1
    let bestLip = -1
    let bestAt = -1
    /** Fitted layouts: workable places so far, with how well a pad sits at each (`padFault`) and the speed there. */
    const spots: { at: number; fault: number; v2: number }[] = []
    const advance = (to: number) => {
      for (; s < to; s += 1) v2 = coast(v2, h(s) - h(s + 1), 1)
    }
    for (let at = earliest; at + footprint <= total - 5; at += 1) {
      advance(at)
      const v = Math.sqrt(v2)
      if (isJump(main)) {
        // A fitted layout sizes the jump to the speed here, so it goes at the first place that works at all.
        const here = jumpAt(main, at, v2)
        const sized = pacing.fit ? fitJump(main, here.x, here.z, here.dirX, here.dirZ, pacing.heightAt, v2) : main
        const { grade, lip } = sized === main ? here : jumpAt(sized, at, v2)
        const [lo, hi] = jumpWindow(sized, grade.baseDeg)
        if (lip >= lo + (hi - lo) * (pacing.fit ? 0.3 : 0.45) || lip > hi) {
          // On a hump or below a bench the pad sits badly: look a little further down for a better spot.
          const fault = pacing.fit ? padFault(grade, here.x, here.z, here.dirX, here.dirZ, pacing.heightAt) : 0
          if (pacing.fit) spots.push({ at, fault, v2 })
          if (fault <= 1 || at >= spots[0].at + PAD_SEARCH) {
            chosen = at
            break
          }
          at += 2
          continue
        }
        if (lip > bestLip) ((bestLip = lip), (bestAt = lip >= lo ? at : -1))
      } else if (isSlide(main)) {
        if (v >= SLIDE_SPEED[0] + 1) {
          chosen = at
          break
        }
        if (v > bestLip) ((bestLip = v), (bestAt = v >= SLIDE_SPEED[0] ? at : -1))
      } else {
        chosen = at
        break
      }
    }
    if (spots.length) {
      // The first place whose pad sits close to the hill, else the one that sits closest.
      const spot = spots.find((c) => c.fault <= 1) ?? spots.reduce((a, b) => (b.fault < a.fault - 0.05 ? b : a))
      chosen = spot.at
      s = spot.at
      v2 = spot.v2
    }
    if (chosen < 0) chosen = bestAt
    if (chosen < 0) break
    advance(chosen)
    if (pacing.fit && isJump(main)) {
      const here = jumpAt(main, chosen, v2)
      const sized = fitJump(main, here.x, here.z, here.dirX, here.dirZ, pacing.heightAt, v2)
      // Never sized off the bottom of the park.
      if (chosen + footprintOf(sized) <= total - 5) main = row[0] = sized
      footprint = Math.max(...row.map((spec) => footprintOf(spec)))
    }
    starts.push(chosen)
    speeds.push(Math.sqrt(v2))
    // Through the feature: like the slope, less what the landing or the slide takes.
    advance(chosen + footprint)
    v2 *= isJump(main) ? (pacing.fit ? FIT_JUMP_CARRY : 0.9) : isSlide(main) ? 0.92 : 0.97
    earliest = chosen + footprint + (pacing.gap ?? MIN_GAP)
  }
  return { starts, speeds }
}

/**
 * Speed squared at the bottom of a fitted table, against coasting the bare hill under it. A rider flies 45 m of
 * it, slower than on the snow and off its friction, and a clean landing takes 4 to 7 percent of the speed: on
 * balance they come out faster than the hill alone gives (measured on the Mega, 2026-12-02). Paced with the 0.9
 * the other parks use, the Big table was sized for a slower rider than really arrived, and with the assist off
 * riders overshot it, slapped down past its toe and cased the next jump.
 */
const FIT_JUMP_CARRY = 1.07

/**
 * How badly a jump's pad sits at a spot, 1 or less being fine: how far it stands over the hill at its start
 * (`PAD_LIFT_FINE` metres), and how sharply the hill rolls away in the run-in above it (`PAD_ROLL_FINE` degrees
 * over 8 m). Below a bench the hill drops away, a rider at 70 km/h leaves the snow there and comes down 30 m
 * on, in the takeoff. A bench under the takeoff itself is fine: the lip stands on its edge. Fitted jumps look
 * `PAD_SEARCH` metres down for a better spot.
 */
const PAD_LIFT_FINE = 1.6
const PAD_ROLL_FINE = 8
const PAD_SEARCH = 24
function padFault(grade: { lift: number }, x: number, z: number, dirX: number, dirZ: number, heightAt: (x: number, z: number) => number): number {
  const y = (u: number) => heightAt(x + dirX * u, z + dirZ * u)
  let roll = 0
  for (let u = -36; u <= -4; u += 2) {
    const turn = Math.atan((y(u) - y(u + 4)) / 4) - Math.atan((y(u - 4) - y(u)) / 4)
    if (Number.isFinite(turn)) roll = Math.max(roll, (turn * 180) / Math.PI)
  }
  return Math.max(grade.lift / PAD_LIFT_FINE, roll / PAD_ROLL_FINE)
}

/** A fitted jump is never smaller or bigger than this share of its own table length. */
const FIT_SCALE: [number, number] = [0.6, 2.4]

/** The jump at `scale` times its size: the table by the scale, the lip's height by its root, so the landing grows too. */
function scaledJump(spec: FeatureSpec, scale: number): FeatureSpec {
  const tall = Math.sqrt(scale)
  return {
    ...spec,
    deck: Math.round((spec.deck ?? 0) * scale * 2) / 2,
    height: Math.round((spec.height ?? 1) * tall * 10) / 10,
    ...(spec.rise ? { rise: Math.round(spec.rise * tall * 10) / 10 } : {}),
  }
}

/**
 * The jump made bigger or smaller so a rider coasting in at `speed2` (m/s squared, at the jump's start) lands
 * the middle of its window: a longer table, a taller lip and with it a longer landing, as a park crew builds
 * for a faster run-in. Left alone when it already suits, or when it cannot be made to.
 */
export function fitJump(spec: FeatureSpec, x: number, z: number, dirX: number, dirZ: number, heightAt: (x: number, z: number) => number, speed2: number): FeatureSpec {
  if ((spec.deck ?? 0) <= 0) return spec
  /** How far the coasting lip speed sits from the middle of the window at this scale, m/s (positive: too fast for it). */
  const miss = (scale: number) => {
    const tried = scale === 1 ? spec : scaledJump(spec, scale)
    const grade = gradeOf(tried, x, z, dirX, dirZ, heightAt)
    const ramp = kickerRamp(grade.spec, grade.baseDeg).ramp
    const lip = Math.sqrt(coast(speed2, grade.tan * ramp - grade.lift - (tried.height ?? 1), ramp))
    const [lo, hi] = jumpWindow(tried, grade.baseDeg)
    return lip - (lo + hi) / 2
  }
  const now = miss(1)
  if (Math.abs(now) < 0.5) return spec
  let lo = now > 0 ? 1 : FIT_SCALE[0]
  let hi = now > 0 ? FIT_SCALE[1] : 1
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2
    if (miss(mid) > 0) lo = mid
    else hi = mid
  }
  return scaledJump(spec, (lo + hi) / 2)
}

/**
 * Where a straight air off a jump comes down, metres along the feature's
 * axis, for a lip speed (m/s) on a slope of `baseDeg`, plus an optional pop
 * (m/s, up). With the sim's upright air drag: over the three seconds a Mega
 * table's air lasts it takes 8 m off the flight, which without it put the
 * middle of the window on the knuckle (2026-12-02).
 */
export function landingAt(spec: FeatureSpec, baseDeg: number, speed: number, pop = 0): number {
  const probe: PlacedFeature = { spec, x: 0, z: 0, dirX: 1, dirZ: 0, footprint: footprintOf(spec, baseDeg), halfWidth: 20, baseDeg }
  const tanBase = Math.tan((baseDeg * Math.PI) / 180)
  const { ramp } = kickerRamp(spec, baseDeg)
  const lip = ((spec.lipDeg ?? 25) * Math.PI) / 180
  let u = ramp
  let y = (spec.height ?? 1) - ramp * tanBase
  let vu = speed * Math.cos(lip)
  let vy = speed * Math.sin(lip) + pop
  const dt = 0.005
  for (let t = dt; t < 8; t += dt) {
    const drag = DRAG_K * Math.hypot(vu, vy) * dt
    vu -= vu * drag
    vy -= vy * drag + G * dt
    u += vu * dt
    y += vy * dt
    if (t > 0.02 && y <= overlayHeight(probe, u, 0) - u * tanBase) return u
  }
  return Infinity
}

/** Knuckle (end of the deck) and toe (bottom of the landing), metres along a jump's axis. */
export function jumpShape(spec: FeatureSpec, baseDeg: number): { ramp: number; knuckle: number; toe: number } {
  const { ramp, toe } = kickerShape(spec, baseDeg)
  return { ramp, knuckle: ramp + (spec.deck ?? 0), toe }
}

/**
 * The sweet spot starts this share of the deck before the knuckle, and never more than `SWEET_DECK_MOST` metres
 * before it: landing on the very end of the deck rolls over the knuckle and rides away fine. On a 40 m table a
 * share alone reached 12 m up the deck, so the assist flew riders onto flat snow and they lost half their speed
 * (Stu, 2026-12-02: speeds high and low).
 */
const SWEET_DECK = 0.3
const SWEET_DECK_MOST = 1.5

/** Where a jump's sweet spot starts, metres along its axis: just before the knuckle. */
function sweetFrom(spec: FeatureSpec, knuckle: number): number {
  return knuckle - Math.min((spec.deck ?? 0) * SWEET_DECK, SWEET_DECK_MOST)
}

/**
 * Lip speeds (m/s) that come down in the sweet spot: from the end of the
 * deck to the toe of the landing. Slower cases the deck, faster overshoots
 * onto the flat below (a harder landing).
 */
export function jumpWindow(spec: FeatureSpec, baseDeg: number, pop = 0): [number, number] {
  const { knuckle, toe } = jumpShape(spec, baseDeg)
  const near = sweetFrom(spec, knuckle)
  const far = toe
  const solve = (target: number) => {
    let lo = 1
    let hi = 40
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2
      if (landingAt(spec, baseDeg, mid, pop) < target) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  return [solve(near), solve(far)]
}

const popTops = new WeakMap<PlacedFeature, Map<number, number>>()

/**
 * The most lip speed a jump wants from a rider who popped with this much lift (m/s up,
 * `AirState.popUp`); Infinity without a pop. The window on the feature (and its sign) is for
 * rolling off the lip, and a pop carries further: at the window's top it flew past the toe onto
 * the flat, twice as hard. Only the top comes down: a pop off the bottom of the window clears the
 * knuckle onto the steep, where trimmed to the pop's own bottom it came down on the end of the deck.
 * Never below a third of the way up the window. Worked out once per tenth of a m/s.
 */
export function popTop(f: PlacedFeature, popUp: number): number {
  if (!f.window || popUp < 0.05) return Infinity
  const step = Math.round(popUp * 10)
  let byPop = popTops.get(f)
  if (!byPop) popTops.set(f, (byPop = new Map()))
  let top = byPop.get(step)
  if (top === undefined) {
    const [lo, hi] = f.window
    top = Math.min(hi, Math.max(jumpWindow(f.spec, f.baseDeg ?? 0, step / 10)[1], lo + (hi - lo) / 3))
    byPop.set(step, top)
  }
  return top
}

export type JumpOutcome = 'cased' | 'sweet' | 'overshot'

/** Where a jump landed, from the touchdown point: on the deck, on the landing, or past it. */
export function jumpOutcome(f: PlacedFeature, x: number, z: number): JumpOutcome | null {
  if (f.knuckle === undefined || f.toe === undefined) return null
  const u = (x - f.x) * f.dirX + (z - f.z) * f.dirZ
  if (u < sweetFrom(f.spec, f.knuckle) - 0.3) return 'cased'
  if (u > f.toe + 0.8) return 'overshot'
  return 'sweet'
}

/** The sign under a feature: what it is and how to ride it. */
export function featureSign(f: PlacedFeature): [string, string] {
  if (f.window) return [f.spec.label, `${Math.round(f.window[0] * 3.6)}-${Math.round(f.window[1] * 3.6)} km/h at the lip`]
  if (isSlide(f.spec)) return [f.spec.label, 'Pop on · balance · pop off']
  return [f.spec.label, 'Absorb the crest']
}

/** A park sign: where it stands, the way it faces (yaw, facing up the hill toward riders), and what it says. */
export interface ParkSignSpot {
  x: number
  z: number
  yaw: number
  /** Left to right as the rider sees them: lane, feature name, how to ride it. */
  columns: { lane: number; name: string; detail: string; slide: boolean }[]
}

/** Row boards stand this far above the row's takeoffs and this far outside the park's edge, metres. */
export const ROW_SIGN = { above: 10, outside: 3 } as const

/**
 * One board per row, at the park's left edge a few metres above the row
 * (Stu, 2026-11-30: no signs in the middle of the jumps). It lists the row's
 * choices left to right, so the rider reads the row before picking a lane, and
 * stands outside every lane's run-in, takeoff and landing, like the feature
 * boards along the edge of a real park.
 */
export function rowSignSpots(features: readonly PlacedFeature[]): ParkSignSpot[] {
  const rows = new Map<ParkRow, PlacedFeature[]>()
  for (const f of features) {
    if (!f.row || f.companion) continue
    const list = rows.get(f.row)
    if (list) list.push(f)
    else rows.set(f.row, [f])
  }
  const spots: ParkSignSpot[] = []
  for (const [row, members] of rows) {
    const u = -ROW_SIGN.above
    const v = (row.signSide ?? -1) > 0 ? row.rightEdge + ROW_SIGN.outside : -(row.leftEdge + ROW_SIGN.outside)
    const order = [1, 0, 2]
    spots.push({
      x: row.x + row.dirX * u - row.dirZ * v,
      z: row.z + row.dirZ * u + row.dirX * v,
      yaw: Math.atan2(-row.dirX, -row.dirZ),
      columns: members
        .filter((f) => !f.listed)
        .sort((a, b) => order.indexOf(a.lane ?? 0) - order.indexOf(b.lane ?? 0))
        .map((f) => {
          const [name, detail] = featureSign(f)
          // One column per lane: features further down the same lane join the first one's name.
          const later = members.filter((m) => m.listed && m.lane === f.lane).sort((a, b) => a.listed! - b.listed!)
          return { lane: f.lane ?? 0, name: [name, ...later.map((m) => m.spec.label)].join(' + '), detail, slide: isSlide(f.spec) }
        }),
    })
  }
  return spots
}

/** The park's name board: beside the drop-in, outside the lanes on the same side as the row boards, facing riders coming to the start. */
export function entranceSignSpot(axis: Point2[], features: readonly PlacedFeature[]): { x: number; z: number; yaw: number } {
  const [x, z] = pointAlong(axis, 6)
  const [ax, az] = pointAlong(axis, 16)
  const length = Math.hypot(ax - x, az - z) || 1
  const dirX = (ax - x) / length
  const dirZ = (az - z) / length
  const row = features.find((f) => f.row)?.row
  const side = row?.signSide ?? -1
  const edge = Math.max(LANE_SPACING, row ? (side > 0 ? row.rightEdge : row.leftEdge) : 0) + ROW_SIGN.outside + 1
  return { x: x - dirZ * edge * side, z: z + dirX * edge * side, yaw: Math.atan2(-dirX, -dirZ) }
}

/**
 * Which side of each park its boards stand on: away from the nearest other
 * park, so two parks side by side (Prospector beside Claim Jumper) never get
 * a line of boards between them that reads as part of either park.
 */
export function parkSignSides(sites: readonly Pick<ParkSite, 'line' | 'featureLine'>[]): (-1 | 1)[] {
  const axes = sites.map((site) => site.featureLine ?? [site.line[0], site.line[site.line.length - 1]])
  return axes.map((axis, i) => {
    const [ax, az] = axis[0]
    const [bx, bz] = axis[axis.length - 1]
    const length = Math.hypot(bx - ax, bz - az) || 1
    const midX = (ax + bx) / 2
    const midZ = (az + bz) / 2
    let nearest = Infinity
    let side: -1 | 1 = -1
    axes.forEach((other, j) => {
      if (j === i) return
      for (const [ox, oz] of [other[0], other[other.length - 1], [(other[0][0] + other[other.length - 1][0]) / 2, (other[0][1] + other[other.length - 1][1]) / 2]]) {
        const d = Math.hypot(ox - midX, oz - midZ)
        if (d >= nearest || d > 150) continue
        nearest = d
        // Right of travel is (-dz, dx): a neighbour on the left puts the boards on the right.
        side = -(ox - midX) * (bz - az) / length + (oz - midZ) * (bx - ax) / length < 0 ? 1 : -1
      }
    })
    return side
  })
}

export function footprintOf(spec: FeatureSpec, baseDeg = 0): number {
  switch (spec.kind) {
    case 'kicker':
    case 'stepDown':
      return kickerShape(spec, baseDeg).end + 1
    case 'roller':
      return spec.length ?? 12
    case 'halfpipe':
      return spec.length ?? 150
    default:
      // Take-on ramp plus the slide.
      return railRampLength(spec) + (spec.length ?? 7) + 1 + (spec.dropLanding ?? 0)
  }
}

/**
 * Lip and landing angles in the specs are absolute (from horizontal), as a
 * builder would measure them; the overlay's heights stand on a sloping pad,
 * so the slopes add, not the angles: on Claim Jumper's 17 degree pads adding
 * the angles made a 27 degree lip throw riders up at 34 and a 44 degree
 * landing lie at 39, so every big air came down 15 degrees steeper than its
 * landing and cost a third of the rider's speed (2026-12-02).
 */
function relativeLip(spec: FeatureSpec, baseDeg: number): number {
  return Math.atan(Math.tan(((spec.lipDeg ?? 25) * Math.PI) / 180) + Math.tan((baseDeg * Math.PI) / 180))
}
function relativeLanding(spec: FeatureSpec, baseDeg: number): number {
  const steeper = Math.tan(((spec.landingDeg ?? 27) * Math.PI) / 180) - Math.tan((baseDeg * Math.PI) / 180)
  return Math.atan(Math.max(Math.tan((8 * Math.PI) / 180), steeper))
}

/** A jump's landing is this much wider at its toe than its takeoff (Stu, 2026-12-02: land a little more on all sides). */
export const LANDING_FAN = 1.35
/** Side slopes, rise over run: steep walls beside the takeoff and deck, a shoulder you can ride off beside the landing. */
const WALL_SLOPE = 1.6
/** The snow bank behind a tall box stands this share of the box's height at its end. */
const DROP_BANK = 0.6
const SHOULDER_SLOPE = 0.9

/**
 * A jump's profile along its axis, as a park builder shapes one (Stu, 2026-12-02: "look at what real ski jumps
 * look like"): a circular transition, a straight last stretch to the lip, the table, a knuckle rolled over a
 * few metres, a landing at one pitch, and a long transition out. Heights are above the reference slope.
 */
interface KickerShape {
  radius: number
  /** The arc's centre stands `lead` metres before the jump's start and `drop` above its pad there (0 and the radius, unless the arc starts part way round). */
  lead: number
  drop: number
  /** Where the arc ends and the straight stretch to the lip starts, and the lip itself, metres along the axis. */
  arc: number
  ramp: number
  lipTan: number
  height: number
  deckHeight: number
  /** The table's climb per metre from the lip to the knuckle (see `FeatureSpec.rise`). */
  climb: number
  /** The knuckle's rounding, from and to, the table's height where it starts and the landing's where it ends. */
  roundFrom: number
  roundTo: number
  roundTop: number
  landTop: number
  land: number
  /** The landing's run-out: where it starts easing, the toe (where the landing line meets the slope) and where it ends. */
  outFrom: number
  toe: number
  end: number
}

const shapes = new WeakMap<FeatureSpec, { baseDeg: number; shape: KickerShape }>()

function kickerShape(spec: FeatureSpec, baseDeg = 0): KickerShape {
  const cached = shapes.get(spec)
  if (cached && cached.baseDeg === baseDeg) return cached.shape
  const height = spec.height ?? 1
  const lip = relativeLip(spec, baseDeg)
  const lipTan = Math.tan(lip)
  // The last stretch to the lip is straight, about a ski length on a big jump, so the takeoff is not still curving.
  const straight = Math.min(Math.max(0.6, 0.45 * height), 2.5, (0.6 * height) / lipTan)
  // The arc starts along the pad, or part way round where the run-in comes in flatter than the pad (`entryDeg`).
  const entry = Math.min(lip * 0.7, Math.max(0, ((spec.entryDeg ?? 0) * Math.PI) / 180))
  const radius = (height - straight * lipTan) / (Math.cos(entry) - Math.cos(lip))
  const lead = radius * Math.sin(entry)
  const arc = radius * Math.sin(lip) - lead
  const ramp = arc + straight
  const deck = spec.deck ?? 0
  // A step-down drops to a deck lower than the lip.
  const deckHeight = spec.kind === 'stepDown' ? height * 0.4 : height
  const land = Math.tan(relativeLanding(spec, baseDeg))
  const climb = spec.kind === 'stepDown' || deck <= 0 ? 0 : (spec.rise ?? 0) / deck
  // The knuckle rolls over: longer on a big table, never more than half the deck or a third of the landing.
  const after = Math.min(Math.max(1, 0.1 * deck + 0.8), 4, (0.3 * (deckHeight + (spec.rise ?? 0))) / land)
  const before = Math.min(after, deck * 0.5)
  const roundFrom = ramp + deck - before
  const roundTo = ramp + deck + after
  // Over the roll the slope turns from the table's climb to the landing's pitch.
  const roundTop = deckHeight + climb * (roundFrom - ramp)
  const landTop = roundTop + climb * (roundTo - roundFrom) - ((land + climb) * (roundTo - roundFrom)) / 2
  const toe = roundTo + landTop / land
  const out = Math.max(0.3, Math.min(Math.max(1.5, 0.3 * (toe - ramp - deck)), 7, toe - roundTo - 0.2))
  const shape = { radius, lead, drop: radius * Math.cos(entry), arc, ramp, lipTan, height, deckHeight, climb, roundFrom, roundTo, roundTop, landTop, land, outFrom: toe - out, toe, end: toe + out }
  shapes.set(spec, { baseDeg, shape })
  return shape
}

/** Height of the jump's centre line above the reference slope, `u` metres along its axis. */
function kickerHeight(spec: FeatureSpec, k: KickerShape, u: number): number {
  if (u <= 0 || u >= k.end) return 0
  if (u <= k.arc) return k.drop - Math.sqrt(Math.max(0, k.radius * k.radius - (u + k.lead) ** 2))
  if (u <= k.ramp) return k.height - (k.ramp - u) * k.lipTan
  if (u < k.roundFrom) return spec.kind === 'stepDown' ? (u > k.ramp + 0.6 ? k.deckHeight : k.height) : k.height + k.climb * (u - k.ramp)
  if (u <= k.roundTo) return k.roundTop + k.climb * (u - k.roundFrom) - ((k.land + k.climb) * (u - k.roundFrom) ** 2) / (2 * (k.roundTo - k.roundFrom))
  if (u <= k.outFrom) return k.landTop - k.land * (u - k.roundTo)
  return (k.land * (k.end - u) ** 2) / (2 * (k.end - k.outFrom))
}

/** Half the width of the jump's top, `u` metres along: the takeoff's width to the knuckle, then fanning out down the landing. */
function kickerHalf(spec: FeatureSpec, k: KickerShape, u: number): number {
  const half = (spec.width ?? 6) / 2
  const t = Math.max(0, Math.min(1, (u - k.roundFrom) / (k.toe - k.roundFrom)))
  return half * (1 + (LANDING_FAN - 1) * t)
}

/** The side slope beside the top at `u`: a wall to the knuckle, easing to the landing's shoulder. */
function kickerSide(k: KickerShape, u: number): number {
  const t = Math.max(0, Math.min(1, (u - k.roundFrom) / (k.roundTo - k.roundFrom)))
  return WALL_SLOPE + (SHOULDER_SLOPE - WALL_SLOPE) * t
}

function kickerRamp(spec: FeatureSpec, baseDeg = 0): { radius: number; ramp: number } {
  const { radius, ramp } = kickerShape(spec, baseDeg)
  return { radius, ramp }
}

function railRampLength(spec: FeatureSpec): number {
  const top = spec.kind === 'downRail' || spec.kind === 'flatDownRail' ? spec.height ?? 1 : spec.height ?? 0.7
  return (top - 0.05) / Math.tan((14 * Math.PI) / 180)
}

/** Height added at local (u along the axis, v across) for one feature. */
export function overlayHeight(f: PlacedFeature, u: number, v: number): number {
  const spec = f.spec
  if (u < 0 || u > f.footprint) return 0
  let h = 0
  let halfWidth = (spec.width ?? 6) / 2
  switch (spec.kind) {
    case 'kicker':
    case 'stepDown': {
      const k = kickerShape(spec, f.baseDeg ?? 0)
      const edge = kickerHalf(spec, k, u) - Math.abs(v)
      return Math.max(0, kickerHeight(spec, k, u) + Math.min(0, edge) * kickerSide(k, u))
    }
    case 'roller': {
      const L = spec.length ?? 12
      const c = Math.cos((Math.PI * (u - L / 2)) / L)
      h = (spec.height ?? 1.5) * c * c
      break
    }
    case 'halfpipe':
      return pipeHeight(spec, u, v)
    default: {
      // Snow take-on ramp up to the start of the box or rail.
      const ramp = railRampLength(spec)
      const top = (spec.kind === 'box' ? spec.height ?? 0.6 : spec.height ?? 0.8) - 0.1
      halfWidth = 1.4
      // Eased in and out (Stu, 2026-11-30, park flow): the ramp leaves you running parallel to the slope, so
      // on a steep pitch you slide onto the rail instead of kicking up off a flat-topped ramp and missing it.
      const t = Math.min(1, u / ramp)
      h = u <= ramp ? top * t * t * (3 - 2 * t) : 0
      // Off the end of a tall box (the bus): a bank of snow to come down on. A 2.9 m drop to the hill at slide
      // speed is a slap that halves it; onto the bank it is a landing.
      const drop = spec.dropLanding ?? 0
      const off = ramp + (spec.length ?? 7)
      if (drop > 0 && u >= off) {
        const s = Math.min(1, (u - off) / drop)
        h = DROP_BANK * top * (1 - s * s * (3 - 2 * s))
        halfWidth = Math.max(halfWidth, (spec.width ?? 1) / 2 + 1.2)
      } else if (u > ramp + 0.3) return 0
    }
  }
  // Steep side walls.
  const edge = halfWidth - Math.abs(v)
  return Math.max(0, h + Math.min(0, edge) * 1.6)
}

/** Metres of run-in graded up to a jump's pad, and of run-out graded back down to the hill after it. */
function padLead(spec: FeatureSpec, baseDeg: number, lift = 0): number {
  // A pad standing proud of the hill is eased up to over a longer run-in: 3 m of lift over 13 m was a kicker of
  // its own, and threw riders into the takeoff (2026-12-02).
  return Math.min(30, Math.max(8, kickerShape(spec, baseDeg).ramp * 1.2, lift * 10))
}
const PAD_TAIL = 10

/**
 * The pad a jump is built on. Real jumps are pushed up on a straight, level pad; the hill under ours is neither
 * (the ground under Claim Jumper's Mega table tilts 7 to 9 degrees to the left and eases from 24 to 13 degrees
 * along it, which threw riders off to the left and moved the landing away from where its window said). The pad
 * is the straight line from the ground at the jump's start to the ground at its end, lifted until no ground
 * pokes through the top of the jump standing on it: fill only, so the park snow always sits on the hill.
 */
export function gradeOf(listed: FeatureSpec, x: number, z: number, dirX: number, dirZ: number, heightAt: (x: number, z: number) => number): JumpGrade & { baseDeg: number; spec: FeatureSpec } {
  const at = (u: number, v: number) => heightAt(x + dirX * u - dirZ * v, z + dirZ * u + dirX * v)
  const y = at(0, 0)
  const bare = listed.entryDeg === undefined ? listed : { ...listed, entryDeg: undefined }
  let spec = bare
  let baseDeg = (Math.atan(Math.max(0, (y - at(8, 0)) / 8)) * 180) / Math.PI
  let tan = Math.tan((baseDeg * Math.PI) / 180)
  // How the last metres of run-in fall, against the pad: flatter (a bench) and the takeoff starts part way round.
  const runIn = Math.max(0, (at(-ENTRY_RUN, 0) - y) / ENTRY_RUN)
  // The footprint depends on the slope and the slope on the footprint: twice round settles it.
  for (let pass = 0; pass < 2; pass++) {
    const length = footprintOf(spec, baseDeg)
    const end = at(length, 0)
    if (!Number.isFinite(y) || !Number.isFinite(end)) break
    tan = Math.max(0, (y - end) / length)
    baseDeg = (Math.atan(tan) * 180) / Math.PI
    const entryDeg = Number.isFinite(runIn) ? Math.round((Math.atan(Math.max(0, tan - runIn)) * 180) / Math.PI) : 0
    spec = entryDeg >= ENTRY_LEAST ? { ...bare, entryDeg } : bare
  }
  const k = kickerShape(spec, baseDeg)
  let lift = 0
  for (let u = 0; u <= k.end; u += 2) {
    const half = kickerHalf(spec, k, u)
    for (let v = -half; v <= half + 1e-6; v += Math.max(1, half / 4)) {
      const ground = at(u, v)
      // The jump's own snow covers ground that stands over the pad under its takeoff and table.
      if (Number.isFinite(ground)) lift = Math.max(lift, ground - (y - tan * u) - kickerHeight(spec, k, u))
    }
  }
  return { y0: y + lift, tan, lift, baseDeg, spec }
}
/** The run-in's fall is read over this many metres above a jump's start; a takeoff starts part way round from this many degrees. */
const ENTRY_RUN = 8
const ENTRY_LEAST = 3

/**
 * Height one feature adds at local (u, v) over ground at `ground` metres. A jump on a pad fills from the hill
 * up to its own shape, with the run-in eased up to the pad and the run-out eased back down to the hill.
 */
function featureFill(f: PlacedFeature, u: number, v: number, ground: number, groundAtStart?: (v: number) => number): number {
  const grade = f.grade
  if (!grade) return overlayHeight(f, u, v)
  const before = f.padBefore ?? 0
  const after = f.padAfter ?? 0
  if (u < -before || u > f.footprint + after) return 0
  const k = kickerShape(f.spec, f.baseDeg ?? 0)
  if (u < 0 && groundAtStart) {
    // The run-in keeps the hill's own shape and is eased up by what the pad stands over the hill at the jump's
    // start. (It used to be eased toward the pad's line carried on up the hill: above a bench that line is
    // metres over the snow, and the run-in grew a 2 m hump of its own, 2026-12-02.)
    const start = groundAtStart(v)
    if (!Number.isFinite(start)) return 0
    const t0 = (u + before) / before
    const edge0 = kickerHalf(f.spec, k, 0) - Math.abs(v)
    return t0 * t0 * (3 - 2 * t0) * Math.max(0, grade.y0 + Math.min(0, edge0) * kickerSide(k, 0) - start)
  }
  const edge = kickerHalf(f.spec, k, u) - Math.abs(v)
  const surface = grade.y0 - grade.tan * u + kickerHeight(f.spec, k, u) + Math.min(0, edge) * kickerSide(k, u)
  const t = u < 0 ? (u + before) / before : u > f.footprint ? (f.footprint + after - u) / after : 1
  const fill = t * t * (3 - 2 * t) * Math.max(0, surface - ground)
  const room = f.sideRoom?.[v < 0 ? 0 : 1]
  return room === undefined ? fill : Math.min(fill, Math.max(0, (room - Math.abs(v)) * BANK_SLOPE))
}

/** A main-line jump's snow stops this many metres short of a side lane's feature, in a bank this steep (rise over run). */
const BANK_FLAT = 1.5
const BANK_SLOPE = 2

/** The jump whose lip is under (x, z): within a few metres of the lip along its axis, anywhere across its width. */
export function lipUnder(features: readonly PlacedFeature[], x: number, z: number, reach = 3.5): PlacedFeature | null {
  for (const f of features) {
    if (!f.lip || !f.window) continue
    const dx = x - f.lip.x
    const dz = z - f.lip.z
    if (Math.abs(dx * f.dirX + dz * f.dirZ) < reach && Math.abs(-dx * f.dirZ + dz * f.dirX) < (f.spec.width ?? 6) / 2 + 1) return f
  }
  return null
}

/** Half the pipe's width across, metres: flat bottom, two transitions and the decks. */
export function pipeHalfWidth(spec: FeatureSpec): number {
  return (spec.width ?? 15) / 2 + PIPE_RADIUS + PIPE_DECK
}

/**
 * Halfpipe walls: flat bottom, a circular transition up to `height` (just
 * short of vertical at the top), a flat deck, then the outside falls away.
 * The walls rise over `PIPE_MOUTH` metres at the top so the rider drops in
 * along the flat bottom, and fall away at the bottom end.
 */
export function pipeHeight(spec: FeatureSpec, u: number, v: number): number {
  const L = spec.length ?? 150
  if (u < 0 || u > L) return 0
  const H = spec.height ?? 5
  const flat = (spec.width ?? 15) / 2
  const grow = Math.min(1, u / PIPE_MOUTH, (L - u) / PIPE_MOUTH)
  const wall = H * grow * grow * (3 - 2 * grow)
  const a = Math.abs(v) - flat
  if (a <= 0) return 0
  // Circle of radius R tangent to the flat: height R - sqrt(R^2 - a^2), capped at the wall height.
  const R = PIPE_RADIUS * Math.max(0.35, grow)
  const top = Math.min(wall, R * 0.999)
  const reachTop = Math.sqrt(Math.max(0, R * R - (R - top) * (R - top)))
  if (a <= reachTop) return R - Math.sqrt(Math.max(0, R * R - a * a))
  if (a <= reachTop + PIPE_DECK) return top
  // Outside the deck: a steep snow bank back down to the ground.
  return Math.max(0, top - (a - reachTop - PIPE_DECK) * 1.2)
}

/** Rails and boxes as slide polylines in world space. */
export function featureRails(f: PlacedFeature, baseHeight: (x: number, z: number) => number, id: string): Rail | null {
  const spec = f.spec
  if (!['box', 'rail', 'downRail', 'flatDownRail'].includes(spec.kind)) return null
  const start = railRampLength(spec)
  const length = spec.length ?? 7
  const steps = Math.ceil(length / 0.5)
  const points = []
  const h0 = spec.height ?? 0.8
  for (let i = 0; i <= steps; i++) {
    const u = start + (length * i) / steps
    const x = f.x + f.dirX * u
    const z = f.z + f.dirZ * u
    const t = i / steps
    let rise = h0
    if (spec.kind === 'downRail') rise = h0 - (h0 - 0.5) * t
    if (spec.kind === 'flatDownRail') rise = t < 0.35 ? h0 : h0 - (h0 - 0.45) * ((t - 0.35) / 0.65)
    // Rails follow the slope at the start then hold their own line.
    points.push({ x, y: baseHeight(f.x + f.dirX * start, f.z + f.dirZ * start) - (u - start) * slopeAlong(f, baseHeight, start) + rise, z })
  }
  // Keep the rail above the snow everywhere along it.
  for (const p of points) p.y = Math.max(p.y, baseHeight(p.x, p.z) + 0.35)
  return { id, kind: spec.kind === 'box' ? 'box' : 'rail', points, width: spec.width ?? 0.08 }
}

function slopeAlong(f: PlacedFeature, baseHeight: (x: number, z: number) => number, u: number): number {
  const a = baseHeight(f.x + f.dirX * u, f.z + f.dirZ * u)
  const b = baseHeight(f.x + f.dirX * (u + 8), f.z + f.dirZ * (u + 8))
  return Number.isFinite(a) && Number.isFinite(b) ? (a - b) / 8 : 0
}

/** The next takeoff lip within `range` metres in the direction of travel. */
export function featureAhead(features: PlacedFeature[], x: number, z: number, dirX: number, dirZ: number, range = 45) {
  let best: { feature: PlacedFeature; distance: number } | null = null
  for (const f of features) {
    if (!isJump(f.spec)) continue
    const { ramp } = kickerRamp(f.spec, f.baseDeg)
    const dx = f.x + f.dirX * ramp - x
    const dz = f.z + f.dirZ * ramp - z
    const ahead = dx * dirX + dz * dirZ
    const side = Math.abs(-dx * dirZ + dz * dirX)
    // By the jump's own width: its pad's snow reaches further out than the line you would take to its lip.
    if (ahead > 0 && ahead < (best?.distance ?? range) && side < (f.spec.width ?? 6) / 2 + 6) best = { feature: f, distance: ahead }
  }
  return best
}

export type ApproachAim = {
  x: number
  z: number
  distance: number
  label: string
  kind: 'jump' | 'rail'
}

/** Look target for the next park feature or rail ahead of the skier. */
export function approachAim(
  features: PlacedFeature[],
  rails: readonly Rail[],
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  range = 42,
): ApproachAim | null {
  const jump = featureAhead(features, x, z, dirX, dirZ, range)
  let best: ApproachAim | null = jump
    ? (() => {
        const { ramp } = kickerRamp(jump.feature.spec, jump.feature.baseDeg)
        return {
          x: jump.feature.x + jump.feature.dirX * ramp,
          z: jump.feature.z + jump.feature.dirZ * ramp,
          distance: jump.distance,
          label: jump.feature.spec.label,
          kind: 'jump' as const,
        }
      })()
    : null
  for (const f of features) {
    const railish = f.spec.kind === 'box' || f.spec.kind === 'rail' || f.spec.kind === 'downRail' || f.spec.kind === 'flatDownRail'
    if (!railish) continue
    const dx = f.x - x
    const dz = f.z - z
    const ahead = dx * dirX + dz * dirZ
    const side = Math.abs(-dx * dirZ + dz * dirX)
    if (ahead > 1.5 && ahead < (best?.distance ?? range) && side < f.halfWidth + 6) {
      best = {
        x: f.x + f.dirX * Math.min(2, f.footprint * 0.2),
        z: f.z + f.dirZ * Math.min(2, f.footprint * 0.2),
        distance: ahead,
        label: f.spec.label,
        kind: 'rail',
      }
    }
  }
  if (!best && rails.length) {
    for (const rail of rails) {
      const mid = rail.points[Math.floor(rail.points.length / 2)] ?? rail.points[0]
      if (!mid) continue
      const dx = mid.x - x
      const dz = mid.z - z
      const ahead = dx * dirX + dz * dirZ
      const side = Math.abs(-dx * dirZ + dz * dirX)
      const dist = Math.hypot(dx, dz)
      if (ahead > 2 && dist < (best?.distance ?? range) && side < 14) {
        best = {
          x: mid.x,
          z: mid.z,
          distance: dist,
          label: rail.kind === 'box' ? 'Box' : 'Rail',
          kind: 'rail',
        }
      }
    }
  }
  return best
}

export interface ParkOverlay {
  features: PlacedFeature[]
  rails: Rail[]
  /** Total overlay height at a world point. */
  heightAt: (x: number, z: number) => number
  /** Base sampler plus the overlay, with normals from finite differences on the overlay. */
  sampleTerrain: SampleTerrain
  /** True inside any feature footprint (for the surface mask and trees). */
  inside: (x: number, z: number) => boolean
}

/** How far a padded jump's snow reaches either side of its axis, metres: out to where its side slopes meet the hill. */
function padReach(f: PlacedFeature, baseHeight: (x: number, z: number) => number): number {
  const k = kickerShape(f.spec, f.baseDeg ?? 0)
  let reach = 0
  for (let u = -(f.padBefore ?? 0); u <= f.footprint + (f.padAfter ?? 0); u += 2) {
    const half = kickerHalf(f.spec, k, u)
    for (const side of [-1, 1]) {
      let v = half
      for (; v < half + 40; v += 1) {
        const ground = baseHeight(f.x + f.dirX * u - f.dirZ * v * side, f.z + f.dirZ * u + f.dirX * v * side)
        if (!Number.isFinite(ground) || featureFill(f, u, v * side, ground, (across) => baseHeight(f.x - f.dirZ * across, f.z + f.dirX * across)) <= 0) break
      }
      reach = Math.max(reach, v)
    }
  }
  return reach + 1.5
}

export function buildParkOverlay(
  features: PlacedFeature[],
  base: SampleTerrain,
  baseHeight: (x: number, z: number) => number,
): ParkOverlay {
  for (const f of features) {
    f.baseDeg = (Math.atan(Math.max(0, slopeAlong(f, baseHeight, 0))) * 180) / Math.PI
    // A jump goes on a straight, level pad (not the little kicker beside a rail, which has to stay level with it).
    const grade = isJump(f.spec) && !f.companion ? gradeOf(f.spec, f.x, f.z, f.dirX, f.dirZ, baseHeight) : null
    if (grade) {
      // Seated on the hill: the takeoff may start part way round its arc (`FeatureSpec.entryDeg`).
      f.spec = grade.spec
      f.baseDeg = grade.baseDeg
      f.grade = { y0: grade.y0, tan: grade.tan, lift: grade.lift }
      f.padBefore = padLead(f.spec, f.baseDeg, grade.lift)
      f.padAfter = PAD_TAIL
    }
    f.footprint = footprintOf(f.spec, f.baseDeg)
    if (isJump(f.spec)) {
      const shape = jumpShape(f.spec, f.baseDeg)
      const x = f.x + f.dirX * shape.ramp
      const z = f.z + f.dirZ * shape.ramp
      const height = f.spec.height ?? 1
      f.lip = { x, y: grade ? grade.y0 - grade.tan * shape.ramp + height : baseHeight(x, z) + height, z }
      f.knuckle = shape.knuckle
      f.toe = shape.toe
      f.window = jumpWindow(f.spec, f.baseDeg)
    }
    if (grade) f.halfWidth = padReach(f, baseHeight)
  }
  const rails = features
    .map((f, i) => featureRails(f, baseHeight, `rail/${i}`))
    .filter((r): r is Rail => r !== null)
  // Coarse buckets so most samples skip every feature.
  const cell = 32
  const buckets = new Map<number, PlacedFeature[]>()
  const key = (cx: number, cz: number) => cx * 100003 + cz
  for (const f of features) {
    const from = -(f.padBefore ?? 0)
    const to = f.footprint + (f.padAfter ?? 0)
    const ends = [
      [f.x + f.dirX * from, f.z + f.dirZ * from],
      [f.x + f.dirX * to, f.z + f.dirZ * to],
    ]
    const minX = Math.min(ends[0][0], ends[1][0]) - f.halfWidth
    const maxX = Math.max(ends[0][0], ends[1][0]) + f.halfWidth
    const minZ = Math.min(ends[0][1], ends[1][1]) - f.halfWidth
    const maxZ = Math.max(ends[0][1], ends[1][1]) + f.halfWidth
    for (let cx = Math.floor(minX / cell); cx <= Math.floor(maxX / cell); cx++) {
      for (let cz = Math.floor(minZ / cell); cz <= Math.floor(maxZ / cell); cz++) {
        const k = key(cx, cz)
        const list = buckets.get(k)
        if (list) list.push(f)
        else buckets.set(k, [f])
      }
    }
  }
  const heightAt = (x: number, z: number) => {
    let h = 0
    let ground = NaN
    for (const f of buckets.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []) {
      const dx = x - f.x
      const dz = z - f.z
      const u = dx * f.dirX + dz * f.dirZ
      const v = -dx * f.dirZ + dz * f.dirX
      if (Math.abs(v) > f.halfWidth) continue
      if (f.grade && Number.isNaN(ground)) {
        ground = baseHeight(x, z)
        if (!Number.isFinite(ground)) return 0
      }
      h = Math.max(h, featureFill(f, u, v, ground, (across) => baseHeight(f.x - f.dirZ * across, f.z + f.dirX * across)))
    }
    return h
  }
  const eps = 0.2
  const sampleTerrain: SampleTerrain = (x, z) => {
    const ground = base(x, z)
    if (!ground) return null
    const o = heightAt(x, z)
    if (o <= 0) {
      // Near a feature edge the overlay still bends the normal; check cheaply.
      if (heightAt(x + eps, z) <= 0 && heightAt(x, z + eps) <= 0 && heightAt(x - eps, z) <= 0 && heightAt(x, z - eps) <= 0) {
        return ground
      }
    }
    const dodx = (heightAt(x + eps, z) - heightAt(x - eps, z)) / (2 * eps)
    const dodz = (heightAt(x, z + eps) - heightAt(x, z - eps)) / (2 * eps)
    // Combine the base slope (from its normal) with the overlay slope.
    const n = ground.normal
    const bx = -n.x / n.y
    const bz = -n.z / n.y
    let gx = bx + dodx
    let gz = bz + dodz
    // Under real fill the snow's own shape is the slope: the overlay's slope carries minus the hill's, measured
    // over 0.4 m, which is not the hill's smoothed normal. On a takeoff over a bench edge the two differed by 5
    // degrees from one metre to the next and riders skipped off the ramp (2026-12-02).
    const filled = Math.min(1, o / 0.5)
    if (filled > 0) {
      const hx = (baseHeight(x + eps, z) - baseHeight(x - eps, z)) / (2 * eps)
      const hz = (baseHeight(x, z + eps) - baseHeight(x, z - eps)) / (2 * eps)
      if (Number.isFinite(hx) && Number.isFinite(hz)) {
        gx += (hx - bx) * filled
        gz += (hz - bz) * filled
      }
    }
    const length = Math.hypot(gx, 1, gz)
    return { height: ground.height + o, normal: { x: -gx / length, y: 1 / length, z: -gz / length } }
  }
  const inside = (x: number, z: number) => {
    for (const f of buckets.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []) {
      const dx = x - f.x
      const dz = z - f.z
      const u = dx * f.dirX + dz * f.dirZ
      const v = -dx * f.dirZ + dz * f.dirX
      if (u >= -2 - (f.padBefore ?? 0) && u <= f.footprint + 2 + (f.padAfter ?? 0) && Math.abs(v) <= f.halfWidth + 2) return true
    }
    return false
  }
  return { features, rails, heightAt, sampleTerrain, inside }
}
