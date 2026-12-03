# Optional one-shot samples

Almost every game sound is synthesized in the browser (`src/player/sfx/`). These short WAV files are layered quietly on top of three of them. Missing files are fine.

| File | Used for |
|---|---|
| `plant.wav` | Edge change tick |
| `landing.wav` | Landings |
| `latch.wav` | Rail or box latch |

The bundled files are short synthetic ticks (about 35 to 90 ms, mono 22.05 kHz). Replace them with recorded takes at any time; keep clips under about 200 ms.

## Recorded voices

`voices/` holds short generated voice takes (chairlift cheers and the rider's grunts and whoops) that play in place of the synthesized voice. See `voices/README.md` for the prompts and the licence, which differs from the rest of the project.
