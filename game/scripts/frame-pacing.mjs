// Run against a locally served build. Keep this separate from the virtual
// playtest clock and the software renderer used for geometry budgets.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'

const scenarios = JSON.parse(readFileSync(new URL('./playtest/scenarios.json', import.meta.url), 'utf8')).scenarios
const stocks = scenarios.find(s => s.name === 'stocks-traverse')
const routes = {
  quickdraw: 'ride=quickdraw',
  claim: 'park=claim',
  village: 'at=2700,760,90',
  forest: 'at=1732,2100.2,-10.4',
  stocks: stocks.query.slice(1),
}
const [base, ...args] = process.argv.slice(2)
if (!base) throw new Error('Usage: node scripts/frame-pacing.mjs <local game URL> [--music] [--medium] [quickdraw claim village forest stocks]')
const names = args.filter(arg => arg !== '--music' && arg !== '--medium')
const settings = { quality: args.includes('--medium') ? 'medium' : 'high', music: args.includes('--music') }

async function measure({ name, traverse }) {
  const { renderer, skier } = window.__game
  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const gpu = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
  if (!gpu || /swiftshader|software|llvmpipe|basic render/i.test(gpu)) throw new Error('Hardware renderer required: ' + gpu)
  const x = skier.x, z = skier.z
  const held = new Set()
  function key(code, down) {
    if (held.has(code) === down) return
    if (down) held.add(code)
    else held.delete(code)
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }))
  }
  const frames = [], stalls = []
  const start = performance.now()
  let last = 0, t = 0, skipped = false
  const duration = traverse?.seconds ?? (name === 'quickdraw' || name === 'claim' ? 21 : 12)
  while (t < duration) {
    const now = await new Promise(requestAnimationFrame)
    t = (now - start) / 1000
    if (name === 'quickdraw') {
      // A long first frame can jump straight past a timed key window.
      key('Enter', !skipped && t >= 1)
      if (t >= 1) skipped = true
      key('ArrowUp', t > 12)
    } else if (traverse) {
      if (t >= traverse.bot.start) {
        const { line } = traverse.bot
        const s = window.__game.skier
        let best = 0, nearest = Infinity
        for (let i = 0; i < line.length; i++) {
          const distance = (line[i][0] - s.x) ** 2 + (line[i][1] - s.z) ** 2
          if (distance < nearest) { best = i; nearest = distance }
        }
        const [east, south] = line[Math.min(best + 3, line.length - 1)]
        const turn = Math.atan2(s.x - east, south - s.z) - s.heading
        const angle = Math.atan2(Math.sin(turn), Math.cos(turn))
        key('ArrowRight', angle > 0.1)
        key('ArrowLeft', angle < -0.1)
        key('ArrowUp', s.grounded && s.speed < 4)
      }
    } else if (name !== 'claim') {
      key('ArrowUp', t > 1)
      key('ArrowLeft', t > 2 && t % 2 < 0.38)
      key('ArrowRight', t > 2 && t % 2 > 1 && t % 2 < 1.38)
    }
    if (last && t > 1) {
      const ms = now - last
      frames.push(ms)
      if (ms > 34) stalls.push({ second: +t.toFixed(2), ms: Math.round(ms) })
    }
    last = now
  }
  const end = window.__game.skier
  const displacement = Math.round(Math.hypot(end.x - x, end.z - z))
  const minimum = { quickdraw: 1000, claim: 250, stocks: 100, forest: 50, village: 5 }
  if (displacement < minimum[name]) throw new Error(name + ' only moved ' + displacement + ' m')
  frames.sort((a, b) => a - b)
  const q = p => +frames[Math.ceil(frames.length * p) - 1].toFixed(1)
  return { name, gpu, quality: window.__perf.graphics.level, displacement, samples: frames.length,
    median: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), stalls }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--enable-gpu'] })
try {
  // Never measure two routes at once. They would compete for the same GPU.
  for (const name of names.length ? names : Object.keys(routes)) {
    if (!Object.hasOwn(routes, name)) throw new Error('Unknown route: ' + name)
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const errors = []
    page.on('pageerror', error => errors.push(error))
    await page.addInitScript(settings => localStorage.setItem('skiscrapex.settings', JSON.stringify(settings)), settings)
    await page.goto(new URL('?test&perf&' + routes[name], base).href)
    await page.waitForFunction(() => window.__game?.skier && window.__perfRaw?.frame.length >= 2 && document.querySelector('#status')?.textContent === '')
    const report = await page.evaluate(measure, { name, traverse: name === 'stocks' ? stocks : null })
    if (errors.length) throw new AggregateError(errors, name + ' page errors')
    if (report.quality !== settings.quality) throw new Error(name + ' switched to ' + report.quality)
    console.log(JSON.stringify({ ...report, music: settings.music }))
    await page.close()
  }
} finally {
  await browser.close()
}
