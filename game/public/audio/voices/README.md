# Recorded voice takes

Short voices that stand in for the synthesized ones in `src/player/sfx/voice.ts`: the shouts, group cheers and mitten claps from the chairlift (`crowd-*`) and the rider's own sounds (`rider-*`). `src/player/sfx/takes.ts` lists which files fill which slot. They load after the first gesture; if a file is missing the synthesized voice plays instead.

## Where they came from

All 41 files were generated on 2026-12-02 with ElevenLabs sound effects (model `eleven_text_to_sound_v3`) on a paid Creator plan, four takes per prompt, then picked (first by measurement, then by Stu's ear on 2026-12-02), cut to one event, levelled to about -13 dBFS RMS with peaks under 0.9 and saved as mono 44.1 kHz MP3 at 64 kbps (about 509 KB in total). Nothing was recorded from a real person and no voice was cloned.

## Licence

ElevenLabs' paid plans include a commercial licence for generated output, and that licence carries on after the subscription ends. Sound effects may be used inside a product such as this game, but may not be handed out on their own or as a sound library, so these files are **not** covered by the project's MIT licence: do not lift them out of the game for reuse. No credit is required on a paid plan; one is given in `THIRD_PARTY_NOTICES.md` anyway. This is a plain reading of the terms on 2026-12-02, not legal advice.

## Files and prompts

| File | Length | Prompt |
|---|---|---|
| `crowd-claps-1.mp3` | 2.61 s | Two people clapping with thick ski mittens on, muffled soft thuds, a few seconds, outdoors, no voices |
| `crowd-claps-2.mp3` | 2.56 s | Two people clapping with thick ski mittens on, muffled soft thuds, a few seconds, outdoors, no voices |
| `crowd-group-1.mp3` | 3.42 s | Three friends cheering and whooping briefly outdoors in open air, short burst of excitement, no music |
| `crowd-group-2.mp3` | 3.41 s | Three friends cheering and whooping briefly outdoors in open air, short burst of excitement, no music |
| `crowd-group-3.mp3` | 2.69 s | Three friends cheering and whooping briefly outdoors in open air, short burst of excitement, no music |
| `crowd-group-4.mp3` | 3.63 s | Three friends cheering and whooping briefly outdoors in open air, short burst of excitement, no music |
| `crowd-ooh-1.mp3` | 2.19 s | Two or three people wincing "ohhh!" together in sympathy after watching a fall, outdoors, short, no music |
| `crowd-ooh-2.mp3` | 2.14 s | Two or three people wincing "ohhh!" together in sympathy after watching a fall, outdoors, short, no music |
| `crowd-ooh-3.mp3` | 2.17 s | Two or three people wincing "ohhh!" together in sympathy after watching a fall, outdoors, short, no music |
| `crowd-ooh-4.mp3` | 1.98 s | Two or three people wincing "ohhh!" together in sympathy after watching a fall, outdoors, short, no music |
| `crowd-whistle-1.mp3` | 0.58 s | Loud two-finger whistle outdoors, one short rising blast, dry |
| `crowd-whistle-2.mp3` | 0.82 s | Loud two-finger whistle outdoors, one short rising blast, dry |
| `crowd-whistle-3.mp3` | 0.93 s | Loud two-finger whistle outdoors, one short rising blast, dry |
| `crowd-whistle-4.mp3` | 0.73 s | Loud two-finger whistle outdoors, one short rising blast, dry |
| `crowd-woo-1.mp3` | 1.37 s | One woman shouting a happy high "woo!" cheer outdoors, single short whoop, dry, no music |
| `crowd-woo-2.mp3` | 1.60 s | One woman shouting a happy high "woo!" cheer outdoors, single short whoop, dry, no music |
| `crowd-woo-3.mp3` | 1.63 s | One woman shouting a happy high "woo!" cheer outdoors, single short whoop, dry, no music |
| `crowd-woohoo-1.mp3` | 0.88 s | One man shouting an excited "woohoo!" outdoors on a ski hill, single short cheer, dry, no music |
| `crowd-woohoo-3.mp3` | 0.72 s | One man shouting an excited "woohoo!" outdoors on a ski hill, single short cheer, dry, no music |
| `crowd-yeww-1.mp3` | 2.33 s | One man yelling a long stoked surfer "yeeew!" outdoors, single shout falling in pitch, dry, no music |
| `crowd-yeww-3.mp3` | 2.33 s | One man yelling a long stoked surfer "yeeew!" outdoors, single shout falling in pitch, dry, no music |
| `crowd-yeww-4.mp3` | 2.72 s | One man yelling a long stoked surfer "yeeew!" outdoors, single shout falling in pitch, dry, no music |
| `rider-groan-1.mp3` | 1.41 s | Man's low pained groan "ohhh" after a hard fall, close-mic, dry, one groan |
| `rider-groan-2.mp3` | 1.87 s | Man's low pained groan "ohhh" after a hard fall, close-mic, dry, one groan |
| `rider-groan-3.mp3` | 1.65 s | Man's low pained groan "ohhh" after a hard fall, close-mic, dry, one groan |
| `rider-laugh-1.mp3` | 1.26 s | Man's short breathless happy laugh, close-mic, dry |
| `rider-laugh-2.mp3` | 1.09 s | Man's short breathless happy laugh, close-mic, dry |
| `rider-laugh-3.mp3` | 1.73 s | Man's short breathless happy laugh, close-mic, dry |
| `rider-oof-2.mp3` | 0.49 s | Man's short "oof" grunt as he hits the ground and the wind is knocked out of him, close-mic, dry |
| `rider-oof-3.mp3` | 0.58 s | Man's short "oof" grunt as he hits the ground and the wind is knocked out of him, close-mic, dry |
| `rider-oof-4.mp3` | 1.70 s | Man's short "oof" grunt as he hits the ground and the wind is knocked out of him, close-mic, dry |
| `rider-ugh-1.mp3` | 0.62 s | Man's single short effort grunt absorbing a heavy landing, close-mic, dry |
| `rider-ugh-2.mp3` | 0.69 s | Man's single short effort grunt absorbing a heavy landing, close-mic, dry |
| `rider-ugh-3.mp3` | 0.36 s | Man's single short effort grunt absorbing a heavy landing, close-mic, dry |
| `rider-ugh-4.mp3` | 0.44 s | Man's single short effort grunt absorbing a heavy landing, close-mic, dry |
| `rider-whoa-1.mp3` | 0.78 s | Man blurting a startled "whoa!" as he nearly loses his balance, close-mic, dry, short |
| `rider-whoa-2.mp3` | 0.94 s | Man blurting a startled "whoa!" as he nearly loses his balance, close-mic, dry, short |
| `rider-whoa-3.mp3` | 0.66 s | Man blurting a startled "whoa!" as he nearly loses his balance, close-mic, dry, short |
| `rider-woohoo-1.mp3` | 0.99 s | One man shouting an excited "woohoo!" outdoors on a ski hill, single short cheer, dry, no music |
| `rider-yeah-1.mp3` | 0.98 s | Man shouting one triumphant "yeah!" outdoors, close-mic, dry, short |
| `rider-yeah-2.mp3` | 0.74 s | Man shouting one triumphant "yeah!" outdoors, close-mic, dry, short |
