import { PHYSICS } from '../../sim'
import { captureError } from '../errorCapture'

/**
 * The requestAnimationFrame driver. Each frame gets its delta in seconds
 * (clamped to `PHYSICS.maxFrameDt`, so a stall cannot launch the sim), a
 * smoothed frame time for the HUD, and the raw interval for the slow-frame
 * watch. The fixed physics step lives in sim/loop.ts; this only measures time.
 *
 * The next frame is asked for before this one runs, and a throw inside a
 * frame is captured (app/errorCapture.ts) instead of ending the loop, so one
 * bad frame cannot leave the game frozen.
 */
export function startFrameLoop(frame: (dt: number, smoothedMs: number, rawMs: number) => void, onError: (error: unknown) => void = (error) => captureError(error, 'Frame')) {
  let last = performance.now()
  let smoothed = 16.7
  const step = (now: number) => {
    requestAnimationFrame(step)
    const rawMs = now - last
    const dt = Math.min(PHYSICS.maxFrameDt, Math.max(0, rawMs / 1000))
    last = now
    smoothed += (dt * 1000 - smoothed) * 0.05
    try {
      frame(dt, smoothed, rawMs)
    } catch (error) {
      onError(error)
    }
  }
  requestAnimationFrame(step)
}
