/**
 * Credits and privacy page (Settings > Credits and privacy). Release
 * criteria 5 and 7 in docs/roadmap.md. Keep it in step with
 * game/THIRD_PARTY_NOTICES.md and public/audio/music/README.md.
 */

const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`

const REPO = 'https://github.com/johnstonstu/SkiScrapeX'

export function aboutHtml(): string {
  const group = (title: string, body: string) => `<section class="about-group"><h3 class="settings-section">${title}</h3>${body}</section>`
  const list = (items: string[]) => `<ul class="about-list">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
  return (
    '<div class="about">' +
    group('Playtest', list([link('./playtest.html', 'Check controls, save Apex offline or give feedback')])) +
    group(
      'The mountain',
      list([
        `Elevation and tree canopy: LidarBC, Province of British Columbia, under the ${link('https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc', 'Open Government Licence – British Columbia')}.`,
        `Far horizon: Natural Resources Canada, MRDEM, under the ${link('https://open.canada.ca/en/open-government-licence-canada', 'Open Government Licence – Canada')}.`,
        `Runs, lifts, roads and buildings: © ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}, available under the Open Database Licence (ODbL).`,
        'A fan-made game. Not made by, affiliated with or endorsed by Apex Mountain Resort. Run names follow the public trail map; shapes are approximate.',
      ]),
    ) +
    group(
      'Art',
      list([
        'Jacket prints and the close-up rock texture were generated with OpenAI image generation (through Codex), then made tileable and edited for the game. Prompts are kept in the repository under tools/assets/prompts/.',
      ]),
    ) +
    group(
      'Code',
      list([
        `${link('https://threejs.org', 'three.js')}, MIT License, © 2010-2025 three.js authors.`,
        `${link('https://github.com/zeux/meshoptimizer', 'meshoptimizer')} decoder, MIT License, © 2016-2025 Arseny Kapoulkine.`,
        `Carving physics ported from ${link('https://github.com/clarajzt/ski-coach', 'ski-coach')} by clarajzt, MIT License.`,
        `SkiScrapex itself is MIT licensed. Full notices: ${link(`${REPO}/blob/main/game/THIRD_PARTY_NOTICES.md`, 'THIRD_PARTY_NOTICES.md')}.`,
      ]),
    ) +
    group(
      'Music and sound',
      list([
        'Sound effects and the reactive music are synthesised in the browser as you ski.',
        'First Chair, Cold Smoke and the Chair 9 FM radio songs were generated for this game (ElevenLabs Music through Higgsfield). The artists on the radio are made up.',
        `"Black Diamond" and "Funked Up" by Joth, "Happy Synths" by 3xBlast: CC0, from ${link('https://opengameart.org', 'OpenGameArt')}.`,
      ]),
    ) +
    group(
      'People',
      list([
        `Built in the open on ${link(REPO, 'GitHub')}.`,
        'Thanks to everyone who played test builds and sent notes.',
      ]),
    ) +
    group(
      'Privacy',
      list([
        'No accounts, ads, cookies or analytics. The game does not track you.',
        'Your settings, rider, medals, best times and progress are saved in this browser only (local storage). They never leave your device. Clearing site data for this page removes them.',
        'Everything the game loads (the mountain, models, music) comes from the same site as the game. The site is hosted on GitHub Pages; GitHub may keep standard server logs, see the ' +
          link('https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement', 'GitHub privacy statement') +
          '.',
        'If a feature ever sends anything (feedback, scores), it will say so here and only send when you ask it to.',
      ]),
    ) +
    '</div>'
  )
}
