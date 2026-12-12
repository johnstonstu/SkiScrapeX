import { describe, expect, it } from 'vitest'
import { RANKS, STOKE, backfillStoke, medalStoke, rankOf } from '../src/app/stoke'
import { TICKET_SIZE, applyEvent, dayIndex, dayOf, dealDaily, emptyTicket, fillTicket, goalShare, makeGoal, nextGoal, ticketEvent, type DealContext, type Goal } from '../src/app/ticket'
import { UNLOCKS, emptyProgress, unlockedIds } from '../src/app/progress'
import { KITS, REWARD_COLOURS } from '../src/ui/riderPanel'
import { ticketHtml } from '../src/ui/goalsPanels'

/** A repeatable random stream. */
function seeded(seed = 7) {
  let state = (seed * 48271 + 11) % 2147483647
  return () => ((state = (state * 16807) % 2147483647) / 2147483647)
}

const ctx = (over: Partial<DealContext> = {}): DealContext => ({
  rank: 0,
  runs: [
    { name: 'Juniper', length: 923, difficulty: 'intermediate', skied: false },
    { name: 'Gunbarrel', length: 499, difficulty: 'expert', skied: false },
    { name: 'Unnamed cut L6', length: 388, difficulty: 'easy', skied: false },
    { name: 'Easy Out', length: 298, difficulty: 'easy', skied: true },
  ],
  challenges: [
    { id: 'event:apex-slalom', name: 'Apex Slalom', medal: null },
    { id: 'time:Juniper', name: 'Juniper timed run', medal: 'bronze' },
  ],
  nuggets: [{ id: 'n3', near: 'Juniper' }],
  parks: true,
  ...over,
})

const goal = (spec: Goal['spec']): Goal => ({ key: 'g', spec, text: '', stoke: 100, amount: 0 })

describe('Stoke and ranks', () => {
  it('ranks climb with Stoke and the bar fills toward the next', () => {
    expect(rankOf(0)).toMatchObject({ index: 0, share: 0 })
    expect(rankOf(RANKS[1].at).index).toBe(1)
    expect(rankOf((RANKS[1].at + RANKS[2].at) / 2).share).toBeCloseTo(0.5)
    expect(rankOf(1e9)).toMatchObject({ index: RANKS.length - 1, next: null, share: 1 })
    for (let i = 1; i < RANKS.length; i++) expect(RANKS[i].at).toBeGreaterThan(RANKS[i - 1].at)
  })

  it('a medal pays once, and only the difference on an upgrade', () => {
    expect(medalStoke(null, 'bronze')).toBe(STOKE.medal.bronze)
    expect(medalStoke('bronze', 'gold')).toBe(STOKE.medal.gold - STOKE.medal.bronze)
    expect(medalStoke('gold', 'silver')).toBe(0)
    expect(medalStoke('silver', null)).toBe(0)
  })

  it('an older save is paid for what it already holds', () => {
    const save = { ...emptyProgress(), medals: { a: 'gold', b: 'bronze' } as const, nuggets: ['n1'], totals: { runs: 9, distance: 0, vertical: 4000, topSpeed: 0 } }
    expect(backfillStoke(save, 10)).toBe(500 + 100 + 10 * STOKE.newRun + STOKE.nugget + 400)
  })

  it('every rank above Greenhorn unlocks one reward, and each reward has something to show for it', () => {
    for (let index = 1; index < RANKS.length; index++) {
      const below = unlockedIds({ ...emptyProgress(), stoke: RANKS[index].at - 1 }, 0)
      const at = unlockedIds({ ...emptyProgress(), stoke: RANKS[index].at }, 0)
      expect(at.size - below.size, RANKS[index].name).toBe(1)
    }
    const shown = new Set([...KITS.map((kit) => kit.unlock), ...REWARD_COLOURS.map((c) => c.unlock), 'model:straight', 'graphic:topo', 'graphic:nugget'])
    for (const unlock of UNLOCKS) expect(shown.has(unlock.id), unlock.id).toBe(true)
  })
})

