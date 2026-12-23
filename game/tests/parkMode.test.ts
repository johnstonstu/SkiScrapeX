import { describe, expect, it } from 'vitest'
import { addToBoard, BOARD_SIZE, type BoardEntry } from '../src/app/parkBoard'
import { trickHighlights, type TrickHighlight } from '../src/app/tricks'
import { createSession } from '../src/app/session'
import type { SkiState } from '../src/sim'
import { apexParkSites, FINISH_BOARD, parkFinishLine, parkFinishNames, parksBeside, parkFinishSpot, parkRideLine, placeFeatures, PARK_FINISH_SLACK, PARK_RUNOUT, trimFinish } from '../src/world/park'
import { pointAlong, polylineLength } from '../src/world/resort'
import { progressAlong } from '../src/world/challenges'
import { parkTipsHtml } from '../src/ui/parkMode'
import { loadApexWorld } from './apexWorld'

const entry = (score: number, at = score): BoardEntry => ({ score, at, gear: 'skis' })

describe('Park mode leaderboard', () => {
  it('keeps runs best first and says where a new one lands', () => {
    let board: BoardEntry[] = []
    for (const score of [500, 1500, 1000]) board = addToBoard(board, entry(score)).board
    expect(board.map((e) => e.score)).toEqual([1500, 1000, 500])
    const { board: next, rank } = addToBoard(board, entry(1200, 9))
    expect(rank).toBe(2)
    expect(next.map((e) => e.score)).toEqual([1500, 1200, 1000, 500])
  })

  it('puts a tie below the run that set it first', () => {
    const { board, rank } = addToBoard([entry(1000, 1)], entry(1000, 2))
    expect(rank).toBe(2)
    expect(board.map((e) => e.at)).toEqual([1, 2])
  })

  it('holds ten runs and leaves a run off a full board below the tenth', () => {
    let board: BoardEntry[] = []
    for (let i = 1; i <= BOARD_SIZE; i++) board = addToBoard(board, entry(i * 100)).board
    expect(board).toHaveLength(BOARD_SIZE)
    const low = addToBoard(board, entry(50))
    expect(low.rank).toBeNull()
    expect(low.board).toHaveLength(BOARD_SIZE)
    const high = addToBoard(board, entry(5000))
    expect(high.rank).toBe(1)
    expect(high.board.at(-1)!.score).toBe(200)
  })
})

describe('Park mode highlights', () => {
  const trick = (name: string, points: number): TrickHighlight => ({ name, points, grade: 'clean', sweet: false, multiplier: 1 })
  it('picks the best three tricks, one of each name', () => {
    const picked = trickHighlights([trick('Backflip', 800), trick('Boardslide', 300), trick('Backflip', 400), trick('Double cork 1080', 2400), trick('Mute 360', 600)])
    expect(picked.map((t) => t.name)).toEqual(['Double cork 1080', 'Backflip', 'Mute 360'])
    expect(picked[1].points).toBe(800)
  })
})

