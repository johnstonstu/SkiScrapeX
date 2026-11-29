/**
 * What we want testers to tell us about, per part of the mountain.
 *
 * This is the one place to edit "what do we need feedback on" for a test
 * build. The in-game feedback form (ui/feedbackPanel.ts) shows the build's
 * current asks, then the area you are standing in with its questions, and
 * docs/feedback.md points human and agent testers here. No DOM, no Three.js.
 *
 * Run names are the in-game names (OpenStreetMap plus world/corrections.ts).
 * A run not listed in any area falls back by grade: blacks to `steeps`,
 * everything else to `cruisers`.
 */

export interface FocusQuestion {
  id: string
  /** Short question shown above the chips. */
  ask: string
  /** One tap each; the first is the "all good" answer. */
  options: readonly string[]
}

export interface FocusArea {
  id: string
  label: string
  /** One or two sentences: what to look at here. */
  lookFor: string
  /** In-game run, park or lift names that belong to this area (exact, case-insensitive). */
  places: readonly string[]
  questions: readonly FocusQuestion[]
}

/** The asks for this test build, most important first. Shown at the top of the form. */
export const CURRENT_ASKS: readonly string[] = [
  'Run layout: does each run start, bend and finish where you expect? Anywhere you got lost, stuck or had to pole?',
  'Steepness and width: runs that feel too flat, too steep, too narrow or too wide for their colour.',
  'Moguls and landings: fun or punishing? Do jumps and bumps give you enough to work with?',
  'Locals: anything that does not look or ride like the real Apex.',
]

/** Asked everywhere on a run: the run-layout basics. */
export const RUN_QUESTIONS: readonly FocusQuestion[] = [
  { id: 'shape', ask: 'How does this run ride?', options: ['Feels right', 'Too flat', 'Too steep', 'Too narrow', 'Too wide'] },
  { id: 'route', ask: 'Could you tell where to go?', options: ['Clear', 'Got lost', 'Dead end or stuck', 'Had to pole a lot'] },
  { id: 'real', ask: 'Like the real run?', options: ['Spot on', 'Close', 'Not really', 'Never skied it'] },
]

/** Asked about the build as a whole, wherever you are. */
export const OVERALL_QUESTIONS: readonly FocusQuestion[] = [
  { id: 'fun', ask: 'Fun so far?', options: ['Loving it', 'Good', 'Meh', 'Frustrating'] },
  { id: 'smooth', ask: 'Did it run smoothly?', options: ['Smooth', 'Some stutter', 'Choppy', 'Crashed or froze'] },
]

