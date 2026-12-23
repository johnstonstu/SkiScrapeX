/**
 * Fixes to the OpenStreetMap data from Apex's own sources, so the game matches
 * the resort. Every entry says where it came from; see docs/run-names.md and
 * docs/apex-sources.md for the research.
 */
import type { Peak, Point2, Resort, Run } from './resort'

/**
 * Official difficulty where OSM disagrees. Source: Apex trail maps (2023 and
 * 2026/27) and the Wikipedia run list by lift, read 2026-11-22.
 */
export const DIFFICULTY_FIXES: Record<string, string> = {
  // Blue square on both trail maps; Wikipedia lists "Wishbone" as intermediate.
  Wishbone: 'intermediate',
  // OSM has no piste:difficulty; the official run list and both maps say blue.
  "Grandmother's Trail": 'intermediate',
}

/**
 * Official spellings for OSM run names. Source: the 2026/27 trail map labels,
 * the grooming report and Wikipedia's run list (visual review item 6).
 */
export const RUN_NAMES: Record<string, string> = {
  'Dude ney Trail': 'Dude-Ney Trail',
  Grommit: 'Gromit',
  Dawdler1: 'Dawdler 1',
  Dawdler2: 'Dawdler 2',
  '97': 'Highway 97',
  'Pea Shooter': 'Peashooter',
  Westbank: 'West Bank',
  "Kristi's": "Kristi's Run",
  "Greenhorn's Traverse": 'Greenhorn Traverse',
  // One blue Wishbone on the official list and both maps; OSM splits it in two (merged below).
  'Upper Wishbone': 'Wishbone',
  'Lower Wishbone': 'Wishbone',
  "Hang'em High": "Hang 'em High",
  // OSM's unnamed-looking "Glades" way is the line through Any Which Way Glades (research handoff).
  Glades: 'Any Which Way Glades',
}

/**
 * Names given to the LiDAR-traced runs over time, so saved medals and bests
 * follow them (apex research handoff, 2026-11-24).
 */
export const TRACE_NAMES: Record<string, string> = {
  'Wildside cut 1': 'Any Which Way Glades',
  'Wildside cut 2': 'Any Which Way Glades',
  'Wildside cut 3': 'Jackpot',
  'Wildside cut 4': 'Gun Slinger',
  'Wildside cut 5': 'ShootOut',
  'Wildside cut 6': 'Showdown',
  'Unmapped run L1': 'Unnamed cut L1',
  'Unmapped run L4': 'Unnamed cut L4',
  'Unmapped run L5': 'Unnamed cut L5',
  'Unmapped run L6': 'Unnamed cut L6',
  'Unmapped run L7': 'Unnamed cut L7',
  'Unmapped run L9': 'Unnamed cut L9',
  'Unmapped run L10': 'Unnamed cut L10',
  'Unmapped run L11': 'Unnamed cut L11',
  'Unmapped run L13': 'Unnamed cut L13',
  'Unmapped run L14': 'Unnamed cut L14',
  // L3 was named Chaser until the bowl pass (2026-11-27) put Chaser in the Quickdraw bowl.
  'Unmapped run L3': 'Unnamed cut L3',
  'Unmapped run L2': 'Prospector',
}

/**
 * OSM runs with no name tag that the trail map names, found by where their line starts
 * (within 30 m). Hidden Gold: the black run from the Stock's top station through the glade
 * the 2023 map paints between Whipsaw and Finger (see world/glades.ts). It is a glade line,
 * so it keeps its trees and is not groomed.
 */
export const UNNAMED_RUN_NAMES: { start: Point2; name: string; glade?: boolean }[] = [
  { start: [2089, 1783], name: 'Hidden Gold', glade: true },
]

/** Saved progress renames: spellings, traces, and split runs (old whole-run results go to the upper part). */
export const PROGRESS_RENAMES: Record<string, string> = {
  ...RUN_NAMES,
  ...TRACE_NAMES,
  Gambit: 'Upper Gambit',
  'Spruce Hollow': 'Upper Spruce Hollow',
  "Hang 'em High": "Upper Hang 'em High",
}

