import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  mode: 'pages',
  publicDir: false,
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, open: false },
})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })

async function exercise(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: 'no-preference',
  })
  page.setDefaultTimeout(7500)
  await page.goto(server.resolvedUrls.local[0])
  const box = page.locator('.cb-box')
  const board = page.locator('.cb-board')
  const field = page.getByLabel('Ширина распила', { exact: true })
  async function change(value) {
    await field.fill(String(value))
    await field.blur()
    await page.waitForFunction(
      (target) => parseFloat(document.querySelector('.cb-box').style.getPropertyValue('--cb-c')) === target,
      value + 1.6,
    )
  }
  async function sample() {
    const frame = await box.evaluate((el) => {
      const rect = el.querySelector('.cb-board').getBoundingClientRect()
      const bore = el.querySelector('.cb-bore').getBoundingClientRect()
      const c = parseFloat(getComputedStyle(el).getPropertyValue('--cb-c'))
      const k = rect.width / 599.6
      return {
        c,
        width: rect.width,
        height: rect.height,
        scale: k,
        x: bore.left + bore.width / 2 - rect.left,
        y: bore.top + bore.height / 2 - rect.top,
        overflow: parseFloat(getComputedStyle(el.querySelector('.cb-overflow'), '::after').height),
        pageWidth: document.body.scrollWidth,
      }
    })
    assert(frame.width > 0 && frame.height > 0 && frame.pageWidth <= width)
    assert(Math.abs(frame.height - frame.scale * frame.c) < 0.1, 'Неверные пропорции')
    assert(
      Math.abs(frame.x - frame.scale * 36) < 0.1 && Math.abs(frame.y - frame.scale * 40) < 0.1,
      'Сместился центр',
    )
    assert(Math.abs(frame.overflow - Math.max(0, 360 - frame.c) * frame.scale) < 0.1, 'Сместилась штриховка')
    return frame.c
  }
  assert.equal(await sample(), 399.6)
  // Freeze each size transition at a reproducible frame, including on a busy CI runner.
  await box.evaluate((el) => {
    const observer = new MutationObserver(() => {
      for (const transition of el.getAnimations()) {
        transition.pause()
        transition.currentTime = transition.effect.getTiming().duration * 0.3
      }
    })
    observer.observe(el, { attributes: true, attributeFilter: ['style'] })
  })
  await change(220)
  const middle = await sample()
  assert(middle < 360 && middle > 221.6)
  await box.evaluate((el) => el.getAnimations().forEach((animation) => animation.finish()))
  assert.equal(await sample(), 221.6)
  await change(752)
  assert((await sample()) < 753.6)
  await page.getByRole('button', { name: 'Отверстия', exact: true }).click()
  await page.getByRole('button', { name: 'Добавить отверстие', exact: true }).click()
  assert.equal(await sample(), 753.6)
  await board.click()
  for (const [label, expected] of [
    ['От левого края', 300],
    ['От верхнего края', 377],
  ]) {
    const value = await page.getByLabel(label, { exact: true }).inputValue()
    assert(Math.abs(Number(value.replace(',', '.')) - expected) < 4, 'Ошибка координаты клика')
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Размеры', exact: true }).click()
  await change(398)
  assert.equal(await sample(), 399.6)
  assert.equal(await box.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await page.close()
}

try {
  await server.listen()
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [320, 700],
  ])
    await exercise(w, h)
  console.log('Движение детали, масштаб, штриховка, точка сверления и ограничение анимации проверены.')
} finally {
  await browser.close()
  await server.close()
}
