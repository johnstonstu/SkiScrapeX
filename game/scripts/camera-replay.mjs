// Run against the local production preview and optionally save landing and replay stills.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const [base, shots] = process.argv.slice(2)
if (!base) throw new Error('Usage: node scripts/camera-replay.mjs <local game URL> [shots directory]')
if (shots) mkdirSync(shots, { recursive: true })

function snapshot(page) {
  return page.evaluate(() => {
    const { skier: s, rider, camera } = window.__game
    return {
      x: s.x, y: s.y, z: s.z, t: s.time, heading: s.heading, grade: s.trick?.grade,
      position: rider.position.toArray(), rotation: rider.quaternion.toArray(), near: camera.near,
    }
  })
}

async function step(page, button) {
  await page.click(button)
  // The slider reflects the last rendered pose. A click only queues the new time.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  return Number(await page.inputValue('#replay-seek'))
}

async function check(page, park, model, first) {
  const name = [park, model, first ? 'helmet' : 'chase'].join('-')
  const errors = []
  page.on('pageerror', error => errors.push(error))
  const shot = label => shots && page.screenshot({ path: join(shots, name + '-' + label + '.jpg'), quality: 90 })
  await page.addInitScript(model => {
    localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality: 'high', music: false }))
    localStorage.setItem('skiscrapex.outfit', JSON.stringify({ model }))
  }, model)
  await page.goto(new URL('?test&perf&park=' + park, base).href)
  await page.waitForFunction(() => window.__perfRaw?.frame.length > 2)
  if (first) await page.keyboard.press('c')
  await page.waitForFunction(() => window.__game.skier.trick?.kind === 'air', null, { timeout: 60000 })
  await page.waitForTimeout(250)
  await shot('landing')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#btn-replay')
  const paused = await snapshot(page)
  assert.equal(paused.near, first ? 0.05 : 0.25, name + ' camera selection')
  await page.click('#btn-replay')
  await page.click('#replay-last')
  await page.click('#replay-angle')
  const before = await step(page, '#replay-prev')
  const after = await step(page, '#replay-next')
  assert.ok(after > before && after - before < 0.2, name + ' replay did not advance one frame')
  await shot('replay')
  await page.click('#replay-close')
  assert.deepEqual(await snapshot(page), paused, name + ' replay changed the live pose')
  await page.click('#btn-resume')
  await page.waitForFunction(t => window.__game.skier.time > t + 0.25, paused.t)
  const resumed = await snapshot(page)
  assert.equal(resumed.near, paused.near, name + ' camera changed on resume')
  assert.ok(Math.hypot(resumed.x - paused.x, resumed.z - paused.z) < 18, name + ' position jumped on resume')
  if (errors.length) throw new AggregateError(errors, name)
  console.log(name, paused.grade, 'restored')
}

const browser = await chromium.launch({ executablePath: process.env.PLAYTEST_CHROMIUM || undefined, args: ['--enable-gpu'] })
try {
  for (const park of ['claim', 'prospector']) {
    for (const model of ['allMountain', 'snowboard']) {
      for (const first of [false, true]) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
        await check(page, park, model, first)
        await page.close()
      }
    }
  }
} finally {
  await browser.close()
}
