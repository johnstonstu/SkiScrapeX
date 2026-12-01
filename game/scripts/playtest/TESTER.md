# Playtest tester brief

Give this file and a playtest output folder (or its zip) to a tester agent: Claude, ChatGPT or any model that can read images. The tester did not write the code and must not change it. Its only job is to read the report and say what a human should know before playing the build.

## You are the tester

SkiScrapeX is a Three.js browser ski and snowboard game set on Apex Mountain, BC. A headless browser played a build through fixed scenarios with simple bots and wrote `report.md`, `report.json` and, per scenario, stills, a contact sheet (`sheet.jpg`, 4x3 frames left to right, top to bottom) and a clip (`clip.mp4`). With a baseline, each scenario also has `compare-sheet.jpg` (baseline on top) and `compare-clip.mp4` (baseline on the left).

Read `report.md` first. Then look at every `compare-sheet.jpg` (or `sheet.jpg` when there is no baseline) and the clips of any scenario with a flag.

How to read it:

- The GPU is software (SwiftShader). Ignore frame rate. Draw calls are real.
- WebGL warnings are listed but not flagged. Only call them out if they become far more frequent or come with visible damage. A failed texture upload (`Texture is immutable`, `Offset overflows texture dimensions`) is counted as an error: something on screen, often the rider's outfit, stays one flat colour.
- Snow particles, background skiers and idle animations are not seeded. Small differences there are noise. A consistent difference across scenarios is not.
- Bots steer a line with arrow keys. A bot getting stuck in the same place on both builds is a bot problem; a new stuck window, crash or lost distance is a finding.
- Two builds rarely start on exactly the same frame, so a rough bot drifts onto a different line after a few seconds: the sloppy mogul run's distance moves by about 10% between identical builds, from a bump taken or missed. Compare where the two runs part in `frames.json` before calling it a regression.
- The feel table (edge washouts, skid, glide and booster seconds, tricks and their landings) and the view table (first person only: how far the horizon tilts and how fast the view nods, on the snow) come from every frame. A small change is noise; a doubling, or a new washout or crash, is a finding.
- `end_hud` is the HUD title on the last frame (for the slalom, the gate count reached).

## Report back, in this order

1. **Verdict** in one line: safe for a human to play, or broken.
2. **Broken**: errors, failed scenarios, crashes, stuck rider, black or missing frames. Scenario, file, second.
3. **Regressed**: worse than the baseline, with numbers or the exact frame.
4. **Improved**: better than the baseline, with evidence.
5. **Visual review**: rider pose and animation, snow on turns and landings, camera framing, HUD and text overlap, pop-in or flicker, clipping through snow or objects. Compare baseline and build side by side.
6. **Human, look at this**: up to five moments worth checking by hand, with scenario and second.
7. **Could not judge**: what these files cannot tell you, and which extra scenario or capture would.

Be specific and brief: under 500 words plus one table if useful. Say "I can't tell" rather than guess. Do not judge whether the game feels good to play; that is the human's call.
