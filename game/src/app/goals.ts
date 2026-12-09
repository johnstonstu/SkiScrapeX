/**
 * Everything to play for on the Apex map: the challenge list, medal targets,
 * slalom gates, gold nuggets, run coverage and the saved profile. main.ts
 * owns the frame loop and the session; this owns the data around it.
 */
import type * as THREE from 'three'
import type { SkiState, Spawn } from '../sim'
import type { World } from '../world/loadWorld'
import { LAYOUTS, dropInSpawn, parkFinishLine, parkFinishNames, parksBeside, parkRideLine, placeFeatures, type ParkSite } from '../world/park'
import { headingFor, pickableRuns, pointAlong, polylineLength, runHalfWidth, type Course, type Lift, type Point2, type Run } from '../world/resort'
import {
  MIN_TIMED_LENGTH,
  SKIED_SHARE,
  buildSlalom,
  courseLine,
  mainLine,
  medalForScore,
  medalForTime,
  parkTargets,
  placeNuggets,
  runLengths,
  type Gate,
  type Medal,
  type MedalTargets,
} from '../world/challenges'
import { createGatesView, createNuggetsView } from '../render/scenery/goalsView'
import { createEventView, type EventView } from '../render/scenery/eventView'
import { createCourseView, type CourseView } from '../render/scenery/courseView'
import { createMogulView } from '../render/terrain/mogulView'
import { bumpField } from '../world/moguls'
import { EVENTS, buildEventCourse, isRaceFormat, matchDelta, paceRoute, raceTrack, type EventCourse } from '../world/events'
import { AREAS, AREA_BONUS, areaOfLine } from '../world/areas'
import { UNLOCKS, awardMedal, readProgress, recordBest, skiedRuns, unlockedIds, writeProgress } from './progress'
import { createTargetBook } from './targets'
import { STOKE, backfillStoke, formatStoke, medalStoke, rankOf } from './stoke'
import { dayOf, dealDaily, emptyTicket, fillTicket, nextGoal, ticketEvent, type DealContext, type Goal, type GoalEvent } from './ticket'
import type { TrickEvent } from '../sim'
import type { Challenge, Session } from './session'
import type { Stage } from './stage'
import { formatTime } from './format'
import { nuggetHints } from './nuggetHints'
import { wandDistance, type HillStart } from './hillStarts'
import type { AreaData, ChallengeData, ChallengeRow, ResultData, Summary } from '../ui/goalsPanels'

/** Groomed greens and blues of a slalom-friendly length make the slalom courses. */
function pickSlalomRuns(runs: Run[]): Run[] {
  const fit = runs.filter((run) => {
    const length = polylineLength(mainLine(run))
    // The provisional LiDAR traces wait for real names before they get a course.
    return !/^(Unmapped|Unnamed)/.test(run.name) && run.groomed && ['easy', 'intermediate'].includes(run.difficulty ?? '') && length > 420 && length < 1100
  })
  const easy = fit.filter((run) => run.difficulty === 'easy').slice(0, 1)
  const blue = fit.filter((run) => run.difficulty === 'intermediate').sort((a, b) => polylineLength(mainLine(a)) - polylineLength(mainLine(b)))
  return [...easy, ...blue.slice(0, 2)]
}

/** The bot follows the gate centres so its time reflects the turns. */
function slalomLine(line: Point2[], gates: Gate[]): Point2[] {
  return [line[0], ...gates.map((gate) => [gate.x, gate.z] as Point2), line[line.length - 1]]
}

const NUGGET_RADIUS = 2.6
/** Speed a timed run or slalom pushes off with, m/s (about 18 km/h). */
const PUSH_OFF_SPEED = 5
/** Half width of the flagged lane down a timed run or slalom, metres (narrower on a narrow run). */
const COURSE_LANE = 10
/** Timed runs shorter than this are listed after the main ones, metres. */
const MINOR_LENGTH = 300
/** A run starting this close to the top of Quickdraw can be the first goal of a new save, metres. */
const HOME_RADIUS = 350
/** Seconds a goal, rank or run message stays up before the next one may replace it. */
const NEWS_HOLD = 2.6

/** The park the aerials event uses, switched to its aerial layout while it runs. */
const AERIAL_SITE = 'Aerial Site'

/** A line for the HUD card. `seconds`: how long it stays up when it needs longer than a trick card. */
export interface News {
  title: string
  detail: string
  seconds?: number
}

/** Somewhere a day ticket goal can be gone to: a challenge to start, the top of a run, or a park to drop into. */
export type GoalDestination =
  | { kind: 'challenge'; name: string; challenge: () => Challenge }
  | { kind: 'run'; run: Run }
  | { kind: 'park'; site: ParkSite }

