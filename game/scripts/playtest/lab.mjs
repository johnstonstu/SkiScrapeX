/** Exercise the dev-only lab on a test build using a synthetic standard Gamepad and the demo XL jump.
 * From game/ build with VITE_TEST_BUILD=1, then node scripts/playtest/lab.mjs [screenshot.png].
 */
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

const server = await preview({ build: { outDir: process.env.LAB_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYTEST_CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality: 'low', npcs: false, music: false }))
    const pad = window.testPad = { id: 'Xbox test pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  await page.goto(server.resolvedUrls.local[0] + '?practice=kickerM&test&air=d')
  await page.waitForFunction(() => window.__game?.skier && document.querySelector('#status').textContent === '', null, { timeout: 90000 })
  const button = (i, on) => page.evaluate(([i, on]) => {
    window.testPad.buttons[i] = { pressed: on, value: Number(on) }
  }, [i, on])
  async function pause() {
    await button(9, true)
    await page.locator('#btn-lab').waitFor({ state: 'visible' })
    await button(9, false)
    await page.locator('#btn-lab').click()
    await page.locator('#lab-pin').waitFor({ state: 'visible' })
  }
  await pause()
  assert.equal(await page.locator('[data-drill="kickerM"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#lab-picker .on strong').innerText(), 'D · Bumper pop')
  await page.evaluate(() => { window.testPad.axes[2] = 0.72 })
  await page.waitForFunction(() => document.querySelectorAll('.lab-meters meter')[2].value === 0.72)
  await page.evaluate(() => { window.testPad.axes[2] = 0 })
  await page.locator('#lab-picker .air-picks button').nth(2).click()
  await page.locator('#lab-picker .air-picks button').nth(3).click()
  await page.locator('.lab-switches button').first().click()
  assert.equal(await page.locator('.lab-switches button').first().getAttribute('aria-pressed'), 'true')
  await page.getByText('Reset adjustments', { exact: true }).click()
  assert.equal(await page.locator('.lab-switches button').first().getAttribute('aria-pressed'), 'false')
  // Observe the reset synchronously, before a slow browser can advance past the retry hold.
  const xl = page.locator('[data-drill="kickerXL"]')
  async function startXL() {
    await xl.evaluate((button) => button.addEventListener('click', () => {
      const s = window.__game.skier
      window.startXL = { x: s.x, z: s.z, speed: s.speed, grounded: s.grounded, jumpHeld: s.jumpHeld }
    }, { once: true }))
    await xl.click()
  }
  await startXL()
  await page.locator('#btn-resume').waitFor({ state: 'hidden' })
  await page.evaluate(() => {
    const g = window.__game
    window.runIn = [window.startXL.x, window.startXL.z, window.startXL.speed]
    const f = g.stage.features().find((feature) => feature.spec.label === 'XL gap jump' && feature.lip)
    const ride = () => {
      const s = g.skier
      const lip = (s.x - f.lip.x) * f.dirX + (s.z - f.lip.z) * f.dirZ
      const down = !s.air && lip > -10 && lip < -0.6
      window.testPad.buttons[4] = { pressed: down, value: Number(down) }
      window.testPad.axes[2] = lip > -6 && (!s.air || Math.abs(s.air.spin) < 4.65) ? 1 : 0
      if (s.jumpHeld) window.loadedWithBumper = true
      if (s.air) window.thrown = Math.max(window.thrown ?? 0, Math.abs(s.air.spin))
      if (!window.thrown || s.air) requestAnimationFrame(ride)
      else {
        window.testPad.axes[2] = 0
        window.touchdown = true
      }
    }
    ride()
  })
  await page.waitForFunction(() => window.touchdown, null, { timeout: 90000 })
  assert.ok(await page.evaluate(() => window.loadedWithBumper && window.thrown > 3))
  await pause()
  const report = await page.locator('.lab-history').innerText()
  assert.match(report, /XL gap jump/)
  assert.match(report, /Bumper pop/)
  assert.equal(await page.locator('#lab-pin').innerText(), 'Unpin approach')
  await page.locator('#lab-pin').click()
  assert.equal(await page.locator('#lab-pin').innerText(), 'Pin approach')
  await page.locator('#lab-pin').click()
  assert.equal(await page.locator('#lab-pin').innerText(), 'Unpin approach')
  if (process.argv[2]) await page.screenshot({ path: process.argv[2], animations: 'disabled' })
  await startXL()
  await page.locator('#freestyle-lab').waitFor({ state: 'hidden' })
  assert.ok(await page.evaluate(() => {
    const s = window.startXL
    const f = window.__game.stage.features().find((item) => item.spec.label === 'XL gap jump' && item.lip)
    return s.grounded && !s.jumpHeld && s.speed > 1 && (s.x - f.lip.x) * f.dirX + (s.z - f.lip.z) * f.dirZ < 0 &&
      [s.x, s.z, s.speed].every((v, i) => Math.abs(v - window.runIn[i]) < 0.01)
  }))
  await page.waitForFunction(() => window.__game.skier.z > window.runIn[1] + 3)
  await button(10, true)
  await page.waitForFunction(() => Math.abs(window.__game.skier.z - window.runIn[1]) < 0.01)
  await button(10, false)
  assert.deepEqual(errors, [])
  console.log(report, '\nLab, pad input and pinned retry passed.')
} finally {
  await browser?.close()
  await server.close()
}
