# Headless playtest

`npm run playtest` plays a built game through a fixed set of scenarios in headless Chromium and writes one report. It answers "is this build broken, stuck, slower or different from the last one" before a person plays it. It does not answer whether the game feels good; that stays with the person playing.

## Run it

```bash
cd game
npm run build
npm run playtest                                   # dist -> playtest-out/
```

To compare with another build, run that build first into its own folder and pass it as the baseline:

```bash
npm run playtest -- --dist ../main-dist --out pt-main --label "main 0.9.62"
npm run playtest -- --label "branch 0.9.71" --baseline pt-main
```

A baseline for `main` is easiest from a second worktree: `git worktree add ../main-wt origin/main`, copy `game/public/data` into it, `npm ci && npm run build` in its `game/`, then pass `--dist ../main-wt/game/dist`.

Needs Playwright's Chromium (`playwright` or `playwright-core` resolvable from the script, as for `scripts/smoke-modes.mjs`) and ffmpeg for clips and contact sheets. Without ffmpeg it keeps the keyframe stills only.

Useful options: `--only a,b` (some scenarios), `--no-clips` (stills only, several times faster), `--no-smoke`, `--jobs n`, `--fps n`, `--size WxH`, `--quality low|medium|high`. The full set takes about 10 to 15 minutes on a software GPU at the defaults (640x360, Low, 15 fps, 3 at a time).

The exit code is 1 when the verdict is BROKEN (a page error, a scenario that failed to run, or a failed smoke pass), so it can gate a script or a CI job.

## What it does

Each scenario in `scripts/playtest/scenarios.json` opens the game at a place (`?at=`, `?park=`, `?ride=`) with `?test`, switches the page to a virtual clock (requestAnimationFrame and performance.now are stepped by hand, so a slow GPU covers the same game time) and then, frame by frame:

- runs its steps (keys, or JavaScript such as `__game.startEvent('apex-slalom')`),
- lets its bot steer: aim a few points ahead along a line of x,z points, swing either side on a period, brake above a speed; `"line": "challenge"` steers through the current event's gates,
- records the rider (position, grounded, speed, mode, crashed), draw calls and challenge,
- saves keyframe stills and, with clips on, every frame for the clip and contact sheet.

Scenarios today: Kristi's moguls with a steady and a sloppy bot, Gunbarrel moguls, the Claim Jumper park line, the Quickdraw chair, and the Apex slalom start. Add one by appending to `scenarios.json`.

After the scenarios it runs `scripts/smoke-modes.mjs` (title, free ski, pause, lift ride, event, park, test slopes, tutorial) and diffs its state against the baseline's.

## What it writes

`playtest-out/` (ignored by git):

- `report.md`: verdict, one table of metrics per scenario (baseline -> this build), flags, files, console messages, smoke differences, known limits. Read this first.
- `report.json`: the same, for scripts and agents.
- `smoke.json`: the smoke pass state.
- per scenario: `frames.json` (every frame sample), `still-<t>s.jpg`, `sheet.jpg`, `clip.mp4`, and with a baseline `compare-sheet.jpg` (baseline on top) and `compare-clip.mp4` (baseline on the left).

Metrics: distance, average and top speed, airtime and longest air, crashes, stuck windows (2 s under 1 m/s while not crashed, with where), max draw calls, end mode, end HUD title. Console lines are grouped into errors, WebGL warnings, other warnings and capture noise (ReadPixels stalls, wake lock and the like, which come from the headless browser).

Flags against the baseline: any error is BROKEN; more crashes or stuck windows, distance or average speed down more than 10%, or draw calls up more than 4% are REGRESSED. The thresholds sit above the run-to-run noise measured between 0.9.62 and 0.9.71 (distance within 3%, top speed within 9%), and live in `THRESHOLDS` in `scripts/playtest/report.mjs`, which `tests/playtestReport.test.ts` covers.

## Known limits

- Software GPU: no frame-rate numbers. Check performance on real hardware.
- WebGL validation warnings (`GL_INVALID_VALUE ... Offset overflows texture dimensions`) show up at random on both 0.9.62 and 0.9.71 under SwiftShader; they are reported but not flagged.
- Snow particles, NPCs, the chair crowd and idles use unseeded randomness, so stills differ slightly run to run.
- Bots find breakage and regressions. They do not play well, so a bot crash is a lead, not a verdict.

## The tester agent

`scripts/playtest/TESTER.md` is a brief for a separate reviewer: hand it and the output folder (or a zip of it) to a different model, Claude or ChatGPT, which reads the report, the side-by-side sheets and the clips and writes back what is broken, regressed, improved and worth a human look. The reviewer never edits code.
