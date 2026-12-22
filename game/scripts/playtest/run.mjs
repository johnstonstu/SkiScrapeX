#!/usr/bin/env node
/**
 * Headless playtest: plays a built game through a fixed set of scenarios and
 * writes one report a person or a tester agent can read.
 *
 *   npm run build
 *   npm run playtest                               # dist -> playtest-out/
 *   npm run playtest -- --out pt-main --label "main 0.9.62"
 *   npm run playtest -- --baseline pt-main        # compare with an earlier run
 *
 * Options:
 *   --dist <dir>       built game to test (default dist)
 *   --out <dir>        output folder (default playtest-out)
 *   --baseline <dir>   an earlier output folder to compare with
 *   --label <text>     name for this build in the report (default: package version)
 *   --only a,b         run only these scenarios
 *   --jobs <n>         scenarios in parallel (default 3)
 *   --fps <n>          virtual frame rate (default 15)
 *   --size WxH         viewport (default 640x360)
 *   --quality <q>      low | medium | high (default low)
 *   --gpu              use the browser's native renderer for scenarios
 *   --matched-start    queue the first gameplay frame after shader preparation (Apex only)
 *   --tail <seconds>   keep recording after each scenario's usual end
 *   --no-clips         keyframe stills only, no per-frame capture (much faster)
 *   --no-smoke         skip the smoke pass (scripts/smoke-modes.mjs)
 *
 * Each scenario runs on a virtual clock: requestAnimationFrame and
 * performance.now are stepped by hand, so a slow software GPU still covers the
 * same game time as a real one. Needs Playwright's Chromium (`playwright` or
 * `playwright-core`) and, for clips and contact sheets, ffmpeg on the PATH.
 * Outputs: report.md, report.json, and per scenario metrics, stills, a contact
 * sheet, a clip and, with --baseline, side-by-side sheets and clips.
 */
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FRAME_FIELDS, classifyConsole, compareScenario, diffSmoke, markdown, summarize, verdict } from './report.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { chromium } = await import('playwright-core').catch(() => require('playwright'))

// ---- options
const argv = process.argv.slice(2)
const opt = (name, fallback) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : fallback }
const flag = (name) => argv.includes('--' + name)
const dist = resolve(opt('dist', 'dist'))
const outDir = resolve(opt('out', 'playtest-out'))
const baselineDir = opt('baseline') ? resolve(opt('baseline')) : null
const fps = Number(opt('fps', 15))
const [width, height] = opt('size', '640x360').split('x').map(Number)
const quality = opt('quality', 'low')
const jobs = Number(opt('jobs', 3))
const clips = !flag('no-clips')
const matchedStart = flag('matched-start')
const tail = Number(opt('tail', 0))
if (!Number.isFinite(tail) || tail < 0) throw new Error('--tail needs a nonnegative number of seconds')
const only = opt('only')?.split(',')
const pkg = JSON.parse(readFileSync(join(here, '../../package.json'), 'utf8'))
const distPkg = join(dist, '../package.json')
const label = opt('label', existsSync(distPkg) ? JSON.parse(readFileSync(distPkg, 'utf8')).version : pkg.version)
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built game in ${dist}. Run npm run build first.`); process.exit(2) }

const all = JSON.parse(readFileSync(join(here, 'scenarios.json'), 'utf8')).scenarios
const scenarios = only ? all.filter((s) => only.includes(s.name)) : all
if (!scenarios.length) { console.error('No scenarios match --only'); process.exit(2) }
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
const baseline = baselineDir && existsSync(join(baselineDir, 'report.json')) ? JSON.parse(readFileSync(join(baselineDir, 'report.json'), 'utf8')) : null
if (baselineDir && !baseline) console.warn(`No report.json in ${baselineDir}; running without a baseline.`)

// ---- static server for the built game
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' }
const server = createServer((req, res) => {
  const path = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path
  if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}/`

