# Two-stick skis: handoff (work in progress)

Stopped 2026-12-01 at Stu's request so a fresh thread can take it over. Nothing here is merged
or in a PR yet.

- Branch: `claude/project-thread-wxfsco`, made from `claude/project-thread-e5n1gt` (the combined
  1.0 build, PR #198) at 3f34acd. The brief: its own draft PR into that branch, never into #198's
  branch by merge or into main without Stu's go.
- Setting: Settings > Two-stick skis: Off (default) / On (experimental). Controller and skis only.

## Mapping (each stick is one ski)

- Sideways tips that ski on edge. Both sticks together steer exactly like one stick (unit tested,
  bit for bit).
- Up and down put that ski's weight on its tip or tail. Derived values (sim/legs.ts `readLegs`):
  turn = mean sideways, fore = mean up/down, twist = one ski ahead of the other, inward = tips in
  or out.
- Fore and aft by turn phase: tips at the top of a turn bite (more grip, tighter), tips at the
  bottom wash; tails at the release give a little rebound speed; tails early runs away.
- Outside ski ahead (twist into the turn) tightens and grips; behind opens and slips.
- Stem (outside ski further over) skids and scrubs; both tips in is a wedge that slows like a
  snowplough (stops on a green, cannot hold a blue); tips apart or the inside ski over loses grip.
- One stick up and one down while straight pivots the skis.
- Both up: skates on the flat below skating speed, nose press on a slope or at cruising speed,
  tuck above about 40 km/h. Both down: tail press.
- A press held near straight, then sideways: butter round the pressed end, through switch. It
  scores Nose/Tail Butter 180 to 540 when it settles, or Nose/Tail Press by time.
- Flick both down then up: ollie. Up then down: nollie. A / × still pops. Easing back or letting
  go stands up without a pop. A diagonal flick throws a spin that way (a hop 180 off the flat).
- Flicking out of a butter carries its swivel into the air and keeps the name (Nose Butter 540).
- In the air: sticks together spin and flip as before, with momentum (let go and it keeps going).
  Sticks apart pose the legs: Iron Cross (tips in), Spread Eagle (tips out), Daffy (one up, one
  down), scored like grabs. Triggers still grab, RB brakes.
- Readout (ui/legsHud.ts, bottom left): both skis from above, lit edge, weight dot, a gold tick
  for where the weight works best in this part of the turn, one word (Carve, Drive, Counter,
  Skid, Stem, Wedge, Pivot, Nose press, Nose butter 180°, Ollie ready, Iron Cross) and grip and
  turn against the sticks held together. The pause guide's Controller page gets a two-stick part.

## Knobs

- `game/src/sim/legs.ts` `LEGS`: turn timing (turnFrom, turnFull), phase grip and yaw (biteGrip,
  tipBite, tailWash, tailRun, rebound*), twist (twistTighten, twistGrip, twistOpen,
  twistCounterLoss), stem/wedge/splay, presses (pressLevel 0.55, pressMinSpeed, pressMaxSpeed 11
  m/s, pressSlopeDeg 5), butters (butterArm, butterMaxSpeed 10 m/s, butterRate 4.2 rad/s,
  butterGrip 0.25, butterDrag 3, butterCarry 0.9, carryTime 0.3, carryHop 1.5, butterMaxDeg 540),
  scoring (press/butter points), poses (poseLevel 0.6, poseMinTime 0.25, posePoints 300),
  spinMomentum.
- `game/src/player/twoStick.ts` `FLICK`: load (= pressLevel), reach 0.4, window 0.2 s, rearm,
  hold 0.1 s (pop flag held so a frame with no physics step still pops), throwFrom, throwFull.
- New this session: `butterDrag` (replaces a scrub multiplier). A 360 butter now about holds
  speed on a blue (15°: 25 to 24 km/h), slows on a green (8°: minus 7) and gains on a black
  (22°: plus 5). Before, a long butter ran from 20 to 41 km/h on a blue.

## Files

New: `src/sim/legs.ts`, `src/player/twoStick.ts`, `src/ui/legsHud.ts`, `tests/legs.test.ts`,
`tests/twoStick.test.ts`, `tuning/twoStick.test.ts` (probe tables, part of `npm run tune`),
`tuning/two-stick-check.mjs` (headless fake-controller check).
Changed: `sim/skier.ts` (grip, washout, presses, butters, pops, hopToLine, scoring), `sim/freestyle.ts`
(momentum, poses, prefixes, snow spin in names), `sim/index.ts`, `player/input.ts`,
`player/gamepad.ts`, `app/settings.ts`, `app/pauseGuide.ts`, `app/ticket.ts`, `app/tricks.ts`,
`main.ts`, `render/rider/skierView.ts` (minimal look: wedge, splay, crossed skis, daffy, press),
`ui/hud.css`, `ui/hudLayout.ts`.

## Where it stands

- Type check clean. `tests/legs.test.ts` and `tests/twoStick.test.ts`: 25 pass. Full suite 104
  files, 743 tests passed just before the last one-line change (leg pose cleared on the snow).
  `npm run build` passes (only the old chunk-size warning).
- Headless check (`tuning/two-stick-check.mjs`, swiftshader about 13 fps, steps wait on game
  time): readout words all show as expected (Carve; Drive "grip +8% · turn +16%"; Wedge; Nose
  press "sideways to butter"; Nose butter N°; Nollie ready; Ollie ready; Iron Cross in the air).
  A butter from 20 km/h held 29 to 30 km/h. Ollie plus Iron Cross landed clean for 623 (the
  script adds air so the pose has time). Guide shows "Two-stick skis (experimental, on)". No page
  errors.

## Open

1. Nollie out of a butter in the real game: after a 445° butter it took off with the "Nose
   Butter" prefix but did not spin (skis stayed 85° across), no trick was recorded on landing and
   speed fell from 27 to 8 km/h. The same sticks in the sim alone, at 60, 30 and 13 fps, land
   clean "Nose Butter 540" every time. So look at the game path: log `s.crashed` and
   `s.legs.carry` around the pop in the check, and compare how `main.ts` builds `SkiInput` from
   the reader with `play()` in the tests. The check centres the sticks for a frame before the flick,
   so the carry may fade below `carryHop` before the pop at low frame rates.
2. The check's settings-chip query returns nothing: fix the selector and look at screenshot 11.
3. Not started: the write-up `game/research/two-stick-skiing.md` (sources, mapping, knobs, probe
   numbers, what to feel for), a "Where to tune" line in `docs/handoff.md`, CHANGELOG entry
   (0.9.79 suggested) and version bump, commit tidy-up, the draft PR into
   `claude/project-thread-e5n1gt`, a private preview Artifact with a short how-to (copy data,
   models and audio from the combined preview https://claude.ai/artifact/Eg1z6LmHbwLTprGayUkmX3,
   read it first), and the report to Stu.
4. Trade-offs to tell Stu: both sticks up presses instead of tucking between about 18 and 40
   km/h; loading a flick crouches while the sticks are held; a tuck on a button may suit better.
5. Overlap with the rail thread, now draft PR #208 (branch `claude/project-thread-5ti3si`, also
   into `claude/project-thread-e5n1gt`): stepAir opens with a coyote-pop block (air.coyote) and a
   rail-air block (air.rail), rail capture uses railCatchAt, the landing publishes state.railLine
   before the normal grade. AirState gains quickRail, rail, coyote; TrickEvent gains slipped;
   SkiState gains railLine, spinDir, spinHeld, spinIdle. stepGround zeroes steering while crouched
   within 4 m of a lined-up rail start and passes the pop vector to beginRailAir; stepSkier calls
   trackRailWindup every step with steer, jump and released. The legs input must feed the rail
   wind-up the same values. Whichever lands second merges those spots (the rail thread offered to
   do it if theirs goes second).

## Research used

Falda-Buscaiot et al. 2017 (PMC5417654): outside foot about 0.68 body weight against 0.40 inside;
turn phases 21/33/32/14%; forefoot early, heel late. Nachbauer and Rauch 1992 on turn phases.
Komissarov's carving model (arXiv 1812.02539). EA Skate's flick controls for the pop. Freestyle
butter technique write-ups for presses and butters.
