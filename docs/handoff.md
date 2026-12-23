# Development notes

Practical notes for anyone (human or agent) picking up the code. Read them with [README.md](../README.md), [docs/status.md](status.md), [docs/roadmap.md](roadmap.md) and [AGENTS.md](../AGENTS.md).

## Workflow

For the Apex polish checkpoint on `codex/apex-sparkle`, start with the [desktop checklist](desktop-checklist.md). It covers the local playtest menu, measured results and remaining checks. Prioritize feedback from physical controllers, phones and longer desktop runs. Recheck the brief branch fade at 10.4 seconds in Any Which Way before adjusting forest detail again.

For the controller and park milestone, start with the [freestyle log](freestyle-progress.md). It records the matching terrain, direct practice links, test commands and remaining hands-on checks.

- Feature work happens on branches. `main` only moves at milestones the maintainer has played; each merge bumps `game/package.json`, adds a `CHANGELOG.md` entry and gets a `vX.Y.Z` tag. The `Tag release` workflow creates the tag on the merge commit when the version changes, with the changelog heading as its message.
- Run `npm test` and `npm run build` in `game/` before pushing.
- Generated terrain is never on `main`. The **Build Apex data** workflow builds LidarBC terrain and canopy, the NRCan MRDEM horizon and the OSM export, and force-pushes them to the orphan `data` branch. The OSM step retries public Overpass mirrors, then the main OSM map API. If that export is not usable the job fails and the data branch keeps its last good build. The Pages build will not deploy unless the built `features.json` has buildings and four lifts. Fetch the data branch for local work:

  ```
  git fetch origin data && git --work-tree=game/public/data checkout FETCH_HEAD -- . && git reset -q
  ```

