/**
 * Where a mountain's trees thin out and its snow starts to blow off, in metres
 * above sea level. Each location carries its own (app/locations.ts): a taller,
 * wilder mountain sits its treeline at a different height than Apex.
 */
export interface Ecology {
  /** Wind scouring (crust, then rock) starts at `from` and is at full strength by `full`. */
  treeline: { from: number; full: number }
  /** Species bands: fir, spruce and pine below `subalpine`; fir and spruce above it; rime ghosts and krummholz above `alpine`. */
  bands: { subalpine: number; alpine: number }
  /** Trees above `elevation` stay stunted, no taller than `treeHeight` metres. */
  summit: { elevation: number; treeHeight: number }
}

/** Apex Mountain, read off the LiDAR canopy and the summit footage. */
export const APEX_ECOLOGY: Ecology = {
  treeline: { from: 2040, full: 2150 },
  bands: { subalpine: 1900, alpine: 2080 },
  summit: { elevation: 2060, treeHeight: 11 },
}