/** Runs OSM splits in two that are one run on the hill: merged after renaming. */
export const MERGED_RUNS = new Set(['Wishbone'])

/**
 * Runs the grooming report names as Upper and Lower but OSM maps as one line,
 * cut at the junction the research handoff found (docs/review/apex-terrain).
 */
export const RUN_SPLITS: { name: string; at: [number, number]; upper: string; lower: string }[] = [
  // Where Greenhorn's Traverse crosses, 582 m from the top.
  { name: 'Gambit', at: [2740.3, 1254.9], upper: 'Upper Gambit', lower: 'Lower Gambit' },
  // Where Greenhorn's Traverse crosses, 244 m from the top.
  { name: 'Spruce Hollow', at: [2649.3, 891.1], upper: 'Upper Spruce Hollow', lower: 'Lower Spruce Hollow' },
  // The Bob's Run junction: a gentle ridge traverse above, the steep descent below.
  { name: "Hang 'em High", at: [2623, 2138.1], upper: "Upper Hang 'em High", lower: "Lower Hang 'em High" },
]

/**
 * How runs are kept where OSM says otherwise. Source: Stu (2026-11-24): West Bank
 * is "a really fun kind of mogul run right underneath the chairlift", The Pit a
 * big-mountain run with a cliff at the top and a rock band in the middle. The
 * rest are from the frames in the Apex research handoff (run-profiles.json,
 * `surfaceObserved` and `mogulsObserved`), which are snapshots of single days:
 * grooming at Apex changes day to day, so these are the usual state, not a rule.
 */
