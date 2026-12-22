#!/usr/bin/env node
/**
 * HUD overlap check (issue #173). Opens the game at desktop and phone sizes,
 * puts up the busy moments (a coaching tip, a lift ride, a park line with a
 * trick landing on top of the park cue and a tip) and fails when two HUD boxes
 * overlap. Boxes come from `hudBoxes()` in src/ui/hudLayout.ts; a card fading
 * under the trick feed (`.hud-yield`) does not count.
 *
 *   npm run build
 *   node scripts/hud-overlaps.mjs dist [shots-dir]
 *   node scripts/hud-overlaps.mjs http://localhost:5173/ [shots-dir]   # against `npm run dev`
 *
 * Needs Playwright's Chromium and the data branch in public/data. About 2 s of
 * real time per case on a software GPU.
 */
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = await import('playwright-core').catch(() => require('playwright'))

const target = process.argv[2] ?? 'dist'
const shots = process.argv[3]
let base = target
let server
if (!/^https?:/.test(target)) {
  const dist = resolve(target)
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' }
  server = createServer((req, res) => { const path = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname)); const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path; if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end(); res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) })
  await new Promise((done) => server.listen(0, done))
  base = `http://localhost:${server.address().port}/`
}
if (shots) mkdirSync(shots, { recursive: true })

const VIEWS = [
  { name: 'desktop-1280x720', w: 1280, h: 720 },
  { name: 'desktop-1920x1080', w: 1920, h: 1080 },
  { name: 'desktop-760x560', w: 760, h: 560 },
  { name: 'desktop-640x360', w: 640, h: 360 },
  { name: 'desktop-640x360-larger', w: 640, h: 360, textSize: 'larger' },
  { name: 'desktop-1280x720-minimal', w: 1280, h: 720, hud: 'minimal' },
  { name: 'phone-landscape', w: 844, h: 390, touch: true },
  { name: 'phone-portrait', w: 390, h: 844, touch: true },
  { name: 'phone-landscape-full', w: 844, h: 390, touch: true, hud: 'full' },
  { name: 'phone-portrait-full', w: 390, h: 844, touch: true, hud: 'full' },
]
// Start on open snow on Juniper, clear of the summit terminal.
const CASES = { tip: 'at=1536.1,1515.5,154.1', lift: 'ride=quickdraw', park: 'park=claim' }

const browser = await chromium.launch({
  executablePath: process.env.PLAYTEST_CHROMIUM || undefined,
  args: process.env.PLAYTEST_GPU === '1' ? ['--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
let failures = 0
for (const view of VIEWS) {
  for (const [name, query] of Object.entries(CASES)) {
    const context = await browser.newContext({ viewport: { width: view.w, height: view.h }, hasTouch: !!view.touch, isMobile: !!view.touch })
    const page = await context.newPage()
    await page.addInitScript(({ hud, textSize }) => localStorage.setItem('skiscrapex.settings', JSON.stringify({
      quality: 'low', npcs: false, music: false, hud, textSize,
    })), view)
    await page.goto(`${base}?${query}&test${view.touch ? '&touch' : ''}`)
    await page.waitForFunction(() => window.__game?.skier && document.querySelector('#status')?.textContent === '' && !document.querySelector('.title-progress'), null, { timeout: 240000 })
    await page.waitForTimeout(2000)
    await page.evaluate((name) => {
      const g = window.__game
      g.coach.tip(`check-${name}`, 'Steep pitch', 'Finish each turn across the hill to control your speed. A skidded turn brakes; a carved one keeps your speed.')
      if (name === 'park') {
        const trick = document.getElementById('trick')
        trick.innerHTML = '<strong>Backside 540 Indy</strong><span class="trick-detail">Perfect</span><span class="trick-points">+1,250 <span class="trick-combo">x3</span></span>'
        trick.className = 'on perfect'
      }
    }, name)
    await page.waitForTimeout(1500)
    const boxes = await page.evaluate(() => (window.__game.layoutHud(), window.__game.hudBoxes()))
    const hits = []
    if (view.w === 640 && name === 'lift') {
      for (const sel of ['#ride', '#coach']) {
        const box = boxes.find(item => item.sel === sel)?.box
        if (!box || box.t < 0 || box.b > view.h) hits.push(`${sel} outside the window`)
        if (sel === '#ride' && box && box.t < view.h * 0.84) hits.push('lift bar too high for the ski tips')
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      if (a.faded || b.faded) continue
      const x = Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l), y = Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t)
      if (x > 2 && y > 2) hits.push(`${a.sel} over ${b.sel} (${Math.round(x)}x${Math.round(y)} px)`)
    }
    failures += hits.length
    console.log(`${hits.length ? 'FAIL' : 'ok  '} ${view.name} ${name}${hits.length ? ': ' + hits.join('; ') : ''}`)
    if (shots) await page.screenshot({ path: join(shots, `${view.name}-${name}.jpg`), type: 'jpeg', quality: 80 })
    await context.close()
  }
}
await browser.close()
server?.close()
process.exit(failures ? 1 : 0)