describe('Park mode finish', () => {
  const world = loadApexWorld()
  const heightAt = world.grid.heightAt
  const sites = apexParkSites(world.resort.parks, world.resort.runs, heightAt, world.resort.lifts)

  it('ends a park run a little past the last feature on Claim Jumper and Prospector', () => {
    for (const name of ['Claim Jumper', 'Prospector']) {
      const site = sites.find((s) => s.name === name)!
      const features = placeFeatures(site, site.layout, heightAt)
      const line = parkFinishLine(site, features)
      const ride = parkRideLine(site)
      expect(line[0]).toEqual(ride[0])
      const length = polylineLength(line)
      expect(length).toBeLessThanOrEqual(polylineLength(ride))
      // (Claim Jumper's three fitted tables now use nearly the whole line: its run ends at the bottom, about 30 m past the last landing.)
      // The session finishes 10 m short of the line's end: that is 10 to 40 m past the last landing.
      let lastEnd = 0
      for (const f of features) lastEnd = Math.max(lastEnd, progressAlong(f.x, f.z, ride).s + f.footprint)
      const finish = length - 10
      expect(finish - lastEnd).toBeGreaterThan(10)
      expect(finish - lastEnd).toBeLessThan(PARK_RUNOUT + 15)
    }
  })

  it('keeps the whole line when the park has nothing placed', () => {
    const site = sites[0]
    expect(parkFinishLine(site, [])).toEqual(parkRideLine(site))
    expect(parkFinishSpot(site, [])).toBeNull()
  })

  it('paints the finish line where the run ends, across every lane', () => {
    for (const site of sites) {
      const features = placeFeatures(site, site.layout, heightAt)
      const line = parkFinishLine(site, features)
      const spot = parkFinishSpot(site, features)!
      expect(spot, site.name).not.toBeNull()
      // On the line, `PARK_FINISH_SLACK` short of its end, and below every feature.
      const at = progressAlong(spot.x, spot.z, line)
      expect(at.s).toBeCloseTo(polylineLength(line) - PARK_FINISH_SLACK, 1)
      expect(at.off).toBeLessThan(0.1)
      for (const f of features) {
        const end = progressAlong(f.x + f.dirX * f.footprint, f.z + f.dirZ * f.footprint, line)
        expect(end.s, `${site.name} ${f.spec.kind}`).toBeLessThan(at.s)
        // Wide enough to cross below each feature's lane.
        const across = -(f.x - spot.x) * spot.dirZ + (f.z - spot.z) * spot.dirX
        expect(across).toBeGreaterThan(spot.left)
        expect(across).toBeLessThan(spot.right)
      }
      expect(spot.right - spot.left).toBeGreaterThanOrEqual(16)
      // The run ends as the rider crosses it, in the middle and out at either end: not before, and within a stride after.
      for (const across of [0, spot.left + 1, spot.right - 1]) {
        const session = createSession({ kind: 'park', id: `park:${site.name}`, site, layout: site.layout, line, targets: { gold: 3, silver: 2, bronze: 1 } })
        const skier = { x: line[0][0], y: 0, z: line[0][1], speed: 15 } as unknown as SkiState
        let finishedAt = NaN
        for (let along = -polylineLength(line) + PARK_FINISH_SLACK + 1; along <= 3 && Number.isNaN(finishedAt); along += 0.25) {
          // Down the line itself until the last stretch, then straight at the finish, `across` metres off its middle.
          const near = along > -30
          const [lx, lz] = pointAlong(line, polylineLength(line) - PARK_FINISH_SLACK + Math.min(along, -30))
          skier.x = near ? spot.x + spot.dirX * along - spot.dirZ * across : lx
          skier.z = near ? spot.z + spot.dirZ * along + spot.dirX * across : lz
          if (session.step(skier, 1 / 60).some((event) => event.type === 'finish')) finishedAt = along
        }
        expect(finishedAt, `${site.name} at ${across.toFixed(0)} m across`).toBeGreaterThan(0)
        expect(finishedAt, `${site.name} at ${across.toFixed(0)} m across`).toBeLessThan(1.5)
      }
    }
  })

  it('shows the finish lines a park run can end on: its own and the park beside it', () => {
    const names = (name: string) => parkFinishNames(sites.find((s) => s.name === name)!, sites)
    expect(names('Prospector')).toEqual(['Prospector', 'Claim Jumper'])
    expect(names('Claim Jumper')).toEqual(['Claim Jumper', 'Prospector'])
    // Every park that hands a run its neighbour's finish (app/goals.ts `park`) shows that finish, and no other.
    for (const site of sites) {
      const beside = sites.filter((other) => other !== site && parksBeside(site, other)).map((other) => other.name)
      expect(parkFinishNames(site, sites)).toEqual([site.name, ...beside])
    }
  })

  it("keeps a Prospector run going on Claim Jumper's jumps and ends it at Claim Jumper's finish (Stu, 2026-12-06)", () => {
    const prospector = sites.find((s) => s.name === 'Prospector')!
    const claim = sites.find((s) => s.name === 'Claim Jumper')!
    expect(parksBeside(prospector, claim)).toBe(true)
    const own = parkFinishLine(prospector, placeFeatures(prospector, prospector.layout, heightAt))
    const next = parkFinishLine(claim, placeFeatures(claim, claim.layout, heightAt))
    const challenge = { kind: 'park', id: 'park:Prospector', site: prospector, layout: prospector.layout, line: own, targets: { gold: 3, silver: 2, bronze: 1 } } as const
    // Down Prospector's line to half way, across to Claim Jumper's left lane (23 m off its axis), then down that lane.
    const ride = (session: ReturnType<typeof createSession>, laneOff: number) => {
      const skier = { x: 0, y: 0, z: 0, speed: 15 } as unknown as SkiState
      const half = polylineLength(own) / 2
      const total = polylineLength(next)
      for (let s = 0; s <= half; s += 0.5) {
        ;[skier.x, skier.z] = pointAlong(own, s)
        const events = session.step(skier, 1 / 60)
        if (events.length) return { s, on: 'prospector', events: events.map((e) => e.type) }
      }
      for (let s = progressAlong(skier.x, skier.z, next).s; s <= total + 5; s += 0.5) {
        const [x, z] = pointAlong(next, s)
        const [ax, az] = pointAlong(next, s + 1)
        const n = Math.hypot(ax - x, az - z) || 1
        // Left of travel is (dirZ, -dirX).
        skier.x = x + ((az - z) / n) * laneOff
        skier.z = z - ((ax - x) / n) * laneOff
        const events = session.step(skier, 1 / 60)
        if (events.length) return { s, on: 'claim', events: events.map((e) => e.type), total }
      }
      return null
    }
    // Without the neighbour (live 0.9.85): Prospector's finish ends the run while the rider is in Claim Jumper's lanes.
    const before = ride(createSession(challenge), 23)
    expect(before?.on).toBe('claim')
    expect(before!.s).toBeLessThan(polylineLength(next) - 40)
    // With it: the run carries on down Claim Jumper and finishes on Claim Jumper's line.
    const after = ride(createSession({ ...challenge, neighbours: [next] }), 23)
    expect(after?.events).toEqual(['finish'])
    expect(after!.s).toBeGreaterThan(polylineLength(next) - PARK_FINISH_SLACK - 1)
    // And on Claim Jumper's main line, 54 m from Prospector, it is not off course.
    const main = ride(createSession({ ...challenge, neighbours: [next] }), 0)
    expect(main?.events).toEqual(['finish'])
  })
})

