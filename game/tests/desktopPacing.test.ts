import type { WebGLRenderer } from 'three'
import { expect, it, vi } from 'vitest'
import { createPerfProbe } from '../src/app/perf'
import { landingPulse, landingWeight } from '../src/player/landingMotion'
import { snowPatchGeometry } from '../src/render/terrain/snowPatchView'
import { createTerrainLod } from '../src/render/terrain/terrainLod'

it.each([[12, 0.1], [8, 0.12]])('keeps the visible snow disc at radius %i through grid snaps', (radius, spacing) => {
  const geometry = snowPatchGeometry(radius, spacing)
  const cells = Math.ceil(2 * radius / spacing)
  const indices = geometry.index!.array
  expect(indices.length).toBeLessThan(cells * cells * 6 * 0.85)
  const kept = new Set<number>()
  for (let i = 0; i < indices.length; i += 6) kept.add(indices[i])
  for (const dx of [0, 0.5, 0.999]) for (const dz of [0, 0.5, 0.999]) {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.003) {
      const col = Math.floor((radius + (radius - spacing) * Math.cos(angle)) / spacing + dx)
      const row = Math.floor((radius + (radius - spacing) * Math.sin(angle)) / spacing + dz)
      if (!kept.has(row * (cells + 1) + col)) throw new Error(`Missing snow at ${col},${row}`)
    }
  }
  geometry.dispose()
})

it('streams the same triangles as full terrain rebuilds on a return trip', () => {
  const grid = { columns: 641, rows: 529, step: 5 }
  const lod = createTerrainLod(grid)
  const reference = createTerrainLod(grid)
  const strides = new Uint8Array(lod.tiles.length)
  const gpu = new Uint32Array(lod.maxIndices)
  const staging = new Uint32Array(lod.maxIndices)
  const full = new Uint32Array(lod.maxIndices)
  let uploaded = 0, rebuilt = 0
  for (const x of [800, 810, 840, 900, 1220, 1600, 2950, 1600, 840, 800]) {
    lod.strides(x, 1350, strides)
    const size = reference.fill(strides, full)
    const count = lod.stream(strides, staging, (start, length) => {
      gpu.set(staging.subarray(start, start + length), start)
      uploaded += length
    })
    rebuilt += size
    expect(count).toBe(size)
    expect(gpu.subarray(0, size).every((v, i) => full[i] === v)).toBe(true)
    lod.stream(strides, staging, () => { throw new Error('Redundant upload while stationary') })
  }
  expect(uploaded).toBeLessThan(rebuilt)
})

it('keeps short stalls in the frame report until the rolling window expires', () => {
  const target = {} as { __perf: { frames: Record<string, number> } }
  vi.stubGlobal('window', target)
  try {
    const probe = createPerfProbe(true)
    const renderer = { info: { render: {}, memory: {} } } as WebGLRenderer
    for (let i = 0; i < 31; i++) probe.end(renderer, i === 1 ? 120 : i < 4 ? 42 : 16)
    expect(target.__perf.frames).toMatchObject({ frameMedian: 16, frameP95: 42, frameMax: 120 })
    for (let i = 0; i < 240; i++) probe.end(renderer, 16)
    expect(target.__perf.frames.frameMax).toBe(16)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('eases into a hard landing and settles without bouncing on minor contact', () => {
  expect(landingPulse(0.1, landingWeight(0.7))).toBe(0)
  const hard = landingWeight(8)
  expect(landingPulse(0, hard)).toBe(0)
  expect(landingPulse(0.1025, hard)).toBeCloseTo(1)
  expect(landingPulse(0.1, landingWeight(4))).toBeLessThan(0.5)
  for (const fps of [30, 60, 144]) {
    const samples = Array.from({ length: fps }, (_, i) => landingPulse(i / fps, hard))
    expect(Math.max(...samples)).toBeCloseTo(1, 2)
    expect(samples.at(-1)).toBe(0)
  }
})