describe('ticket goals', () => {
  it('a run goal counts metres on that run only', () => {
    const g = goal({ kind: 'run', run: 'Juniper', metres: 400 })
    expect(applyEvent(g, { type: 'metres', run: 'Gunbarrel', metres: 500 })).toBe(false)
    expect(applyEvent(g, { type: 'metres', run: 'Juniper', metres: 399 })).toBe(false)
    expect(goalShare(g)).toBeCloseTo(399 / 400)
    expect(applyEvent(g, { type: 'metres', run: 'Juniper', metres: 5 })).toBe(true)
    // Done is done: nothing completes it twice.
    expect(applyEvent(g, { type: 'metres', run: 'Juniper', metres: 5 })).toBe(false)
  })

  it('speed and combo goals keep the best so far', () => {
    const speed = goal({ kind: 'speed', kmh: 90 })
    applyEvent(speed, { type: 'speed', kmh: 70 })
    applyEvent(speed, { type: 'speed', kmh: 40 })
    expect(speed.amount).toBe(70)
    expect(applyEvent(speed, { type: 'speed', kmh: 96 })).toBe(true)
    const combo = goal({ kind: 'combo', points: 3000 })
    expect(applyEvent(combo, { type: 'bank', points: 2999 })).toBe(false)
    expect(applyEvent(combo, { type: 'bank', points: 3200 })).toBe(true)
  })

  it('a wipeout restarts the vertical count', () => {
    const g = goal({ kind: 'vertical', metres: 500 })
    applyEvent(g, { type: 'drop', metres: 450 })
    applyEvent(g, { type: 'crash' })
    expect(g.amount).toBe(0)
    applyEvent(g, { type: 'drop', metres: 450 })
    expect(applyEvent(g, { type: 'drop', metres: 60 })).toBe(true)
  })

  it('trick goals read the landed trick', () => {
    const air = { type: 'trick', kind: 'air', spinDeg: 0, flips: 0, grade: 'clean' } as const
    expect(applyEvent(goal({ kind: 'trick', what: 'spin' }), { ...air, spinDeg: 180 })).toBe(false)
    expect(applyEvent(goal({ kind: 'trick', what: 'spin' }), { ...air, spinDeg: -360 })).toBe(true)
    expect(applyEvent(goal({ kind: 'trick', what: 'spin' }), { ...air, spinDeg: 360, grade: 'crash' })).toBe(false)
    expect(applyEvent(goal({ kind: 'trick', what: 'flip' }), { ...air, flips: -1 })).toBe(true)
    expect(applyEvent(goal({ kind: 'trick', what: 'perfect' }), { ...air, grade: 'perfect' })).toBe(true)
    expect(applyEvent(goal({ kind: 'trick', what: 'rail' }), air)).toBe(false)
    expect(applyEvent(goal({ kind: 'trick', what: 'rail' }), { ...air, kind: 'rail' })).toBe(true)
  })

  it('a medal goal takes that medal or better on its challenge', () => {
    const g = goal({ kind: 'medal', id: 'time:Juniper', medal: 'silver' })
    expect(applyEvent(g, { type: 'medal', id: 'time:Juniper', medal: 'bronze' })).toBe(false)
    expect(applyEvent(g, { type: 'medal', id: 'time:Maverick', medal: 'gold' })).toBe(false)
    expect(applyEvent(g, { type: 'medal', id: 'time:Juniper', medal: 'gold' })).toBe(true)
  })
})

