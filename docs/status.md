# Status

December 12, 2026 · [Freestyle lab](freestyle-progress.md) is a local playtest branch based on 0.9.86 and terrain `49e2e20`. The published version is unchanged.

Updated 2026-11-27 for v0.9.38. Older measurement sections below stay dated. Open work is tracked as GitHub issues with phase labels. Release history is in `CHANGELOG.md`, the plan in `docs/roadmap.md`.

## How the pieces fit

1. `.github/workflows/data.yml` (runs when `scripts/` or `tools/osm/` change, or by hand) installs GDAL, runs `scripts/build-terrain.py` and `tools/osm/export.py`, and force-pushes the outputs to the orphan `data` branch (builds dispatched from another branch go to `data-<branch>` instead): `terrain.json`, `heights.f32`, `heights-2m.u16`, `canopy-cover.u8`, `canopy-height.u8`, `hillshade.png`, `references.json`, `features.json`. The OSM export retries public Overpass mirrors, then the main OSM map API. The job does not push a data branch whose `features.json` is missing, lacks buildings or does not have four lifts, so a failed export leaves the last good build in place. The Pages workflow fails the deploy unless the built `data/features.json` passes the same check.
2. `.github/workflows/site.yml` runs the game and OSM tests on every push to `main`, copies the `data` branch into `game/public/data` and builds. The Pages deploy only runs when the repository variable `PAGES_ENABLED` is `true`.
3. The game loads those files at start (`game/src/world/loadWorld.ts`). If they are missing it shows the synthetic test slopes.

## Game layout

| Path | Role |
| --- | --- |
| `src/sim/surface.ts`, `freestyle.ts`, `rails.ts` | Snow presets (groomed, park, ice, powder, forest) blended under the skis; pop, air rotation with landing snap assist, six grabs, landing grades from equivalent fall height, rail and box sliding with a balance pendulum, trick names and points. Values from `game/research/ski-physics-and-freestyle.md`. |
| `src/sim/` | Fixed 120 Hz ski model. Steering slews toward a heading measured from the local fall line (up to 100°, so traverses and turn-to-stop work on real terrain). Tuck below 5 m/s is a skate push. |
| `src/world/terrainGrid.ts`, `detailChunks.ts` | Grid sampler. `withDetail` adds a 2 m grid on the same origin that the samplers read first (physics, trees, lifts, buildings), falling back to 5 m; `detailChunks.ts` cuts it into 160 m tiles. Height is on the rendered triangle (NE to SW split), normals are bilinear vertex normals so facets do not kick the skier. NaN cells are holes (`null`). |
| `src/world/resort.ts` | Runs and lifts from `features.json` (or `references.json`). Lift ends are ordered by height. Spawn is 40 m down the run nearest the top of Quickdraw, preferring Grandfather's. |
| `src/world/surface.ts` | 2.5 m surface mask: groomed runs with grooming heading, ungroomed runs (mogul, backcountry) as powder, under-canopy snow. |
| `src/world/buildings.ts` | OSM footprints to shells: storeys from tags or building type, stacked from the high side of the lot, gable roof for box-like footprints, flat snowy roof otherwise. Footprint index for collisions. |
| `src/world/forest.ts` | Trees from canopy cover and height per 5 m cell (procedural scatter if canopy is missing). Off runs, 9 m clear of lift lines, under 40°. Trunk index for collisions. |
| `src/world/park.ts` | Park feature library (four tabletop sizes, step-down, rollers, box, flat, down and flat-down rails) as analytic height overlays and rail polylines; six swappable layouts placed along the OSM park lines. Lip and landing angles are absolute and adjusted for the slope. |
| `src/world/cliffs.ts`, `snowDeform.ts`, `runEdges.ts` | Rock drops on West Bank and The Pit (physics and placement); the deformable snow field and the delayed ski stamper; run corridors fitted to the LiDAR clearing. |
| `src/world/snow.ts` | Surface sampler for the sim: groomed runs, parks, open powder (0.35 m) off-piste, heavier shallower snow under canopy, wind crust and rock from `world/exposure.ts`. |
| `src/world/exposure.ts` | Wind exposure per 5 m sample (ridges, windward faces, elevation, tree cover); thresholds shared by the snow shader and the sim. |
| `src/world/apron.ts` | Procedural land around the crop: matches the crop edge, blends into rolling ridges over 1.6 km, extends 5 km. Trees out to 1.8 km. Purely visual; the skier still stops at the crop edge. |
| `src/render/terrain/`, `scenery/`, `rider/` | Terrain mesh with the snow shader (5 m for the whole crop; 2 m tiles within 220 m of the camera, exact inside 140 m and morphing to the 5 m surface beyond, with the 5 m mesh cut out under them; 90/150 m on touch devices), instanced trees with distance LOD (dissolve near the camera), lifts with moving chairs and ride paths, buildings with a shader window grid, trail-head and building signs, sky with clouds, the rider (`rider/skierView.ts`, see the rider notes below). Sun shadows from trees, buildings, lifts and the skier in a 220 m box that follows the skier (snow shader reads the shadow map; `?noshadows` turns them off). |
| `src/fx/` | Snow shader, spray, snowfall and ski tracks (moved from the former `labs/snow-fx`). |
| `src/main.ts`, `src/app/` | Entry and the per-frame `tick` (menus, music, play, world, drawing). `app/game/` holds the shared `GameState`, lift rides, challenge flow, HUD, graphics setup and the frame driver; `app/apexStage.ts` assembles the Apex scene and collision indices; menus, trick feed, storage, version and the `?perf` probe. |
| `src/player/` | Keyboard and touch input, follow, first-person and orbit camera, synthesized sound effects (`sfx/`), adaptive music (`music*.ts`), snow effects glue. |
| `src/ui/` | Minimap and the rider panel (outfit, ski model). |
| `src/tools/` | Rider lab (`rider.html`), sound lab (`sound.html`). |

