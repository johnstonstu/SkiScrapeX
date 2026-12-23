# Mountain accuracy pass (0.9.54, 2026-11-28)

Stu: "the accuracy of the mountain to real life, and still keeping some fun in the game. We need to double check the runs." This pass checked every run and lift against the sources below. It builds on the whole-mountain pass (0.9.50, `docs/run-names.md`).

## Sources

| Source | Used for | Reached |
|---|---|---|
| LidarBC 2025 1 m bare earth and canopy (the game's own terrain) | Pitch, direction, fall lines, real clearing widths, tree cover on every line | Local data |
| `docs/review/apex-terrain/run-profiles.json` (independent 1 m profiles of 90 runs) | Length, drop, pitch, open width per run | Repo |
| `docs/review/apex-video/` (full watch of Rise & Alpine's Apex video and 44 other clips) | What each run looks like: width, grooming, moguls, trees | Repo |
| remontees-mecaniques.net lift reports, skiresort.info lift list | Lift length, vertical, towers, speed | Web, read 2026-11-28 |
| Wikipedia run list by lift and difficulty | Names and difficulty of every run | Web |
| peakrankings.com, powderhounds.com, Mountain Life (December 2025) | Terrain character, aspect, what is under the quad | Web |
| Apex trail map 2023 (apexresort.com PDF) | Run positions and order, glades, parks | Read at 300 to 600% through the browser on Stu's computer (the cloud cannot reach apexresort.com). Not copied into the repo |

## Lifts

| Lift | Game (LiDAR along the OSM line) | Published | Verdict |
|---|---|---|---|
| Quickdraw | 1,623 to 2,174 m, 551 m vertical, 1,604 m slope length, 14 towers, 5.2 min | 1,602 to 2,180 m, 578 m, 1,547 m (remontees) or 1,615 m (skiresort), 18 towers, 5 min 10 s | Line, length and ride time match. The published base is 21 m lower than the LiDAR at the mapped station, as is the resort's published base (1,575 m against 1,605 m at Stock's). Four towers short |
| Stock's | 1,605 to 1,956 m, 352 m, 1,381 m, 15 towers, 10.1 min | 1,575 to 1,924 m, 349 m, 1,392 m, 17 towers, 10 min 10 s | Vertical and length match within 1%. Two towers short |
| T-Bar | 1,682 to 1,883 m, 201 m, 668 m, 6 towers, 4.6 min | about 1,630 to 1,890 m, 689 m, 7 towers, 5 min | Length matches within 3%. The published elevations are rounded guesses (the same page gives both 260 m and 600 m of vertical). One tower short |
| Magic Carpet | 163 m | 163 m | Match |

Published elevations sit about 20 to 30 m below the LiDAR everywhere while verticals agree, so the game keeps the LiDAR. Tower counts come from OpenStreetMap; the missing towers are not placed because their real positions are unknown.

## Runs

- **Pitch, length and drop:** every mapped run matches its independent 1 m LiDAR profile within 0.5 degrees and 4 m (`tests/runProfiles.test.ts`). Nothing to fix.
- **Direction:** the front face falls north-east, as powderhounds describes ("many of the runs have a north-easterly aspect"), and the Wild Side faces south-east ("south-facing", peakrankings). Grandfather's and Grandmother's are the two flat border runs from the summit, as reviewed.
- **Under the quad:** Mountain Life's locals name the run "directly below the quad chair" as the favourite, where you unload and "drop right into your run, no traverse". That is the West Bank line 0.9.50 built from the unload.
- **Difficulty:** every run matches the official list. Wikipedia rates Grandmother's Trail advanced; the grooming report and both trail maps say blue, which the game keeps.
- **Moguls and grooming:** Gromit, Gunbarrel, Twenty Two and Peashooter are mogul runs in the game, as peakrankings describes them ("standout bump lines"). Chute is groomed ("groomed intermittently", powderhounds).
- **Width (changed):** nine groomers were 30 to 40 m of corduroy inside clearings 60 to 150 m wide. See the table.

| Run | Real clearing (LiDAR median) | Groomed before | Groomed now | Evidence that the width is groomed |
|---|---|---|---|---|
| Okanagan Run | 108 m | about 35 m | about 75 m | "Wide groomed slope above the village" |
| Juniper | 90 to 97 m | 35 m | 64 m | "Wide groomed open upper slope" |
| Ridge Run | 93 m | 28 m | 64 m | "Wide groomed slope", "wide corduroy cruiser" |
| Golden Eagle | 90 m | 20 m | 52 m | "Wide groomed corduroy" |
| Village Traverse | 79 m | 28 m | 56 m | "Groomed, wide gentle traverse" |
| Wild Bill | 63 m | 28 m | 50 m | "Groomed, wide, consistent pitch" |
| Sluice Box | 58 m | 33 m | 46 m | "Wide groomed run" under Stock's |
| Easy Rider | 151 m | 35 m | 80 m | LiDAR only: the Magic Carpet learning slope |
| Adrian's Alley | 112 m | 28 m | 64 m | LiDAR only: the open T-Bar face |
| West Bank (moguls) | 49 m | 30 m | 40 m | "Wide-open bumps such as those under the quad chair" |

## Run character pass (0.9.78, 2026-11-30)

The bump runs off Quickdraw and the T-Bar were one even mogul field each (or smooth). The run footage in `docs/review/apex-video` tells them apart, so each now gets its own field or features (`tests/runCharacter.test.ts`):

| Run | Footage | Before | Now |
|---|---|---|---|
| Gunbarrel | "Heavily moguled ... a real Gunbarrel", long and narrow | Even field: crests about 0.66 m, rows 4.6 m apart | Heavy bumps: crests about 0.8 m, rows 5.4 m apart, deeper troughs |
| Mini-Colorado (L12) | "A tight glade with deep soft moguls", double black | Smooth | Deep bumps (about 0.74 m) in short 4.2 m rows and narrow lanes |
| Hanks | "A narrow corridor ... medium soft moguls"; soft bumps and chop on a powder day | Low chop (0.2 to 0.4 m) | Soft moguls, four fifths of full height like Sunbowl's (crests about 0.53 m) |
| The Pit | "Chopped powder with small-to-medium moguls, ungroomed" | Smooth powder round the drops | Chop, clear of the cliff and the rock band |
| West Bank | Under the chair: "soft irregular traffic bumps (not zipper lines)" | Even field | The same rows (one turn each) with lanes that wander across the run; no taller crests |
| Kristi's Run | "Two jumps built into the course", rebuilt each season (Castanet); NORAM footage: "a blue fence on the skier's right along the whole lane", red padded markers on both edges | Even field; the comp course only while the event ran | The comp lane, its bumps and the top and bottom airs stand all season, with the blue fence and the padded markers |
| Chute | "Lots of little booters everywhere", "small booters at the sides" | Smooth corduroy | Twelve side hits at the edges of the steep hallway |
| Old aerial site (L5) | Local knowledge: "the old aerial site with rollers" | Smooth corduroy | Five rollers on its upper half |

Left as they are, though the footage differs: Tongue (spaced snow-ghost glades, light powder) and Grouse Gulch (an upper bowl funnelling into a gully, ungroomed chop) stay groomed wall to wall (item 3 below). Gunbarrel's "exposed rocks and stumps" are not placed: the Apex Downhill race runs down Gunbarrel and needs a clean line. Under 1% of the run is steeper than 45°, so the steep-face rock in the snow shader hardly shows there either; rocks beside the trail would be a later, separate choice.

## Trail map check (2023 map)

Read zone by zone and compared with the game's lines:

- **Front face, right of the chair looking up:** Grouse Gulch (hard against the chair), Tongue, Hanks, Showboat (short, low), Juniper (two branches), 97 and 97C, Chute (two branches), Poma, Face, then K with K2 below it, Magnum, Gromit, Gunbarrel, Twenty Two and Peashooter hanging off Grandfather's Trail. The game has the same runs in the same order.
- **Left of the chair:** Westbank against the chair from the top, The Pit beside it off Ridge Run, Mini-Colorado further down Ridge Run. Match.
- **The bowl:** Sweet Sue, Tooth/Tusk, Essendale, Toilet Bowl, Crusher, Golden Eagle, The Great Wall and Sunbowl fan down from the ridge and all meet at the top of Stock's. Match, in that order. The map draws one Essendale line; the game has Ward 1 and Ward 2 from the grooming report. Chaser is not on this map.
- **T-Bar side:** Old Mill, Adrian's Alley, Kristi's, the T-Bar with Okanagan Park beside it, Okanagan Run, Claim Jumper and Prospector parks, Wishbone, Chicken Finger, Rookie's Trail. Match. Andi's Alley is not on this map.
- **Wild Side inset:** Any Which Way glades, Jackpot, Wildly Easy (running down and left under Jackpot), Gun Slinger, Shootout, Showdown, Bob's Run and Hang 'em High along the ridge, all down to Grandmother's Trail and on to Stock's. Match.
- **Hidden Gold (changed):** the map paints it as a purple wedge with its point at the Stock's top station, Whipsaw above and Finger below, marked with a black diamond. The game had it on the other side of Whipsaw, west of the top station, in the run-out of the bowl runs. It is now the wedge of trees below the top station between Sluice Box, Finger and Maverick, and OpenStreetMap's unnamed black run from the top station through that wedge is named Hidden Gold and keeps its trees (it was a groomed 30 m corridor with no name). Confidence: medium. The map art is not to scale, so the wedge could also take in the trees south of Maverick.

## Where the game chooses fun over accuracy

1. **The bowl runs are cut lanes.** The LiDAR puts trees over about half of the drawn Essendale Ward 1 and 2, Tooth Tusk and Sweet Sue lines and a quarter of Toilet Bowl. The real runs are a tight tree traverse into an open bowl with saplings (Essendale) and a rock choke into a gully that ends in "steep tight trees" (Tooth, powderhounds). The game clears a 12 to 20 m lane down each so they ski cleanly at speed.
2. **Tooth Tusk's rocks are placed, not surveyed** (0.9.78 bowl pass, #171). The real entrance is a scraped chute with exposed rock where skiers side-slip. The game gives it two rocky gates you can ski through fast or drop off: one about 33 m below the TOOTH/TUSK sign, where the line turns off the traverse and drops in (the LiDAR shows no rock there), and one about 58 m down, where the line drops through a slot in the south wall's rock band (the LiDAR's 56 to 59 degree flanks). Sweet Sue has a rock beside its line at the top of its own band. `RUN_DROPS` in `world/cliffs.ts`.
3. **Blacks are groomed wall to wall where OSM says groomed.** Chute, Tongue, K and Grouse Gulch are groomed "intermittently" in real life. The game always grooms them, which keeps them fast.
4. **No poling.** The 0.9.43 and 0.9.50 passes moved run tops onto the lip so nothing needs a push. The real ridge to the far bowl runs is a flat traverse.
5. **Stock's Traverse and the other cat tracks** stay at cat-track width even where the LiDAR clearing is wider, because that is how they are groomed and filmed. This one is accuracy over fun.
6. **Cornices and pillows in the bowl are found, not surveyed** (0.9.78 bowl pass, #171). The LiDAR is summer bare earth on a 2 m grid, so a wind lip or a pillow is not in it and the bowl's headwall was one smooth sheet. The game finds the rim where Grandmother's ridge rolls over into the headwall (under 24 degrees behind, over 30 and holding) and builds a cornice up to about 2.3 m high along it, on the lee side of the game's prevailing west-north-west wind, with a clean roll-in at least 6 m either side of every run line. Pillows go on the short, sparse firs (1.5 to 9 m, under about half cover) of the open upper headwall, clear of every run. No source confirms a cornice on Apex's bowl rim. `world/naturalFeatures.ts`; knobs in `NATURAL`.
7. **Chute's booters and the aerial site's rollers are placed, not surveyed** (0.9.78 run character pass). The Chute footage shows "lots of little booters everywhere" without saying where, so the game puts twelve small side hits (0.55 to 0.85 m) at the edges of its corduroy, every 37 m and alternating sides, down the steep hallway below the blind rollover, clear of Shoot the Chute's track. Local knowledge calls trace L5 "the old aerial site with rollers"; the game puts five 1.4 m rollers 20 m apart on its moderate upper half, above the Aerial Site park. Their number, size and spacing are guesses. `NATURAL.sideHits` and `NATURAL.rollers` in `world/naturalFeatures.ts`.

## Open questions (need Stu or a newer map)

- **Chaser** shares Crusher's lane in the game (the two lines are 10 to 20 m apart below the lip). It is on the grooming report as a Quickdraw black and not on the 2023 map. Where does it really start and end? Stu (2026-11-28): leave it as it is for now.
- **Andi's Alley** is still unplaced. Wikipedia lists both Adrian's Alley (T-Bar, intermediate) and Andi's Alley (T-Bar, advanced), so they are two runs. Stu (2026-11-28) describes the face off the T-Bar, skier's left to right: the old aerial site with rollers, the man-made mogul course toward the freestyle cabin (Kristi's), a groomed run whose name he is not sure of, trees, then Old Mill. The game and the 2023 map call that groomed run Adrian's Alley. The aerial site lane is LiDAR trace L5 (its lower half is the Aerial Site park) and now starts at the T-Bar unload; Kristi's is now a mogul run. The Timber Tour invitations also name a "Lil' Kristi's" youth mogul course, not placed.
- **Gauntlet, Panhandler and Glade-iator** (Wild Side) are not on the 2023 inset and are still unplaced.
- **Three unnamed OpenStreetMap runs** remain (a blue above Dawdler 1, a green east of Stagecoach and the short link into Gunbarrel).
- **The bowl lines** follow the map's order, but the map is a painting: which gully each one takes is still a LiDAR fall-line draft.
- **Tooth and Tusk** (0.9.78 bowl pass): the sign says TOOTH left and TUSK right, but the game has one line. Which gully does each take, do they rejoin, and is the rocky choke right below the sign or further down at the rock band?
- **A cornice on the bowl rim?** The game builds one along the rim below Grandmother's (between Chaser and Toilet Bowl, and at the Essendale tops). Does the real rim carry one mid-winter, and is it skied or roped off?
- **Open bowl or lanes?** Below the open headwall the LiDAR shows 15 to 20 m forest, so the lower bowl runs are lanes cut through it. Should the lower bowl read as open glades between the runs instead (#171's last check)?
- **The Great Wall:** is it the steep open face between Golden Eagle and Sunbowl (where the unnamed cut L13 runs), or the ridge-top line the map draws?
- **Essendale:** does it start further south, through tight trees, and open lower down?

## Traverse timing (measured 2026-11-28, for the next pass)

Stu: getting from the top of Quickdraw toward Grandfather's Trail and its blacks "takes a while to push". A steering bot on the 0.9.54 build, from a standing start at the unload:

| Route | Holding forward | Not holding forward |
|---|---|---|
| Grandfather's Trail, first 550 m (drops 38 m, about 4 degrees) | 70 s, never above 30 km/h | Does not move at all |
| Grandmother's Trail, first 30 m | 10 s at 14 km/h, then it rolls (65 km/h by 70 s) | Does not move at all |
| West Bank, Grouse Gulch, Ridge Run | Moving within 5 s | Moving within 10 s |
| Stock's Traverse (946 m) | 80 s | 119 s, 22 to 24 km/h |

So the lift line and Ridge Run start well, and the two summit traverses are the dead stretches: about a minute of skating before the first black off Grandfather's Trail. Pole push tops out at 11 m/s (40 km/h) and skating at 5 m/s, which the 4 degree grade barely adds to.

After the glide tracks and booster gates (`world/glide.ts`, same bot, one two-second push then no input): Grandfather's Trail first 550 m in 38 s, Grandmother's Trail first 300 m in 20 s (was 35 s holding forward), Stock's Traverse 900 m in 58 s (was 75 s). This is fun over accuracy: the real traverses need skating.

## GPS lap check (2026-12-01)

A local rider's own Slopes recordings (55 days at Apex), checked against the game's lines with `tools/likeness/` (`slopes_import.py`, then `track_check.py`; see its README). The recordings stay outside the repository; only the results below are kept here. 219 run laps and 187 lift rides fell inside the terrain crop.

Calibration: GPS on a lift should sit on its line, and it does. The T-Bar and Stock's Chair rides sit 1.1 to 1.4 m from their lines, Quickdraw 5.0 m (144 rides). So the frame is right, and an offset of more than about 10 m on a run means something.

What the laps say:

- The network fits. About 95% of the points ridden at speed are within 35 m of a game run line or inside a mapped area. Most runs with three or more laps sit within 2 to 9 m of the laps (Juniper 2.7 m over 27 laps, Stock's Traverse 2.7 m over 62, Rookie's Trail 3.3 m over 38, Chute 8.5 m over 14).
- The LiDAR cut traces are confirmed where they were ridden: L1 1.9 m, L9 4.8 m, L4 8.2 m. Chaser, placed from local knowledge, sits 7.3 m from four laps with a 4 m spread between them.
- The guessed bowl lines (Toilet Bowl, both Essendales, Tooth Tusk, Sweet Sue) have at most two laps each, so the recordings neither confirm nor move them. Two or three laps traverse the Hang 'em High ridge west of the Tooth Tusk line before dropping in.
- Consistent offsets over 10 m: West Bank's old OSM head (part 1) sits 40 m from six laps, but the laps fan across the whole open slope under the chair, so it is a wide run rather than a misplaced line. Hidden Gold sits 10 m from five laps (spread 3.8 m), and Easy Rider 12 m from 11 laps, both inside their run widths.
- Riding the game has no line for: the trees between L9 and L11 left of the chair (many laps, no single line; now Tongue Glades, below), a short tree line from Juniper's top toward Face, and village ski-in paths (left out on purpose).

No run line was moved on the first pass: no line had both enough laps and an offset beyond its own width. The terrain and tree pass below moves one, using the canopy as a second source.

Speeds ridden (median and 90th percentile, km/h, points within 25 m of the run):

| Run | Laps | Median | p90 |
|---|---|---|---|
| Grandfather's Trail | 95 | 33 | 48 |
| Rookie's Trail | 85 | 36 | 46 |
| Stock's Traverse | 64 | 34 | 43 |
| Juniper | 41 | 39 | 58 |
| Wild Bill | 34 | 52 | 63 |
| Motherlode | 20 | 54 | 68 |
| Chute | 19 | 44 | 69 |
| Highway 97 | 21 | 39 | 61 |
| West Bank | 24 | 28 | 44 |
| Tongue | 17 | 25 | 43 |
| Okanagan Run | 8 | 56 | 94 |
| Hanks, K2, Sunbowl (moguls) | 6 each | 21 | 33 to 36 |

Against the game: after the glide tracks a bot covers Grandfather's first 550 m at about 52 km/h and Stock's Traverse at about 56 km/h, well above the 33 to 34 km/h median ridden. That is the fun-over-accuracy choice above, now with a number on it.

### Terrain and tree pass

The same laps, checked for ground shape and tree lines rather than speed (`game/tests/dumpWorldForLikeness.test.ts` dumps the lines with their corridor widths).

- Rolls and break-overs: the recordings' altitude is barometric and good. With each lap's own offset removed, the laps ride the game's 2 m ground to 1.5 m (median per lap), and to 0.7 m per 25 m cell where four or more laps cross. The few cells off by 4 m or more sit on steep faces, where a few metres of GPS drift sideways is several metres of height. So the rolls and break-overs on the ridden runs are where the game has them; nothing was reshaped.
- Moguls can't be seen in GPS. The mogul fields stay as set from footage (`RUN_STYLE`).
- Tree lines: each line run's corridor was compared with the LiDAR canopy clearing it sits in. Where a corridor cuts real forest, it is usually because the line sits off the middle of its clearing, not because it is too wide. A line was moved only where the middle of the clearing and the median of the laps agree:
  - Wild Bill (33 laps): its top 100 m moves 12 m to the skier's left and its lower 150 m 17 m to the right (`RUN_SHIFTS`). The laps now sit 3.4 m from the line instead of 6.7 m, and the share of real forest inside the corridor drops from 14% to 9%.
  - Sweet Louise and Wildly Easy are narrowed to 28 and 24 m (the blue default was 40 m); their clearings are 17 to 30 m and 18 to 20 m.
- Added: Tongue Glades, the spaced trees on the skier's left of Quickdraw near the top (12 laps, 31% canopy; the name is a placeholder), and cut L16, a 5 to 10 m lane from the Stock's top down into the bowl floor (7 laps, 0.5 m from its line).
- Left for later: Chicken Finger and Dawdler 2 sit a few metres off their clearings, below the bar for a move. A loop of about 27 laps west of Grandfather's west end has no run; it is not added until someone confirms what it is.

## Freestyle footage (2026-11-28)

- Nor-Am and Timber Tour invitations (fis-ski.com, freestylebc.ski): the mogul events are "on Kristi's Run", athletes "access the venue from the t-bar" and "must ride the t-bar to the top". Youth moguls run on a separate "Lil' Kristi's". Castanet: "two jumps built into the course", rebuilt from scratch each season. None of the pages gives the course length, width or pitch.
- Global News (2021): the freestyle landing air bag is 14 m by 27 m on a 26 to 28 degree slope. Its position is not given.
- "Apex NORAM, BC's HIDDEN GEM!" (Daniel Tanner, YouTube, 2023 training days): the course starts beside rimed trees at the top of the cut, with blue safety fence and red control gates down one side and soft, deep, evenly spaced bumps. Only a few frames were read.

## Overnight mountain pass (2026-12-23)

A bot rode every named run (`npx vitest run --config tuning/vitest.config.ts tuning/mountainSurvey.test.ts --reporter verbose` in `game/`, with `SURVEY_BOARD=1` for a snowboard) from its top at 8 m/s with no poling. 82 of 95 runs rode clean on skis and 83 on a snowboard. What it flagged and what changed:

| Run | Found | Change |
|---|---|---|
| Unnamed cut L13 | The canopy trace ended climbing 19 m back up the edge of its clearing: a dead end the bot never got out of | The tail drops into The Great Wall 30 m south (open snow, `runOverlay.ts`), and a head joins it from Golden Eagle across 75 m of open snow falling about 8° (`RUN_LINE_FIXES`). It is no longer a loose top |
| Unnamed cut L16 (bowl connector from the Stock's top) | 5 to 7° of untracked powder: a 12 s crawl | Groomed and packed like Grandmother's (`RUN_STYLE`): 26 s became 13 s |
| Unnamed cut L11 | Its head from Tongue is flat powder (it climbs 1.3 m): a 10 s stall | A second way in from Grouse Gulch's head, down 14 m of open snow onto the trace (`entry` in `runOverlay.ts`) |
| Prospector (trace L2) | The run line climbs 19 m between 1790,610 and 1832,690 | Not changed: the Prospector park has its own dogleg line, and parks belong to the freestyle work |
| Golden Eagle, Gromit, Upper Hang 'em High | Slow starts on flat ridge tops (6 to 10 s) | Not changed: they are ridden in from the summit with speed, and the traverse boost stays as it is |
| Hanks, Mini-Colorado, Gunbarrel, Peashooter, K2, West Bank | Airs of 0.6 to 1.0 s at 70 to 85 km/h | Not changed: steep rollovers on mogul runs and the West Bank drop |

From the 2026-12-09 eyesore list, checked in a GPU browser rather than headless stills:

- **Lift lanes:** the paint was an unlit, saturated blue slab, and a pole-and-banner gate stood over each lane. The paint is now a pale, lit blue that shades with the snow, and the gate is gone, as the booster gates went. The arrows, dashed edges and the warning board 100 m up the trail stay.
- **Cream snow:** powder was tinted cream (`#f5f1e8`) and its loose-snow brightening was warm, so every ungroomed run in sun had a yellow cast against the blue-white groomers. Powder is now neutral white.
- **Grey square flecks:** the grit near outcrops and the needle debris under trees were whole hashed cells, so they read as square tiles. They are now soft round flecks at random spots in their cells, and the debris is fainter.
- Not reproduced with a GPU, left as they are: the summit peak label (a floating map label seen from over 150 m, not a board), the Tooth/Tusk boards (lettered on the downhill face), Kristi's blue fence, the Essendale dot (a gold nugget), the Village Traverse and Kristi's seams.