describe('dealing the ticket', () => {
  it('holds three goals of different kinds, and the first one of a new save is a run', () => {
    for (let seed = 1; seed < 40; seed++) {
      const state = emptyTicket()
      fillTicket(state, ctx(), seeded(seed))
      expect(state.goals).toHaveLength(TICKET_SIZE)
      expect(new Set(state.goals.map((g) => g.spec.kind)).size).toBe(TICKET_SIZE)
      expect(new Set(state.goals.map((g) => g.key)).size).toBe(TICKET_SIZE)
      expect(state.goals[0].spec.kind).toBe('run')
    }
  })

  it('sends a new rider to named greens and blues not skied yet', () => {
    for (let seed = 1; seed < 30; seed++) {
      const run = makeGoal('run', ctx(), seeded(seed))!
      expect(run.text).toBe('Ski Juniper')
      expect(run.spec).toMatchObject({ metres: 462 })
    }
    // From Ripper up the whole mountain is fair game.
    const names = new Set(Array.from({ length: 30 }, (_, i) => makeGoal('run', ctx({ rank: 3 }), seeded(i + 1))!.text))
    expect(names).toContain('Ski Gunbarrel')
  })

  it('asks for the next medal up and scales targets with rank', () => {
    const medal = makeGoal('medal', ctx({ challenges: [{ id: 'time:Juniper', name: 'Juniper timed run', medal: 'bronze' }] }), seeded())!
    expect(medal.text).toBe('Win silver or better: Juniper timed run')
    expect(makeGoal('medal', ctx({ challenges: [{ id: 'x', name: 'X', medal: 'gold' }] }), seeded())).toBeNull()
    expect((makeGoal('speed', ctx({ rank: 5 }), seeded())!.spec as { kmh: number }).kmh).toBeGreaterThan((makeGoal('speed', ctx(), seeded())!.spec as { kmh: number }).kmh)
    expect(makeGoal('combo', ctx({ parks: false }), seeded())).toBeNull()
    expect(makeGoal('nugget', ctx(), seeded())).toBeNull()
    expect(makeGoal('nugget', ctx({ rank: 1 }), seeded())!.text).toBe('Find the gold nugget beside Juniper')
  })

  it('a finished goal leaves the ticket and the next fill replaces it', () => {
    const state = emptyTicket()
    const random = seeded(3)
    fillTicket(state, ctx(), random)
    const done = ticketEvent(state, { type: 'metres', run: 'Juniper', metres: 2000 })
    expect(done.map((g) => g.spec.kind)).toEqual(['run'])
    expect(state.goals).toHaveLength(TICKET_SIZE - 1)
    fillTicket(state, ctx(), random)
    expect(state.goals).toHaveLength(TICKET_SIZE)
  })

  it('deals one Run of the Day per date, the same run all day', () => {
    const timed = [{ id: 'time:Juniper', name: 'Juniper' }, { id: 'time:Maverick', name: 'Maverick' }, { id: 'time:Old Mill', name: 'Old Mill' }]
    const state = emptyTicket()
    dealDaily(state, '2026-11-28', timed)
    const first = state.daily!
    expect(first.text).toMatch(/^Run of the Day: /)
    // Finished: gone until tomorrow.
    expect(ticketEvent(state, { type: 'finish', id: (first.spec as { id: string }).id })).toEqual([first])
    dealDaily(state, '2026-11-28', timed)
    expect(state.daily).toBeNull()
    dealDaily(state, '2026-11-29', timed)
    expect(state.daily).not.toBeNull()
    expect(dayIndex('2026-11-28', 3)).toBe(dayIndex('2026-11-28', 3))
    expect(dayOf(new Date(2026, 10, 28, 23, 59))).toBe('2026-11-28')
    // The days of a month do not all land on one run.
    expect(new Set(Array.from({ length: 30 }, (_, d) => dayIndex(`2026-11-${d + 1}`, 3))).size).toBe(3)
  })
})

describe('nextGoal (what to try on the next lap)', () => {
  const at = (key: string, amount: number, spec: Goal['spec'] = { kind: 'vertical', metres: 1000 }): Goal => ({ key, spec, text: key, stoke: 100, amount })

  it('suggests the ticket goal closest to done, the first dealt on a tie', () => {
    expect(nextGoal({ goals: [at('a', 100), at('b', 600), at('c', 300)], daily: null })?.key).toBe('b')
    expect(nextGoal({ goals: [at('a', 0), at('b', 0)], daily: null })?.key).toBe('a')
  })

  it('falls back to the Run of the Day, and to nothing when all is done', () => {
    const daily = at('daily', 0, { kind: 'finish', id: 'time:Juniper' })
    expect(nextGoal({ goals: [], daily })?.key).toBe('daily')
    expect(nextGoal({ goals: [at('done', 1000)], daily: null })).toBeNull()
  })
})

