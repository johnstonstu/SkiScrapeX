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

Useful options: `--only a,b` (some scenarios), `--no-clips` (stills only, several times faster), `--no-smoke`, `--jobs n`, `--fps n`, `--size WxH`, `--quality low|medium|high`. The full set (17 scenarios and the smoke pass) takes about 25 minutes on a software GPU at the defaults (640x360, Low, 15 fps, 3 at a time); `--only a,b --no-smoke` checks a few in about 5. Build a fix into its own folder (`npx vite build --outDir ../builds/x`) and pass `--dist`, so a run in progress keeps serving the build it started with.

The exit code is 1 when the verdict is BROKEN (a page error, a scenario that failed to run, or a failed smoke pass), so it can gate a script or a CI job.

### Desktop timing and capture

For a faster local capture, use `--gpu` on both builds. This requests native Chromium rendering for the scenarios. Check the renderer recorded at the top of both reports. The mode smoke pass still has its own browser. A virtual clock makes captures comparable but cannot measure real frame pacing.

For Apex builds with a shader timing probe, add `--matched-start` to both runs to hold the first simulation frame until the virtual clock starts. This removes drift from the real-time asset wait. Compare positions in `frames.json` before drawing conclusions about camera motion on bumps. Use `--tail 4` on both builds to include four seconds beyond the scripted route, for example to see a landing near the end of Prospector.

For real frame intervals, serve the built game locally and run the following from `game/`, substituting the preview URL. Set `CHROME_PATH` if using a specific Chromium binary. Run these checks one at a time.

```bash
node scripts/frame-pacing.mjs http://127.0.0.1:4196/
node scripts/frame-pacing.mjs http://127.0.0.1:4196/ quickdraw quickdraw
node scripts/camera-replay.mjs http://127.0.0.1:4196/
node scripts/hud-overlaps.mjs http://127.0.0.1:4196/
```

The first command exercises Quickdraw, Claim Jumper, the short village turn test, the glades and a 24-second run down Stock's Traverse at 1280 × 720 on High. The second compares a first ride with a repeat in the same browser. Each row records the actual GPU, displacement in metres, interval percentiles and gaps longer than 34 ms. Check the displacement before comparing two routes, since a rider can stop early. Hardware timing depends on the device, refresh rate and other work on the machine.

Add `--medium` to run the same route on Medium or `--music` to request the game's music. The default leaves effects on and switches music off. Browser autoplay rules can still silence untrusted input.

The camera script runs Claim Jumper and Prospector on skis and a board in both chase and first person. After landing it changes replay angle, steps frames, closes replay and checks the paused state and resumed camera. An optional second argument names a folder for stills. Set `PLAYTEST_CHROMIUM` for a specific browser path.

The last command checks the HUD from compact desktop through phone portrait. It supports `PLAYTEST_CHROMIUM` for the browser path and `PLAYTEST_GPU=1` for native graphics. The two 640 × 360 cases check that the lift bar stays below the skier and the tip remains on screen.

## What it does

Each scenario in `scripts/playtest/scenarios.json` opens the game at a place (`?at=`, `?park=`, `?ride=`) with `?test`, switches the page to a virtual clock (requestAnimationFrame, performance.now and the page's timers are stepped by hand, so a slow GPU covers the same game time and cards time out on game time) and then, frame by frame:

- runs its steps (keys, or JavaScript such as `__game.startEvent('apex-slalom')`),
- lets its bot steer: aim a few points ahead along a line of x,z points, swing either side on a period, brake above a speed, and with `tuckBelow` push (hold tuck) when slower than that; `"line": "challenge"` steers through the current event's gates,
- records the rider (position, grounded, speed, mode, crashed, washout, skid, glide, booster, tuck, heading), draw calls, the challenge running, the picture's roll and pitch, and every trick or rail with its landing grade,
- saves keyframe stills and, with clips on, every frame for the clip and contact sheet.

Scenarios today: Kristi's moguls with a steady and a sloppy bot, Gunbarrel moguls, the Claim Jumper and Prospector park lines, the Quickdraw chair and its arrival (skip, step off, ski away), the Apex slalom start, Juniper on skis and on a snowboard, a start wand (stop, push through), Stock's Traverse, Any Which Way Glades, first person on Kristi's moguls and on a board down Juniper, and park tricks on skis and on a board (six tricks on the demo park's XL gap jump, played on the keyboard: a wound-up 360, the same popped early, a tuck into the jump, a change of grabs, a back flip and a held spin). `storage` sets saved settings before the page loads (the snowboard outfit, say). `init` loads a player script from beside `scenarios.json` once the game is up, and `tick` is JavaScript run before every frame (`park-tricks.js` is one). Add one by appending to `scenarios.json`.

After the scenarios it runs `scripts/smoke-modes.mjs` (title, free ski, pause, lift ride, event, park, test slopes, tutorial) and diffs its state against the baseline's.

## What it writes

`playtest-out/` (ignored by git):

- `report.md`: verdict, one table of metrics per scenario (baseline -> this build), flags, files, console messages, smoke differences, known limits. Read this first.
- `report.json`: the same, for scripts and agents.
- `smoke.json`: the smoke pass state.
- per scenario: `frames.json` (every frame sample), `still-<t>s.jpg`, `sheet.jpg`, `clip.mp4`, and with a baseline `compare-sheet.jpg` (baseline on top) and `compare-clip.mp4` (baseline on the left).

Metrics: distance, average and top speed, airtime and longest air, crashes, stuck windows (2 s under 1 m/s while not crashed, with where), max draw calls, end mode, end HUD title. Feel signals: edge washouts, average skid while riding (0 carved, 1 sideways), seconds on a glide track or booster, tricks with their landings, and the challenge running at the end. View steadiness, for views that tilt (first person): the most and the average the horizon tilts on the snow, and how fast the view nods. Console lines are grouped into errors, WebGL warnings, other warnings and capture noise (ReadPixels stalls, wake lock and the like, which come from the headless browser).

Flags against the baseline: any error is BROKEN; more crashes or stuck windows, distance or average speed down more than 10%, or draw calls up more than 4% are REGRESSED; a change in edge washouts is flagged as changed (more) or improved (fewer). The thresholds sit above the run-to-run noise measured between 0.9.62 and 0.9.71 (distance within 3%, top speed within 9%), and live in `THRESHOLDS` in `scripts/playtest/report.mjs`, which `tests/playtestReport.test.ts` covers.

## Known limits

- Software GPU: no frame-rate numbers. Check performance on real hardware.
- WebGL validation warnings are reported but not flagged, except a failed texture upload (`Texture is immutable`, `Offset overflows texture dimensions`), which counts as an error. Up to 0.9.78 that pair came and went from run to run and was put down to SwiftShader; it was outfit maps failing to load, leaving the rider's clothes one flat colour.
- Snow particles, NPCs, the chair crowd and idles use unseeded randomness, so stills differ slightly run to run.
- Bots find breakage and regressions. They do not play well, so a bot crash is a lead, not a verdict.
- Two builds rarely start on exactly the same frame, so a rough bot drifts onto a different line after a few seconds: the sloppy mogul run's distance moves by about 10% between identical builds. Find where two runs part in `frames.json` before calling it a regression.

## The tester agent

`scripts/playtest/TESTER.md` is a brief for a separate reviewer: hand it and the output folder (or a zip of it) to a different model, Claude or ChatGPT, which reads the report, the side-by-side sheets and the clips and writes back what is broken, regressed, improved and worth a human look. The reviewer never edits code.
