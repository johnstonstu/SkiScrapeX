import { describe, expect, it } from 'vitest'
import { addToBoard, BOARD_SIZE, type BoardEntry } from '../src/app/parkBoard'
import { trickHighlights, type TrickHighlight } from '../src/app/tricks'
import { apexParkSites, parkFinishLine, parkRideLine, placeFeatures, PARK_RUNOUT } from '../src/world/park'
import { polylineLength } from '../src/world/resort'
import { progressAlong } from '../src/world/challenges'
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
  const sites = apexParkSites(world.resort.parks, world.resort.runs, heightAt)

  it('ends a park run a little past the last feature on Claim Jumper and Prospector', () => {
    for (const name of ['Claim Jumper', 'Prospector']) {
      const site = sites.find((s) => s.name === name)!
      const features = placeFeatures(site, site.layout, heightAt)
      const line = parkFinishLine(site, features)
      const ride = parkRideLine(site)
      expect(line[0]).toEqual(ride[0])
      const length = polylineLength(line)
      expect(length).toBeLessThanOrEqual(polylineLength(ride))
      // Claim Jumper's run-out is long: its run now stops well before the bottom.
      if (name === 'Claim Jumper') expect(length).toBeLessThan(polylineLength(ride) - 15)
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
  })
})
