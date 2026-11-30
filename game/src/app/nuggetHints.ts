/**
 * Where the gold nuggets still to find are, by the named run each sits
 * beside (Challenges > Gold nuggets). Most first, then by name.
 */
export function nuggetHints(nuggets: readonly { id: string }[], found: ReadonlySet<string>, near: ReadonlyMap<string, string>): { near: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const nugget of nuggets) {
    if (found.has(nugget.id)) continue
    const run = near.get(nugget.id)
    if (!run) continue
    counts.set(run, (counts.get(run) ?? 0) + 1)
  }
  return [...counts].map(([run, count]) => ({ near: run, count })).sort((a, b) => b.count - a.count || a.near.localeCompare(b.near))
}