## Numbers from the current data

- Crop E 286880 to 290100, N 5472800 to 5475440, 644 × 528 samples at 5 m, 1599 to 2176 m.
- Detail: 1608 × 1318 samples at 2 m (uint16 centimetres, 4.2 MB), Gaussian sigma 1.5 m at 1 m before averaging, so boulders and stumps under the snowpack are smoothed out. It agrees with the 5 m grid to 3 cm at shared points and adds about 9 cm RMS of relief (99.9th percentile 0.7 m): cat tracks, banks and gullies. Bot runs on it match the 5 m results within noise.
- Canopy: mean cover 45%. The game plants about 137,000 trees and draws a distance-thinned subset.
- OSM: 67 runs, 4 lifts (Quickdraw, Stock's, T-Bar, Magic Carpet), 31 towers.
- Grandfather's Trail is 4.5 km and ends at the T-Bar base. The Apex test's steering bot gets from the top of Quickdraw to the T-Bar base in about 6.5 minutes at up to about 50 km/h.

## Research

- `game/research/apex-references.md`: videos, webcams, lift specs, terrain parks, village and landmark references for making places recognizable.
- `game/research/ski-physics-and-freestyle.md`: carving, powder and terrain-park models with sources, control mapping for desktop and mobile, and a proposed model for the physics pass.

## Decisions

- The run ends at the bottom terminal of any lift, not only chairs, because Grandfather's ends at the T-Bar base. Every lift returns you to the top of Quickdraw for now.
- Trees come from LidarBC canopy rather than OSM woods. Positions inside a 5 m cell are random, so treat collisions as approximate.
- The old standalone terrain viewer and `labs/snow-fx` demo were folded into the game (orbit camera with <kbd>C</kbd>).

## Physics pass (2026-11-21)

- Carving: edge rolls on at 260°/s, grip capped per surface, chatter near the grip limit (camera shake, vibration on Android), short washout well past it.
- Powder: sink from the Lind and Sanders compaction law (0.30 m standing, about 0.10 m at 10 m/s), compaction drag (worse when skidding) and plow drag, slower yaw in deep snow, a tap of Jump is a bounce, skating is weak when bogged down. Powder skis float more.
- Freestyle: lips launch from a look-ahead normal check; landings graded perfect, clean, sketchy or crash by equivalent fall height (0.8, 1.5, 3 m) and rotation error; switch landings ride away switch. Combos bank after 3 s on the ground; repeats score half.
- Tuned with `npm run tune` (bots on eight real runs, open powder and every park layout). Results on 2026-11-21: blues and blacks average 40 to 56 km/h with a 65 km/h cap and no washouts at moderate speed; open powder stalls below about 5° (realistic) but a bounce or skate gets you out; kickers land clean or sketchy inside their sign speeds and crash well above them. Changes from the first pass: washout only past a grip ratio of 2.5 with more than 40° of edge, chatter needs 30° of edge, compaction drag fades at walking pace, skate in deep snow 60%, clean landing up to 1.8 m EFH and sketchy to 3.5 m, rail capture reach 0.6 m with a 0.5 s re-catch cooldown (fixed a capture loop), gentler balance, big roller 3 m.
- An approach hint shows the next jump's speed window and turns green, blue (slow) or red (fast).
- Not tuned by a human yet. Kicker design speeds are on the feature signs; overshooting a jump lands flat and crashes, which is realistic but harsh.

## Chair 9 FM radio and pocket player (2026-11-25, 0.9.28)

- Three CC0 songs from OpenGameArt in `public/audio/music/cc0/` (Black Diamond and Funked Up by Joth, Happy Synths by 3xBlast), on the radio as instrumentals and credited in `game/THIRD_PARTY_NOTICES.md`.
- Eight generated songs (ElevenLabs Music v2.5 via Higgsfield, lyrics written for the game): two instrumentals for Tracks (First Chair for ambient and cruise, Cold Smoke for drive and freestyle) and six joke songs for the new Radio source. Licence checked against Higgsfield's terms (see `game/THIRD_PARTY_NOTICES.md`).
- Pocket player (`src/ui/pocketPlayer.ts`): P, the music button or the Pause menu opens it from the bottom right (top right under the buttons on touch). It shows title, artist, progress and the current lyric line, with previous, play/pause and next, one button that cycles the playlist (Shuffle all, Sing-along, Instrumental), a Lyrics on/off button and a ☰ Songs list of every song in the game (the eight bundled files and four named synth songs: Corduroy, Tree Well, Bluebird, Night Groom, which are fixed seeds of the procedural music in `src/player/musicLibrary.ts`). Picking a song switches the source to suit it. `[` and `]` (or D-pad left and right; restart moved to the pause menu on controllers) skip with it closed, and a "now playing" tab peeks out when a song starts. Previous restarts a song after 3 s, as on real players.
- Lyrics: one karaoke line low in the middle while skiing, words filling as they are sung; on lifts a bubble beside the rider's head that flips sides to stay on screen. Settings, Sound, Lyrics or the player's Lyrics button turns them off. Songs pause while a menu is open so the lyrics stay in step.
- Timing: `tools/lyrics/align.mjs` matches a Whisper transcript (ffmpeg's whisper filter, `ggml-base.en`) to the known lyrics; `lyrics.html` on the dev server checks them by ear and re-times lines by tapping. Igloo Party's vocals are chopped and only its first three lines are timed.
- Pure and tested: the shuffle bag and previous rule (`src/player/radio.ts`, `tests/radio.test.ts`), lyric lookup and word fill (`src/player/lyrics.ts`, `tests/lyrics.test.ts`), and a check that every manifest file exists and every lyrics file parses.

## Adaptive music (2026-11-25, 0.9.22)

- On by default. Settings has Music (on or off), Music source (Procedural, Tracks or Radio) and Music volume; the Sound button mutes it too.
- Four moods: ambient (lifts, menus, standing still), cruise, drive (steeps and speed) and freestyle (park snow, rails, long air, landed tricks). The choice is pure and tested (`src/player/musicState.ts`, `tests/music.test.ts`), with hysteresis: Schmitt bands on speed and slope, a per-mood confirm time, a minimum dwell of 4 s, a 6 s freestyle hold, and the mood held through crashes.
- Procedural: one key, scale and tempo per session (`musicScore.ts`), eight stems (pad, bass, kick, snare, hat, perc, arp, stab), a 16th-step scheduler on the audio clock that changes mood only on bar lines (`musicClock.ts`), stem levels cross-fading over about a beat. Speed opens a low-pass inside a mood.
- Tracks: `public/audio/music/tracks.json`, fetched only when Tracks or Radio is picked. A score track gets the mood as a filter and level.
- Ducks under crashes and hard landings; suspends while the tab is hidden and resumes on return or on the next key or tap.

## Controls and feel pass (2026-11-21, third pass)

- Steering: heading is a map bearing solved onto the slope, so crossing a steep fall line no longer twists the skis. Keyboard steering turns relative to the current heading; committed edges at speed get extra turn support on steep faces. Key ramp is quicker (rise 8, release 10).
- Switch: landing backwards rides away switch until you stop.
- Flats: forward pushes with poles and skates below 18 km/h and tucks above it. Tuck drag only applies when actually tucking at speed.
- Powder: deeper than 0.35 m is softer (more sink, less drag per unit sink).
- Moguls: staggered bumps on OSM runs tagged as moguls (`world/moguls.ts`, `render/mogulView.ts`) with an open shoulder each side.
- Sound (0.9.52): every effect is synthesized in Web Audio (`src/player/sfx/`), with no audio downloads. Snow by surface (glide, carve, skid, ice scrape, powder rush, chatter), stereo wind, landings, crashes, trees, rails, chairlift and T-bar, places (village, station, forest, summit) and interface chimes. Started by the first gesture (either end of a touch), mute and volume remembered, asleep while hidden. Hear each one at `sound.html`.
- Esc pauses. Input clears on blur so keys cannot stick. Lift fast-forward keeps the rider on the same chair (`tests/lifts.test.ts`).

## Steeps, rider and freestyle pass (2026-11-21, fifth pass)

- Physics: see `game/research/controls-physics-review.md`. Ski yaw is the faster of the sidecut rate and a leg pivot (not capped by grip); grip is the edge's holding capacity in g; the cutting force turns the path by cos(attack) and brakes by sin(attack); a released traverse keeps a 22° uphill edge. `tuning/steep.test.ts` probes 20° to 45° planar slopes. Speed on steeps now follows how far across the hill turns finish (about 30 km/h on 45° when finishing near 85°).
- Rider (`render/rider/skierView.ts`): rebuilt from lathe-turned parts, baggy or slim fit, helmet or beanie, gaiter. Body inclination from the carve load (scaled 0.72, capped 41°), angulation, counter-rotation toward the fall line, pole plant on each edge change, real tuck, landing absorb, switch look-back, rail pose with balance sway, two-bone IK for legs and arms so grabs reach the skis. `rider.html` is a pose lab.
- Scenery models in code (2026-12-23): the lifts, chair riders, trees, parked cars, street lamps, snowmobile, nugget, race crowd, skis, bindings and boots were rebuilt in code (`render/models/`), and the Inn got full balconies, doors and window bars. The Blender lifts below are no longer loaded.
- Scenery models (2026-11-25): the lifts (Quickdraw, Stock's, T-bar) and two hero buildings (Gunbarrel Saloon, Apex Mountain Inn) are modelled in Blender from photos (`tools/blender/build_lifts.py`, `build_buildings.py`; references in `game/research/scenery-references.md`) and loaded before the stage is built (`render/scenery/sceneryAssets.ts`). Lifts GLB 410 kB; buildings GLB about 1 MB. The code-built versions remain the fallback.
- Rider model (2026-11-24): the body is a skinned GLB built in Blender (`tools/blender/build_rider.py`, see the handoff), bound to the same joints the animation drives. Five jackets (shell, park rat, racer, hoodie, puffer), three pants (baggy, slim, race), three gloves (mitts, gloves, pipe gloves) and three headwear (helmet, beanie, cap), each with a baked normal map and a colour mask, so every palette colour still works. Cloth physics (`render/rider/clothPhysics.ts`): the hem front and back, hood, drawstrings and pom swing toward apparent gravity plus airflow through damped springs; loose fabric flutters in the shader at speed. Snow sticks to the clothes after crashes and from deep powder and fades (`render/rider/riderSnow.ts`, shaded in `garmentMaterial.ts`). Wrists bend toward the pole. Per rider, 75 meshes and 21.3k triangles became 31 meshes and about 15k triangles depending on the outfit (the rest are skis, boots and poles). The GLB is about 0.57 MB of meshopt-compressed geometry (0.9.39; it was 3.3 MB with every outfit's maps inside), and each outfit's maps load on first use, about 0.5 MB for the default outfit.
- Freestyle: truck driver (K+S) and nose (K+W) grabs with style multipliers on grab points; landing ring from `landingSpot` in `sim/freestyle.ts`, green when the rotation lines up.

## Runs, trees, village, creator and corks (2026-11-21, sixth pass)

- Runs: `scripts/detect-runs.py` traces cleared corridors in canopy-cover inside the resort boundary that OSM does not map. The reviewed 21 (W1 to W6 on the south side below Hang'em High, likely Wildside; L1 to L15 elsewhere) live in `world/runOverlay.ts` and are loaded with the OSM runs. Key map: `docs/runs-overlay.png`. The Wildside cuts got their trail-map names in 0.9.18; traces with no known name are "Unnamed cut L…" and stay out of run challenges.
- Trees: `pickSpecies` in `world/forest.ts` (elevation and canopy height) and six shapes in `render/treeShapes.ts`. Near chunks feed one instanced pool per species; far chunks keep a tinted stand-in, and past `mid` they merge into 768 m tiles, one draw per tile (0.9.39).
- Village: `world/village.ts` (lots from flat treeless ground by plowed roads, cars at 60%, decks on the downhill wall, Billy Goat Hut beside the Quickdraw top) and `render/villageView.ts`.
- Creator: ski top-sheet graphics (canvas textures on UV'd skis), jacket accent, backpack.
- Freestyle: pitch during a spin over 3 rad/s tilts the spin axis (`air.cork`); 540+ held 0.25 s is a Cork, 1080+ held 0.7 s a Double Cork (points x1.35 and x1.7); landing corked adds up to 70° of flip error. Rail entry is a 0.2 s visual pop and swing.

## Performance (0.8.8 work, 2026-11-23, headless SwiftShader, 1280 × 720)

Draw calls and triangles (with the shadow pass) at the five standard spots, from `game/scripts/perf-spots.mjs`. Frame times are not meaningful headless; counts are. "0.8.8 wip" is `graphics-auto` after merging the sign meshes; its High and Medium rows and the park spot on Low are still to measure.

| Spot | 0.8.6 Low | 0.8.7 Low | 0.8.8 wip Low | 0.8.6 High | 0.8.7 High |
|---|---|---|---|---|---|
| Start | 240 · 760k | 369 · 893k | 264 · 910k | 271 · 1.40M | 401 · 1.53M |
| Village | 533 · 950k | 799 · 1.09M | 523 · 1.11M | 573 · 1.76M | 840 · 1.90M |
| Forest | 168 · 856k | 217 · 1.08M | 204 · 985k | 198 · 1.74M | 241 · 1.90M |
| Summit | 236 · 585k | 327 · 703k | 261 · 734k | 270 · 1.27M | 363 · 1.39M |
| Park | 185 · 779k | 257 · 921k | | 212 · 1.73M | 282 · 1.85M |

- 0.8.7 added about 90 to 270 draw calls per spot. Most came from the new trail-head boards (four meshes each) and the boundary signs (three each); merging their static parts per material brought Low back near 0.8.6.
- Load time on High roughly doubled in 0.8.7 (village 10.5 s to 22 s headless); not yet investigated.
- Still over the Low budget in `docs/workplan.md` (250 calls, 0.9 M triangles): the village (523 calls; buildings, cars and decks) and the triangle count at most spots. Next candidates: other skiers' riders (about 25 meshes each), village props, and the 0.8.7 terrain and tree changes.

## Performance (v0.5.0, headless Chrome with a software GPU, 1280 × 720)

Measured with `?perf` at five spots (start, village, forest, summit, park). Software rendering makes frame times meaningless; compare counts.

| | Desktop | Touch (`?touch`) |
| --- | --- | --- |
| Draw calls | 170 to 430 | 145 to 400 |
| Triangles (incl. shadow pass) | 1.4 to 1.7 M | 0.73 to 0.87 M |
| JS heap | 190 to 205 MB | 140 to 160 MB |
| Load (data plus scene build) | about 2.3 s | about 2.0 s |

Largest remaining costs: the full-crop 5 m terrain mesh (680k triangles in one call on desktop), far forest batches (one draw per chunk inside `mid`; one per 768 m tile beyond since 0.9.39), and the rider (about 50 small meshes, drawn twice with shadows).

## Open issues

- Playtested by Stu through 0.9.33; still wanted: other Apex regulars. Landmarks are from OSM and the LidarBC terrain only.
- Run widths are guessed from difficulty (11 to 16 m half-width). OSM run areas are not mapped at Apex, so edges are approximate.
- The 2 m detail is smoothed for snowpack with one fixed sigma. Real snow fills gullies more than it rounds ridges; a fill pass (raise concave cells) could follow a playtest.
- Trees, lifts and buildings sit on the 2 m ground; far away the 5 m mesh can be up to about 0.5 m off, which is not visible at that distance.
- Park names for the two unnamed OSM park ways (Prospector, Okanagan Park) and "Park" (Little Nuggets) are guesses.
- Rails: hop-friendlier capture (0.8.13), crouch→extend entry and soft step-off (0.8.15). Approach camera/HUD assist and wider multi-lane spacing in 0.8.16.
- Map: hover tip + click trip on trail map and HUD minimap (0.8.15).
- Crashes: tumble + yard-sale (0.8.11), directional tumble and gear re-attach on get-up (0.8.17); buildings/signs on `beginCrash`. Washout tip-in removed in 0.8.12. World-space gear pickups still open (#61). Landing EFH leeway 0.8.13; powder 0.8.14.
- Feel depth (0.9.0): optional plant/landing/latch WAV layers, idle/cruise hand sway, weather gusts; Low quality skips village cars/decks.
- Graphics budgets (0.9.1): Medium village mid + prop distance cull; quality anisotropy and forest density; High wider terrain detail ring.
- Feel leftovers (0.9.2): bundled sample WAVs, flat-light HUD cue, NPC near-miss audio/rumble, rail press arm poses.
- World gear pickups (0.9.3): hard crashes drop skis/poles/board to collect; soft crashes stay visual-only gather (#61 largely closed).
- Building LOD + cheaper findLots + High shadow reach 160 m (0.9.4); 0.9.1 village/forest budgets unchanged.
- Structure (0.9.5): autoCap / graphicsFail modules; rider Spring, double-pole, crash and sit poses extracted. Full ski-pose / tick split still deferred.
- Wider groomers + lift clearings (0.9.6): easy/mid/adv half-widths 22/20/15; lift cut 14 m half, terminals 20 m.
- Tree snow / summit ghosts (0.9.7): heavier branch snow + far frost tint; more rime pillars above 2080 m.
- Stock's green terminals + seat fallbacks; Quickdraw Uni polish (0.9.8).
- Thicker village roof snow + near chimneys; timber place boards (0.9.9). Sky presets already shipped earlier and were left alone.
- T-bar drive/return split, portal towers, Magic Carpet rails, Quickdraw maze hint (0.9.10).
- Ragged run edges + deeper mogul crests with cast shadows (0.9.11).
- Modest Saloon + Inn hero massing (gable/snow/porch/board) without a photo rebuild (0.9.12).
- Edge saplings inside clear corridors + summit wind-scour ice/rock above ~2100 m ASL (0.9.13).
- Terrain blending (0.9.14): wind-exposure field drives summit crust and rock (shader and sim), organic patch edges, outcrop slope rock, corduroy cross-fade at run seams. Not yet seen on a real GPU by Stu; steep cliff outcrops not screenshot-checked.
- Summit, towers and windows (0.9.15): windows on all building LODs, Billy Goat Hut on its OSM footprint (other summit shells dropped in `world/corrections.ts`), telecom towers on Beaconsfield and Apex Mountain (`world/telecom.ts`).
- Deep snow, drops and fitted runs (0.9.16): deformable trenches and berms around the player (drawn on Medium and High, read by the sim everywhere), West Bank moguls and tower drop, The Pit cliff and rock band, LiDAR-fitted run corridors, edge saplings only at real edges, fall-line corduroy, window detail, upload and streaming performance fixes. Not yet profiled on a real GPU.
- Arrivals, unloads, parks and rider feel (0.9.17): free ski opens on the Quickdraw chair, arrival camera shot, T-bar and carpet step-aside unloads, carpet follows the ground, instant trenches, pole push vs graded tuck, gravity-relative lean, Aerial Site / Prospector (L2) / Claim Jumper XL parks, antialiased windows.
- Run pass A (0.9.18): five upper Quickdraw south-face runs and Wildly Easy from the research handoff, the Wildside traces named, Upper and Lower splits, saved medals follow renames.
- Deep snow fixes (0.9.19): trench uploads reach the GPU as they form, softer pole plant.
- Blender rider (0.9.20): skinned GLB body with jacket, pants, glove and headwear styles, cloth physics and snow that sticks to clothes; 31 meshes and about 15k triangles per rider.
- Blender scenery (0.9.21): Quickdraw, Stock's and T-Bar modelled from photos, Gunbarrel Saloon and Apex Mountain Inn hero buildings; two-groove groomer tracks.
- Adaptive music (0.9.22), see the section above.
- Runs pass B (0.9.23): four trail-map glades with fall-line lanes, moguls and chop from the footage, packed Grandmother's, Quickdraw-top snow fencing, tests against the handoff's LiDAR run profiles, chunked mogul meshes.
- Apex events (0.9.24): Downhill, Shoot the Chute, Slalom, Teck Open GS, Kristi's Moguls, Aerials and Match Your Time, with start gates, gate grades, a racing line assist and ghosts. Course props appear only during the event.
- UI and UX pass (0.9.25): frosted glass menus, new HUD, title, pause and results screens; arrow keys drive every menu.
- Rider legs (0.9.26, 0.9.27): true hinge knees, a lighter standing stance, legs that incline into the turn, a wider skating push.
- Chair 9 FM (0.9.28), see the section above.
- Crash poses stay on the snow (0.9.29), with a rider clipping test.
- Race day fixes (0.9.30): finish run-out, no-progress DNF, groomed race lines, no trick cards in races.
- Physics tuning (0.9.31) from `game/tuning/physlab.test.ts`: faster tuck, slower edge roll, keyboard edge eased by speed, realistic hockey stops, frame-rate independent key taps.
- Rider lean follows the physics (0.9.32, 0.9.34): full lean and angulation that builds with edge, chest down the fall line, a snowboard stance of its own, drawn at 80% of the physics lean on the board.
- Race starts, gates, moguls and lift tops (0.9.33): hold through the count, FIS-sized gate panels, pivoting mogul comp autopilot, unloads onto open snow, lift shacks reach the ground.
- Mobile pass (0.9.35 to 0.9.37): a minimal in-run screen on touch (Settings, Screen while skiing), phone layouts for Runs, Rider, Challenges and Pause, 44 px tap targets, touch controls that follow the input in use, `dvh` sizing, fullscreen, a web app manifest for the home screen and Screen Wake Lock. Checked at iPhone SE, iPhone 15 and iPad sizes in a browser; not yet on a real phone (#50).
- Lighter village and smaller first download (0.9.38): park hardware batched into one mesh per material (village spot about 415 draws on Low, 465 on High), lean two-cone trees on Low, the rider model loads after the height grids, a packed horizon and gzip canopy (about 9.1 MB to 5.2 MB before the title), a title progress bar.
- Tuck drag raised in 0.8.11 (0.42 m²); re-check equilibrium on Gunbarrel / Grandfather's after a playtest.
- Buildings are shells from OSM footprints with guessed heights (only 10 of 147 have tagged storeys), apart from the Blender-modelled Gunbarrel Saloon and Apex Mountain Inn. No interiors.
- Roads are stamped as packed snow. Parking lots, cars and decks come from the LiDAR (`world/village.ts`); most other village details in #38 are still to do.
- Mobile performance is untested on real devices. Touch devices get fewer trees, lower pixel ratio, fewer particles and the Low profile, which from 0.8.7 turns shadows off unless Settings → Shadows is On.
- The horizon is real NRCan MRDEM 30 m terrain and canopy out to about 12 km (`scripts/build-horizon.py`, run by the data workflow). Without it the game falls back to procedural hills.
- About 20 runs the resort grooms were missing from OSM. 21 cleared corridors are traced from LiDAR; the Wildside ones are named from the trail map (0.9.18) and the rest without a known name stay "Unnamed cut L…". Gladed runs with sparse trees are not detected, so the four glades are drawn from the handoff polygons instead (0.9.23).
- OSM tags Beaconsfield Mountain with 2247 m, which is Apex Mountain's height. The game labels peaks from the LiDAR instead (about 2176 m).
- `npm audit` is clean since vitest 5 (0.8.x).