describe('day ticket picks', () => {
  const goal = (key: string, text: string): Goal => ({ key, spec: { kind: 'speed', kmh: 80 }, text, stoke: 100, amount: 0 })
  const ticket = { goals: [goal('g1', 'Win bronze or better: Apex Slalom'), goal('g2', 'Hit 80 km/h')], daily: goal('d1', 'Run of the Day: Juniper') }

  it('makes a goal with somewhere to go a button with a confirm, and leaves the rest as plain rows', () => {
    const html = ticketHtml(ticket, 0, new Map([['g1', { ask: 'Start Apex Slalom?', go: () => {} }], ['d1', { ask: 'Start Juniper timed run?', go: () => {} }]]))
    expect(html.match(/class="goal-pick"/g)).toHaveLength(2)
    expect(html).toContain('data-goal="g1" aria-expanded="false"')
    expect(html).toContain('<div class="goal-confirm" hidden><span>Start Apex Slalom?</span>')
    expect(html).toContain('<li class="can-go daily"><button type="button" class="goal-pick" data-goal="d1"')
    // The speed goal is done anywhere: no button, no confirm.
    expect(html).toContain('<li class=""><span class="goal-text">Hit 80 km/h</span>')
    expect(html.match(/goal-yes/g)).toHaveLength(2)
  })

  it('draws no buttons when nothing can be gone to', () => {
    expect(ticketHtml(ticket, 0)).not.toContain('<button')
  })
})

describe('a new rider gets goals they can reach (1.0 fun review, 2026-12-08)', () => {
  it('the first run goal of a new save is a run by the chair they arrive on', () => {
    const runs = [
      { name: 'Motherlode', length: 700, difficulty: 'easy', skied: false },
      { name: 'Juniper', length: 923, difficulty: 'intermediate', skied: false },
      { name: 'Ridge Run', length: 800, difficulty: 'easy', skied: false },
    ]
    for (let seed = 1; seed < 30; seed++) {
      const goal = makeGoal('run', ctx({ runs, home: new Set(['Juniper']), first: true }), seeded(seed))!
      expect(goal.text).toBe('Ski Juniper')
    }
    // Later goals roam the whole mountain again.
    const later = new Set<string>()
    for (let seed = 1; seed < 30; seed++) later.add(makeGoal('run', ctx({ runs, home: new Set(['Juniper']) }), seeded(seed))!.text)
    expect(later.size).toBeGreaterThan(1)
    // No fitting run by the chair: any fresh run.
    expect(makeGoal('run', ctx({ runs, home: new Set(['Gunbarrel']), first: true }), seeded(3))).not.toBeNull()
  })

  it('a Greenhorn is not sent for a medal on an Apex event or a black run', () => {
    const challenges = [
      { id: 'event:apex-downhill', name: 'Apex Downhill', medal: null },
      { id: 'time:Gunbarrel', name: 'Gunbarrel timed run', medal: null, difficulty: 'expert' },
      { id: 'time:Juniper', name: 'Juniper timed run', medal: null, difficulty: 'intermediate' },
      { id: 'park:Claim Jumper:park', name: 'Claim Jumper park', medal: null },
    ]
    const dealt = (rank: number) => {
      const ids = new Set<string>()
      for (let seed = 1; seed < 60; seed++) {
        const goal = makeGoal('medal', ctx({ rank, challenges }), seeded(seed))!
        if (goal.spec.kind === 'medal') ids.add(goal.spec.id)
      }
      return ids
    }
    expect([...dealt(0)].sort()).toEqual(['park:Claim Jumper:park', 'time:Juniper'])
    expect(dealt(1).has('event:apex-downhill')).toBe(true)
    expect(dealt(3).has('time:Gunbarrel')).toBe(true)
  })
})
