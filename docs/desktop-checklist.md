# Apex desktop checklist

Local review of the winter pass on `codex/apex-sparkle`, based on 0.9.86 at `a0fe1c1`. This tracks desktop work still worth doing. The older [workplan](workplan.md) and [roadmap](roadmap.md) include historical checkboxes. This review covers the checkout and local playtests.

## December 22 visibility, landing and spin pass

- Compare [Classic](http://127.0.0.1:4205/?practice=kickerXL&air=a) and [layout E](http://127.0.0.1:4205/?practice=kickerXL&air=e) on the XL gap. Port 4205 serves the separate test build. Production on 4196 ignores layout links. To restart practice from source, use `npm run dev -- --host 127.0.0.1 --port 4205 --strictPort` in `game/`.
- Classic reaches full spin with a 200 ms wind-up. On E, try popping straight and flicking sideways a quarter second later. Compare a flick, a light sustained hold and a return to centre. The simulated controller landed a perfect 360 on both layouts, with E accepting the flick 258 ms after takeoff. See [spin tuning](freestyle-progress.md#december-22-spin-tuning).
- All five spots passed at Low and High with no page errors. The village was heaviest at 665,635 triangles on Low and 1,434,983 on High. Forest detail streams in, so use these as spot checks.
- RTX 3070, High, 1280 × 720, music enabled. Claim Jumper, two forest passes and the 313 m Stock's Traverse peaked at 16.8 ms. Quickdraw Skip peaked at 50, 66.7 and 50.1 ms near the first input. Music off peaked at 50 and 33.4 ms. The original 476e458 build with music peaked at 66.7 and 33.4 ms. All runs had 16.7 ms median and 16.8 ms p99. The stall predates this pass, but its frequency needs a longer sample.
- On Prospector, compare current speed with the predicted speed beside “Lip” and its target range. The landing ring is open for a projected misalignment. A solid ring with a dot means the rider is lined up. The marker settles before contact and respects reduced motion.
- Check the edge of the jacket at the tight tree in Any Which Way. The compact tip clears the line. A dark edge still briefly crosses the jacket near 11.03 s in the matched 30 Hz recording.
- The 17-route comparison against origin/main `0f1319d` had no browser errors or stuck riders on the branch. An unmatched Claim Jumper recording started 54 m ahead and hit a building at 21.13 s after three successful landings. Check the village runout by hand. All three flagged routes passed with matched starts at 15 Hz. Five aligned 30 Hz routes passed, including six perfect landings each on skis and board in the trick drills. Main recorded an aborted hillshade request.
- The independent tester cleared human playtesting. All eight camera and replay combinations passed, along with 30 HUD cases and four emulated phone sizes. Check Quickdraw Skip on hardware. The software smoke snapshot still showed the chair after four seconds, while the scripted arrival completed. Physical controller and sustained phone testing remain open.

## Six checks for the local build

Open the [playtest page](http://127.0.0.1:4196/playtest.html) on the preview computer. To restart the preview, run `npm run build` and then `npm run preview -- --host 127.0.0.1 --port 4196 --strictPort` from `game/`. The shortcuts use the same settings and progress as the game on this origin. Use a separate browser profile for a fresh start.

1. **Village performance.** Set quality to Low and return to Stock’s Traverse. Turn towards the parks and watch for a visible jump in snow detail. Ride closer and check that the takeoffs are smooth. Compare with High.
2. **Glades.** Follow the tight gap at Any Which Way. Check the jacket, skis and nearby branches as the chase camera moves through the trees. Try both slow and fast turns.
3. **Guests.** Start at The Edge Bistro. Watch a walker pass the patio, then check the lift queues for planted feet, relaxed arm movement and varied timing. Check again after rotating a phone.
4. **Rider and camera.** Link turns on skis and a board. Land the second jump at Prospector and check the next two seconds. Repeat in first person and with reduced motion. Look for a kick in the horizon or arms reaching too far.
5. **Hardware.** Check stick drift and trigger travel on the playtest page before riding with a controller. Repeat a ten-minute village and glades session on a mid-range computer and a phone. Record device, browser, quality, input and where stalls start. The preview is local only. A phone needs a separately served build on its own reachable origin.
6. **Offline and accessibility.** Use Tab and Enter at 200% zoom. Change an outfit and a setting, save offline on localhost or HTTPS, disconnect, reload and start a run. Verify the outfit, setting and progress survived. Reconnect before opening the feedback link. GitHub issues are public.

### Local test results

- Build and type check passed. 1,215 tests passed and one was skipped. The build still warns about the size of the main and Three.js bundles.
- Ten routes and mode checks passed against main `0f1319d`. The independent tester confirmed the rider stays visible in the final glades capture. A dark sliver remains around 10.4 to 10.5 seconds. The extended Prospector recording shows perfect touchdowns at 22.0 and 27.5 seconds.
- All five Low and five High spots passed their geometry budgets. Short 1280 × 720 Medium runs on an RTX 3070 with music off measured 16.7 ms median on both routes, 16.7 ms village and 16.8 ms forest at the 95th percentile. Neither recorded a stall.
- Emulated mobile menus and riding controls passed at 320, 390, 568 and 844 CSS pixels wide. A simulated controller passed layout E, a linked Mute to Safety and an off-centre rail catch. Physical devices still need a pass.
- Chromium loaded the bistro offline with an older local profile and Low settings intact. All eight playtest page controls showed keyboard focus at 200% text size. Broader accessibility, save migration and field testing remain open.

## Next desktop session

1. [ ] Repeat the hardware routes on a mid-range laptop at Medium and a high refresh desktop. Check longer village crossings and look for repeatable stalls on Any Which Way. Compare sound on and off during the first action.
2. [x] Clear the compact Quickdraw HUD at standard and largest text. At 640 × 360 the tip sits beside the lift, the bar clears the skis and the smaller map leaves the board visible. Full desktop framing at 1280 × 720 remains unchanged. At 18 seconds the direction board now fades between the camera and rider.
3. [ ] Ride [Claim Jumper and Prospector](immersion-pass.md) by hand on both skis and a board. Compare straight and 20° approaches in chase and first person. Check lip visibility, grab release, rail exit and the line two seconds after touchdown. Try a missed landing in replay in addition to the automated clean landings.
4. [ ] Run the [layout E drills](freestyle-progress.md) on a physical controller. Record model, intended move, actual move, grip comfort and rumble. Compare keyboard taps and held turns on Grandfather's and Gunbarrel. Keep the current controls and physics until a repeatable problem is documented.
5. [ ] Listen on desktop speakers and headphones. Compare rail and box contact, landing weight, powder and wind against the music. Check for abrupt transitions entering the village and boarding a lift.

## Frame pacing and landing pass

Run `node scripts/frame-pacing.mjs http://127.0.0.1:4196/` in `game/` against the local build with Playwright Chromium and a hardware GPU. Append `quickdraw quickdraw` to compare two runs in the same browser. The script samples animation frame intervals on High at 1280 × 720, skips the first second and lists frames longer than 34 ms. It rejects software rendering. Avoid concurrent benchmarks. See [playtest instructions](playtest.md) for the complete camera and timing commands.

On an RTX 3070, all four routes had 16.7 ms medians and 16.8 ms 99th percentiles with music off and sound effects on. Quickdraw, Claim Jumper and Stock's Traverse peaked at 16.8 ms after the audio change. Any Which Way had a single 83.3 ms interval, then three repeats peaked at 16.8 ms. Those runs followed slightly different lines. The short Stock's Traverse sample only moved 17 m. These are headless browser measurements at 720p.

The additional `--music quickdraw stocks` check covered the lift arrival and a longer 313 m traverse. Quickdraw peaked at 33.4 ms and the traverse at 16.8 ms. Both measured 16.7 ms median and 16.8 ms at the 99th percentile. These checks set the music preference. They do not assess the mix through speakers.

Quickdraw's first skip peaked at 100.1 ms in isolation. The loading screen now waits up to 300 ms for the tree atlas, uploads it if ready and prepares the per-tree colour shader. Paired traces showed the two tree draws taking 87 ms before and 14 ms after. The remaining 66.6 ms pause followed the first keypress. Opening the sound context took 36 ms and creating the buffers took roughly 24 ms. Desktop now prepares the disconnected effects graph during loading and connects it on user input. Muted and touch sessions skip this preparation. Two consecutive Quickdraw runs then peaked at 16.8 ms. A separate 650 ms outlier during overlapping benchmarks was excluded from the comparison.

The snow patch skips about 23,000 triangles on High while retaining the visible circle. Terrain updates now upload only changed spans. A synthetic 641 × 529 grid with 5 m spacing, sampled every 5 m from x=800 to 2400 at z=1350, requested 384.5 MB across 289 updates compared with 535.5 MB for complete active lists. The regression test checks that applying the spans gives the same indices as rebuilding on an out-and-back route.

The rider and chase camera share a contact pulse. The shoulders and hands follow the knees and light contacts no longer trigger a camera kick. Chase distance and height on a steady 24 m/s descent stay within 2 cm of the 60 Hz reference at 30 Hz, 144 Hz and mixed intervals. The old 30 Hz shot was about 19 cm closer. First person raises the view toward high jump lips and moves steering hints away from the equipment. The physics, map and control settings are unchanged.

## Desktop measurements

High at 1280 × 720, measured with `node scripts/perf-spots.mjs --levels high --budget` in `game/` after trimming the snow mesh and before grouping the lift lane and ski faces. The active limit is 1,500,000 triangles per standard spot. Software rendering gives useful counts but cannot establish hardware frame rate.

| Spot | Draws before | Draws now | Triangles before | Triangles now | Reduction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Start | 202 | 202 | 869,376 | 846,398 | 2.6% |
| Village | 369 | 369 | 1,457,865 | 1,434,983 | 1.6% |
| Forest | 188 | 175 | 1,106,389 | 961,646 | 13.1% |
| Summit | 212 | 212 | 858,184 | 835,206 | 2.7% |
| Claim Jumper | 269 | 236 | 1,185,725 | 1,147,427 | 3.2% |

The comparison starts with the previous desktop forest pass. Forest and park counts vary as detail streams in. Treat these as snapshots. The snow patch reduction is repeatable independently of streaming.

Each spot reported zero page errors. Repeat these measurements after any change to draw distance or tree geometry. Check 60 fps on a mid-range laptop at Medium separately, as specified in the [release checklist](roadmap.md).

The village benchmark looks across Stock's Traverse from `?at=2700,760,90`. Forest and park geometry were the two largest groups before the change. This view excludes walking guests and boot prints. Profile the bistro separately for guest costs.

Medium and High now group dense nearby trees into 64 m cells. Camera and shadow passes can skip different groups. Tree placement, geometry, density, distances and the Low batching policy stay the same. When a neighbouring chunk changes, unchanged groups keep their existing buffers.

A High browser stress check cycled through seven camera positions four times. All four passes kept 667 forest objects and checked 7,829 near-tree instances per pass, including repeat visits. No duplicate positions within a view or stale bounds were detected. These counts describe the current terrain data and camera route, not fixed limits.

## What already works

- [x] Keyboard remapping, adjustable text size and system reduced-motion support are present. Verify coverage before closing accessibility as a whole.
- [x] Practice drills, retry, ride reports, camera choices and instant replay exist. Replay stores rider motion locally. It does not reproduce the complete environment or audio.
- [x] The branch includes denser distant forest, snow-covered branches, rider and spray changes, public patios, moving guests, lift queues and boot prints. Guests are decorative. They do not change the ski simulation.
- [x] Bluebird, light snow, storm and flat light presets exist. The weather work below extends those presets.
- [x] All five High scenes met the triangle budget. Type checking and production build passed with 1,196 tests passing and one skipped. The 30 HUD cases passed, including full and minimal phone layouts. The full touch HUD now leaves room for the marker beside the music button.
- [x] Ten native GPU captures on Low and the mode smoke check finished without errors, crashes or stuck riders. Peak draws changed from 248 to 228 on Quickdraw, 286 to 273 on Claim Jumper and 291 to 277 on Prospector. The comparison used archived origin/main at `0f1319d`, which reported an aborted hillshade request. The current build did not. The independent review confirmed the sign fade and the first-person hint placement. A thin pole briefly crosses the rider near 18.5 s.
- [x] On the 15 Hz matched-start rerun, Prospector positions matched to the recorded centimetre over 405 frames. The second landing at 23.13 s scored perfect. Kristi's average on-snow pitch movement measured 31.3°/s versus 31.8°/s on main. The lines were close but not identical. In the earlier 10 Hz test the trajectories separated by over 2 m and the camera measurements differed much more.
- [x] All eight combinations of chase and helmet, skis and board, Claim Jumper and Prospector restored the paused rider pose after replay. Replay stepping and Resume passed. Both equipment types completed six keyboard trick drills with clean or perfect landings.

## Controller and linked tricks

- [x] Shape small regular gamepad corrections before applying steering sensitivity. Keep raw throw and rail inputs, full edge, touch and keyboard controls. A held diagonal tuck or brake gets a smaller release threshold until neutral or a change of surface.
- [x] Detect the next feature along travel, including after a switch landing. The side card shows linked count, multiplier, pending points and time left. The clock pauses off snow and runs at quarter speed on the approach. Repeats and scoring rules are unchanged.
- [x] Arc the glove clear of the edge on a same-hand transfer. Use rail drift speed to lead the balance recovery on skis and board. Keep first-person rail hands clear of the sightline. At Quickdraw, cloth ripples within 120 m using the windsock gust.
- [x] Compare ten routes to main 0f1319d and check the mode smoke test. No crashes, stuck windows or page errors. Both riders landed six tricks each. At 20.6 s the park clips showed four linked at ×3 for 9,108 pending. Kristi's first-person paths diverged by over 4 m in three seconds, so repeat that pitch comparison on a matched line.
- [x] Check 30 desktop and emulated phone HUD cases. Stress a long two-grab name at 1280 × 720, 844 × 390 and 390 × 844. Keep the line clock through goal notices.
- [ ] On hardware, compare the pad's first grab click to the second and check diagonal brake release and rail corrections. Repeat the phone checks on a device during sustained play.

## Wind, guests and helmet camera

- [x] Give exposed snow and nearby treetops a shared gust clock. Low caps drifting snow at 49 sites, desktop at 121. The new effects stop under reduced motion. No terrain, trunk collision or handling changes.
- [x] Stagger conversations and nods in the lift lines, ease passing greetings, and keep queue guests in one draw. Check 30 desktop and emulated phone HUD cases. Real phone frame pacing remains open.
- [x] Keep the hands forward over bumps and smooth rapid helmet pitch. The ten-route 10 Hz comparison passed mode smoke but the glades bot hit a tree at 10.7 s on a different approach. Recheck using `--matched-start --fps 30 --no-clips --only glades-any-which-way,first-person-kristis,first-person-board` on both builds. All three paths matched main at every recorded position with no crashes. Kristi's pitch movement fell from 30.6 to 25.5°/s. Juniper board stayed at 5.3°/s.

## Trees, guest models and stop animations

- [x] Join the Low snow caps to their branch tips, stagger the lodgepole crown and soften the frost gradient. Keep the Low tree triangle counts and the 113-triangle full pine. Give guests rounded gear and jackets while keeping their skis planted in conversation. Add a short compression on hard stops and more contour contrast in flat light.
- [x] Build and run the suite. 1,214 tests passed with one skipped. Ten routes and the mode smoke check passed against main 0f1319d. Three matched routes passed at 30 Hz. All 30 HUD cases passed. The final pine tip and frost colour tweaks followed the route captures.
- [x] Low at Stock's Traverse fell from 824,689 to 681,623 triangles against a 750,000 budget. Large distant park snow meshes simplify beyond 195 m and recover full detail within 160 m of their bounding sphere. The separate bistro view at `?at=2490,567,83` drew about 688,000 triangles on Low in a spot check. These counts do not measure sustained phone frame times.

## After the desktop checks

- [ ] Inspect the tight glades turn at 10 to 11 seconds by hand. Compare dark spaces between snow tiers and near-camera fading in motion. Check wind visibility in flat light.
- [ ] Check unnamed cuts and approximate run labels with someone who knows Apex. Leave uncertain names marked as approximate.
- [ ] Review colour-independent trail cues, keyboard navigation, large text and reduced motion across the map, menus, replay and HUD. Verify that new players can start, learn and finish a run without coaching.
- [ ] Verify offline reload after the first visit, the feedback path, save compatibility and beta documentation. Plan an outside playtest with five or more people including Apex regulars. Keep real-phone performance on the separate mobile list.
- [ ] Before public release, verify credits, data attribution, resort naming permission, privacy and launch material. No release is authorized by this checklist.

Photo mode, night skiing, patrol, grooming snowcats and new events remain expansion candidates. Treat them separately from fixes to the existing desktop experience.
