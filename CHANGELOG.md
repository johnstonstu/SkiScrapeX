# Changelog

SkiScrapex uses [semantic versioning](https://semver.org/). Until 1.0 the minor number marks a milestone and the patch number a fix release; anything may change between minors. Each milestone is a merge to `main` with a `vX.Y.Z` tag. The version lives in `game/package.json` and shows in the pause menu.

## 0.9.87 (2026-12-26): Auto graphics hold the screen's refresh rate

Stu (2026-12-26), playing on a 14 inch M1 Max MacBook Pro, found the frame rate lower than wanted. Measured the same day in Chrome on that Mac, rider standing at the standard spots: Auto picks High there (Apple silicon) and draws the full 2x resolution, 3024 pixels wide. On its 120 Hz screen the start ran at 99 fps and the village at 80 to 90, with a third to a half of the frames taking two refreshes (17 ms instead of 8), which reads as stutter. Claim Jumper held 120. Shadows off made little difference (90 fps at the village) and Medium ran 107. The resolution was the cost: on High at a pixel ratio of 1.75 the village ran 103 fps with 17% of frames late, and at 1.5 a flat 120 with none.

### Changed
- **Auto graphics hold the screen's refresh rate while skiing by trimming the render resolution** (`app/renderScale.ts`). The refresh rate is read from the frames themselves. When more than a tenth of the frames in two seconds of play take longer than a refresh and a half, the pixel ratio drops 15%; after 20 clean seconds it tries one step back up, and waits twice as long after a try that brings the late frames back. It never goes under 0.6 of the level's pixel ratio or under one device pixel per CSS pixel, so a 1x monitor is left alone. A step down that does not cut the late frames is taken back and nothing is lowered for a minute: then the limit is not the pixels. On the M1 Max it settled at a pixel ratio of 1.45 within six seconds of play and held 120 fps with 0 to 1% of frames late (the same logic run in the live page against the live 0.9.86 build).
- It starts once the slow-frame watch has finished (about 11 seconds of play), so that watch still judges the machine at the full resolution. Nothing is saved: every load starts at the level's full resolution. A level picked by hand in Settings, or by `?quality`, keeps a fixed resolution, so `scripts/perf-spots.mjs` and other benchmarks measure what they did before.
- Performance info (I) already shows the pixel ratio in use.

### Not in this pass
- Falling snow is sized in device pixels, so flakes look a little larger while the resolution is trimmed.
- A machine that cannot hold its refresh rate even at the floor keeps its uneven frames; a cap at half the refresh rate would be the next step for those.
- Measured standing still on one Mac in Chrome. Riding at speed, Safari, phones and 144 Hz desktop monitors are still to try.

## 0.9.86 (2026-12-12): Park air feel and controls, lift lanes, the top of the hill, camera and riding feel

Stu (2026-12-03): on the regular controls the park still felt "a little kind of computery", spinning most of all, and the air should sit somewhere between realistic and video game, with smoother changes between tricks and grabs. This pass is on the regular controls (the arcade feel) and the rider's animation, the same on skis and on a snowboard. Steer + body keeps its own stick, with a smoother landing assist.

### Live build (Stu, 2026-12-12)
- **The live game rides the standard regular air controls, with no picker.** Stu: "leave it as like the standard regular thing for now, and we'll keep demoing the different ones on local". The air controls picker (A, B, C) shows only in test builds and on the local dev server (`npm run dev`); on the live site an `?air=` link does nothing.
- **Phone title screen: the medal counts no longer print over Runs skied.** At 390 px wide the three count tiles shrank below their numbers; the rank now takes its own row and the counts share the next (`menus.css`).
- The park list no longer says "Boarder Cross Rollers · Rollers and a step-down".

### The trick is set at the lip (Stu, 2026-12-09)
Stu, on the regular controls: "i still dont like how u can stop and change direction of the spin or start a flip late in the jump, u need to set more in the lip". On the regular controls, in every air scheme (`FREESTYLE.lipSet`, 0.3 s):
- **A spin or a flip starts at the lip or in the first 0.3 s of the air, or not at all.** Pushed later, the stick does nothing; the grab and the landing are what is left to do.
- **The stick against a spin or a flip that is going does nothing.** It no longer brakes it, stops it or turns it the other way.
- **A spin that has stopped does not start again**, and a cork has to begin in the same window.
- **Held the way it is going, a spin carries on at the rate it had when the window closed** (it no longer winds up faster through the air), and let go it finishes on the next half turn as before.
- Steer + body controls are unchanged.
- **Hold through: back standing tall is the backflip only on the way into a park jump.** Anywhere else on the mountain back is the brake, lip or no lip (`SkiInput.jumpAhead`). And with Invert flip on, the tuck into a jump is no longer read as a backflip.
- **The pause menu names the controls in use** beside where you are: Regular controls (with the air scheme in a test build) or Steer + body controls (experimental).
- The air scheme picker sits a little tighter so the get-ready screen's Drop in button stays on a 720 px tall screen.

### Top of the hill (Stu, 2026-12-09)
- **Grouse Gulch is gladed tree skiing, not a groomer.** From 70 m below the Quickdraw top down to where it levels off, between the chair and the Tongue, it is a glade (`world/glades.ts`): the trees in the middle are thinned into lanes, and the open top, where the summer LiDAR shows few trees, gets clumps of small subalpine fir (`fill`, `forest.ts clumpNoise`). The line itself is ungroomed powder with a narrow ragged path. Two little rocky chutes (a rock either side of a 9 to 10 m slot, at 275 m and 380 m) and three small cliffs (2.2 to 2.8 m) sit on it (`cliffs.ts RUN_DROPS`).
- **West Bank's moguls start at the steep fall line and stop at the cat track.** They run from 160 m down (where the lift line tips from about 20 to 29 degrees) to just above the Dude-Ney Trail, growing in over the first rows (`Run.mogulSpan`).
- **The West Bank jump and its tower moved one rollover down.** The rock drop's lip now sits on the next rollover below (a 23 to 26 degree bench tipping onto 37 to 43 degrees), with its Quickdraw tower beside it; the towers either side are spread evenly round it (about 124 m above, 104 m below; `EXTRA_LIFT_TOWERS`, `LIFT_TOWER_MOVES`, `TOWER_DROP.at`).
- **No orange summit fence.** It stood between the lift and Grouse Gulch, where the real one is on the ridge side of West Bank, and the top does not need it for now.
- **No orange gate over the speed boosters.** The pulsing chevrons on the snow stay.

### Fixed
- **Review of the merged build (2026-12-09), where the stacked changes met.**
  - **A wound-up flip can be held on, and spin and flip held together off the lip is a cork, in the game as in the sim.** The game zeroed up or down held from the snow for the whole air (so the tuck or the brake never flips), which also cut off a flip wound up in the crouch: it was thrown, but holding on never made the Mega's double, and a diagonal held from the crouch spun flat instead of corking. The lock now takes the sim's word on the first frame of the air: pitch held from before the crouch, or with no pop, is still nothing until let go and pushed again; pitch pushed once crouched carries on. `app/pitchLock.ts`, with a test that rides jumps through it.
  - **With Spin finishing off, a flip thrown at the lip still only goes when a whole one fits.** Off, nothing was timed to the landing, and the check that keeps a wound-up flip off a small jump went with it: back pushed in the crouch off the Small tabletop threw a flip into half a second of air. The check now asks the air itself, on every air scheme.
  - **A park run that can end on the park next door shows that finish line too.** A Prospector run may be ridden over to Claim Jumper and ends on Claim Jumper's line, but only Prospector's line was on the snow, so the run ended on nothing. Both show while either park's run is on; free skiing still shows none.
  - **The ride report names the air control scheme** in a test build or on an `?air=` link, and its link carries it.
  - Retry approach no longer keeps a half wound-up flip from the copied run-up.
- **The rider no longer shrinks to a dot at speed.** The follow camera eased toward its spot and so trailed it by a sixth of a second of travel, on top of the pull-back it is meant to have: 13 m behind at 90 km/h where 9 m was intended, the rider half the size at 120 km/h that they are at 30, and the snow beside the rider no faster on screen past 60 km/h. The camera now leads its spot by that trail over the snow, so at a held speed it sits where it was designed to; it still drops behind for a moment when you speed up. Height, park lines (a feature ahead) and airs keep the old framing. `npm run tune -- speedSense` prints the numbers.
- **First person opens its lens a little with speed** (6 degrees by 86 km/h), as the follow camera does; off with Camera shake off or reduced motion.
- **Prospector's finish no longer ends a run on Claim Jumper.** Stu (2026-12-06): riding over from Prospector to try Claim Jumper's jumps, Prospector's finish line ended the run early. A park run beside another park (Prospector and Claim Jumper, Okanagan and Aerial Site) now stays on while you ride either one and ends at the finish of the park you are in.
- **Claim Jumper's Mega knuckle no longer covers the long rail.** The table sits on a level pad over a hill that tilts left, and its fill spread up to 3.6 m deep over the end of the rail beside it. A main-line jump's snow now stops 1.5 m short of a side lane's feature in a steep pushed bank. A new test checks every rail and box in every park for other features' snow.
- **The camera no longer jolts as you come down onto a landing.** In the air the follow camera leans its look toward where you will land, and close in that switched from the landing point to the snow ahead in one frame (a 1.8 to 2.2 degree jump of the view). It now blends across the last stretch, so from the lip to touchdown off Claim Jumper's Mega, straight or cut across, the view turns under about a degree a frame.

### Added
- **Air control schemes to compare, in test builds only.** Stu (2026-12-09): the park's air controls "still feel pretty unnatural"; already holding the stick back off a jump "you want to think that would kind of pull you into a backflip". Park mode's get-ready screen and its results card show an air controls picker in test builds (`VITE_TEST_BUILD=1`) or on a link that names one (`?air=classic|hold|trick`): A, the current wind-up; B, hold through (crouched at a lip, the left stick as it stands is the trick, held on it keeps turning, let go it finishes; crouched, back is never the brake; the right stick picks the grab); C, trick stick (the same on the right stick with no crouch, the left stick only steers). The live game rides A. Regular controls only, the same on skis and a snowboard; steer + body is unchanged. Second pass after Stu's first ride ("still too much ability to speed up and slow down the spin when in the air. also it feels hard to flip"): in B and C a spin or flip keeps the one speed it was thrown at (how far the stick is pushed at the lip sets a spin's; nothing in the air speeds it up or slows it, a grab included, and the stick against it does nothing), held on it keeps turning while another fits, let go it finishes its turn and stops; back or forward starts a flip at any moment of the air that still fits a whole one, on a lighter push, from the Medium jump up; and in B back held into a lip flips without the crouch (so near a lip back is not the brake).
- **Park mode on the pause menu.** Stu (2026-12-09): "we need a park mode on the pause menu so u can go to it". Opens the same park picker as the title screen.
- **Where am I, on the pause menu.** The park and how far down its line you are (and which side of the main line), or the run, with the map position in game metres (x east, y up, z south). Copy spot puts it on the clipboard to paste into a message.
- **Lift lanes on Grandfather's and Grandmother's.** Stu (2026-12-06): where the blacks come back onto the long traverses, a lane you can ride through to skip to the chairlift. Three blue lanes down the side of each trail, just past where the runs rejoin: on Grandfather's after Winchester and Buckshot, after Dirty Harry and Make My Day, and after Peashooter and Magnum; on Grandmother's after Any Which Way and Jackpot, after Gun Slinger, ShootOut and Showdown, and after Lower Hang 'em High. Each has a banner over its start and a board 100 m up the trail, and shows as a blue dot on the minimap. Hold Skip in the lane for about half a second (B on a controller, Enter on the keyboard, the Lift button on a phone, which shows only in a lane): the lap ends as it does at a lift (run card, bests, goals) and you are on Quickdraw about ten seconds from the top. Skip steps you straight off, as on any ride. Free ski only. The glide and the boosters are unchanged; inside a lane, hands-off steering keeps to the lane so letting go to hold Skip does not drift you out. `world/skipLanes.ts`, `render/scenery/liftLaneView.ts`, `ui/liftLaneHud.ts`.
- **Landing assist is now three settings.** Stu (2026-12-06), after the air and camera theories: split the one Landing assist switch so each part can be tried on its own. Under Assists, **Speed into jumps** (Full, Half or Off) is the park's run-in pace and lip speed trim; **Spin finishing** (On or Off) times a spin or flip to come round before touchdown and straightens a cork; off, nothing is timed to the landing, so a spin you let go still settles toward the next half turn but may not get there, and one you hold keeps going (on regular controls the stick sets the spin either way). Under Camera, **Camera in the air** (Follow travel or Hold heading) either turns the view with where you are going, as before, or holds the heading you took off on until you land. A save with Landing assist off comes over as Speed into jumps off and Spin finishing off. Each can be set by link for one visit, without being saved, to compare a jump with and without it: `?pace=full|half|off`, `?spinfinish=on|off`, `?aircam=travel|hold`. The settings panel marks a link value; pick one by hand to keep it. `app/assists.ts`.
- **Retry approach, on the pause menu.** After a jump or a rail, Retry approach puts you back on the run-up about two and a half seconds before it, at the same spot, speed and heading, and holds still for a moment so you can get set. It names what it takes you back to ("Retry approach · Mega table"), and keeps taking you back to the same run-up until you ride another. In a challenge it ends the run and goes to free ski first. A hop or a small bump in the run is not a jump for this: a park feature counts after 0.3 s in the air, anything else after a second. `app/rideLog.ts`.
- **Copy ride report, beside Copy spot.** A few lines to paste into a message about the last jump: where you are, rider and controls, the assists and camera settings (and which came from the link), and the last air: run-up and lip speed and the park's trim, the angle and offset from the jump's line, spin and pop off the lip, the trick and its landing, and how far off the line and how hard it came down. It ends with a link back to the run-up and a link with the same assists. `ui/rideReport.ts`.
- **Two feel variants to compare by link, both off unless asked for.** For one visit, never saved. `?carve=hold`: a held carve pays 0.6 of the speed its skis scrub by leading the turn (`PHYSICS.carveHoldScrub`; `?carve=0.35` sets another share), so a clean turn keeps more speed while a brake or a washed-out edge scrubs in full. Linked turns settle at 48 km/h on a 15 degree groomer (42 without) and 62 on 25 degrees (52); a full turn from 110 km/h comes out at 67 (60). It runs wider at the same input: the slalom bot misses a gate with it on. `?board=own`: the snowboard rides on its own numbers (`BOARD` in `sim/constants.ts`): a slower roll from edge to edge (140 degrees a second against 180), a toe edge that bites and a heel edge that skids a little (a right turn is toe side), a faster slash into a stop (60 km/h to a stop in 18.3 m against 19.6), and a freer, harder-banked turn in deep snow, where linked turns every 1.2 s now cross the fall line (they did not before). Skis are untouched by it.
- **`?at=x,z,heading,kmh`.** The spot link takes an optional speed, so a run-up starts rolling.

