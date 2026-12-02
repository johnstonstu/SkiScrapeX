/** Small JSON values in localStorage. Storage can be unavailable (private mode); then nothing persists. */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    // Every value kept here is an object; anything else is a damaged save.
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback
    return { ...fallback, ...(parsed as T) }
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* not persisted */
  }
}

export const KEYS = {
  bests: 'skiscrapex.bests',
  parkLayouts: 'skiscrapex.parkLayouts',
  /** Park mode's leaderboard: the best runs per park on this device (app/parkBoard.ts). */
  parkBoards: 'skiscrapex.parkBoards',
  outfit: 'skiscrapex.outfit',
  settings: 'skiscrapex.settings',
  progress: 'skiscrapex.progress',
  targets: 'skiscrapex.targets',
  coach: 'skiscrapex.coach',
  /** Free-ski control prompts already done or seen (app/hints.ts). */
  hints: 'skiscrapex.hints',
  muted: 'apex.soundMuted',
  /** Highest graphics level Auto may use on this machine, learned from GPU resets and slow frames. */
  autoCap: 'skiscrapex.autoCap',
} as const
