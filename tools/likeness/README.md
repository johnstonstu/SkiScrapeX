# Likeness tools

Tools for checking the game's runs against real-life sources. Source material
(GPS recordings, video, photos) is personal or copyrighted, so it lives outside
the repository in `$SKISCRAPEX_RUNS_DIR` (default `~/SkiScrapeX-runs`). Only
results, as code changes and short notes in `docs/mountain-accuracy.md`, come
back in.

## GPS laps

1. Export recordings from Slopes (Settings, Export, all recordings: one
   `.slopes` file per day) or any app's GPX into a folder.
2. Turn them into anonymous tracks in the game frame. Timestamps and dates are
   dropped, points outside the terrain crop are cut, and the script refuses to
   write inside the repository:

   ```bash
   pip install pyproj numpy
   python3 tools/likeness/slopes_import.py ~/Downloads/Slopes
   ```

3. Dump the game's lines (needs the data branch in `game/public/data`) and compare:

   ```bash
   cd game && SKISCRAPEX_WORLD_OUT=~/SkiScrapeX-runs/_tracks/world.json npx vitest run tests/dumpWorldForLikeness.test.ts && cd ..
   python3 tools/likeness/track_check.py ~/SkiScrapeX-runs/_tracks/tracks.json ~/SkiScrapeX-runs/_tracks/world.json
   ```

The report gives the lift calibration (GPS on a lift should sit within a few
metres of its line), each run's lap count, how far the laps sit from our line
and how much they spread, and the speeds ridden. A run is worth moving when at
least three laps agree (small spread) and sit further off than the run's half
width. `--png file` draws the laps over the map; that picture shows personal
tracks, so keep it in the runs folder.