describe('Park finish line in the trees', () => {
  const finish = { x: 100, z: 100, dirX: 0, dirZ: 1, left: -30, right: 40 }
  it('stops each end short of the forest and keeps the middle', () => {
    // dir is +z, so across runs toward -x: trees stand left of across -22 and right of across 31.
    const trimmed = trimFinish(finish, (x, _z, room) => 100 - x < -22 + room || 100 - x > 31 - room)
    expect(trimmed.left).toBeGreaterThanOrEqual(-22 + FINISH_BOARD.room + FINISH_BOARD.outside)
    expect(trimmed.left).toBeLessThan(-22 + FINISH_BOARD.room + FINISH_BOARD.outside + 1.01)
    expect(trimmed.right).toBeLessThanOrEqual(31 - FINISH_BOARD.room - FINISH_BOARD.outside)
    expect(trimmed.right).toBeGreaterThan(31 - FINISH_BOARD.room - FINISH_BOARD.outside - 1.01)
    expect(trimFinish(finish, () => false)).toEqual(finish)
    const walled = trimFinish(finish, () => true)
    expect([walled.left, walled.right]).toEqual([-10, 10])
  })
})

describe('Park mode get-ready screen', () => {
  it('lists the park tricks with a key, a controller button and a touch control for each', () => {
    const html = parkTipsHtml()
    const rows = html.split('<li>').slice(1)
    expect(rows.length).toBeGreaterThanOrEqual(4)
    for (const row of rows) {
      expect(row).toContain('class="for-keys"')
      expect(row).toMatch(/class="for-pad" data-btn="\w+"/)
      expect(row).toContain('class="for-touch"')
      expect(row).toMatch(/<strong>[^<]+<\/strong>/)
    }
    expect(html).not.toContain('Steer + body')
  })

  it('says so on a controller when steer + body controls are on', () => {
    expect(parkTipsHtml(true)).toContain('<p class="dropin-note for-pad">Steer + body controls are on')
  })
})
