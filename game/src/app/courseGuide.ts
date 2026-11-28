/**
 * The off-course cue for timed runs: once a racer is clearly outside the
 * flagged lane, which way the course lies, and once the off-course clock is
 * running, how long is left on it. No rendering (ui/raceHud.ts shows it).
 */
import type { SkiState } from '../sim'
import { courseCue } from '../world/courseMarks'
import type { Challenge, Session } from './session'

/** The cue starts this far outside the flags, metres. */
export const CUE_MARGIN = 8
/** ...or at this share of the distance that starts the off-course clock, whichever is further out. */
export const CUE_SHARE = 0.5

export function offCourseCue(
  challenge: Challenge,
  session: Pick<Session, 'course' | 'timing' | 'finished'>,
  skier: Pick<SkiState, 'x' | 'z' | 'heading'>,
  lane: number,
): { steer: -1 | 0 | 1; seconds: number | null } | null {
  if (challenge.kind === 'free' || challenge.kind === 'park' || !lane) return null
  const at = session.course
  if (!at || !session.timing || session.finished) return null
  if (at.off <= Math.max(lane + CUE_MARGIN, at.limit * CUE_SHARE)) return null
  const { steer } = courseCue(skier.x, skier.z, skier.heading, challenge.line, at.s, at.off)
  const seconds = at.off > at.limit ? at.left : null
  // Heading back already and not on the clock: nothing to say.
  if (!steer && seconds === null) return null
  return { steer, seconds }
}