export const RUN_STYLE: Record<string, { groomed?: boolean; moguls?: boolean; mogulScale?: number; mogulShape?: Run['mogulShape']; mogulSpan?: Run['mogulSpan']; chop?: boolean; packed?: boolean; halfWidth?: number }> = {
  // Mogul lanes need room; the LiDAR clearing under Quickdraw is wide (49 m median), and
  // powderhounds.com describes "wide-open bumps such as those under the quad chair". The
  // footage under the chair shows "soft irregular traffic bumps (not zipper lines)" (#170).
  // Stu (2026-12-09): the bumps do not run from the top of the hill to the bottom. They start
  // "where the steep fall line kind of starts" and go "just to the cat track down there". On the
  // LiDAR that is 160 m down the lift line, where it tips from about 20 to 29 degrees, to 675 m,
  // just above the Dude-Ney Trail crossing (moguls.ts `mogulSpan`).
  'West Bank': { groomed: false, moguls: true, mogulShape: 'traffic', halfWidth: 20, mogulSpan: { from: 160, to: 675 } },
  // Grouse Gulch is not a groomer (Stu, 2026-12-09): "a treed run ... with little rock cliff
  // features in it", gladed tree skiing from West Bank across to the Tongue, with a couple of
  // little chutes and cliffs. The line keeps a narrow, ragged path of open snow through the glade
  // (glades.ts 'Grouse Gulch'); the chutes and cliffs are rock drops (cliffs.ts RUN_DROPS).
  'Grouse Gulch': { groomed: false, halfWidth: 7 },
  // A wide big-mountain face, room to ski around the drops. Footage: "chopped powder with
  // small-to-medium moguls, ungroomed" (#170), where the game had smooth powder.
  'The Pit': { groomed: false, chop: true, halfWidth: 22 },
  // Mini-Colorado (L12): "a tight glade with deep soft moguls between the trees" in the
  // footage (#170); it had no bumps.
  'Mini-Colorado': { groomed: false, moguls: true, mogulShape: 'deep' },
  // Moguls seen in frames. Half widths are the LiDAR median open width halved,
  // less a little for the summer-to-winter edge, so the mogul lanes fit.
  // Sunbowl: "wide open bowl, ungroomed with moguls throughout" (66 m open).
  // Bowl bumps are rounder and lower than the cut-up steeps: four fifths the height of a full field
  // (crests about 0.4 to 0.75 m), after Stu found them a little hard to ride (2026-11-28).
  Sunbowl: { groomed: false, moguls: true, mogulScale: 0.8, halfWidth: 26 },
  // Make My Day: "ungroomed steep slope with soft moguls", one run wide (33 m open).
  'Make My Day': { groomed: false, moguls: true, halfWidth: 14 },
  // Old Mill: ungroomed with moguls in both clips (70 m open).
  'Old Mill': { groomed: false, moguls: true, halfWidth: 22 },
  // Kristi's Run: the freestyle mogul course. Stu (2026-11-28): "a man-made mogul run down the middle
  // that goes right towards the freestyle cabin". The Nor-Am comp course (its lane, bumps and two airs)
  // stands all season (world/snowFeatures.ts standingMogulCourse); this field covers the run above and below it.
  "Kristi's Run": { groomed: false, moguls: true },
  // Gunbarrel: already a mogul run in OSM; a narrow corridor (22 m open). "Heavily moguled
  // ... a real Gunbarrel" in the footage (#169): bigger bumps, further apart.
  Gunbarrel: { groomed: false, moguls: true, mogulShape: 'heavy' },
  // K2: "narrow ungroomed line" with moguls (61 m open, tight at the top).
  K2: { groomed: false, moguls: true, halfWidth: 18 },
  // Ungroomed in the Romagnoli powder-day clips: soft bumps and chop, no corduroy.
  Crusher: { groomed: false, chop: true },
  // Hanks: soft bumps and chop in the same powder-day clips, and "a narrow corridor ... medium soft
  // moguls" in another lap (#168): a mogul field at Sunbowl's softer height, not chop.
  Hanks: { groomed: false, moguls: true, mogulScale: 0.8 },
  // "Packed/skier-tracked rather than freshly groomed" (Oviatt).
  "Grandmother's Trail": { packed: true },
  // A narrow cut (23 m open in the LiDAR); the blue-run default of 40 m cut into its trees.
  'Dawdler 1': { halfWidth: 11.5 },
  // The bowl connector from the Stock's top (L16): a 5 to 10 m lane in the LiDAR, kept a little
  // wider so it skis as a cat-track, not a squeeze. Packed like Grandmother's: in untracked powder
  // its 5 to 7 degrees left a rider crawling for 12 s (mountain survey, 2026-12-23).
  'Unnamed cut L16': { halfWidth: 6, groomed: true, packed: true },
  // GPS lap check (2026-12-01): two narrow groomers the blue-run default (40 m) cut wide into the
  // forest. The LiDAR clearing is 17 to 30 m (Sweet Louise, narrowest on its lower part) and 18 to
  // 20 m (Wildly Easy), and the laps hold the middle of it. Kept a little over the clearing so the
  // edges stay ragged rather than a wall.
  'Sweet Louise': { halfWidth: 14 },
  'Wildly Easy': { halfWidth: 12 },
  // Accuracy pass (2026-11-28): the wide groomers. The default blue is about 40 m of corduroy,
  // but these are groomed across clearings 60 to 150 m wide (LiDAR median open width in
  // run-profiles.json, in brackets) and the footage calls each of them wide: Juniper "wide
  // groomed open upper slope", Ridge Run "wide groomed slope", Okanagan Run "wide groomed slope
  // above the village", Golden Eagle "wide groomed corduroy", Village Traverse "wide gentle
  // traverse", Wild Bill "groomed, wide", Sluice Box "wide groomed run". The groomed width is at most 85% of
  // the clearing, so the corduroy stays inside the trees with powder left at the edges.
  // Blacks are left alone: the footage shows Chute and Gunbarrel skied as 15 to 20 m hallways
  // inside wider clearings. Stock's Traverse (85 m open) stays cat-track width, as filmed.
  'Okanagan Run': { halfWidth: 38 }, // 108 m
  Juniper: { halfWidth: 32 }, // 90 to 97 m
  'Ridge Run': { halfWidth: 32 }, // 93 m
  'Golden Eagle': { halfWidth: 26 }, // 90 m
  'Village Traverse': { halfWidth: 28 }, // 79 m
  'Wild Bill': { halfWidth: 25 }, // 63 m
  'Sluice Box': { halfWidth: 23 }, // 58 m
  // No footage; LiDAR only. The Magic Carpet learning slope (151 m open) and the T-Bar face (112 m).
  'Easy Rider': { halfWidth: 40 },
  "Adrian's Alley": { halfWidth: 32 },
}

