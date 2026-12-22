/** Exercise the dev-only lab on a test build using a synthetic standard Gamepad and the demo XL jump.
 * From game/ build with VITE_TEST_BUILD=1, then node scripts/playtest/lab.mjs [screenshot.png].
 */
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

const left = process.env.LAB_LAYOUT === 'e'
const server = await preview({ build: { outDir: process.env.LAB_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  const args = process.env.PLAYTEST_GPU === '1' ? ['--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  browser = await chromium.launch({ executablePath: process.env.PLAYTEST_CHROMIUM || undefined, args })
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('skiscrapex.settings', JSON.stringify({ quality: 'low', npcs: false, music: false }))
    const pad = window.testPad = { id: 'Xbox test pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  await page.goto(server.resolvedUrls.local[0] + '?practice=kickerM&test&air=' + (left ? 'e' : 'd'))
  await page.evaluate(left => { window.leftLayout = left }, left)
  await page.waitForFunction(() => window.__game?.skier && document.querySelector('#status').textContent === '', null, { timeout: 90000 })
  const button = (i, on) => page.evaluate(([i, on]) => {
    window.testPad.buttons[i] = { pressed: on, value: Number(on) }
  }, [i, on])
  assert.equal(await page.locator('#btn-player [data-btn="r3"], #btn-pause-player [data-btn="r3"]').count(), 0)
  await button(11, true)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await button(11, false)
  assert.equal(await page.locator('#btn-player').getAttribute('aria-pressed'), 'false')
  async function pause() {
    await button(9, true)
    await page.locator('#btn-lab').waitFor({ state: 'visible' })
    await button(9, false)
    await page.locator('#btn-lab').click()
    await page.locator('#lab-pin').waitFor({ state: 'visible' })
  }
  await pause()
  assert.equal(await page.locator('[data-drill="kickerM"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#lab-picker .on strong').innerText(), left ? 'E · Left stick' : 'D · Bumper pop')
  await page.evaluate(() => { window.testPad.axes[2] = 0.72 })
  await page.waitForFunction(() => document.querySelectorAll('.lab-meters meter')[2].value === 0.72)
  await page.evaluate(() => { window.testPad.axes[2] = 0 })
  await page.locator('#lab-picker .air-picks button').nth(2).click()
  await page.locator('#lab-picker .air-picks button').nth(left ? 4 : 3).click()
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
      window.testPad.buttons[window.leftLayout ? 0 : 4] = { pressed: down, value: Number(down) }
      // E pops straight, pushes just over the lip and then tweaks the other way.
      if (window.leftLayout) {
        window.testPad.axes[0] = !s.air ? 0 : s.air.time < 0.16 || !s.air.leftPop?.throw ? 0.7 : -1
        if (s.air?.tweak < -0.5) window.tweaked = true
      } else window.testPad.axes[2] = s.air ? -1 : lip > -6 ? 0.7 : 0
      if (s.jumpHeld) window.loadedWithBumper = true
      if (s.air) window.thrown = Math.max(window.thrown ?? 0, Math.abs(s.air.spin))
      if (!window.thrown || s.air) requestAnimationFrame(ride)
      else {
        window.testPad.axes[window.leftLayout ? 0 : 2] = 0
        window.touchdown = true
      }
    }
    ride()
  })
  await page.waitForFunction(() => window.touchdown, null, { timeout: 90000 })
  assert.ok(await page.evaluate(() => window.loadedWithBumper && window.thrown > 6 && window.thrown < 6.5))
  await pause()
  const report = await page.locator('.lab-history').innerText()
  assert.match(report, /XL gap jump/)
  assert.match(report, left ? /Left stick/ : /Bumper pop/)
  if (left) {
    assert.match(report, /set \+\d+ ms/)
    assert.ok(await page.evaluate(() => window.tweaked))
  }
  assert.match(report, /360 · (perfect|clean)/)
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
  if (left) {
    // Build the throw across several snow frames on the pinned approach, then release the grab before landing.
    await page.evaluate(() => {
      const g = window.__game
      const f = g.stage.features().find((feature) => feature.spec.label === 'XL gap jump' && feature.lip)
      const previous = g.skier.trick?.seq
      const result = { sweep: 0, spin: 0 }
      const ride = () => {
        const s = g.skier
        const lip = (s.x - f.lip.x) * f.dirX + (s.z - f.lip.z) * f.dirZ
        const crouch = !s.air && lip > -10 && lip < -0.6
        const grab = s.air?.time > 0.18 && s.air.time < 0.75
        window.testPad.buttons[0] = { pressed: crouch, value: Number(crouch) }
        window.testPad.buttons[6] = { pressed: grab, value: Number(grab) }
        const sweep = -0.85 * Math.min(1, Math.max(0, (lip + 5) / 4.4))
        window.testPad.axes[0] = !s.air ? sweep : s.air.time < 0.16 ? -0.85 : 0
        if (!s.air && window.testPad.axes[0] < -0.2 && window.testPad.axes[0] > -0.7) result.sweep++
        if (s.air) {
          result.spin = Math.max(result.spin, -s.air.spin)
          result.departure ??= {
            courseError: Math.atan2(s.vx * f.dirZ - s.vz * f.dirX, s.vx * f.dirX + s.vz * f.dirZ),
            offset: (s.x - f.lip.x) * f.dirZ - (s.z - f.lip.z) * f.dirX,
          }
        }
        if (s.trick && s.trick.seq !== previous) result.trick = s.trick
        if (result.trick || lip > 60 || s.crashed) {
          window.testPad.axes[0] = 0
          window.repeatXL = result
        } else requestAnimationFrame(ride)
      }
      ride()
    })
    await page.waitForFunction(() => window.repeatXL, null, { timeout: 90000 })
    const repeat = await page.evaluate(() => window.repeatXL)
    assert.ok(repeat.sweep >= 2 && repeat.spin > 6 && repeat.spin < 6.5, JSON.stringify(repeat))
    const courseError = Math.abs(repeat.departure.courseError * 180 / Math.PI)
    const offset = Math.abs(repeat.departure.offset)
    assert.ok(courseError < 0.2 && offset < 0.75, JSON.stringify(repeat))
    assert.ok(repeat.trick?.kind === 'air' && repeat.trick.grab === 'mute' && repeat.trick.grabTime >= 0.3 &&
      /^(perfect|clean)$/.test(repeat.trick.grade), JSON.stringify(repeat))
    console.log(`Pinned XL left-stick sweep ${repeat.trick.name} ${repeat.trick.grade}, ${courseError.toFixed(3)}° off course and ${offset.toFixed(3)} m off center`)
  }
  if (left) {
    for (const [x, y, expected] of [[1, 0, /540/], [-0.71, 0.7, /Cork 540/], [0.59, 0.8, /Double Backflip/], [0, -1, /Double Frontflip/]]) {
      await pause()
      await startXL()
      const trick = await page.evaluate(([x, y]) => new Promise((resolve, reject) => {
        const g = window.__game
        const f = g.stage.features().find(feature => feature.spec.label === 'XL gap jump' && feature.lip)
        const previous = g.skier.trick?.seq
        const ride = () => {
          const s = g.skier
          const lip = (s.x - f.lip.x) * f.dirX + (s.z - f.lip.z) * f.dirZ
          const down = !s.air && lip > -10 && lip < -0.6
          window.testPad.buttons[0] = { pressed: down, value: Number(down) }
          const hold = lip > -3 && (!s.air || s.air.timeToLand > 0.2)
          window.testPad.axes[0] = hold ? x : 0
          window.testPad.axes[1] = hold ? y : 0
          if (s.trick && s.trick.seq !== previous) {
            window.testPad.axes[0] = window.testPad.axes[1] = 0
            resolve(s.trick)
          } else if (s.crashed || lip > 60) reject(new Error('Held trick missed the XL landing'))
          else requestAnimationFrame(ride)
        }
        ride()
      }), [x, y])
      console.log('Held XL', trick.name, trick.grade)
      assert.match(trick.name, expected)
      assert.match(trick.grade, /^(perfect|clean)$/)
    }
  }
  // Transfer from LT to RT in one air. Both holds must be recognised in order,
  // with a single clean result and the same name in the landing card.
  await pause()
  await startXL()
  const linked = await page.evaluate(() => new Promise((resolve, reject) => {
    const g = window.__game
    const f = g.stage.features().find(feature => feature.spec.label === 'XL gap jump' && feature.lip)
    const previous = g.skier.trick?.seq
    const press = (i, down) => { window.testPad.buttons[i] = { pressed: down, value: Number(down) } }
    const started = performance.now()
    const ride = () => {
      const s = g.skier
      const lip = (s.x - f.lip.x) * f.dirX + (s.z - f.lip.z) * f.dirZ
      const t = s.air?.time ?? 0
      press(window.leftLayout ? 0 : 4, !s.air && lip > -10 && lip < -0.6)
      press(6, t > 0.16 && t < 0.68)
      press(7, t >= 0.68 && t < 1.22)
      if (s.trick && s.trick.seq !== previous) {
        resolve({ trick: s.trick, title: document.querySelector('#trick strong')?.textContent })
      } else if (s.crashed || lip > 60 || performance.now() - started > 90000) {
        reject(new Error('Linked grab missed the XL landing'))
      } else requestAnimationFrame(ride)
    }
    ride()
  }))
  assert.match(linked.trick.name, /Mute to Safety/)
  assert.equal(linked.title, linked.trick.name)
  assert.match(linked.trick.grade, /^(perfect|clean)$/)
  console.log('Linked XL', linked.title, linked.trick.grade)
  // Take the same layout onto the flat rail. A late stick push
  // must leave a straight catch, with no airborne switch-up credited.
  await pause()
  await page.locator('[data-drill="rail"]').click()
  await page.locator('#freestyle-lab').waitFor({ state: 'hidden' })
  await page.evaluate(() => {
    const g = window.__game
    const f = g.stage.features().find((feature) => feature.spec.label === 'Flat rail')
    const previous = g.skier.trick?.seq
    const ride = () => {
      const s = g.skier
      const distance = (f.x - s.x) * f.dirX + (f.z - s.z) * f.dirZ
      const load = !s.air && !s.rail && distance < 7 && distance > 2.5
      window.testPad.buttons[window.leftLayout ? 0 : 4] = { pressed: load, value: Number(load) }
      window.testPad.axes[window.leftLayout ? 0 : 2] = s.air && distance > 0 ? 1 : 0
      if (s.air && distance > 0) window.lateThrow = true
      if (s.rail) window.entryStyle ??= s.rail.style
      if (s.trick && s.trick.seq !== previous) window.railResult = s.trick
      else if (distance < -30 || s.crashed) window.railResult = { missed: true }
      else requestAnimationFrame(ride)
    }
    ride()
  })
  await page.waitForFunction(() => window.railResult, null, { timeout: 90000 })
  const rail = await page.evaluate(() => ({ late: window.lateThrow, style: window.entryStyle, result: window.railResult }))
  assert.ok(rail.late && rail.style === '5050' && rail.result.kind === 'rail' && rail.result.railMetres >= 7 && !rail.result.slipped, JSON.stringify(rail))
  console.log('Straight rail catch', rail.result.railMetres, 'm')
  if (left) {
    // Repeat the drill 32 cm off centre. Only move the starting line, then ride with A.
    await pause()
    await page.locator('[data-drill="rail"]').click()
    await page.locator('#freestyle-lab').waitFor({ state: 'hidden' })
    const catchTrace = await page.evaluate(() => new Promise((resolve, reject) => {
      const g = window.__game
      const f = g.stage.features().find(item => item.spec.label === 'Flat rail')
      g.skier.x += 0.32 * f.dirZ
      g.skier.z -= 0.32 * f.dirX
      const samples = []
      const started = performance.now()
      const ride = () => {
        const s = g.skier
        const distance = (f.x - s.x) * f.dirX + (f.z - s.z) * f.dirZ
        const load = !s.air && !s.rail && distance < 7 && distance > 2.5
        window.testPad.buttons[0] = { pressed: load, value: Number(load) }
        if (s.rail) {
          const { age, settle, metres } = s.rail
          samples.push({ age, offset: Math.hypot(settle?.x ?? 0, settle?.z ?? 0) })
          if (metres >= 7) return resolve(samples)
        }
        if (distance < -30 || s.crashed || performance.now() - started > 90000) return reject(new Error('Off-centre rail missed 7 m'))
        requestAnimationFrame(ride)
      }
      ride()
    }))
    const early = catchTrace.find(row => row.age >= 0.06 && row.age <= 0.15)
    assert.ok(early && early.offset > 0.2, JSON.stringify(catchTrace))
    assert.ok(catchTrace.at(-1).offset < 0.005)
    console.log('Off-centre rail held 7 m, early offset', early)
  }
  assert.deepEqual(errors, [])
  console.log(report, '\nLab, pad input and pinned retry passed.')
} finally {
  await browser?.close()
  await server.close()
}
