import { afterEach, describe, expect, it, vi } from 'vitest'
import { startFrameLoop } from '../src/app/game/frameLoop'

describe('frame loop', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps running after a frame throws (#56: no soft-lock from one bad frame)', () => {
    const queue: ((now: number) => void)[] = []
    vi.stubGlobal('requestAnimationFrame', (step: (now: number) => void) => queue.push(step))
    const errors: unknown[] = []
    let frames = 0
    startFrameLoop(
      () => {
        frames++
        if (frames === 2) throw new Error('bad frame')
      },
      (error) => errors.push(error),
    )
    let now = performance.now()
    for (let n = 0; n < 5; n++) queue.shift()!((now += 16))
    expect(frames).toBe(5)
    expect(errors).toHaveLength(1)
    expect(queue).toHaveLength(1)
  })
})