/**
 * Where a run's mapped line is wrong for the hill, by name. `head` replaces the
 * top of the line down to where `head` ends (the old top stays as a branch when
 * `keepOldHead`), `tail` carries a line that stops short on down to the run it
 * feeds. Lines are downhill, local metres.
 *
 * Whole-mountain pass (2026-11-28), checked against the 2023 trail map, which
 * draws Westbank from the top of Quickdraw down the chair's south side (left,
 * looking up) with Grouse Gulch on its north side, and against Stu (2026-11-24):
 * West Bank is "a really fun kind of mogul run right underneath the
 * chairlift". OSM starts West Bank on Ridge Run 270 m from the chair and leaves
 * the lift-line fall line unmapped. The new head is the LiDAR fall line from
 * the unload, 20 to 50 m south of the cable (open, no canopy), meeting OSM's
 * line where it crosses under the chair. The tails link runs OSM ends in the
 * open to the next run down (the open corridor below West Bank reaches Village
 * Traverse; Grouse Gulch and cut L11 end beside West Bank and Grouse Gulch).
 * The short heads join runs OSM starts a little below the run that feeds them.
 */
export const RUN_LINE_FIXES: Record<string, { head?: Point2[]; keepOldHead?: boolean; tail?: Point2[] }> = {
  'West Bank': {
    head: [[1566, 1557], [1585, 1561], [1603, 1561], [1648, 1540], [1696, 1527], [1743, 1511], [1786, 1485], [1828, 1457], [1868, 1428], [1891, 1408]],
    keepOldHead: true,
    tail: [[2267, 1073], [2290, 1064], [2313, 1056], [2336, 1045], [2358, 1033], [2380, 1022], [2407, 1009]],
  },
  'Grouse Gulch': {
    head: [[1575, 1540], [1600, 1522], [1630, 1498], [1662, 1480], [1693, 1470]],
    tail: [[2170, 1060], [2205, 1066], [2240, 1072], [2271, 1072]],
  },
  // Off the ridge and Chute: OSM starts these 40 to 75 m short of the run above (open snow between).
  'Unnamed cut L11': { head: [[1518, 1437], [1555, 1455]], tail: [[1798, 1320], [1815, 1341]] },
  // L13's trace starts 75 m short of Golden Eagle, across open snow falling about 8° (LiDAR, no canopy).
  'Unnamed cut L13': { head: [[1569, 1626], [1600, 1606], [1635, 1590]] },
  // The old aerial site lane starts at the T-Bar unload. Stu (2026-11-28): off the T-Bar the mogul course
  // (Kristi's) is in the middle, the old aerial site with rollers on its skier's left, the groomed run
  // (Adrian's Alley) on its right, then trees, then Old Mill. The LiDAR trace started 150 m down; the
  // head is the open snow between the lift's tree strip and the clump above Kristi's.
  'Unnamed cut L5': { head: [[1884, 910], [1905, 905], [1930, 903], [1960, 893], [1995, 877], [2030, 860]] },
  Gromit: { head: [[1262, 1318], [1272, 1275]] },
  K: { head: [[1275, 1322], [1297, 1275]] },
  Magnum: { head: [[1404, 1036], [1372, 1020], [1339, 1002]] },
}

/**
 * Stretches of a run's line that sit off its real clearing, by name: between
 * `from` and `to` metres down the line, the line moves `by` metres sideways
 * (positive to the skier's right, looking downhill), easing in and out over
 * `ease` metres so the ends stay joined. Only where two independent sources
 * agree: the middle of the LiDAR canopy clearing and the median of a local
 * rider's GPS laps (tools/likeness/track_check.py, docs/mountain-accuracy.md).
 */
