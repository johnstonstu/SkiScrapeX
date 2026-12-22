// Run after npm run build with node scripts/mobile-layout.mjs [screenshot-directory].
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PLAYTEST_CHROMIUM || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const server = await preview({ preview: { host: '127.0.0.1', port: 5199, open: false } })
  try {
    await checkPhone(server.resolvedUrls.local[0])
  } finally {
    server.httpServer.close()
  }
} finally {
  await browser.close()
}

async function checkPhone(base) {
  const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  for (const park of [false, true]) {
    await page.goto(base + '?touch&test' + (park ? '&park=claim' : ''))
    await page.waitForFunction(() => window.__game?.skier && !document.querySelector('.title-progress') &&
      document.querySelector('#status')?.textContent === '', null, { timeout: 120000 })
    for (const [width, height] of [[844,390],[390,844],[568,320],[320,568]]) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction(w => innerWidth === w, width)
      await page.waitForTimeout(750)
      const selector = park ? '#btn-menu, #touch .marker, #touch .jump' : '.title-buttons button'
      const rects = await page.locator(selector).evaluateAll(nodes => nodes.map(n => {
        const {x,y,width,height} = n.getBoundingClientRect()
        return [n.id || n.className || n.innerText, x,y,width,height]
      }))
      console.log(width, selector, rects.map(r => Math.round(r[4])))
      assert.equal(rects.length, park ? 3 : 6)
      for (const [name,x,y,w,h] of rects) {
        assert.ok(w >= 44 && h >= 44 && x >= 0 && y >= 0 && x+w <= width && y+h <= height,
          JSON.stringify({width, height, name,x,y,w,h}))
      }
      if (shots && width >= 390) await page.screenshot({ path: join(shots, (park ? 'park' : 'menu') + width + '.jpg'), quality: 90 })
      if (park) await checkTip(page, width)
    }
  }
  assert.deepEqual(errors, [])
}

async function checkTip(page, width) {
  const bounds = await page.evaluate(() => {
    // Sample the entrance independently of the park HUD hiding live tips near a jump.
    const coach = document.createElement('aside')
    coach.id = 'coach'
    const live = document.querySelector('#coach')
    live.replaceWith(coach)
    coach.innerHTML = '<h3>Steep pitch</h3><p>Turn across the hill to slow down.</p>'
    const animation = coach.getAnimations().find(a => a.animationName === 'fade-in' || a.animationName === 'rise-in')
    if (animation) {
      animation.pause()
      animation.currentTime = animation.effect.getTiming().duration / 2
    }
    const {left, right} = coach.getBoundingClientRect()
    coach.replaceWith(live)
    return [left, right]
  })
  assert.ok(bounds[0] >= 0 && bounds[1] <= width && Math.abs(bounds[0]+bounds[1]-width) < 1, JSON.stringify(bounds))
}
