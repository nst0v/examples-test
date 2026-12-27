import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { preview } from 'vite'
import assert from 'node:assert/strict'

// Against the production build only. Every run uses a temporary browser profile.
const demo = JSON.parse(await readFile(new URL('../src/generated/order.json', import.meta.url), 'utf8'))
const fullDemo = demo.books.length === 2 && demo.photos.length === 8 && demo.examples.length === 4
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
})
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const base = server.resolvedUrls.local[0]
const errors = []
let shots = 0,
  audits = 0

async function run(width, height, largeText = false) {
  const name = width + 'x' + height + (largeText ? '-200' : '')
  const phone = width < 600
  const touch = phone || width === 844
  const nav = width <= 1100
  const capture = (width === 390 || width === 1366) && !largeText
  const directory = 'screenshots/' + name
  await mkdir(directory, { recursive: true })
  const context = await browser.newContext({
    viewport: { width, height },
    locale: 'ru-RU',
    isMobile: touch,
    hasTouch: touch,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(4500)
  page.on('pageerror', () => errors.push(name + ' pageerror'))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(name + ' console')
  })
  page.on('request', (req) => {
    if (req.url().startsWith('http') && !req.url().startsWith(base)) errors.push(name + ' external request')
    if (/\.xls(x)?($|\?)/i.test(req.url())) errors.push(name + ' XLS')
  })
  const loc = (selector) => page.locator(selector).first()
  const click = (selector) => loc(selector).click()
  const tab = (index) => click('.tabs button:nth-child(' + index + ')')
  const expectFocus = async (selector) => {
    await page.waitForFunction((s) => document.activeElement?.matches(s), selector)
    assert(await loc(selector).evaluate((el) => el === document.activeElement))
  }
  const esc = () => page.keyboard.press('Escape')
  const openList = async () => {
    if (nav) await click('.select-part')
  }
  const choose = async (id) => {
    await openList()
    await click((nav ? 'dialog ' : '.rail ') + '.part-row:has(.part-num:text-is("№ ' + id + '"))')
  }
  async function checkLayout(state) {
    const fits = await page.evaluate(() => {
      const body = document.scrollingElement
      const dialog = document.querySelector('dialog[open]:last-of-type')
      const a = document.querySelector('.part-heading>.status')?.getBoundingClientRect()
      const b = document.querySelector('.part-meta')?.getBoundingClientRect()
      const overlap = a && b && a.bottom > b.top && a.top < b.bottom && a.right > b.left
      return (
        body.scrollWidth <= body.clientWidth + 1 &&
        (!dialog || dialog.scrollWidth <= dialog.clientWidth + 1) &&
        !overlap
      )
    })
    assert(fits, name + ' ' + state + ' viewport overflow')
  }
  async function shot(state, fullPage = false, force = false) {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.images].filter((el) => el.loading !== 'lazy').map((img) => img.decode().catch(() => {})),
      )
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await checkLayout(state)
    if (capture || force || largeText) {
      await page.mouse.move(1, 1)
      await page.screenshot({ path: directory + '/' + state + '.png', fullPage })
      shots++
    }
    if (
      (capture || largeText) &&
      [
        '01-compare',
        '02-excel',
        '03-photo',
        '05-trial',
        '07-drawing',
        '10-questions',
        '11-sources',
        '13-totals',
      ].includes(state)
    ) {
      const result = await new AxeBuilder({ page }).analyze()
      audits++
      for (const rule of result.violations)
        errors.push(name + ' ' + state + ' ' + rule.id + ' ' + rule.nodes.map((n) => n.target).join(' '))
    }
  }
  async function top() {
    await page.evaluate(() => window.scrollTo(0, 0))
  }
  await page.goto(new URL('review.html', base).href, { waitUntil: 'networkidle' })
  if (largeText) await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  if (!fullDemo) {
    await loc('.bar').waitFor()
    if (!demo.parts.length) await page.getByText('Нет заполненных позиций').waitFor()
    await shot('01-compare', false, true)
    await context.close()
    return
  }
  await shot('01-compare', false, true)
  if (!largeText) {
    const bands = await loc('.diagram').boundingBox()
    assert(bands.y + bands.height - 60 < height, name + ' bands below fold')
  }
  if (!capture && !largeText) {
    for (const n of [2, 3, 4, 1]) {
      await tab(n)
      await checkLayout('tab ' + n)
    }
    await choose(10)
    await shot('08-rotation', false, true)
    await context.close()
    return
  }
  await shot('01-full', true)
  await click('.source-link')
  assert((await loc('.selected-cell').getAttribute('aria-label')) === 'C11 — 326')
  await shot('02-excel')
  await tab(2)
  await shot('03-photo')
  const mark = () =>
    loc('.viewer .photo-mark').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const img = el.parentElement.getBoundingClientRect()
      return [(rect.x + rect.width / 2 - img.x) / img.width, (rect.y + rect.height / 2 - img.y) / img.height]
    })
  const [x, y] = await mark()
  assert(Math.abs(x - 0.1) < 0.01 && Math.abs(y - 0.3368) < 0.001)
  await click('[aria-label="Увеличить фото"]')
  await click('[aria-label="Повернуть фото"]')
  await click('[aria-label="Переместить вправо"]')
  const [u, v] = await mark()
  assert(Math.abs(1 - y - u) < 0.001 && Math.abs(x - v) < 0.001)
  await click('.viewer button:text-is("Весь снимок")')
  assert((await page.locator('.viewer .photo-mark').count()) === 0)
  await shot('04-original', true)
  await tab(1)
  await click('.diagram-link')
  assert((await page.locator('.viewer .photo-mark').count()) === 5)
  await loc('.try').focus()
  await page.keyboard.press('Enter')
  assert((await loc('#trial').inputValue()) === '428')
  await expectFocus('#trial')
  await top()
  await shot('05-trial')
  await shot('05-trial-full', true)
  for (const entry of ['1', '405', '406', '450', '600', '720', '2040', '0', '-1', '1.1', '', '2041', '428']) {
    await loc('#trial').fill(entry)
    assert(
      (await loc('#trial').getAttribute('aria-invalid')) ===
        String(!/^\d+$/.test(entry) || +entry <= 0 || +entry > 2040),
    )
    await checkLayout('trial')
  }
  await tab(3)
  assert((await loc('.selected-cell').getAttribute('aria-label')) === 'C11 — 326')
  await tab(1)
  await click('.trial button')
  assert((await page.locator('#trial').count()) === 0)
  await expectFocus('.try')
  await click('.rules')
  await click('.more summary')
  await shot('06-detail', true)
  await tab(4)
  await top()
  await shot('07-drawing', true)
  await click('[aria-label="Увеличить эскиз"]')
  await click('[aria-label*="Сбросить масштаб эскиза"]')
  await tab(1)
  await click('.work-actions .primary')
  await esc()
  await expectFocus('.work-actions .primary')
  await click('.work-actions .primary')
  await click('dialog .primary')
  await click('.toast button')
  await click('.work-actions .primary')
  await click('dialog .primary')
  await click('.questions-btn')
  await esc()
  if (nav) {
    await openList()
    await shot('07-list')
    await esc()
  }
  await choose(10)
  await top()
  assert((await loc('.conclusion h2').innerText()).includes('поворота'))
  await shot('08-rotation')
  await click('.work-actions .primary')
  await shot('09-editor')
  await click('dialog .primary')
  await click('.questions-btn')
  assert((await page.locator('.questions li').count()) === 2)
  await shot('10-questions')
  await click('.questions li .square')
  await loc('textarea').fill('Подтвердите ширину.')
  await click('dialog form .primary')
  assert((await loc('.questions li').innerText()).includes('Подтвердите'))
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }),
  )
  await click('dialog .primary')
  assert(await loc('textarea[readonly]').isVisible())
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (t) => {
          window.copied = !!t
        },
      },
    }),
  )
  await click('dialog .primary')
  assert(await page.evaluate(() => window.copied))
  await click('[aria-label^="Удалить вопрос"]')
  await click('.common-question .btn')
  await click('dialog form .primary')
  await click('.dialog-content .actions .quiet')
  await click('.danger')
  assert(await loc('dialog .empty').isVisible())
  await esc()
  await top()
  await click('nav button:nth-child(2)')
  await shot('11-sources')
  await click('.sources details:nth-of-type(2) summary')
  await page.evaluate(() => document.querySelector('figure').scrollIntoView({ block: 'center' }))
  await loc('figure img').evaluate((img) => img.decode())
  await shot('12-examples')
  await esc()
  await click('nav button:first-child')
  await shot('13-totals')
  await click('tbody tr:nth-child(5) td button')
  assert((await loc('.total-detail tbody').locator('tr').count()) === 10)
  await shot('14-formula')
  await esc()
  await openList()
  const list = nav ? '.list-dialog ' : '.rail '
  await click(list + '.filters button:last-child')
  assert((await page.locator(list + '.part-row').count()) === 1)
  await click(list + '.part-row')
  assert((await page.locator('.work-actions .primary').count()) === 0)
  await page.reload({ waitUntil: 'networkidle' })
  await shot('15-match', true)
  await openList()
  await click(list + '.filters button:first-child')
  if (nav) await esc()
  for (const id of [1, 2, 3, 4, 5, 8, 26]) {
    await choose(id)
    await top()
    await shot('16-part-' + id, true)
    if (id === 5 || id === 26)
      assert((await loc('.sheet').isVisible()) && (await page.locator('.diagram').count()) === 0)
    if (id === 26) assert((await loc('.selected-cell').getAttribute('aria-label')) === 'E18 — пусто')
  }
  await page.route('**/media/7.jpg', (route) => route.fulfill({ contentType: 'image/jpeg', body: '' }))
  await choose(7)
  await tab(2)
  await loc('.no-photo').waitFor()
  await context.close()
}

try {
  if (!fullDemo)
    console.log('Локальные материалы отсутствуют или неполны. Детальные сценарии демонстрации пропущены.')
  for (const [w, h] of [
    [1366, 768],
    [390, 844],
    [320, 700],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
    [844, 390],
    [700, 320],
  ])
    await run(w, h)
  await run(320, 760, true)
  assert.deepEqual(errors, [])
  console.log(
    'Проверено размеров экрана — 9 и отдельно текст 200%. Снимков — ' +
      shots +
      '. Аудитов axe — ' +
      audits +
      '. Ошибок нет.',
  )
} finally {
  await browser.close()
  await server.close()
}