### Changed
- **On ice the regular controls run wide instead of spinning out.** A full turn on ice at 70 km/h used to swing the skis 68 degrees across the travel and drop to 23 km/h; they now hold within 30 degrees and come out at 42 km/h, in a wider arc. The skis ask for no more turn than a little over what the edge can hold on that snow (`Feel.yawHold`), and a washed-out edge may lead the travel by 30 degrees at most (`Feel.washoutLeadDeg`). A keyboard turn at speed, whose edge is capped, is steadier for the same reason. A full edge on a groomer rides exactly as before, and steer + body keeps the loose skis (no limit). `tuning/groundFeel.test.ts` (in `npm run tune`) prints turn, linked-turn, straight-run, stopping, traverse and mogul numbers for skis and snowboard on both controls.
- **A snowboard holds a fast turn as long as skis do.** The edge's wash-out was judged on the sidecut radius, so the board's 8 m radius let go above about 85 km/h on a groomer (the board 54 degrees across the travel at 110 km/h, out at 41 km/h) and from 50 km/h on ice, where skis held. The real turn is limited by load, not sidecut, so it is now judged on a radius no tighter than the standard ski's: the board comes out of the same turn at 60 km/h, as skis do.
- **Steer + body: leaning out of a turn skids instead of stopping you.** A full lean out scrubbed 3.5 m/s² on top of the lost grip, so linked turns leaning out came to a dead stop on any pitch. It now scrubs 1 m/s² (`LEGS.leanScrub`): linked turns leaning out hold about 10 to 15 km/h on a 15 degree groomer and 35 to 42 on 25 degrees, and a long lean out still brings you to a stop.
- **A backflip can be wound up (regular controls).** Pull back (or push forward) once you are crouched and hold it into the pop: the flip is thrown with the pop instead of starting from nothing in the air. Measured 2026-12-08, a backflip by the stick alone needed 1.6 s of air (the Pro jump and up) while steer + body flipped on 1.4 s; wound up, it lands off the XL (1.45 s), and held all the way off the Mega it is a double. It is thrown only when a whole flip fits the air, so a small jump stays a straight air. While you wind it up at a lip, Down is not the brake. Down held from before the crouch is still the brake and never flips.
- **Spin and flip pushed together is a cork, every time.** It used to depend on which rate won a race: a cork off the small jumps, a "Backflip 540" off the Pro, Big and Mega (and on steer + body a "Backflip 720" where both sticks are meant to be the cork). Now both together from the start is a cork on either controls; flip first, then add the spin, for a flip with a spin.
- **A wind-up's follow-through (regular controls).** The stick still held the wind-up's way for a quarter of a second after the lip rides the thrown spin instead of counting as a new push. Letting go 10 ms after takeoff used to cut a wound-up 540 to a 180 on the Mega. Holding on longer and then letting go never ends on fewer turns than the throw alone.
- **Steer + body's landing assist no longer unwinds a spin.** In the last 0.6 s it used to take the stop behind whenever the spin was under a quarter of the way to the next, turning back at about 100 degrees a second (a stick spin off the Large reached 260 degrees a second and landed facing forward). It now takes the stop that asks the least change of rate: that spin lands a 180, and a flip off the Large that is most of the way round is finished instead of undone. Hops and bumps land as before.
- **Spins and flips have momentum.** The stick winds a spin up over a tenth of a second instead of switching it on. Let go, it carries on and slows evenly onto the next half turn (a flip onto the next whole one), never turning back. Push against it and it checks onto the nearest stop it can still make. Held to the end, it spins on only while one more half turn still fits before the landing. The spin rate never changes in a single step any more: the biggest change in one step was 30,000 to 68,000 degrees per second squared (the old landing assist set the rate outright), now 2,800 at most.
- **Round in time to spot the landing.** Every rotation is timed to finish a tenth of a second before touchdown, so you come down on a stop instead of being snapped onto one.
- **The wind-up throws the spin.** A direction held while crouched throws a spin at the lip that rides on by itself: a short tap about a 180, a quarter of a second about a 360, more off the biggest jumps. Within half a second of a lip the stick sets the spin instead of turning you off the jump: a wound-up 360 used to land 7 to 20 m off the line, now 2 to 3.
- **Carving into a lip twists the air a little.** How fast the skis are turning at takeoff carries into the spin, the way a rider carves into a jump to start one.
- **A pop let go just before the lip waits for it.** Let go up to a third of a second early (a fifth on steer + body) and the pop goes at the lip instead of on the ramp face, and no hop 180 fires near a lip. Let go up to 0.12 s after leaving the lip and it still pops, a little less.
- **A pop at the lip lands in the sweet spot too.** The park's speed trim at the lip now allows for the pop. Popping at the top of a jump's speed window used to fly past the bottom of the landing and come down twice as hard (Up held into the Pro kicker and popped landed sketchy). For a pop only the top of the window comes down; anywhere else in the window a pop lands as before.
- **The tuck no longer flips you.** Up held into a jump (the tuck) and popped is a straight air. Pull back or push forward once you are crouched and it flips straight away, as before.
- **A landing a little off the line slides into line** (up to 30 degrees, forward or switch) instead of skidding speed away. Not off a mogul or a small pop, where the skis are off the line because you are turning.
- **Grab changes count.** Two or more grabs in one air are named in order ("Mute to Safety", "Nose to Tail Grab") and each change adds 150 points to the grabs' time. A tap of another grab on the way is not a change.
- **Snowboard grabs go by their snowboard names.** On a board the right hand's grabs were called by their ski names. The right hand alone is now a Stalefish (the back hand on the heel edge) and with up an Indy (the back hand on the toe edge between the feet), where skis keep Safety and Critical. Every grab name was checked against ski and snowboard trick glossaries; the rest hold up on both. The pause guide says so.
- **Steer + body's landing assist is smooth.** It still brings the rotation round to the nearest landable angle in the last moments, but changes the rate no faster than 60 radians per second squared instead of in one step.
- **A park's finish line shows only on that park's run.** Stu (2026-12-03): the chequered lines and FINISH boards were on the snow all the time, in free ski too. Now a park's line and boards appear when you start a run in that park (Park mode, or a park attack from its start wand) and go when you leave it. Free skiing through a park shows none, and neither does the park next door's.