export const RUN_SHIFTS: Record<string, { from: number; to: number; by: number; ease: number }[]> = {
  // GPS lap check (2026-12-01), 33 laps. The top 100 m runs 10 to 15 m right of the clearing and of
  // the laps, and the lower 150 m runs 16 to 20 m left of both, so the 50 m groomed corridor cut a
  // strip of real forest on one side and left open snow standing beside it on the other.
  'Wild Bill': [
    { from: 40, to: 85, by: -12, ease: 40 },
    { from: 650, to: 770, by: 17, ease: 60 },
  ],
}

/** Move stretches of a run's main line sideways (see RUN_SHIFTS). The line is resampled every 5 m. */
export function shiftRunLine(run: Run, shifts: (typeof RUN_SHIFTS)[string]): void {
  const line = run.parts[0]
  if (!line || line.length < 2) return
  const along = [0]
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const total = along[along.length - 1]
  const at = (d: number): Point2 => {
    let i = 1
    while (i < line.length - 1 && along[i] < d) i++
    const t = (d - along[i - 1]) / Math.max(1e-9, along[i] - along[i - 1])
    return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]
  }
  const offset = (d: number) =>
    shifts.reduce((sum, { from, to, by, ease }) => {
      const k = d < from ? 1 - (from - d) / ease : d > to ? 1 - (d - to) / ease : 1
      const smooth = Math.max(0, Math.min(1, k))
      return sum + by * smooth * smooth * (3 - 2 * smooth)
    }, 0)
  const count = Math.max(2, Math.round(total / 5) + 1)
  const out: Point2[] = []
  for (let i = 0; i < count; i++) {
    const d = (total * i) / (count - 1)
    const [x, z] = at(d)
    const [ax, az] = at(Math.max(0, d - 2.5))
    const [bx, bz] = at(Math.min(total, d + 2.5))
    const span = Math.hypot(bx - ax, bz - az) || 1
    // Downhill tangent (tx, tz); the skier's right is (-tz, tx) in x-east, z-south.
    const tx = (bx - ax) / span, tz = (bz - az) / span
    const o = offset(d)
    out.push([Math.round((x - tz * o) * 10) / 10, Math.round((z + tx * o) * 10) / 10])
  }
  run.parts = [out, ...run.parts.slice(1)]
}

/** Display names for OSM building names with typos or abbreviations. */
export const BUILDING_NAMES: [RegExp, string][] = [
  [/^the gunbarell saloon$/i, 'Gunbarrel Saloon'],
  [/^the gunbarrel saloon$/i, 'Gunbarrel Saloon'],
  [/^the edge bistro$/i, 'The Edge Bistro'],
  [/^apex mtn inn$/i, 'Apex Mountain Inn'],
  [/^apex ski club$/i, 'Apex Ski Club'],
  [/^top of the carpet lift shack$/i, 'Magic Carpet (top)'],
  [/^freestyle ski shack \(bottom\)$/i, 'Freestyle shack'],
  [/^freestyle ski shack \(top\)$/i, 'Freestyle shack (top)'],
]

/**
 * Wall colours for named buildings, from the 2023 aerial photo on apexresort.com:
 * the four-storey yellow lodge with dark trim beside the Gunbarrel is taken to be
 * the Apex Mountain Inn (OSM's only four-storey building there).
 */
export const BUILDING_WALLS: Record<string, string> = {
  'Apex Mountain Inn': '#d3a948',
  // Barn-red timber from the aerial; modest hero tint for the Saloon shell.
  'Gunbarrel Saloon': '#8c3b2b',
  // Dark grey board walls in the base-area photo on the 2023 trail map, beside the T-Bar
  // bottom (numbers 1 to 3 there: Snow School, The Edge Bistro, Mountain Shop). A shade
  // lighter than the photo so the north walls still read grey, not black, in game light.
  'The Edge Bistro': '#76716b',
}

