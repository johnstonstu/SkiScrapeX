# Feedback from players and testers

Friends and other testers can tell us what they think from inside the game, with no GitHub account. Agents testing the game use the same questions and the same report shape, so human and agent feedback can be read side by side.

## For players

1. Play: https://johnstonstu.github.io/SkiScrapeX/
2. When something is worth saying, stop where it happened and press **N** (or open **Pause** and choose **Send feedback**; on the title screen it is the last item in the menu). Phones and controllers use the pause menu.
3. Tap an answer to any question that fits, write a line if you like, and press **Send feedback**. Every field is optional. A screenshot of your view is attached unless you untick it.

One report per spot or problem is ideal: the report already knows where you were standing, which run that is, your build and your device, so "the bumps just stop halfway" is enough.

If the form says it could not reach the feedback sheet, nothing is lost: the report waits on your device and goes out with your next one, and the form shows it as text you can copy into a message to Stu.

### What we most want to hear about

The list at the top of the form changes with each test build. For now:

- **Run layout.** Does each run start, bend and finish where you expect? Anywhere you got lost, stuck at a dead end or had to pole?
- **Steepness and width** for the run's colour: too flat, too steep, too narrow, too wide.
- **Moguls and landings.** Fun or punishing?
- **Locals:** anything that does not look or ride like the real Apex.

Then the form asks about the part of the mountain you are on:

| Area | id | What to look at |
| --- | --- | --- |
| Summit and the top of Quickdraw | `summit` | The unload and the first few hundred metres: is it obvious where each run drops in? |
| The bowl (Golden Eagle to Sweet Sue) | `bowl` | Getting into the bowl from the chair without poling; do the lines match the trail map order? |
| Front-side steeps and moguls | `steeps` | Gunbarrel, Chute, Sunbowl and the other blacks: pitch, moguls, linking turns |
| Groomers and cruisers | `cruisers` | Carving, width, rolls and flats, long traverses keeping you moving |
| Terrain parks and the freestyle area | `freestyle` | Jump sizes, speed into features, landings, rails, how hard tricks are to land |
| Village, beginner runs and the Magic Carpet | `village` | Getting back to the village, flat spots, the tutorial |
| Riding a lift | `lifts` | Ride length, the unload and the first turn after it |

Runs not named in an area fall back by grade: blacks to `steeps`, the rest to `cruisers`. A tester can also pick another area in the form to talk about somewhere they are not standing.

## For developers: where it all lives

| Piece | File |
| --- | --- |
| Current asks, areas, which runs belong where, the questions | `game/src/app/feedbackFocus.ts` (edit this for each test build) |
| Report shape, text copy, sending, outbox | `game/src/app/feedback.ts` |
| Where reports go | `game/src/app/feedbackConfig.ts` (or `VITE_FEEDBACK_URL` at build time) |
| The form | `game/src/ui/feedbackPanel.ts`, `game/src/ui/feedback.css` |
| The receiving script | `tools/feedback/Code.gs` |
| Tests | `game/tests/feedback.test.ts` (with the data branch present it also checks every place name in the areas exists on the mountain) |

### How sending works

The game POSTs one JSON report as `text/plain` (no CORS preflight) to a Google Apps Script web app bound to a Google Sheet. The response is opaque, so a request that goes out counts as sent. When the request fails (offline, no URL set, or the page is inside a sandboxed frame such as the private preview artifact, which is what broke the parked playtest recorder), the report is kept in `localStorage` (`skiscrapex.feedbackOutbox`, last 10, screenshots dropped) and retried with the next report, and the form shows the text with Copy and Save buttons. The text is also selectable for a manual copy when the clipboard is blocked.

Each row in the sheet has: time received, build, where, area, the note, the answers, the tester's name if given, mode (free ski, park, event), skis or snowboard, input (keys, pad, touch), device, graphics level, a **spot link** (`?at=x,z,heading` on the live site, which drops you exactly where they stood), a link to the screenshot in Drive, the page address and the report id.

### Setting up the sheet (once, about 5 minutes)

1. In Google Drive, make a new Google Sheet, for example "SkiScrapex feedback".
2. In the sheet: **Extensions > Apps Script**. Delete what is there, paste in all of `tools/feedback/Code.gs`, and save.
3. **Deploy > New deployment**, type **Web app**. Execute as **Me**, Who has access **Anyone**. Deploy, and allow the permissions Google asks for (the script writes to this sheet and saves screenshots to one Drive folder).
4. Copy the **Web app URL** (it ends in `/exec`) and send it to Claude, who puts it in `game/src/app/feedbackConfig.ts`.
5. Open the URL in a browser once: it should say "SkiScrapex feedback endpoint is running".

After changing the script, use **Deploy > Manage deployments > Edit > New version** so the same URL keeps working.

### Cost and privacy

- **Cost:** free. Apps Script and Sheets quotas on a personal Google account are far beyond a few friends' reports; the script stops at 120 reports an hour.
- **What is collected:** only what is in the report above. No account, no cookies, no tracking; the name field is optional and remembered only on the tester's device. The user-agent string is trimmed to 160 characters. Screenshots are of the game view only and can be unticked.
- **Who can see it:** only the sheet's owner and whoever they share it with. The web app URL is public by design (it is in the game's code), so anyone could post junk rows; the script ignores anything that is not a SkiScrapex report, caps every field, neutralises spreadsheet formulas and rate-limits.

## For agent testers

An agent (or a script) can file feedback the same way: build a report with `newReport()` from `game/src/app/feedback.ts`, or POST the same JSON to the sheet URL. Use the area ids and question ids from `feedbackFocus.ts` as keys in `answers` (area questions are `<area>.<question>`, for example `steeps.moguls`), set `name` to the agent and model, and put the evidence in `text`: what happened, the spot (`?at=x,z,heading`), and a frame or clip that shows it. Keep to one finding per report, and say plainly when something is a guess rather than seen.
