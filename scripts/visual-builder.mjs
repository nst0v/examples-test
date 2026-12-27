import { preview } from 'vite'
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const out = process.env.SHOTS || 'screenshots/builder'
const host = process.env.BUILDER_URL
const server = host ? null : await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  proxy: host && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined,
})
const errors = []
await mkdir(out, { recursive: true })
async function run(width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: 'ru-RU',
    isMobile: width < 600,
    hasTouch: width < 600,
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(7500)
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  let primaryY
  const take = async (label) => {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})))
    })
    const metrics = await page.evaluate(() => {
      const footer = document.querySelector('.next-action').getBoundingClientRect()
      const fields = document.querySelectorAll('.cb-form input, .cb-form select, .cb-form .issue-link')
      const blocked = [...fields].filter((field) => {
        const rect = field.getBoundingClientRect()
        return rect.bottom > footer.top + 1 || rect.top < 0
      })
      return {
        width: document.documentElement.scrollWidth,
        buttonY: document.querySelector('.next').getBoundingClientRect().top,
        blocked: blocked.map((field) => field.getAttribute('aria-label') || field.innerText),
      }
    })
    primaryY ??= metrics.buttonY
    assert.equal(metrics.width, width)
    assert.equal(metrics.buttonY, primaryY)
    assert(metrics.buttonY < height)
    assert.deepEqual(metrics.blocked, [], width + ' px · ' + label + ' · перекрытые поля')
    console.log(width, label)
    await page.screenshot({ path: out + '/' + width + '-' + label + '.png' })
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    for (const v of audit.violations)
      errors.push([width, label, v.id, v.nodes.map((n) => [n.target, n.failureSummary])])
  }
  await page.goto(host || server.resolvedUrls.local[0], { waitUntil: 'networkidle' })
  await button('Деталь').waitFor()
  await take('1-part')
  await button('Далее: кромка').click()
  await take('2-edge')
  await button('Далее: отверстия').click()
  await take('3-holes')
  await button('Пример').click()
  await button(/№ 7 ·/).click()
  await button('Показать отверстие').click()
  await take('4-error')
  await button('Проверить заказ').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await context.close()
}
try {
  await Promise.all(
    [
      [1366, 768],
      [390, 844],
      [1920, 1080],
    ].map(([w, h]) => run(w, h)),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