/** Named shells that get a modest hero massing pass in buildingView (not a rebuild). */
export const HERO_BUILDINGS = new Set(['Gunbarrel Saloon', 'Apex Mountain Inn'])

export function buildingName(name: string | null | undefined): string | null {
  if (!name) return null
  const fix = BUILDING_NAMES.find(([pattern]) => pattern.test(name.trim()))
  return fix ? fix[1] : name.trim()
}

/**
 * Peaks OSM does not have inside our crop. Apex Mountain (2247 m, trail map)
 * is the separate summit 2.4 km south of Beaconsfield, behind the Wildside;
 * located as the highest point of the NRCan horizon grid.
 */
export const EXTRA_PEAKS: Peak[] = [{ name: 'Apex Mountain', x: 1768, z: 3988, ele: 2247 }]

/**
 * The summit has one building: the Billy Goat Hut, a small cabin beside the
 * Quickdraw top (now a ski patrol cabin; sonnybou.ca trip report, see
 * game/research/apex-references.md). OSM has four untagged footprints there.
 * The one on the summit point becomes the hut; the others are dropped (Stu's
 * 0.9.13 playtest: "there just needs to be one"). The two south of the hut
 * are where world/telecom.ts puts the Beaconsfield cell towers instead.
 */
export const SUMMIT_HUT_FOOTPRINT = 'way/171556503'
export const DROPPED_BUILDINGS = new Set(['way/171556518', 'way/171556521', 'way/171556575'])

/**
 * Lift towers the map leaves out. OSM maps 14 Quickdraw pylons with a 376 m hole
 * between the ninth and tenth, over West Bank, where the others stand 75 to 125 m
 * apart (Stu, 2026-11-28: "there's a big gap on it where a tower used to be").
 * Two towers fill it. Stu (2026-12-09): the West Bank jump beside the tower is
 * "one bump too high up on the hill", so the tower and its jump moved down to the
 * next rollover (248 m below the tower at 1757, 1455, where the lift line tips from
 * 24 to 37 degrees), and the towers either side are spread evenly round it: about
 * 124 m apart above it and 104 m below, like the rest of the line.
 */
export const EXTRA_LIFT_TOWERS: Record<string, Point2[]> = {
  Quickdraw: [
    [2075.5, 1303.8],
    [1981.1, 1348.7],
  ],
}

/**
 * Mapped lift towers moved along their line: `from` is the OSM spot (matched within
 * 10 m), `to` where the game stands it. Quickdraw's tower above West Bank's jump moves
 * down to sit evenly between its neighbours once the jump tower moved (see above).
 */
export const LIFT_TOWER_MOVES: Record<string, { from: Point2; to: Point2 }[]> = {
  Quickdraw: [{ from: [1830, 1420], to: [1869, 1401.8] }],
}

/** Apply the fixes in place. */
export function applyCorrections(resort: Resort): void {
  for (const run of resort.runs) {
    run.name = RUN_NAMES[run.name] ?? run.name
    const start = run.parts[0]?.[0]
    const named = run.name === 'Unnamed run' && start ? UNNAMED_RUN_NAMES.find((n) => Math.hypot(n.start[0] - start[0], n.start[1] - start[1]) < 30) : undefined
    if (named) {
      run.name = named.name
      if (named.glade) Object.assign(run, { groomed: false, wooded: true })
    }
  }
  resort.runs = mergeRuns(resort.runs)
  resort.runs = resort.runs.flatMap((run) => {
    const split = RUN_SPLITS.find((s) => s.name === run.name && run.kind === 'line')
    return split ? splitRun(run, split) : [run]
  })
  for (const run of resort.runs) {
    const difficulty = DIFFICULTY_FIXES[run.name]
    if (difficulty) run.difficulty = difficulty
    const style = RUN_STYLE[run.name]
    if (style) Object.assign(run, style)
    const fix = RUN_LINE_FIXES[run.name]
    if (fix && run.kind === 'line') fixRunLine(run, fix)
    const shifts = RUN_SHIFTS[run.name]
    if (shifts && run.kind === 'line') shiftRunLine(run, shifts)
  }
  for (const lift of resort.lifts ?? []) {
    for (const move of LIFT_TOWER_MOVES[lift.name] ?? []) {
      const i = lift.towers?.findIndex(([x, z]) => Math.hypot(x - move.from[0], z - move.from[1]) < 10) ?? -1
      if (i >= 0) lift.towers[i] = [...move.to]
    }
    const extra = EXTRA_LIFT_TOWERS[lift.name]
    if (!extra || !lift.towers) continue
    const along = ([x, z]: Point2) => Math.hypot(x - lift.bottom[0], z - lift.bottom[1])
    const towers = [...lift.towers, ...extra.filter((t) => !lift.towers.some((o) => Math.hypot(o[0] - t[0], o[1] - t[1]) < 30))]
    lift.towers = towers.sort((a, b) => along(a) - along(b))
  }
  if (resort.buildings) resort.buildings = resort.buildings.filter((b) => !(b.id && DROPPED_BUILDINGS.has(b.id)))
  for (const peak of EXTRA_PEAKS) if (!resort.peaks.some((p) => p.name === peak.name)) resort.peaks.push({ ...peak })
}

