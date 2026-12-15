/** Verify a released E spin in a built game. Pass an empty folder for optional screenshots. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const folder = process.argv[2]
if (folder) mkdirSync(folder)
const server = await preview({ build: { outDir: process.env.LAB_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYTEST_CHROMIUM, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const [width, height] of [[960, 640], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => {
      localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality: 'low', npcs: false, music: false }))
      const pad = window.testPad = { id: 'Xbox pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
      Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
      const raf = window.requestAnimationFrame.bind(window)
      const now = performance.now.bind(performance)
      let at = 0, queue = []
      window.requestAnimationFrame = fn => at ? queue.push(fn) : raf(fn)
      performance.now = () => at || now()
      window.freezeRide = () => { at = now() }
      window.stepRide = () => {
        at += 1000 / 30
        const current = queue
        queue = []
        for (const fn of current) fn(at)
      }
    })
    await page.goto(server.resolvedUrls.local[0] + '?practice=kickerXL&test&air=e' + (width < 500 ? '&touch' : ''))
    await page.waitForFunction(() => window.__game?.skier && document.querySelector('#status').textContent === '', null, { timeout: 90000 })
    await page.evaluate(() => {
      window.testPad.buttons[9].pressed = true
    })
    await page.locator('#btn-lab').waitFor({ state: 'visible' })
    await page.evaluate(() => { window.testPad.buttons[9].pressed = false })
    await page.locator('#btn-lab').click()
    await page.locator('[data-drill="kickerXL"]').waitFor()
    await page.evaluate(() => {
      window.freezeRide()
      document.querySelector('[data-drill="kickerXL"]').click()
    })
    await page.waitForTimeout(120)
    const captures = new Set()
    const capture = async name => {
      if (captures.has(name)) return
      captures.add(name)
      if (folder) await page.screenshot({ path: join(folder, width + '-' + name + '.jpg'), quality: 90 })
    }
    const rates = []
    let grade
    for (let i = 0; i < 300; i++) {
      const row = await page.evaluate(() => {
        const g = window.__game, s = g.skier, pad = window.testPad
        const f = g.stage.features().find(item => item.spec.label === 'XL gap jump' && item.lip)
        const lip = (s.x - f.lip.x) * f.dirX + (s.z - f.lip.z) * f.dirZ
        const load = lip > -9 && lip < -0.6 && !s.air
        pad.buttons[0] = { pressed: load, value: Number(load) }
        pad.axes[0] = s.air ? (s.air.time < 0.45 ? 1 : 0) : lip > -3 && lip < 0 ? 1 : 0
        window.stepRide()
        const cue = document.querySelector('#hint')
        return { phase: cue.hidden ? '' : cue.dataset.phase, rate: s.air?.spinRate, t: s.air?.time, spin: s.trick?.spinDeg,
          grade: s.trick?.grade, overflow: !cue.hidden && (cue.getBoundingClientRect().left < -1 || cue.getBoundingClientRect().right > innerWidth + 1) }
      })
      assert.ok(!row.overflow, 'Park cue overflows viewport at width ' + width)
      if (row.phase) await capture(row.phase)
      if (row.t !== undefined) {
        rates.push(row.rate)
        if (row.t > 0.43) await capture('release')
        if (row.t > 0.86) await capture('opening')
        if (row.t > 1.25) await capture('spot')
        if (row.t > 1.55) await capture('reach')
      }
      if (row.grade) {
        grade = row.grade
        assert.equal(row.spin, 360)
        for (let n = 0; n < 5; n++) await page.evaluate(() => window.stepRide())
        await capture('landing')
        break
      }
    }
    const slowing = rates.slice(rates.lastIndexOf(Math.max(...rates))).filter(v => v > 0)
    console.log(width, grade, captures, 'slowdown frames', slowing.length)
    assert.match(grade ?? '', /^(clean|perfect)$/)
    assert.ok(slowing.length > 12 && slowing.at(-1) < 0.15)
    assert.ok(captures.has('lip') && captures.has('takeoff'))
    await page.evaluate(() => {
      window.testPad.buttons[9].pressed = true
      window.stepRide()
      window.testPad.buttons[9].pressed = false
      window.stepRide()
    })
    const saved = () => page.evaluate(() => {
      const { skier, rider, camera } = window.__game
      return [skier.time, skier.x, skier.y, skier.z, skier.trick?.seq, skier.trick?.points,
        ...rider.position.toArray(), ...rider.quaternion.toArray(), ...camera.position.toArray()]
    })
    const live = await saved()
    await page.evaluate(() => {
      document.querySelector('#btn-replay').click()
      window.stepRide()
      document.querySelector('#replay-last').click()
      const range = document.querySelector('#replay-seek')
      range.value = Number(range.max) - 1
      range.dispatchEvent(new Event('input'))
      window.stepRide()
    })
    assert.equal(await page.locator('#replay').isVisible(), true)
    assert.match(await page.locator('#replay-trick').textContent(), /360/)
    assert.match(await page.locator('#replay-state').textContent(), /Air/)
    assert.deepEqual((await saved()).slice(0, 6), live.slice(0, 6))
    assert.notDeepEqual((await saved()).slice(6, 9), live.slice(6, 9))
    await capture('replay')
    for (const view of ['Side', 'Fixed', 'Orbit']) {
      await page.evaluate(() => {
        document.querySelector('#replay-angle').click()
        window.stepRide()
      })
      assert.equal(await page.locator('#replay-angle').textContent(), view)
      await capture('replay-' + view)
    }
    const check = await page.evaluate(() => {
      const getTime = () => document.querySelector('#replay-seek').valueAsNumber
      const deck = document.querySelector('.replay-deck')
      const before = getTime()
      document.querySelector('#replay-prev').click()
      window.stepRide()
      const prev = getTime()
      document.querySelector('#replay-next').click()
      window.stepRide()
      const next = getTime()
      const overflow = deck.scrollWidth - deck.clientWidth
      for (const i of [4, 5]) {
        window.testPad.buttons[i].pressed = true
        window.stepRide()
        window.testPad.buttons[i].pressed = false
        window.stepRide()
        if (i === 4 && getTime() !== prev) throw new Error('Left bumper failed to step backward')
        if (i === 5 && getTime() !== next) throw new Error('Right bumper failed to step forward')
      }
      document.querySelector('#replay-rate').click()
      document.querySelector('#replay-play').click()
      window.stepRide()
      if (getTime() <= next) throw new Error('Replay did not advance')
      window.testPad.buttons[1].pressed = true
      window.stepRide()
      window.testPad.buttons[1].pressed = false
      return { before, prev, next, width: overflow }
    })
    assert.ok(check.prev < check.before && check.next > check.prev, JSON.stringify(check))
    assert.ok(check.width <= 1)
    assert.equal(await page.locator('#replay').isVisible(), false)
    assert.equal(await page.locator('#btn-replay').isVisible(), true)
    assert.deepEqual(await saved(), live)
    await page.evaluate(() => {
      window.stepRide()
      document.querySelector('#btn-lab').click()
      window.stepRide()
    })
    await page.waitForTimeout(450)
    await capture('lab')
    const lab = await page.locator('#freestyle-lab').evaluate(el => ({
      overflow: el.scrollWidth - el.clientWidth, history: el.querySelector('.lab-history').textContent,
      latest: el.querySelector('#lab-latest').textContent,
    }))
    assert.ok(lab.overflow <= 1, 'Lab overflows viewport at width ' + width)
    assert.match(lab.latest, /360/)
    assert.match(lab.history, /slowdown \d+ ms/)
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