// ---- one scenario
async function play(sc) {
  const dir = join(outDir, sc.name)
  const frames = join(dir, 'frames')
  mkdirSync(frames, { recursive: true })
  const args = flag('gpu') ? ['--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  const browser = await chromium.launch({ executablePath: process.env.PLAYTEST_CHROMIUM || undefined, args })
  const lines = []
  let renderer = 'unknown'
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => lines.push({ type: 'pageerror', text: e.message }))
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') lines.push({ type: m.type(), text: m.text() }) })
    page.on('requestfailed', (r) => lines.push({ type: 'requestfailed', text: `${r.failure()?.errorText ?? 'failed'} ${r.url().replace(base, '/')}` }))
    await page.addInitScript(({ fps, quality, storage, matchedStart }) => {
      localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality, npcs: true, music: false }))
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, JSON.stringify(value))
      const raf = window.requestAnimationFrame.bind(window)
      const realNow = performance.now.bind(performance)
      let t = 0, virt = false, start = 0, queue = []
      performance.now = () => (virt ? start + t : realNow())
      // The real-time asset wait otherwise advances each rider by an arbitrary
      // number of frames before the bot takes over. Leave loading RAFs alone.
      window.requestAnimationFrame = (cb) => {
        if (matchedStart && !virt && window.__perf?.phases.shaders !== undefined) {
          if (!window.__ptReady) start = realNow()
          window.__ptReady = true
        }
        if (virt || window.__ptReady) { queue.push(cb); return 0 }
        return raf(cb)
      }
      const anims = new Map()
      const syncAnims = () => { for (const a of document.getAnimations()) { if (!anims.has(a)) { anims.set(a, t); a.pause() } try { a.currentTime = t - anims.get(a) } catch {} } }
      // Timers run on the virtual clock too, so a card shown for 2.2 s stays up for 2.2 s of game time
      // (on the software GPU a frame takes about a second, so real-time timers hid cards after a frame or two).
      const realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window)
      const realSetInterval = window.setInterval.bind(window), realClearInterval = window.clearInterval.bind(window)
      const timers = new Map()
      let nextTimer = 1e7
      const addTimer = (cb, ms, args, every) => { const id = nextTimer++; timers.set(id, { due: t + Math.max(0, Number(ms) || 0), cb, args, every }); return id }
      window.setTimeout = (cb, ms, ...args) => (virt ? addTimer(cb, ms, args, 0) : realSet(cb, ms, ...args))
      window.setInterval = (cb, ms, ...args) => (virt ? addTimer(cb, ms, args, Math.max(1, Number(ms) || 0)) : realSetInterval(cb, ms, ...args))
      window.clearTimeout = (id) => (timers.delete(id) ? undefined : realClear(id))
      window.clearInterval = (id) => (timers.delete(id) ? undefined : realClearInterval(id))
      const fireTimers = () => {
        for (let guard = 0; guard < 10000; guard++) {
          let id = null, due = Infinity
          for (const [k, v] of timers) if (v.due <= t && v.due < due) { id = k; due = v.due }
          if (id === null) return
          const timer = timers.get(id)
          if (timer.every) timer.due += timer.every
          else timers.delete(id)
          try { typeof timer.cb === 'function' ? timer.cb(...timer.args) : (0, eval)(String(timer.cb)) } catch (e) { queueMicrotask(() => { throw e }) }
        }
      }
      window.__ptVirtual = () => { if (!matchedStart) start = realNow(); t = 0; virt = true }
      window.__ptStep = () => { t += 1000 / fps; syncAnims(); fireTimers(); const q = queue; queue = []; for (const cb of q) cb(start + t); return t / 1000 }
    }, { fps, quality, storage: sc.storage ?? {}, matchedStart })
    await page.goto(base + sc.query + (sc.query.includes('?') ? '&' : '?') + 'test' + (matchedStart ? '&perf' : ''))
    await page.waitForFunction(matched => (!matched || window.__ptReady) && window.__game?.skier &&
      document.querySelector('#status')?.textContent === '' && !document.querySelector('.title-progress'),
    matchedStart, { timeout: 240000, polling: matchedStart ? 50 : 'raf' })
    await page.waitForTimeout(1500)
    // A scenario's own player script (a file beside this one), loaded once the game is up; its `tick` runs before every frame.
    if (sc.init) await page.evaluate(readFileSync(join(here, sc.init), 'utf8'))
    renderer = await page.evaluate(() => { const gl = window.__game.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) })
    await page.evaluate(() => window.__ptVirtual())
    const steps = [...(sc.steps ?? [])].sort((a, b) => a.t - b.t)
    const keyframes = [...(sc.keyframes ?? [])]
    const total = Math.round((sc.seconds + tail) * fps)
    const samples = []
    const shots = []
    let n = 0
    for (let i = 0; i < total; i++) {
      const t = i / fps
      while (steps.length && steps[0].t <= t) {
        const s = steps.shift()
        if (s.key) await page.keyboard.down(s.key)
        if (s.up) await page.keyboard.up(s.up)
        if (s.press) await page.keyboard.press(s.press)
        if (s.eval) await page.evaluate(s.eval).catch((e) => lines.push({ type: 'error', text: `scenario step failed: ${e.message.split('\n')[0]}` }))
      }
      if (sc.bot?.line) await page.evaluate(([b, t]) => {
        const s = window.__game.skier
        // "challenge" steers at the centre of the first gate of the current event still ahead of the rider.
        if (b.line === 'challenge') {
          const gates = window.__game.challenge?.gates
          if (!gates?.length) return
          const g = gates.find((g) => (s.x - g.x) * g.dirX + (s.z - g.z) * g.dirZ < -0.5)
          const end = gates.at(-1)
          b = { ...b, lookahead: 0, line: [g ? [g.x, g.z] : [end.x + end.dirX * 40, end.z + end.dirZ * 40]] }
        }
        const key = (code, down) => { window.__ptKeys ??= {}; if (!!window.__ptKeys[code] === down) return; window.__ptKeys[code] = down; window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true })) }
        if (t < (b.start ?? 1)) return
        let best = 0, bd = Infinity
        b.line.forEach(([x, z], i) => { const d = (x - s.x) ** 2 + (z - s.z) ** 2; if (d < bd) { bd = d; best = i } })
        const [ax, az] = b.line[Math.min(b.line.length - 1, best + (b.lookahead ?? 3))]
        const swing = (Math.floor((t - (b.start ?? 1)) / b.period) % 2 ? 1 : -1) * (b.swing ?? 0.5)
        const want = Math.atan2(-(ax - s.x), az - s.z) + swing
        const off = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
        key('ArrowRight', off > 0.1); key('ArrowLeft', off < -0.1)
        key('ArrowDown', !!b.maxSpeed && s.grounded && s.speed > b.maxSpeed)
        // A player holds tuck to push off a flat or out of deep snow.
        if (b.tuckBelow) key('ArrowUp', s.grounded && s.speed < b.tuckBelow)
      }, [sc.bot, t])
      if (sc.tick) await page.evaluate(sc.tick).catch((e) => lines.push({ type: 'error', text: `scenario tick failed: ${e.message.split('\n')[0]}` }))
      await page.evaluate(() => window.__ptStep())
      samples.push(await page.evaluate((t) => {
        const g = window.__game, s = g.skier, r = g.renderer.info.render
        // New tricks and rails (with their landing grade) go to a list beside the frames.
        if (s.trick && s.trick.seq !== window.__ptTrickSeq) {
          window.__ptTrickSeq = s.trick.seq
          ;(window.__ptTricks ??= []).push({ t: +t.toFixed(2), kind: s.trick.kind, name: s.trick.name, grade: s.trick.grade, points: s.trick.points, air: +(s.trick.airTime ?? 0).toFixed(2) })
        }
        return [+t.toFixed(3), +s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2), s.grounded ? 1 : 0, +s.speed.toFixed(2), s.mode, s.crashed > 0 ? 1 : 0, r.calls, g.challenge?.kind ?? null,
          s.washout > 0 ? 1 : 0, +(s.skid ?? 0).toFixed(2), +(s.gliding ?? 0).toFixed(2), s.boosting ? 1 : 0, s.tuck ? 1 : 0, +((s.heading ?? 0)).toFixed(3),
          ...viewAngles(g.camera.matrixWorld.elements)]
        // The picture's tilt (roll of the horizon, + clockwise) and how far the view looks up or down, degrees.
        function viewAngles(e) {
          const fx = -e[8], fy = -e[9], fz = -e[10], rx = e[0], ry = e[1], rz = e[2]
          const pitch = Math.asin(Math.max(-1, Math.min(1, fy))) * 180 / Math.PI
          const ll = Math.hypot(fx, fz)
          if (ll < 0.2) return [0, +pitch.toFixed(1)]
          const lx = -fz / ll, lz = fx / ll
          const roll = Math.atan2(fx * (-lz * ry) + fy * (lz * rx - lx * rz) + fz * (lx * ry), lx * rx + lz * rz) * 180 / Math.PI
          return [+roll.toFixed(1), +pitch.toFixed(1)]
        }
      }, t))
      if (keyframes.length && t >= keyframes[0]) { const kt = keyframes.shift(); const file = join(dir, `still-${kt}s.jpg`); await page.screenshot({ path: file, type: 'jpeg', quality: 90 }); shots.push({ t: kt, file }) }
      if (clips && t >= (sc.from ?? 0)) await page.screenshot({ path: join(frames, `f${String(n++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 85 })
    }
    const tricks = await page.evaluate(() => (window.__ptTricks ?? []).filter((k) => k.t >= 0))
    const metrics = summarize(samples, { fps, from: sc.bot?.start ?? sc.from ?? 0, tricks })
    metrics.end_hud = await page.evaluate(() => document.querySelector('#run-name')?.textContent?.trim() || null)
    const files = { keyframes: shots.map((s) => ({ t: s.t, file: relative(outDir, s.file) })) }
    if (clips && hasFfmpeg && n) {
      const clip = join(dir, 'clip.mp4'), sheet = join(dir, 'sheet.jpg')
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, 'f%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', clip])
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', clip, '-vf', `fps=${(12 / (n / fps)).toFixed(4)},scale=480:-1,tile=4x3`, '-frames:v', '1', sheet])
      if (existsSync(clip)) files.clip = relative(outDir, clip)
      if (existsSync(sheet)) files.sheet = relative(outDir, sheet)
    }
    rmSync(frames, { recursive: true, force: true })
    writeFileSync(join(dir, 'frames.json'), JSON.stringify({ fields: FRAME_FIELDS, samples, tricks }))
    return { name: sc.name, about: sc.about, metrics, console: classifyConsole(lines), files, renderer }
  } catch (e) {
    return { name: sc.name, about: sc.about, failed: e.message.split('\n')[0], console: classifyConsole(lines), files: {}, renderer }
  } finally {
    await browser.close()
  }
}

// ---- run scenarios a few at a time
const results = new Array(scenarios.length)
let next = 0
const t0 = Date.now()
await Promise.all(Array.from({ length: Math.min(jobs, scenarios.length) }, async () => {
  while (next < scenarios.length) {
    const i = next++
    console.log(`> ${scenarios[i].name}`)
    results[i] = await play(scenarios[i])
    const r = results[i]
    console.log(`< ${r.name} ${r.failed ? 'FAILED ' + r.failed : JSON.stringify({ distance_m: r.metrics.distance_m, crashes: r.metrics.crashes, stuck: r.metrics.stuck_windows, errors: r.console.errors })}`)
  }
}))

// ---- smoke pass over the modes, in parallel with nothing else (it has its own server and browser)
let smoke = null
if (!flag('no-smoke')) {
  console.log('> smoke pass')
  smoke = await new Promise((done) => {
    const p = spawn(process.execPath, [join(here, '../smoke-modes.mjs'), dist], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d))
    p.on('close', (code) => {
      let state = null
      try { state = JSON.parse(out) } catch {}
      done(state ? { ok: code === 0, errors: code === 0 ? '' : err.trim().slice(0, 1000), state } : { ok: false, skipped: `smoke-modes did not finish (exit ${code}): ${err.trim().slice(0, 300)}` })
    })
  })
  writeFileSync(join(outDir, 'smoke.json'), JSON.stringify(smoke.state ?? smoke, null, 1))
  console.log(`< smoke ${smoke.ok ? 'ok' : 'FAILED'}`)
}

// ---- compare with the baseline
for (const r of results) {
  if (r.failed) continue
  const b = baseline?.scenarios.find((s) => s.name === r.name && !s.failed)
  if (!baseline) continue
  r.baseline = b ? { metrics: b.metrics, console: b.console } : null
  r.flags = compareScenario(b, r)
  if (b && hasFfmpeg) {
    const dir = join(outDir, r.name)
    const bs = b.files.sheet && join(baselineDir, b.files.sheet), cs = r.files.sheet && join(outDir, r.files.sheet)
    if (bs && cs && existsSync(bs) && existsSync(cs)) {
      const f = join(dir, 'compare-sheet.jpg')
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', bs, '-i', cs, '-filter_complex', `[0]drawtext=text='BASELINE ${baseline.meta.label}':x=8:y=8:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.6[a];[1]drawtext=text='THIS BUILD ${label}':x=8:y=8:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.6[b];[a][b]vstack`, f])
      if (!existsSync(f)) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', bs, '-i', cs, '-filter_complex', 'vstack', f])
      if (existsSync(f)) r.files.compareSheet = relative(outDir, f)
    }
    const bc = b.files.clip && join(baselineDir, b.files.clip), cc = r.files.clip && join(outDir, r.files.clip)
    if (bc && cc && existsSync(bc) && existsSync(cc)) {
      const f = join(dir, 'compare-clip.mp4')
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', bc, '-i', cc, '-filter_complex', 'hstack=shortest=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '25', f])
      if (existsSync(f)) r.files.compareClip = relative(outDir, f)
    }
  }
}
if (smoke?.state && baseline?.smoke?.state) smoke.diff = diffSmoke(baseline.smoke.state, smoke.state)

const report = {
  meta: {
    label, version: pkg.version, date: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    renderer: results.find((r) => r.renderer !== 'unknown')?.renderer ?? 'unknown', width, height, quality, fps, clips: clips && hasFfmpeg,
    minutes: +((Date.now() - t0) / 60000).toFixed(1), matchedStart, tail,
    baseline: baseline ? { label: baseline.meta.label, dir: baselineDir } : null,
  },
  scenarios: results,
  smoke,
}
report.verdict = verdict(results, smoke, !!baseline)
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 1))
writeFileSync(join(outDir, 'report.md'), markdown(report))
server.close()
console.log(`\n${report.verdict}\nReport: ${join(outDir, 'report.md')} (${report.meta.minutes} min)`)
process.exit(report.verdict.startsWith('BROKEN') ? 1 : 0)