### Rider
- Crouched with a direction held, the shoulders wind against the spin to come, and unwind into it at the lip.
- In the air the body pulls in to drive a spin or hold a grab and opens out, arms a little wider, to spot the landing; the eyes go down to it and the legs reach for the snow in the last moments.
- A change of grabs goes hand to hand over about a quarter of a second, with the body and the skis or board (it used to jump across in one frame).

### Fixed
- **No "Something went wrong" note from the browser's own scripts.** Firefox and Chrome on iPhone put their own scripts into every page, and when one of those throws, WebKit reports a bare "Script error." with no file or detail. The game showed its error note for it (Stu, opening 0.9.85 in Firefox on an iPhone). The game's scripts are same origin, so their errors always carry a real message; a bare "Script error." is now only noted in the console. An error that comes without a stack now names its file, line and column in the report.

### Tools
- `tuning/airFeel.test.ts` (in `npm run tune`): scripted regular-control airs off three park kickers, printing how the spin rate builds and changes, how hard and where it lands, and how far a landing throws you off the line.
- Two playtest scenarios, `park-tricks-skis` and `park-tricks-board`: six tricks on the demo park's XL gap jump played on the keyboard by `scripts/playtest/park-tricks.js`. A scenario can now load a player script (`init`) and run it before every frame (`tick`).
- `tuning/cutLanding.test.ts` (`npm run tune -- cutLanding`): rides Claim Jumper's Mega cut across its line at 0 to 35 degrees, on skis and a board, and prints where each landing came down and what failed. The answer to why a 25 degree cut crashes: the Mega's landing is flat for 12 m either side of its middle and its banks fall away at 42 to 65 degrees. A cut drifts sideways through the air: 12 degrees lands 8 m off the middle (clean), 20 at the edge (clean), 25 on the bank (sketchy) and 30 to 35 past the landing onto the hill (a crash). Every crash was the impact, never the spin or the skis being sideways, so a looser landing angle would not save them. Coming in from the left at 25 degrees or more, the run-in pad's raised edge launches you before the ramp.
- The camera tests ride the current Claim Jumper (they rode the old one), add its long rail lane (the rider stays in view) and cut across the Mega at 0 to 25 degrees with the air camera following travel and holding heading.
- A landing's trick event carries how far the spin and flip were off when you came down (`spinErrDeg`, `flipErrDeg`), for the ride report.

## 0.9.85 (2026-12-03): The combined 1.0 test build: Claim Jumper park expansion and Park mode, rails, rider voices, rider & gear, phone controls

The first release since 0.9.73. It rolls up every build from 0.9.74 to 0.9.85, each with its own section below: challenges by area (0.9.74), phone touch controls and first person skis (0.9.75), remappable keys, text size, credits and a colour-blind-safe trail map (0.9.76), the Quickdraw summit (0.9.77), the combined 1.0 test build with rails, rider voices and the playtest fixes (0.9.78), optional steer + body controls, off by default (0.9.79), the Rider & gear page (0.9.80), snowboard push-off (0.9.81), new gear, forests and cliff sides (0.9.82), the Claim Jumper park expansion, Park mode and first person switch (0.9.83), the park landing and flow pass (0.9.84), and the park finish line, get-ready screen and day ticket shortcuts (0.9.85).

Three asks from the 0.9.84 playtest.

### Added
- **A finish line in every park.** A chequered band between two red lines, painted across the snow where a park run ends, with a FINISH board at each end of it. It crosses every lane, so whichever line you take down the park you can see what you have to reach. It is there in free ski too, as the bottom of the park.
- **A get-ready screen before a Park mode run.** Pick a park and you stop at the same pick as Free ski: your rider on the right, skis or snowboard, the starter riders, and Rider & gear one press away. Under it are the park's tricks in five lines (pop, spin and flip, grab, rails and boxes, back to the top) with the keys, controller buttons or touch controls of whichever you used last. Drop in has the focus, so one press goes straight through, and "Drop in again" after a run never stops here. Back returns to the list of parks. With steer + body controls on, a controller sees a line saying so and where to turn them off.
- **Pick a goal on the day ticket to go to it.** In the Challenges menu and the pause menu, a ticket goal with somewhere to go is now a button: a medal goal or the Run of the Day starts that challenge or event, a "Ski this run" or nugget goal takes you to the top of the run, and a trick goal drops you in at Claim Jumper. Picking one asks first ("Start Apex Slalom?"), with Go and Not now. Goals that count anywhere (a speed, a combo, vertical) stay as plain rows. Mouse, keyboard, controller and touch.

### Changed
- **A park run ends on the painted line.** In the middle of the park it used to end up to 5 m before the line the lanes ended on; now it is the same line right across.

## 0.9.84 (unreleased): Claim Jumper landing and flow pass

From the first play of the expanded park: jumps shaped more like real park jumps, landings you can come down on anywhere across them, a line that no longer throws you left, steadier speed from the first jump to the last, and dye lines.

