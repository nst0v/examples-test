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

async function checkMaterial(page) {
  const trigger = page.locator('button.palette-trigger[aria-haspopup="dialog"]')
  const palette = page.getByRole('dialog', { name: 'Палитра ЛДСП', exact: true })
  const search = palette.getByRole('searchbox')
  const cards = palette.locator('button.palette-item[aria-pressed]')
  const label = (name) => new RegExp(name.replaceAll(' ', '[\\s·]*'))
  const option = (name) => cards.filter({ hasText: label(name) })
  const oak = 'Дуб Бардолино H1145 ST10'
  const walnut = 'Орех Линкольн H1714 ST19'
  async function selected(name) {
    await palette.waitFor({ state: 'hidden' })
    assert.match(await trigger.innerText(), label(name))
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('dsp.builder.v1')).parts[0].decor),
      name,
    )
  }
  await trigger.click()
  await search.waitFor()
  assert.equal(await cards.count(), 134)
  assert.equal(await cards.filter({ hasText: 'Влагостойкий' }).count(), 2)
  const first = [oak, 'Белый классический W960 ST7', 'Графит U961 ST7', walnut]
  for (const [i, name] of first.entries()) {
    const text = await cards.nth(i).innerText()
    assert.match(text, label(name))
    assert.match(text, /\b16\b/)
  }
  assert.equal(await option(oak).getAttribute('aria-pressed'), 'true')
  await search.fill('орех')
  assert.equal(await option(oak).count(), 0)
  await option(walnut).click()
  await selected(walnut)
  await trigger.click()
  assert.equal(await option(walnut).getAttribute('aria-pressed'), 'true')
  await search.fill('графит')
  await option('Графит U961 ST7').waitFor()
  assert.equal(await option(walnut).count(), 0)
  await search.press('Escape')
  await selected(walnut)
  await trigger.click()
  const green = palette.getByRole('button', { name: 'Зелёный', exact: true })
  const ticks = palette.locator('.palette-tones svg')
  await green.click()
  assert.equal(await green.getAttribute('aria-pressed'), 'true')
  assert.equal(await ticks.count(), 1)
  assert.equal(await green.locator('svg').isVisible(), true)
  assert.equal(await search.inputValue(), 'Зелёный')
  assert.equal(await option('Зеленый еловый').count(), 1)
  assert.equal(await option(walnut).count(), 0)
  await search.fill('белый')
  assert.equal(await ticks.count(), 1)
  assert.equal(await green.getAttribute('aria-pressed'), 'false')
  assert.equal(
    await palette.getByRole('button', { name: 'Белый', exact: true }).locator('svg').isVisible(),
    true,
  )
  await green.click()
  await green.click()
  assert.equal(await ticks.count(), 0)
  assert.equal(await cards.count(), 134)
  await palette.getByRole('checkbox', { name: 'Влагостойкие' }).check()
  assert.equal(await cards.count(), 2)
  await option('U708 ST9').click()
  const resistant = 'U708 ST9 влагостойкий'
  await selected(resistant)
  await page.keyboard.press('Control+z')
  await selected(walnut)
  await page.keyboard.press('Control+Shift+z')
  await selected(resistant)
  await trigger.click()
  await search.fill('H1145')
  await option(oak).waitFor()
  await search.press('ArrowDown')
  await page.keyboard.press('Enter')
  await selected(oak)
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
  await page.route(/^https?:/, (route) => {
    const req = route.request()
    if (req.method() !== 'GET' || !req.url().startsWith(origin) || /\/(?:data|media)\//.test(req.url())) {
      errors.push('Заблокирован запрос за пределами локальной демонстрации')
      return route.abort()
    }
    return route.continue()
  })
  const button = (name, area = page) => area.getByRole('button', { name, exact: typeof name === 'string' })
  const field = (name) => page.getByRole('textbox', { name, exact: true })
  const dialog = page.getByRole('dialog')
  // Only the board inside the preview is a placement surface.
  const preview = page.getByRole('region', { name: 'Вид детали' })
  const board = preview.locator('.cb-board')
  const bores = preview.locator('.cb-bore')
  const rows = page.locator('.hole-row button[aria-pressed]')
  const partMenu = page.locator('.part-menu')
  const report = page.locator('.report')
  const title = 'Центр отверстия за краем'
  const detail = 'Ось снизу выходит за край на 79,4 мм.'
  const step = (id) => page.locator(`.step-trigger[aria-controls="step-${id}"]`)
  async function currentStep(id) {
    await page.locator(`#step-${id}`).waitFor()
    assert.equal(await step(id).getAttribute('aria-expanded'), 'true')
    assert.equal(await page.locator('.step-trigger[aria-expanded="true"]').count(), 1)
    assert.equal(await page.locator('.step-trigger[aria-expanded="false"]').count(), 2)
  }
  async function selectedHole(index) {
    await currentStep('holes')
    await rows.nth(index - 1).waitFor()
    assert.equal(await rows.nth(index - 1).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.hole-row button[aria-pressed=true]').count(), 1)
    assert.equal(await bores.count(), await rows.count())
    assert.equal(await preview.locator('.cb-bore.cb-selected').count(), 1)
    const bore = preview.locator('.cb-bore.cb-selected')
    assert.equal(await bore.getAttribute('aria-pressed'), 'true')
    assert.equal(await bore.locator('.cb-index').textContent(), String(index))
  }
  async function issueText(area, title, detail) {
    await area.getByText(title, { exact: true }).first().waitFor()
    await area.getByText(detail, { exact: true }).first().waitFor()
  }
  async function issueSelected() {
    await selectedHole(3)
    assert.equal(await field('От левого края').inputValue(), '8')
    assert.equal(await field('От верхнего края').inputValue(), '407')
    assert.equal(await field('От верхнего края').getAttribute('aria-invalid'), 'true')
    const error = await field('От верхнего края').evaluate(
      (input) => document.getElementById(input.getAttribute('aria-describedby'))?.textContent,
    )
    assert.equal(error, title)
    await page.locator('.hole-issue').getByText(detail, { exact: true }).waitFor()
    assert.equal(await rows.nth(2).getAttribute('title'), title)
    assert.equal(await rows.nth(3).getAttribute('title'), title)
    assert.equal(await page.locator('.hole-row.error').count(), 4)
    await bores.nth(2).getByText('X 8', { exact: true }).waitFor()
    await bores.nth(2).getByText('Y 407', { exact: true }).waitFor()
  }
  async function checkWidth(cut, edges, final) {
    const row = page.locator('.dimensions tbody tr').filter({ hasText: 'Ширина' })
    assert.deepEqual(await row.locator('td').allTextContents(), [cut, '+', edges, '=', final])
  }
  const widthIs = async (value) =>
    page.waitForFunction(
      (expected) => document.querySelector('[aria-label="Ширина распила"]')?.value === expected,
      value,
    )
  const open = (name) => button(name).click()
  const close = async () => {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  async function layout(state) {
    const fits = await page.evaluate(async () => {
      await document.fonts.ready
      const containers = document.querySelectorAll('html, .cb-layout, .steps, .part-menu, dialog[open]')
      return [...containers].every((el) => el.scrollWidth <= el.clientWidth + 1)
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
  await currentStep('size')
  assert.equal(await field('Номер детали').inputValue(), '1')
  assert.equal(await field('Примечание').inputValue(), '')
  await layout('Размеры')
  await checkWidth('398', '0,8 + 0,8', '399,6')
  assert(await board.isVisible(), width + 'px · деталь не видна')
  assert.equal(await bores.count(), 4)
  await step('holes').click()
  await open('Проверить заказ')
  await button('К оформлению', dialog).waitFor()
  assert.equal(await dialog.locator('.pitch-review').count(), 0)
  await close()
  await step('size').click()
  if (!mobile) {
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('dsp.builder.v1')))
    const restore = async (order) => {
      await page.evaluate((o) => localStorage.setItem('dsp.builder.v1', JSON.stringify(o)), order)
      await page.reload()
      await button('Деталь № 1').waitFor()
      return (await saved()).parts[0]
    }
    const fresh = await saved()
    const old = structuredClone(fresh)
    delete old.demoVersion
    const shelf = old.parts[0]
    shelf.holes.forEach((h, i) => (h.x = i % 2 ? 564 : 36))
    assert.deepEqual(await restore({ ...old, demo: false }), shelf)
    const edited = { ...shelf, note: 'Мой заказ' }
    assert.deepEqual(await restore({ ...old, parts: [edited] }), edited)
    await open('Оформить заказ')
    await dialog.locator('.pitch-review summary').filter({ hasText: '528 мм' }).click()
    await dialog.locator('.pitch-review li').filter({ hasText: 'отверстия 1 и 2' }).waitFor()
    await layout('Шаг по длине')
    await close()
    assert.deepEqual(await restore(old), fresh.parts[0])
    assert.deepEqual(await restore({ ...fresh, parts: [shelf] }), shelf)
    await restore(fresh)
  }
  await checkMaterial(page)
  await button('Деталь № 1').press('Enter')
  await button('Примеры', partMenu).waitFor()
  // Skip mobile-only items on desktop. Arrow keys must visit every visible
  // action and wrap around without leaving the menu.
  const choices = partMenu.locator('button:visible')
  const focused = page.locator(':focus')
  const count = await choices.count()
  for (let i = 0; i <= count; i++) {
    await page.keyboard.press('ArrowDown')
    await choices
      .nth(i % count)
      .and(focused)
      .waitFor()
  }
  await page.keyboard.press('ArrowUp')
  await choices.last().and(focused).waitFor()
  await page.keyboard.press('Escape')
  await partMenu.waitFor({ state: 'hidden' })
  assert(await button('Деталь № 1').evaluate((el) => document.activeElement === el))
  await step('edge').press('Space')
  await currentStep('edge')
  await step('size').press('Enter')
  await currentStep('size')
  const right = board.locator('.cb-right')
  if (mobile) {
    await field('Примечание').scrollIntoViewIfNeeded()
    assert(await page.locator('.cb-layout').evaluate((el) => el.scrollTop > 0))
    await right.tap()
  } else {
    await right.hover()
    await right.locator('em').filter({ hasText: 'Справа' }).waitFor()
    await right.click()
  }
  await currentStep('edge')
  assert.equal(await right.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByLabel('Кромка · справа').inputValue(), 'D')
  assert.equal(await page.locator('.edge-right').getAttribute('aria-pressed'), 'true')
  assert.equal(await board.locator('.cb-side em:visible').count(), 4)
  assert(
    await board.locator('.cb-side em').evaluateAll((labels) =>
      labels.every((el) => {
        const { left, right, width, height } = el.getBoundingClientRect()
        return left >= 0 && right <= innerWidth && width > height
      }),
    ),
    'Подписи кромок горизонтальные и помещаются в экран',
  )
  assert(
    await board
      .locator('.cb-measure i')
      .evaluateAll(
        (tips) =>
          tips.length === 4 &&
          tips.every((el) => getComputedStyle(el, '::before').clipPath.startsWith('polygon')),
      ),
    'Стрелки на концах обеих размерных линий',
  )
  await step('size').click()
  await field('Количество').fill('2')
  const sketch = button('Скачать эскиз')
  assert(await sketch.getByText('Скачать эскиз', { exact: true }).isVisible())
  assert(
    await sketch.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return (
        left >= 0 &&
        right <= innerWidth &&
        top >= 0 &&
        bottom <= innerHeight &&
        el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
      )
    }),
    width + 'px · кнопка эскиза должна оставаться видимой после прокрутки',
  )
  if (mobile) await sketch.tap()
  else await sketch.press('Enter')
  await dialog.getByRole('img').evaluate((img) => img.decode())
  await layout('Эскиз')
  if (!mobile) await checkJpeg(await getFile('Скачать JPEG', '.jpg'))
  await close()
  await open('Оформить заказ')
  await layout('Выгрузка')
  assert.equal(await dialog.locator('.pitch-review').count(), 0)
  let book
  if (!mobile) {
    book = await getFile('Скачать только расчет в Excel', '.xls')
    checkWorkbook(book)
    const zip = unzipSync(await getFile('Расчет и эскизы', '.zip'))
    const paths = Object.keys(zip)
    assert.equal(paths.length, 2)
    checkWorkbook(zip[paths.find((k) => k.endsWith('.xls'))])
    await checkJpeg(zip['Эскизы/Деталь 1.jpg'])
  }

  // The demonstration must build a real bundle without starting a download or sending the form.
  const unexpectedDownload = () => errors.push('Демо запустило скачивание без запроса')
  page.on('download', unexpectedDownload)
  const send = button('Отправить заказ', dialog).and(page.locator('.send-order'))
  const contacts = [
    ['Фамилия, имя, отчество', 'Иванов Иван Иванович'],
    ['Телефон', '+7 (999) 123-45-67'],
    ['Электронная почта', 'ivanov@example.org'],
  ]
  await send.click()
  await field(contacts[0][0]).and(focused).waitFor()
  for (const [name] of contacts) assert.equal(await field(name).getAttribute('aria-invalid'), 'true')
  await layout('Обязательные поля')
  for (const [name, value] of contacts) await field(name).fill(value)
  await dialog.getByRole('checkbox', { name: 'Нужна упаковка' }).uncheck()
  await send.click()
  await dialog.getByText('Заказ подготовлен', { exact: true }).waitFor()
  await dialog.locator('.order-success').filter({ hasText: 'Письмо не отправлено' }).waitFor()
  await dialog.getByText('Без упаковки', { exact: true }).waitFor()
  await layout('Заказ подготовлен')
  assert(
    await page.evaluate((fields) => {
      const storage = JSON.stringify(localStorage)
      return fields.every(([, value]) => !storage.includes(value))
    }, contacts),
    'Контакты сохранены в localStorage',
  )
  page.off('download', unexpectedDownload)
  if (!mobile) {
    const zip = unzipSync(await getFile('Скачать комплект в ZIP', '.zip'))
    await checkJpeg(zip['Эскизы/Деталь 1.jpg'])
    const sheet = XLSX.read(zip[Object.keys(zip).find((key) => key.endsWith('.xls'))]).Sheets['1']
    assert(['C5', 'I5', 'G5'].every((addr, i) => sheet[addr]?.v === contacts[i][1]))
    assert.equal(sheet.J8.v, 'НЕТ')
  }
  await button('Готово', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  if (!mobile) {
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
    await report.getByText('Нужен эскиз').waitFor()
    assert.equal(await bores.count(), 0)
  }

  await open('Деталь № 1')
  await button('Примеры', partMenu).click()
  await open(/№ 7 · Отверстия за краем/)
  await currentStep('size')
  await checkWidth('326', '0,8 + 0,8', '327,6')
  await issueText(report, title + ' · № 3, 4', detail)
  const summary = step('holes').locator('.step-summary')
  await summary.getByText(title + ' · № 3, 4', { exact: true }).waitFor()
  assert((await summary.innerText()).includes('4 отверстия'))
  assert.equal(await bores.count(), 4)
  assert.equal(await preview.locator('.cb-bore.cb-problem').count(), 4)
  for (const index of [2, 3]) {
    assert((await bores.nth(index).getAttribute('aria-label')).includes(title))
    assert((await bores.nth(index).getAttribute('title')).includes(title))
  }
  await layout('Выход за край')
  await button('Показать отверстие', report).click()
  await issueSelected()
  await layout('Переход к отверстию из отчёта')
  await bores.nth(3).click()
  await selectedHole(4)
  assert.equal(await field('От левого края').inputValue(), '742')
  await step('size').click()
  await currentStep('size')
  await open('Оформить заказ')
  await button('Перейти к ошибке', dialog).waitFor()
  const issues = dialog.locator('.order-list button').filter({ hasText: title })
  assert.equal(await issues.count(), 2)
  for (const [i, n] of [3, 4].entries()) await issueText(issues.nth(i), title + ' · № ' + n, detail)
  assert.equal(
    await dialog.getByRole('button', { name: /Скачать|Расчет и эскизы|ZIP|Excel|Отправить заказ/ }).count(),
    0,
    'Экспорт с ошибкой сверления',
  )
  await button('Перейти к ошибке', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  await issueSelected()
  await step('size').click()
  await field('Ширина распила').fill('406')
  await issueText(
    report,
    'Отверстие пересекает край · № 3, 4',
    'С учётом радиуса отверстие выходит за край снизу на 3,4 мм.',
  )
  await checkWidth('406', '0,8 + 0,8', '407,6')
  await field('Ширина распила').fill('428')
  await issueText(
    report,
    'Проверьте отступ слева · № 1, 3',
    'До оси 8 мм. От края с кромкой нужно минимум 8,5 мм.',
  )
  assert.equal(await preview.locator('.cb-bore.cb-problem').count(), 4)
  await checkWidth('428', '0,8 + 0,8', '429,6')
  await open('Отменить действие')
  await widthIs('406')
  await open('Вернуть действие')
  await widthIs('428')
  await page.keyboard.press('Control+z')
  await widthIs('406')
  await page.keyboard.press('Control+Shift+z')
  await widthIs('428')
  await page.reload()
  await widthIs('428')
  await open('Далее: кромка')
  await currentStep('edge')
  const edge = page.getByLabel(/^Кромка · /)
  await edge.selectOption('L')
  await checkWidth('428', '0,4 + 0,8', '429,2')
  await layout('Кромка')
  await open('Далее: отверстия')
  await currentStep('holes')
  await layout('Присадка')
  await open('Добавить отверстие')
  await button('Добавить по центру').waitFor()
  await page.keyboard.press('Escape')
  await button('Добавить отверстие').waitFor()
  assert.equal(await bores.count(), 4)
  await open('Добавить отверстие')
  await open('Добавить по центру')
  await selectedHole(5)
  assert.equal(await bores.count(), 5)
  await field('От левого края').fill('250')
  await field('От левого края').press('Enter')
  await open('Удалить отверстие 5')
  assert.equal(await bores.count(), 4)
  assert.equal(await rows.count(), 4)
  await open('Отменить действие')
  assert.equal(await bores.count(), 5)
  await rows.nth(4).press('Enter')
  await selectedHole(5)
  assert.equal(await field('От левого края').inputValue(), '250')
  await open('Вернуть действие')
  assert.equal(await bores.count(), 4)
  await button('Проверить заказ', page.locator('.step-action')).click()
  await button('Перейти к ошибке', dialog).waitFor()
  assert.equal(await button('Скачать черновик', dialog).count(), 0)
  await close()
  await open('Скачать эскиз')
  assert.equal(await button('Скачать JPEG', dialog).count(), 0)
  await button('Показать отверстие', dialog).waitFor()
  await close()
  // Correct both offsets explicitly. A request outside the editor's scope
  // should still allow a draft, but must never enable a production order.
  for (const [i, x] of ['10', '740', '10', '740'].entries()) {
    await rows.nth(i).click()
    await field('От левого края').fill(x)
    await field('От левого края').press('Enter')
  }
  await report.getByText('Деталь без замечаний').waitFor({ state: 'attached' })
  await step('size').click()
  await field('Примечание').fill('Скруглить угол')
  await open('Оформить заказ')
  await button('Скачать черновик', dialog).click()
  await button('Расчет и эскизы', dialog).waitFor()
  assert.equal(await button('Отправить заказ', dialog).count(), 0)
  assert(await button('Скачать только расчет в Excel', dialog).isEnabled())
  await close()
  await open('Деталь № 7')
  await layout('Список деталей')
  await button('Добавить деталь', partMenu).click()
  await button('Деталь № 8').waitFor()
  await currentStep('size')
  await layout('Пустая деталь')
  await field('Длина распила').fill('410')
  await field('Ширина распила').fill('250')
  await open(/^Сверху · /)
  await currentStep('edge')
  await edge.selectOption('D')
  await button('Все стороны Задать 0,8 мм', page.locator('.cb-edge-grid')).click()
  await open('Далее: отверстия')
  await currentStep('holes')
  await open('Добавить отверстие')
  await board.click()
  await selectedHole(1)
  assert(Math.abs(Number(await field('От левого края').inputValue()) - 206) <= 3)
  assert(Math.abs(Number(await field('От верхнего края').inputValue()) - 126) <= 3)
  await layout('Новое отверстие')
  await open('Деталь № 8')
  await button('Дублировать', partMenu).click()
  await button('Деталь № 9').waitFor()
  assert.equal(await field('Ширина распила').inputValue(), '250')
  assert.equal(await bores.count(), 1)
  await open('Деталь № 9')
  await button('Удалить', partMenu).click()
  const undo = page.locator('.undo-removal')
  await undo.filter({ hasText: 'Деталь № 9 удалена' }).waitFor()
  assert.equal(await page.locator('.tray .token').count(), 2)
  await button('Отменить', undo).click()
  await button('Деталь № 9').waitFor()
  assert.equal(await page.locator('.tray .token').count(), 3)
  assert.equal(await bores.count(), 1)

  // Exercise an actual order row with a work description in column G.
  const sheet = XLSX.utils.aoa_to_sheet([])
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      [null, 'Размер 1', 'Размер 2'],
      [null, null, null, null, null, null, 'Дуб Бардолино H1145 ST10', null, 'По размеру 1', 'По размеру 2'],
      [1, 598, 398, 1, 16, null, 'Полукруглая полка', 'в тон', 'DD', 'DD'],
    ],
    { origin: 'A9' },
  )
  const raw = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(raw, sheet, '1')
  const [filePicker] = await Promise.all([page.waitForEvent('filechooser'), open('Открыть Excel')])
  await filePicker.setFiles({
    name: 'полка.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer: XLSX.write(raw, { type: 'buffer', bookType: 'biff8' }),
  })
  await open('Заменить текущий заказ')
  assert.equal(await field('Примечание').inputValue(), 'Полукруглая полка')
  assert.match(await page.locator('.palette-trigger').innerText(), /H1145 ST10/)
  await field('Примечание').fill('Сделать столешницу овальной формы')
  await open('Скачать эскиз')
  await dialog.getByText(/нужен отдельный эскиз формы/).waitFor()
  assert.equal(await button('Скачать JPEG', dialog).count(), 0)
  await close()
  await open('Оформить заказ')
  await dialog.getByText(/Приложите отдельный эскиз/).waitFor()
  await button('Скачать черновик', dialog).click()
  await button('Скачать Excel', dialog).waitFor()
  assert.equal(await send.count(), 0)
  await close()
  await field('Примечание').fill('')
  await step('edge').click()
  await edge.selectOption('')
  await button('Все стороны Снять').click()
  await open('Далее: отверстия')
  await open('Добавить отверстие')
  await open('Добавить по центру')
  await page.getByLabel('Диаметр × глубина, мм').selectOption('8x13')
  await field('От левого края').fill('8,5')
  await field('От левого края').blur()
  await report.getByText(/Сверьте дробный отступ/).waitFor()
  await open('Оформить заказ')
  await button('Перейти к ошибке', dialog).waitFor()
  assert.equal(await dialog.locator('.order-downloads,.send-order').count(), 0)
  await close()
  await open('Скачать эскиз')
  await dialog.getByRole('alert').filter({ hasText: 'Сверьте дробный отступ' }).waitFor()
  assert.equal(await button('Скачать JPEG', dialog).count(), 0)
  await page.close()
}
try {
  await server.listen()
  for (const [w, h] of [
    [1366, 768],
    [390, 844],
    [320, 700],
  ])
    await run(w, h)
  assert.deepEqual(errors, [])
  console.log('Конструктор · XLS, JPEG, ZIP, демо заказа, импорт, сверление и адаптивная вёрстка проверены.')
} finally {
  await browser.close()
  await server.close()
}
