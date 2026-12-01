# Two-stick skis (experimental)

An opt-in controller mode for skiers where each stick is one ski (Stu, 2026-12-01). Settings >
Two-stick skis: Off (default) / On (experimental). Controller and skis only: keys, touch and the
snowboard are unchanged, and with it off nothing in the game changes. Animation is minimal on
purpose; this pass is about how the controls feel. Not played by a human yet.

## What real skiing says

- The outside foot carries about 0.68 of body weight against 0.40 inside through a turn, and the
  turn splits into initiation, steering in, steering out and completion at roughly 21/33/32/14%.
  Pressure sits on the forefoot early and moves to the heel late (Falda-Buscaiot et al. 2017,
  PMC5417654; Nachbauer and Rauch 1992 on turn phases).
- A carving ski turns on its sidecut and edge angle; grip runs out when the edge cannot supply
  the centripetal force (Komissarov's carving model, arXiv 1812.02539).
- Butters and presses come from freestyle technique write-ups: weight right over the tips or
  tails with flat skis, swivelling round the pressed end. The pop is borrowed from EA Skate's
  flick: load one way, flick through to the other.

## Two styles

Stu's first play (2026-12-01): one stick per ski is "kind of cool" but not there yet, and it is
hard to jump and choose a direction. So there are now two styles under Settings > Two-stick
style, on the same ski model, to compare:

- **Steer + body** (the default style). The left stick steers as it always has. The right stick
  is your weight: lean it into the turn to tighten and grip, out of the turn to skid and scrub,
  up and down for tips and tails (presses, and butters with the left stick). The right stick
  alone flicks the pop (down then up is an ollie), so the left stick is free to pick the way
  round: hold it over while you crouch for a hop 180 or a wound-up spin. In the air the left
  stick spins and flips and the right stick poses the legs (left Iron Cross, right Spread Eagle,
  down Daffy). Left stick up tucks.
- **One stick per ski**, the table below.

Tuck is on X / Square in both styles (Stu, 2026-12-01), so both sticks up is always a nose press.

Under the hood the body style is turned into the same two-ski input (`player/twoStick.ts`
`BODY`): a lean into the turn reads as the outside ski ahead, a lean out as a stem, plus its own
extra strength (`LEGS.leanTighten`, `leanGrip`, `leanSlip`, `leanScrub`). A full lean in gives
about 1.56 times the turn rate and 1.27 times the grip; a full lean out about 0.64 times the grip
and 2 m/s² of scrub.

## Mapping (one stick per ski)

| Sticks | On the snow |
| --- | --- |
| Both sideways together | Turn, exactly like one stick (unit tested, bit for bit) |
| Up or down in a turn | Weight on the tips or the tails. Tips at the top of the turn bite (more grip, tighter); tips at the bottom wash the tails out. Tails as the edge comes off give a little speed out of the turn; tails early and the turn runs wide |
| Outside ski ahead (outside stick up, inside down) | Tighter and grippier. The other way round opens the turn and slips |
| Outside stick further over (stem) | Skids and scrubs speed |
| Both tips in | Wedge: slows like a snowplough, stops on a green, cannot hold a blue |
| Tips apart, or the inside stick further over | Loses grip |
| One up, one down, going straight | Pivots the skis on the spot |
| Both up | Nose press (below about 40 km/h) |
| Both down | Tail press |
| X / Square | Tuck (skates or poles when slow) |
| Hold a press near straight, then sideways | Butter: the skis swivel round the pressed end, through switch |
| Let go of a butter | The skis swivel on into line (forward or switch), so it never stops dead across the hill |
| Both down, then flick up | Ollie. Up then down is a nollie. A / Cross still pops. Easing back or letting go just stands up |
| A diagonal flick | Throws a spin that way (a hop 180 off the flat) |
| Flick out of a butter | Carries the swivel into the air and keeps the name (Nose Butter 540) |

In the air the sticks together spin and flip as before, with momentum (let go and the spin keeps
going). Sticks apart pose the legs: tips in an Iron Cross, tips out a Spread Eagle, one up and one
down a Daffy, scored like grabs. Triggers still grab and RB still brakes.

Presses score by time (Nose Press, Tail Press) and butters by how far round they went (Nose
Butter 180 to 540). The readout bottom left (`ui/legsHud.ts`) draws both skis from above with the
lit edge, a weight dot, a gold tick for where the weight works best in this part of the turn, one
word for what the sticks are doing and the grip and turn rate against the sticks held together.

## Knobs

- `src/sim/legs.ts` `LEGS`: turn timing (`turnFrom`, `turnFull`), fore and aft by turn phase
  (`biteGrip`, `tipBite`, `tailWash`, `tailRun`, `rebound*`), twist (`twistTighten`, `twistGrip`,
  `twistOpen`, `twistCounterLoss`, `pivotRate`), stem, wedge and splay, presses (`pressLevel` 0.55,
  `pressMinSpeed`, `pressMaxSpeed` 11 m/s, `pressSlopeDeg` 5), butters (`butterArm`,
  `butterMaxSpeed` 10 m/s, `butterRate` 4.2 rad/s, `butterGrip`, `butterDrag`, `butterCarry`,
  `carryTime`, `carryHop`, `butterMaxDeg`), the settle after a butter (`settleFromDeg` 8,
  `settleBackDeg` 30, `settleRate` 4.2 rad/s), scoring, poses (`poseLevel`, `poseMinTime`,
  `posePoints`) and `spinMomentum`.
- `src/player/twoStick.ts` `BODY` (steer + body): `leanFrom`, `turnFrom`, `stem`, `throwHold` 0.2 s,
  `pose`. `FLICK`: `load` (the press level), `reach` 0.4, `window` 0.2 s,
  `rearm`, `hold`, `throwFrom`, `throwFull`.
- Every number is a first guess. `npm run tune` prints the probe tables
  (`tuning/twoStick.test.ts`): linked turns on a blue, hard turns on a black, wedge, butters, long
  butters, pops, butter into a flick, poses off a kicker. `tests/legs.test.ts` and
  `tests/twoStick.test.ts` guard the behaviour. `tuning/two-stick-check.mjs` plays the built game
  with a fake controller.

## Measured

- A 360 butter about holds its speed on a blue (15 degrees: 25 to 24 km/h), slows on a green
  (8 degrees: minus 7 km/h) and gains on a black (22 degrees: plus 5).
- A butter let go a quarter turn across the path used to stop dead on its edges (20 km/h to 2 to
  5) and a flick 0.2 s later crashed. It now swivels on into line and keeps 20 to 33 km/h, and the
  late flick lands a clean Nose Butter 360.
- A wedge stops on a green and cannot hold a blue.

## What to feel for

1. Which style reads better, and whether the lean in steer + body is strong enough to feel
   without making plain left-stick skiing feel weak.
2. Loading a flick crouches for as long as the sticks are held up or down, which includes leaning
   on the tips through a turn.
3. Moving the weight from tips to tails quickly while carving does not pop a nollie (it would
   otherwise read as a flick). Tails to tips in a carve still ollies. Check that neither surprises.
4. Whether the grip and tightening from good timing are big enough to feel, and small enough that
   sloppy sticks still ski.
5. The butter settle: letting go should feel like finishing the butter, not like the game taking
   over.

## Shared code

The rail work ("Improve rail exits and switch-ups") touches the same air code: spin momentum,
poses, `finishAir` naming, `trickName` and `trickPoints`, `AirState` fields, `TrickEvent` kind
`'snow'`, `SkiInput.legs` and `noPop`. Land this after it and merge with care.