### Changed
- **Jumps are shaped like park jumps.** The table climbs from the lip to the knuckle (a step-up, by 1.5 to 3 m on the big ones), the knuckle is rolled over instead of creased, and the landing is as steep as a real big air's: 38 degrees on the Pro gap, 39 on the Big table, 40 on the Mega. Landings fan out wider than the takeoff and the side walls ease out into shoulders, so a landing off to either side still finds snow.
- **Lips and landings are the angles they say.** On a steep pad the lip was built too steep and the landing too flat: Claim Jumper's 27 degree Mega lip threw you up at 34, and its landing lay 5 degrees flatter than listed. Every big air came down 15 degrees steeper than the snow under it, a slap that took a third of your speed. Now the three big landings cost 3 to 6 km/h. Jumps in the other parks kick a degree or three less and land the same or better.
- **Takeoffs pick up from the run-in.** Where the snow above a jump is flatter than the jump's pad (the third table stands on a bench), the transition starts from the run-in's own angle instead of dipping to the pad and coming back up, and the run-in keeps the hill's shape. No hump before the takeoff, no skip on the ramp.
- **Every big jump stands on its own level, straight pad.** The pads used to follow the hill, and Claim Jumper falls away to the left, so each takeoff sent you a little further left. Now the takeoff, table and landing are level across and dead straight down the line; a rider who does nothing lands on the centre line of all three.
- **Claim Jumper is three big jumps down the middle, each built for the speed you bring to it.** A Mega table and two Big air tables, coasted at 75 to 87 km/h with no braking between them: each table, lip and landing is sized to the speed a rider coasting down the line has there, so the line works with the park assist off too. A jump goes where its pad sits well on the hill, so the third takeoff stands on the bench above the last pitch with its landing down the pitch. The park now uses its whole line, and a Park mode run ends at the bottom, about 30 m past the last landing.
- **More to hit beside each jump.** Left lane: the long rail, then a down rail and a flat rail one after the other beside the Big table, then the flat-down rail. Right lane: a Pro gap beside each of the first two jumps, then the school bus in the bottom quarter. The lanes sit closer to the main line (a rail's lane is measured from the rail, not its side hit), so crossing over between jumps is a short traverse.
- **The sweet spot starts at the knuckle.** On a long table it used to reach back onto the flat, and a landing there, counted as good, cost half your speed. The window shown on the sign is the speed that clears the knuckle.
- **The rail side hit is 1.4 m tall (was 1.1).** Its lip stands half a metre over the long rail, so a slow rider comes down onto the rail instead of across under it.
- **A bank of snow behind the school bus.** The drop off the back of the roof was 2.9 m to the hill and halved your speed; now you come down onto a bank.
- **The park assist no longer drags you down for a rail.** It eases toward 32 km/h for a slide (was 25) and leaves more of your speed alone between jumps.

### Fixed
- **Skier's hands and poles in a turn on the regular controls.** A thumb that drifted up while steering held the tuck through the turn, so the fists stayed at the chin with the poles jutting out of a leant-over body. On skis the tuck now opens into the normal turning arms as the edge comes on and folds down again as the skis run flat. Steer + body rarely hit it (its tuck needs the stick more up than sideways), which is why it looked better there. The snowboard is unchanged.

### Added
- **Dye lines.** A blue line across every lip and across the knuckle of every table, as a park crew sprays them, so you can read where the takeoff ends and the landing begins from the run-in and from the air.
- **Recorded voices.** Cheers from the chairlift (woohoo, woo, yeww, the "ohhh" after a fall, a whistle) and your rider's own oofs, grunts, whoas, laughs and groans are now short recorded takes instead of the synthesized voice, a few of each so they do not repeat. A full chair going off on a big trick adds a recorded group cheer, and mitten claps are recorded too. The synthesized voice still plays if a take has not loaded. The takes were generated with ElevenLabs; see `game/public/audio/voices/README.md`.

## 0.9.83 (unreleased): Third combined playtest build: Claim Jumper park expansion, Park mode, first person switch

Claim Jumper is the featured park. First pass on its layout and start points, for feedback before the jump, grab and landing flow pass, plus a Park mode on the main menu to play it. Also carries the flips that finish themselves and ski manuals (steer + body, listed under 0.9.81 and 0.9.82), the first person switch view and snow over the skis.

### Added
- **Two feels.** The regular controls (one stick, keys, touch) now ride an arcade feel: about 30% more pop, air that answers at once without a wind-up, quicker to start and stop a spin or flip, a longer snap to a landable angle before touchdown, landings that forgive about 30% more angle and drop, and a sketchy landing that costs half the speed it did. Steer + body controls keep the simulated feel as it was. The snow itself (grip, turn shape, speed) is the same in both for now.
- **The long rail.** A 46 m rail down Claim Jumper's left lane, with a small side hit beside it partway down: miss the start and you can pop back on. With landing assist on, the air off the side hit is lined up onto the rail.
- **The school bus.** A bus on the right lane three quarters of the way down, ridden on the roof like a giant box.
- **Park mode.** A main menu entry between Free ski and Challenges. Pick a park (Claim Jumper first, then Prospector and the rest), drop in at the top, and the run ends about 25 m past the last landing. The card shows the score and medal, your place on the leaderboard, the three best tricks of the run, and the board's top five. Drop in again with one press: R, A on the card, or View on a pad at any time during the run. The leaderboard keeps the ten best runs per park and layout on this device.
- Park score attacks in Challenges also finish just past the last feature now, instead of at the bottom of the run-out.
- **First person looks over your shoulder riding switch.** Riding backwards the view used to stare up the hill at your own tracks. Now the head turns round toward where you are going, about 150 degrees on skis (the ski tails stay across the bottom corner, so it still reads as looking back) and the whole way round on a snowboard. It follows the direction you are sliding, swaps shoulders through straight down the hill, keeps still through a hop round, and comes back to the skis in a spinning or flipping air so the trick shows. Automatic, so it works the same on keys, a controller and touch.

### Changed
- **Steer + body: one meaning per stick.** In the air the left stick only spins and the right stick flips (back a backflip, forward a front flip; both sticks a cork), so a tuck into a jump or a thumb a little off straight no longer flips or corks by accident. The right stick has to come back toward the middle, or go straight through to the other side, after takeoff before it flips, so the ollie flick or a held manual never does. On a rail only the right stick presses, partway, and right back is only the crouch. The left stick up or down picks the grab. The Daffy is off the sticks for now. Regular controls are unchanged.
- **Claim Jumper drops in off Rookie's Trail.** The start is on the green traverse above the park and the line runs straight from there to the bottom, about 400 m and 130 m of drop. The first roll below the traverse is left empty.
- **The big line down the middle.** A Mega table (40 m deck, 6.5 m lip) and a Big air table (34 m deck), two to two and a half times the Pro gap, hit at about 70 to 80 km/h, then two Pro gaps. Rows sit further apart than in the other parks.
- **Prospector doglegs in on Claim Jumper's left.** It drops in off Rookie's Trail further along, crosses the slope and comes round onto a leg parallel to Claim Jumper, about 54 m over. The trail map follows the new line.
- **The bigger jumps are nearly twice as wide.** Large tables 11 m (were 7), XL 14 (8), Pro 16 (9), Big 20, Mega 22. Rails, boxes and the small jumps keep their size. The lanes spread out to keep flat snow between the jumps' side walls.
- **Snow over the skis in deep powder.** The snow surface used to slice straight through the skis, a hard line that flickered with every bump (worst in first person). Now skis, bindings and boots whiten where they meet the snow over a soft, broken band that flows along them as you ride, and in deep snow the tips plane up toward the surface instead of running buried. Third person too.
- **First-person hands sit lower and wider**, toward the bottom corners, and less far out in front, so the gloves no longer float mid-picture.

## 0.9.82 (unreleased): Second combined playtest build

One build carrying everything since 0.9.79: the push-off ankle fix (0.9.81), snowboard manuals (steer + body), the Rider & gear page (0.9.80), broken cliff sides, and:

### Added
- **Manuals and butters on skis (steer + body controls).** Everything the snowboard got: the right stick held partway back or forward is a tail or nose manual at any speed with the balance curve under the rider, slipping out is a slash, the left stick right over butters out of it, and a manual carries through the air off a roll.
- **Rider gear, batch 1 and 2.** Anorak, bib pants, one-piece suit, visor helmet, pom beanie, bucket hat, hair in six colours, curved goggles (strap round the helmet shell, snug under caps), and jointed hands: fists on the pole grips, half open on a board, closed on a grab. Riders on the hill wear them sometimes.
- **Sunset on skis** with its own cut, so the stripes keep their angle.
- **Silver cedar siding** on the Quickdraw operator hut.
- **Forest card trial** (High and above): painted tree cards in place of the near mesh trees where the Quickdraw crosses 1900 m, thinning out at the edge. `?nocards` turns it off for a side-by-side.

## 0.9.81 (unreleased): Snowboard push-off

### Fixed
- **Flips finish themselves.** Let go of the stick mid-flip and the flip carries round to upright and stops there (let go in the first quarter and it eases back), where it used to coast past and rock back, or hang where it was left. The body now tucks while the flip turns and opens out as it slows for the landing.
- **Skier riding switch** sits lower with soft knees, so a hard landing on the knuckle no longer stands bolt upright.
- **Flips with steer + body controls.** A spin thrown off the lip (the left stick held over through the crouch) kept going for the whole air, and any spin turned the left stick's up and down into a cork, so a flip rarely came. Now the left stick straight back or straight forward is always a flip and the spin eases off as it does on one stick; let go, a spin still keeps going; held on the diagonal it corks.

- **The snowboarder's pushing foot stays on the leg.** Skating along the flat, the end of each push reached about 8 cm further than the leg is long, so the boot came away from the bottom of the pant leg. The foot now slides in under the hip just enough for the leg to reach it.

## 0.9.80 (unreleased): Rider & gear page

### Added

- **Manuals on the snowboard (steer + body controls, experimental).** Hold the right stick partway back for a tail manual or partway forward for a nose manual, at any speed. A small balance curve appears under the rider while the manual is held: ease the stick to keep the dot in the green middle. Too far over and the board slashes across, throwing snow and scrubbing a lot of speed (no crash); too light and the board drops flat. Right back is still the crouch that loads an ollie.
- **Butters out of a manual, at any speed (snowboard, steer + body controls).** In a manual a little left stick steers; pushed right over, the board swivels round on the pressed end and a half turn or more scores as a butter. The shoulders and arms wind round ahead of the board, and the pressed end throws a light plume of snow. Flick out of it and the spin carries into the air. A manual ridden off a roll carries on, with its time, if it is still held on landing.

### Changed

- **Skis or snowboard comes first.** Rider & gear opens on two big cards, Skis and Snowboard, each with a drawing; the one you are on is outlined and tagged Riding. Ski shapes sit under the Skis card and are gone on a snowboard. A chip on the stand says what the rider is on.
- **One section per part of the rider.** Ride, whole looks, skis or board, jacket, pants, head and hands, extras: each with its cut and its colours together, instead of every colour row and then every style row. The gear rows say "board" on a snowboard.
- **Starter riders are in the panel too**, with Your own to go back to the look you made.
- **Section chips** along the top of the list jump to a section; on a controller LB and RB do it, and the panel shows the controller prompts.
- **Picking something no longer throws the list back to the top** or drops the focus.
- **Drag the rider to turn them** on the stand.
- **Phone:** shorter heading so the list gets the height, and 44 px tap targets for swatches and chips.
- The drop-in pick shows the same ski and board drawings.
- **Cliff sides look like rock now.** The drops on The Pit, Tooth Tusk, Sweet Sue and West Bank had flat slab sides. One broken wall now wraps the sides and face: it leans out as it drops, steps in bands with snow on the ledges, rounds the corners, carries a snow cap over the top edge and has snow drifted against its foot. The tops and drifts use the slope's own snow, so they meet it without a seam. Looks only: the rock you ride and jump is unchanged.

## 0.9.79 (unreleased): Steer + body controls (experimental)

An opt-in controller mode for skis and the snowboard, off by default: Settings > Steer + body controls. With it off nothing changes. The mapping, the knobs and what is still to do are in `game/research/two-stick-skiing.md`.

### Added

- **The right stick is your weight.** The left stick steers as always. Lean the right stick into the turn and it tightens and grips; lean it out and you skid and scrub speed. Up and down put the weight on the tips or tails: on the tips as a turn starts it bites harder, on the tails as it ends you get a little speed out.
- **Presses and butters.** Right stick up or down going straight is a nose or tail press. Hold it, then steer, and you swivel round the pressed end, through switch. Presses score by time and butters by how far round (Nose Butter 180 to 540). Let go and it finishes into line.
- **Flicked pops.** Right stick down then flick up is an ollie, up then down a nollie. Hold the left stick over while crouched and the pop goes that way: a hop 180 off the flat, a wound-up spin off a jump. A flick out of a butter carries it into the air and keeps the name. A / Cross still pops.
- **In the air** the left stick spins and flips, now with momentum. On skis the right stick poses the legs: Iron Cross, Spread Eagle or Daffy, scored like grabs.
- **On a rail** the right stick presses the nose or tail and helps the balance.
- **Tuck on X / Square** (and left stick up).
- **The rider shows the weight:** the body rolls further into a turn with a lean in and stands up over the outside ski with a lean out, and the hips move with the weight on the tips or tails.
- **A readout** bottom left: one pad with a dot for your weight, the inside of the turn lit, a tick for the best place for the weight in this part of the turn, and one word for what you are doing, and a page on the pause guide's Controller tab.

An earlier version of this build gave each stick one ski. It was dropped after play: it was hard to jump and choose a direction.

## 0.9.78 (unreleased): Combined 1.0 test build

One test build of the passes since 0.9.73, for a review before anything goes live: phone touch controls, a tidier screen and first person that shows your skis (0.9.75), remappable keys, text size and credits (0.9.76), the Quickdraw summit (0.9.77) and challenges by area (0.9.74). Their notes follow; this heading lists what was added on top.

### Rails: pop off, switch up, spin on and off

Stu's park playtest (2026-12-01): ride a rail sideways as a skier and jump off, and you were locked in that direction and crashed. He wanted to pop off and turn forward again, pop on the rail to switch up, tricks like 2 pretzel 2, and a few longer rails.

- **Off a rail you come down facing forward.** Every exit from a slide crashed: the landing assist kept the sideways rail heading through the short air off the end, so the skis met the snow 90 degrees across the slope. Now any pop, ride-off or slip off a rail turns the skis to a stop lined up with travel, timed to the landing as the hop 180 is: a slide turns the short way to forward, a 50-50 stays as it is. Slipping off the side lands you on your feet as well, scored as "(slipped off)".
- **Pop on the rail to switch up.** Let go of jump on a rail with rail left and you hop and come back down on it. A tap of left or right turns a quarter (50-50 to slide, slide to 50-50); the direction held a moment while crouched (0.18 s) turns half: a 180 switch-up, or from a slide a frontswap (turning through forward) or backswap (through switch). The pop is only as high as the spin needs, so you meet the rail again a couple of metres on. Pop near the end and the same pop spins you off: 180 out lands switch, 360 out forward, and from a slide 90 or 270 out. With no direction a slide pops off to forward.
- **Spin on from the take-on.** Crouch on the take-on with left or right and let go at its lip: 90 on with a tap, 270 on with the direction held, landing in a slide. Crouched in the last 4 m before a rail the stick winds up instead of steering, so you stay on the rail's line, and letting go a beat late (the lip has already lifted you, or you are on the rail's first metre) still counts as the spin on.
- **A rail trick scores as one line, on landing.** It is named and scored back on the snow, with all you did on it: "270 On Slide Rail, Frontswap, Pretzel 270 Out", and 270 on with the other way 270 out is "2 Pretzel 2 Rail" (a pretzel spins out against the way you spun on). Each quarter of a spin on or out of 180 or more scores 120, a pretzel 25% more, a switch-up 200 and a swap 350; bail the landing and it scores nothing. Chair cheers and the day ticket's rail goal count it as before.
- **Longer jibs.** The flat box is 9 m (was 7), the flat rail 10 m (was 7) and the down rail 11 m (was 9). Every park keeps all its rows where they were, since kickers set the length of the rows. Park medal targets are unchanged, so rail-heavy lines score a little more for the same riding.
- A catch from a pop or a spin no longer plays the rider's step-on hop, and the pause guide's "Boxes and rails" row explains the pops. Knobs in `FREESTYLE` (`railWindupSteer`, `railWindupFull`, `railSpinRateMax` 14 rad/s, `railLate`, `railOnGrace`, `railTakeOnReach` and the points); `tests/railPops.test.ts` rides every kind of rail and box at 22 to 30 km/h.

