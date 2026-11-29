import { describe, it } from 'vitest'
import { appendFileSync, writeFileSync } from 'node:fs'
import { FIXED_DT, createSkiState, stepSkier } from '../src/sim'
import { AIR_MOVES, airMove, createAirLine, holdSpeed } from '../src/tools/labAir'

/** The rider lab's long-air line, flown by its own script: air time, landing and trick for each move. Output in /tmp/labair.txt. */
const OUT = process.env.LABAIR_OUT ?? '/tmp/labair.txt'
describe('lab long-air line', () => {
  it('prints', () => {
    writeFileSync(OUT, '')
    const line = createAirLine()
    for (const move of AIR_MOVES) {
      const s = createSkiState({ x: 2000, z: 100, heading: 0 })
      s.y = line.sampleTerrain(2000, 100)!.height
      let air = -1, seq = 0, lipSpeed = 0
      for (let t = 0; t < 40; t += FIXED_DT) {
        const flying = !s.grounded && !s.rail
        if (flying) air = air < 0 ? 0 : air + FIXED_DT
        else { air = -1; lipSpeed = s.speed }
        const input = airMove(move, line.toLip(s.z), s.speed, air)
        stepSkier(s, input, line.sampleTerrain, FIXED_DT, {})
        holdSpeed(s, 17, FIXED_DT)
        if (s.trick && s.trick.seq !== seq) {
          seq = s.trick.seq
          appendFileSync(OUT, `${move.padEnd(9)} lip ${(lipSpeed * 3.6).toFixed(0)} km/h  air ${s.trick.airTime.toFixed(2)} s  ${s.trick.name.padEnd(28)} ${s.trick.grade.padEnd(8)} efh ${s.trick.efh.toFixed(1)} m  ${s.trick.points}\n`)
          if (seq >= 2) break
        }
      }
    }
  })
})