/** Join runs that share a merged name into one run with all their lines. */
function mergeRuns(runs: Run[]): Run[] {
  const merged = new Map<string, Run>()
  const out: Run[] = []
  for (const run of runs) {
    if (!MERGED_RUNS.has(run.name)) {
      out.push(run)
      continue
    }
    const into = merged.get(run.name)
    if (into) into.parts.push(...run.parts)
    else {
      const copy = { ...run, parts: [...run.parts] }
      merged.set(run.name, copy)
      out.push(copy)
    }
  }
  return out
}

/**
 * Cut a run into its upper and lower parts at the point on its lines nearest
 * `at`. Lines run downhill, so the part before the cut is the upper run.
 */
export function splitRun(run: Run, split: { at: [number, number]; upper: string; lower: string }): Run[] {
  let best = { part: -1, segment: 0, t: 0, d: Infinity }
  run.parts.forEach((line, part) => {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]
      const [bx, bz] = line[i]
      const dx = bx - ax
      const dz = bz - az
      const lengthSq = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((split.at[0] - ax) * dx + (split.at[1] - az) * dz) / lengthSq))
      const d = Math.hypot(ax + dx * t - split.at[0], az + dz * t - split.at[1])
      if (d < best.d) best = { part, segment: i, t, d }
    }
  })
  if (best.part < 0 || best.d > 60) return [run]
  const line = run.parts[best.part]
  const [ax, az] = line[best.segment - 1]
  const [bx, bz] = line[best.segment]
  const cut: [number, number] = [ax + (bx - ax) * best.t, az + (bz - az) * best.t]
  const above = [...line.slice(0, best.segment), cut]
  const below = [cut, ...line.slice(best.segment)]
  const others = run.parts.filter((_, i) => i !== best.part)
  return [
    { ...run, id: `${run.id}/upper`, name: split.upper, parts: [above, ...others] },
    { ...run, id: `${run.id}/lower`, name: split.lower, parts: [below] },
  ]
}

/** Swap in a run's corrected top and carry its bottom on (see RUN_LINE_FIXES). */
export function fixRunLine(run: Run, fix: (typeof RUN_LINE_FIXES)[string]): void {
  let line = run.parts[0]
  if (!line || line.length < 2) return
  const extra: Point2[][] = []
  if (fix.head && fix.head.length > 1) {
    const join = fix.head[fix.head.length - 1]
    let cut = 0
    let best = Infinity
    line.forEach(([x, z], i) => {
      const d = Math.hypot(x - join[0], z - join[1])
      if (d < best) ((best = d), (cut = i))
    })
    if (fix.keepOldHead && cut > 0) extra.push([...line.slice(0, cut + 1)])
    line = [...fix.head, ...line.slice(cut + 1)]
  }
  if (fix.tail) line = [...line, ...fix.tail]
  run.parts = [line, ...run.parts.slice(1), ...extra]
}