### Village and buildings

More detail in the village and its buildings, after the base-area photo on the 2023 trail map and items 28 to 30 and 34 of `docs/review/apex-visual-improvements.md`.

- **Each building is dressed for its type.** Every OSM footprint is now a chalet, a lodge, a townhouse row, a shed or the fire hall (`world/buildingStyle.ts`). Walls carry lap, board-and-batten or log siding, some with a darker lower storey and a trim band, corner boards and a stone plinth that follows the ground. Windows sit in bays with frames, mullions and a ledge of snow on the sill, and a few are lit: chalets get fewer, wider-spaced windows than lodges, so houses no longer read as apartment blocks. The front door is on the wall that faces the street, with a painted door, a snowy canopy and a lamp; townhouse rows get a door per unit. The Edge Bistro, the ticket office and the shops have glass shop fronts on the ground floor and the fire hall has garage doors. All of it is drawn in the wall shader (`render/scenery/buildingShader.ts`), so it costs no geometry.
- **Roofs carry their snow.** Roof slabs are about 0.4 m thick with a soffit underneath (no more seeing through the overhang from below), a fascia, a lip of snow rolling over the eaves and icicles hanging from it. Gables have bargeboards, chimneys are stone with a snowy cap, and long lodge roofs get rows of snowy dormers. L, T and stepped footprints, which had flat slabs, get a hipped roof with a snowy top. Chalet roofs are steeper (40 degrees) than lodge roofs (32).
- **Snow banked against the walls,** deepest under steep eaves where the roofs shed, low at doors and under decks.
- **People-scale props** (`world/villageProps.ts`): ski racks full of skis and boards by the doors of the lodges and public buildings, benches by the public ones, red picnic tables out in the snow in front of the Edge Bistro and the Gunbarrel Saloon, a snowman near the bistro, café lights along the fronts of the bistro, the ticket office and the ski club, and woodpiles and propane tanks against chalet walls. Props keep off roads, decks, lift lines and park lanes and stand only on fairly level ground. Racks, tables, benches, woodpiles, tanks and the snowman are solid up to their tops: hit one fast and you crash ("Ran into a picnic table"), jump over it and you clear it.
- **The Edge Bistro is dark grey board,** as in the photo. Walls also get the light bounced off the sunlit snow around them, so north walls show their siding and windows instead of reading black.
- **Detail follows you round the village.** Buildings are drawn dressed in 320 m clusters, each within 260 m of the camera, over one plain mesh of every building that leaves out the clusters drawn dressed. Before, the whole village switched on one centre point about 440 m from the base, so the base area always showed the plain shells. Props are part of the dressed meshes, so they add no draw calls of their own: the village costs one draw from the hill, as before, and one more for each dressed cluster in view. Low keeps the shells, doors, lamps and props but drops icicles, balcony railings, benches and café lights, and paints the walls without board lines, stone joints or log ends.

### Added