export const AREAS: readonly FocusArea[] = [
  {
    id: 'summit',
    label: 'Summit and the top of Quickdraw',
    lookFor: 'The unload and the first few hundred metres. Is it obvious where each run drops in, and is there more than one good way down?',
    places: ['Quickdraw', 'Ridge Run', "Stock's Traverse"],
    questions: [
      { id: 'dropins', ask: 'Drop-in choices off the top?', options: ['Plenty', 'Hard to find', 'Only one real way', 'Too much traversing'] },
    ],
  },
  {
    id: 'bowl',
    label: 'The bowl (Golden Eagle to Sweet Sue)',
    lookFor: 'Getting into the bowl from the chair without poling, and whether the lines down it match the trail map order.',
    places: ['Golden Eagle', 'Crusher', 'Chaser', 'Toilet Bowl', 'Essendale Ward 1', 'Essendale Ward 2', 'Tooth Tusk', 'Sweet Sue', 'The Great Wall', "Upper Hang 'em High", "Lower Hang 'em High"],
    questions: [
      { id: 'access', ask: 'Getting into the bowl?', options: ['Easy', 'Had to pole', 'Could not find it'] },
    ],
  },
  {
    id: 'steeps',
    label: 'Front-side steeps and moguls',
    lookFor: 'Gunbarrel, Chute and the other blacks: is the pitch steep enough, are the moguls fun, and can you link turns?',
    places: ['Gunbarrel', 'Chute', 'Sunbowl', 'The Pit', 'West Bank', 'Grouse Gulch', 'Mini-Colorado', 'Make My Day', 'Dirty Harry', 'Magnum', 'Winchester', 'Buckshot', 'Face', 'Window', 'Gromit', 'Peashooter', 'Twenty Two'],
    questions: [
      { id: 'moguls', ask: 'Moguls here?', options: ['Fun', 'Too punishing', 'Too soft', 'Did not notice any'] },
    ],
  },
  {
    id: 'cruisers',
    label: 'Groomers and cruisers',
    lookFor: 'Carving on the groomers: width, rolls and flats, and whether long traverses keep you moving.',
    places: ["Grandfather's Trail", "Grandmother's Trail", 'Okanagan Run', 'Juniper', 'Stagecoach', 'Strayhorse Trail', 'Sweet Louise', 'Motherlode', 'Wild Bill', 'Maverick', 'Little Joe'],
    questions: [
      { id: 'carve', ask: 'Carving feel?', options: ['Great', 'Too twitchy', 'Too sluggish', 'Skids too much'] },
    ],
  },
  {
    id: 'freestyle',
    label: "Terrain parks and the freestyle area (Kristi's, aerials)",
    lookFor: 'Jump sizes and the speed you arrive with, landings, rails and boxes, and how hard the tricks are to land.',
    places: ['Claim Jumper', 'Prospector', 'Okanagan', 'Nuggets', 'Boarder Cross', 'Park', "Kristi's Run", 'Demo park'],
    questions: [
      { id: 'speed', ask: 'Speed into the features?', options: ['About right', 'Too slow', 'Too fast'] },
      { id: 'landing', ask: 'Landings?', options: ['Fair', 'Too easy', 'Too hard'] },
    ],
  },
  {
    id: 'village',
    label: 'Village, beginner runs and the Magic Carpet',
    lookFor: 'Getting back to the village and the lifts, flat spots where you grind to a stop, and the tutorial.',
    places: ['Magic Carpet', "Rookie's Trail", 'Village Traverse', 'Greenhorn Traverse', 'Easy Out', 'Easy Rider'],
    questions: [
      { id: 'flats', ask: 'Flat spots?', options: ['Fine', 'A few slow bits', 'Got stuck'] },
    ],
  },
  {
    id: 'lifts',
    label: 'Riding a lift',
    lookFor: 'Ride length, the view, the unload and the first turn after it.',
    places: ['T-Bar', "Stock's Chair"],
    questions: [
      { id: 'ride', ask: 'The lift ride?', options: ['Good', 'Too long', 'Unload is awkward'] },
    ],
  },
]

/** Where the tester is, as the form needs it. */
export interface FocusPlace {
  /** Run underfoot, park name or lift name; '' if none. */
  name: string
  /** OSM difficulty of the run underfoot, if known. */
  difficulty?: string | null
  /** True while riding a lift. */
  onLift?: boolean
  /** True inside a terrain park. */
  inPark?: boolean
}

const normal = (name: string) => name.trim().toLowerCase().replace(/[’`]/g, "'")
const byPlace = new Map<string, FocusArea>()
for (const area of AREAS) for (const place of area.places) byPlace.set(normal(place), area)

/** The area to ask about for where the tester is now. */
export function focusFor(place: FocusPlace): FocusArea {
  const area = (id: string) => AREAS.find((a) => a.id === id)!
  // A park sits on a run (Okanagan beside Okanagan Run): standing in it, ask about the park.
  if (place.inPark && !place.onLift) return area('freestyle')
  const named = byPlace.get(normal(place.name))
  if (named) return named
  if (place.onLift) return area('lifts')
  if (place.difficulty === 'advanced' || place.difficulty === 'expert' || place.difficulty === 'freeride') return area('steeps')
  return area('cruisers')
}

/** Every question the form shows for a place, in order, with ids unique across the report. */
export function questionsFor(place: FocusPlace, chosen?: FocusArea): FocusQuestion[] {
  const area = chosen ?? focusFor(place)
  const onRun = !place.onLift
  return [
    ...(onRun ? RUN_QUESTIONS : []),
    ...area.questions.map((q) => ({ ...q, id: `${area.id}.${q.id}` })),
    ...OVERALL_QUESTIONS,
  ]
}
