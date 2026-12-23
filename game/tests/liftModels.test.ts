import { describe, expect, it } from 'vitest'
import * as qd from '../src/render/models/quickdraw'
import * as st from '../src/render/models/stocks'
import * as tb from '../src/render/models/tbar'

/**
 * The lift view hangs chairs from the rope, stands towers under it and seats
 * riders on the benches, so the models must keep the same anchors: a chair's
 * grip at the origin with the seat 2.3 m below, towers carrying the rope at
 * 11 m (chairs) or 7 m (T-bar) with wheels 2.6 m either side.
 */
const measure = (geometry: import('three').BufferGeometry) => {
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  return { min, max, triangles: geometry.attributes.position.count / 3 }
}

describe('lift models built in code', () => {
  it('hangs every chair from its grip with the seat at the riders\' height', () => {
    for (const build of [qd.quickdrawChair, qd.distantChair, st.stocksChair, st.distantStocksChair]) {
      const { min, max } = measure(build())
      expect(max.y, build.name).toBeLessThan(0.2)
      expect(min.y, build.name).toBeLessThan(-2.3)
      expect(min.y, build.name).toBeGreaterThan(-2.9)
    }
    expect(measure(qd.quickdrawChair()).max.x).toBeGreaterThan(1)
    expect(measure(st.stocksChair()).max.x).toBeLessThan(0.95)
  })

  it('carries the rope at tower height with wheels either side', () => {
    for (const [build, height] of [[qd.quickdrawTower, 11], [qd.distantTower, 11], [st.stocksTower, 11], [st.distantStocksTower, 11], [tb.tbarTower, 7], [tb.distantTbarTower, 7]] as const) {
      const { min, max } = measure(build())
      expect(min.y, build.name).toBeLessThan(0)
      expect(max.y, build.name).toBeGreaterThan(height - 0.05)
      expect(max.y, build.name).toBeLessThan(height + 2)
      expect(Math.min(max.x, -min.x), build.name).toBeGreaterThan(2.6)
    }
  })

  it('keeps the far pieces light: up to 138 chairs a lift are drawn every frame', () => {
    for (const build of [qd.distantChair, st.distantStocksChair, qd.distantTower, st.distantStocksTower, tb.distantTbarTower]) expect(measure(build()).triangles, build.name).toBeLessThan(220)
    const { box, tee } = tb.distantHanger()
    expect(measure(box).triangles + measure(tee).triangles).toBeLessThan(40)
  })

  it('stands every station on the snow', () => {
    for (const build of [st.stocksTerminal, tb.tbarTerminal]) for (const end of ['bottom', 'top'] as const) {
      const { min, max, triangles } = measure(build(end))
      expect(min.y).toBeLessThan(-0.2)
      expect(max.y).toBeGreaterThan(4.5)
      expect(triangles).toBeLessThan(12000)
    }
  })
})
