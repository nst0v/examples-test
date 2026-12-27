import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright'
import sharp from 'sharp'
import XLSX from 'xlsx'
import { createServer } from 'vite'

// Use only the constructor and files generated in this test, even when private data/ exists.
const server = await createServer({
  mode: 'pages',
  publicDir: false,
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, open: false },
})
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
)
const errors = []

function checkWorkbook(bytes) {
  assert.equal(Buffer.from(bytes.slice(0, 8)).toString('hex'), 'd0cf11e0a1b11ae1', 'BIFF8 XLS')
  const sheet = XLSX.read(bytes, { type: 'array' }).Sheets['1']
  assert.deepEqual(
    ['A11', 'B11', 'C11', 'D11', 'E11', 'G11', 'I11', 'J11'].map((addr) => sheet[addr]?.v),
    [1, 598, 398, 2, 16, 'Эскиз', 'DD', 'DD'],
  )
}

async function checkJpeg(bytes) {
  const { format, width, height } = await sharp(bytes).metadata()
  assert.deepEqual([format, width, height], ['jpeg', 3508, 2480])
}

async function run(width, height) {
  const mobile = width < 600
  const page = await browser.newPage({
    viewport: { width, height },
    locale: 'ru-RU',
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (err) => errors.push(err.message))
  const origin = server.resolvedUrls.local[0]
  page.on('request', (req) => {
    const url = req.url()
    if (url.startsWith('http') && (!url.startsWith(origin) || /\/(?:data|media)\//.test(url)))
      errors.push(url)
  })
  const button = (name, area = page) => area.getByRole('button', { name, exact: typeof name === 'string' })
  const field = (name) => page.getByRole('textbox', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const menu = page.locator('.part-menu')
  const issue = (text) => page.locator('.cb-issue').filter({ hasText: text }).first().waitFor()
  const order = () => page.evaluate(() => JSON.parse(localStorage.getItem('dsp.builder.v1')))
  // Only the board inside the preview is a placement surface.
  const board = page.getByRole('region', { name: 'Вид детали' }).locator('.cb-board')
  const widthIs = async (value) =>
    page.waitForFunction(
      (expected) => document.querySelector('[aria-label="Ширина распила"]')?.value === expected,
      value,
    )
  const open = (name) => button(name).click()
  let actionY
  const steps = ['Деталь', 'Кромка', 'Отверстия']
  const actions = ['Далее: кромка', 'Далее: отверстия', 'Проверить заказ']
  async function checkStep(index) {
    for (const [i, step] of steps.entries()) {
      assert.equal(await button(step).getAttribute('aria-expanded'), String(index === i), step)
      assert.equal(await button(actions[i]).count(), Number(index === i), actions[i])
    }
    const box = await button(actions[index]).boundingBox()
    assert(box && box.y > 0 && box.y + box.height <= height + 1, 'Кнопка вне экрана')
    actionY ??= box.y
    assert(Math.abs(box.y - actionY) <= 1, 'При смене шага сместилась кнопка')
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  async function layout(state) {
    const fits = await page.evaluate(async () => {
      await document.fonts.ready
      const root = document.documentElement
      const modal = document.querySelector('dialog[open]')
      return (
        root.scrollWidth <= root.clientWidth + 1 && (!modal || modal.scrollWidth <= modal.clientWidth + 1)
      )
    })
    assert(fits, width + 'px · ' + state + ' · горизонтальная прокрутка')
  }
  async function getFile(name, ext) {
    const [download] = await Promise.all([page.waitForEvent('download'), button(name, dialog).click()])
    assert(download.suggestedFilename().endsWith(ext))
    return readFile(await download.path())
  }

  await page.goto(origin)
  await button('Деталь № 1').waitFor()
  await layout('Деталь')
  await checkStep(0)
  assert(await board.isVisible(), width + 'px · деталь не видна')
  const measurement = page.getByRole('group', { name: 'Расчёт готовых размеров в миллиметрах' })
  assert.deepEqual(await measurement.locator('strong').allTextContents(), ['599,6', '399,6'])
  const title = button('Деталь № 1')
  await title.press('ArrowDown')
  await menu.locator('button:focus').waitFor()
  assert(await button('Добавить деталь', menu).evaluate((el) => el === document.activeElement))
  for (const item of await menu.locator('button:visible').all()) {
    assert(await item.evaluate((el) => el === document.activeElement))
    await page.keyboard.press('ArrowDown')
  }
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert(await title.evaluate((el) => el === document.activeElement))
  await field('Количество').fill('2')
  await open('Эскиз для печати')
  await dialog.getByRole('img').evaluate((img) => img.decode())
  await layout('Эскиз')
  if (!mobile) await checkJpeg(await getFile('Скачать JPEG', '.jpg'))
  await close()
  await open(/^Скачать( заказ)?$/)
  await layout('Выгрузка')
  if (!mobile) {
    const book = await getFile('Скачать только Excel', '.xls')
    checkWorkbook(book)
    const zip = unzipSync(await getFile('Excel и эскизы в ZIP', '.zip'))
    const paths = Object.keys(zip)
    assert.equal(paths.length, 2)
    checkWorkbook(zip[paths.find((k) => k.endsWith('.xls'))])
    await checkJpeg(zip['Эскизы/Деталь 1.jpg'])
    await close()

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open('Открыть Excel')])
    await chooser.setFiles({
      name: 'повторный импорт.xls',
      mimeType: 'application/vnd.ms-excel',
      buffer: book,
    })
    await open('Заменить текущий заказ')
    assert.equal(await field('Количество').inputValue(), '2')
    assert.equal(await field('Ширина распила').inputValue(), '398')
    assert.equal(await field('Длина распила').inputValue(), '598')
    await issue(/Нужен эскиз/)
    assert.equal(await button(/Изменить отверстие/).count(), 0)
  } else await close()

  await open('Деталь № 1')
  await button('Примеры', menu).click()
  await open(/№ 7 · Отверстия за краем/)
  await issue(/2 отверстия · № 3, 4.*за краем.*79,4/s)
  assert.equal(await page.locator('.cb-bore.cb-problem').count(), 2)
  await layout('Выход за край')
  const broken = await order()
  await button('Показать отверстие').first().click()
  await checkStep(2)
  assert.equal(await button('Отверстие 3').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('От верхнего края').getAttribute('aria-invalid'), 'true')
  assert.deepEqual(await order(), broken, 'Переход к ошибке изменил данные заказа')
  await open('Проверить заказ')
  await button('Перейти к ошибке', dialog).waitFor()
  await dialog.getByText('Деталь № 7', { exact: true }).waitFor()
  await dialog.getByText(/2 отверстия · № 3, 4/).waitFor()
  await button('Показать отверстие № 4', dialog).click()
  assert.equal(await button('Отверстие 4').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await order(), broken)
  await open('Деталь')
  await open(/^Скачать( заказ)?$/)
  await button('Перейти к ошибке', dialog).waitFor()
  assert.equal(
    await dialog.getByRole('button', { name: /Скачать|ZIP|Excel/ }).count(),
    0,
    'Экспорт с ошибкой сверления',
  )
  await close()
  await field('Ширина распила').fill('406')
  await issue(/пересекает край.*3,4/s)
  await field('Ширина распила').fill('428')
  await issue(/Проверьте отступ/)
  await open('Отменить действие')
  await widthIs('406')
  await open('Вернуть действие')
  await widthIs('428')
  await page.reload()
  await widthIs('428')
  await open('Далее: кромка')
  await checkStep(1)
  await page.getByRole('combobox').selectOption('L')
  await layout('Кромка')
  await open('Далее: отверстия')
  await checkStep(2)
  await layout('Присадка')
  await open('Добавить отверстие')
  await open('Добавить по центру')
  assert.equal(await button(/Изменить отверстие/).count(), 5)
  await field('От левого края').fill('250')
  await open('Удалить отверстие 5')
  assert.equal(await button(/Изменить отверстие/).count(), 4)
  await open('Деталь № 7')
  await layout('Меню детали')
  assert.equal(await dialog.count(), 0)
  await button('Добавить деталь', menu).click()
  await button('Деталь № 8').waitFor()
  await layout('Пустая деталь')
  await field('Длина распила').fill('410')
  await field('Ширина распила').fill('250')
  await open(/^Сверху · /)
  await page.getByRole('combobox').selectOption('D')
  await open('Применить ко всем сторонам')
  await open('Далее: отверстия')
  await open('Добавить отверстие')
  await board.click()
  await button('Изменить отверстие 1').waitFor()
  assert(Math.abs(Number(await field('От левого края').inputValue()) - 206) <= 3)
  assert(Math.abs(Number(await field('От верхнего края').inputValue()) - 126) <= 3)
  await layout('Новое отверстие')
  const pair = await order()
  assert.equal(pair.parts.length, 2)
  await open('Деталь № 8')
  await button('Детали заказа', menu).click()
  await layout('Список деталей')
  await button(/^№ 7 · /, dialog).click()
  await open('Деталь № 7')
  await button('Удалить', menu).click()
  await button('Удалить', dialog).click()
  assert.deepEqual((await order()).parts, [pair.parts[1]])
  await open('Отменить')
  assert.deepEqual((await order()).parts, pair.parts)
  await open('Вернуть действие')
  assert.deepEqual((await order()).parts, [pair.parts[1]])
  await open('Отменить действие')
  assert.deepEqual((await order()).parts, pair.parts)
  await page.close()
}
try {
  await server.listen()
  for (const [w, h] of [
    [1920, 1080],
    [1366, 768],
    [390, 844],
    [320, 700],
  ])
    await run(w, h)
  assert.deepEqual(errors, [])
  console.log('Конструктор · XLS, JPEG, ZIP, импорт, сверление и адаптивная вёрстка проверены.')
} finally {
  await browser.close()
  await server.close()
}