export function createGoals(options: {
  world: World
  stage: Stage
  scene: THREE.Object3D
  parkSites: ParkSite[]
  runNameAt: (x: number, z: number) => string
  version: string
}) {
  const { world, stage, scene, parkSites } = options
  const { resort, grid } = world
  const progress = readProgress()
  const runs = pickableRuns(resort)
  const pickable = new Set(runs.map((run) => run.name))
  const lengths = new Map([...runLengths(resort)].filter(([name]) => pickable.has(name)))
  const blocked = (x: number, z: number) => Boolean(stage.trunks?.hit(x, z, 2) || stage.buildings?.hit(x, z))
  const lines = new Map<string, Point2[]>()
  /** Park run lines by park and layout (`parkFinishLine`). */
  const finishLines = new Map<string, Point2[]>()
  /** The run's challenge course, cached: its main line from the first clear start. */
  const lineOf = (run: Run) => {
    let line = lines.get(run.name)
    if (!line) lines.set(run.name, (line = courseLine(mainLine(run), blocked)))
    return line
  }
  const timedRuns = runs.filter((run) => polylineLength(mainLine(run)) >= MIN_TIMED_LENGTH)
  const slalomRuns = pickSlalomRuns(runs)
  const gatesFor = new Map(slalomRuns.map((run) => [run.name, buildSlalom(lineOf(run))]))
  /** The Apex race events whose runs this map has. */
  const events: EventCourse[] = EVENTS.flatMap((def) => {
    try {
      return [buildEventCourse(resort, def, parkSites, world.grid.heightAt)]
    } catch (error) {
      console.error(`Event ${def.name} is unavailable on this map.`, error)
      return []
    }
  })
  /** The pace bot follows the race line at the event's own speed cap. */
  const eventPace = (course: EventCourse) => ({
    id: `event:${course.def.id}`,
    line: paceRoute(course),
    cap: course.def.paceCap,
  })
  /** Medal targets for an event: fixed ones, or the pace bot's (doubled for two-run combined time). */
  const eventTargets = (course: EventCourse, ensure: boolean): MedalTargets | null | undefined => {
    if (course.def.fixedTargets) return course.def.fixedTargets
    const one = ensure ? book.ensure(eventPace(course)) : book.get(`event:${course.def.id}`)
    if (!one || course.def.format !== 'twoRun') return one
    return { gold: one.gold * 2, silver: one.silver * 2, bronze: one.bronze * 2 }
  }
  const book = createTargetBook(
    [
      ...events.filter((course) => !course.def.fixedTargets).map(eventPace),
      // Slaloms first: there are only a few and they show at the top of the list.
      ...slalomRuns.map((run) => ({ id: `slalom:${run.name}`, line: slalomLine(lineOf(run), gatesFor.get(run.name)!) })),
      ...timedRuns.map((run) => ({ id: `time:${run.name}`, line: lineOf(run) })),
    ],
    stage.slope.sampleTerrain,
    // No ski model or assist: targets must not depend on the rider's kit.
    { sampleSurface: stage.env.sampleSurface },
    options.version,
  )
  /** Height of the surface the skier actually rides (2 m detail where loaded), so props sit on it. */
  const surfaceHeight = (x: number, z: number) => stage.slope.sampleTerrain(x, z)?.height ?? grid.heightAt(x, z)
  const nuggets = placeNuggets(runs, { width: grid.width, depth: grid.depth }, blocked)
  const found = new Set(progress.nuggets)
  const nuggetsView = createNuggetsView(nuggets, surfaceHeight, found)
  scene.add(nuggetsView.object)
  let gatesView: ReturnType<typeof createGatesView> | null = null
  let eventView: EventView | null = null
  /** Direction flags, bend boards and the finish banner of the run being timed, and which run they are for. */
  let courseView: CourseView | null = null
  let courseFor = ''
  /** No flag in a tree or on a building. */
  const flagFits = (x: number, z: number) => !blocked(x, z)
  /** The markers a challenge wants, or null (free ski, parks and the judged events have none). */
  const courseSpec = (challenge: Challenge): Parameters<typeof createCourseView>[0] | null => {
    if (challenge.kind === 'time') {
      return { line: challenge.line, gates: [], halfWidth: Math.max(6, Math.min(COURSE_LANE, runHalfWidth(challenge.run) - 2)), clearStart: 10, finish: 'FINISH', fits: flagFits }
    }
    if (challenge.kind === 'slalom') {
      return { line: challenge.line, gates: challenge.gates, halfWidth: COURSE_LANE, clearStart: 10, finish: 'FINISH', fits: flagFits }
    }
    if (challenge.kind !== 'event' || !isRaceFormat(challenge.course.def.format)) return null
    // Events have a start house at the top and fencing down the last 100 m.
    const lane = raceTrack(challenge.course)?.halfWidth ?? COURSE_LANE
    return { line: challenge.line, gates: challenge.gates, halfWidth: lane, clearStart: 14, clearEnd: 100, fits: flagFits }
  }
  let lastX = NaN
  let lastZ = NaN
  let unsaved = 0
  /** Metres on each named run since the lap began (free ski: lift top to lift bottom). */
  const lap = new Map<string, number>()

  const skiedCount = () => skiedRuns(progress, lengths, SKIED_SHARE).length
  // Saves from before Stoke: pay what their medals, runs, nuggets and vertical would have earned.
  progress.stoke ??= backfillStoke(progress, skiedCount())
  const ticket = (progress.ticket ??= emptyTicket())
  /** The named run each nugget is beside, for its goal's hint. */
  const nuggetNear = new Map(
    nuggets.map((nugget) => {
      let near = ''
      let best = Infinity
      for (const run of runs) {
        if (/^(Unnamed|Unmapped)/.test(run.name)) continue
        for (const [x, z] of mainLine(run)) {
          const d = (x - nugget.x) ** 2 + (z - nugget.z) ** 2
          if (d < best) ((best = d), (near = run.name))
        }
      }
      return [nugget.id, near]
    }),
  )
  /** Timed runs worth a trip: the Run of the Day and medal goals pick from these. */
  const featuredTimed = timedRuns.filter((run) => !/^(Unnamed|Unmapped)/.test(run.name) && polylineLength(mainLine(run)) >= 400)
  /** Runs that start within a short glide of the chair a new rider arrives on (the first lift that is not a carpet or T-bar start). */
  const homeRuns = (() => {
    const lift = resort.lifts.find((l) => /quickdraw/i.test(l.name))
    if (!lift) return new Set<string>()
    return new Set(runs.filter((run) => Math.hypot(mainLine(run)[0][0] - lift.top[0], mainLine(run)[0][1] - lift.top[1]) < HOME_RADIUS).map((run) => run.name))
  })()
  const dealContext = (): DealContext => {
    const skied = new Set(skiedRuns(progress, lengths, SKIED_SHARE))
    const medalOf = (id: string) => progress.medals[id] ?? null
    return {
      rank: rankOf(progress.stoke ?? 0).index,
      runs: runs.filter((run) => lengths.has(run.name)).map((run) => ({ name: run.name, length: lengths.get(run.name)!, difficulty: run.difficulty, skied: skied.has(run.name) })),
      challenges: [
        ...events.map((course) => ({ id: `event:${course.def.id}`, name: course.def.name })),
        ...slalomRuns.map((run) => ({ id: `slalom:${run.name}`, name: `${run.name} slalom`, difficulty: run.difficulty })),
        ...parkSites.map((site) => ({ id: `park:${site.name}:${site.layout}`, name: `${site.name} park` })),
        ...featuredTimed.map((run) => ({ id: `time:${run.name}`, name: `${run.name} timed run`, difficulty: run.difficulty })),
      ].map((c) => ({ ...c, medal: medalOf(c.id) })),
      home: homeRuns,
      first: ticket.dealt === 0,
      nuggets: nuggets.filter((nugget) => !found.has(nugget.id) && nuggetNear.get(nugget.id)).map((nugget) => ({ id: nugget.id, near: nuggetNear.get(nugget.id)! })),
      parks: parkSites.length > 0,
    }
  }
  const refreshTicket = () => {
    dealDaily(ticket, dayOf(new Date()), featuredTimed.map((run) => ({ id: `time:${run.name}`, name: run.name })))
    fillTicket(ticket, dealContext())
  }
  refreshTicket()
  /**
   * Messages waiting for the HUD. Each gets `NEWS_HOLD` seconds before the next: the HUD card
   * shows one at a time, and a goal that tips the rank over used to wipe its own rank up a frame later.
   */
  const news: News[] = []
  let newsHold = 0
  const nextNews = (dt: number) => {
    newsHold = Math.max(0, newsHold - dt)
    if (newsHold > 0 || !news.length) return null
    const next = news.shift()!
    newsHold = next.seconds ? next.seconds + 0.4 : NEWS_HOLD
    return next
  }
  /** Stoke at the start of the lap or challenge, for "+N" on its card. */
  let stokeMark = progress.stoke
  let lastY = NaN
  let wasCrashed = false
  /** Pay Stoke. A new rank is announced with what it unlocked. */
  const addStoke = (amount: number) => {
    if (!(amount > 0)) return
    const now = progress.stoke ?? 0
    const next = rankOf(now + amount)
    if (next.index === rankOf(now).index) {
      progress.stoke = now + amount
      return
    }
    const before = unlocked()
    progress.stoke = now + amount
    const newly = commit(before)
    news.push({ title: `Rank up: ${next.rank.name}`, detail: newly.length ? `unlocked ${newly.join(', ')}` : `${formatStoke(progress.stoke)} Stoke` })
  }
  /** Feed the ticket. Finished goals pay out and are replaced; returns them. */
  const emit = (event: GoalEvent, announce = true): Goal[] => {
    const done = ticketEvent(ticket, event)
    if (!done.length) return done
    for (const goal of done) {
      // The goal first, then the rank it earned.
      if (announce) news.push({ title: 'Goal done', detail: `${goal.text} · +${goal.stoke} Stoke` })
      addStoke(goal.stoke)
    }
    refreshTicket()
    writeProgress(progress)
    return done
  }
  const unlocked = () => unlockedIds(progress, skiedCount())
  const symbolOf = (run: Run) => run.difficulty ?? 'unknown'
  const nearestLiftTop = (x: number, z: number): Lift | null =>
    [...resort.lifts].sort((a, b) => Math.hypot(a.top[0] - x, a.top[1] - z) - Math.hypot(b.top[0] - x, b.top[1] - z))[0] ?? null

  /** Save, and report rewards that this change unlocked. */
  const commit = (before: Set<string>): string[] => {
    writeProgress(progress)
    unsaved = 0
    const after = unlocked()
    return UNLOCKS.filter((unlock) => after.has(unlock.id) && !before.has(unlock.id)).map((unlock) => unlock.label)
  }

  /** Which area each run on the checklist belongs to. */
  const areaOfRun = new Map(runs.filter((run) => lengths.has(run.name)).map((run) => [run.name, areaOfLine(mainLine(run), run.name)]))
  /**
   * Pay for each area whose every run is now skied. Announced unless this is
   * the first load of an older save, which is paid quietly.
   */
  const exploreAreas = (announce: boolean) => {
    const skied = new Set(skiedRuns(progress, lengths, SKIED_SHARE))
    const paid = (progress.areas ??= [])
    for (const area of AREAS) {
      if (paid.includes(area.id)) continue
      const names = [...areaOfRun].filter(([, id]) => id === area.id).map(([name]) => name)
      if (!names.length || !names.every((name) => skied.has(name))) continue
      paid.push(area.id)
      addStoke(AREA_BONUS)
      if (announce) news.push({ title: `${area.name} explored`, detail: `Every run skied · +${AREA_BONUS} Stoke` })
    }
  }
  if (!progress.areas) {
    exploreAreas(false)
    writeProgress(progress)
  }

  return {
    progress,
    nuggets: nuggets as readonly { id: string; x: number; z: number }[],
    unlocked,
    hint: (id: string) => UNLOCKS.find((unlock) => unlock.id === id)?.hint ?? '',

    summary(): Summary {
      return { progress, skied: skiedCount(), runCount: lengths.size, nuggetCount: nuggets.length }
    },
    /** The day ticket as it stands: the three goals and the Run of the Day (null once done today). */
    ticket(): { goals: readonly Goal[]; daily: Goal | null } {
      refreshTicket()
      return { goals: ticket.goals, daily: ticket.daily }
    },
    /**
     * Where a ticket goal is on the mountain, for picking it on the ticket (Stu, 2026-12-02): its
     * challenge or event, the top of its run, or a park for a trick. Null for goals done anywhere,
     * and for a challenge that cannot be started.
     */
    goalDestination(goal: Goal): GoalDestination | null {
      const { spec } = goal
      if (spec.kind === 'medal' || spec.kind === 'finish') {
        const cut = spec.id.indexOf(':')
        const kind = spec.id.slice(0, cut)
        const name = spec.id.slice(cut + 1)
        if (kind === 'event') {
          const course = events.find((c) => c.def.id === name)
          return course ? { kind: 'challenge', name: course.def.name, challenge: () => this.event(course) } : null
        }
        if (kind === 'park') {
          // A park keeps its goal when its layout is changed.
          const site = parkSites.find((s) => name === `${s.name}:${s.layout}`) ?? parkSites.find((s) => name.startsWith(`${s.name}:`))
          return site ? { kind: 'challenge', name: `${site.name} park`, challenge: () => this.park(site) } : null
        }
        const run = (kind === 'slalom' ? slalomRuns : kind === 'time' ? timedRuns : []).find((r) => r.name === name)
        // No targets: the pace bot could not set a time, and the challenges list has it greyed out too.
        if (!run || book.get(spec.id) === null) return null
        return { kind: 'challenge', name: kind === 'slalom' ? `${run.name} slalom` : `${run.name} timed run`, challenge: () => (kind === 'slalom' ? this.slalom(run) : this.timed(run)) }
      }
      if (spec.kind === 'run' || spec.kind === 'nugget') {
        const name = spec.kind === 'run' ? spec.run : nuggetNear.get(spec.id)
        const run = runs.find((r) => r.name === name)
        return run ? { kind: 'run', run } : null
      }
      if (spec.kind === 'trick') {
        const site = parkSites.find((s) => s.name === 'Claim Jumper') ?? parkSites[0]
        return site ? { kind: 'park', site } : null
      }
      return null
    },
    /**
     * Tell the rider the one goal to go for (the lap card's "Next"), on the HUD. main.ts calls it
     * once a visit, early in the first free-ski run: until then the ticket was only in the menus,
     * and a new player skied their whole first lap without knowing there was anything to chase.
     */
    announceGoal(): boolean {
      refreshTicket()
      // Somewhere to ski to reads best as a first goal; otherwise the one closest to done.
      const goal = ticket.goals.find((g) => g.spec.kind === 'run') ?? nextGoal(ticket)
      if (!goal) return false
      news.push({ title: goal === ticket.daily ? 'Day ticket' : 'Day ticket goal', detail: `${goal.text} · +${goal.stoke} Stoke · pause for more`, seconds: 5 })
      return true
    },
    /** Stoke earned since the lap or challenge began. */
    lapStoke(): number {
      return Math.floor((progress.stoke ?? 0) - (stokeMark ?? 0))
    },
    /** A trick landed (or bailed): ticket goals watch for spins, flips, rails and perfect landings. */
    onTrick(trick: TrickEvent) {
      emit({ type: 'trick', kind: trick.kind, spinDeg: trick.spinDeg, flips: trick.flips, grade: trick.grade })
    },
    /** A combo banked: its points pay Stoke. */
    onBank(points: number) {
      addStoke(points * STOKE.trickPoint)
      emit({ type: 'bank', points })
    },

    timed(run: Run): Challenge {
      const line = lineOf(run)
      return { kind: 'time', id: `time:${run.name}`, run, line, targets: book.ensure({ id: `time:${run.name}`, line }) }
    },
    slalom(run: Run): Challenge {
      const line = lineOf(run)
      const gates = gatesFor.get(run.name) ?? buildSlalom(line)
      const id = `slalom:${run.name}`
      return { kind: 'slalom', id, run, line, gates, targets: book.ensure({ id, line: slalomLine(line, gates) }) }
    },
    event(course: EventCourse, firstRun?: number): Challenge {
      const { def } = course
      const run: Run = { id: `event:${def.id}`, name: def.name, difficulty: null, groomed: true, kind: 'line', parts: [course.line] }
      const targets = eventTargets(course, true) ?? null
      return { kind: 'event', id: `event:${def.id}`, course, run, line: course.line, gates: course.gates, targets, firstRun }
    },
    /** An event by its id (`shoot-the-chute`), or null when this map lacks it. */
    eventById(id: string): Challenge | null {
      const course = events.find((c) => c.def.id === id)
      return course ? this.event(course) : null
    },
    /** `parkMode`: started from Park mode on the main menu (its own results, leaderboard and quick restart). */
    park(site: ParkSite, parkMode = false): Extract<Challenge, { kind: 'park' }> {
      // From the drop-in down the feature line, finishing a little past the last landing.
      const finishLineOf = (one: ParkSite) => {
        const key = `${one.name}:${one.layout}`
        let line = finishLines.get(key)
        if (!line) finishLines.set(key, (line = parkFinishLine(one, placeFeatures(one, one.layout, grid.heightAt))))
        return line
      }
      const line = finishLineOf(site)
      // Parks beside this one (Claim Jumper and Prospector): a rider may go and try their features (Stu, 2026-12-06).
      const neighbours = parkSites.filter((other) => other !== site && parksBeside(site, other)).map(finishLineOf)
      return {
        kind: 'park',
        id: `park:${site.name}:${site.layout}`,
        site,
        layout: site.layout,
        line,
        targets: parkTargets(site.layout),
        ...(neighbours.length ? { neighbours } : {}),
        ...(parkMode ? { parkMode } : {}),
      }
    },

    /**
     * Start wands on the hill: the top of every featured timed run and every park's drop-in.
     * Stop above one and push through it to start that run (app/hillStarts.ts).
     */
    hillStarts(): { start: HillStart; challenge: () => Challenge }[] {
      const liftTops = resort.lifts.map((lift) => lift.top)
      const wand = (id: string, kind: HillStart['kind'], name: string, line: Point2[]): HillStart => {
        const along = wandDistance(line, liftTops)
        const [x, z] = pointAlong(line, along)
        const [ax, az] = pointAlong(line, along + 12)
        const n = Math.hypot(ax - x, az - z) || 1
        return { id, kind, name, x, z, dirX: (ax - x) / n, dirZ: (az - z) / n }
      }
      // Park drop-ins only. A "TIMED RUN · START" banner stood over the top of every featured run
      // (48 of them) and read as clutter in the 2026-12-01 playtest; timed runs start from the menu.
      const all = parkSites.map((site) => ({ start: wand(`park:${site.name}`, 'park', site.name, parkRideLine(site)), challenge: () => this.park(site) }))
      // Banners closer than this would overlap: keep the first.
      const kept: typeof all = []
      for (const one of all) if (kept.every((other) => Math.hypot(other.start.x - one.start.x, other.start.z - one.start.z) > 16)) kept.push(one)
      return kept
    },

    /** Where a challenge starts: the first point of its line, facing down it. */
    courseFor(challenge: Challenge): Course | null {
      if (challenge.kind === 'free') return null
      const line = challenge.line
      if (challenge.kind === 'park') {
        // Dropped in at the top of the park, straight down the main line and already rolling.
        const site = challenge.site
        return { spawn: dropInSpawn(site), startLift: null, startRun: { id: site.id, name: site.name, difficulty: 'park', groomed: true, kind: 'line', parts: [site.line] } }
      }
      const [x, z] = pointAlong(line, 0)
      const [ax, az] = pointAlong(line, 12)
      // Timed runs and slaloms push off rolling (events wait in their start gate and launch at GO).
      const spawn: Spawn = { x, z, heading: headingFor(ax - x, az - z), speed: challenge.kind === 'event' ? undefined : PUSH_OFF_SPEED }
      return { spawn, startLift: nearestLiftTop(x, z), startRun: challenge.run }
    },

    /** Run lines for other skiers to follow. */
    routes(): { name: string; line: Point2[]; difficulty: string | null }[] {
      return runs.filter((run) => lengths.has(run.name)).map((run) => ({ name: run.name, line: lineOf(run), difficulty: run.difficulty }))
    },

    /** The bunny hill for the tutorial: Easy Rider by the Magic Carpet, or the nearest gentle run. */
    tutorial(): { course: Course; line: Point2[] } | null {
      const carpet = resort.lifts.find((lift) => /magic carpet/i.test(lift.name)) ?? null
      const gentle = runs.filter((run) => ['novice', 'easy'].includes(run.difficulty ?? ''))
      const byCarpet = (run: Run) => (carpet ? Math.hypot(mainLine(run)[0][0] - carpet.top[0], mainLine(run)[0][1] - carpet.top[1]) : 0)
      const run = gentle.find((r) => r.name === 'Easy Rider') ?? [...gentle].sort((a, b) => byCarpet(a) - byCarpet(b))[0]
      if (!run) return null
      const line = lineOf(run)
      const [x, z] = line[0]
      const [ax, az] = pointAlong(line, 12)
      return { course: { spawn: { x, z, heading: headingFor(ax - x, az - z) }, startLift: carpet, startRun: run }, line }
    },

    /** Show this challenge's gates (or none). */
    activate(challenge: Challenge) {
      if (gatesView) {
        scene.remove(gatesView.object)
        gatesView.dispose()
        gatesView = null
      }
      // A park's finish line is on the snow only while that park's run is on. A run that may be ridden over to
      // the park beside it ends on that park's line when it is (`Challenge.neighbours`), so that line shows too:
      // a run must never end on a line that is not there to see.
      stage.showParkFinish?.(challenge.kind === 'park' ? parkFinishNames(challenge.site, parkSites) : null)
      // Event dressing is built only while that event is on, and kept across retries of it.
      const wanted = challenge.kind === 'event' ? challenge.course : null
      if (eventView && eventView.object.name !== `event:${wanted?.def.id}`) {
        scene.remove(eventView.object)
        eventView.dispose()
        eventView = null
        // Take the event's own terrain and park layout away again.
        stage.setEventTerrain?.(null)
        stage.setRaceTrack?.(null)
        stage.eventLayout?.(AERIAL_SITE, null)
      }
      if (wanted && !eventView) {
        // The comp's bumps go into the terrain first, so the props and the bump mesh sit on them.
        if (wanted.moguls) stage.setEventTerrain?.(bumpField(wanted.moguls.bumps).apply)
        // Races run on a groomed track: the mapped moguls under it go flat until the event ends.
        const track = raceTrack(wanted)
        if (track) stage.setRaceTrack?.(track)
        if (wanted.def.format === 'aerials') stage.eventLayout?.(AERIAL_SITE, 'aerial')
        eventView = createEventView(wanted, surfaceHeight)
        if (wanted.moguls && stage.snow) eventView.addOwned(createMogulView({ bumps: wanted.moguls.bumps, sampleTerrain: stage.slope.sampleTerrain }, stage.snow))
        scene.add(eventView.object)
      }
      if (challenge.kind === 'slalom') {
        gatesView = createGatesView(challenge.gates, surfaceHeight)
        scene.add(gatesView.object)
      }
      // Course markers: rebuilt for a different run, kept across retries. Built after the event terrain so they stand on it.
      const spec = courseSpec(challenge)
      const key = spec ? challenge.kind + ':' + (challenge.kind === 'free' ? '' : challenge.id) : ''
      if (courseView && key !== courseFor) {
        scene.remove(courseView.object)
        courseView.dispose()
        courseView = null
      }
      courseFor = key
      if (spec && !courseView) {
        courseView = createCourseView(spec, surfaceHeight)
        scene.add(courseView.object)
      }
    },
    resetGates() {
      gatesView?.reset()
      eventView?.reset()
    },
    markGate(index: number, result: 'pass' | 'miss') {
      gatesView?.mark(index, result)
      eventView?.mark(index, result)
    },
    /** Show the ghost of the best run at this pose (or hide it). */
    setGhost(pose: { x: number; y: number; z: number; heading: number } | null) {
      eventView?.setGhost(pose)
    },
    /** Keep the fastest time at each split of an event, for the split deltas next time. */
    recordSplits(id: string, splits: number[]) {
      splits.forEach((time, i) => recordBest(progress, `${id}:split${i + 1}`, time, true))
      if (splits.length) writeProgress(progress)
    },
    /** The event dressing on the hill now, if any (for tests). */
    get eventView() {
      return eventView
    },
    /** The course markers on the hill now, if any (for tests). */
    get courseView() {
      return courseView
    },
    /** Half width of the flagged lane of the run being timed, metres (0 with no markers up). */
    courseLane(challenge: Challenge): number {
      return courseSpec(challenge)?.halfWidth ?? 0
    },

    /**
     * Per frame: background medal-time work, nugget animation, run coverage
     * and nugget pickups. Returns a message to show, if any.
     */
    frame(skier: SkiState, dt: number, riding: boolean, camera: THREE.Vector3): News | null {
      book.work(2)
      gatesView?.update(camera, dt)
      eventView?.update(camera, riding ? null : skier, dt)
      nuggetsView.update(dt)
      if (riding) {
        lastX = NaN
        return nextNews(dt)
      }
      let message: News | null = null
      /** News queued before this frame keeps its place; this frame's own message goes ahead of the rank up it caused. */
      const queued = news.length
      if (skier.crashed > 0 && !wasCrashed) emit({ type: 'crash' })
      wasCrashed = skier.crashed > 0
      if (Number.isFinite(lastX)) {
        const step = Math.hypot(skier.x - lastX, skier.z - lastZ)
        // Teleports (respawns) are not skiing.
        if (step < 5) {
          const name = options.runNameAt(skier.x, skier.z)
          if (lengths.has(name)) {
            const length = lengths.get(name)!
            const before = progress.covered[name] ?? 0
            progress.covered[name] = before + step
            lap.set(name, (lap.get(name) ?? 0) + step)
            if (before < length * SKIED_SHARE && before + step >= length * SKIED_SHARE) {
              const earlier = unlocked()
              addStoke(STOKE.newRun)
              exploreAreas(true)
              const newly = commit(earlier)
              message = { title: `Skied ${name}`, detail: `${skiedCount()}/${lengths.size} runs · +${STOKE.newRun} Stoke${newly.length ? ` · unlocked ${newly.join(', ')}` : ''}` }
            }
            emit({ type: 'metres', run: name, metres: step })
          }
          // Vertical pays Stoke and counts for the ticket; so does speed.
          const drop = lastY - skier.y
          if (drop > 0 && drop < 5) {
            addStoke(drop * STOKE.vertical)
            emit({ type: 'drop', metres: drop })
          }
          if (skier.grounded) emit({ type: 'speed', kmh: skier.speed * 3.6 })
          progress.totals.distance += step
          unsaved += step
        }
      }
      lastX = skier.x
      lastZ = skier.z
      lastY = skier.y
      for (const nugget of nuggets) {
        if (found.has(nugget.id)) continue
        if (Math.abs(nugget.x - skier.x) > NUGGET_RADIUS || Math.abs(nugget.z - skier.z) > NUGGET_RADIUS) continue
        if (Math.hypot(nugget.x - skier.x, nugget.z - skier.z) > NUGGET_RADIUS) continue
        if (Math.abs(surfaceHeight(nugget.x, nugget.z) + 0.9 - skier.y) > 3) continue
        const before = unlocked()
        found.add(nugget.id)
        progress.nuggets.push(nugget.id)
        nuggetsView.remove(nugget.id)
        addStoke(STOKE.nugget)
        const newly = commit(before)
        message = { title: 'Gold nugget!', detail: `${found.size}/${nuggets.length} found · +${STOKE.nugget} Stoke${newly.length ? ` · unlocked ${newly.join(', ')}` : ''}` }
        emit({ type: 'nugget', id: nugget.id })
      }
      // Coverage saves every 200 m skied, so a closed tab loses little.
      if (unsaved > 200) commit(unlocked())
      if (message) news.splice(queued, 0, message)
      return nextNews(dt)
    },

    /** Score a finished (or abandoned) challenge, save it and build the results card. */
    finish(session: Session, points: number, failed: string | null): ResultData & { unlockedNow: string[] } {
      const challenge = session.challenge
      if (challenge.kind === 'free') throw new Error('free skiing has no result')
      const before = unlocked()
      // Parks, mogul comps and aerials are judged on points (higher is better); the rest on time.
      const score = challenge.kind === 'park' || (challenge.kind === 'event' && ['moguls', 'aerials'].includes(challenge.course.def.format))
      const match = challenge.kind === 'event' && challenge.course.def.format === 'match' && challenge.firstRun !== undefined
      const combined = challenge.kind === 'event' && challenge.course.def.format === 'twoRun' && challenge.firstRun !== undefined
      const first = challenge.kind === 'event' ? challenge.firstRun ?? 0 : 0
      const value = score ? points : match ? matchDelta(first, session.total) : combined ? first + session.total : session.total
      const { stats } = session
      progress.totals.runs++
      progress.totals.vertical += stats.vertical
      progress.totals.topSpeed = Math.max(progress.totals.topSpeed, stats.topSpeed)
      let medal: Medal | null = null
      let best: { previous?: number; improved: boolean } = { previous: progress.bests[challenge.id], improved: false }
      const goalsDone: Goal[] = []
      if (!failed) {
        medal = challenge.targets ? (score ? medalForScore(value, challenge.targets) : medalForTime(value, challenge.targets)) : null
        const held = progress.medals[challenge.id]
        awardMedal(progress, challenge.id, medal)
        addStoke(medalStoke(held, medal))
        best = recordBest(progress, challenge.id, value, !score)
        // The card lists goals this finish completed, so they are not announced on the HUD too.
        goalsDone.push(...emit({ type: 'medal', id: challenge.id, medal: progress.medals[challenge.id] ?? null }, false), ...emit({ type: 'finish', id: challenge.id }, false))
      }
      const unlockedNow = commit(before)
      const lines: [string, string][] = [
        ['Top speed', `${Math.round(stats.topSpeed * 3.6)} km/h`],
        ['Distance', `${Math.round(stats.distance)} m`],
        ['Vertical', `${Math.round(stats.vertical)} m`],
      ]
      if (challenge.kind === 'slalom') {
        lines.unshift(['Gates', `${stats.gatesPassed}/${challenge.gates.length}${stats.penalty ? ` · +${stats.penalty} s` : ''}`])
        if (stats.penalty) lines.unshift(['Clock', formatTime(stats.time)])
      }
      if (challenge.kind === 'event') {
        const { def } = challenge.course
        const head: [string, string][] = []
        if (match || combined) head.push(['Run 1', formatTime(challenge.firstRun!)], ['Run 2', formatTime(session.total)])
        if (challenge.gates.length) head.push(['Gates', `${stats.gatesPassed}/${challenge.gates.length}`])
        stats.splits.forEach((time, i) => head.push([`Split ${i + 1}`, formatTime(time)]))
        if (challenge.course.trap && stats.trapSpeed > 0) {
          const kmh = Math.round(stats.trapSpeed * 3.6)
          const trapId = `${challenge.id}:trap`
          const trapBest = failed ? { previous: progress.bests[trapId], improved: false } : recordBest(progress, trapId, kmh, false)
          const note = trapBest.previous === undefined ? '' : trapBest.improved ? ' · best!' : ` · best ${trapBest.previous} km/h`
          head.push(['Speed trap', `${kmh} km/h${note}`])
          if (trapBest.improved) writeProgress(progress)
        }
        lines.unshift(...head)
        if (def.benchmark?.kmh) lines.push([def.benchmark.label, `${def.benchmark.kmh} km/h`])
        if (def.benchmark?.seconds) lines.push([def.benchmark.label, formatTime(def.benchmark.seconds)])
      }
      if (challenge.kind === 'park') lines.unshift(['Time', formatTime(stats.time)])
      else if (points > 0 && !score) lines.push(['Trick points', points.toLocaleString()])
      const title =
        challenge.kind === 'park'
          ? `${challenge.site.name} · ${challenge.parkMode ? 'park run' : 'score attack'}`
          : challenge.kind === 'slalom'
            ? `${challenge.run.name} slalom`
            : match
              ? `${challenge.run.name} · difference`
              : combined
                ? `${challenge.run.name} · combined`
                : challenge.run.name
      for (const goal of goalsDone) lines.push(['Goal done', `${goal.text} · +${goal.stoke}`])
      const rank = rankOf(progress.stoke ?? 0)
      const earned = this.lapStoke()
      lines.push(['Stoke', `${earned > 0 ? `+${earned.toLocaleString()} · ` : ''}${rank.rank.name}${rank.next ? ` · ${formatStoke(rank.next.at - (progress.stoke ?? 0))} to ${rank.next.name}` : ''}`])
      return {
        title,
        value,
        score,
        medal,
        targets: challenge.targets,
        previous: best.previous,
        improved: best.improved,
        failed: failed ?? undefined,
        lines: unlockedNow.length ? [...lines, ['Unlocked', unlockedNow.join(', ')]] : lines,
        unlockedNow,
      }
    },

    /** A new lap starts (a spawn or the top of a lift). */
    lapReset() {
      lap.clear()
      stokeMark = progress.stoke ?? 0
      lastY = NaN
    },
    /**
     * The run this lap was mostly on: the named run with the most metres, when
     * that is at least 150 m or 40 percent of the run. Null for a lap of traverses and trees.
     */
    lapRun(): string | null {
      let best: string | null = null
      let most = 0
      for (const [name, metres] of lap) if (metres > most) ((most = metres), (best = name))
      if (!best) return null
      return most >= Math.min(150, (lengths.get(best) ?? Infinity) * 0.4) ? best : null
    },

    /** Free-ski run to a lift: totals only. */
    freeRun(session: Session) {
      progress.totals.runs++
      progress.totals.vertical += session.stats.vertical
      progress.totals.topSpeed = Math.max(progress.totals.topSpeed, session.stats.topSpeed)
      commit(unlocked())
    },

    challengeData(start: (challenge: Challenge) => void): ChallengeData {
      const row = (challenge: Exclude<Challenge, { kind: 'free' }>, name: string, symbol: string, detail?: string): ChallengeRow => ({
        id: challenge.id,
        name,
        symbol,
        detail,
        targets: challenge.kind === 'park' ? challenge.targets : book.get(challenge.id),
        score: challenge.kind === 'park',
        start: () => start(challenge),
      })
      // Rows hold lazy challenges: book.ensure only runs when one is started.
      const lazy = (kind: 'time' | 'slalom', run: Run): ChallengeRow => {
        const id = `${kind}:${run.name}`
        const length = polylineLength(lineOf(run))
        return {
          id,
          name: kind === 'slalom' ? `${run.name} slalom` : run.name,
          symbol: symbolOf(run),
          detail: kind === 'slalom' ? `${gatesFor.get(run.name)?.length ?? 0} gates` : `${Math.round(length)} m`,
          targets: book.get(id),
          score: false,
          // Short pitches and the unnamed cuts sit under the main list.
          minor: kind === 'time' && (length < MINOR_LENGTH || /^(Unmapped|Unnamed)/.test(run.name)),
          start: () => start(kind === 'time' ? this.timed(run) : this.slalom(run)),
        }
      }
      const skied = new Set(skiedRuns(progress, lengths, SKIED_SHARE))
      const eventRows: ChallengeRow[] = events.map((course) => ({
        id: `event:${course.def.id}`,
        name: course.def.name,
        symbol: 'event',
        detail: course.def.where,
        story: course.def.story,
        rules: course.def.rules,
        targets: eventTargets(course, false),
        score: ['moguls', 'aerials'].includes(course.def.format),
        start: () => start(this.event(course)),
      }))
      const areas: AreaData[] = AREAS.map((area) => ({ ...area, rows: [], runs: [], explored: false, bonus: AREA_BONUS }))
      const areaFor = (line: Point2[], name = '') => areas.find((area) => area.id === areaOfLine(line, name))!
      // Each area lists its timed runs easiest first, then its slalom and parks.
      for (const run of timedRuns) areaFor(mainLine(run), run.name).rows.push(lazy('time', run))
      for (const run of slalomRuns) areaFor(mainLine(run), run.name).rows.push(lazy('slalom', run))
      for (const site of parkSites) {
        const layout = LAYOUTS.find((l) => l.id === site.layout)?.label ?? site.layout
        // A park in its own layout is named once.
        areaFor(site.line).rows.push(row(this.park(site) as Exclude<Challenge, { kind: 'free' }>, site.name, 'park', site.name.startsWith(layout) ? 'park' : layout))
      }
      for (const run of runs) {
        if (lengths.has(run.name)) areas.find((area) => area.id === areaOfRun.get(run.name))!.runs.push({ name: run.name, symbol: symbolOf(run), skied: skied.has(run.name) })
      }
      for (const area of areas) {
        area.rows.sort((a, b) => Number(a.minor ?? false) - Number(b.minor ?? false))
        area.explored = area.runs.length > 0 && area.runs.every((run) => run.skied)
      }
      return {
        summary: this.summary(),
        ticket: this.ticket(),
        events: eventRows,
        areas: areas.filter((area) => area.rows.length || area.runs.length),
        nuggetsLeft: nuggetHints(nuggets, found, nuggetNear),
        unlocked: unlocked(),
      }
    },
  }
}

export type Goals = ReturnType<typeof createGoals>
