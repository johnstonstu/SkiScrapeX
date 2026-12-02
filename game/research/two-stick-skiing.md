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

## Steer + body: the control route (Stu, 2026-12-01)

Stu played both styles and chose steer + body: one stick per ski was "kind of cool" but hard to
jump and choose a direction with. One stick per ski is no longer offered in the game. Steer +
body is the experimental controller option (Settings > Steer + body controls), for skis and the
snowboard.

| Stick | On the snow | In the air | On a rail |
| --- | --- | --- | --- |
| Left sideways | Steer, exactly as always | Spin (keeps going when centred) | Balance, and the way round for a switch-up |
| Left up / down | Tuck (up) | Tuck (up); with a trigger, which grab | Nothing |
| Right sideways | Lean: into the turn tightens and grips, out of it skids and scrubs | Skis: left Iron Cross, right Spread Eagle | Balance |
| Right up / down | Weight on the tips or tails; partway a manual, right back the crouch | Flips: back a backflip, forward a front flip | Nose or tail press partway; right back the crouch |
| Right down, flick up | Ollie (up then down: nollie). Left stick held through a 0.2 s crouch picks the way round | | Pop off or switch up |

X / Square tucks. A still crouches and pops, the triggers grab and RB brakes.

A full lean in gives about 1.8 times the turn rate and 1.4 times the grip; a full lean out about
0.5 times the grip and 3.5 m/s² of scrub (raised 2026-12-01 after Stu asked for a more dramatic
lean). Knobs: `BODY` in `player/twoStick.ts` (`leanFrom`, `turnFrom`, `stem`, `throwHold`, `pose`)
and `LEGS.leanTighten`, `leanGrip`, `leanSlip`, `leanScrub`. The rider shows it: `BODY_LEAN_ROLL`,
`BODY_LEAN_SPINE` and `BODY_FORE_SHIFT` in `render/rider/skierView.ts`.

Under the hood the right stick is turned into the two-ski input of the model below (a lean in
reads as the outside ski ahead, a lean out as a stem, plus the lean's own strength), so the ski
model is shared. The per-ski reader stays in `player/twoStick.ts` because the model's tests drive
the skis with it.

### Manuals (snowboard first)

Stu, 2026-12-01: holding the right stick partway back should hold a tail press while riding, for
manuals and butters over things, maybe with a balance meter as in skateboarding games. On the
board the right stick's up and down is now three bands: under `BODY.manualFrom` it is weight, from
there to `BODY.manualLoad` it is a manual (nose or tail, any speed, started near straight), and past
that it is the old deep press and, on the tails, the crouch that loads the flick. A manual has a
balance (`LEGS.manual*`, `LegState.balance`): it falls away from the middle, the snow rocks it and
the stick's place in the band holds it. Left alone it lasts about 3.5 s. Falling toward flat ends
the press and scores it; going too far over is a slash (`LEGS.slash*`): unscored, the board swings
across and back throwing snow and about 40% of the speed goes, never a crash (Stu: slipping out
should not cost you at full speed, a big slash that slows you a bunch). The balance shows on a
small curve under the rider's feet, only while the manual is held (Stu found the meter by the pad
too much and is not sure a gauge is needed at all). Skis do not have it yet.

### Still to hammer out

- Snowboard: it has its own shapes now (a lean in sinks the knees and drives the legs over the
  edge, a lean out stands up and opens the shoulders, the hips slide along the board with the
  weight; `BOARD_LEAN_*`, `BOARD_SKID_OPEN`, `BOARD_FORE_SHIFT` in `skierView.ts`), unseen in
  motion. Board air tweaks on the right stick are still to do.
- Rails: the right stick presses and balances; the press and the crouch share its up and down.
- Whether a hop 180 should need the held crouch (0.2 s) or any flick with the left stick over.
- Animation in-betweens: butter and press body shapes, the weight moving through a turn. (The
  hands follow the lean now: inside hand down on a lean in, both up and wide on a lean out.) (Only the tails load crouches now: weight on the tips stays
  standing and a nollie pops from the flick, `LEGS.nollieCharge`.)

