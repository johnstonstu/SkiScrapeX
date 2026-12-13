# Freestyle development log

Branch `codex/freestyle-lab` from main `0f1319d` (0.9.86). Terrain `49e2e20` in ignored `game/public/data`. Development only. No release, merge, version bump or remote push. Leave .claude/ and Park-testing-handoff.md alone. Read AGENTS.md first.

## Play the build

The December 13 preview uses [large jump](http://127.0.0.1:4175/?practice=kickerL&air=d), [XL gap](http://127.0.0.1:4175/?practice=kickerXL&air=d), [box](http://127.0.0.1:4175/?practice=box&air=d), [rail](http://127.0.0.1:4175/?practice=rail&air=d) or [whole mountain](http://127.0.0.1:4175/). Port 4174 is the previous build. To restart from source, run `npm run practice` in `game/` with dependencies and matching terrain installed. It opens the dev server on the first available port starting at 4173.

1. In layout D hold LB/L1 or A/× to crouch. Release near the lip. Steer with the left stick and throw a spin or flip with the right. Grab with either trigger. Y/triangle cycles cameras.
2. Press L3 or V to retry a pinned approach in free ski. Open Pause > Freestyle lab to change the drill or unpin. Try a straight air, grab, 180, 360, 5 m box and 7 m rail. A clean or perfect landing earns the check.
3. Repeat the same jump with A (current), B (hold through), C (trick stick) and D (bumper pop). Use standard steering for this comparison. Keyboard and touch use hold-through in C and D. Mouse grabs are optional.
4. Check idle stick drift before adjusting the two dead zones. Change one setting at a time. Compare lip trim on and off, raised chase view and first-person landing view. Copy ride report includes the latest four airs and settings. Lab adjustments and goals last for the session. The air layout can be saved locally.

## December 13 controller pass

- Standard layouts A through D commit rotation at takeoff. A uses the wind-up. B through D use the stick at the lip. The experimental Steer + body mode keeps its separate controls.
- For D, try roughly half right stick on the large jump and two thirds on the XL. Compare releasing, holding and reversing the right stick after the same throw. Then leave straight and push only once airborne. This should stay straight.
- Left stick up or W tucks. Down or S extends. Compare with neutral. Spin rate changes gradually by at most 4.5%, with about 12 degrees of total adjustment available. Grabs take priority. Spin finishing still helps an assisted throw line up. Switch it off to coast freely.
- On the rail, compare straight, slightly angled, and deliberate near-miss approaches. Check the transition from takeoff through first contact into balance and the ride away. Rail guidance now eases inward only on an approach already aimed toward the long rail. A slow bus approach or overshoot may miss.
- On skis and board, watch the gear lift at the lip, hands and shoulders through a grab, and the legs opening to meet snow. The old extra hop on rail contact and the board ollie on a passive rail exit have been removed.
- The keyboard browser script now winds up its backflip before the lip. Its last run asks for a spin only in the air, which should score a straight air. Compare those two scenarios with this input change in mind.

## Work order

- [x] Back up the older mobile-platform data outside the repository and restore matching terrain from origin/data. Use main's existing RideLog, Retry approach and Copy ride report.
- [x] Controller experiments A through D, bumper pop, independent steering and trick response, release safety, grabs and mouse.
- [x] Dev and test Freestyle lab with pinned retries, controller calibration, attempt history, per-jump input and speed diagnostics.
- [x] Move scores to the side, collapse the map to a badge, defer tips through linked features and show takeoff speed.
- [x] Separate rail balance from intentional throws. Scripted leaning hops dropped from 57 accidental spins in 64 to 1. All 192 deliberate throws completed.
- [x] Separate lip trim from approach help. Add optional camera views. Tie the crouch to loading, impact feedback to landing severity and spray and sound to edge contact.
- [x] Fade distant corduroy, add live input feedback, practice goals and keyboard retries. Cover controller reconnect, menu releases and grab thresholds.
- [x] Build, test, compare with main and have a separate tester examine the browser report. Leave actual grip comfort, vibration and hardware frame pacing for the maintainer.

## Verification

December 13, 2026. Production and local test builds succeeded. All 1,087 tests passed with the optional export, two workers and a 60 second timeout. Five failures during concurrent browser testing passed separately and in the full rerun. The simulated standard pad in layout D landed a perfect 360 despite opposite right-stick input after takeoff, retried the pin, and rode a straight 50-50 for the full flat rail after a late throw attempt. The independent reviewer cleared the three-scenario comparison against main. Claim Jumper, Prospector and the keyboard trick sequence had no crashes, stuck windows or browser errors. Both wound-up 360s scored perfect, and a late spin request stayed straight. Keyframes only, no new full mode smoke pass. Next check is physical controller feel, particularly the transition into rail balance and the release to snow.

December 12, 2026. Both builds passed with a bundle size warning. All 1,077 tests passed with the optional world export enabled via `SKISCRAPEX_WORLD_OUT`, three workers and a 30 second test timeout. One concurrent run had a failure with the default timeout. The ordinary suite skips the optional export. All four tuning checks passed.

The browser comparison covered Claim Jumper, Prospector, Juniper on a board and six keyboard tricks, plus a mode smoke pass. No crashes, stuck windows or errors. The independent reviewer cleared the build for playtesting. The last comparison extended Prospector from 22 to 23 seconds to capture the second landing. Both grades matched main. The first wound-up keyboard 360 varied from perfect (962) to clean (780) on the repeat, landing 0.1 s later. Check the timing by hand before adjusting scoring. The separate final Prospector capture confirmed the badge fix. Synthetic controller validation opened the medium pin, changed layouts, completed a perfect XL 360 and restored the starting position and speed.

The first Chromium comparison exposed an aborted hillshade HEAD probe and an early tip on Claim Jumper. Finish the empty HEAD response and block tips through linked features. The lab smoke check also caught stale stationary samples after relocating to a practice ramp. RideLog now discards these samples. Raised chase view increased Claim Jumper landing visibility from 44/41/49% to 51/48/54% on the automated line.

Run these from `game/` in PowerShell. Set `PLAYTEST_CHROMIUM` to an installed Chromium executable if Playwright cannot find its browser. Use a fresh output folder per comparison. See [playtest](playtest.md) for the baseline procedure.

```powershell
npm test
npm run build
$env:OUT = "$env:TEMP/freestyle-tuning.md"
npm run tune -- airFeel railFeel speedSense
$env:VITE_TEST_BUILD = '1'
npm run build
node scripts/playtest/lab.mjs
npm run playtest -- --only claim-jumper-park,prospector-park,juniper-cruise-board,park-tricks-skis --fps 10 --size 800x450 --quality medium --no-clips --baseline ../main-results --out pt-comparison
Remove-Item Env:VITE_TEST_BUILD
```

## Next decisions

Keep the four-way picker and drill links in development and test builds. Before promoting a layout, record the physical pad model, intended move, actual move, hand comfort, rumble, audio balance and frame pacing on the target machine. Compare the line two seconds after touchdown with the same pop and entry speed. A clean trick can still leave a poor approach to the next lip. Defer custom remapping, new park materials and recorded sound assets until this pass identifies a need.
