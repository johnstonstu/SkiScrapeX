# Changelog

SkiScrapex uses [semantic versioning](https://semver.org/). Until 1.0 the minor number marks a milestone and the patch number a fix release; anything may change between minors. Each milestone is a merge to `main` with a `vX.Y.Z` tag. The version lives in `game/package.json` and shows in the pause menu.

## Unreleased (backcountry): Binoculars

Backcountry phase. Stu, 2026-11-30: "some sort of like binocular feature that lets you look and like teleport to where you're looking kind of thing and then drop in from there." Only on the `backcountry` branch; takes the next free version number when it merges. Not played by a person yet.

### Added

- **Binoculars on the backcountry.** Raise them anywhere you are standing in free ride (V, Back/View or L3 on a pad, the binoculars button on touch; T and Back open them in place of the runs list there). Physics waits while they are up. They open looking at the summit from below, or down the fall line from up top.
- **Scan and zoom**: 1.3x to 22x. Keys: WASD or arrows, or drag with the mouse; Z / X or the wheel zoom. Pad: either stick, RT / LT zoom. Touch: drag, pinch or the - / + buttons. Aim slows as you zoom in.
- **Flick between starts**: Q / E, LB / RB, or the arrow buttons on touch swing the glasses to the next start round the circle and frame it. The reticle snaps to a start when the aim passes close to it, even one behind a ridge (the card says so). Hidden starts are left out of the flick but snap when you can see them ("Spotted").
- **Or pick any open snow.** The aim is cast onto the snow; a spot that is too flat (under 8 degrees), rock (over 47), on or just below a cliff, lip or pillow drop, on a built hit, in the park lane, in the trees, or off the map moves to the nearest safe snow within 36 m, or turns the reticle red with the reason. The card names the zone ("Pillows · Off piste · 33° · 640 m").
- **Drop in** (Enter, Space, A, or the Drop in button): a short fade, then you start there facing down the fall line at a roll. R restarts from that spot, so a line found through the glasses can be lapped.
- `app/binoculars.ts` holds the aiming and safety rules with no screen in them; `app/game/binocularsMode.ts` is the screen. `tests/binoculars.test.ts` aims at every start from the hut, flicks round all of them, finds the hidden start from where it can be seen, and drops a test rider at every spot from a sweep of aims from three places: all safe by the rules, and all ride away.

## 0.9.72 (unreleased): Backcountry, lines off the ridge

Backcountry phase. Stu, 2026-11-29, after riding the grey mountain: "the mtn could use some more variety of the chutes and steep slopes with different pillows features gullies and natural rolls but keeping things steep ... It just kind of feels like one just flat, big pitch right now with not a lot of options to drop in from." And on the park: "some like park features could be distributed out and about in the natural phase of things. Just a couple more like natural / unnatural looking kind of lips in places would be kind of cool." Still plain grey, still only on the `backcountry` branch. Not played by a person yet. Takes 0.9.72 because 0.9.70 and 0.9.71 are in use on branches headed for main.

### Changed

- **Six lines off the ridge in place of one profile wall to wall.** West spines, The Hourglass, Main face, The Trench, Dogleg couloirs and East shoulder each have their own pitch profile from the ridge to the park shelf, so the pitch changes down a line and from one line to the next. Every line has a stretch over 38 degrees and a bench or roll under 25 to break it up. The ground between two lines blends them, and where one gives way to the next wanders so nothing is a ruled edge.
- **Taller: 1,680 m from the summit to the hut** (was 1,490). The extra height is all in the upper mountain, which is 1,700 m long on the map at a mean 34.5 degrees. 73% of the snow between the ridge and the shelf is steeper than 30 degrees. The glades, gully, runout and park are as they were.
- **The upper mountain is a wide face, not a bowl.** The side walls now start 700 m from the main line up high and close in below the park shelf, so the lines run straight down the map and still gather at the hut. The main line no longer wanders above the shelf.
- **The park shelf is a bench at the top of the park only.** Elsewhere the lines run on into the glades.
- The sled track runs up the west side and along a wider ridge crest (30 m) to the summit, behind the drop-ins. The crest carries on east past the summit, falling gently, to reach the east lines.
- Rock shows from 48 degrees (was 43), so the 45 degree chutes hold snow and only the ribs are rock.

### Added

- **A terrain kit in the designer file.** `design.ts` now places shapes by position and size: chutes (width, length, rib height, bend, narrows), steep gullies, spine walls, mound fields (pillows, mushrooms, knolls are one shape at three sizes), pillow lines, wind lips, cornices, cliffs and built hits. A new feature is one line.
- **Seven chutes, none the same**: three summit chutes of 27 to 58 m, The Hourglass (66 m in, a 22 m narrows, wide out, 436 m long at 45 degrees) and three dogleg couloirs of 24 to 42 m that bend around rock, one with a 4.5 m drop where it lets go.
- **Two steep gullies**: The Trench, 700 m at 34 degrees from under the ridge with banks to turn on, and a shorter one under the cliff band on the west.
- **Spine walls** on the west line and the main face, each spine its own height.
- **Mushrooms and knolls**: bigger separate mounds on the aprons and the snowfield. About half carry a snow lip block on the nose so they throw you (35 of them).
- **Six pillow lines**: staircases of 5 to 8 drops straight down the fall line. Small pillows carry on into the top of the trees.
- **Eleven wind lips** where a bench or a roll breaks into the pitch below, four cornices along the ridge, and three more cliffs (8 and 10.5 m under the east snowfield).
- **Built hits out on the natural lines**: ten park jumps at seven spots, on the benches where a line eases before it drops away (`placeBackcountryFeatures` in `app/backcountryLineup.ts`). They use the park's own jumps, signs and speed cue.
- **A drop-in for each line** on the ridge, plus starts at the open face, cliff band, pillows and park top. `backcountry.json` gains `lines` (a path and the pitch of each stretch) and `hits`.
- **Wind crust drawn on the ribs, spines, knolls and roll-overs**, so the shape of the hill can be read. Drawn only: the snow rides the same everywhere until the snow-on-steeps pass.

### Checked

- A test rider goes down each of the six lines from its own drop-in to the hut at a held 70 km/h: 236 to 273 s, 2 to 8 airs each, no crashes. Summit to hut on the main line is 238 s. The marked cliffs give 1.1 to 1.9 s of air and all are ridden away from.
- In the real game, headless: every drop-in loads and rides, the hits show their signs and speed cue. 160 draw calls and about 600k triangles on Low (was 164 and 540k).

### Second pass: ribs, natural lips, more ways in

Built 2026-11-30 on top of the above, before anyone has ridden it, to push further on "one flat big pitch" and "not a lot of options to drop in from".

- **Ribs and runnels down the whole upper mountain.** Fall-line ribs about 95 m apart and up to 7 m high, with finer 2 m runnels inside them, so no line is one flat sheet from side to side. Every cross-section of every line now has 4 m or more of relief. They fade out on the built hits' benches and past 1,080 m out on the walls.
- **70 natural lips found on the roll-overs.** The generator looks for spots where the finished hill breaks away at least 5 degrees steeper onto a 24 to 44 degree landing, with an open run-in above, and stands a lip there: 1.3 to 3.2 m high and 10 to 32 m wide, a sharper break getting a bigger lip. 24 of them are kickers (6 to 10 m wide, 2.4 to 3.6 m tall, short run-in), the "unnatural looking" ones. They keep clear of every other drop, hit, start, the park and the sled track. New drop kinds `natural` and `kicker` in `backcountry.json`.
- **Five more chutes**: a narrow couloir out on each wall past the outermost lines (23 m with a 20 m choke on the west, 26 m on the east), The Slot (21 m) off the ridge between the West spines and the summit chutes, a dogleg off the West spines bench and a choked slot through the Hourglass's lower pitch.
- **Three more steep gullies**: one under each wall couloir and a shallow one through the East shoulder's knolls.
- **Seven more starts**: West wall couloir, East wall couloir, The Slot, Spine bench, Hanging snowfield, Trench bench, and a hidden one at the far east gully. The bench starts sit above the built hits so they can be lapped. 17 starts in all.
- Checked: all 20 backcountry tests pass (5 new). A rider aimed at each natural lip at riding speed is thrown off all 70 (up to 2.7 s of air) with no crashes. Every new start rides to the valley with no crashes. The six lines, summit to hut and the marked cliffs ride as before. In the real game, headless: the wall couloir and The Slot load and ride.

### Third pass: the snowmobile

Stu, 2026-11-30: "for the backcountry, I think that we need to add the snowmobile, get that going into it." Built in code (no Blender model yet), not played by a person yet.

- **A snowmobile to get back up.** It waits at the hut at the foot of the sled track. Stop next to it and press E (controller Y / △, or tap the prompt) to get on; stop anywhere else and the same button calls it to you after a short fade. Stop and press it again to get off: you step off beside it facing downhill, and it stays parked where you left it. Any restart, marker return or drop-in ends a ride the same way.
- **It drives anywhere the snow allows.** W / RT / stick up is throttle, S / LT / stick down brakes, and from a stop reverses. Power limited (about 110 km/h on the flat, 70 on the sled track grade, 50 up a 30 degree face) and grip limited: past about 35 degrees the track spins and it slides back, so the chutes stay out of reach. It needs speed to turn, holds a side slope to about 43 degrees, flies off crests, stops dead at trees, cliff faces and blocks, and stops at the map edge.
- **Ride up the track.** Enter (controller B / ○, or the prompt) drives the sled track by itself at four times speed, slowing for the hairpins: hut to summit in about two minutes of play. Steer or brake to take over.
- **The sled**: a long-track mountain sled built from shapes (hood, windscreen, bars, seat, tunnel, running boards, two skis on spindles, a track whose lugs move with it), with the rider's own skis or board strapped on a rack on the tunnel. The bars and skis turn with the steering; landings compress the suspension. The rider sits astride, boots on the boards, hands on the grips, leaning into turns.
- **Sound**: a synthesized two-stroke that revs with the track speed and throttle, plus track noise; heard from a parked or nearby sled too.
- **It leaves a track** in the deformable snow (Medium and up).
- The follow camera turns with the sled while you drive (the steady style holds the view down the hill, which is wrong going up). The controls guide has a Snowmobile row.
- Checked: 9 new tests. On the generated mountain the autopilot rides the whole 11.8 km track from the hut to the summit in 458 s of game time with no knocks and never stalls; with the throttle pinned it climbs the open face from the park top by more than 150 m in a minute.

### Fourth pass: one combined build, snow lips, sled feel

Stu, 2026-11-30: "keep working on the new terrain and the snowmobile and everything else". The terrain passes, the snowmobile and the binoculars in one build. Not played by a person yet; every new feel number below is a first guess for the review pass.

- **Lips, cornices, rollers, pillows and the natural lips and kickers are snow now**, not grey blocks. Each is drawn as a drift in the hill's own snow (same light, sparkle, wind crust and fog as the slope): it follows the top you ride exactly, rolls over the lip into a steep rounded face and flares into the landing, and its sides fall away into the snow. Steep parts take a cool tint so a lip reads from below. Only the cliff band is rock. The physics is unchanged (`render/terrain/snowFormView.ts`, numbers in `SNOW_FORM`).
- **The snowmobile turns on its grip.** It used to turn on rails at any speed. Now the skis and track bring it round up to about 0.9 g, the bars can ask 20% more, and the rest is a drift: the tail steps out, snow fans off the skis, and the slide scrubs speed. At walking pace nothing changes; flat out a full-lock turn drifts 3 to 8 m/s sideways. The turn rate builds and eases instead of snapping (`SLED.yawResponse`, `driftMargin`, `driftScrub`).
- **In the air the gas lifts the sled's nose and the brake drops it**; land with the nose far off and it lands harder (`airNoseUp`, `airNoseDown`, `pitchKnock`). The body rolls a little out of hard turns.
- **Pillows are round snow domes.** The 55 pillow drops have a round footprint and a domed top (crown about a quarter of the drop, up to 0.9 m) so they pop you as you ride over, drawn as rounded mounds of snow (`pillowShape` in `world/cliffs.ts`).
- **Roost**: snow thrown up and back off the track with the throttle (more when it spins), and a bloom on landing.
- The autopilot slows for bends by the grip: hut to summit in 498 s of game time (was 458), no knocks.
- **Binoculars from the pause menu**: on the backcountry, Runs & parks becomes Binoculars. Zoomed in, the glasses cut the haze (a quarter of it at 4x and closer), so far lines can be read.
- Checked: 643 tests pass (2 new for the sled, 1 for pillows). Captures of the lips and a test drive in project files `backcountry-combined/`.

### Fifth pass: the shape of the face

Stu, 2026-11-29: "more variety of the chutes and steep slopes with different pillows features gullies and natural rolls but keeping things steep ... one just flat, big pitch". Built 2026-12-01 and judged with a test rider down every line and from every start, pitch and relief maps, and chase-camera frames. Not played by a person yet.

- **Spurs and basins across the face.** Eleven big shapes from wall to wall, 70 to 190 m wide and 25 to 40 m proud of the face or sunk into it: a basin under the Hourglass, the Trench, the couloir cirque and each wall couloir, and a buttress or rib between them (`massif` in `design.ts`). The Hourglass and the Trench now run between rock walls, and the rib starts ride a crest with the hill falling away either side. Relief across the lines is 11.7 m on average (was 8.5).
- **More rolls down every line**: each profile breaks more often, with short benches between the steeps, and the bench edges slant across the hill instead of running level. Pitch breaks along the lines: 4.9 a kilometre (was 3.9).
- **Seven rock bands with eleven doors**: broken lines of rock 3 to 7.5 m tall across the open face, the Hourglass, the spines, the cirque, the East shoulder and the exits of both wall couloirs. Drop a block or thread the 9 to 12 m slot between two (`rockBands`). They are the narrowest gaps on the mountain.
- **Five pillow stacks** on the steep noses where the spurs run out: staircases of 5 to 7 steps, one or two pillows to a step (`pillowStacks`). 96 pillows in all (was 55).
- **Three more cornices** beside the starts on the walls and the spines, and **four new starts**: Hourglass rib and Trench rib (drop the cornice onto the rib), Buttress chute (the summit chute down the central buttress) and Rock doors (above the face band's doors). 22 starts in all.
- **Rock tops are the hill's snow.** The snowy tops of the cliffs and rock bands were drawn in a plain material that read as grey slabs from above; on the backcountry they now use the terrain's own snow (`createCliffView` takes the snow material; Apex is unchanged).
- The hidden far east start is 65 m lower, under the east wall's rock step.
- **`npm run ride:backcountry`** (`scripts/ride-backcountry.ts`): a test rider down every line and from every start, with a table of time, speed, airs and crashes and of the ground along each upper line (pitch, how often it breaks, walls either side, relief across, drops a kilometre). `--out` writes the paths for chase-camera frames; `--offset 0` starts on the start itself.
- Checked: 643 tests pass. 22 test rides reach the hut with no crashes, from 12 m below each start and from the start itself (the rib starts drop their cornice). Summit to hut is still 1,680 m. The sled track reroutes 430 m shorter (11.4 km, 12.8 degrees at most) and nothing new is within 34 m of it. The binoculars' spot rules keep clear of the new rock. The test rider from the other starts now heads for the nearest line on its side of the park instead of straight at the hut: from the Trench rib that line crossed the jump lanes and cased the XL gap jump.

### Sixth pass: the snowmobile rides the snow

Stu, 2026-11-30: "the call your sled doesn't quite work ... it just needs to TP it to you if it doesn't come initially enough. The snowmobile is a good start. Definitely could use more animation and physics and like maybe working on the snow physics similar to like a ski or snowboard. Look at some other snowmobile games." Ideas taken from Sledders (lean and countersteer, trenching, getting stuck), Snow Moto Racing (snow that remembers the track), Sno-Cross (weight fore and aft) and how real mountain riders sidehill. Judged with a numeric lab, headless call tests and chase-camera frames. Not played by a person yet; every new number is a first guess.

- **The call works every time.** After the first ride the sled button stopped doing anything on foot (its timer only ran while riding). Now, stopped within 60 m, the sled drives itself over to you; farther away, or if it has not reached you within 7 s, or stops closing in for 1.5 s, it is brought to you after a short fade. Press the button again while it is coming to bring it at once. A sled just brought or mounted holds its brake until you drive or steer, so it no longer rolls off a steep face the moment you get on.
- **Loose snow under the skis.** The sled reads the snow depth ahead (the same loose snow the skier floats in). Stopped or slow it sinks in, up to most of the depth; with speed it climbs on top and planes. Sunk, it packs and pushes snow, pulls away slower (the track slips from a stop) and coasts to a stop sooner. Spin the track below about 15 km/h on a steep climb and it digs itself in. Climbs from a stop in powder up to about 20 degrees; with a run at it, a 30 degree face goes 110 m before it bogs. The groomed sled track is packed snow, so it rides firm there.
- **Lean it like a ski.** In soft snow the sled rolls into a turn (up to about 45 degrees) and leans into the hill on a sidehill; leaned the right way the skis and track bite like an edge, so a powder carve holds a line and a flat-ridden sidehill slides off downhill. On packed snow it still turns on its skis and rolls out of hard turns. The gas lifts the skis below about 30 km/h (a small wheelie); in the air the sled tips with the steering. Land nose first in deep snow and it buries and loses speed.
- **Hit a tree or a wall hard and you go over the bars.** Faster than about 40 km/h the rider is thrown clear past the open side and tumbles, and the sled stays where it hit (it used to stop dead with the rider still on it, even at 150 km/h). Get up and press the sled button.
- **Animation.** Each ski rides its own spring and follows the snow (they hang down in the air); the shocks and spindles move with them; the body squats, sinks into soft snow and rolls about the inside edge. The rider sits on firm snow and stands in powder, hangs the hips off the inside of a lean with the torso back toward upright, puts the uphill boot forward on a sidehill, rides forward on the gas and up climbs, soaks up landings with the knees, and looks into the turn.
- **Snow it throws.** A roost off the track that grows in powder, spray off the outside ski and the track edge in a carve, a snow plume at speed, a landing burst and a crater scaled to the depth, and a track you can see: the track band and two ski grooves pressed into the snow, and painted marks on the snow behind it. The track sound hisses in powder and rushes in a carve; the engine bogs when it sinks.
- **The chase camera keeps up.** At speed the follow camera used to trail about 7 m further behind (at 100 km/h the sled was a dot); while driving it now takes back three quarters of that lag.
- Checked: 651 tests pass, with new ones for the sled in loose snow (sinking and planing, slower launch and coast, climbing and digging in, carve against drift, sidehill hold, wheelie, nose-first burial). Headless call tests: get off then call again, called from 54 m (drives over in 6 s), from 40 to 55 m facing away (brought after 2 s), from 2.2 km (brought).

### Known gaps

- Chutes are 20 m and wider: the 5 m grid cannot hold a narrower one. The rock band doors (9 to 12 m) are the tight spots for now.
- Away from the features the open face can still read as one white sheet in flat light: the relief is in the ground (the maps and the test rides show it) but the snow shading shows little of it at a distance. A light pass on this mountain (a lower, more side-on sun) would bring it out.
- The snow lips can be hard to see from above on a flat-lit face (only their tinted faces show from below). Shadows help; a readability pass may want a faint edge line.
- The camera looks almost straight down in the steepest chutes. That is the steeps feel pass.
- The sled track is 11.8 km and still long; the sled's Ride up the track covers it in about two minutes, and driving straight up the face is quicker.
- The snowmobile is built from shapes in code; a Blender model is the art pass.
- Downhill on the gas the sled reaches about 150 km/h on the steeps. Fun or too much is a call for play; a lower top speed is one number (`SLED.aero`).
- The rider thrown off uses the skier's crash; there is no separate tumble for the sled itself.

## 0.9.69 (unreleased): The grey backcountry mountain

Backcountry phase, stage 1. Stu, 2026-11-28: "find like some bigger, steeper fall line with some bigger hits and things for the longer run. Some cliffs, just a new location that we can try out, just a steeper, bigger mountain ... a big long mountain that you can rip all the way down." This is that mountain in its first, plain form, to ride before any art goes on it. Load it with `?location=backcountry`. Nothing here has been played by a person yet.

### Added

- **An invented mountain, built from a seed.** `npm run gen:backcountry` turns the designer file (`game/src/world/backcountry/design.ts`) into the same files Apex loads: `terrain.json`, one 5 m height grid (801 by 1,041 cells, 4.0 by 5.2 km) and `backcountry.json`. It is 1,490 m from the summit to the hut, against 577 m of relief on the Apex crop, and downloads as 1.3 MB. The same seed always gives the same mountain; `npm run dev` and `npm run build` run the generator first, so the data never needs committing.
- **Eight zones down one main line**, each at its planned pitch: summit chutes between rock ribs (42 degrees), an open face with spines and wind lips (35), a bench, the cliff band (31), a pillow field (24), the park shelf, glades (22), a snaking gully (13) and the runout to the hut (6). The whole thing is a bowl, so a drop-in anywhere on the ridge funnels to the same valley.
- **Cliffs with real edges.** A 5 m grid cannot hold an edge (a test rider slid down a 12 m "cliff" without leaving the snow), so every step is one of the existing rock blocks stood on the hill: five marked cliffs of 3, 5, 7, 9.5 and 12 m with a second tier below, the cornice, four wind lips, three rollers and 59 pillow drops. A bot leaves the marked cliffs at 55 to 60 km/h for 0.9 to 1.8 s of air and rides away from all five.
- **A long park.** A steady 15.4 degree line 1,810 m long on its own shoulder beside the lower mountain, from the park shelf to the hut, with 78 features in 26 rows of three lanes, placed by the existing park builder. Apex's longest park line is about a fifth of that.
- **A sled track** from the hut to the summit, routed by a grade-limited search and cut into the hill: 11.4 km, 7.5 degrees on average and never more than 13. It is ground only for now; the sled is a later step.
- **Trees, markers and a hut.** A belt of trees across the glades with open lanes down the fall line; orange wands down the main line, red poles at the marked cliffs, tall poles at the five drop points (Summit, Open face, Cliff band, Park top and a hidden one on the west ridge), low rock tips above the trees to judge speed against, and a grey box of a hut at the bottom.

### Changed

- `createTerrainView` takes the pitch where bare rock starts to show (`rockSlopeDeg`). Apex keeps 38 to 55 degrees; the backcountry uses 43 to 55 so its steeps hold snow.

### Known gaps

- The main line is about 4.5 km on the snow, not 5: with these pitches, 1,500 m of drop runs out sooner. Longer means flatter zones or a taller mountain.
- No drop-point menu yet: the game starts at the summit, and other starts are `&at=x,z` links. Trail map, events, lifts and the village are empty here by design.
- The snow is one even white, so pitch is hard to read on the upper mountain. That is for the rock and alpine look pass.
- The sled track takes a long way round with tight hairpins near the top of the west wall.

## 0.9.68 (unreleased): Snowballs, bomb holes and snow off the trees

Backcountry phase, stage 1. Stu, 2026-11-28: "There's always like little mini things we can keep adding to make it even better though, like if snowballs like roll off down like on the corners of deeper snow and different snow depths and groomed terrain." Visual only: nothing here feeds back into the sim, and no number in `PHYSICS` or `FREESTYLE` changed.

### Added

- **Snowballs off your turns in deep snow.** Turning hard in powder deeper than about 15 cm on a slope over about 16 degrees breaks small balls of snow off the outside of the turn. They roll down the fall line, pick up snow and grow (to 14 to 28 cm), press a line of dots into the snow, and stop where the slope eases below about 19 degrees, sitting there as small lumps for a few seconds. More turn, more depth and more pitch, more balls. On a hard carve down a groomer the odd small chunk of corduroy rolls a few metres and goes; it never grows.
- **Bomb holes.** Landing in deep snow leaves a crater stretched along your line, sized by how hard you landed into the slope (not straight down, so a drop onto a steep landing barely marks it), with clumps of snow thrown out of it that roll on or burst. The crater stays as you ride away and shows when you look back up.
- **Snow off the trees.** Brushing a tree, hitting one, or skiing close past one at speed shakes snow off its branches: a sifting cloud from the crown on your side and clumps that drop and burst on the snow. Rime-plastered snow ghosts drop the most, bare snags almost nothing. Each tree drops its snow once, then needs a few seconds to "reload".

### Quality

- Balls and clumps are one instanced mesh (one draw call, plus one in the shadow pass when shadows are on): 12 on Low, 24 on Medium, 40 on High.
- On Medium and High the dots and craters are pressed into the deep-snow patch as real dents. Low has no deep-snow patch, so there they are shaded into the track stamp instead, which also carries them past the patch's edge on every tier; the balls, clumps and clouds are the same on every tier.

## 0.9.67 (unreleased): Air control, spin speed and trick flow

Backcountry phase, stage 1. Stu, 2026-11-28: "we could get a little bit more flow in some of our animations ... some different spin speeds, and really start to focus on some of those kind of air controls and tricks and smoothness of those as well." Built on the Apex parks and a new long-air line in the rider lab; the big mountain will use the same code. Every number below is a first guess, not yet played.

### Changed

- **A spin is momentum now, and its speed is a choice.** Every spin used to climb to one top rate of about 450 degrees a second and stop when the stick was let go. Now the wind-up sets it: hold a direction while crouched before the lip, a touch for a slow spin, about a quarter of a second for a fast one. Once in the air the spin carries on by itself. Holding crouch or a grab pulls the rider in and spins up to 1.6 times faster; letting go opens the rider out to 0.7 times. The range is about 120 to 520 degrees a second, slow enough to hold one 360 over a two and a half second drop and fast enough for a 900 over the same drop.
- **The stick trims.** With no wind-up the stick still starts a spin, but a slower one than a full set. With the spin it adds a little, against it it brakes. A tap that barely turns the skis is checked and comes back instead of drifting.
- **Flips carry too.** A flip keeps turning after the stick is let go, slow laid out and quick pulled in.
- **Spin and flip blend.** Pitch during a spin used to be a cork and nothing else, with flips locked out. Now a slow spin with pitch is a flip with a twist, a fast one is a cork, and the share shifts smoothly in between.
- **The landing assist works through the rider.** It used to overwrite the spin rate in the last 0.6 s, which showed as a sudden re-time. Over the last second it now opens the rider out to slow a rotation or pulls them in to finish one, eases the rest, and has the rotation round a tenth of a second before touchdown. The largest change of rate in one step is about a seventh of what it was. The rider's own shape picks the landing: the same set is a 360 opened out and a 540 pulled in. A flip there is no time to finish is not started. With the assist off nothing is corrected, as before.
- **Setting a spin does not throw the rider off line.** While a direction is held in the crouch the skis turn 60 percent less (not in moguls, where the crouch is for absorbing), and the rotation is counted from the direction of travel, so an assisted landing lines up with where the rider is going.
- **The combo carries down a whole line.** It used to bank after 3 s on the snow. It now stays open as long as the rider keeps moving (about 30 km/h and up) and banks when they slow to a stop. A small "Line ×3 · 2,340" pill shows while it is open.
- **Repeats cost less.** The same trick again straight away scores 70 percent of the last time, not half, and a different trick in between resets it. A trick already in the combo still adds no multiplier.
- **A crash keeps half the plain points** of the open combo and loses the multiplier, instead of losing everything.

### Added

- **Grab tweak.** With a grab held, let the stick go and push it again: the skis or board twist out to that side, the shoulders turn against them, the rotation carries on untouched, and the trick is named and scored as a tweaked grab (up to 30 percent more for the grab). Grabs also ease in over about a fifth of a second.
- **The rider shows it.** Arms wide and legs long when opened out, pulled in tight when tucked; the shoulders wind against a spin being set and throw into it at the lip; a landing is soaked up deeper and held longer the bigger the drop, where it used to be one short kick whatever the height.
- **A long-air line in the rider lab.** `rider.html?sim&action=air` flies a 2.5 second air every 320 m and cycles a slow 360, a fast spin, a tweaked grab, a backflip, a cork, a stick-only spin and a straight drop (`move=<name>` for one, `cam=side&dist=7.5` for a close view).

### Known

- Park scores rise a little with the softer repeats (a rider doing the same grab on every Okanagan Park feature now reaches bronze). The medal targets are unchanged; they may want a nudge after play.
- Flips have no wind-up of their own yet, and the stick-only spin is slower than it was: a 360 on a one second park air now wants a wind-up or a grab.
- The line pill is the only readout of the open combo. Cliff drops, near misses and airtime do not score yet.

## 0.9.65 (unreleased): Locations, groundwork for a second mountain

First step of the backcountry phase. The game can now hold more than one mountain; Apex is the first and only one so far, and it looks and plays exactly as before (the same 121,946 trees and the same wind scouring, checked against 0.9.62).

### Added

- **A location record** (`game/src/app/locations.ts`): id, name, data folder, how to load its world, its stage builder, its credits line, plus its ecology and shadow range. `?location=<id>` picks one; no parameter, or an unknown id, loads Apex. Switching is a page reload; `locationUrl` builds the link and drops review parameters that name a place on the old mountain (`at`, `park`, `ride`, `demo`).
- **Per-location ecology** (`game/src/world/ecology.ts`): treeline (where wind scouring starts and is full), the species bands (valley, subalpine, rime ghosts and krummholz) and the stunted-summit height. Apex keeps 2040 to 2150 m, 1900 and 2080 m, and 11 m trees above 2060 m.
- **Per-location shadows**: a scale on the graphics profile's shadow box and its depth along the sun, for terrain with more relief than Apex.

### Changed

- **Each location's code loads on its own.** The Apex stage builder and world loader are separate chunks fetched alongside the terrain data, so the main bundle drops from 456 kB to 375 kB and a second mountain will not download Apex's code.
- The apron forest round the crop reads its species from the location's bands and origin instead of a fixed 1600 m.

## 0.9.62 (unreleased): Course markers, clear park landings, softer Sunbowl bumps

From Stu's playtest of the combined 0.9.60 build: "Shoot the Chute works, but it would be nice to have a corridor for where you have to go. The downhill was really tough to figure out where to go." He also hit a building on a park landing and found the Sunbowl moguls a little hard to ride. No number in `PHYSICS` or `FREESTYLE` changed.

### Added

- **Direction flags down every stretch with no gates.** Pairs of small flags every 20 m (10 m through a bend), red on the racer's left and green on the right as on a real speed course, each pennant pointing in at the lane, with a blue dye line on the snow joining them. Shoot the Chute and Match Your Time are flagged top to bottom, the Apex Downhill along the summit trail above its gates and from the bottom of Gunbarrel to the finish fencing, and every timed run down its whole length. A flag steps in from trees and buildings, so the lane narrows on a cat track instead of planting flags in the forest.
- **Chevron boards on hard bends.** Three yellow boards on the outside of any bend sharper than 28 degrees, facing the racer on the way in: where the Downhill leaves the summit trail for Gunbarrel and where it swings onto the cat track at the bottom, the Chute's turn off the summit, the bend on Maverick.
- **A marker over the next gate.** The next gate glows on a slow pulse and carries an arrow over its opening in the gate's colour. The arrow shows through rolls and trees and keeps its size on screen, so the next gate can be found from any distance; the gate after it carries a smaller, fainter one. On every gated course: Downhill, Slalom, Giant Slalom and the slalom challenges.
- **An off-course arrow.** Well outside the flags, a small "Course" pill points the way back. Past the limit it turns red and counts down the four seconds that were always there but never shown.
- **The course on the minimap** as a white line while a timed run or race is on.
- **A finish banner for timed runs and slaloms**, which had no finish marker at all.

### Fixed

- **No building on a park landing.** Two mapped buildings stood in park lanes: a cabin 4 m from Claim Jumper's right lane beside the big jumps, and the freestyle shack in the Aerial Site's left lane. Any building within 20 m of a park's drop-in axis now slides sideways until it is clear, so both stand beside their park. Checked for every park and every layout (`tests/parkBuildings.test.ts`).

### Changed

- **Sunbowl's moguls are four fifths the height** (crests about 0.4 to 0.75 m instead of 0.5 to 0.94 m), the rounder bumps of a bowl. Rows and lanes are unchanged. A test rider making linked turns at 43 and 54 km/h is bounced off the snow about half as often (8.8 to 4.7 percent and 22 to 8.9 percent of the time). Gunbarrel, West Bank, Kristi's and the other mogul runs are untouched.

### Known

- The T-Bar's towers stand 3 to 8 m from the Okanagan Park right lane. They are not solid, so they cannot be hit, but they look wrong beside the jumps. Left for a decision on moving that park's line.

## 0.9.61 (unreleased): Session marker

From Stu's playtest of the combined 0.9.60 build: a way to mark a spot on the mountain (the top of a terrain park, say) and get back to it with a button.

### Added

- **Hold to drop a marker, tap to go back.** On a controller it is D-pad up, on a keyboard B, and on touch a small ⚑ button above Jump. Hold for half a second to drop a marker where you stand; holding again moves it. A tap takes you straight back, facing the way you were going and carrying your speed (up to 54 km/h), so a park line or a jump can be run again with the same entry. Free ski only. It lives for the session and a reload clears it.
- **Clear on screen.** A ring fills at the top of the screen while you hold. Dropping shows "Marker dropped" with the run name and which button brings you back. In the world a yellow flag on a pole marks the spot, with a faint beam above it so it can be found from down the hill; it ghosts when you or the camera are close so it never covers the rider. The resort map shows it as a small flag. A return washes the screen for a moment, pops a ring at the flag and says "Back to marker". The pause menu gets a "Back to marker" button while one is set, and the controls guide lists the move.
- A tap with no marker says how to drop one. In a challenge, on the lift, mid-air, on a rail or lying in the snow it says why it cannot drop one instead of doing nothing.

### Changed

- D-pad up no longer opens Rider & gear on a controller (it is in the pause menu).

## 0.9.60 (unreleased): Hop 180

From Stu's playtest of the combined 0.9.56 build: riders end up switch (backwards) and hopping a 180 back to forward was too hard. Measured first: on plain snow it could not be done at all (0 of 56 tries in `tuning/switch180.test.ts`), because the landing assist cancelled the spin of any air shorter than its 0.6 second window. No existing feel number changed.

### Added

- **Hop 180: jump with left or right.** Riding switch, a tap of jump with a direction pops a small hop that turns exactly half way round and lands you forward, on skis and on a snowboard, at any speed. The spin is paced to the landing, so it does not depend on how long the direction is held, and holding it on does not over-rotate. The pop is a little bigger than a plain tap (about 0.4 s of air) so the turn has room.
- **Forgiving timing.** The direction can be let go up to about 0.15 s before the jump is released, or pressed up to 0.12 s after it. If the snow comes up early (a bump, a steep roll), the rest of the turn pivots on the snow instead of landing sideways and crashing.
- **To switch on purpose.** From forward the same move works after holding the crouch for a moment (about 0.16 s) with a direction. A quick tapped ollie in the middle of a turn stays an ollie, and a mogul field never hops you to switch, since there the crouch is for soaking up bumps while you steer.
- **A prompt when it matters.** After two seconds riding switch in free skiing, one line says how to hop round. It is gone for good once you have done it. The pause guide and the README list the move.
- The hop shows as "Switch 180" or "180" for 60 points. It joins an open combo but neither raises the multiplier nor holds the combo open, so it cannot be farmed.

### Unchanged

- Jump without a direction, spins off real jumps (any takeoff predicted to fly longer than 0.75 s), the powder bounce when riding forward, and every number in `PHYSICS` and the older `FREESTYLE` entries.

## 0.9.59 (unreleased): Camera on moguls and park jumps

From Stu's playtest of the combined 0.9.56 build: on mogul runs the camera sat too close to the ground, you could not see in front of you and it was snappy; park jumps needed a pass on the way in and on landing. The follow camera's framing is now its own module (`game/src/player/followCamera.ts`, no rendering in it), so it can be run against a bot on the real mountain and measured (`game/tests/cameraFraming.test.ts`).

### Changed

- **The camera keeps its height over the slope, not just over the rider.** Behind the rider is uphill, so on a steep run a camera 2.6 m above the rider's boots ended up skimming the snow: it rode 1.5 m off the ground on Kristi's, Gunbarrel and West Bank and looked along the slope at 2 to 3 degrees, so the snow ahead was a thin strip under the horizon. It now keeps 90% of its height above the slope under itself on any pitch.
- **On moguls and chop it sits higher, looks further down the hill and holds still.** It lifts 1.2 m, draws back 0.8 m and centres the view 3 m further ahead, tipped down by more of the slope, so the next bumps are in the picture (3.7 m off the snow on those three runs, looking onto the snow 12 m ahead at 6 to 7 degrees). It follows the smooth slope under the bumps instead of the rider's boots and the crests under the camera, a hop off a crest no longer swings it to the line of travel and back, and it reads the fall line from the slope rather than from each bump's face. Vertical bob is down by a third to two thirds and pitch twitch by three quarters or more.
- **Jumps: it lifts on the run-in, looks past the lip, and in the air rises to look onto the landing.** In 0.9.56 the camera crossed the deck low behind the rider, so the landing was edge-on behind the knuckle until just before touchdown. It now lifts 1.2 m over the last 30 m into a jump, does not tip up the ramp, and in the air lifts up to 2.8 m (scaled by the size of the air) and leans the view toward where the rider will come down. After touchdown it settles back over about a second.
- **No more jolts at takeoff, landing and when a feature comes into range.** The pull toward the next park feature used to switch on and off in one frame, and it moved the view along its own line as well as sideways, which tipped the picture at every takeoff and landing. It is now sideways only and eased in and out. Pulling in past a tree is still immediate, but the camera eases back out instead of stepping.

### Added

- **Settings, Camera height: Low, Standard or High.** Low is 0.6 m closer to the snow, High 1.2 m further from it. The lift on moguls and into jumps comes on top of any of them.

## 0.9.58 (unreleased): People on the chairs

Built on the combined 0.9.56 test build.

### Added

- **A few riders on the chairlifts.** About four chairs in ten going up Quickdraw and Stock's carry one to four people (pairs mostly, a full chair rarely), different people each trip. Nobody rides down, and nobody shares the chair you are on. They are simple seated figures in two draw calls for the whole mountain.
- **They cheer what you land.** Land a jump or a trick where riders on a chair can see it (within 75 m, and not already behind them) and they react: one whoop for a plain jump or a long clean rail, two voices and clapping for a spin or a grab, the whole chair with a second chair joining in for a big trick, and an "ohh" for a crash out of real air. Hops are ignored and the lift stays quiet for 2.5 seconds after a cheer, so a park line gets a few cheers and not a wall of them. Their arms go up while they cheer.
- **The cheer is on their chair.** It is the first sound in the game placed in space: it comes from up the line, grows as you close on the chair and passes over your head, duller with distance and with a faint echo off the slope.
- **Voices are synthesized like every other sound**: a pulse wave through three moving mouth resonances, with the pitch gesture of each shout (a whoop swoops up and falls away, a "yeww" slides down, a "yeah" opens wide), men's and women's ranges, vibrato on held notes, and breath. Clapping is mittens (a thud more than a slap) or ski poles knocked together. No audio files.
- Sound lab: five new scripted moments (each shout and clap alone, then a small, a good and a big trick and a crash under the lift).

## 0.9.57 (unreleased): Skier faces where they are going, and the hop off the chair

From Stu's playtest of the combined 0.9.56 build. Rider drawing only; physics, steering and the camera are unchanged here.

### Changed

- **Across the hill, the skier's chest and hands sit in front.** The chest used to hold its twist toward the fall line for as long as a traverse lasted (about 34° on a 14° slope), so both hands hung off the downhill side. The twist now belongs to turning: it builds within a fraction of a second when the skis start to turn or brake, and eases out over about a second on a steady line, leaving about a quarter of it. Linked turns and hockey stops face down the hill as before.
- **Standing up off the chair.** The rider used to crossfade from the seated pose to a standing one in 0.4 s. Now the legs start folded and push up over the first second, the chest comes forward over the feet, one hand pushes off the seat, and the arms ride wide with a little rock down the ramp before settling. No idle move starts on the ramp.
- Rider lab: `action=unload` plays the stand-up and glide on a loop.
- Tests: the chest on a traverse against linked turns, and the stand-up rising with no idle. The standing stance test pins its random idle pick (the newer idles bend the knees on purpose and made it fail about one run in ten).

## 0.9.56 (unreleased): The first minute

From the click on Free ski to the first turn. Builds on 0.9.54 (the mountain accuracy pass and its new Quickdraw summit); numbered to follow the sound, rider, mountain and progression passes.

### Added

- **Pick skis or a snowboard, and your rider, before you drop in.** The first Free ski of a visit stops at one screen: Skis or Snowboard, and six starter riders (Scout, Juniper, Maverick, Ridge, Goldie, Storm), with the rider standing over the mountain. Drop in has the focus, so one press of Enter keeps last time's choice. A look made in Rider & gear shows as "Your own" and is never lost by trying a starter. After the first run of a visit, Free ski goes straight to the chair.
- **An opening film off the Quickdraw chair.** Two shots under thin bars with a place card: riding the last seconds of the chair with the valley behind you, then a long lens low on the snow at the top as you come out of the station, carve round and stop with your back to the camera, which rises into the follow view. The HUD stays away until you have control and then fades in. Enter (B on a pad, or the Skip button) goes straight to the top.
- **Control prompts in place of the help line.** One short line at a time at the bottom of the screen: steer, then tuck and brake, then the jump, then where the trail map and the full controls are. Each goes the moment you do it and does not come back. One you ignore steps aside after 14 seconds and gets one more chance on the next visit.

### Changed

- **Off the chair on a carved turn.** The rider used to glide straight out and spin on the spot to face the hill (137 degrees at the top of Quickdraw). They now ride down the ramp and make one round turn (up to 4.2 m radius, tighter where buildings or trees are close) and arrive already moving the way they face. The ready spot is where that turn ends, a few metres to the inside of the old one. Applies to every chair.
- **Every chair arrival uses the new low shot** and a lens that opens as you come toward it; during play the camera eases to it as before. The camera's hand-over to the follow view now turns its look as it travels and always finishes in 2.4 seconds (it could lag behind a fast rider indefinitely).
- **Free ski leads the title menu on a first visit.** "Learn to ski" is second until it has been done. The prompts teach the same first three lessons on the way down.
- The "Lift ride" tip card no longer covers the arrival, and the always-on controls line at the bottom of the screen is gone (the pause menu has the full controls).

## 0.9.55 (unreleased): Stoke, ranks and the day ticket

The first two steps of the goals and progression plan: a reason to keep riding, built over the challenges that already exist. Nothing on the mountain is locked. Builds on 0.9.49.

### Added

- **Stoke and ranks.** Everything pays into one number: vertical skied (1 per 10 m), trick points banked (1 per 100, in free ski too), a run skied for the first time (50), a gold nugget (150) and medals (100, 250 and 500). Stoke climbs ten ranks from Greenhorn to Apex Legend. The rank and its bar show on the title screen and the Challenges menu, and every results card and lap card says what the run earned. Older saves are paid for the medals, runs, nuggets and vertical they already hold.
- **The day ticket.** Three goals are always on, in free ski and in challenges: ski a named run, hit a speed, bank a combo, land a spin, flip, perfect landing or rail, ski vertical without a wipeout, win a medal, or find the nugget beside a named run. They are sized to the rider's rank. Finishing one pays Stoke and deals another. The ticket shows in the pause menu and at the top of Challenges.
- **Run of the Day.** One timed run picked by the date, worth 300 Stoke for finishing it. It needs no server.
- **Nine rank rewards.** Three colours (Apex orange, hi-vis, powder pink), five kits that set a whole look in one press (Park Rat, Ski Club race, Patrol, Stanfield's, Gold Rush) and the 225 straights, a ski model with a 40 m sidecut for Shoot the Chute. The four older rewards stay as they were.

### Changed

- **Park results explain the score.** A trick card marks a repeat (half points). The results card shows the best combo multiplier and, short of gold, one line on what cost points: repeats, or too few different tricks. The medal targets are unchanged: on Claim Jumper a bot that changes its grab each jump reaches bronze, one that adds 360s reaches silver, and one that repeats a single grab scores under a quarter of bronze.
- **Lap card.** A free-ski lap is filed under the run it was mostly skied on, not the run the chair pointed at. The best lap trick score is kept. An open combo banks at the end of a lap or a park run instead of being lost.

### Tests

`tests/ticket.test.ts` covers ranks, medal Stoke, the save backfill, one reward per rank, every goal kind, dealing by rank and the Run of the Day. `tests/combo.test.ts` covers the results advice. `tuning/parkScore.test.ts` writes park scores for four riding styles against the medal targets.

## 0.9.54 (unreleased): Mountain accuracy pass

Every run and lift checked against real life: the 2023 trail map (read zone by zone), published lift specs, the LidarBC elevation and tree-canopy scans, the run footage notes and resort reviews. Builds on 0.9.50 (the whole-mountain pass); numbered to follow the sound, rider and content passes.

### Changed

- **The wide groomers are wide.** Okanagan Run, Juniper, Ridge Run, Golden Eagle, Village Traverse, Wild Bill, Sluice Box, Easy Rider and Adrian's Alley were about 30 to 40 m of corduroy inside clearings 60 to 150 m wide. They now fill up to 85% of their real clearing (Okanagan Run about 75 m, Juniper and Ridge Run about 65 m), as the footage shows them. The blacks stay narrow hallways, as filmed.
- **West Bank's bumps are wider** (40 m, from 30 m), toward the 49 m clearing under the quad ("wide-open bumps such as those under the quad chair", powderhounds.com).
- **Hidden Gold is where the trail map puts it:** the wedge of trees just below the Stock's top station, between Sluice Box, Finger and Maverick. It was on the other side of Whipsaw, in the run-out of the bowl runs. OpenStreetMap's unnamed black run from the top station through that wedge is now named Hidden Gold and keeps its trees (it was a nameless groomed corridor).
- **The freestyle area off the T-Bar is laid out as Stu describes it.** Kristi's Run, the mogul course down the middle, is now a mogul run when you free ski it (it was groomed; the Nor-Am event flattens those bumps and lays its own course). The old aerial site lane on its skier's left ("Unnamed cut L5") now starts at the T-Bar unload instead of 150 m down. Adrian's Alley is the groomed run on the skier's right, then trees, then Old Mill.
- **The flats carry you.** On the flat stretches of the mapped runs (cat tracks, ridge traverses, run-outs: under 7 degrees) a skier travelling along the track is carried up to 56 km/h with no skating. It starts once you are moving or tap forward, and braking or turning across the track drops it. With your hands off the steering the skis follow the track round its bends and hold its middle, so being carried does not run you off the edge into the trees; any steering takes over at once. From the Quickdraw unload the first 550 m of Grandfather's Trail, to the first blacks, takes 38 seconds with one push (it was 70 seconds of holding forward); Grandmother's Trail's first 300 m takes 20 seconds (35), Stock's Traverse 58 (75).
- **Booster gates** on the long traverses (25 on the mountain, eight of them on Grandfather's Trail): an orange gate with chevrons on the snow that pushes you to 76 km/h for a moment.
- **Quickdraw has its missing towers back.** The map left a 376 m hole in the tower line over West Bank, so the rope sagged to the snow there. Two towers fill it at the spacing of the rest, placed between the two rollers so the jumps stay clear.
- **The top of Quickdraw is tidied up.** The operator hut stands on the other side of the unload. The windows on the lift huts and cabins now read as dark glass (they mirrored the sky and vanished into the wall). The snow round the top of every lift is packed (the Quickdraw unload stood in deep powder). The West Bank rock drop is back down the run beside a mid-mountain tower (it had moved onto the unload when West Bank was routed from the top in 0.9.50). Trail-head signs fan out down their own runs where several runs start together, and no two stand within 12 m.
- A wide run keeps no more of a guaranteed tree-free core than a default blue, so widening never mows standing forest.

### Checked, no change needed

- The front face, the bowl, the T-Bar side and the Wild Side match the 2023 trail map run for run, in order.
- Lifts against remontees-mecaniques.net and skiresort.info: Stock's rises 352 m over a 1,381 m slope length in the game (349 m and 1,392 m published), the Magic Carpet is 163 m (163 m), Quickdraw rises 551 m (578 m published, from a base elevation the LiDAR puts 21 m higher) and the summit is 2,174 to 2,176 m (2,178 to 2,180 m). Tower counts follow OpenStreetMap and are short of the real ones (Quickdraw 14 of 18, Stock's 15 of 17, T-Bar 6 of 7).
- Pitch, length and drop of every mapped run already match the 1 m LiDAR profiles within half a degree (`tests/runProfiles.test.ts`).
- The run straight under the quad from the unload with no traverse (Mountain Life, December 2025) is what 0.9.50 built as West Bank.

See `docs/mountain-accuracy.md` for the run-by-run findings, where the game chooses fun over accuracy, and the open questions.

## 0.9.53 (unreleased): Rider stance, standstill and transitions

A second rider pass over the whole body: the snowboarder's stance on each edge, how both riders stand still and get going, and the joins between states. Physics, steering and the camera are unchanged. Builds on 0.9.51. (0.9.52 is the sound pass.)

### Changed

- **The snowboarder stands on the board.** In a skidded or pivoted turn the path leans the rider well past the sim's edge angle, and the body hung 25° and more off the side of a nearly flat board: heelside read as sitting in the air behind the heel edge. The board now rolls to within about 6° of the body's lean.
- **Heelside on extended legs.** The heel edge used to add the deepest crouch (about 63° of knee bend, thighs flat). It now rides at about 45°, the legs lean back into the hill and the chest folds forward over the knees with the pelvis tipping too, so the shoulders stay over the board. Both hands come forward either side of the body. The heel edge draws 72% of the physics lean (toes 80%), and no board lean is drawn past 54°.
- **Toeside drives the knees.** The knees and hips press toward the snow under a more upright back, instead of the body leaning in as a straight plank.
- **Board tuck.** A low crouch with the hips and chest turned toward the nose, folded over the front knee, back hand behind the back. It was a bow from the waist out over the toe edge.
- **Stopped on a hill.** After a hockey stop the sim's edge could settle on the downhill side, and the legs leaned down the hill with it. Below walking pace the skis or board ease onto the uphill edges and the body stands upright.
- **Standing pose.** Arms hang relaxed with the hands low on the grips and the poles planted just outside the boots, the weight settles onto one leg and shifts now and then, and the chest breathes. The pose blends in and out around walking pace instead of switching.
- **Pushing and creeping across a hill** no longer wring the chest 65° down the fall line (skating across a slope looked twisted, one arm reaching up the hill): counter-rotation builds with speed and tops out at about 50°.
- **Takeoff and landing.** The skis and board ease flat in the air instead of snapping level on the frame of takeoff, and the back's forward hinge blends through takeoffs, landings and stops instead of jumping.
- **Snowboarders push with a foot out.** Holding tuck at low speed on flat ground used to hop the board along (or just stand there while it sped up). The rider now takes the back foot out of the binding and skates: the foot plants beside the toe edge, strokes back along the board, lifts and swings forward again, with the hips turned down the board, the front knee working and the arms swinging against the leg. The foot goes back in the binding as soon as the push ends. Small hops are still there for a steer input at a crawl.
- **Skiers lead with the uphill ski on a traverse.** Crossing a slope, the uphill ski rides up to 8 cm ahead, as the hips sit on a real traverse.
- **Ready for glide tracks and boosters.** Where the sim reports the rider being carried along a traverse (`state.gliding`, from the 0.9.54 mountain pass), skiers skate and snowboarders push with a foot out at low speed without tuck held, then both settle into a low glide as the speed builds; a booster (`state.boosting`) drops them into a tuck. Without those fields nothing changes.
- **Nine more idles.** Standing or on the chair: knocking snow off the gloves, a neck roll, shading the eyes to scout the run, a wave, pulling the collar zip up. Standing only: knee bends to warm up. Snowboarders also bend down to check the front binding and swing their arms across the chest. On the chair: leaning out to look at the run below.
- **Small moves while cruising.** After a few seconds in a straight line with no input, the rider now and then checks over a shoulder or loosens the shoulders. Head and shoulders only, and any steer, brake, tuck or jump ends it within a quarter second.
- **Rolls and dips.** The legs give as the snow pushes up and reach as it falls away, from the body's own vertical acceleration.
- **Rails and air.** Arms ride bent and lower for balance instead of straight out at shoulder height.
- **Crashes.** The arms are thrown out and up for the first moments of a fall before the hands find the snow, and a fast crash slowly spins on the snow as it slides, squaring up over the get-up.
- Rider lab: `action=tour` loops through turns, a tuck, a stop, a push off, an ollie, a crash and the get-up; `action=crash` repeats a crash at speed; `action=push` holds tuck from a standstill; `action=traverse` holds a line across the hill; `amp` scales the steer. The lab's snow is now a patch that follows the rider (one huge quad lost depth precision and swallowed a flat board).
- `tests/riderDepth.test.ts` covers the board roll, the heelside knees, the uphill edges at a stop, the eased takeoff, the crash spin and the snowboarder's one-foot push. `tests/riderIdles.test.ts` covers the idle player.

## 0.9.52 (unreleased): Sound

A sound pass. Every effect is synthesized in the browser, so the download does not grow: there are no new audio files. The old sound layer (one hiss for snow, one for wind, a lift hum) is replaced.

### Added

- **Snow that sounds like the snow you are on.** A carve, a skid and a straight glide are now three different sounds. A loaded edge tears a bright line through the turn and goes quiet between turns; a skid is a wide rough scrape; a hockey stop is the loudest of all. Groomers are a mid hiss, ice is brighter and glassy and rings when it skids, powder is nearly silent underfoot with a low rush as the snow moves aside, and thin cover over rock grinds. Edge chatter flutters the sound. The mix follows the blended surface, so crossing a run edge does not pop.
- **Wind** in stereo that rises with speed, with a whistle above about 60 km/h and buffeting near top speed. It brightens in the air and tightens in a tuck. The weather adds to it: a storm is loud standing still, and gusts come through.
- **Landings by surface and size.** Firm snow lands with a thump and a slap, powder with a soft whump, and a sketchy landing is heavier.
- **Crashes** thump, tumble and slide to a stop, and skis and poles clatter off in a hard fall. **Trees** sound like wood, branches and the snow coming off them, for a crash and (lighter) for a brush past a trunk.
- **Lifts.** Chairlifts have a drive hum at the stations, the grip rolling over each tower as you pass it, the chair creaking, the bar and the ramp at the top. The T-bar has skis sliding on the track, the rope, and the spring reeling the T in when you let go.
- **Places.** People talking in the village, lift machinery near a station, wind in the trees and mountain chickadees in the forest, a hollow howl on the open summit. They fall back as you pick up speed.
- **Interface sounds.** Menu moves and choices, pause, the 3-2-1-GO of a race start, gates, and chimes for landing grades, banked points, unlocks, a finish and a new best. The chimes follow the key of the procedural music.
- **Sound lab** at `sound.html`: play each sound on its own, or drive the snow and wind by hand with sliders.

### Changed

- Sound now starts on the first tap on phones. It used to wait for a touch to start, which phones do not count as permission to play audio; the same fix applies to the music.
- The audio engine sleeps while the tab is hidden or sound is muted, and recovers after a phone call interrupts it.
- A limiter keeps stacked impacts from clipping, and rumble below hearing is filtered out so small speakers do not rattle.
- Menu sounds play while the game is paused; the mountain still goes quiet.

## 0.9.51 (unreleased): Rider carry and transitions

The skier and snowboarder hold their bodies the way real riders do from the chase camera, studied frame by frame from close follow-cam footage. Physics, steering and the camera are unchanged. Builds on 0.9.48 (independent of the 0.9.49 graphics and 0.9.50 mountain passes).

### Changed

- **Bent elbows, hands in front.** The carried hands sat at 95% of the arm's length, so the arms looked locked straight and the poles stuck out like outriggers. They now keep the elbows bent (at most 84% of the arm), forward at about belt height, and the hands rise back up as the chest folds into a crouch instead of sinking to the knees. The inside hand leads the turn a little higher; the outside one stays forward by the outside knee instead of trailing behind the hip. Elbows hang back and down instead of flaring out.
- **Poles hang from the hands.** A carried pole now trails back from its own hand at about 55° (partly under gravity, so it does not lie flat along a steep pitch) instead of aiming at a fixed spot behind the boots, which swung it out sideways whenever the body leaned. A low inside hand drags its pole straight back. Plants strike beside the planting ski, not the body's centre. In the air the poles trail back from the hands, and a grabbing hand's pole no longer points out flat.
- **No stand-up at every edge change.** The legs stay flexed through the crossover: the crouch holds the recent peak of the lean and lets go slowly, and an edge change folds the legs a touch (a retraction release) instead of kicking the rider upright. Knees average about 75° through the crossover, up from about 63°. The back hinges further forward from the hips when moving (about 30° to 40°).
- **Hands follow through.** Each hand carries a little weight (a 5 Hz spring, stiffer during a plant), so quick changes like an edge change, a landing or a push settle instead of snapping.
- **Free arm out in a grab.** Holding a grab, the free arm swings out and up for balance, clear of the knees the grab pulls up. In the air the arms stay forward and a little wide instead of spread flat.
- **Board arms relaxed.** A snowboarder's hands ride about hip height and a little out from the body instead of up at the chest with the elbows folded tight. Heelside the chest comes further over the knees.
- `tests/riderCarry.test.ts` checks the carry through real linked turns: bent elbows, hands ahead of the hips, pole tips out of the snow and flexed knees at the crossover.
## 0.9.50 (unreleased): Whole-mountain pass

The Quickdraw side checked against the 2023 trail map and the LiDAR fall lines, so the runs go where the hill does and every way down links up. Builds on 0.9.48; numbered after the 0.9.49 graphics pass (PR #137), which it does not depend on.

### Changed

- **West Bank runs under the chair.** It now starts at the Quickdraw unload and follows the lift-line fall line down the chair's south side (left, looking up), 20 to 50 m from the cable, as the trail map draws it and as Stu describes it ("a fun mogul run right underneath the chairlift"). OSM started it on Ridge Run 270 m out and left the lift line as unnamed off-piste. The old Ridge Run entrance stays as a second way in. At the bottom it carries on down its open corridor to Village Traverse instead of stopping in the open.
- **Grouse Gulch starts at the top** on the chair's north side and links on to West Bank at the bottom.
- **Getting off Quickdraw.** On the flat summit you used to end facing south-west over the plateau, away from every run. The exit now faces where the hill falls away, around the top station: the front of the mountain, with the Ridge Run, Golden Eagle and Great Wall signs ahead and the chair on your left. Sloped lift tops are unchanged.
- **Runs join up.** Gromit, K, Magnum and cut L11 now start on the run above them (OSM started them 40 to 75 m short), and cut L11 links on to Grouse Gulch.

### Added

- `tests/mountainNetwork.test.ts`: every run starts on a lift top or another run and ends on a lift bottom or another run, and a bot skis 19 ways down from the Quickdraw top (the lift line, Ridge Run's drops, the bowl and every Wild Side run) to the bottom with no poling.

## 0.9.49 (unreleased): Light and atmosphere

A graphics pass on light, air and colour, with the same art direction and models. No new draw calls or triangles on any level. Builds on 0.9.48.

### Changed

- **Colour and tone.** Tone mapping moved from ACES to Khronos Neutral with a small built-in grade (a little contrast and saturation, cool shade and warm light). Sunlit snow is white instead of grey, jackets, signs and trees keep their colour, and the sky is blue again. The grade runs inside tone mapping, so it costs no extra pass.
- **Aerial haze.** Every material, including the snow, now shares one haze. It is thicker low in the valleys than on the ridges and glows warm toward the sun, and it matches the sky at the horizon. Distant ridges step back in layers instead of fading into one white.
- **Sky.** The horizon carries the same haze, so far ridges melt into it.
- **Snow shade.** Shaded and away-facing snow is a softer, cooler blue (it was tuned for ACES, which greyed it).
- **Forest shade past the shadow map.** Snow under and beside distant trees is shaded from the canopy map, looked up toward the sun, so forests and run edges read at any distance. On Low, which has no shadow map, it applies everywhere.
- **Tree crowns** are darker inside and low down, so trees have volume instead of flat colour.
- **Sky light on gear and metal.** The rider, lift steel, rails and cars pick up bounce light from the snow and reflect the sky (a small image-based light, rebuilt when the weather changes).
- **Drifting cloud shadows** on Bluebird and Light snow, on Medium and High.
- Weather presets give a haze visibility, sun glow and cloud shadow strength instead of linear fog near and far.

## 0.9.48 (unreleased): Snow effects

Bigger, livelier snow around the rider, read from the rider's state. Physics and steering are unchanged. Builds on 0.9.47.

### Added

- **Powder clouds.** Soft billows bloom and settle on hard landings, at the start of a crash, behind deep-snow turns and a little on a hard skidded stop. A small fixed pool (48 / 96 / 160 clouds on Low / Medium / High) in one instanced draw, shaded from above so snow on snow still reads.
- **Speed streaks.** From about 50 km/h (sooner in a tuck) faint snow streaks fly past toward the edges of the view, full by about 90 km/h. One additive line draw (120 / 220 / 360 streaks). The middle of the screen stays clear, and they are off with reduced motion.
- **Crash ploughing.** A crash throws a burst of spray and leaves a short plume while the body slides.

### Changed

- **Carve spray follows edge angle.** A shallow edge throws a whisper; a laid-over carve at speed throws a fan off the outside ski, which now throws most of it.
- **Spray is lit by the scene.** Flakes and clouds take their colour from the sun and sky, so they no longer glow at dusk.
- **Spray is cheaper.** Each live flake is written once as an instance instead of six vertices, and only the live range is uploaded.
- Draw calls (headless, Medium, same frames as 0.9.47): +0 when nothing is active, +1 for clouds, +1 for streaks at speed. CPU scene update stayed about 0.2 ms a frame.

## 0.9.47 (unreleased): Lighter forest, triangle budget

About 40,000 to 70,000 fewer triangles a frame on Medium and High, with the same look up close. Builds on 0.9.46.

### Changed

- **Compact trees in the outer near ring.** Medium and High drew full conifers (113 to 280 triangles each) for every tree within the near radius, measured to the centre of 192 m chunks. Chunks whose nearest edge is more than 60 m away (90 m on High) now use the compact shapes Low already uses (about a third of the triangles). No compact tree is ever closer to the camera than that.
- **Lean stand-ins further out.** Past 260 m (340 m on High) the mid-distance stand-ins drop from three cones and a trunk (20 triangles) to two cones (8). Low is unchanged.
- Both follow the view distance setting.
- Triangles a frame on Medium (headless, same views), 0.9.46 to 0.9.47: start 739k to 694k, village 1.15M to 1.11M, forest 1.06M to 1.01M, summit 745k to 681k, far 772k to 700k. Draw calls change by 0 to 6.
- `scripts/perf-spots.mjs --budget` fails when a standard spot draws more triangles than its level allows (Low 750k, Medium 1.25M, High 1.5M, about 15% over today), so growth shows up in review.

## 0.9.46 (unreleased): Terrain detail by distance

About 500,000 fewer triangles a frame on Medium, with the same look. Builds on 0.9.45.

### Changed

- **Far terrain uses fewer triangles.** The coarse terrain was one 5 m mesh drawn at full detail across the whole 3.2 by 2.6 km crop, about 680,000 triangles every frame. It is now cut into 160 m tiles. Each tile draws every vertex within 420 m of the camera, every second vertex to 950 m, every fourth to 1.8 km and every eighth beyond that. Short skirts hang under tile edges only where two neighbours differ, so no cracks show. Everything is still one draw call, and the index list is rebuilt only when a tile changes detail. The 2 m close-up tiles, the physics and the snow shading are unchanged.
- Triangles a frame (headless, same views), before and after: Medium start 1.23M to 0.74M, village 1.66M to 1.14M, forest 1.56M to 1.06M, summit 1.24M to 0.74M. Low village 751k to 625k. Draw calls are unchanged.
## 0.9.45 (unreleased): Rider animation (grabs, carving, landings, crashes, idles, slow speed, terrain style)

Driven by the rider's physics state; steering and physics are unchanged.

### Changed

- **Grabs take hold of the gear.** The hand used to hang 15 to 65 cm short (beside the knee) because only the arm moved. A grab now brings the skis or board up toward the hand and folds the back down to it, with the gear tilted toward the grabbed end and rolled onto an edge where that is the cheaper move, while keeping the knees off the chest. Every grab on skis and board reaches (new `tests/riderGrabs.test.ts`), and grab clipping is lower than before (Truck driver is now clean). The search costs about 0.1 ms a frame and only runs mid-grab.
- **Ski knee drive.** In a 50° carve the outside leg locked straight (6° of knee bend). The hips now drop until the longer leg keeps at least 26°, so both knees flex into the turn.
- **Snowboard heelside and toeside read differently.** Heelside the rider sits lower into the highbacks with both hands forward over the toes; toeside the knees drive in, the front hand reaches low toward the snow and the back hand trails. The shoulders lead the turn.
- **Landings absorb.** A landing folds the hips back and the chest down by how hard it hits, then the legs push back up.
- **Close calls.** Landing across the skis or board, very hard, or with a landing graded sketchy, the rider rocks, windmills the arms and skips one ski before catching it.
- **Getting up after a crash.** Over the last 0.85 s of a crash the rider gathers the gear under the hips and comes up to a crouch, a hand off the snow, before standing (it used to fade straight from lying down to skiing). New rider lab pose: Getting up.
- **Idle moves.** Stopped for a couple of seconds, the rider plays one of a dozen moves every few seconds: a look round, a shiver with the arms hugged in, straightening the goggles, a stretch, knocking snow off the skis, leaning on the poles, shifting from foot to foot, a glance at the watch, little hops on a board. Now and then (rarely) they crack a beer from the jacket pocket and take two long sips, or smoke a cigarette with three drags. On the chair: beer, smoke, shivers, goggles, looking round and swinging the legs. The can and cigarette are small code-built props in the right hand. Setting off fades any move out in a quarter second. Rider lab: `?idle=beer&idlet=4` (any move name, seconds in).
- **Pushing.** Heading up a slope the push becomes a herringbone (tips out, inside edges, short lifted steps, poles behind). Nearly stopped on the flat, a push uses either double poles or alternate arms with a parallel shuffle, picked each time.
- **No snap into a tuck.** On gentle snow the skating strokes fade out over the 2.5 m/s past the push speed instead of stopping dead, and the tuck starts as a high half tuck and folds down over the first second held and as the speed builds (sooner on steep snow). The racing tuck's hands sit higher, out of the thighs. The rider lab's Tuck pose now really tucks.
- **Snowboard at a crawl.** Below about 10 km/h the board wiggles under the rider; holding push or steer under about 6 km/h, the rider hops the board along.
- **Style from the terrain.** Steeps keep the rider low and forward with the hands out front and the chest further down the hill; powder sits back a little on a narrower stance with a bounce; ice goes low with the arms wide; speed compacts the stance with the hands forward.

## 0.9.44 (unreleased): Park lines and rolling starts

Every park now drops you in straight above a line you can ride without turning, and every event starts rolling.

### Changed

- **Straight drop-in for every park.** Each park gets a straight axis down its steepest clean fall (`dropInLine` in `world/park.ts`), and a park run starts at its top, facing straight down it, already at 22 km/h. Before, Claim Jumper started 200 m above its features facing about 80° off them, and Prospector's features followed the L2 trace through two uphill kinks.
- **Three lanes in every park.** Each station is main line in the middle, a jib lane on the left and a bigger lane on the right, 9 m apart. The main line needs no steering; turning takes you into the other lanes. Prospector now sits beside Claim Jumper on its skier's left (their lanes used to cross).
- **Jumps paced along the line.** Rows are placed where a rider coasting down the main line reaches each lip at a good speed, and the speed window on each sign is worked out from that jump's own shape on that slope (end of the deck to the bottom of the landing).
- **Park speed assist (with Landing assist on).** On a run-in the speed eases toward the next jump's sweet spot, and at takeoff the lip speed is trimmed into the window, so pointing it down the main line lands every jump on the slope. Tuck to carry more, brake to scrub. Ahead of a rail or box it eases to slide speed.
- **Speed cue, in and out.** The cue above shows the speed you will have at the lip (not your current speed) against the landing window, which lane you are in, and after the jump where you landed: Sweet spot, Cased the deck, or Overshot. A sweet-spot landing scores 25% more.
- **Combos link down a line.** While another park feature is coming up, the combo stays open four times longer before it banks, so a full run of features can be one combo.
- **Rolling event starts.** Every race leaves the gate at 22 km/h at least, and on the Chute and the Downhill the racer double-poles along the summit cat track until the course drops away. Hands-off, the Chute's slowest point in its first 300 m goes from 12 to 24 km/h. Timed runs and slaloms push off at 18 km/h.

Tests: `tests/parkLines.test.ts` rides every Apex park's main line hands-off (every jump in the sweet spot, no crash, under 3 m of drift, no overlap between parks) and checks the jump windows; `tests/eventStarts.test.ts` covers the rolling starts.

## 0.9.43 (unreleased): Quickdraw bowl layout

### Changed

- **The bowl is reachable from the chair.** Toilet Bowl, Chaser and the two Essendales start where Grandmother's Trail meets the lip of the bowl under the summit ridge, 300 to 420 m from the Quickdraw top, instead of 530 to 620 m away past a flat stretch of ridge where you ran out of speed. Toilet Bowl now drops through the middle of the headwall. The Essendales start a little way down the face, reached by short falling traverses from the Toilet Bowl entrance. A bot skiing from the chair without poling never drops below 13 km/h on the way in (it fell to 3 km/h before).
- **Chaser is in the bowl**, between Crusher and Toilet Bowl, where Stu skis it. The short cut by the Poma it used to name is unnamed again.
- **Traced runs join the runs around them.** The LiDAR-traced runs stopped 20 to 40 m short of the run they leave or feed, and some of those gaps held a band of trees you had to ski through (the tops of Jackpot, ShootOut, Any Which Way Glades and Highway 97C, the bottom of L14). Each gap within 50 m now gets a short cleared link.
## 0.9.42 (unreleased): main.ts split into game systems

No change to how the game plays. Builds on 0.9.41.

### Changed

- **Session state in one place.** The stage, skier, course, challenge, session, lift ride, fade, goals and other skiers were 13 loose variables in `main.ts`. They are now one `GameState` (`src/app/game/state.ts`) that the systems share.
- **Systems in their own modules** under `src/app/game/`: lift rides (boarding, skip, arrival shot, unloading), challenge flow (session events, results, run cards, fades, the per-frame world checks), the HUD, graphics setup (renderer, GPU reset, shader warm-up) and the frame driver. `main.ts` goes from 1,698 to about 1,100 lines.
- **One frame, in named phases.** `tick` now reads as menus, music, play (sim, ride, fade or start gate), the world around the skier, then drawing, each its own function in the same order as before.
- `scripts/smoke-modes.mjs` walks a built game through every mode (title, chair arrival and unload, pause, lift ride, event, park, test slopes, tutorial) and fails on any page error. On this change its output matches 0.9.41 apart from frame-timing noise.

## 0.9.41 (unreleased): Smooth motion between physics steps

The rider and camera now move evenly on any screen refresh rate. Builds on 0.9.40.

### Changed

- **Rendering blends the last two physics steps.** The sim runs at a fixed 120 Hz. A 75, 90 or 144 Hz screen (or a dropped frame) gets 0, 1 or 2 steps a frame, and drawing only the newest step moved the rider in uneven jumps that read as a loose, shaky ride. The rider, camera, spray and shadow focus now draw a blend between the last two steps, at most one step (8 ms) behind the sim. In a headless run with the frame clock held at 144 Hz, frame-to-frame unevenness of the rider's motion drops from 41% to 2% (90 Hz: 26% to 2%). Physics, scoring and sounds still use the newest step, so nothing about how the skis behave changes.
- `?nosmooth` turns the blend off for side-by-side comparison.

## 0.9.40 (unreleased): Arcade turning on every input

Holding left or right now links turns on any pitch, and keys, controller and touch steer the same way.

### Changed

- **One steering model for every input.** Held keys used to keep turning past straight across the hill and wind round uphill and backwards (up to 180° on a held key). Keys, sticks and touch now all aim the skis at an angle off the fall line. A held direction settles just short of straight across (86°, was 100° on sticks), and the other direction turns back down through the fall line. On a 20° pitch with 1.2 s holds, keys used to average 26 km/h against 31 km/h on a stick. Both now average 41 km/h. Only a nearly stopped skier (under 1.5 m/s) on gentle ground can still spin to face any way, so a slow cat track no longer turns you round.
- **Turns carve instead of sliding out.** The skis may lead the direction of travel by at most 16° while turning, and below 45 km/h the edge pulls the path round up to 30% harder (fading out by 85 km/h). Washouts need a grip ratio of 2.8 (was 1.9). In held linked turns on a 30° pitch, skidding drops from 20-30% of the time to under 1%, and washouts from 7-15 per 12 s to none. At 80 km/h the path reaches 60° in 1.0-1.1 s instead of 1.4-1.8 s.
- **Facing downhill is fast, across the hill is slow.** Turns no longer burn speed in a skid, so speed comes from how far across the hill you hold. To stop, brake, or brake while turning for a hockey stop. A held turn settles in a traverse rather than turning uphill to a stop.
- **Stick tuck and brake need a mostly vertical push.** A phone or controller stick pushed mostly sideways is a turn even if the thumb drifts down, so a hard turn no longer catches the brake. A push within about 55° of vertical still tucks or brakes.
- **Snow changes the edge, not the steering.** Linked turns now swing about the same on groomers, ice and powder. In a 15° test, powder reaches 53° per turn against 61° on a groomer (it was 42°), and ice reaches 49° (was 44°). Powder turns a bit quicker (`powderTurnDepth` 0.11 to 0.2) and ice grips a little more (1.2 g, was 1.0). What changes is a hammered edge. Each snow now has its own washout point: a groomer holds (no washouts in short hard turns at 75 km/h on 28°, was 14), park snow nearly holds, ice lets go (19 washouts), and powder never washes out but plows. Ice on a 28° pitch still slides in linked turns (about 30% of the time).
- **Trees knock you aside instead of down.** A tree now crashes you only when you hit it at 29 km/h or more straight into the trunk (was 20 km/h). Below that you shoulder off it: you lose some speed, bounce clear, and the skis point where you're now going, with a thump and a rumble. For 2.5 s after getting up, no tree can crash you, and you get up with at least 7 m of clear line downhill (was 3.5 m). In a dense test glade with linked turns, crashes at a 25 km/h cap went from 6 to 0 per 90 s, and repeat crashes from 1 to 0.
- **Looser follow camera.** The steady camera swings more slowly and keeps looking down the fall line further into a traverse. With 2.5 s holds it peaks at 48° off the fall line, down from 60°.

Values marked "guess" in `src/sim/constants.ts`, `src/player/input.ts` and `src/player/camera.ts` are first guesses, to tune in play. `npm run tune` now includes `tuning/inputs.test.ts` (keys, pad and touch on skis and the board, and each snow) and `tuning/trees.test.ts` (a dense glade), and the tune scripts print their tables again.

## 0.9.39 (2026-11-27): Smaller rider, fewer forest draws

Closes out the phase 1 performance and load items.

### Changed

- **Rider model 3.3 MB to about 0.57 MB.** The geometry is meshopt-compressed with 8-bit normals and tangents and 16-bit UVs and skin weights (positions stay full precision). The maps for every outfit used to be inside the GLB; each garment's mask and normal map is now its own JPEG, fetched the first time a rider wears it. The player's first rider costs about 1.05 MB instead of 3.3 MB, and the skin swaps in once the outfit's maps are in. The Rider & gear menu fetches the whole wardrobe when it opens, so picking a style shows it textured. Rider lab screenshots match 0.9.38 pixel for pixel. `npm run pack:rider` packs a fresh Blender export.
- **Distant forest merged into tiles.** Past the mid distance, forest chunks draw together a 768 m tile at a time (same trees, same stand-ins), instead of one draw call per chunk. A tile splits back into chunks as soon as any of them comes closer. Headless counts against 0.9.38: Low start 204 to 134 draws, village 412 to 276, summit 211 to 139; High start 259 to 201, village 464 to 298. The forest spot (all trees close) stays about the same. Screenshots match 0.9.38.

### Checked

- The oversized spire tree behind the summit hut (#25) is gone: no tree within 200 m of the Quickdraw top is over 11 m.
- The T-bar base (#9) has no flat brown triangle or black strips; the Blender T-bar terminal stands there now.

## 0.9.38 (2026-11-26): Lighter village and smaller first download

### Changed

- **Park hardware batched.** Rails, posts and boxes bake into one mesh per material (a box segment was six draw calls). At the village spot, Low goes from 1,072 to about 415 draws and High from 1,121 to about 465.
- **Lean tree stand-ins on Low.** Between near and mid, Low draws two-cone trees without a trunk.
- **Rider model loads later.** The 3.3 MB rider model starts once the height grids are in, instead of competing with them.
- **Smaller downloads.** A packed horizon (`horizon.delta.bin`) and gzip canopy grids, with fallback to the raw files. Bytes before the title screen drop from about 9.1 MB to 5.2 MB.
- **Title progress bar**, and the "Building the village" message paints before the build.

## 0.9.37 (2026-11-26): Phone screen, fullscreen and home screen

Last part of the mobile pass.

### Added

- **Fullscreen** in the pause menu, where the browser allows it (Android, desktop, iPad). iPhone Safari has no fullscreen for pages; add the game to the home screen instead.
- **Home screen app.** A web app manifest and icons: on Android it opens fullscreen, on iOS without the browser bars and drawn under the notch (the HUD already keeps to the safe area). The icon is a placeholder (peaks, sun and a ski track on the theme navy).
- **Screen stays on while skiing** (Screen Wake Lock, Android Chrome and iOS 16.4+). Menus and the title let it sleep, and the lock is taken again after switching apps.

### Changed

- **Touch controls follow the input used.** A finger on the screen brings up the stick and Jump on a touch laptop, and skiing with the keyboard puts them away on an iPad with a keyboard. Hints, the controls guide, the Runs wording and the Auto screen setting follow. The graphics level still comes from the device at start-up.
- **Game view height** uses `dvh`, so it fits when a phone browser's toolbars slide in and out.
- **Lift ride on touch** says "push up to speed up" (there is no Tuck button).

## 0.9.36 (2026-11-26): Menus on phones

Second part of the mobile pass.

### Changed

- **Runs & parks.** On a portrait phone a Map / List switch shows one at a time at full size, instead of a squeezed map with a sliver of list under it. In landscape the map and list sit side by side. On touch the lead reads "Tap a trail", not "Hover" and "Click".
- **Rider & gear.** In landscape the preview sits beside the swatches; in portrait it is a third of the screen with the swatches scrolling under it. The preview reshapes when the phone turns.
- **Challenges.** Event stories are behind "About this event", closed on phones and open elsewhere.
- **Pause menu on phones.** One column with the controls guide behind a Controls button. In landscape the actions sit in two columns with a one-line heading, so Resume, every menu and the toggles fit on screen.
- **Menu headers in landscape** are shorter and drop the lead line, so the map, preview and lists get the height.
- **Tap targets.** Chips, park layouts, guide tabs, Back, pause toggles, run rows, result buttons and the trail Go button are at least 44 px on touch; rider swatches are 40 px.
- **Touch wording.** The lift tip says to push the stick up (there is no Tuck button); the radio setting no longer says "P opens the player"; key hints are hidden on result buttons.

## 0.9.35 (2026-11-26): Minimal screen on phones

First part of the mobile pass. On a phone the HUD, map, tips and buttons covered close to half the screen in portrait.

### Added

- **Settings, Screen while skiing: Auto, Minimal or Full.** Auto is Minimal on touch screens and Full elsewhere, so desktop is unchanged.
- **Minimal screen.** One slim row at the top: speed on the left and an icon-only pause on the right. The run name and clock show as a pill between them for a few seconds when the run changes (a new run, a restart, the top of a lift), and stay up for timed runs, parks and events.
- **Music player in the pause menu.** The ♪ button is hidden on the minimal screen; Pause, Music player opens it.

### Changed

- **Minimal screen:** the resort map starts off (Pause, Resort map turns it on, tucked under the pause button); Grab only shows in the air or on a rail; Jump and Grab are lighter and sized to the screen; tips, lessons and the park cue sit under the top row and are smaller; the trick feed is smaller; the controls hint sits low on the left; the data credits move from the bottom of the run to the title screen and the foot of the pause menu.

## 0.9.34 (2026-11-26): Softer snowboard lean

### Fixed

- **Snowboard lean.** Since 0.9.32 the board rider drew the full physics lean, and with the stance pivoting about the edge the legs peaked at 55° against 48° of physics lean, which read as too intense. The board now draws 80% of the physics lean on a slightly softer spring, so the legs peak just under the physics. The skier is unchanged.

## 0.9.33 (2026-11-26): Race starts, race gates, moguls and lift tops

From Stu's 2026-11-26 playtest notes.

### Changed

- **Race start.** Holding forward through 3, 2, 1 was called a false start, so you had to keep your hands off the keys. You can now hold forward through the count and go at GO. A push timed onto GO (up to 0.35 s before or 0.3 s after) is a fast start. There are no false starts.
- **Race gates.** The wide panel spanning every gate blocked the view down the course. Slalom gates are now single bare poles; GS and downhill gates have a pair of poles at each end with a small panel (0.75 by 0.5 m, as FIS sets them) between them. Nothing spans the gate.
- **Mogul comp.** The autopilot held the line with the brake, so the skier hockey-stopped down most of the comp with the skis sideways and the turns you tapped never showed. On each beat the skis now pivot about 30° across the fall line to the new side, the comp holds the target speed through the bumps without the brake, and the skier squares up to each air ramp so the take-off is straight.
- **Getting off at the top.** The unload picks a spot clear of the station, the lift line, buildings and trees, with open snow both ways across the hill. On gentle ground you stop facing down the fall line; on steeper ground, across it on your edges, standing still, so one turn takes you down either way. The T-bar used to leave you beside the return wheel facing uphill.

### Fixed

- **Floating lift shacks.** Stations stood at the ground under their centre, so on a slope a corner hung in the air (the Quickdraw top hut by 1.3 m). Their walls and legs now reach down to the snow.
- **Bump back when letting go of a turn.** On release the hips snapped back toward the middle of the stance in one frame while the body still leaned. The skis and hips now ease off the edge when the steer is let go; linked turns still show the physics edge as it is.

## 0.9.32 (2026-11-26): Riders lean like the physics

### Fixed

- **Full lean.** The rider drew about 20% less lean than the turn needs and caught up about 110 ms late, and the skis were drawn about 7° flatter than the edge the physics was carving on. The lean now follows the physics (a 5.5 Hz spring, about 20 ms behind) with no 49° cap, and the skis show the physics edge. At an edge change the body crosses over once the old edge lets go, not before, so the hips never swing out past a ski that is still biting.
- **Angulation builds with the edge.** On skis the hips, spine and chest tilt back toward the outside ski by 15% of the lean on a flat ski, building to 45% past about 25° of edge, so a hard carve is legs inclined and shoulders nearer level rather than one tilted stick. The head now stays level with the horizon on snow. The outside leg extends and the inside one folds, about 12 cm of difference at 45° of edge.
- **Chest down the fall line.** The chest is now aimed from the fall line (30% of the way to the skis) on a 3.5 Hz spring, so it stays down the hill in short turns too. It used to follow the skis 60% of the way, slowly.
- **Snowboard stance.** The board rider had borrowed the skier's legs: a frog squat when cruising (85° of knee bend), sitting on the heels on the heel edge, and folded flat over the toe edge with the knees bent back and a hand in the snow. The board now has its own stance: hips over the middle of the bindings at a height set by the knee bend (about 35° cruising), the lean taken about the edge in use, knees over the toes and a little in, the torso leaning across the board (upright over the toe edge, chest over the knees on the heel edge), and hands kept above the snow. The board's roll now follows the physics edge (up to 57°, was capped at 41°).

### Added

- **Turn tests** (development). The real sim drives the real rider through linked turns on skis and on a board, and the test checks the angulation, the drawn edge and lean, the chest against the fall line, and the board stance on both edges.
- **Close camera in the rider lab** (development). `rider.html?sim&cam=back` (or `front`, `side`, with `dist` in metres) follows the rider with a close camera fixed to the direction of travel.

## 0.9.31 (2026-11-25): Physics tuning

Physics fixes from the 2026-11-25 playtest, measured with the new lab in `game/tuning/physlab.test.ts`.

### Changed

- **Faster tuck.** The tuck had more drag than a real one, so a straight run topped out at 134 km/h on 25° and the Chute's 151 km/h Pehota benchmark was out of reach. It now tops out near 160 km/h on 25° (120 km/h on 15°).
- **Edging takes time.** The edge rolled from flat to 50° in about 0.19 s, so a 200 ms key tap reached the full edge and washed out. It now takes about 0.28 s.
- **Keyboard edge by speed.** Keys are all or nothing, so keyboard steering now asks for the full edge up to 60 km/h, easing to 32° at 110 km/h. A tap at speed holds an arc instead of washing out. A stick or touch can still ask for the full edge.
- **Real hockey stops.** Stops were about 1.5 to 1.9 g and the same on every slope. They are now 0.64 to 0.83 g and take longer on steeps: from 50 km/h, 1.8 s on 10° and 2.2 s on 30°.
- **Softer short landings.** The legs soak up the first 2.5 m/s of a short hop's impact, so a clean little air no longer costs a big chunk of speed.

### Fixed

- **Steering at low frame rates.** A key tap was read once per frame and held for the whole frame, so the same tap turned about 12 times as far at 5 fps as at 60 fps. Keys now ramp on their real press and release times, so a tap turns the same at any frame rate.
- **Moguls comp airs.** A straight air off the top or bottom kicker shorter than 0.5 s scored nothing. In the moguls comp and aerials, every air over 0.25 s is now judged.

## 0.9.30 (2026-11-25): Race day fixes

Fixes from the 2026-11-25 playtest of the events.

### Fixed

- **Finish run-out.** Shoot the Chute and the Downhill froze the racer mid-air at 100+ km/h when the results came up. Now the clock stops at the line, the racer brakes to a stop, and the results show below 10 km/h (or after 5 s).
- **Stuck forever.** A racer stopped in the start gate or stuck in powder beside a course kept the clock running with no end. With the clock running, less than 3 m of progress down the course in 20 s is now "No progress: DNF".
- **False start.** The "False start" message was replaced by the count on the very next frame. It now shows for 1.2 s before the count starts again from 3.
- **Quick taps.** A key pressed and released between two slow frames was missed. Every tap now counts for at least one frame.
- **Moguls on the race line.** The Gunbarrel moguls sat on the Downhill line (20 takeoffs in one run). While a race runs, its track is groomed: the mapped moguls on it go flat and the snow rides as groomed, including the park ground at the top of the slalom. Free skiing keeps every mogul field.

### Changed

- **Out of the gate.** A racer who has not pushed off by GO skates out for the first 1.5 s. Holding the brake stays put.
- **No trick cards in races.** Downhill, slalom, GS, Match Your Time and the Chute are timed, so trick pop-ups and combos are off on the course.

## 0.9.29 (2026-11-25): Crashes stay on the snow

### Fixed

- **Crash arms.** After a crash the arm underneath lay about 25 cm inside the snow, and the top hand floated in the air. Both hands now rest on the snow beside the body.
- **Crash tumble.** In a hard crash the body cartwheeled around hips held near the snow, so the head and chest went up to 66 cm into it. The body now rolls over the snow instead.
- **Legs keep their boots.** The yard-sale could throw a ski further from the hip than the leg is long, leaving the shin hanging up to 25 cm off its boot. Thrown skis now stay within reach.

### Added

- **Rider clipping check** (development). A test poses the real skinned outfit in every rider lab pose and measures any cloth cutting into another body part or the snow, and fails if a change makes it worse. Another test checks every shin ends at its boot. `rider.html?clip` marks the clipping in red.

## 0.9.28 (2026-11-25): Chair 9 FM

### Changed

- **Controller:** D-pad right no longer restarts the run (use Pause, Restart); D-pad left and right now skip songs.

### Added

- **Radio.** A new music source with six joke songs about skiing (a sea shanty about a yard sale, T-bar blues, a power ballad for the singles line, flat-light pop punk, an après polka and a dubstep igloo party) and two instrumentals, shuffled with no repeats. Play everything, only the sing-along songs, or only the instrumentals.
- **Pocket player.** Press P (or the ♪ button, or R3 on a controller) to pull out a little MP3 player with the song, artist, progress, previous, play/pause, next, the playlist, a Lyrics button and a song list to pick any song in the game. `[` and `]`, or D-pad left and right, skip songs with it closed. Songs pause while a menu is open.
- **Sing-along lyrics.** The words fill in time with the song, low on screen while skiing and in a bubble by the rider's head on lifts. Turn them off on the player or in Settings, Sound.
- **Free songs.** Three CC0 tracks from OpenGameArt on the radio: Black Diamond (drum and bass made for a snowboarding game) and Funked Up by Joth, and Happy Synths by 3xBlast.
- **Synth songs.** Four named songs from the procedural music (Corduroy, Tree Well, Bluebird, Night Groom), each its own key and tempo, in the song list and skipped through with next and previous when the synth plays.
- **Tracks** now has two instrumentals: a calm one for lifts and cruising, a driving one for steeps and the park.

## 0.9.27 (2026-11-25): Rider legs in turns and pushes

### Fixed

- **Legs lean into the turn.** In a carve the shins leaned into the turn with the edged skis, but the hips stayed out over the boots, so the thighs leaned back the other way and every knee made a sideways Z. The hips now sit where the legs can incline with the skis (about 40 to 50 cm inside the boots in a hard carve), so thigh and shin lean in together. Through the edge change the legs swing across under the body instead of kinking.
- **Skating push.** The pushing ski now goes well out to the side on an extending leg, instead of sliding about under a standing body.

## 0.9.26 (2026-11-25): Rider legs

### Fixed

- **Knees bend like knees.** The leg solver let the shin bend sideways off the thigh (up to about 45° in a carve or hockey stop), so the trousers folded across the knee. The thigh now turns so the kneecap faces the bend and the knee is a true hinge.
- **No more permanent squat.** The rider stood with the knees bent about 85° all the time, so driving the knees into a turn swung the thighs out flat. The stance is now about 55° standing and 60° cruising, deeper as you crouch, carve or tuck, and the shins follow the boot cuffs.
- **Double-poling** pushes from the waist on fairly straight legs, with a knee dip on each stroke, instead of sitting into a squat.

## 0.9.25 (2026-11-25): UI and UX pass

### Changed

- A new look across the whole interface: frosted glass menus, white type, large light numbers and one orange accent.
- **HUD.** The run name and clock sit top left without a box. Speed is a large readout at the bottom left with a bar that fills to 100 km/h. Pause is a round button, and the controls hint fades back after 10 s.
- **Title screen.** A text menu with a short line under each choice, plus tiles for medals, runs skied and gold nuggets.
- **Pause.** The game blurs behind the menu. Toggles show On or Off, and the controls guide sits beside the menu.
- **Menus.** Runs and parks, Rider, Challenges and Settings share one header with a Back button (Esc). Settings is grouped into Graphics, Mountain, Camera, Controls, Sound and Assists.
- **Results.** A big time or score, a medal that pops in, then the stats and buttons.
- **Feedback.** Trick pop-ups show the trick, a landing grade, the points and the combo multiplier. The run card, tutorial card (with a lesson progress bar), park speed cue, race countdown and touch buttons match the new style.

### Added

- Arrow keys move through every menu, like the D-pad.

## 0.9.24 (2026-11-25): Apex events and competition mechanics

### Added

- Apex events, a new section at the top of Challenges, each with a line of real history and its rules. The course, gates, crowd and props appear only while you race that event, never in free ski.
- **Racing.**
  - A start gate for every race: 3, 2, 1, GO. Push just after GO for a fast start; push before it and the count begins again.
  - Gate grades: a carved pass close to the turning pole is **Tight** and gives a little speed, a skidded one gives none. The results count tight, clean and skidded gates.
  - The **racing line assist** (Settings, on by default): steer toward the next gate and it pulls you onto the arc round the pole. Steering away gets no help.
  - A **ghost** of your best run in each single-run race to chase. The split pop-ups show the gap to your best split.
- **Shoot the Chute**: from the summit down the Chute to the old upper parking lot. No gates, a radar on the steep lower pitch, and a crash is a DNF. The crowd and parked cars line the finish, and Eric Pehota's 151 km/h is the benchmark.
- **Apex Downhill**: the FIS Gunbarrel downhill, from the summit start house to the old upper lot.
  - Downhill gates with orange safety netting on the Gunbarrel pitch.
  - Split clocks at the top and bottom of Gunbarrel, plus a speed trap.
  - A missed gate disqualifies and a crash is a DNF.
- **Apex Slalom**: a "slalom factory" on Okanagan Run with tight gates, two runs and a combined time.
- **Teck Open GS**: red and blue gates down Old Mill to the timing hut.
- **Kristi's Moguls**: a new mechanic on the real Nor-Am course, a straight 220 m lane on Kristi's steady pitch.
  - Tap left or right on each bump and your skier holds the line.
  - Hit the beat (shown on the beat strip) and the speed climbs, so the bumps come faster. A miss drops the speed back, and three in a row and you are out.
  - Trick off the top and bottom airs.
  - Judged out of 100: turns 60, air 20, speed 20.
  - The bumps are laid on Kristi's only while the comp runs.
- **Aerials** at the Aerial Site, switched to its aerial layout for the event only. Your two best jumps count, each scored as degree of difficulty (flips, spins, a grab) times form (the landing).
- **Match Your Time** (the 50th anniversary race): ski Maverick twice. The score is the difference between the two runs.

### Fixed

- Starting a challenge from a chair no longer leaves the camera at the lift.

## 0.9.23 (2026-11-25): Runs pass B (glades, moguls, grooming, summit landmarks)

From the Apex research handoff (`docs/review/apex-terrain-handoff.md`, `run-profiles.json`).

### Added

- Four glades from the 2025/26 trail map: Any Which Way Glades, Granny's Glades, Fools Gold and Hidden Gold (`world/glades.ts`, polygons from the handoff). Their trees are thinned into open lanes about 7 m wide down the fall line, with clumps between; about 40% of the trees stay. Each glade has a trail-head board at its top, shows its name in the HUD and on the map (hover and click inside it), and a map trip starts you at its top. The forest outside the glades is unchanged.
- Moguls on Sunbowl, Make My Day, Old Mill, Gunbarrel and K2, as seen in the footage; wide runs (Sunbowl, Old Mill, K2) get five to seven mogul lanes instead of three.
- Chop on Crusher and Hanks: ungroomed, lower and looser bumps (about 0.2 to 0.4 m) instead of corduroy.
- Grandmother's Trail is packed, skier-tracked snow: groomed underfoot, no fresh corduroy (a flag in the surface mask's spare blue channel).
- Orange slat snow fencing round the Quickdraw top where the plateau rolls over into steep ground, kept off every run, lift line and the Pit cliff; and the Tooth/Tusk wooden signpost at the top of Tooth Tusk, arrows left to Tooth and right to Tusk. Both are solid.
- Tests against the handoff's LiDAR run profiles: every profiled run is found on a line of the same length, pitches agree within 0.5°, run corridors stay inside the measured clearings, tree-lined runs keep at least half of theirs, and runs where the footage saw moguls have them (`tests/runProfiles.test.ts`). Pass B tests check glade density and lanes, mogul and chop heights, corduroy and the landmarks (`tests/runPassB.test.ts`).

### Changed

- Dawdler 1 is narrower (23 m open in the LiDAR; the blue-run default cut 39 m into its trees).
- Mogul meshes are split into chunks (384 m on Low, 256 m above) drawn only near the camera (170 m on Low, 260 m Medium, 340 m High), and use 40 instead of 84 triangles a bump on Low. The physics keeps every bump.
- The padded lift towers were already in `lifts.glb` (orange pads on Quickdraw, yellow on Stock's); a test now keeps them there.

## 0.9.22 (2026-11-25): Adaptive music

### Added

- Adaptive music, on by default and made in the browser. It follows how you ski: ambient pads on lifts, in menus and standing still; a mellow beat when cruising; four-on-the-floor drive with 16th hats and tom fills on steeps and at speed; a broken beat with chord stabs and a shaker in the park, in the air, on rails and after tricks. One key and tempo per session, changes land on bar lines, and speed opens up the sound inside each mood.
- Settings: Music on or off, Music source (Procedural or Tracks) and Music volume, saved with the other settings. The music ducks under crashes and hard landings and pauses while the tab is hidden.
- The Tracks source plays open-licence tracks listed in `game/public/audio/music/tracks.json`, loaded only when picked. No tracks are bundled yet, so it plays the procedural music until some are added.

## 0.9.21 (2026-11-25): Lifts and the Gunbarrel modelled from photos

### Added

- The lifts are modelled in Blender from Liftblog photos (`tools/blender/build_lifts.py`, `game/research/scenery-references.md`):
  - Quickdraw: open galvanized quads with slatted benches, bars and footrests; grey tube towers with orange base pads, walkways and sheave trains; early Doppelmayr Uni terminals with the rounded white housing and tinted glass band, operator huts, signs, rope fencing and the antenna mast.
  - Stock's: Müller triples with the loop back, the A-frame drive cabin on splayed legs at the top, the green portal return with its counterweight at the bottom.
  - T-Bar: the blue counterweight column painted with snowflakes, the yellow bullwheel, yellow lattice portal towers, the top portal and lookout hut with the run board.
- The Gunbarrel Saloon is modelled on its OSM footprint: brown board-and-batten walls, two glazed front gables with log trusses, a porch, the log-railed deck with picnic tables facing the slope, string lights, the round GUNBARREL sign, a flag and a stone chimney (`tools/blender/build_buildings.py`).
- The Apex Mountain Inn is modelled too: ochre lap siding over a stone base, framed windows on four storeys, staggered timber balconies, cross gables over the wings, chimneys.

### Fixed

- Groomer tracks are two clean carve lines, one per ski, instead of one wide track: the snow stamp paints a groove under each ski (a skid still smears them into one scrape), and on Medium and High the crisp ribbons now show on firm snow, fading only where the deep-snow trenches are (Stu's playtest).
- The Blender rider's ankles no longer fold sideways in turns: each knee aims up its boot cuff, so the shin rolls onto the edge with the boot and the knee angulates into the turn (Stu's playtest).

### Changed

- Scenery models load alongside the world data; the code-built lifts and building shells stay as the fallback.
- Lift and building models are reviewed in Blender from four sides (`tools/blender/review_scenery.py`), drawn one-sided as the game draws them.

## 0.9.20 (2026-11-24): A rider built in Blender, with jacket styles

### Added

- The rider's body is a skinned model built in Blender (`tools/blender/build_rider.py`, exported to `game/public/models/rider.glb`), bound to the same joints the animation already drives, so carving, tucks, grabs, rails, crashes and lift poses all carry over. Fabric has baked folds, seams, zips, stitching, quilting and knit, plus soft ambient occlusion; every palette colour still works through a colour mask.
- Styles in Rider & gear: jackets (shell, park rat tall-tee, racer, hoodie, puffer), pants (baggy, slim, race), gloves (mitts, gloves, pipe gloves) and headwear (helmet, beanie, cap). Other skiers on the hill pick random styles.
- Cloth physics: the jacket hem, folded hood, hoodie drawstrings and beanie pom swing toward the apparent gravity the rider feels plus the airflow, so they hang straight down in a tuck, stream back at speed, swing forward on a hard stop and float up in the air. Loose fabric (hems, cuffs, baggy legs) ripples in the wind at speed. The backpack bounces. Wrists bend toward the poles.
- Snow sticks to the clothes: a crash packs it on in patches on the side that hit (more for a harder fall), and skiing deep powder cakes the legs from the boots up, higher in deeper snow. Crash snow fades over about a minute, faster at speed; leg snow clears about 25 seconds after leaving the powder. `rider.html?snow` shows it.
- Two look passes on the model, reviewed from all sides in Blender renders (`tools/blender/review_rider.py`): high funnel collars on the shell, racer and puffer; chest, shoulder blades, sloping shoulders and a waist on the torso; a back hem that hangs lower; seat, thighs and kneecaps on the pants with stitched knee panels; framed goggles with a nose cut-out and a strap; a smoother helmet brim; a folded hood lying on the back; a snugger gaiter; hair under beanies and caps; deeper folds at the elbows, knees and hips; a soft fabric sheen and shinier zips.

### Changed

- Each rider draws 31 meshes and about 15k triangles instead of 75 and 21.3k. The old code-built rider stays as a fallback while the model loads, if it fails to load, and with `?noskin`.
- The Fit choice (baggy or slim) became the Pants style; saved outfits carry over.

## 0.9.19 (2026-11-24): Deep snow that keeps up, quieter poles

### Fixed

- Deep snow lagged and appeared in chunks behind the skier: the 0.9.16 partial texture uploads passed multi-row ranges, which three.js uploads as one row, so WebGL rejected them and the trenches only reached the GPU when the whole texture refreshed. Uploads are now one range per changed row (`fx/rowUpload.ts`, tested). The ski-track stamp had the same bug and the same fix.
- Trench walls no longer render as jagged grey rock: steep-rock and scour rules read the ground's own slope, not the trench walls.
- The white ribbon tracks no longer float over the trenches; they hide where the deep-snow patch draws (Medium and High) and stay on Low.

### Changed

- Trenches sit in a soft blue shade and berms catch a little more light, so tracks read in flat light.
- The pole plant is a soft low tick, nearly silent in powder, and the edge-change thump under it is gentler (Stu: far too loud).

## 0.9.18 (2026-11-24): Run pass A, names and layout from the Apex research

### Added

- Five upper Quickdraw south-face runs from the research handoff (`docs/review/apex-terrain`): Toilet Bowl, Essendale Ward 1 and 2 (blacks), Tooth Tusk and Sweet Sue (double blacks). Ungroomed. Lines are LiDAR fall-line drafts placed in the trail-map order Stu confirmed, so each may be off by a gully.
- Wildly Easy, a blue on the Wildside.

### Changed

- Wildside traces named: Jackpot, Gun Slinger, ShootOut, Showdown (order confirmed by Stu); the two westmost are Any Which Way Glades. L3 is Chaser.
- Gambit, Spruce Hollow and Hang 'em High split into Upper and Lower runs at their junctions, as the grooming report names them. Upper and Lower Wishbone are one blue Wishbone. Grandmother's Trail is blue.
- Traces with no known name are "Unnamed cut L…" and stay out of run challenges.
- Saved medals, bests and the run checklist follow every rename; results for a whole split run carry to its upper part.

## 0.9.17 (2026-11-24): Arrivals, unloads, parks and rider feel

### Changed

- Free ski starts on the Quickdraw chair, a few seconds from the top: you ride in, stand up and ski off. A chair is lined up for you, so you always arrive seated.
- Lift arrivals hold a camera shot beside the top station's exit instead of following you through the terminal (which used to hide its roof and walls), then ease back to the follow camera without a cut.
- T-bar and Magic Carpet unloads: hold on to the top, let the bar go round the bullwheel, drift aside away from the lift line and stop, then pick your own way. Every unload turns toward open ground, so the carpet no longer drops you facing an apartment block.
- Deep snow: trenches appear under the skis at once (the sim still packs its own copy a moment later), with smoother walls (8 cm field, finer patch: 0.12 m on Medium, 0.1 m on High) and wider, more natural ski tracks.
- Rider: a forward tap at cruising speed (18 to 40 km/h) is a double-pole push that adds speed; holding forward settles into a tuck after a third of a second, and the tuck deepens with speed. The body now leans against gravity rather than the slope, so it stays plumb on traverses and no longer over-leans into banked turns.
- Parks: the old "Prospector" OSM park is the Aerial Site. Prospector is the blue run beside Claim Jumper (trace L2) with its own park: rails, boxes, a quarter-pipe step-over and jump lines. Claim Jumper is the XL line: a straight shot through ever bigger tables up to a new Pro gap. Every station in the named parks offers two or three features.

### Fixed

- The Magic Carpet follows the ground in 2 m pieces; it was one level box floating over half its length.
- Distant windows no longer flicker: antialiased edges, fading to the average wall and glass colour when a window is a few pixels wide.

## 0.9.16 (2026-11-24): Deep snow, West Bank and The Pit, runs that fit

### Added

- Deep snow: skis cut trenches as deep as they sink and push the snow into berms beside them; skids plough a wide swath and a crash leaves a crater. Medium and High draw it as real geometry in a fine patch around the player (`world/snowDeform.ts`, `render/terrain/snowPatchView.ts`). On every level the sim reads it back, so your own tracks are packed, shallower and a little faster.
- West Bank is an ungroomed mogul run under Quickdraw, wider, with a rock drop beside the Quickdraw tower closest to the run.
- The Pit is an ungroomed big-mountain face: a big cliff where it rolls over at the top and a rock band with chutes through the steep middle. Drops are solid rock you ski onto and launch off (`world/cliffs.ts`); trees stay off them and their landings.

### Changed

- Run corridors follow the real LiDAR clearings: runs widen into open ground beside them and give standing forest at their outer edge back to the trees (`world/runEdges.ts`).
- Edge saplings only grow at a true run edge, so no more small trees in the middle of runs where runs merge (the Quickdraw base and elsewhere).
- Corduroy leans toward the fall line on runs that head downhill; traverses keep their heading.
- Windows have light trim, a centre mullion, sky reflections and some blank bays instead of one uniform grid.

### Performance

- Ski-track stamp uploads only the rows painted each frame (a few KB instead of 1 MB).
- Forest chunks switch detail with 30 m of hysteresis, so a camera at the boundary no longer refills every near tree each frame.
- Terrain detail streaming skips its per-frame bookkeeping when nothing changed.
- Shaders compile at load (`compileAsync`), not on first sight mid-run.
- three.js ships as its own cached chunk.

## 0.9.15 (2026-11-24): Summit, towers and windows

### Fixed

- Windows on every building again. Since 0.9.4 the far level of detail had none, and it was picked by distance to the village centre, so the summit hut and outlying buildings never showed windows.
- One building on the summit: the Billy Goat Hut now sits on its OSM footprint, and the duplicate shells around it are gone.
- Peak names no longer hang overhead behind the HUD when you stand on the summit (hidden within 150 m).

### Added

- Telecom towers on both peaks: a lattice tower and a monopole with equipment cabinets on the south side of the Beaconsfield summit (solid), and an antenna farm (two lattice towers, a monopole, cabinets) on Apex Mountain to the south. One merged draw call.

## 0.9.14 (2026-11-24): Terrain blending

### Changed

- Summit wind-scour follows the terrain instead of a noise pattern above 2100 m: a wind-exposure field (`world/exposure.ts`) from ridge shape, slope, aspect to the prevailing wind, elevation (fading in from 2040 to 2150 m) and tree cover. Ridges and windward faces scour; plateaus, hollows and lee slopes keep their snow.
- Crust and rock blend per pixel with warped, rotated noise, so patches have organic edges instead of 2.5 m square texels. Rock breaks through as boulder clusters on gentle ground and as slabs on steeper ground, dusted with snow on ledges and in cracks.
- Wind crust replaces the flat blue ice: grey-white with sastrugi ridges, glazed patches and grit near outcrops.
- Steep-slope rock shows as ragged outcrops instead of a smooth fade.
- Corduroy cross-fades where runs with different grooming directions meet, instead of switching in 2.5 m steps.
- Skiing: the sim reads the same exposure field, so crust skis like ice and exposed rock is a new slow, chattery `rock` surface. New coach tips for both.

## 0.9.13 (2026-11-24): Edge saplings and summit wind-scour

### Changed

- Short edge saplings (<4 m, no trunk collision) plant just inside clear run corridors on Medium+ density.
- Summit powder above ~2100 m ASL scours to ice/rock patches for wind-blown look (groomed runs left alone).

## 0.9.12 (2026-11-24): Modest Saloon and lodge hero pass

### Changed

- Gunbarrel Saloon and Apex Mountain Inn get preferred gables, barn-red / yellow walls, thicker eave snow, near porch lips, wall boards, and chimneys (existing shells — not a photo rebuild).

## 0.9.11 (2026-11-24): Ragged run edges and deeper moguls

### Changed

- Run edges use a stronger wobble band and a third noise octave so corridors read less ruled.
- Mogul fields: taller crests (~0.5–0.94 m), slightly wider spacing, mesh casts shadows (no-op on Low).

## 0.9.10 (2026-11-24): T-bar, Magic Carpet, and maze hint

### Changed

- T-bar: blue drive house at the bottom, yellow return + lookout at the top, portal towers, shorter yellow hangers.
- Magic Carpet: wider belt, side rails, end ramps, light clear cover over mid-span.
- Quickdraw bottom: short orange load corral (maze hint).

## 0.9.9 (2026-11-24): Thicker village roofs and place boards

### Changed

- Gable roofs: deeper overhang, lifted snow load, near-only soft snow cap and chimneys.
- Flat roofs: snow slab 0.35 → 0.55 m; fascia still under the load.
- Named village places get timber trail-style boards at ground (floating labels kept for distance).

## 0.9.8 (2026-11-24): Stock's terminals and lift polish

### Changed

- Stock's Chair falls back to a triple when OSM omits occupancy; Quickdraw to a quad.
- Stock's gets open green bottom returns and a grey-green top drive cabin (not Uni hoods).
- Quickdraw Uni hood a touch rounder; galvanized chair/tower metal slightly brighter.

## 0.9.7 (2026-11-24): Heavier tree snow and summit ghosts

### Changed

- Summit species mix leans harder into snow ghosts (short and tall stands above ~2080 m).
- Near spruce / fir / krummholz carry thicker branch snow; compact LODs match.
- Far stand-in needles and frost tint read whiter from the air (no extra draw calls).

## 0.9.6 (2026-11-24): Wider groomers and lift clearings

### Changed

- Groomed half-widths: easy 22 m, intermediate 20 m, advanced 15 m (ungroomed / expert unchanged).
- Lift-line clearance half-width 12 → 14 m; terminal clear 18 → 20 m (ragged edges kept).

## 0.9.5 (2026-11-24): Safer main / rider module split

### Changed

- Pulled Auto graphics cap helpers and graphics-fail UI out of `main.ts`.
- Rider update: Spring, double-pole, crash yard-sale pose, and chair sit pose live in their own modules (behavior unchanged). Deeper ski-pose split deferred as too risky for a silent refactor.

## 0.9.4 (2026-11-24): Building LOD and longer High shadows

### Changed

- Buildings swap to a cheaper far shell (no window shader / fascia) past ~340 m from the village cluster.
- `findLots` stamps a near-building mask instead of scanning every cell against every footprint centre.
- High quality shadow box half-extent 110 → 160 m (map size unchanged; 0.9.1 village/forest budgets kept).

## 0.9.3 (2026-11-24): World gear pickups

### Added

- Hard crashes (about 12 m/s+) leave skis/poles (or board) on the snow; ski over them to re-attach. Soft crashes keep the visual gather only.
- Coach tip while gear is still out; awkward glide until skis are back; failsafe auto-collect after ~14 s.

## 0.9.2 (2026-11-24): Sample layers and near-miss feel

### Added

- Bundled plant / landing / latch WAV ticks under `public/audio/` (replaceable recorded takes).
- Flat-light HUD cue when that weather preset is selected.
- Near-miss NPC whoosh + soft rumble; bump contacts share a lighter cue.
- Rail nose/tail press counterbalance arm poses.

## 0.9.1 (2026-11-24): High LOD and village draw budgets

### Changed

- Village props: Low hut-only, Medium thinned cars (no patio/spindles, no prop shadows), High full; cars/decks distance-cull past ~420 m.
- Texture anisotropy follows quality (2 / 4 / 8, capped by the GPU).
- Crop forest plant density scales with quality; Medium apron forest reach trimmed; High terrain detail ring widened.

## 0.9.0 (2026-11-24): Feel depth and High load cuts

### Added

- Optional one-shot WAVs (`public/audio/plant.wav`, `landing.wav`, `latch.wav`) layer on procedural plant/landing/latch ticks; missing files keep procedural-only audio.
- Weather gust pulses: wind and fog breathe on top of the selected preset (stronger in storm).
- Idle / cruise hand and pole sway when standing still or soft-gliding.

### Changed

- Low quality skips village cars and decks (hut shells stay); Medium/High keep full village draws.
- Workplan and status aligned through the 0.8.13–0.8.17 overnight patches and this 0.9.0 feel pass.

### Still open

- Full world-space gear pickups (#61); heavy `main.ts` / rider update split; deeper High LOD beyond village lite; recorded sample files themselves (infra only until WAVs land).

## 0.8.17 (2026-11-24): Crash recovery

### Changed

- Crashes tumble along the impact heading; yard-sale gear gathers back in the last half-second before get-up.
- Building and trail-sign hits use the same `beginCrash` path as trees (washout tip-in crash still rejected).

## 0.8.16 (2026-11-24): Park approach assist

### Added

- Soft camera look hint toward the next jump or rail ahead; HUD cue for approaching rails/boxes.

### Changed

- Multi-lane parks: wider lane spacing (9 m) and Claim/Okanagan/Prospector half-width 28 m.

## 0.8.15 (2026-11-24): Map trips and rail language

### Added

- Trail map and HUD minimap: hover tip shows the run/park name near the pointer; click trips (teleports) onto that run or park.

### Changed

- Rail entry crouch→hop-extend; softer step-off dismounts; nose/tail press click + rumble.
- Plant/edge SFX tightened; washout tip-in crash stays rejected.

## 0.8.14 (2026-11-24): Powder float and plow

### Changed

- Deep snow planes into a float at speed, plows when sunk, and softens yaw until a bounce unweight opens the turn (Steep-style).
- Light pops in powder bounce instead of jumping out; hard edge load in powder no longer washes into a tip-in crash (0.8.12 rule kept).
- Powder landings cushion imperfect touchdowns; face-shot spray, thicker contact audio, soft rumble, and a bounce bob on the rider.

## 0.8.13 (2026-11-24): Landing leeway

### Changed

- Upright, lined-up landings get more equivalent-fall-height headroom before a bail; big stomps scrub speed as sketchy instead of wiping out.
- Short hop / bump landings stay soft a little longer; big graded landings absorb more through the legs.
- Rail hop-on capture is wider (reach, height window, align).
- Pole plant fires on steer flip so the hand leads the turn; edge flip still unweights the legs.
- NPC mutual wipeouts need a harder closing hit; light brushes still bump.

## 0.8.12 (2026-11-23): Washout no longer crashes

### Fixed

- Hard turns on steeps no longer tip into a crash from a short washout. Washout only softens grip and chatters again (0.8.11 catch-an-edge tip-in removed).

## 0.8.11 (2026-11-23): Sense of speed and crash feel

### Added

- Gamepad dual-rumble from edge chatter, landings, rail latch and crashes (Settings → Camera shake & rumble; respects reduced motion).
- Follow-camera field of view widens with speed (more in a tuck); off with camera shake or reduced motion.
- Pole-plant tick and edge-set scrape when the edge flips at speed; stereo pan on contact/plant; lift tower clunks while riding; low wind ambience bed.
- Crash entry speed scales how long you stay down, how far you slide, and how sprawled the pose is. Fast crashes tumble then yard-sale the skis.
- Weather presets in Settings: Bluebird, Light snow, Storm, Flat light (snowfall, fog, sun and sky).
- Pole plant loads the planting shoulder; landings flare the arms; deep carves drop the inside hand.
- Soft collisions with other skiers (bump or mutual wipeout at high closing speed).

### Changed

- Wind and snow contact keep rising through tuck top speed instead of flattening at ~80 km/h; wind brightens in the air and tightens in a tuck.
- Tuck drag area raised (0.30 → 0.42 m²) to bring recreational top speed down.
- Tree wipeouts use the same crash path as failed landings.

### Still open

- Full yard-sale collect / get-up, stereo village/lift ambience samples, High load-time profile, splitting `main.ts` / rider update.

## 0.8.10 (2026-11-23): Fullscreen menus and park lines

### Added

- Runs, parks, rider, settings and challenges open as fullscreen menus on large screens, with a tighter stacked layout on phones.
- The Runs & parks screen has an interactive trail map: click a run or park on the map, see it highlighted, and ski it from the detail card.
- Rider & gear shows a live 3D standee of the current outfit beside the colour and kit controls.
- Terrain park layouts can place side-by-side feature rows so you choose a lane.
- Park-specific lineups for Claim Jumper, Prospector, Okanagan Park and Little Nuggets.

### Changed

- Claim Jumper keeps its OSM centreline (peels skier's right off Okanagan); spawn still starts a little way down the park line.
- Unnamed OSM park ways are named by way id: longer T-Bar-side line is Okanagan Park, the other is Prospector.
- Park score targets count every feature in a lane row.
- Official spellings: West Bank, Kristi's Run, Greenhorn Traverse. Billy Goat Hut now has a place label at the Quickdraw summit.

## 0.8.9 (2026-11-23): Terrain park and mountain polish

### Added

- Standard gamepad support for skiing, freestyle and menu navigation. The Escape menu now includes keyboard, controller and touch guides with explanations for jumps, grabs, presses and slides.
- Terrain parks have signs at entrances and features, a distance-to-lip and speed gauge on approach, and a balance meter on boxes and rails. Score attack results show landing grades, slide distance and best trick. Box contact, rail contact and landings have distinct sounds.

### Changed

- The title screen, HUD, pause menu, side panels and results share a new visual design. The compact HUD keeps readouts clear beside the minimap on narrow phones.
- Powder varies in depth across the mountain. Deep snow slows and sinks the rider more, throws more spray and leaves deeper tracks. Irregular moguls have distinct uphill and downhill faces and shallower snow on their crests.
- Trees leave more room between trunks. Glancing hits can slide past, and recovery after a hard hit looks for a clear downhill route. Graphics tiers share the same collision trunks, with simpler nearby trees on Low.
- Ski and snowboard boots and bindings have separate shapes. The rider's jacket has fabric texture, a reshaped hood and a hem that follows the body through jumps and grabs.
- Lower-angle sunlight helps define the snow surface, and the rider has a soft ground shadow when the shadow map is off.

## 0.8.8 (2026-11-23): Graphics that fit the machine

From 0.8.7 failing to draw on Stu's older Intel MacBook: Chrome lost the WebGL context and then switched WebGL off for the browser, leaving menus and sound over a blank screen.

### Added
- Auto graphics read the graphics chip and start at a level it can run: Low for older Intel graphics, software rendering and phones; Medium for Iris Xe, older dedicated laptop chips and anything unrecognised; High for Apple silicon and current NVIDIA, AMD and Intel Arc cards. Settings shows the reason next to Auto.
- If Auto still runs under 24 fps while skiing, it lowers the resolution and turns shadows off straight away, and starts a level lighter next time on that machine.
- A graphics chip reset (WebGL context lost) shows a message and a Reload button and steps Auto down a level. If the browser has switched WebGL off, the game says so and explains that restarting the browser clears it.
- `?turns=wide` offers wider turns at speed for playtesting. Classic steering remains the default.
- Pull requests to `main` now run the game tests with Apex data, build the game, and validate the OpenStreetMap export.

### Changed
- The close-up snow detail added in 0.8.7 (fine relief, worn groomer patches, wandering run edges, forest debris) is off on Low.
- Apex height grids support lossless packed downloads. The browser can also load the original grids.
- Snowboard poses now show distinct toe-side and heel-side turns, an updated tuck and ollie, and grabs that release with the input. The rider lab can replay these moves.

### Fixed
- The keyboard tip for skipping the Quickdraw lift ride now shows Enter.

## 0.8.7 (2026-11-23): Review fixes

From the visual review of 0.8.6 (`docs/review/apex-visual-improvements.md`).

### Fixed
- Trees no longer ghost in front of the camera. Trees fade only where they block the line from the camera to the skier, so the forest around you stays solid. The last 1.6 m in front of the lens still clears.
- The landing ring no longer floats in the first-person view.
- Official run spellings from the Apex trail map: Dude-Ney Trail, Gromit, Dawdler 1 and 2, Highway 97, Peashooter. Saved medals, bests and checklist progress carry over to the new names.

- The orbit view's minimap names the place the camera is looking at and draws a sight line from the camera to it (#48).

### Added
- Demo park: a 2.6 km, 12° practice run off the Apex map with 24 features in a progression line, from rollers and small tabletops through boxes, flat, down and flat-down rails and a step-down to two XL jumps. Open it from the runs menu (T) under Terrain parks, or with `?demo`. Picking any Apex run, park, challenge or the tutorial takes you back.

- Out-of-bounds line: orange bamboo poles and a sagging rope along the OSM ski-area boundary, open where roads cross, with "Area boundary / Closed beyond" signs every 220 m facing into the resort. Like the real rope, it does not stop you (#68).

- Trail-head signs are timber boards on two posts with a cap rail, painted with the run's difficulty symbol and name, facing skiers coming from above. The floating name label now only shows from 60 to 260 m away to help you find runs; up close you read the board (part of #36).

- Snow detail: fine wind-pressed relief within about 70 m of the camera (stronger in powder), run edges warped by noise so the border between groomed and powder wanders, worn patches on groomers where the corduroy fades and faint skier streaks show, needle and twig debris under the trees, and a broad brightness drift so far slopes are not one flat tone (part of #69).

- Summit windsock (red and white, as on the summit webcam) and three flag poles behind the Quickdraw top terminal, swinging in a slow gusting wind (#45).

### Quickdraw
- Chairlift hardware modelled on Quickdraw, a 1994 Doppelmayr-CTEC detachable quad. Towers are galvanized tapered tubes with a crossarm, a four-wheel sheave train under each rope, a ladder and a railed walkway. Chairs are galvanized quads with a hanger that bends back over the seat, four seat and back pads, and a lowered safety bar with a footrest. Terminals are long detach housings under a rounded light hood, open underneath, with an operator hut by the loading area, each facing down the line. The housing hides while the camera is inside it, so boarding and unloading stay clear (#26, #27). Stock's uses the same towers and chairs as a triple for now.

### Rider
- Head: an open-faced helmet with vents and a back shell that drops over the ears, cylindrical goggles at eye level wrapping the face, a goggle strap round the back in the jacket accent colour, and the gaiter pulled up to the nose so the nose and cheeks show. Before, the face was a grey cylinder with the goggles floating above it.
- Boots: a light shell with a toe box, an instep and a forward-leaning cuff, a dark spine and heel, four buckles with levers on the outside, and a power strap.
- Pants: a flat, shaped knee panel instead of a lump, and cargo pockets on the thighs.

### World
- Wider groomers: run width now depends on grooming as well as difficulty. Groomed greens are about 40 m across, groomed blues 36 m, and ungroomed runs and the steeps 18 to 22 m (#11).
- Lift lines are cut 24 m wide with a ragged edge, up from 18 m, and an 18 m circle round each terminal is clear of trees (#13, part of #24).
- Trees are capped at 35 m (LiDAR picks up towers and roofs as canopy), and trees above 2060 m at 11 m, which should remove the spire behind the summit hut (#25).

### Changed
- Shadows are now Auto, On or Off (Settings → Shadows). Auto turns them off on Low graphics, which phones use, because the shadow pass is the largest single cost there. Saved settings move over: On becomes Auto.
- README, status and roadmap brought up to date for 0.8.6, with the next five phases.

## 0.8.6 (2026-11-22): Turns that read right

From Stu's playtest of 0.8.5: turning still felt off, and the rider looked wrong both mid-turn and between turns.

### Fixed
- Steering from a full traverse: with the skis across the hill (100° off the fall line), steering the other way could do nothing. The sim measured the shortest way round to the opposite traverse, which goes uphill, and refused to turn against the stick. It now works in angles from the fall line, so the skis come back down through it. A regression test covers this.

### Changed
- The body leans for the turn you are really making: the path's curvature times speed is the sideways acceleration to balance. The carve model's load missed pivoted and skidded turns, so at 34 km/h on a 50° edge the rider stood nearly upright over tilted skis. Lean is capped at 49° and tracks the turn about twice as fast as before, but the edge change still takes about 0.3 s, not a flick.
- Less counter-tilt at the hips and back (about half), so the upper body leans into the turn instead of staying level over the legs.
- The ski tilt is the body lean plus a little knee angulation. Skis no longer sit at 45° under an upright body.
- In a turn the inside hand reaches forward and down toward the next plant, and the outside hand stays wide.
- Rider lab: `rider.html?sim` runs the real ski sim through linked turns behind the follow camera, with `pitch`, `period`, `cap`, `fov` and `style` options and `window.__step(frames)` for frame-by-frame review.

## 0.8.5 (2026-11-22): Steady camera, poles and lift unloading

From Stu's playtest of 0.8.4: turns still felt laggy with the camera swinging, the arms and poles and the flat push needed work, and skipping a lift should show you getting off at the top.

### Added
- Camera follow setting (Settings → Camera follow). **Steady** is the new default: it looks down the hill and lets the skier swing across the view, like a follow-cam filmer, and only turns quickly when you traverse well away from the fall line. **Tight** is the previous camera, which turns with the skis. In simulated linked turns on a 15° slope the steady view swings 24° while your path swings 77° (the tight camera swings the full 77°).
- Getting off the lift: at the top you stand up off the chair (or let go of the T-bar) and glide down the unload ramp, then you have control at a standstill, facing on from the lift, with the HUD reading "Top of Quickdraw". Skip now jumps to about two seconds before the top so you see the arrival; press it again to step straight off.
- Double-pole push: below about 8 km/h with forward held, the rider reaches both poles forward, plants them, drives the hands down past the hips with a crunch of the back, and swings through. Skating takes over as speed builds.

### Changed
- Pole plants: the tip reaches ahead of the boots at the edge change, stays where it struck the snow while you ski past it, and lets go once it is behind you.
- Arms carry a little higher and wider, and the pole tips ride just off the snow behind the boots instead of up in the air.
- Poles shorten slightly when planted close in, so the tips no longer push through the snow.
- Chairlift terminals are a slim column with the bull-wheel housing above the rope, so arriving riders and the camera pass underneath instead of into a low roof.
- Skipping keeps you on a chair: the jump is a whole number of chair spacings.

## 0.8.4 (2026-11-22): Rider model and animation pass

### Added
- The version number shows in the corner of the in-game HUD, so a tester can see which build is live.
- Skating: below 18 km/h with forward held, the rider skates in a V. The pushing ski angles out on its inside edge and recovers, the weight moves over the gliding ski, and the arms and poles swing in time.
- Snowplough: braking below about 22 km/h brings the tips together and the tails out on their inside edges. Faster braking is still a hockey stop.
- Idle: standing still, the rider shifts their weight, breathes and looks around.
- Rider lab: `rider.html?pose=tuck,carve-left` shows only those poses, for close-ups. Snowplough and Skating poses were added.

### Changed
- The rider is split into `skierModel.ts` (meshes and rig) and `skierView.ts` (animation), as the roadmap's engineering track asked.
- Two-part back: the spine and chest bend separately. A deep crouch or a tuck rounds the back, and the racing tuck now has a near-flat back, hips back, fists in front of the chin and poles under the arms.
- Turns: the hips, spine and chest angle back against the inclination, so the legs lean into the turn while the shoulders stay near level. The head turns toward where you steer. At each edge change the legs extend to release the old edges, then flex into the new turn.
- Motion uses damped springs instead of plain easing. A landing sinks past the absorb and comes back up, a takeoff extends, and turn transitions swing through and settle.
- Crashing, getting up, rail entry and getting on or off a lift crossfade from the previous pose instead of snapping. Going down takes 0.16 s and getting up 0.55 s.
- Model:
  - Rounded shoulders, elbows and knees, so the joints don't show gaps.
  - A cinched jacket hem, where it was a flat bell.
  - A collar, a chest pocket and glove gauntlets.
  - A pole strap and a second boot buckle.

## 0.8.3 (2026-11-22): Fixes from the 0.8.2 playtest

From the headless playtest in PR #3 (`docs/review/playtest-0.8.2.md`).

### Fixed
- Braking over moguls no longer backflips you. Leaving the snow without a pop (a mogul, a lip, a drop) with pitch already held, usually Down as the brake, does nothing in the air until you let go and press it again. This is the same rule as rails. Popping with pitch held still flips as before (B1).
- Combo farming: only a trick that is new to the combo and scores at least 100 points raises the multiplier. A string of small ollies or the same trick again adds its points but no extra multiplier. The playtest's ×5 for flat ollies is now ×1 (B2).
- `?at=` spawns title the HUD with the run underfoot instead of "Grandfather's Trail · from Quickdraw" (B3).
- T-bar: the base terminal is now a post with the bull wheel and a small hut to one side, so the follow camera no longer starts inside a box and under a roof. Moving hangers pull the rider, who stands under the up rope beside a hanger. Towers are 7 m (were 11 m, like the chairs). While riding, the HUD reads "Riding T-Bar" (B4, B5).
- Running into a building moves you back outside the wall, so getting up is no longer another crash. Below 15 km/h into the wall you slide along it instead of crashing (B6).
- A rail you come off early reads "(slipped off)" instead of "(fell)", since you are still on your feet (B8).

## 0.8.2 (2026-11-22): Smaller jumps, quicker turns

From Stu's first playtest of 0.8.1: jumps launched far too big and turning felt laggy. Measured with `tuning/feel.test.ts` (now part of `npm run tune`) before changing anything.

### Changed
- Pop: 1.0 to 2.4 m/s (was 1.2 to 3.0), and popping while a kicker is already lifting you adds less (scaled by 1 − rise / 5 m/s, at least 0.35). A timed pop on the medium kicker at its sign speed used to quadruple the height above the lip (0.35 to 1.39 m); with the new lips it now peaks at about 0.55 m. A full pop on the flat is about a 0.3 m ollie.
- Kickers: lips 6° lower (small 10°, medium 16°, large 20°, XL 23°) and landings 2° gentler. With a pop at the sign speeds, flights peak 0.4 to 1.1 m above the lip (were 1.4 to 2.1 m), and the speeds you can land cleanly are wider. The signs now read small 20 to 30, medium 20 to 35, large 20 to 40 and XL 25 to 50 km/h. Coming in well above those still overshoots the landing.
- Follow camera turns with the skis instead of the path: it aims 30 percent toward the travel direction (was 60) and catches up about twice as fast. In a held turn it now trails the skis by 0.13 to 0.19 s at 30° (was 0.27 to 0.39 s).
- Keyboard steering ramps to full edge in 0.09 s (was 0.125 s).

## 0.8.1 (2026-11-22): Rail presses and the missing resort on the live page

### Added
- Rail presses: on a rail or box, hold forward (<kbd>W</kbd>, Up, or the stick up) for a nose press or back for a tail press. A press shows in the rider pose, is harder to balance (the balance pendulum's unstable term is 1.3 times stronger on rails, 1.15 on boxes) and scores 40 points per metre pressed. The trick name takes the press held longest, such as "Nose Press 50-50 Rail". Pitch already held when you land on the rail (Down is also the brake) does nothing until you let go, and holding a press off the end does not start a flip. Values are provisional until playtested.

### Fixed
- The live page was missing most of the resort (no buildings, no Stock's, T-Bar or Magic Carpet) because the data build published without `features.json` when Overpass timed out. The OSM export now tries four Overpass mirrors and then the main OSM map API; if all fail, the data job stops and the last good build stays published. The Pages build refuses a `features.json` without buildings and four lifts.

### Changed
- The first-rail tip explains presses and slides. It used to say grab gives a slide bonus, which the sim never did.
- `docs/review/apex-visual-improvements.md`: visual gaps from comparing 0.8.0 with real Apex footage, for triage.
- `game/research/ski-physics-and-freestyle.md`: Jibbin freestyle and park audit (static analysis only) and the rail press design.

## 0.8.0 (2026-11-22): Tutorial, tips, snowboarding and a public home

### Added
- Tutorial ("Learn to ski" on the title screen the first time, "Tutorial" after): six lessons on Easy Rider by the Magic Carpet. Get moving, turn both ways, stop, carve, jump, grab. Each lesson finishes when you do it. A Next button appears after 20 s, the carve lesson starts from the top, the bottom of the hill sends you back up, and the tutorial can be skipped. Wording follows keyboard, touch or gamepad.
- One-time tips the first time you crash, hit deep snow, ski the trees, find ice, ride a steep pitch, approach a park jump, get on a rail or ride a lift.
- Snowboarding: pick Snowboard under "Skis or board" in the Rider panel. 8 m sidecut, more float in powder, sideways stance, one board and one wide track, no poles. Board on the chairlift, toe and heel lean in turns.
- Other skiers on the hill (4, 7 or 10 by graphics quality; Settings to switch off). They ski named runs in S-turns at their own pace, about a quarter ride boards, they respawn near you, and they pass through you. They keep skiing behind the title screen.
- Title screen backdrop: a slow pan around the view from the top of Quickdraw.
- `docs/run-names.md`: the official Apex runs OpenStreetMap is missing and the candidates for each traced run.

### Changed
- Apex accuracy pass from the 2023 and 2026/27 trail maps, the grooming report, Wikipedia and an aerial photo (`docs/apex-sources.md`):
  - Traced runs named: Highway 97C (blue), Mini-Colorado (double black), Crusher. Upper Wishbone is blue.
  - Apex Mountain (2247 m) labelled on the horizon; the summit label uses the LiDAR height.
  - Building names cleaned up; village wall colours from the photo, with the Apex Mountain Inn yellow.
  - T-Bar and Magic Carpet run at their real speeds.
  - All fixes live in `world/corrections.ts`.
- Faster load: parking lot search 269 to 52 ms and forest planting 240 to 127 ms with the same output; about 30 percent off the build phase in the browser.
- The tutorial and tip card lets touches through and sits below the minimap on phones.
- Ready for a public repository: MIT `LICENSE`, data licences spelled out in the README, `SECURITY.md`, development notes in place of the internal handoff log, and `.gitignore` entries for local secrets.
- Moved to the public repository johnstonstu/SkiScrapeX; the game is live on GitHub Pages at https://johnstonstu.github.io/SkiScrapeX/.
- Vitest 3 to 5 (fixes dev-only advisories in tinypool and @vitest/mocker; `npm audit` is clean).

## 0.7.0 (2026-11-21): Settings, gamepad and a reason to ski

### Added
- Title screen with Free ski (Continue once you have runs), Challenges, Rider and Settings, plus a medal, run and nugget summary. The pause menu has a Main menu button. Review links (`?dev`, `?park`, `?ride`, `?at`, `?perf`) skip it.
- Challenges (pause menu, title screen or `H`):
  - Timed runs on every named run over 180 m. Gold, silver and bronze times come from a pace bot that skis each run on the real terrain (22 m/s cap). Silver is 20 percent slower than the bot and bronze 50 percent. Times are worked out in the background and cached per version; a run's times are computed on the spot if you start it first.
  - Three slalom courses on groomed greens and blues, with red and blue gates that turn green or grey as you pass or miss them. A missed gate adds 3 s.
  - Park score attack for each park and its current layout. Point targets come from the features in the layout and are provisional until playtested.
  - Courses start at the first clear spot past the top of the run (not inside the lift terminal), and an attempt ends after 4 s far off the course.
- Results card after each challenge: time or score, medal, best and next medal target, top speed, distance, vertical, gates and trick points. Retry (`R`), Keep skiing (`Esc`) or Challenges.
- Free-ski run card during the lift ride: time, best, top speed, distance, vertical and trick points.
- Ski every run: a run counts once half its length has been skied. The checklist is in the challenge list.
- 12 hidden gold nuggets just off the edges of runs, the same on every load. They glint and bob; ski into one to pick it up.
- Rewards in the rider panel, shown locked with their hint until earned: Gold colour (3 golds), Chrome colour (10 medals), Topo ski graphic (20 runs skied), Nugget ski graphic (6 nuggets).
- Local profile (`skiscrapex.progress`): medals, bests, runs covered, nuggets and lifetime totals.
- `npm run tune` with `MEDALS=1` prints the pace bot's times for every run at three speed caps.
- Settings panel (pause menu or `G`), saved in the browser:
  - Graphics quality: Auto, Low, Medium or High. Auto picks Low on touch devices and High elsewhere. Changing it asks for a reload.
  - Shadows on or off, view distance (60 to 140 percent tree reach), steering sensitivity, flipped up and down controls, camera field of view, camera shake, volume, landing marker and landing assist.
  - Everything except quality applies live.
- Gamepad support (standard mapping):
  - Left stick skis and spins, LT brakes, A jumps, X or RB grabs, Y does the second grab.
  - B skips the lift, LB changes camera, Start pauses, View/Back opens runs.
  - D-pad: down for the map, up for the rider, right to restart.
  - The help text switches to pad buttons once a pad is used.

### Changed
- Slalom gates are race-sized (2.3 m poles, 0.9 m banners) and fade as the follow camera passes through them. The HUD counts gates and misses.
- Gates and nuggets sit on the 2 m detail surface, not the 5 m grid.
- Medal-time cache keyed by course shape, so moved gates or retraced runs get new times.
- Quality profiles (`app/settings.ts`) replace the scattered touch checks for pixel ratio, antialiasing, shadow map size, terrain tiles, forest density and reach, and particle counts.

## 0.5.0 (2026-11-21): Housekeeping and performance

### Changed
- Source reorganized: `app/` (entry wiring, Apex stage assembly, menus, trick feed, storage), `player/` (input, camera, audio, effects), `ui/` (minimap, rider panel), `render/terrain`, `render/scenery`, `render/rider`, `tools/` (rider lab). `main.ts` went from 790 to 500 lines.
- Version shown in the pause menu and the info overlay.
- 2 m terrain tiles build about 2.5 times faster and run under a per-frame time budget, removing 10 to 35 ms hitches while skiing.
- Lift towers, terminals and the summit hut merge into a few meshes (lifts 93 to 10 meshes, village 47 to 8).
- Far forest past the mid range draws a 4-triangle stand-in (forest triangles 926k to 548k).
- Touch devices draw the coarse terrain at 10 m, about half the scene triangles.
- The info overlay text is only built while it is open.

### Added
- `?perf` probe for load phases, frame CPU split and renderer counts.
- CHANGELOG, version tags, roadmap (`docs/roadmap.md`).

### Fixed
- Test slopes (`?dev`) no longer leave "Loading…" on screen.

## 0.4.0 (2026-11-21): Runs, trees, village, creator, corks

### Added
- 21 runs that OpenStreetMap lacks, traced from LiDAR canopy gaps (`scripts/detect-runs.py`, `world/runOverlay.ts`); names provisional, key in `docs/runs-overlay.png`.
- Tree species by elevation: Engelmann spruce, subalpine fir, lodgepole pine, snags, krummholz and snow ghosts.
- Village props: parking lots found in the LiDAR with parked cars, decks with patio tables, the Billy Goat Hut by the Quickdraw top.
- Character creator: six ski top-sheet graphics with an accent colour, jacket accent colour, backpack.
- Corks and double corks (pitch during a spin), rail entry pop.

## 0.3.0 (2026-11-21): Steeps, rider and freestyle

### Changed
- Ski physics on steeps: sidecut-driven yaw, edge grip in g, attack-angle skid split so skids scrub speed, uphill traverse edge. See `game/research/controls-physics-review.md`.
- New rider model (baggy or slim kit, helmet or beanie, gaiter) and riding style: carve lean from physics, angulation, counter-rotation, pole plants, tuck, landing absorb, grab IK, grind pose.

### Added
- Landing marker, truck driver and nose grabs, rider lab page (`rider.html`), steep-slope tuning probe.

## 0.2.0 (2026-11-21): 2 m terrain

### Added
- 2 m detail terrain from the 1 m LiDAR near the camera, morphing to the 5 m surface; physics and object placement use it.
- Branch data builds publish to `data-<branch>`; the Pages deploy is skipped unless `PAGES_ENABLED=true`.

### Changed
- Controls and feel pass recovered from the first handoff: steadier steering on steep faces, switch riding, pole push on flats, softer deep powder, mogul bumps, procedural audio, Esc pause.

## 0.1.0 (2026-11-21): First playable

### Added
- Apex terrain (LidarBC 5 m), canopy forest, OSM runs, lifts and buildings, horizon from NRCan MRDEM.
- Ski model with carving, powder and freestyle; terrain parks with swappable layouts; lift rides; run picker; first-person camera.
