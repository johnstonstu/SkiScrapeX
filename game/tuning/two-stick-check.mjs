/**
 * Headless check of steer + body controls in the built game with a fake standard controller:
 * a carve, a lean in and out, the tuck, a press, a butter, a nollie flicked out of the butter,
 * a hop 180, an ollie with a leg pose in the air, then the pause guide and the settings chip.
 * Swiftshader runs at a few frames a second, so steps wait on the game's state, not on frames.
 * A page-side recorder logs every change of ground/air, pose, trick and readout word.
 *   npm run build && node tuning/two-stick-check.mjs dist <out folder> [skis|board]
 * (Needs playwright resolvable; in a cloud session put a node_modules link to /opt/node-tools/node_modules beside it.)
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
  localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality: 'low', npcs: false, shadows: 'off', twoStick: true }))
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
const log = { gear }
const pad = (lx, ly, rx, ry, buttons) => page.evaluate(([a, b, c, d, e]) => window.__setPad(a, b, c, d, e), [lx, ly, rx, ry, buttons ?? {}])
/** Centre the sticks for one frame, then throw both to `ly` (pad y, + down), all in the page so no round trip stretches the flick. */
const flick = (ly) => page.evaluate((y) => new Promise((done) => { window.__setPad(0, 0, 0, 0); requestAnimationFrame(() => { window.__setPad(0, y, 0, y); requestAnimationFrame(done) }) }), ly)
/** Steer + body: the right stick alone flicks to `ry`, the left stick held at `lx`. */
const flickBody = (lx, ry) => page.evaluate(([x, y]) => new Promise((done) => { window.__setPad(x, 0, 0, 0); requestAnimationFrame(() => { window.__setPad(x, 0, 0, y); requestAnimationFrame(done) }) }), [lx, ry])
const frames = (n) => page.evaluate((k) => window.__frames(k), n)
/** Wait this much game time (the sim runs slower than real time here). */
const gameWait = async (seconds) => {
  const start = await page.evaluate(() => window.__game.skier.time)
  await page.waitForFunction((end) => window.__game.skier.time >= end, start + seconds, { timeout: 120000, polling: 'raf' })
}
const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout, polling: 'raf' }).then(() => true, () => false)
const state = () => page.evaluate(() => {
  const s = window.__game.skier
  const hud = document.querySelector('#legs-hud')
  return {
    t: +s.time.toFixed(2), kmh: +(s.speed * 3.6).toFixed(1), grounded: s.grounded, switch: s.ridingSwitch, heading: +(s.heading * 57.3).toFixed(0),
    tuck: s.tuck, legs: s.legs && { press: s.legs.press, manual: s.legs.manual, balance: +s.legs.balance.toFixed(2), slash: +s.legs.slash.toFixed(2), buttering: s.legs.buttering, butterDeg: +(s.legs.butter * 57.3).toFixed(0), pose: s.legs.pose, grip: +s.legs.grip.toFixed(2), yaw: +s.legs.yaw.toFixed(2) },
    air: s.air && { spinDeg: +(s.air.spin * 57.3).toFixed(0), prefix: s.air.prefix ?? '' },
    trick: s.trick && `${s.trick.name} (${s.trick.grade}, ${s.trick.points})`,
    hud: hud && { hidden: hud.hidden, state: hud.dataset.state, word: hud.querySelector('b')?.textContent, detail: hud.querySelector('small')?.textContent },
  }
})
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })
// The rider from the side (the game camera sits behind, where a shift along the board cannot be seen):
// one frame drawn with a camera 4 m off the rider's toe side, read straight back off the canvas.
const sideShot = async (name) => {
  const url = await page.evaluate(() => {
    const g = window.__game
    const s = g.skier
    const T = g.three
    const v = Math.hypot(s.vx, s.vz) || 1
    const fx = s.vx / v, fz = s.vz / v
    const cam = new T.PerspectiveCamera(32, g.renderer.domElement.width / g.renderer.domElement.height, 0.1, 500)
    cam.position.set(s.x + fz * 4.2, s.y + 1.1, s.z - fx * 4.2)
    cam.lookAt(s.x, s.y + 0.8, s.z)
    g.renderer.render(g.scene, cam)
    return g.renderer.domElement.toDataURL('image/png')
  })
  writeFileSync(join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'))
}
/** Back up the hill and set a speed, pointing down the fall line (the test slope runs +z). */
const place = (kmh) => page.evaluate((v) => {
  const s = window.__game.skier
  const slope = window.__game.stage.slope
  const x = slope.spawn?.x ?? 0, z = (slope.spawn?.z ?? 0) + 200
  s.x = x; s.z = z; s.y = slope.sampleTerrain(x, z)?.height ?? s.y
  s.heading = 0; s.vx = 0; s.vy = 0; s.vz = v / 3.6; s.speed = v / 3.6; s.ridingSwitch = false
}, kmh)

await page.goto(base + '?dev&test')
await page.waitForFunction(() => window.__game?.skier, null, { timeout: 120000 })
await page.waitForTimeout(3000)
// Wake the controller (any input marks it in use).
await pad(0, 0, 0, 0, { 0: 0.6 }); await frames(3); await pad(0, 0, 0, 0); await frames(5)
log.fps = await page.evaluate(async () => { const t0 = performance.now(); await window.__frames(10); return +(10000 / (performance.now() - t0)).toFixed(1) })
log.start = await state()
await shot('01-start')

{
  // Left stick steers; right stick leans into the turn, then out of it.
  await place(45)
  await pad(0.8, 0, 0, 0); await gameWait(0.6)
  log.carve = await state(); await shot('02-carve'); await sideShot('02-carve-side')
  await pad(0.8, 0, 0.9, 0); await gameWait(0.6)
  log.leanIn = await state(); await shot('03-lean-in')
  await place(45)
  await pad(0.8, 0, -0.9, 0); await gameWait(0.8)
  log.leanOut = await state(); await shot('04-lean-out')
  // Tuck: left stick up, then the X button alone.
  await place(60)
  await pad(0, -0.95, 0, 0); await gameWait(0.8)
  log.tuckStick = await state()
  await pad(0, 0, 0, 0, { 2: 1 }); await gameWait(0.8)
  log.tuckButton = await state()
  await pad(0, 0, 0, 0); await gameWait(0.3)
  // Snowboard: a tail manual at speed, the right stick held partway back (no crouch).
  {
    await place(60)
    await pad(0, 0, 0, 0.55); await gameWait(0.4)
    await shot('05-manual'); await sideShot('05-manual-side'); await gameWait(0.6)
    log.manual = await state(); log.manualCrouch = await page.evaluate(() => window.__game.skier.popCharge ?? null)
    await pad(0, 0, 0, 0); await gameWait(0.5)
    log.afterManual = await state()
    // Held too far over: it slashes out, scrubs speed and rides on.
    await place(60)
    await pad(0, 0, 0, 0.79); log.slashed = await until(() => window.__game.skier.legs?.slash > 0, null, 8000)
    await gameWait(0.3); log.slash = await state(); await shot('05-slash')
    await pad(0, 0, 0, 0); await gameWait(1.2)
    log.afterSlash = await state()
    // A butter out of a manual at speed: left stick right over swivels the board on its tail.
    await place(60)
    await pad(0, 0, 0, 0.55); await gameWait(0.5)
    await pad(1, 0, 0, 0.55); await gameWait(0.45)
    log.manualButter = await state(); await shot('05-manual-butter'); await sideShot('05-manual-butter-side')
    await gameWait(1.0)
    log.manualButterLate = await state()
    await pad(0, 0, 0, 0); await gameWait(1.5)
    log.afterManualButter = await state()
    log.manualButterTrick = await page.evaluate(() => window.__game.skier.trick?.name ?? null)
  }
  // Nose press on the right stick, butter with the left, flick the right stick down out of it.
  await place(20)
  await pad(0, 0, 0, -0.9); await gameWait(0.5)
  log.press = await state(); await shot('05-nose-press')
  await pad(1, 0, 0, -0.9); await gameWait(0.9)
  log.butterOn = await state(); await shot('06-butter')
  await flickBody(0, 0.8)
  log.nollieUp = await until(() => !window.__game.skier.grounded, null, 5000)
  log.nollieAir = await state(); await shot('07-nollie')
  await pad(0, 0, 0, 0)
  log.nollieLanded = await until(() => window.__game.skier.grounded, null, 10000)
  await gameWait(0.6)
  log.afterNollie = await state()
  // Hop 180: crouch on the right stick with the left held left, then flick up.
  await place(30)
  await pad(0, 0, 0, 0); await gameWait(0.3)
  await pad(-0.9, 0, 0, 0.95); await gameWait(0.4)
  log.loaded = await state(); await shot('08-ollie-ready')
  await flickBody(-0.9, -0.8)
  log.hopUp = await until(() => !window.__game.skier.grounded, null, 5000)
  await pad(0, 0, 0, 0)
  await until(() => window.__game.skier.grounded, null, 10000)
  await gameWait(0.6)
  log.afterHop = await state()
  // Backflip out of a thrown spin: crouch with the left stick held over (throws a spin), flick, then
  // the right stick pulled straight back (the flip is the right stick's, the left let go). In the page in one go, with height added on takeoff.
  await place(40)
  await pad(0, 0, 0, 0); await gameWait(0.3)
  await pad(0.7, 0, 0, 0.95); await gameWait(0.4)
  await flickBody(0.7, -0.8)
  log.flip = await page.evaluate(() => new Promise((done) => {
    const s = window.__game.skier
    let n = 0, up = false, spinAtTakeoff = null, best = 0, corked = 0
    const tick = () => {
      n++
      if (!up && !s.grounded && s.air) { up = true; s.vy += 12; spinAtTakeoff = +s.air.spinRate.toFixed(2) }
      if (up && !s.grounded && s.air) { window.__setPad(0, 0, 0, 1); best = Math.max(best, Math.abs(s.air.flip)); corked = Math.max(corked, s.air.corkTime) }
      if (up && s.grounded) { window.__setPad(0, 0, 0, 0); return done({ spinAtTakeoff, flipRad: +best.toFixed(2), corkTime: +corked.toFixed(2), crashed: s.crashed > 0, trick: s.trick?.name ?? null }) }
      if (n > 1500) return done({ timeout: true, up, spinAtTakeoff, flipRad: +best.toFixed(2) })
      requestAnimationFrame(tick)
    }
    tick()
  }))
  // Tucked into the pop (left stick up), and the left stick then pulled back in the air: neither flips.
  await place(40)
  await pad(0, 0, 0, 0); await gameWait(0.3)
  await pad(0, -1, 0, 0.95); await gameWait(0.4)
  await flickBody(0, -0.8)
  log.leftStickNoFlip = await page.evaluate(() => new Promise((done) => {
    const s = window.__game.skier
    let n = 0, up = false, air = 0, best = 0
    const tick = () => {
      n++
      if (!up && !s.grounded && s.air) { up = true; s.vy += 12 }
      if (up && !s.grounded && s.air) { air++; window.__setPad(0, air < 40 ? -1 : 1, 0, 0); best = Math.max(best, Math.abs(s.air.flip)) }
      if (up && s.grounded) { window.__setPad(0, 0, 0, 0); return done({ flipRad: +best.toFixed(2), crashed: s.crashed > 0, trick: s.trick?.name ?? null }) }
      if (n > 1500) return done({ timeout: true, up, flipRad: +best.toFixed(2) })
      requestAnimationFrame(tick)
    }
    tick()
  }))

  await pad(0, 0, 0, 0); await gameWait(1)
  // Straight ollie with a long air, then the right stick left: Iron Cross.
  await place(30)
  await pad(0, 0, 0, 0); await gameWait(0.3)
  await pad(0, 0, 0, 0.95); await gameWait(0.3)
  await flickBody(0, -0.8)
  // In the page, in one go (a round trip per step is slower than the air at a few frames a second):
  // on takeoff add height, let the game see the stick centred sideways in the air (a pose only
  // starts once it has been), then move the right stick left.
  log.ollieUp = await page.evaluate(() => new Promise((done) => {
    const end = performance.now() + 5000
    const tick = () => {
      const s = window.__game.skier
      if (!s.grounded) { s.vy += 6; window.__frames(3).then(() => { window.__setPad(0, 0, -1, 0); done(true) }) } else if (performance.now() > end) done(false); else requestAnimationFrame(tick)
    }
    tick()
  }))
  log.posed = await until(() => window.__game.skier.legs?.pose != null, null, 5000)
  log.cross = await state(); await shot('09-iron-cross')
  await pad(0, 0, 0, 0)
  await until(() => window.__game.skier.grounded, null, 20000)
  await gameWait(0.6)
  log.afterCross = await state()
}

// Pause menu: the Controller page of the guide.
await pad(0, 0, 0, 0, { 9: 1 }); await frames(3); await pad(0, 0, 0, 0); await frames(5)
await page.locator('button[data-guide="pad"]').click().catch(() => {})
await frames(5)
log.guide = await page.evaluate(() => [...document.querySelectorAll('#control-guide h4')].map((h) => h.textContent))
log.guideRows = await page.evaluate(() => [...document.querySelectorAll('#control-guide *')].filter((el) => el.children.length === 0 && /Throw a spin|Pop|Butter/.test(el.textContent ?? '')).map((el) => el.textContent).slice(0, 6))
await shot('10-guide')
// Settings: open from the pause menu, then find the chip row.
await page.evaluate(() => document.querySelector('#btn-settings')?.click())
await until(() => !document.querySelector('#settings')?.hidden, null, 10000)
await frames(3)
log.settingsChip = await page.evaluate(() => {
  const on = [...document.querySelectorAll('#settings button')].find((b) => /On \(experimental\)/.test(b.textContent ?? ''))
  on?.scrollIntoView({ block: 'center' })
  return on ? `${on.textContent} pressed=${on.getAttribute('aria-pressed')} class=${on.className}` : 'not found'
})
await frames(3)
await shot('11-settings')
log.rec = await page.evaluate(() => window.__rec.map(({ key, ...r }) => r))
log.errors = errors
writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 2))
const { rec, ...brief } = log
console.log(JSON.stringify(brief, null, 2))
await browser.close()
server.close()