- **Test and deploy** runs the tests on every push to `main`. It then deploys to GitHub Pages (https://johnstonstu.github.io/SkiScrapeX/). The deploy is gated on the repository variable `PAGES_ENABLED=true`, which is set, with Pages using GitHub Actions as its source.

- **Pull request checks** tests and builds pull requests to `main` with Apex data and runs the OSM tests.

## Testing without a GPU

- Headless Chrome with SwiftShader renders at a few frames per second, so input-timing scripts are imprecise. Rely on the unit tests and `npm run tune` (the tuning bots) for physics, and use screenshots for looks.
- `?test` exposes the scene, skier, challenge, goals and other skiers on `window.__game` for scripted smoke tests.

## Graphics levels and old hardware

- Auto picks Low, Medium or High from the graphics chip the browser reports (`src/app/hardware.ts`, unit tested against real renderer strings). The choice and its reason are logged to the console at start-up ("SkiScrapex graphics: ...") and shown in Settings next to Auto.
- Auto never goes above a per-machine limit in `localStorage` (`skiscrapex.autoCap`). A GPU reset (WebGL context lost) or a median frame rate under 24 fps while skiing lowers it; picking a level by hand clears it.
- Chrome switches WebGL off for the whole browser after repeated GPU resets. The game then shows "3D graphics are not available"; only quitting and reopening the browser clears it.
- Expensive shader work belongs behind a quality flag. The close-up snow detail is `SNOW_DETAIL` in `src/fx/snow/SnowMaterial.ts`, off on Low.
- Light and atmosphere (0.9.49) live in `src/render/atmosphere.ts` and `src/fx/atmosphere.ts`. `installAtmosphere()` replaces three's fog chunks once at start-up, so every built-in material and the snow shader share one aerial haze (thicker low down, warmer toward the sun) and drifting cloud shadows. The colour grade is `CustomToneMapping` (Khronos Neutral plus a small contrast, saturation and split-tone curve), so it costs no extra pass. The shared uniforms are Float32Arrays because three copies them by reference when it clones a material's uniforms; a custom `ShaderMaterial` that includes the fog chunks without them falls back to plain exp fog.
- Graphics passes add no draw calls unless they say so. Compare draw calls and triangles with `scripts/perf-spots.mjs` before and after.
- To see a real GPU (headless Chrome only has SwiftShader), run Claude Code with `claude --chrome` and the Claude extension signed in, then read the console from the maintainer's Chrome.

## Sound

- `src/player/sfx/mix.ts` is the sound design as numbers: it maps the sim state to gains and filter frequencies for each layer (`snowMix`, `windMix`, `landingImpact`, `crashImpact`, `sceneMix`). It is pure and tested in `tests/sfx.test.ts`. Tune the feel here.
- `src/player/sfx/engine.ts` builds the Web Audio graph and plays one-shots (`burst` is filtered noise, `tone` is a decaying oscillator). It runs on any `BaseAudioContext`. World sounds go through a bus that a menu silences; interface sounds bypass it. Low, ringing sounds (tree trunks, tower sheaves) are tones, because a narrow band of noise is too quiet to hear.
- `src/player/audio.ts` owns the page's `AudioContext`: the first-gesture start, the Sound button, the volume and sleeping while hidden. `src/app/soundScene.ts` works out where the rider is (village, station, forest, summit) a few times a second.
- Voices: `src/player/sfx/voice.ts` is a small Klatt-style formant synthesizer, written sample by sample because what makes a voice sound human is per cycle (jitter, shimmer, vocal fry, breath in puffs with each opening). A sound is an `Utterance`: keys over time for pitch, voicing, breath, hiss and mouth shape, eased between. `speak()` is pure given its `random`, so tests measure it; the engine makes voices a frame or two ahead within 2 ms a frame (`queueVoice`) and plays them at exact times. Keep the first resonance above the pitch (the synthesizer enforces 1.12 times f0): tuned onto the note, a high whoop rings its fundamental alone and reads as a whistle or an owl. Held flat on a high top note, two-beat shouts read as a rooster crowing.
- Rider voice: `src/player/sfx/riderVoice.ts` writes each sound (`riderKeys`) and decides when to make one (`createRiderDirector`, rules in `RIDER_RULES`: chances, cooldowns, effort for hard breathing). The engine feeds it every frame and plays its cues on `riderBus` (`RIDER_VOICE_LEVEL`). Settings, Sound, Rider voice turns it off. Tested in `tests/riderVoice.test.ts`.
- Chair riders: `src/player/sfx/crowd.ts` plans a cheer (`planCheer`) and writes each shout for the voice (`shoutKeys`, `woohooKeys`, `whistleKeys`; all pure, tested in `tests/chairCheer.test.ts`). `engine.chairCheer(plan, x, y, z)` plays it through an HRTF panner at a camera-space position and returns a handle to move it. `src/app/chairCheer.ts` holds the rules (which landing earns what, range, the quiet gap) and `src/app/game/chairCrowd.ts` picks the chairs and keeps each cheer on its chair. The riders themselves, and `ridersNear` / `chairSeat` / `cheer`, are in `render/scenery/liftView.ts` (`CHAIR_OCCUPANCY` sets how busy the lifts are). Overall loudness is `CHEER_LEVEL` in the engine.
- Hooks: `sound.update(skier, lifts.rideSound())` each frame, `sound.treeHit`, `sound.nearMiss`, `sound.ui(kind)`. Cards from the trick feed chime through `sfx/cards.ts`.
- Sound lab: `sound.html` plays the scripted moments in `src/tools/soundScenarios.ts` and has sliders for the snow and wind. `window.renderScenario(id)` renders one offline with seeded noise and returns the samples, which is how the review clips were made (headless Chromium, written to WAV). Add a scenario when adding a sound.
- Optional recorded one-shots in `game/public/audio/` (`plant.wav`, `landing.wav`, `latch.wav`) are layered quietly on the synthesized ones.

## Rider lab

- `rider.html?pose=tuck,carve-left` shows only those poses; add `&anim` to play them.
- `rider.html?sim` runs the real sim through linked turns behind the follow camera (`pitch`, `period`, `cap` km/h, `fov`, `style=tight`); `window.__step(frames)` steps it frame by frame for review screenshots.
- Outfit URL keys: `jacketStyle` (shell, parkrat, racer, hoodie, puffer, anorak), `pantsStyle` (baggy, slim, race, bib), `gloves` (mitt, glove, pipe), `headwear` (helmet, visor, beanie, pom, bucket, cap), colours as hex without `#`. `cx`, `cy`, `cz` and `ty` move the camera for close-ups. `default` ignores the saved outfit; `noskin` shows the old code-built rider.

## Rider model (Blender)

- The rider's body is `game/public/models/rider.glb`, built by `tools/blender/build_rider.py`. The script makes an armature on the game's bind pose, every garment style as one skinned mesh, bakes a normal map (from a displaced high-detail copy: folds, seams, zips, quilting, knit) and a mask (R accent, G trim, B ambient occlusion), and exports the GLB. It runs in its own scene and takes about a minute. Then run `npm run pack:rider` in `game/`: `scripts/pack-rider.mjs` moves the maps out to `public/models/rider/*.jpg`, quantizes normals, tangents, UVs and weights, and meshopt-compresses the geometry (3.3 MB to about 0.57 MB). The game fetches a garment's maps the first time a rider wears it; the Rider & gear menu fetches the whole wardrobe when it opens.
- Rebuild from the Blender MCP or Blender's Python console: `ns = {"REPO": r"<repo>"}; exec(open(r"<repo>/tools/blender/build_rider.py").read(), ns); ns["build_all"]()`. From a shell: `blender --background --python tools/blender/build_rider.py -- <repo>`.
- The joints come from `tools/blender/rig_rest.json`. If you move a joint or change the bind pose in `skierModel.ts`, regenerate it with `UPDATE_RIG_REST=1 npx vitest run tests/riderRest.test.ts` in `game/`, then rebuild the GLB. `tests/riderAsset.test.ts` fails if the GLB and the rig drift apart.
- In the game, `render/rider/riderSkin.ts` binds each garment to the rig's own bones (matched by name), so `skierView.ts` animates it unchanged. The code-built rider is the fallback while the GLB loads, if it fails, and in unit tests.
- To add a style: add an entry to `GARMENTS` (shape) and the `masks` and `fabric_detail` functions (colour regions and normal detail), rebuild, then add the style to the lists in `riderSkin.ts` and the rider panel.
- To review a change without a GPU, render an outfit in a skiing stance from four sides after `build_all` in the same namespace: `exec(open(r"<repo>/tools/blender/review_rider.py").read(), ns); ns["review"]({"jacket": "shell", "pants": "baggy", "gloves": "mitt", "headwear": "helmet"}, r"<out.png>", closeup=False)`. It shades garments the way the game does (mask colours, normal map, AO).
- Styles in the GLB: jackets shell, parkrat, racer, hoodie, puffer, anorak (a boxy pullover: half zip under a storm flap, kangaroo pouch with a flap, folded hood, side zip); pants baggy, slim, race, bib (everything above the waist is sized to sit inside every jacket, the racer being the tightest; its chest and back panels and straps follow the spine and chest); headwear helmet, visor (a helmet with its own lens, a `lens` material piece like the goggles'), beanie, pom (tall chunky knit, big pom on the `pom` bone), bucket, cap.
- Goggles come in two meshes with the same frame and lens (a toric lens standing proud of the frame on a rim): `head_goggles`, whose strap runs round the head just outside a beanie's cuff, for beanie and pom; and `head_goggles_helmet`, whose strap runs round the outside of the `head_helmet` shell with a clip at the back. The visor helmet takes neither. If the helmet shell or a hat's cuff changes size, change the strap radii in `head_part` to match.
- `jacket_onepiece` is a one-piece suit (torso, sleeves and legs in one mesh, built by `onepiece`; its spec has `onepiece=True`) worn with no pants. It follows the torso and leg bones by distance and uses no hem bones. Belt, chevron yoke and leg hem guards are placed by `SUIT_BELT`, `suit_yoke` and `SUIT_GUARD`.
- `head_hair` is a rigid shell of short hair from the temples round the back, for the hats that leave the head bare (beanie, pom, bucket, cap; not the helmets). It sits inside every hat's crown and the snug goggle strap and just outside the gaiter. `head_goggles_snug` is the plain goggles with the strap hugging the head over the hair, below the cap's crown, for the cap and the bucket hat (the beanie and pom keep `head_goggles`).
- Hands: each `gloves_*` mesh is modelled as a fist round a pole grip and carries four shape keys (glTF morph targets) `relax_L`, `relax_R`, `open_L`, `open_R`, each moving one hand; drive them so relax + open stays at or under 1 per hand. `gloves(kind, shape)` builds every shape with the same calls (`HAND_SHAPES`, `finger_chain`) so the vertices match one to one, and `add_hand_keys` stores them after triangulation. Unwrap, masks and weights use the grip; the normal and occlusion bakes use the open hand (`bake_copy`), because in the grip the insides of the fingers lie against the palm. The export keeps morph targets on (`export_morph`); no other garment may have shape keys (`tests/riderAsset.test.ts` checks).
- `review_rider.py` also takes `closeup="hand"`, `shape_keys={"open_L": 1.0}` and an optional `"goggles"` entry in the outfit (default: what the game pairs with the headwear); `review_hands("mitt", r"<out.png>")` renders one glove style in its three shapes.
- Grabs: `foldForGrab` in `skierView.ts` searches the back (pitch, roll, twist) and the gear (lift, tilt, edge roll) for the cheapest pose where the hand reaches its grab point (`grabSpecsFor`) and the knees stay off the chest. Costs and limits are `GRAB_COST` and `GRAB_LIMITS`; `tests/riderGrabs.test.ts` checks every grab reaches.
- Rider lab: `?snow` starts each rider snow-covered (crash patches and powder up the legs) so the snow shader can be checked; it fades as it would in game.

## Rider clipping check

- `tests/riderClipping.test.ts` poses the real skinned garments from `rider.glb` in every rider lab pose (`src/tools/riderPoses.ts`) and measures how deep one body part's cloth cuts into another, or into the snow. The measure is in `src/render/rider/riderClipping.ts`: each body part has a core capsule sized from the slimmest garment, a garment vertex belongs to its heaviest joint, and depth counts only past what the bind pose already had. Neighbouring parts (and the waist over the hip sockets) are not checked against each other.
- Today's clipping is recorded per pose and pair in `tests/riderClipping.json`. The test fails when a pair clips more than 0.5 cm deeper than its budget, or a new pair clips more than 1 cm.
- Print the table: `RIDER_CLIP_REPORT=1 npx vitest run tests/riderClipping.test.ts` in `game/`. After a deliberate fix or a pose change, record new budgets with `UPDATE_RIDER_CLIP=1` and check the diff of the JSON: fixed pairs should drop out.
- To see where: `rider.html?clip` draws red points on the offending vertices of the worn outfit and puts the worst depth under each label. Add `&pose=mute-grab` for one pose, `&anim` to watch it move.
- Not covered: the small cloth sway in the garment shader (`loose`) and boots, skis and poles, which are not skinned.
- `tests/riderBoots.test.ts` checks the other way a pose breaks: every shin must end at its boot (within 2 cm) in every lab pose, on skis and on a snowboard. In crashes, `keepSkisInReach` in `skierCrashPose.ts` pulls a thrown ski back toward its hip when the leg cannot reach it.

## Scenery models (code and Blender)

- Scenery modelled in code (`game/src/render/models/`): lifts (`quickdraw.ts`, `stocks.ts`, `tbar.ts`, shared parts in `liftParts.ts`), chair riders, parked cars, street lamps, trees, the snowmobile, the nugget, the race crowd and the Inn's balconies and windows (`innDetail.ts`). `modelKit.ts` builds each object as one painted geometry: vertex colours plus a `surface` attribute (tint share, gloss), so one material draws it. Repeated objects have a detailed version near the camera and a light one far away. Lifts keep the old frames: chairs hang from the grip at the origin, towers stand on the ground with the rope at 11 m (7 m for the T-bar) and 2.6 m either side, terminals sit under the bullwheel with +Z down the line. `userData.hood` meshes hide when the camera is inside the station; `userData.apart` keeps a station out of the merged lift mesh so it can be culled. Check triangles with `scripts/perf-spots.mjs`: the village view is the tightest on High and Medium.
- The older Blender lifts (`tools/blender/build_lifts.py`, `lifts.glb`, `tests/liftAssets.test.ts`) are kept for reference; the game no longer loads them.
- Hero buildings: `tools/blender/build_buildings.py` exports `buildings.glb`, modelled on the footprints in `tools/blender/footprints.json` (regenerate with `UPDATE_FOOTPRINTS=1 npx vitest run tests/heroFootprints.test.ts` in `game/` after the data changes). `buildingView.ts` swaps the shell for the model by OSM name (`MODELLED`), at the footprint centroid on the lowest ground. `tests/buildingAssets.test.ts` checks each model stays on its footprint.
- Other buildings are procedural. `world/buildingStyle.ts` types each footprint (chalet, lodge, townhouse row, shed or the fire hall), picks its cladding, window pattern, chimneys, dormers and balconies, and `placeEntrance` puts the front door on the wall facing the nearest road. `render/scenery/buildingView.ts` draws them dressed in 320 m clusters (inside 260 m of the camera, one draw call each) over one plain mesh of every shell, whose vertex shader drops the clusters drawn dressed (`aCluster` and the `hide` flags), so the plain village is always one draw. Siding, windows, doors, shop fronts and plinths are drawn in `buildingShader.ts` from three vertex attributes (`aWall`, `aFace`, `aBuild`, described at the top of that file); on Low a `BUILDING_LITE` define leaves out the fine patterns. Props from `world/villageProps.ts` (racks, tables, woodpiles and the like) go into the same meshes (`buildingProps.ts`) and are solids of kind `prop`, which riders in the air clear. The colour grade crushes dark shade, so the building shader adds snow bounce light (`BOUNCE`) to walls; check shaded faces as well as sunlit ones. Tests: `tests/villageDetail.test.ts`.
- Shared geometry helpers are in `tools/blender/scenery_kit.py`. Run any build like the rider: `ns = {"REPO": r"<repo>"}; exec(open(r"<repo>/tools/blender/build_lifts.py").read(), ns); ns["build_lifts"]()`.
- Review renders: after a build, `exec(open(r"<repo>/tools/blender/review_scenery.py").read(), ns); ns["review_asset"]("gunbarrel", r"<out.png>", distance=58, height=14, target_height=4)`. They cull back faces like the game, so an inward-facing wall shows up as missing.
- Keep metalness low on scenery materials: the game has no environment reflections, so strongly metallic surfaces render black.

## Apex events

- Events are defined as data in `game/src/world/events.ts` (`EVENTS`). Each one has:
  - course legs stitched from run lines, by their names after `applyCorrections` (Kristi's is "Kristi's Run"), or a park with `park: true`;
  - gates: `downhill` on the line, or `gs` and `slalom` alternating either side;
  - the radar trap and split clocks;
  - a crash rule, the pace bot's speed cap, and what stands at the finish.
- History and sources are in `docs/review/apex-events/game-event-ideas.md`.
- Formats:
  - `race`: one run.
  - `twoRun`: combined time.
  - `match`: the gap between two runs.
  - `moguls` and `aerials`: judged, on points.
- An event is a `kind: 'event'` challenge (`app/session.ts`). A missed gate disqualifies; there is no time penalty. Race events start the clock at GO (`session.startClock`).
- The race system lives in three places:
  - `app/race.ts`: the start gate, gate grades, the line assist and speed kicks. Pure.
  - `app/raceDirector.ts`: drives them from the frame loop.
  - `app/ghost.ts`: best-run ghosts, stored in localStorage as `skiscrapex.ghost.<id>`.
- The line assist only pulls a turn the player already commits to. `aimGate` switches to the next gate 4 m early.
- Moguls:
  - `world/mogulCourse.ts` builds the lane, the zipper bumps, the turns (one per bump) and two air ramps.
  - `app/moguls.ts` is the rhythm state machine and autopilot.
  - `app/compDirector.ts` turns steering into taps and overrides the skier's steer, tuck and brake on the snow, leaving the air to the player.
  - The bumps go into the terrain through `stage.setEventTerrain` (a `bumpField` from `world/moguls.ts`) and come out when the event ends.
- Aerials use `stage.eventLayout('Aerial Site', 'aerial')`, which is not saved. `app/judging.ts` has the DD and form maths.
- The props (`render/scenery/eventView.ts`) are built in `goals.activate` only when that event starts, and removed when it ends:
  - start house and wand, gates, split and radar boards, nets;
  - finish arch and fencing, the crowd, parked cars, the timing hut;
  - the ghost and the mogul mesh.
  - Free ski never has them.
- Tests: `tests/events.test.ts` races every gated event on the real map with a key-tapping racer plus the assist. `tests/moguls.test.ts` runs the comp with perfect taps (no crash, top speed, air off both ramps) and the Aerial Site kickers.
- With `?test`, `window.__game.startEvent('kristis-moguls')` starts an event directly (dismiss the title screen first).

## URL parameters

| Parameter | Effect |
|---|---|
| `?dev` | Test slopes instead of Apex |
| `?touch` | Force touch controls |
| `?noshadows` | Shadows off |
| `?at=x,z,headingDeg,kmh` | Start somewhere else on the crop, rolling at kmh if given (Retry approach and Copy ride report use it) |
| `?pace=full\|half\|off` | Speed into jumps (park run-in pace and lip trim) for one load, not saved |
| `?spinfinish=on\|off` | Spin finishing (rotation timed to the landing) for one load, not saved |
| `?aircam=travel\|hold` | Camera in the air follows travel or holds the takeoff heading, for one load, not saved |
| `?ride=quickdraw` | Start on a lift |
| `?park=claim` | Start at a terrain park |
| `?perf` | Load-phase and frame timing on `window.__perf` |
| `?test` | Smoke-test handles on `window.__game` (scene, skier, challenge, goals, NPCs, deformable snow, `startEvent(id)`) |
| `?quality=low\|medium\|high` | Try a graphics level for one load without saving it (the deep-snow patch needs Medium or High) |

Review links (`?dev`, `?park`, `?ride`, `?at`, `?perf`) skip the title screen.

### Playtest telemetry (test builds only)

A build made with `VITE_TELEMETRY=1` records how it is played (inputs, rider state, camera, menus, frame time) and saves it to the preview artifact's database or a download. The live build has no recorder in it. Format, what is recorded and the report script are in [telemetry.md](telemetry.md).

### Menu to skiing (0.9.56)

- Free ski from the title goes through `ui/dropIn.ts` (skis or snowboard and one of the starter riders in `app/riders.ts`) once per page load, then `lifts.arriveByChair()`.
- The opening film is a lift ride with `ride.opening` set (`app/game/liftRide.ts`). `arrivalShot` holds two camera shots through `rig.holdShot(position, look, cut, fov)`: `chairShot` rides with the chair until `OPENING_CUT` metres from the top, then `groundShotPosition` waits low behind the ready spot with `groundLens` opening as the rider approaches. The maths is in `app/game/arrival.ts` and has no Three.js. `ui/cinematic.ts` owns the bars, the place card, Skip and hiding the HUD (`body.cinematic`, then `body.hud-enter`).
- Chairs unload along `unloadPath`: straight down the ramp, then one round turn to the facing `chooseExit` picked. The ready spot is the end of that turn (`exit.stop`), not `exit.spot`. If buildings or trees block every radius it falls back to the old straight glide and pivot.
- `app/hints.ts` owns the `#help` line: free-ski prompts, saved under `skiscrapex.hints`. Clear that key to see them again.
- Capturing the film headless needs frame-stepped time: override `requestAnimationFrame` and `performance.now`, and step `document.getAnimations()` by hand, or the CSS card and bars run on wall-clock time while SwiftShader renders at about one frame a second.

## Menus, controllers and prompts (0.9.70)

- The input last used decides what the screen says. `main.ts` keeps three body classes up to date: `pad-navigation` (a controller was used last), `pad-ps` (it reports itself as a PlayStation pad) and `touch`. `ui/prompts.css` shows or hides on those, so nothing re-renders when the player changes device.
- Write prompts with `ui/prompts.ts`: `key('Esc', 'b')` for a key cap with its controller button, `padKey('a')` for a controller button alone, `forInput({ keys, pad, touch })` for wording that differs. In static markup use `<kbd class="for-keys">` and `<kbd class="for-pad" data-btn="b">`. A plain `<kbd>` on a button counts as keyboard only and hides on a controller and on touch.
- Menu focus is in `app/menuNavigation.ts`. By default a direction goes to the nearest control. A long list opts in to row steps with `data-nav="list"` on the container, `data-nav-row` on each row's button (controls after it belong to that row and are reached with right), `data-nav-group` on sections (LB and RB jump between them) and `data-nav-start` on the control to open on. Runs & parks (`app/menus.ts`) is the example.
- Testing without a pad: override `navigator.getGamepads` in Playwright with an object whose `buttons` and `axes` you set between frames (standard mapping: A 0, B 1, LB 4, RB 5, View 8, Start 9, D-pad 12 to 15). Firefox reports some pads with a non-standard mapping on Linux and macOS; the game assumes the standard one.

## HUD slots

The corners hold the run and clock, speed, pause, map and touch buttons. `game/src/ui/hudLayout.ts` stacks temporary cards around them a few times a second. The park cue leads the top stack, followed by the marker note, course cue, coaching card and notifications. The lift bar, run card, controls hint, beat strip and sing-along stack from the bottom. Scores and park notices sit at the right edge. The minimap collapses to its location label during a linked park line, and general coaching waits until the line clears. Centred notices may fade overlapping cards (`.hud-yield`) when space above the rider runs out. A new HUD element joins by adding its selector to `FIXED`, `TOP` or `BOTTOM`. The accompanying rules are in `ui/hudSlots.css`.

Check it with `node scripts/hud-overlaps.mjs dist [shots-dir]` after `npm run build` (or pass the `npm run dev` URL). It opens 1280x720, 1920x1080, 760x560, minimal desktop, and phone landscape and portrait with both screens, shows a tip, a lift ride and a trick over the park cue, and exits 1 when two HUD boxes overlap.

## Music

- `src/player/musicState.ts` picks the mood (pure, thresholds in `MUSIC_TUNING`); `musicClock.ts` is the bar scheduler; `musicScore.ts` the key, progression, patterns and the per-mood stem mix (`MOOD_MIX`); `musicVoices.ts` the synths; `music.ts` the Web Audio graph, track player and settings glue.
- `window.skiMusic()` returns the current source, mood, wanted mood, the mood of the last scheduled bar, intensity, key and tempo, track and AudioContext state. Use it with `?at=` and `?park=` to check the mood changes (ambient when standing, drive at about `?at=1906,1512,233` held in a tuck, freestyle on `?park=p`). The in-app browser runs at about one frame a second, so moods change slower there than in play.
- To add tracks, see `game/public/audio/music/README.md`. Credit each in `game/THIRD_PARTY_NOTICES.md`.

## Where to tune

- Ski physics: `PHYSICS` in `src/sim/constants.ts`, surfaces in `src/sim/surface.ts`.
- Provisional feel numbers from 0.9.40 (Stu accepted them for now on 2026-11-27, open to change if the feel is not right in play). Each is marked "guess" in the code:
  - Steering: `maxTraverseDeg` 86, `turnAroundSpeed` 1.5 m/s, `maxLeadDeg` 16, `carveAssist` 1.3 fading over `carveAssistKmh` 45 to 85, in `PHYSICS`.
  - Snow: `washoutRatio` per surface (groomed 4.5, park 4, ice 2.2, rock 2.4, powder and forest 99, so they never wash out), ice `latMax` 1.2, `powderTurnDepth` 0.2.
  - Hop 180 (0.9.57, all guesses): the `hop180*` entries in `FREESTYLE` (`src/sim/freestyle.ts`): `hop180Pop` 1.9 m/s, `hop180RateMax` 11 rad/s, `hop180MaxAir` 0.75 s (longer airs spin by hand), `hop180SwitchCharge` 0.4 (crouch needed from forward; 0 would make any tap with a direction go switch), `hop180Windup` and `hop180Late` (timing forgiveness), `hop180Points` 60. A hop that lands early finishes on the snow through `SkiState.pivot`: the physics rides the finished heading and the drawn heading catches up. `tuning/switch180.test.ts` prints the table of plays; `tests/hop180.test.ts` guards it.
  - Trees: `HARD_HIT` 8 m/s, `BRUSH_LOSS` and `CLEAR_LINE` in `src/world/treeSkiing.ts`, and `crashGraceTime` 2.5 s.
  - Controls and camera: `STICK_VERTICAL_SHARE` 0.7 in `src/player/input.ts`, and the steady camera rate (1.0) and fall-line pull in `src/player/followCamera.ts`.
- Follow camera framing (0.9.58): `FOLLOW` in `src/player/followCamera.ts`. `slopeClearance` (height kept over the slope), `bumpLift`, `bumpBack`, `bumpAhead` and `gradeLookBumps` (moguls and chop), `approachLift`, `airLift` and `landingLook` (jumps), `hopSeconds` (how long off the snow before a mogul hop counts as air). `CAMERA_LIFT` in `src/player/camera.ts` is the Camera height setting. Not yet played by a human. `tests/cameraFraming.test.ts` prints the old and new framing side by side on three mogul runs and three parks.
  - Two-stick skis (0.9.79, experimental, all guesses): `LEGS` in `src/sim/legs.ts` and `FLICK` in `src/player/twoStick.ts`. The mapping, every knob and what to feel for are in `game/research/two-stick-skiing.md`; `tuning/twoStick.test.ts` prints the probe tables.
  - Before changing any of them, compare with `npm run tune`: `tuning/inputs.test.ts` (keys, pad and touch, each snow, camera) and `tuning/trees.test.ts`.
- Rider stance (0.9.53, `skierView.ts`): `BOARD_LEAN_PAST` (how far the body leans past the board before the board rolls with it), `BOARD_LEAN_HEEL` and `BOARD_MAX_INCLINE`, `BOARD_TORSO_HEEL` and `BOARD_TORSO_TOE` (jackknife and bow), `BOARD_PELVIS_SHARE`, `BOARD_HEEL_CROUCH` and `BOARD_TOE_CROUCH`, `MAX_COUNTER`. `stillBlend` and `hingeBlend` ease the standing pose and the back's hinge; `resting` eases the edge to the uphill side below walking pace. `crashSpin` is in `skierCrashPose.ts`. Review with `rider.html?sim&action=tour&cam=back` (add `model=snowboard`); `tests/riderDepth.test.ts` guards them. Note that `tests/riderTurns.test.ts` and `tests/riderCarry.test.ts` step the sim once per 60 Hz frame, which is half real time.
- Rider carry (0.9.51, all in `src/render/rider/skierView.ts`): `CARRY_REACH` (elbow bend), `CARRY_LIFT` and `PITCH_HAND_LIFT` (hand height), `POLE_CARRY_BACK` and `POLE_CARRY_OUT` (pole hang), `HAND_HZ` and `HAND_ZETA` (hand follow-through), `TURN_HOLD_DECAY` (crouch held through the crossover), `SKI_HINGE` and `SKI_HINGE_FLEX` (forward hinge). `tests/riderCarry.test.ts` and `tests/riderTurns.test.ts` guard them; `rider.html?sim&cam=back|front|side` shows them.
- Freestyle: `FREESTYLE` in `src/sim/freestyle.ts`, kicker and rail specs in `src/world/park.ts`.
- Music: `MUSIC_TUNING` in `src/player/musicState.ts` (when moods change), `MOOD_MIX` and the patterns in `src/player/musicScore.ts` (how they sound).
- Medal targets: the pace bot in `src/world/challenges.ts` (times) and `parkTargets` (park scores).
- Apex facts the OSM data gets wrong: `src/world/corrections.ts` (including `RUN_STYLE`: moguls, chop, packed and widths per run); traced runs: `src/world/runOverlay.ts`.
- Look: haze visibility, sun glow and cloud shadow per weather in `src/render/weather.ts`; haze height falloff (`ATMOSPHERE.params`) in `src/fx/atmosphere.ts`; the colour grade (`GRADE_GLSL`) and the sky light strength for the rider and metal (`scene.environmentIntensity` in `main.ts`, 0.55) in `src/render/atmosphere.ts`; snow shade colour (`shadeTint`) and the forest shade past the shadow map in `src/fx/snow/SnowMaterial.ts`.
- Glades: polygons and lane spacing in `src/world/glades.ts`. Mogul and chop shapes: `BUMPS` in `src/world/moguls.ts`; how far and how finely they are drawn per level: `MOGUL_DETAIL` in `src/render/terrain/mogulView.ts`. Summit fence and Tooth/Tusk signpost: `src/world/landmarks.ts`.
- `tests/runProfiles.test.ts` compares every run with the research handoff's LiDAR profiles; if a run's line or width changes, it says which run and by how much. Sources are in `docs/apex-sources.md` and `docs/run-names.md`.
- Visual gaps from comparing v0.8.0 with real Apex footage are listed in [docs/review/apex-visual-improvements.md](review/apex-visual-improvements.md), with the captures beside it. That list is a proposal for triage. It is not a scheduled milestone, and the items are not implemented, apart from the `features.json` pipeline fix described above.

For the snowboard animation pass, use `rider.html?sim&model=snowboard` for linked turns. Add `&action=tuck` to review the tuck in motion or `&action=ollie` for a repeating ollie with a grab. For held edge poses, open `rider.html?model=snowboard&pose=heel-side,toe-side`.
