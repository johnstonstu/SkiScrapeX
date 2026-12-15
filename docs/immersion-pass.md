# Immersion pass

Continue on codex/freestyle-lab from e4c674a. The previous playable build is on port 4183. Leave the controller mapping, simulation and park tuning alone. Keep .claude/ and Park-testing-handoff.md out of commits. No publish, push or merge.

## What changed

- Rider weight shifts to the outside ski. The knees flex over bumps and take more of a hard impact. Hip, shoulder, switch and grab poses use independent ski movement and realign before contact.
- Chase framing brings the rider closer at speed, eases lip turns, follows the rail approach and checks for a bank in the sightline. First person blends into and out of landing sight. Reduced motion suppresses speed zoom, landing dip and chatter.
- Each ski throws spray according to its load and direction of slip. Powder drifts with wind. Tracks break for hops and rails. The board has a single track. Audio responds to vertical speed, landing impacts, rail material, speed and balance.
- Instant replay captures up to 16 s of local rider transforms at up to 30 Hz in a circular buffer. No persistent video or audio recording. The live game stays paused. Closing restores the live transforms and camera. Changing stage, restarting, boarding a lift or changing outfit clears the buffer.

## Play the local build

1. [XL gap](http://127.0.0.1:4184/?practice=kickerXL&air=e). Land a grab or a spin. Open Pause > Instant replay before retrying. It starts just before the last trick, or shows the last five seconds if no trick was scored. Reduced motion starts paused.
2. Choose Last trick, change speed from 0.25× to 2× and cycle Follow, Side, Fixed and Orbit. Drag the scene or tap the curved arrows to orbit. Use the timeline to seek. Bumpers or the frame buttons step backward and forward. B or Escape returns to Pause. Confirm Resume continues from the original position.
3. [Claim Jumper](http://127.0.0.1:4184/?park=claim&air=e). Compare a fast cut and a straight approach in chase and first person. Check takeoff framing, landing visibility and whether the new camera feels comfortable.
4. [Rail](http://127.0.0.1:4184/?practice=rail&air=e) and [box](http://127.0.0.1:4184/?practice=box&air=e). Compare the metal scrape with the lower sliding sound. Check where the tracks end and restart.
5. [Prospector](http://127.0.0.1:4184/?park=prospector&air=e). Link features. Look for outside-ski pressure, spray direction, switch stance and the amount of knee compression. Check sound levels against the music.

Replay shows the recorded rider in the current environment. NPCs, weather, tracks, shadows, dropped props, fabric shading and sound are not recorded. Live spray and loose gear are hidden during playback. Fixed camera stays at the chosen spot, so switch views to catch up on long runs.

## Verification

All 1,173 tests across 137 files, type checking, production and test builds passed. The Three.js bundle still triggers the size warning. On the Claim Jumper 20° cut probe, peak Travel camera turn near takeoff fell from about 61°/s to 17°/s. The long rail lane probe kept the rider visible throughout. A simulated pad landed perfect XL 360s with 27 frames of slowdown at 30 fps on desktop and portrait. Both replays passed seek, frame stepping, view selection, speed, controller Back, and live state restoration checks in scripts/playtest/spin-finish.mjs.

Before handoff run focused and full tests, type checking, both builds, virtual pad checks and a replay browser check. Compare the four browser scenarios to the main report in review/game/playtest-out under this session's visualization root. Have an independent tester review the report using game/scripts/playtest/TESTER.md. Start a separate local preview and record results here. Follow AGENTS.md.
