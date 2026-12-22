# Freestyle development log

Branch `codex/freestyle-lab` from main `0f1319d` (0.9.86). Terrain `49e2e20` in ignored `game/public/data`. Development only. No release, merge, version bump or remote push. Leave .claude/ and Park-testing-handoff.md alone. Read AGENTS.md first.

## Play the build

Start with [XL gap](http://127.0.0.1:4184/?practice=kickerXL&air=e), [large jump](http://127.0.0.1:4184/?practice=kickerL&air=e), [Claim Jumper](http://127.0.0.1:4184/?park=claim&air=e), [box](http://127.0.0.1:4184/?practice=box&air=e), [rail](http://127.0.0.1:4184/?practice=rail&air=e) or [Prospector](http://127.0.0.1:4184/?park=prospector&air=e). Port 4183 has the previous rail build. To restart from source, run `npm run practice` in `game/` with dependencies and matching terrain installed. It opens the dev server on the first available port starting at 4173.

See [the immersion pass](immersion-pass.md) for rider, camera, snow, audio and replay tests. After a trick, use Pause > Instant replay before restarting. In replay the bumpers step frames, and B or Escape returns to Pause. Riding controls and simulation are unchanged.

1. In E use the left stick to steer, hold A/× to crouch, then release near the lip with a fresh left-stick push. Flick halfway sideways for 180 or fully for 360 with assist. Keep holding the same direction for extra rotations. LB/L1 cycles cameras.
2. Press L3 or V to retry a pinned approach in free ski. Open Pause > Freestyle lab to change the drill or unpin. Try a straight air, grab, 180, 360, 5 m box and 7 m rail. A clean or perfect landing earns the check.
3. Repeat the same E pop with the directional push just before, at and just after takeoff. Test a deliberately straight pop and grab. Use standard steering. Keyboard and touch use B in C, D and E.
4. Check idle stick drift before adjusting the two dead zones. Change one setting at a time. Compare lip trim on and off, raised chase view and first-person landing view. The panel shows four airs. Copy ride report includes up to 60 airs and settings on the same stage. Copy before changing stages or opening another link. Lab adjustments and goals last for the session. The air layout can be saved locally.

## December 15 rail entries

The simulated controller ran 10.24 m straight. Starting 32 cm off center, the rider remained 28.6 cm off at 83 ms, settled within 5 mm and rode at least 7 m. The four comparison runs and smoke passed independent review but included no rail slides. The first keyboard 360 was clean (780) versus perfect (962) on main. The early 360 stayed perfect. Check rail feel with a physical controller.

Port 4183 keeps the previous catch width, balance response, rail scoring and snow landing. Skis and boards ease sideways and turn into the stance over about 0.41 s in arcade and 0.32 s in sim. Entry preserves the approach velocity. The rider follows the pitch of the rail gradually during the first 0.15 s. Spins aimed at a rail ease off over the last 0.12 s when time permits.

Compare the flat rail from center and slightly off line, then try a slide, switch-up and box. Check whether the skis feel pulled sideways or turn too quickly at contact. A near miss heading away should stay a miss. Press L3 to repeat. All 1,152 tests, type checking and both builds passed.

## December 14 landing pass

Independent review cleared the four main comparisons and smoke pass for play. The browser XL 360 slowed for 27 frames at 30 fps (previously 23) and landed perfect on desktop and portrait. The simulated pad also landed a perfect 540 and Cork 540, both double flips and a 10.24 m rail. Both keyboard 360s scored perfect this run. Physical controller feel remains to be checked.

Port 4182 keeps layout E's launch and peak speed. The last half-turn now uses more of the available time before touchdown. When another half-turn cannot fit, holding the stick no longer delays opening out. The held large 360 and XL 540 slowed over 0.675 and 0.758 s respectively in fixed-step tests. Slightly off-line spin landings now ease into line over 0.18 to 0.30 s while ski physics keeps the existing corrected heading. Flips, rail catches and hop pivots retain their timing.

Compare a released 360 and held 540 on the XL, then a slightly diagonal landing on Prospector. Use L3 for repeats. Check for a last flick of the ski tips at contact and confirm that steering out feels responsive. All 1,146 tests, type checking and both builds passed.

## December 13 controller session

Checkpoint for port 4181. All 1,142 tests, type checking and both builds passed. The browser pad landed a clean XL 360 with 756 ms slowdown, perfect Mute 360, 540, Cork 540 and double backflip, clean double frontflip and 10.22 m straight rail. Four main comparisons and smoke passed without errors, crashes, stuck windows or washouts. Independent still review cleared human testing. The first keyboard 360 scored clean (779) versus perfect (962) on main. Juniper finished 2.7 m shorter from a slightly slower start. No clips were recorded. Verify continuity and vibration with a physical controller.

Spin finish pass on port 4181. Keep the previous peak speed. With assist in E, release the stick partway through an XL spin and watch the rider open out over up to 0.76 s. The finish keeps the committed angle. A short jump or very late release can still need a quicker stop. Repeat holding for 540, then compare flips and corks. Watch shoulder wind-up, extension and knee compression. Check the pace cue clears after the lip and the landing card stays readable. The new trees, ridges and snow are specific to demo practice.

Test with camera shake off and controller rumble on. Expect a short rail catch, quiet balance near center and quicker warnings near either edge. Check the latest jump in the lab and copy the report before leaving the stage. It includes hold time, peak rate, flip direction and slowdown where available.

For the repeatable XL check, build with VITE_TEST_BUILD=1, set LAB_DIST to the output and PLAYTEST_CHROMIUM to a local Chromium binary, then run `node scripts/playtest/spin-finish.mjs` in game. An optional new folder argument writes desktop and phone stills. Both layouts produced a perfect 360 with 23 frames of slowing at 30 fps.

Slower spin pass on port 4180. R3 is unassigned. Open music from Pause. Layout E now ramps held spin speed at 7 rad/s² up to 7.6 rad/s. Flip detection starts at 0.30 vertical travel after dead zone and allows lateral drift. A held diagonal still corks. The browser pad check confirmed R3 left the player closed, a perfect XL 540 and Cork 540, a clean off-center double backflip, a perfect double frontflip and a 10.25 m rail. All 1,131 tests passed. Test longer spins on Claim Jumper.

Held rotation pass on port 4179. The browser gamepad landed a 720, Cork 720, Double Backflip and Double Frontflip clean on the XL. Both quick 360s landed perfect, including a Mute, and the rail ran 10.08 m. The simulated three-second air supports at least 1080 or three flips. The six keyboard attempts matched the prior branch results. Both builds and 1,128 tests passed. Next check the release point by hand on Claim Jumper.

Use [small jump](http://127.0.0.1:4180/?practice=kickerS&air=e) to start. Stay in the same tab and use Pause > Freestyle lab to switch pins. L3 repeats the current pin. No need to repeat a comfortable move more than twice.

| Pin | Move | Watch for |
| --- | --- | --- |
| Small | Straight pop, then a small approach correction | Holding A should preserve an existing turn. |
| Medium | Pop straight, then hold a trigger and let go before contact | A grab should leave the line alone. |
| Large | Half stick to each side for 180 | Check switch ride-away and first edge. |
| XL | Flick for 360. Hold sideways for 540, diagonal for corks or vertical for flips. Try longer rotations on Claim Jumper. Add a trigger grab. | Check sideways drift against the straight jump. Try changing the stick after the spin sets. |
| Box and rail | Approach straight, then try a slight angle. Balance after contact. | Look for a sudden pull, a missed catch or a sharp change on exit. |

Copy the ride report before leaving the demo. Link two jumps in [Prospector](http://127.0.0.1:4180/?park=prospector&air=e) and finish with [Claim Jumper](http://127.0.0.1:4180/?park=claim&air=e). Check the first turn after landing and whether the next lip stays visible. Each new link starts its own history.

The first 65 ms of a new sideways movement from center near a loaded lip now leaves the edge alone. A continuing outward motion extends that interval. An established turn or a correction held steady remains available. While still holding A on the ramp, the strongest same-side push counts. The existing 55 ms follow-through still applies after release. A lateral input held through touchdown eases back to steering over 160 ms. Centering, reversing or loading again returns control immediately.

Browser controller check with a gradual sweep over 4.4 m landed a clean 360 Mute at 0.000° and 0.000 m from the straight line. The opposite tweak test landed a perfect 360 and the flat rail ran 10.26 m. Automated tests cover both trick-stick and left-stick controls on all six pins. Physical pad feel remains open.

## December 22 spin tuning

Classic reaches the existing maximum spin rate after 200 ms of sideways wind-up, down from 250 ms. The minimum deliberate hold remains 37.5 ms. Try a quick tap and a longer press on the same jump, then repeat in the opposite direction.

For layout E, pop straight and flick sideways about a quarter second after takeoff. The new spin window closes at 320 ms. Release, flip and cork timing still use 200 ms. A spin can continue at 0.18 same-side stick pressure after the initial push. Centering still ends the hold and an opposite push only tweaks the pose. Repeat with a grab first to check that the grab blocks a new spin.

## December 13 follow-up, layout E

The [Amped manual, pp. 4–5](https://www.gamesdatabase.org/Media/SYSTEM/Microsoft_Xbox/Manual/formated/Amped-_Freestyle_Snowboarding_-_Microsoft_Game_Studios.pdf#page=4) puts preparation on the left stick with jump on A. The [SSX Tricky PS2 booklet, pp. 7–8](https://manualzz.com/doc/22380004/ea-sports-ssx-tricky-video-game-user-manual) sequences crouch, directional input and release, with separate shoulder grabs and preparation to land. [GameSpot's Shaun White Snowboarding hands-on](https://www.gamespot.com/articles/shaun-white-snowboarding-updated-hands-on/1100-6200159/) also stresses approach angle and a left-stick/jump pairing. These are control references. The timing and limits below are local tuning choices.

| Phase | Left stick | Other inputs |
| --- | --- | --- |
| Approach | Normal steering, tuck and brake. A held turn or tuck stays part of the approach. | Hold A/× to load. |
| Pop | Fresh sideways movement spins, vertical flips, diagonal corks. A push at release survives a queued pop. | Release A/× near the lip. An unset throw allows 200 ms after takeoff, extended to 320 ms for sideways spins after a pop. |
| Flight | Left and right tweak the pose. Up and down make a small speed adjustment. | LT/RT choose hands. With a trigger held, up/down select the grab. A grab closes an empty throw window. |
| Touchdown | The pose eases out ahead of contact. The existing landing grader uses the actual orientation. | Let go of the grab before contact. |

`src/sim/leftPop.ts` separates approach from trick input. Steering gain does not multiply the throw. The sim, pace assist and visible stance share the same interpretation. E trims speed once at takeoff with help on. A late release adds lift without a second speed trim. Rail entries retain the dedicated rail rules. No new rotation points or landing score rules. The lab records the accepted direction and time relative to takeoff. Run the browser check below with `$env:LAB_LAYOUT = 'e'` for the left-stick version.

After controller feedback, E reads the setup from 420 ms before the lip and remembers a flick for 220 ms. A light push can finish moving outward for up to 55 ms. A fresh sideways push starts at 0.33 after dead zone, and 0.55 selects the firm band. A flick still aims for one or two half turns. After 230 ms of uninterrupted pressure, E can carry the original spin or cork in half turns and flips in whole turns. Each extension needs airtime for acceleration, braking and spotting the landing. Centering or changing direction ends the hold permanently for this jump. Further pushes only tweak the pose. Grabs still start at 140 ms. The 200 ms deadline applies to late release, flips and corks. A sideways spin after a pop has 320 ms. If a throw is missing, check the recorded direction and timing before changing spin rates. If a turn becomes a trick, compare the stick position before the crouch with its position at release.

## Earlier December 13 controller pass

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

The layout E build also ran the Prospector and classic keyboard comparison against main. Both had zero errors, stuck periods, crashes and washouts. The first classic 360 scored clean (779) instead of perfect (962). The other 360 was perfect. This is the earlier timing variation to investigate separately from the E controller run. The last classic input deliberately waited until airborne and stayed straight.

December 13, layout E. Both builds passed with the usual bundle size warning. All 1,103 tests passed with two workers and the optional world export. Timing checks include 30, 60 and 120 Hz stick samples. In the browser a simulated standard controller popped with A, set a 360 at +58 ms with 66% sideways input, tweaked in the opposite direction and landed perfect. The pace assist made no further speed corrections in flight. The same layout completed the full flat rail in a 50-50. Try it on a physical controller before choosing a default.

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

## Linked grab replay

Run the lab twice against a test build, once with `$env:LAB_LAYOUT = 'd'` and once with `$env:LAB_LAYOUT = 'e'`. Set `$env:PLAYTEST_GPU = '1'` for hardware rendering. A busy software renderer can skip intermediate positions in the left-stick sweep even when the 360 lands correctly. The drill still requires at least two intermediate samples.

The linked XL drill holds LT, transfers to RT and releases before landing. The trick event and card must agree on Mute to Safety with a clean or perfect grade. Both layouts earned perfect on the simulated pad and held the flat rail for 10.2 m. Layout E also held the off-centre entry for 7 m. These checks cannot measure grip comfort or vibration. Test the first and second pulses with a real pad and check reduced motion with the same approach.

## Next decisions

Keep the layout picker and drill links in development and test builds. Before promoting a layout, record the physical pad model, intended move, actual move, hand comfort, rumble, audio balance and frame pacing on the target machine. Compare the line two seconds after touchdown with the same pop and entry speed. A clean trick can still leave a poor approach to the next lip. Defer custom remapping, new park materials and recorded sound assets until this pass identifies a need.
