import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  mode: 'pages',
  publicDir: false,
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, open: false },
})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })

async function checkAccordion(page, from, to, reduced) {
  const frames = await page.evaluate(
    async ([from, to]) => {
      const closing = document.getElementById('step-' + from)
      const opening = document.getElementById('step-' + to)
      const action = document.querySelector('.step-action button')
      const measure = () => ({
        closing: closing.getBoundingClientRect().height,
        opening: opening.getBoundingClientRect().height,
        top: action.getBoundingClientRect().top,
      })
      const start = measure()
      document.querySelector(`.step-trigger[aria-controls="step-${to}"]`).click()
      await new Promise(requestAnimationFrame)
      const animations = [closing, opening].flatMap((el) => el.getAnimations())
      // Sample the same instant in both panels, including on slow CI runners.
      for (const a of animations) {
        a.pause()
        a.currentTime = a.effect.getTiming().duration * 0.5
      }
      const middle = measure()
      const inert = closing.inert && !opening.inert
      animations.forEach((a) => a.finish())
      await new Promise(requestAnimationFrame)
      return { start, middle, end: measure(), inert, count: animations.length }
    },
    [from, to],
  )
  const { start, middle, end, inert, count } = frames
  assert(start.closing > 0 && start.opening === 0 && end.closing === 0 && end.opening > 0)
  assert.equal(middle.top, start.top, 'Кнопка сместилась во время перехода')
  assert.equal(end.top, start.top, 'Кнопка сместилась после перехода')
  if (reduced) return assert.equal(count, 0, 'Переход не отключён при уменьшении движения')
  assert(inert, 'Сворачиваемая форма не должна принимать ввод')
  assert(middle.closing > 0 && middle.closing < start.closing, 'Шаг свернулся скачком')
  assert(middle.opening > 0 && middle.opening < end.opening, 'Шаг раскрылся скачком')
}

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
  const step = (id) => page.locator(`.step-trigger[aria-controls="step-${id}"]`)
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
      Math.abs(frame.x - frame.scale * 44) < 0.1 && Math.abs(frame.y - frame.scale * 40) < 0.1,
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
        // Adding a new centre can also change the farthest visible Y. Leave
        // that independent transition running when testing the placement.
        if (transition.transitionProperty !== '--cb-c') continue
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
  await step('holes').click()
  await page.getByRole('button', { name: 'Добавить отверстие', exact: true }).click()
  assert.equal(await box.getAttribute('data-placing'), 'true')
  assert.equal(await sample(), 753.6)
  await board.click()
  assert.equal(await box.getAttribute('data-placing'), null)
  assert.equal(await page.locator('.hole-row button[aria-pressed]').count(), 5)
  assert.equal(await box.locator('.cb-bore.cb-selected .cb-index').textContent(), '5')
  for (const [label, expected] of [
    ['От левого края', 300],
    ['От верхнего края', 377],
  ]) {
    const value = await page.getByLabel(label, { exact: true }).inputValue()
    assert(Math.abs(Number(value.replace(',', '.')) - expected) < 4, 'Ошибка координаты клика')
  }
  await box.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await step('size').click()
  await change(398)
  assert.equal(await sample(), 399.6)
  assert.equal(await box.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await checkAccordion(page, 'size', 'edge', true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await checkAccordion(page, 'edge', 'size', false)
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
  console.log(
    'Движение детали, масштаб, штриховка, точка сверления, аккордеон и ограничение анимации проверены.',
  )
} finally {
  await browser.close()
  await server.close()
}