- **Start wands on the hill** (goals plan step 4, issue #175). A blue "TIMED RUN · START" banner hangs over the top of every featured timed run and an orange "PARK ATTACK · START" over each park's drop-in. Stop (or nearly stop) in the few metres above one, and a card names the run; push off through it and the timed run or park attack starts there, with the clock running and no cut or reset. Skiing straight past at speed starts nothing, so a lap off the lift top is never taken over. Where two runs share a top, the longer one gets the banner. Restart still takes you to the top of the course. Hidden during challenges. `app/hillStarts.ts` with `tests/hillStarts.test.ts`; the banners are three draws in all (`render/scenery/hillStartView.ts`).
- **A note when something goes wrong** (issue #56). An error in the game used to stop the frame loop, so the picture froze with no word why. Now a frame that throws is skipped and the game carries on, and a small note at the top says "Something went wrong. The game is still running." with a count. Copy details puts a short report on the clipboard (version, browser, screen size and each error with where it happened, repeats counted once) to paste into a bug report; where the clipboard is blocked the text is shown ready to select. Nothing is sent anywhere. Errors from browser extensions are ignored. `app/errorCapture.ts`, with `tests/errorCapture.test.ts` and `tests/frameLoop.test.ts`.
- **Headless playtest** (`npm run playtest`, test tooling only, `game/scripts/playtest/`). A built game plays 15 bot scenarios on a virtual clock in headless Chromium (moguls clean and sloppy, Gunbarrel, both parks, the chair and its arrival, the slalom, Juniper on skis and on a board, a start wand, Stock's Traverse, the glades and first person on skis and on a board), then a menu pass, and writes a report with contact sheets, clips and numbers (distance, speed, air, crashes, stuck spots, draw calls, washouts, skid, glide, tricks and landings, view tilt). With `--baseline` it lines up an earlier run side by side and flags errors and regressions. About 25 minutes; `--only` runs a few.
- **The rider has a voice** (Stu: "another SFX pass on ... the rider noises": big crashes, idle sounds, stomping a big trick). An "oof", "ugh" or "agh" as you hit the snow; after a hard fall (13 m/s or more, or a tree) sometimes a groan or an "ow" while lying there, and a "hup" getting up. A "whoa" on a sketchy landing from 1.2 m or more. "Yeah!", "woo!", "woo-hoo!", a laugh or "yesss!" after stomping something big (850 points, or 2.2 s in the air), less often when a chair is already cheering you. Ski hard for a while and stop, or sit down on a chair, and the rider breathes hard, slowing as they get their wind back; standing about or riding up, the odd sniff, sigh or "phew". Sparing by design: one sound at a time, a cooldown on each kind, chances below one, never the same sound twice running. Same synthesizer as the cheers, made a frame or two ahead within 2 ms a frame. Settings > Sound > Rider voice turns it off. `player/sfx/riderVoice.ts` (chances and cooldowns in `RIDER_RULES`), `tests/riderVoice.test.ts`; five rider scenarios in the sound lab.

### Changed

- **Park signs out of the lines** (Stu: signs "in the middle of the jump"). Every park feature had its own sign a few metres off its side, and with lanes 9 m apart 36 of them stood in the next lane's run-in, takeoff or landing. Now each row of side-by-side features has one board at the park's edge, about 10 m above the row, listing its choices left to right (an arrow for the lane, the feature, the lip speed or how to ride it; the main line lit). The park's name board stands beside the drop-in outside the lanes. Boards go on the side away from the park next door, so Claim Jumper's are on its right and Prospector's on its left, never between the two. `rowSignSpots`, `entranceSignSpot`, `parkSignSides` in `world/park.ts`; a test rides every park and checks no board stands within 12 m above, on or 6 m below any feature.
- **Room between side-by-side features.** Lanes were a fixed 9 m apart, so the widest pairs touched (a Pro table and the Pro table beside it made one wide kicker of snow). Each park now spaces its lanes for at least 4 m of flat between neighbours (`LANE_GAP`), and keeps each lane one straight line top to bottom: Claim Jumper's right lane is 13 m out, Okanagan's 13 m, Little Nuggets' 12 m, Aerial Site's 11.5 m, Prospector's 10.5 m; narrow rows stay at 9 m. Buildings now stay 22 m from a park's axis (was 20).
- **Rail and box take-ons ease onto the feature.** The snow ramp up to a rail was a straight 14° wedge; on a steep pitch it threw you upward off a flat-topped ramp, past the start of a down rail, and you crashed on the far side (Prospector's jib lane, every time, hands-off). The ramp now eases in and out, leaving you running with the slope as you reach the rail. The park bot now rides the side lanes too, and counts every crash (it missed crashes from small hops): every lane of every park rides clean hands-off.
- **The lap card says what to try next** (issue #175). At the bottom of a free-ski lap, under the time and stats, one line names a goal from the day ticket with its Stoke: the one closest to done, else the Run of the Day. A new player gets something to go for on the next lap without opening a menu.
- **Remapped keys show everywhere.** The keyboard drawing on the Controls page lights the keys you picked, and its labels and lines follow them; the guide rows under it, tips, hints, the tutorial and menu key caps show your keys too (`ui/keyLabels.ts`). Before, only the Settings list knew about a remap.
- **First person in a crash** cuts out to the follow spot and shows the whole rider until they are up, then cuts back into the head. (It first eased out over 2.4 s, longer than most crashes, so the camera was still at head height in the snow cloud, rider out of shot, when they got up.) The view from the head tumbled with the body, and on a board, where most of the body is hidden in first person, gloves floated in the air.
- **Fewer start banners** (Stu's playtest, 2026-12-01: too many "start timed run" signs). The blue TIMED RUN · START banners over the top of every featured run are gone; only the orange PARK ATTACK · START banners over the six park drop-ins stay. Timed runs start from the menu as before.
- **Off the Quickdraw chair facing the middle** (Stu: it "spits you off to the right a little too hard"; going to the bowls, Crusher or Toilet Bowl, meant turning around). On a flat top the rider used to end the unload facing the biggest drop, which at Quickdraw was north, with the bowls behind. Now they face the middle of the runs leaving the top (`runsLeaving`, `middleYaw` in `app/liftExit.ts`), so Grandmother's and Golden Eagle are a turn one way, Ridge Run and West Bank the other, the bowls ahead, and the summit board straight in front.
- **Chair riders cheer in a human voice, woohoo included** (Stu: the woo "sounds really low quality", then "it needs like a woohoo ... a few variations"). The cheers come from a small formant voice synthesizer (`player/sfx/voice.ts`) in place of oscillators through filters: the vocal folds as a pulse whose every cycle differs a little in length and strength, vocal fry, breath through the folds in puffs, the throat and mouth as five resonances. The riders shout "woo", "woo-HOO" (now and then "woo-hoo-hoo"), "yeww" and "yeah", whistle through their fingers and say "ohh" at a crash, each a little different every time; the claps are unchanged. Whoops sit in a shouted chest voice (men 390 to 500 Hz, women 580 to 690), never held flat on the top note, which reads as an owl or a bird. The woohoo is a man's shout: a woman's came out as a crowing rooster at every pitch tried. Checked with an AudioSet sound classifier standing in for an ear: the old voices read as a car horn, a mosquito or a theremin, the new ones mostly as speech, though a whoop can still lean toward a bird. Each shout is as loud as the one it replaced. Before and after clips in `rider-voice-0.9.78`.
- On a lift the data credits line no longer sits under the ride bar; it is on the title and pause screens.
- The summit direction board is drawn only within 500 m of the camera (five draws for a 3 m board, seen as a speck from the base). Measured with the rider held still against 0.9.73: the base village draws 303 (was 291 in 0.9.73), the other standard spots 3 to 14 more and the park 24 fewer, triangles within budget, CPU time to submit a frame unchanged.
- The closed music player's buttons are out of the keyboard tab order (an automated WCAG check of the menus and screen found nothing else).
- **First person on a chair with a snowboard** sits at the eyes and shows the legs, as on skis. Before, the camera sat behind the head looking at the seat, with two floating gloves.
- **The Quickdraw bowl has snow features the LiDAR cannot hold** (Apex likeness, bowl: #171). The summer LiDAR made the headwall one smooth sheet. Now a cornice runs along the rim where Grandmother's ridge rolls over into the bowl (up to about 2.3 m high and tapering into the snow at each end, on the lee side of the prevailing wind), found from the LiDAR, with a clean roll-in at least 6 m either side of every run line: drop it beside Chaser, Toilet Bowl or the Essendale tops, or ride in through the gap. 67 snow pillows sit over the short, sparse firs of the open upper headwall, clear of every run, and pop you into the air. Both are launch bumps in the mogul field, so the physics, the mogul view and the trees (none grow through them) all agree. `world/naturalFeatures.ts` with knobs in `NATURAL`; `world/snowFeatures.ts` builds the rocks, features and moguls in one place for the stage and the tests.
- **Tooth Tusk gets its rocky choke, Sweet Sue a rock beside the line** (#171). Two gates on Tooth Tusk, a rock on each flank about 10 m apart: one just below where the line turns off the traverse from the TOOTH/TUSK sign, one where the line drops through a slot in the south wall's rock band. Ski through fast or drop off a side. Bots ride both runs top to bottom without a crash.
- **Bumps are snow, not rock.** The snow shader painted rock on any face steeper than about 36 degrees, including the steep side of a pillow, a cornice or a mogul on a steep run, which drew them as dark rocks. Bump meshes now pass the slope of the ground under them, so only the mountain's own steep faces turn to rock.
- **Each bump run skis like itself** (Apex likeness: #168, #169, #170, from the run footage in `docs/review/apex-video`). Gunbarrel ("heavily moguled ... a real Gunbarrel") has bigger bumps, further apart: crests about 0.8 m on rows 5.4 m apart, against 0.66 m and 4.6 m on Twenty Two, Peashooter and Gromit. Mini-Colorado ("a tight glade with deep soft moguls") had no bumps and now has deep ones in short rows. Hanks goes from low chop to medium soft moguls ("a narrow corridor ... medium soft moguls"). The Pit ("chopped powder with small-to-medium moguls") goes from smooth powder to chop. West Bank keeps its even rows, one turn each, but its lanes wander across the run ("soft irregular traffic bumps, not zipper lines") with no taller crests. RUN_STYLE `mogulShape` in `world/corrections.ts`, shapes in `world/moguls.ts` `BUMPS`. A bot makes linked turns down all five at 9 to 15 m/s without a crash.
- **Kristi's comp course stands all season** (#172: "two jumps built into the course", rebuilt each season). The Kristi's Moguls lane, its zipper and outer bumps and the top and bottom airs are on the run all the time, exactly as the event lays them, so a free run down Kristi's meets the course and the event changes nothing you can see when it starts. The airs throw a free skier about 0.6 s at any speed from 8 to 17 m/s; the mapped bumps and trees stay out of the lane. As in the NORAM training footage, a blue fence runs the length of the lane on the skier's right and red padded markers lie along both edges (`courseDressing` in `world/mogulCourse.ts`). The fence is solid, like the summit fence, and lower down it parts the lane from Adrian's Alley's groomer; no trail crosses it.
- **Chute's little booters and the aerial site's rollers** (#168, #172). Twelve small side hits (0.55 to 0.85 m) at the edges of Chute's corduroy down the steep hallway below the blind rollover, alternating sides and turned a little toward the middle ("lots of little booters everywhere" in the footage). Shoot the Chute's track never reaches them, and a straight run down the middle stays smooth. Five rollers (1.4 m) on the upper half of the old aerial site lane (trace L5), above the Aerial Site park ("the old aerial site with rollers", from local knowledge): they roll under you at an easy speed, and throw you above about 55 km/h or with a pop at the crest. `world/naturalFeatures.ts` (`sideHits`, `rollers` in `NATURAL`), tested in `tests/runCharacter.test.ts`.

### Fixed (found by the headless playtest)

- **Getting off Quickdraw no longer starts a timed run.** The chair sets you down and glides you on at 2 m/s, and Grandfather's Trail's start box lay across that glide 14 m from the lift top; anything under 2.5 m/s counted as a stop, so stepping off the lift started Grandfather's timed run with the clock running. A start now needs a real stop, under 1.2 m/s for half a second in the box, and each wand stands far enough down its run that the whole box is at least 25 m from any lift top (`wandDistance` in `app/hillStarts.ts`). The eight wands near the tops of Quickdraw, Stock's Chair and the T-bar moved about 15 m down their runs (now about 35 m from the lift). Spread out like that, Juniper, The Great Wall and Dude-Ney Trail get banners of their own, and Ridge Run's start now falls beside a longer run's, which keeps the banner. Kristi's, the other runs and the park wands did not move.
- **First person keeps the eyes level.** The view was fixed to the skis, so it rolled with every mogul and across every side hill: on Kristi's bumps the horizon swung up to 39 degrees (13 on average) and the view nodded at 80 degrees a second. A skier's head stays upright while the legs take the bumps, so the view now takes three quarters of the roll out, and most of each bump's pitch; slower changes, onto a steeper pitch or over a roll, still come through whole. Same run now: 9 degrees at most, 3 on average, and half the nodding; a snowboard down Juniper went from 19 to 5 degrees at most. Flips, inverts and a view looking straight down keep the whole turn, so tricks still tumble the picture. Knobs `level` and `bumpPitch` in `player/firstPersonView.ts`.
- **The map names the park you are in.** Prospector's lanes run beside Claim Jumper's and its snow was painted last, so for the first two thirds of a Claim Jumper lap the map said Prospector, and the metres counted toward skiing Prospector. Where two park corridors overlap, the snow now belongs to the nearer park line (`world/surface.ts`).
- **First-person arms.** On skis both arms reached up and out locked straight, so each sleeve ran from right beside the camera to the glove: two red cones filling the bottom corners, and on the chair two red flags. Cutting the sleeves off above the elbow left open tubes and stray red flaps whenever a turn or a bump brought an elbow into view, so first person on skis now draws the gloves and poles only (each glove's cuff carries the jacket's accent colour), with the elbows kept bent as the hands come up; the jacket still casts its shadow (`uShadowOnly` in `render/rider/garmentMaterial.ts`). On a snowboard the camera rides behind the head, where any arm reaches out of the middle of the picture, and the one glove that was drawn floated in front of you; now no glove is drawn there except one holding a grab, on the board.
- **Outfit colours and fabric always load.** Each garment's colour mask and fabric map arrive after the rider is first drawn with a 1x1 stand-in. If the rider had been drawn before they arrived, the photo was put into the GPU texture already made for the stand-in, which cannot grow, so the upload failed (the WebGL "Texture is immutable" and "Offset overflows texture dimensions" warnings every playtest run logged) and the jacket, pants or gloves stayed one flat colour, with no accent panels, trim, folds or fabric. The stand-in's GPU texture is now let go first (`attachLazyMaps` in `render/rider/riderSkin.ts`).
- **Brushing a fence no longer throws you down.** Every solid stopped you the same way: more than 15 km/h into it was a crash, called "Ran into a building". On the combined build the rough mogul bot, weaving down Kristi's at 43 km/h, clipped the new course fence at about 19 km/h into it five seconds in, and went down. A fence is netting or snow fence, so brushing one now takes away only the speed into it and slides you along it; riding into it at more than 30 km/h is still a crash, called "Ran into the fence". Walls, props and the Tooth Tusk signpost still stop you at 15 km/h, and the signpost's crash is now "Ran into a signpost" (`solidWipeout` in `world/buildings.ts`). Solids are now checked along the path the rider took since the last frame, not only where they ended up: a fence is 0.8 m thick, so a slow frame (30 fps on a phone, or a hitch while the mountain streams in) could carry a rider through it, or past its middle and out the far side (`hitAlong`).
- **Trail signs stop you where they stand.** Where several runs start together the boards fan out down their runs, but the posts a rider can hit were still tested 6 m down every run. At the top of Quickdraw that left three posts nobody could see, about 18 m in front of where the chair now sets you down: holding forward off the lift ended in "Hit a trail sign" at 26 km/h with nothing there, and the boards you could see were ridden through. The posts now use the boards' own spots (`trailSignSpots`). The playtest's Quickdraw arrival now holds forward off the lift, as a first-timer would, in place of a bot line drawn for the old unload.
- **A rider in the air goes over a fence.** Fences stopped a rider at any height, so an air beside Kristi's course fence or over the summit snow fence hit a wall that was not there. More than 1.5 m above the snow now clears the 1.25 m fence (`FENCE_CLEARED_AT` in `world/buildings.ts`).

## 0.9.77 (unreleased): The Quickdraw summit reads like Apex's

First section of the Apex likeness tracker (#166, summit: #167). The top of Quickdraw is the first thing every player sees, so the Billy Goat Hut now faces the lift and the summit tells you where each run goes.

### Fixed

- **The Billy Goat Hut faces the lift.** Its door, window and patrol sign faced away from the Quickdraw unload (the hut's yaw was mirrored), so riders coming off the chair saw its back wall. The hut now stands square on its OSM footprint (way/171556503, about 6.2 by 7.1 m, 46 m from the lift top) with the door in the wall that looks toward the lift.

### Added

- **A hut that reads as the patrol hut.** A log cabin built to the footprint, with "BILLY GOAT HUT" under the gable, a "SKI PATROL / FIRST AID" board with a red cross beside the door, a snowy plank deck with a railing and steps, a pair of patrol skis in the snow and the patrol snowmobile parked alongside. The deck and the snowmobile are solid. The floating "Billy Goat Hut" label stays; the ground board that stood inside the hut is gone.
- **A direction board at the top of Quickdraw.** One tall timber board about 16 m past the unload, ahead and to the left, facing riders as they come off the chair: "TOP OF QUICKDRAW", then every named run leaving the summit (Golden Eagle, Grandmother's Trail, Grandfather's Trail, Juniper, Grouse Gulch, West Bank, Ridge Run, The Great Wall) with its difficulty symbol and an arrow the way that run goes from where you stand, sorted from behind you on the left round to behind you on the right. The chair sets you down facing north over the front face, so Golden Eagle, Grandmother's and The Great Wall point back past you. It stands at least 5 m off every run line, 18 m from the top station (clear of the operator hut and of the arrival camera) and is placed from the same unload spot the chair uses (`world/summitBoard.ts`, `render/scenery/summitBoardView.ts`).

### Changed

- **No signs for runs without a name.** LiDAR traces still called "Unnamed cut L<n>" no longer get trail-head boards or floating labels (`isUnnamedRun`).

## 0.9.76 (unreleased): Remappable keys, text size, credits and privacy, a colour-blind-safe trail map

A bundle of the smaller 1.0 issues: #65 (credits and privacy), #55 (accessibility), nugget hints from #175 and save checks from #66. A test build, not live.

### Added

- **Remappable keys.** Settings > Controls > Keys lists every riding key (steer, tuck, brake, jump, both grab hands, the session marker, restart, camera and map) with two slots each. Pick a slot and press a key; Backspace clears it, Esc keeps it. A key bound to one control leaves any other that had it, including a menu key such as T. Esc, Enter and Tab cannot be bound. Default keys puts them all back. Hidden on touch-only devices.
- **Text size.** Settings > Screen > Text size: Standard, Large (115%) or Larger (130%). Menus and the screen while skiing scale with it.
- **Credits and privacy page.** Settings > Credits and privacy, and a link under the pause menu. Data sources and their licences (LidarBC under OGL-BC, NRCan MRDEM under OGL-Canada, OpenStreetMap under the ODbL), code notices (three.js, meshoptimizer, ski-coach), the music, a note that the game is fan-made and not affiliated with Apex Mountain Resort, and a privacy note: no accounts, ads, cookies or analytics; saves stay in the browser. three.js is now in `THIRD_PARTY_NOTICES.md` too.
- **Gold nugget hints.** Challenges > Gold nuggets now names the runs that still have a nugget beside them, most first.

### Changed

- **Trail signs on the map.** The Runs & parks map draws a trail sign on each named run: green circle, blue square, black diamond, two diamonds for double black. Difficulty no longer rests on colour alone. Freeride lines are dotted on both maps, so they no longer look like the orange park lines or, for many colour-blind players, the green runs. The legend lists double black and freeride.

### Fixed

- **Saves survive damaged data.** A settings save with a value of the wrong type (text where a number goes, a number out of range) now puts just that value back to its default instead of breaking a slider, and a save that is not an object at all is ignored. A progress save keeps its good medals, bests, coverage, nuggets and totals and drops only the bad entries. `tests/saves.test.ts` loads old (0.8-era), partial and damaged saves.

## 0.9.75 (unreleased): Phone touch controls, a tidier screen, first person shows your skis

A combined test build of three passes. From Stu after 0.9.73: phone controls are "okay-ish" and need more passes (issue #174); the HUD cards overlapped each other and the corners (issue #173); and on first person: "I want to be able to like see the skis a little bit more. The first person mode is pretty cool, but ... the field of view maybe changed a bit so you can see some skis and think about when you're doing tricks."

### Changed

- **The stick follows your thumb.** Push past full lock and the stick's centre is dragged along behind your thumb, so linking turns only ever needs one stick width back the other way, wherever your thumb has wandered. A small dead zone in the middle means a resting thumb no longer leaves a slight edge on. The steering side starts lower under the top row (18% down instead of 25%).
- **A grab button for each hand, like the triggers.** In the air, L (to the inside of Jump) grabs with the left hand and R (above Jump) with the right, with the same grabs as the controller: alone a mute or safety, stick up a nose or critical, down a Japan or tail. A thumb on the gap between them is both hands, a truck driver. Your thumb can slide straight off Jump (letting go pops) onto a grab without lifting. Before, one Grab button picked its grab from the stick in a different pattern from the controller.
- **Jump is Skip on a lift.** Tap it once to go to the top and again to step straight off. The ride bar's own Skip is hidden on touch.
- **The ⚑ marker sits in the top row beside Pause** instead of floating mid-right where it covered the snow (and the minimap on the full screen).
- **Controls page, Touch tab:** redrawn for the new layout. On an upright phone it shows a numbered drawing with a readable list, since the wide drawing's labels were too small there.
- **The screen's cards keep out of each other's way.** The tip, park cue, marker note, course cue and trick feed (top) and the lift bar, run card, controls hint, beat strip and sing-along (bottom) are laid out around the corner pieces (speed, pause, map, touch buttons) a few times a second. The trick feed fades the cards under it when there is no room above the rider. The lift bar wraps on phones and drops the speed-up hint in narrow windows, and the touch controls hint no longer slides half off the left edge. `scripts/hud-overlaps.mjs` checks for overlaps at desktop and phone sizes.
- **First person shows the ski tips and the nose of the board.** The view is wider (94° from 85°), looks further down the line of the skis (23° from 14°, easing to 19° at speed so the eyes go down the hill), and sits 30 cm behind the eyes on skis, where only the hands used to be in the picture. The head was already hidden; now the body of the jacket is too, with the sleeves kept, so the camera can sit there without the collar in the way. The hands ride lower, in the bottom corners with the poles.
- **First person on a snowboard shows the board.** From the eyes the nose sat under the bottom edge of the picture, because a snowboarder's head is over the toe edge near the front foot. The camera now rides 45 cm back toward the tail and halfway in over the board, and looks 34° down, so the board runs up the middle of the view from the front boot to the nose, and a grab shows the glove on the board. The legs, the jacket and the back glove are not drawn there (from that spot the back arm and the sleeves were red slabs across the view); the front glove stays. Skis are unchanged.
- **First person on a tall phone screen opens the lens** (up to 112° tall, so the picture is at least 76° across) instead of a narrow slot. Landscape screens keep 94°.
- **In the air the eyes drop to the skis and the landing.** After 0.16 s off the snow (so not over bumps and rollers) the view eases 11° further down, and a little more while a grab is held, so the skis or board come up into the picture with the hand on them, then eases back up after touchdown. The view follows a spin or flip slightly more loosely than it follows the body on snow.
- Knobs are in `player/firstPersonView.ts` (`FIRST_PERSON`), with `tests/firstPersonView.test.ts`.

### Added

- **"Drag to steer" stick.** Until you have steered for about 12 seconds in total, a faint resting stick swaying left and right sits where your left thumb goes. It hides while you steer, in the air and on lifts.
- **Settings > Controls on touch screens:** a left-thumb layout (Jump and grabs on the left, steering on the right), button size (small, standard, large) and vibration (short buzzes on hard landings, rails and crashes on phones that allow it, mostly Android; iPhones have no web vibration).

### Fixed

- A touch that the browser had already let go of could throw when the stick or a button tried to capture it.

## 0.9.74 (unreleased): Challenges by area

Step 3 of the goals and progression plan. The Challenges menu was one list of 99 medals; it now reads like the trail map. No number in `PHYSICS`, `FREESTYLE` or the medal targets changed.

### Added

- **The mountain in six areas.** Village and T-Bar, Stock's, Quickdraw Front, The Bowls, Wildside and North Side, easiest first. A run belongs to the area its midpoint falls in (`world/areas.ts`), split by the lift lines, and `tests/areas.test.ts` pins the well-known runs to their areas.
- **A card per area** in the Challenges menu, showing medals won and runs skied there with a progress bar. Open one for its timed runs (easiest first), slalom and parks, then its own run checklist. The first area with something left to do starts open.
- **Next up.** Each area suggests one challenge: the first without a medal, then the first without gold, with the medal to go for. One click starts it.
- **Short pitches and cuts fold away.** Timed runs under 300 m and the unnamed cuts sit in a closed list at the bottom of their area. They still count for medals and are never the suggestion.
- **+300 Stoke for skiing every run in an area**, paid once per area and announced on the hill. Saves that had already finished an area are paid on first load.

- **Built on the 0.9.70 menu controls.** With a controller or the arrow keys, up and down go row to row through the events and the open areas, `A` or `Enter` opens an area or starts the row, and `LB` / `RB` (Page Up / Page Down) jump from area to area. The header shows those buttons on a controller and a tap hint on a touch screen.

### Changed

- Apex events stay in their own section above the areas, since their courses cross areas. Gold nuggets and rewards follow the areas.
- A slalom is listed as "Rookie's Trail slalom" so it reads apart from the timed run on the same trail, and a park in its default layout is named once.

## 0.9.73 (2026-11-29): Triggers are your hands, cleaner mogul airs, controller-friendly menus, one music at a time

From Stu, playing the 0.9.71 test build with a controller: "right trigger will be like your right hand grab, and left trigger will be your left hand grab ... it's really kind of not comfortable to use Y as a grab." And: "when you jump ... over top of mogul bumps, your board or your skis kind of follow the terrain under you", "the layout of them could use like a pass over in their size and kind of rhythm", and "once in a while with the moguls ... you get a really big, huge pop and go humongous off of them."

### Changed

- **Skipping a lift is a quick double tap.** The first skip (B, Enter or the Skip button) still jumps to just before the top so you see the arrival; a second press now puts you straight on the snow instead of restarting the arrival.
- **The triggers are the hands.** RT / R2 grabs with the right hand (alone a safety, stick up a critical, down a tail grab), LT / L2 with the left (alone a mute, up a nose grab, down a Japan), and both together make a truck driver, also when the second hand joins mid-grab. Y, X and RB no longer grab. The triggers are only grabs: RB / R1 slows down and stops (as does the stick pulled down), so a grab held into a landing never brakes (Stu, after trying LT as the brake: "if you're holding it still when you ... land, it slows you down"). On the keyboard J (or Shift) is the left hand and K the right, with the same directions. The touch Grab button is unchanged. The pause menu guide, the tutorial, the riding hint and the README say so.
- **Mogul fields have a rhythm.** Every mogul run is now an even staggered grid: rows every 4.6 m down the fall line, lanes 4.4 m apart, each row shifted half a lane, so the troughs between bumps zigzag down the hill one turn per row. The bumps touch across a row instead of sitting as islands on flat snow, fill a little more of a wide run, and their crests are 0.6 to 0.72 m, drifting slowly from row to row instead of jumping between 0.5 and 0.94 m. The downhill side of each bump is less steep, so a crest throws you less. Moguls are also lower on gentle pitches (half height on 8° or less, full from 16°) and the first rows of a field ease in, so a rider who stops at the top of Gunbarrel is not boxed into a hollow. Bots making steady turns now leave the snow 0 to 3% of the time on every mogul run (was 2 to 9%). Chop is unchanged.

### Added

- **A controller drawing on the Controls page.** With the Controller tab open (it opens there when you last used a pad), the pause menu's Controls page shows a drawn twin-grip controller with a labelled line to every button that does something on the snow: triggers, bumpers, sticks, D-pad, face buttons, View and Start. It shows PlayStation names when a PlayStation pad is connected. Original art, in `ui/padDiagram.ts`.
- **Keyboard and phone drawings too.** The Keyboard tab shows a drawn keyboard with every key the game uses lit and labelled, and the Touch tab shows a phone on its side with the steer area and the on-screen buttons labelled (`ui/controlDiagrams.ts`). The tab opens on whatever you last played with.
- `tuning/mogulAir.test.ts` (in `npm run tune`): bots down every mogul run at six speeds and crouch habits; prints airs, time off the snow, the biggest airs and where they took off. `MOGUL_MAP=dir npx vitest run --config tuning/vitest.config.ts tuning/mogulMap.test.ts` writes top-down maps of each field.

### Fixed

- **No more huge mogul pops.** Riding up a bump face at 50 to 65 km/h turned the speed along the face into a launch of up to 8 m/s off the slope: a 3 m, 1.6 s air. Off a bump the legs now soak up everything above 1.4 m/s off the slope under the bumps (3 m/s for a pop, a full pop's worth on top). Across 6 bots on 7 mogul runs the biggest air went from 3.3 m to about 1 m above the snow (one deliberate full pop at 65 km/h off the steep edge of Gunbarrel still reaches 1.8 m). The mogul comp's two kickers are built as ramps and are not capped.
- **Skis and board stay steady in the air.** In the air the rider is drawn on the slope under the bumps, eased over a fraction of a second, instead of on the face of whichever bump is below, so they no longer trace each mogul they fly over. On touchdown they settle onto the snow in a few frames.

## 0.9.71 (unreleased): One music at a time, a bigger reactive synth

From Stu, 2026-11-29: "If I turn the sound on, there's like background music, but then if I do the music player, sometimes it overlaps each other. I do like the default, just kind of being the synth ... reactive to what you're doing." And: "expand the reactive synth a little bit ... more total listening time ... some different sounds for different places."

### Fixed

- **The synth and the music player never play together.** Each now has its own gate, and switching closes one as it opens the other. Before, switching to the player only turned the synth's stems down, while level changes already queued for the next bar line could turn them back up, so the tail of a synth chord (up to about six seconds of pad on a lift) could ring on under a song.
- **A smaller landing puff everywhere.** From Stu's play of the 0.9.71 test build: the snow cloud on landing was still too big. A typical landing's cloud now ends up a bit under half the size it was (fewer, smaller clouds that rise about a third less and fade sooner), and in the moguls it is smaller again. Crashes and powder plumes are unchanged.

### Changed

- **The default music is always the reactive synth.** The Tracks and Radio sources are gone from Settings; the bundled songs, including the generated ones with lyrics, are only on the music player (P, the ♪ button or R3). A choice made there lasts for the session, so every visit starts on the synth. Its playlist button goes Reactive synth, Sing-along, Shuffle all, Instrumental and back; the song list puts the eight synth songs first.
- **The synth plays songs, not a four-bar loop.** Each song has three eight-bar sections (A, B and a bridge) with their own chords, set in a form such as A A B B C A, and plays the form three times, each time with different drums, arpeggio and tune, for three and a half to six minutes. Then the next song starts on a bar line at its own tempo. Songs now come in major as well as minor and dorian, at 92 to 108 bpm, with 17 chord cells instead of 3.
- **A lead tune and an electric piano.** A melody line sings in the B sections and the bridge when cruising, and in A from the second time round; driving gives it to A and the bridge; the park leaves it out for the stabs.
- **Different places sound different.** In the trees the arp is a kalimba pluck, a shaker replaces the hats and the lead is a breathy flute; above the trees the pad is slow with a shimmer, the arp and lead are bells, the drums drop to a kick on one and the echo rings longer; in the village the hats swing and electric piano comps the chords. The place has to hold for three seconds and changes on a four-bar phrase line, so a gap in the trees does not change the music.
- Four more named synth songs: Cat Track, Graupel, Alpenglow and Last Lift.

### Added

- **Music lab** (`game/music.html`): `renderMusic(script)` renders the synth offline through a scripted run of moods and places, the same every run.

## 0.9.70 (unreleased): Controller-friendly menus and prompts that follow your input

From Stu, playing in Firefox with a controller: the lift ride should show how to skip it, the run select "is really tough to use with controller", and the menus should show controller suggestions after controller input, keyboard ones after the keyboard and their own set on a touch screen. Nothing in the sim changed.

### Added

- **Prompts follow the input you last used.** Every key cap in the menus and the HUD now has a controller twin, and the page shows whichever matches the last thing you touched: `Esc` becomes `B`, Pause shows `Start`, Runs & parks shows `View`, camera `LB`, the map `D-pad ↓`, the music player `R3`. Keys with no controller button (`T`, `O`, `G`, `H`, `R`) step aside on a controller, and on a touch screen the caps go away altogether. A PlayStation pad gets its own names (✕ ○ □ △, L1, R1, Options). Pick up another device and the prompts change on the next press, with nothing to reload (`ui/prompts.ts`, `ui/prompts.css`).
- **The lift ride says how to skip it.** The bar at the bottom reads "Riding Quickdraw · 320 s", then the speed-up control (`W`, `L stick ↑` or "Push up to speed up") and a Skip button carrying its key: `Enter` on the keyboard, `B` on a controller, a tap or a click anywhere. It used to say "hold W" whatever you were holding.
- **The opening film's Skip is readable.** It sits in the bottom black bar in white with its key, instead of grey text over the snow.
- **Runs & parks works from a controller.** The menu opens on the run you are standing on. Up and down go run to run, and the run under the focus lights up on the map with a white edge, the rest dimmed, and its name, grade and length on the card. `A` goes there. `LB` and `RB` (Page Up and Page Down) jump between sections: parks, green, blue, black, double black. `View` closes the menu it opened. A yellow dot on the map shows where you are.
- **Tutorial cards take a button.** `Enter` or `B` presses Next or Done on a lesson card, which a controller could not reach before.

### Changed

- **Park layouts fold away.** Each park was a block of twelve layout buttons, so a controller had to walk through 70-odd buttons to reach the first run. A park is now one row with a Layout button beside it; right steps onto it, and it opens the choices for that park only.
- **The run list is grouped by grade** with a heading for each, instead of one long list.
- **Side menus open on their first control**, not on Back. Back is `B` or `Esc` from anywhere, so the first press of the D-pad now does something useful in Settings, Rider & gear and Challenges.
- Tips that name a control (lift ride, wipeout, rails, parks) carry all three wordings and show the right one, even if you change input while the tip is up.

### For later screens

`data-nav="list"`, `data-nav-row`, `data-nav-group` and `data-nav-start` in `app/menuNavigation.ts` are what make a long list behave; `key('Esc', 'b')`, `padKey('a')` and `forInput({ keys, pad, touch })` write the prompts. The backcountry "Where to?" screen can use both as they are.

## 0.9.64 (unreleased): Straps and drawstrings on the body, smaller mogul puffs

From Stu's play of 0.9.62: "the hoodie strings and like the backpack straps with certain jackets and clothing combinations just kind of like float in front of the character", and "the puff of snow when u land in moguls is a bit big and makes it hard to see the next ones". No number in `PHYSICS` or `FREESTYLE` changed.

### Fixed

- **Backpack straps lie on every jacket.** The straps were two rigid bars at one depth in front of the chest, so they floated off thin jackets, sank into the puffer and stuck out when the torso bent in a tuck. They are now shaped to each jacket the first time a rider wears it with a pack (rays find the jacket surface along each strap's path), run over the shoulder to the pack, gain a sternum strap, and are skinned with the jacket so they bend with it in every pose (`render/rider/packStraps.ts`, checked for all five jackets in four poses by `tests/packStraps.test.ts`).
- **Hoodie drawstrings sit on the chest.** Two faults. The strings in `rider.glb` were modelled 7 cm in front of the collar opening, so they stood off the chest on every rider, worst seen side-on (Stu caught it on the snowboarder on the title screen). And they hung straight down with gravity, so any forward lean swung them further out. The game now moves the cord bones back onto the collar once the skin is bound, and the strings lie along the chest's slope from collar to pecs: they still sway side to side, but lift at most 3 degrees off it (`tests/packStraps.test.ts` checks every string vertex against the posed hoodie).
- **No points or cheers for stepping off the chair.** Off Quickdraw, a hop or the drop off the ramp scored an "Air" (73 points in a test run) and the people on the chair whooped before the first turn. Nothing counts as a trick for the first 3 seconds after the unload, so there are no points, no trick card and no cheer.
- **A smaller puff when landing in the moguls.** Every mogul crest counts as a landing, and the full landing bloom hid the next bumps. In a mogul field the landing cloud is now smaller, lower and shorter lived (about 40% of the size, a quarter of the rise). Jumps, drops, crashes and powder plumes are unchanged.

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

From 0.8.7 failing to draw on an older Intel MacBook: Chrome lost the WebGL context and then switched WebGL off for the browser, leaving menus and sound over a blank screen.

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
