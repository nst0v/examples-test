import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const pages = process.argv.includes('--pages')
const server = pages ? null : await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const origin = pages ? 'https://nst0v.github.io/examples-test/' : server.resolvedUrls.local[0]
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  proxy: pages && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined,
})
const errors = []
async function check(width) {
  const page = await browser.newPage({
    viewport: { width, height: 840 },
    isMobile: width < 600,
    hasTouch: width < 600,
    locale: 'ru-RU',
  })
  page.setDefaultTimeout(pages ? 30000 : 6000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (req.url().startsWith('http') && !req.url().startsWith(origin)) errors.push(req.url())
  })
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const order = () => page.evaluate(() => JSON.parse(localStorage.getItem('dsp.builder.v1')).parts[0])
  const fill = async (name, value) => {
    const a = field(name)
    await a.fill(String(value))
    await a.blur()
  }
  const supported = async (select) =>
    select.locator('option:not(:disabled)').evaluateAll((options) => options.map((o) => o.value))
  assert.equal((await page.goto(origin, { timeout: 60000 })).status(), 200)
  await field('Длина распила').waitFor()
  const thickness = field('Толщина плиты')
  assert.deepEqual(await supported(thickness), ['8', '16', '25', '32', '3.2'])
  assert(await field('Номер детали').isVisible())
  assert(await field('Примечание').isVisible())
  for (const [name, key, max] of [
    ['Длина распила', 'b', 2770],
    ['Ширина распила', 'c', 2040],
    ['Количество', 'qty', 9999],
    ['Номер детали', 'id', 9999],
  ]) {
    const initial = (await order())[key]
    for (const bad of [
      '-2',
      '0',
      '1.5',
      '2,5',
      '19e2',
      '+5',
      '7мм',
      '1 00',
      String(max + 1),
      '9'.repeat(60),
    ]) {
      await fill(name, bad)
      assert.equal((await order())[key], initial, name + ' ' + bad)
      assert.equal(await field(name).inputValue(), String(initial))
    }
    for (const bad of ['-12', '1e3', '1.2', '9999999']) {
      const input = field(name)
      await input.focus()
      await input.selectText()
      await input.pressSequentially(bad)
      await input.blur()
      assert.equal((await order())[key], initial, 'Клавиатура ' + name + ' ' + bad)
    }
    await field(name).selectText()
    const canceled = await field(name).evaluate((element) => {
      const items = new DataTransfer()
      items.setData('text/plain', '12\n34')
      return !element.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: items }),
      )
    })
    assert(canceled, 'Две строки из буфера не должны превращаться в одно число')
    await field(name).blur()
    for (const n of [1, max, initial]) {
      await fill(name, n)
      assert.equal((await order())[key], n)
    }
  }
  const material = 'Цвет или артикул ЛДСП'
  const original = await field(material).inputValue()
  await fill(material, 'Д'.repeat(180))
  await fill(material, 'Д'.repeat(181))
  assert.equal(await field(material).inputValue(), 'Д'.repeat(180))
  await thickness.selectOption('3.2')
  assert.equal(await thickness.inputValue(), '16')
  await fill(material, original)
  const edge = page.getByRole('combobox')
  const allSides = page.locator('.cb-edge-grid button').filter({ hasText: 'Все стороны' })
  for (const [t, expected] of [
    ['8', ['', 'L']],
    ['25', ['', 'D']],
    ['32', ['', 'V']],
    ['3.2', ['']],
    ['16', ['', 'L', 'D']],
  ]) {
    await thickness.selectOption(t)
    await button('Кромка').click()
    for (const [side, key] of [
      ['Сверху', 'top'],
      ['Справа', 'right'],
      ['Снизу', 'bottom'],
      ['Слева', 'left'],
    ]) {
      await page.locator('.cb-edge-grid button').filter({ hasText: side }).click()
      assert.equal(await page.locator('.cb-side[aria-pressed=true]').count(), 1)
      assert.equal(await page.locator('.cb-side.cb-' + key).getAttribute('aria-pressed'), 'true')
      assert.deepEqual(await supported(edge), expected, t + ' ' + side)
      for (const code of expected) {
        await edge.selectOption(code)
        assert.equal((await order()).edges[key], code)
      }
    }
    await button('Деталь').click()
    if (t === '3.2') {
      await fill('Цвет ДВПО', 'Белый')
      assert.equal(await thickness.inputValue(), '3.2')
      assert.equal((await order()).decor, 'Оргалит · Белый')
      for (const [name, limit] of [
        ['Длина распила', 2715],
        ['Ширина распила', 1670],
      ]) {
        const initial = await field(name).inputValue()
        await fill(name, limit)
        await fill(name, limit + 1)
        assert.equal(await field(name).inputValue(), String(limit))
        await fill(name, initial)
      }
    }
  }
  await button('Кромка').click()
  await fill('Цвет кромки', '   ')
  await page
    .getByText(/Укажите цвет кромки/)
    .first()
    .waitFor()
  await fill('Цвет кромки', 'в тон')
  await button('Деталь').click()
  await fill('Ширина распила', 54)
  await button('Кромка').click()
  assert.deepEqual(await supported(edge), [''])
  if (await allSides.isEnabled()) {
    await allSides.click()
    assert.deepEqual(await supported(edge), [''])
  }
  await button('Деталь').click()
  await fill('Ширина распила', 55)
  await button('Кромка').click()
  await allSides.click()
  assert.equal(await page.locator('.cb-side[aria-pressed=true]').count(), 4)
  assert.deepEqual(await supported(edge), ['', 'L', 'D'])
  await button('Деталь').click()
  await fill('Ширина распила', 398)
  const type = field('Диаметр × глубина, мм')
  for (const t of ['8', '16', '25', '32', '3.2']) {
    await thickness.selectOption(t)
    await button('Отверстия').click()
    if (t === '3.2') {
      assert(await type.isDisabled())
      assert(await button('Добавить отверстие').isDisabled())
    } else {
      for (const kind of ['face', 'top', 'bottom', 'left', 'right']) {
        await field('Сверление').selectOption(kind)
        const choices = await supported(type)
        assert.equal(choices.length, kind === 'face' ? (t === '8' ? 3 : 9) : t === '8' ? 1 : 3)
        for (const size of choices) {
          await type.selectOption(size)
          const h = (await order()).holes[0]
          assert.equal(h.kind, kind)
          assert.equal(h.diameter + 'x' + h.depth, size)
        }
      }
    }
    await button('Деталь').click()
  }
  await button('Пример').click()
  await button('Полка с четырьмя отверстиями').click()
  await button('Отверстия').click()
  const holes = (await order()).holes
  assert.equal(await button(/^Отверстие \d+$/).count(), 4)
  for (const [i, h] of holes.entries()) {
    const row = button('Отверстие ' + (i + 1))
    await row.click()
    assert.equal(await row.getAttribute('aria-pressed'), 'true')
    assert.equal(await field('От левого края').inputValue(), String(h.x))
    assert.equal(await field('От верхнего края').inputValue(), String(h.y))
    assert.equal(await type.inputValue(), h.diameter + 'x' + h.depth)
    assert.equal(await button('Изменить отверстие ' + (i + 1)).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.cb-offset-x').innerText(), 'X ' + h.x)
    assert.equal(await page.locator('.cb-offset-y').innerText(), 'Y ' + h.y)
  }
  await button('Изменить отверстие 1').click()
  assert.equal(await button('Отверстие 1').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('От левого края').inputValue(), String(holes[0].x))
  assert.equal(await field('От верхнего края').inputValue(), String(holes[0].y))
  for (const [name, key, max] of [
    ['От левого края', 'x', 595.6],
    ['От верхнего края', 'y', 395.6],
  ]) {
    const initial = (await order()).holes[0][key]
    for (const n of [-1, 0, '3,99', max + 0.01, '2e2', '8.500', '8.5.5', '9999999']) {
      await fill(name, n)
      assert.equal((await order()).holes[0][key], initial, name + ' ' + n)
    }
    for (const n of [4, '8,5', '8.5', max, initial]) {
      await fill(name, n)
      assert.equal((await order()).holes[0][key], Number(String(n).replace(',', '.')))
    }
  }
  await button(/^Скачать( заказ)?$/).click()
  await page.getByText('Контакты и упаковка', { exact: true }).click()
  const zip = button('Excel и эскизы в ZIP')
  for (const [name, bad, good] of [
    ['Фамилия и имя', '111', 'Иванов Иван'],
    ['Телефон', '+7 123', '+7 (999) 123-45-67'],
    ['Электронная почта', 'a@b', 'ivanov@example.org'],
  ]) {
    await fill(name, bad)
    assert(await zip.isDisabled())
    await fill(name, good)
    assert(await zip.isEnabled())
  }
  await field('Нужна упаковка').uncheck()
  assert.equal(await field('Нужна упаковка').isChecked(), false)
  assert(!JSON.stringify(await order()).includes('ivanov@example.org'))
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log(
    width,
    'px · ввод чисел, 5 толщин, 4 стороны, все виды сверления, контакты и упаковка проверены.',
  )
  await page.close()
}
try {
  await Promise.all([check(1366), check(390)])
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
