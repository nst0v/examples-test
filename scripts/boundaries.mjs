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
  await page.route(/^https?:/, (route) => {
    const req = route.request()
    if (req.method() !== 'GET' || !req.url().startsWith(origin)) {
      errors.push('Заблокирован запрос за пределами демонстрации')
      return route.abort()
    }
    return route.continue()
  })
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const step = async (id) => {
    const header = page.locator(`.step-trigger[aria-controls="step-${id}"]`)
    await header.click()
    await page.locator(`#step-${id}`).waitFor()
    assert.equal(await header.getAttribute('aria-expanded'), 'true')
    assert.equal(await page.locator('.step-trigger[aria-expanded=true]').count(), 1)
  }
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
    const numberField = field(name)
    if (width < 600) await numberField.tap()
    else await numberField.click()
    assert(
      await numberField.evaluate((input) => input.selectionStart === input.selectionEnd),
      name + ' — при нажатии число не должно выделяться целиком',
    )
    await numberField.blur()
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
  await fill('Примечание', 'А'.repeat(180))
  await fill('Примечание', 'Б'.repeat(181))
  assert.equal(await field('Примечание').inputValue(), 'А'.repeat(180))
  await fill('Примечание', '')
  const material = 'Цвет или артикул ЛДСП'
  await button('Ввести вручную').click()
  const original = await field(material).inputValue()
  await fill(material, 'Д'.repeat(180))
  await fill(material, 'Д'.repeat(181))
  assert.equal(await field(material).inputValue(), 'Д'.repeat(180))
  await thickness.selectOption('3.2')
  assert.equal(await thickness.inputValue(), '16')
  await fill(material, original)
  await button('Выбрать из палитры').click()
  await page.getByRole('dialog', { name: 'Палитра ЛДСП' }).waitFor()
  await page.keyboard.press('Escape')
  const edge = page.getByLabel(/^Кромка · /)
  for (const [t, expected] of [
    ['8', ['', 'L']],
    ['25', ['', 'D']],
    ['32', ['', 'V']],
    ['3.2', ['']],
    ['16', ['', 'L', 'D']],
  ]) {
    await thickness.selectOption(t)
    await step('edge')
    for (const [side, key] of [
      ['Сверху', 'top'],
      ['Справа', 'right'],
      ['Снизу', 'bottom'],
      ['Слева', 'left'],
    ]) {
      await page.locator('.cb-edge-grid button').filter({ hasText: side }).click()
      assert.equal(await edge.getAttribute('aria-label'), 'Кромка · ' + side.toLowerCase())
      assert.equal(await page.locator('.cb-side.cb-hot[aria-pressed=true]').count(), 1)
      assert.deepEqual(await supported(edge), expected, t + ' ' + side)
      for (const code of expected) {
        await edge.selectOption(code)
        assert.equal((await order()).edges[key], code)
        const band = page.locator('.cb-side.cb-hot')
        assert.equal(await band.getAttribute('data-edge'), code)
        assert.equal(await page.locator('.cb-edge-grid [aria-pressed=true]').getAttribute('data-edge'), code)
        if (!code) {
          assert.equal(await band.locator('em').count(), 0)
          assert.equal(await band.getAttribute('title'), null)
          assert.equal(await band.getAttribute('aria-label'), side + ' · Без кромки')
          assert.equal(await page.locator('.cb-edge-grid [aria-pressed=true]').innerText(), side)
        }
        assert.equal(
          await band.locator('span').evaluate((el) => getComputedStyle(el).borderStyle),
          code ? 'solid' : 'dashed',
        )
      }
    }
    await step('size')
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
  await step('edge')
  await fill('Цвет кромки', '   ')
  await page.locator('.report').getByText('Укажите цвет кромки').waitFor()
  await fill('Цвет кромки', 'в тон')
  await step('size')
  await fill('Ширина распила', 54)
  await step('edge')
  assert.deepEqual(await supported(edge), [''])
  const allSides = page.locator('.cb-edge-grid').getByRole('button', { name: 'Все стороны' })
  assert(await allSides.isDisabled())
  await step('size')
  await fill('Ширина распила', 55)
  await step('edge')
  assert.deepEqual(await supported(edge), ['', 'L', 'D'])
  assert(await allSides.isEnabled())
  await step('size')
  await fill('Ширина распила', 398)
  const type = field('Диаметр × глубина, мм')
  for (const t of ['8', '16', '25', '32', '3.2']) {
    await thickness.selectOption(t)
    await step('holes')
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
    await step('size')
  }
  await button('Пример').click()
  await button('Полка с четырьмя отверстиями').click()
  await step('holes')
  const rows = page.locator('.hole-row button[aria-pressed]')
  const holes = (await order()).holes
  assert.deepEqual(
    holes.map(({ x, y }) => [x, y]),
    [
      [44, 40],
      [556, 40],
      [44, 360],
      [556, 360],
    ],
  )
  assert.equal(await rows.count(), holes.length)
  for (const [index, hole] of holes.entries()) {
    await rows.nth(index).press('Enter')
    assert.equal(await rows.nth(index).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.hole-row button[aria-pressed=true]').count(), 1)
    assert.equal(await field('От левого края').inputValue(), String(hole.x))
    assert.equal(await field('От верхнего края').inputValue(), String(hole.y))
  }
  await rows.first().click()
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
  await button('Оформить заказ').click()
  await button('Отправить заказ').waitFor()
  const zip = button('Расчет и эскизы')
  for (const [name, bad, good] of [
    ['Фамилия, имя, отчество', '111', 'Иванов Иван'],
    ['Телефон', '+7 123', '+7 (999) 123-45-67'],
    ['Электронная почта', 'a@b', 'ivanov@example.org'],
  ]) {
    await fill(name, bad)
    assert(await zip.isDisabled())
    await button('Отправить заказ').click()
    await field(name).and(page.locator(':focus')).waitFor()
    assert.equal(await field(name).getAttribute('aria-invalid'), 'true')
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