## The ski model, as one stick per ski drives it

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
Butter 180 to 540). The readout bottom left (`ui/legsHud.ts`) is one pad from above: the dot is the weight (the right
stick), the lit side is the inside of the turn, the yellow tick is where the weight works best in
this part of the turn, and under it one word and the grip and turn rate the weight gives.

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

1. Whether the lean is now dramatic enough, and plain left-stick skiing still feels complete.
2. Pulling the right stick down crouches for as long as it is held (the ollie load), so a tail
   press is a crouched press. Weight on the tips does not crouch.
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

## Butters out of a manual (2026-12-01)

- Below `LEGS.butterMaxSpeed` a press butters as before. Above it only a manual butters, and only once the turn passes `LEGS.manualButterFrom` (0.7): less than that steers the manual.
- The balance keeps running through the butter, so the gauge and the slash still apply.
- `LEGS.manualSpray`: the plume off the pressed end in a manual (a floor on the shown skid).
- `LEGS.manualAir`: a manual that leaves the snow is kept (`LegState.held`) for 1.5 s. Held again on landing it carries on with its time and half its balance; otherwise it scores as it stood.
- Body: `BUTTER_WIND`, `BUTTER_ARMS_UP`, `BUTTER_ARMS_SWEEP` in `skierView.ts`; lab pose `tail-butter`.

## Flips (2026-12-01)

Stu found flips hard on steer + body. Cause: spin momentum (`LEGS.spinMomentum`) kept any spin going with the stick centred sideways, including one thrown off the lip by steering through the crouch (`BODY.throwHold`), and a spin above `FREESTYLE.corkSpinRate` turns pitch into a cork. Now, in `stepRotation`, momentum coasts only with the stick let go on both axes; pitch with no sideways is a flip (never a cork) and the spin eases off. A cork is the diagonal.

Manuals and butters are on for skis too since 2026-12-01 (`twoStickManuals` is always on in `main.ts`). On skis a manual only starts near straight, so weight fore or aft through a turn is still technique.

Flip in-betweens (2026-12-01, all controls): a flip let go past `FREESTYLE.flipFinishFrom` heads for the next upright on a braking curve (`stepRotation`), so it neither hangs nor overshoots. View: `FLIP_TUCK_*` tuck with the flip rate; `SWITCH_CROUCH` lowers a switch skier. `tuning/landing-frames.mjs dist <out> [skis|board]` makes side-on contact sheets of a hard landing forward and switch and of a backflip, on a steady game clock.

## Two feels (2026-12-01)

Stu: the regular controls should be more gamey, steer + body keeps going the way it is. `sim/feel.ts` holds the two profiles (`FEEL.sim` is the baseline, `FEEL.arcade` scales it); `SkiInput.feel` picks one, and `player/input.ts` sends 'arcade' from the regular controls. Only pop, air and landing differ so far; the snow (grip, turn shape, speed) is shared. Tests and bots that name no feel get the baseline. `tuning/landing-frames.mjs dist <out> skis regular` runs the sheets on the regular controls and logs an ollie's height.

## One meaning per stick (2026-12-02)

Stu: flips on steer + body still not right, "overlapping inputs between the left and the right joystick". What overlapped: the left stick's up and down was the tuck on the snow and the flip in the air (tuck into a flicked pop and you front flipped), and it shared the stick with the spin, so a flip needed the thumb dead straight or it corked; on a rail both sticks pressed, and right stick right back was a tail press and the crouch at once; right stick down in the air was a Daffy.

Now (`player/twoStick.ts`): the left stick is the way you point (steer, spin, balance) and its up is the tuck everywhere; with a trigger its up or down picks the grab (`choose`). The right stick is the body everywhere: weight, manuals, crouch and flick on the snow; flips in the air (`BODY.flip`); presses on a rail in the band under the crouch (`BODY.manualLoad`). In the air the right stick flips only once it has been back toward the middle or pulled through to the other side since takeoff (`flipArmed`), so the ollie's up-flick, a held manual or a lean never flips. Whichever way the right stick is further over wins between flip and pose. A cork is both sticks. The Daffy has no stick now (dropped from steer + body until it has a home). Regular controls are untouched.
