/**
 * Contact sheets of the rider through linked turns, from in front, in the built game: for judging the
 * arms, hands and poles. Two stick patterns: `clean` (sideways only) and `thumb` (a real thumb, which
 * drifts down and up as it goes side to side).
 *   npm run build && node tuning/arms-frames.mjs dist <out folder> [skis|board] [regular]
 */
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const dist = resolve(process.argv[2])
const out = resolve(process.argv[3])
/** 'skis' or 'board': what the rider is on. */
const gear = process.argv[4] === 'board' ? 'board' : 'skis'
mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.wasm': 'application/wasm' }
const server = createServer((req, res) => { const path = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname)); const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path; if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end(); res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) })
await new Promise((d) => server.listen(0, d))
const base = `http://localhost:${server.address().port}/`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 576 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
await page.addInitScript((gear) => {
  localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality: 'low', npcs: false, shadows: 'off', twoStick: !location.search.includes('regular') }))
  if (gear === 'board') localStorage.setItem('skiscrapex.outfit', JSON.stringify({ ...JSON.parse(localStorage.getItem('skiscrapex.outfit') ?? '{}'), model: 'snowboard' }))
  const pad = { id: 'Test pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }
  window.__setPad = (lx, ly, rx, ry, buttons = {}) => {
    pad.axes = [lx, ly, rx, ry]
    pad.buttons = Array.from({ length: 17 }, (_, i) => { const v = buttons[i] ?? 0; return { pressed: v > 0.5, touched: v > 0, value: v } })
    pad.timestamp = performance.now()
  }
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
  window.__frames = (n) => new Promise((done) => { let left = n; const tick = () => (--left <= 0 ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick) })
  window.__rec = []
  const tick = () => {
    const s = window.__game?.skier
    if (s) {
      const hud = document.querySelector('#legs-hud')
      const row = {
        air: !s.grounded,
        pose: s.legs?.pose ?? null,
        prefix: s.air?.prefix ?? '',
        trick: s.trick ? `${s.trick.name} (${s.trick.grade}, ${s.trick.points})` : null,
        word: hud && !hud.hidden ? hud.querySelector('b')?.textContent ?? '' : '(hidden)',
        detail: hud && !hud.hidden ? hud.querySelector('small')?.textContent ?? '' : '',
      }
      const key = JSON.stringify(row)
      const last = window.__rec[window.__rec.length - 1]
      if (!last || last.key !== key) window.__rec.push({ t: +s.time.toFixed(2), key, ...row, kmh: +(s.speed * 3.6).toFixed(1) })
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}, gear)

const pad = (lx, ly, rx, ry, buttons) => page.evaluate(([a, b, c, d, e]) => window.__setPad(a, b, c, d, e), [lx, ly, rx, ry, buttons ?? {}])
const frames = (n) => page.evaluate((k) => window.__frames(k), n)
// A steady game clock: with `window.__slow` set, every drawn frame is one sixtieth of a second of game
// time however long swiftshader took over it, so the sheets step evenly.
await page.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window)
  let real = -1, fake = null
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (!window.__slow) { fake = null; return cb(t) }
    if (t !== real) { real = t; fake = (fake ?? t) + 1000 / 60 }
    cb(fake)
  })
})
/** `regular` as the fifth argument: the regular controls (the arcade feel) instead of steer + body. */
const regular = process.argv[5] === 'regular'
await page.goto(base + '?dev&test' + (regular ? '&regular' : ''))
await page.waitForFunction(() => window.__game?.skier, null, { timeout: 120000 })
await page.waitForTimeout(3000)
await pad(0, 0, 0, 0, { 0: 0.6 }); await frames(3); await pad(0, 0, 0, 0); await frames(5)
const log = { gear, controls: regular ? 'regular' : 'steer + body' }
const turns = async (name, drift) => {
  const res = await page.evaluate(([drift]) => new Promise((done) => {
    window.__slow = true
    const g = window.__game, s = g.skier, slope = g.stage.slope, T = g.three
    const x = slope.spawn?.x ?? 0, z = (slope.spawn?.z ?? 0) + 200
    s.x = x; s.z = z; s.y = slope.sampleTerrain(x, z)?.height ?? s.y
    s.heading = 0; s.vx = 0; s.vy = 0; s.vz = 40 / 3.6; s.speed = 40 / 3.6; s.ridingSwitch = false
    const shots = [], notes = []
    const cam = new T.PerspectiveCamera(30, 16 / 9, 0.1, 500)
    let n = 0, tucks = 0
    const tick = () => {
      n++
      // Linked turns, 1.6 s each way, eased; the thumb pattern pulls down as it goes over and up through the middle.
      const phase = (n / 96) * Math.PI
      const lx = Math.sin(phase) * 0.85
      const ly = drift ? Math.abs(Math.sin(phase)) * drift - 0.1 * Math.sign(drift) : 0
      window.__setPad(lx, ly, 0, 0)
      if (s.tuck) tucks++
      if (n > 60 && n % 6 === 0) {
        const v = Math.hypot(s.vx, s.vz) || 1
        const fx = s.vx / v, fz = s.vz / v
        cam.position.set(s.x + fx * 5.5 + fz * 1.5, s.y + 1.6, s.z + fz * 5.5 - fx * 1.5)
        cam.lookAt(s.x, s.y + 0.9, s.z)
        g.renderer.render(g.scene, cam)
        shots.push(g.renderer.domElement.toDataURL('image/jpeg', 0.8)); notes.push(`lx ${lx.toFixed(2)} ly ${ly.toFixed(2)}${s.tuck ? ' TUCK' : ''} ${(s.speed * 3.6).toFixed(0)}`)
      }
      if (shots.length >= 48) return finish()
      requestAnimationFrame(tick)
    }
    const finish = async () => {
      window.__slow = false
      window.__setPad(0, 0, 0, 0)
      const cols = 8, w = 300, h = 169, rows = Math.ceil(shots.length / cols)
      const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * h
      const ctx = c.getContext('2d')
      for (let i = 0; i < shots.length; i++) {
        const img = new Image(); img.src = shots[i]; await img.decode()
        ctx.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h, w, h)
        ctx.fillStyle = '#000'; ctx.font = '13px sans-serif'; ctx.fillText(`${i} ${notes[i]}`, (i % cols) * w + 6, Math.floor(i / cols) * h + 16)
      }
      done({ sheet: c.toDataURL('image/jpeg', 0.85), frames: shots.length, tuckFrames: tucks, of: n, crashed: s.crashed > 0, kmh: +(s.speed * 3.6).toFixed(0) })
    }
    requestAnimationFrame(tick)
  }), [drift])
  writeFileSync(join(out, `${name}.jpg`), Buffer.from(res.sheet.split(',')[1], 'base64'))
  delete res.sheet
  log[name] = res
  await page.evaluate(() => window.__frames(40))
}
await turns('clean', 0)
await turns('thumb', 0.6)
// A thumb that swings well down, or up, as it goes over: on the regular controls that reaches the brake and the tuck.
await turns('down', 0.95)
await turns('up', -0.95)
log.errors = errors
writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 2))
console.log(JSON.stringify(log, null, 2))
await browser.close()
server.close()
