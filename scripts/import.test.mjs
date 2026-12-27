import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import sharp from 'sharp'
import XLSX from 'xlsx'
import { classify, extractParts, importOrder, readWorkbook } from './import.mjs'

const data = fileURLToPath(new URL('../data/', import.meta.url))
const present = await readdir(data).catch((error) => {
  if (error.code === 'ENOENT') return []
  throw error
})
const hasBooks = ['часть 1.xls', 'часть 2.xls'].every((file) => present.includes(file))
// Полный комплект включает 2 книги, 8 фотографий, 4 шаблона и 4 примера.
const hasAll = hasBooks && new Set(present.map((f) => classify(f)?.stem).filter(Boolean)).size === 18
const templateTest = present.includes('blank_dsp.xls') ? test : test.skip
const sampleTest = hasAll ? test : test.skip
const orderTest = hasBooks ? test : test.skip
const getSheet = (name) => readWorkbook(join(data, name + '.xls'))

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dsp-test-'))
  t.after(() => rm(dir, { force: true, recursive: true }))
  await mkdir(join(dir, 'data'))
  return dir
}

test('Базовые имена сортируются до сопоставления по номерам', () => {
  assert.equal(classify('пример/UnCorrect-1.JPG')?.kind, 'example')
  assert.equal(classify('пример/CORRECT-1.gif')?.kind, 'example')
  assert.equal(classify('пример/uncorrect-1-копия.jpg'), null)
  assert.equal(classify('часть 2 копия.xls'), null)
  assert.equal(classify('~$часть 1.xls'), null)
  assert.equal(classify('бланки/ ЧаСТь  1.XLS')?.kind, 'order')
  assert.equal(classify('бланки/blank_dsp.xls')?.kind, 'template')
  assert.equal(classify('1.jpg')?.kind, 'photo')
  assert.equal(classify('26.jpg'), null)
})

test('Тип BIFF8 проверяется по содержимому, неоднозначное имя останавливает импорт', async (t) => {
  const dir = await workspace(t)
  const path = join(dir, 'data/часть 1.xls')
  await writeFile(path, 'не книга')
  await assert.rejects(readWorkbook(path), /BIFF8/)
  await copyFile(path, join(dir, 'data/ЧАСТЬ 1.XLS'))
  await assert.rejects(importOrder(dir), /Неоднозначный/)
})

test('Заголовок и разделитель останавливают наследование. Неполные позиции остаются', () => {
  const cells = {
    G10: 'Белый',
    A11: 1,
    B11: 500,
    C11: 220,
    D11: 1,
    E11: 16,
    A12: 2,
    G12: 'Эскиз',
    A13: 3,
    I13: 'D',
    B14: 300,
    C14: ' 20,5 ',
    A15: 5,
    A16: 6,
    B16: 400,
    G17: 'МДФ',
    A18: 7,
    B18: 450,
    E18: 19,
    G19: 'Оргалит',
    A20: 8,
    D20: 2,
    A21: 9,
    A22: 10,
    G22: '1) Указания',
  }
  const sheet = Object.fromEntries(Object.entries(cells).map(([key, v]) => [key, { v }]))
  const result = extractParts(sheet, 1)
  assert.deepEqual(
    result.map((p) => p.row),
    [11, 12, 13, 14, 16, 18, 20],
  )
  assert.equal(result[1].thickness, 16)
  assert.equal(result[1].cells[4], null)
  assert.equal(result[2].decorRow, 10)
  assert.equal(result[3].id, 0)
  assert.equal(result[3].c, 20.5)
  assert.equal(result[4].thickness, null)
  assert.equal(result[4].decor, '')
  assert.equal(result[5].material, 'Неизвестно')
  assert.equal(result[6].material, 'Оргалит')
  assert.equal(result[6].thickness, null)
})

templateTest('Изолированный эталон содержит семь позиций, оргалит учитывается отдельно', async () => {
  const sheet = await getSheet('blank_dsp')
  const parts = extractParts(sheet, 0)
  assert.equal(parts.length, 7)
  assert.equal(
    parts.reduce((sum, p) => sum + p.qty, 0),
    22,
  )
  const area = (type) => parts.reduce((sum, p) => sum + (p.material === type ? p.b * p.c * p.qty : 0), 0)
  const edgeCount = (code, letter) => Array.from(code ?? '').filter((ch) => ch === letter).length
  const length = (letter) =>
    parts.reduce(
      (sum, p) => sum + p.qty * (p.b * edgeCount(p.cells[8], letter) + p.c * edgeCount(p.cells[9], letter)),
      0,
    )
  assert.equal(area('ЛДСП'), 32_093_000)
  assert.equal(area('Оргалит'), 10_400_000)
  assert.equal(length('D'), 31_150)
  assert.equal(length('L'), 28_890)
  assert.ok(sheet.J7.f)
})

sampleTest('Две книги импортируются отдельно от примеров и шаблонов, без реквизитов и EXIF', async (t) => {
  const dir = await workspace(t)
  const nested = join(dir, 'data/подпапка')
  await mkdir(nested)
  for (const file of await readdir(data)) {
    if (classify(file)) await copyFile(join(data, file), join(nested, file.toUpperCase()))
  }
  const order = await importOrder(dir)
  assert.equal(order.parts.length, 10)
  assert.deepEqual(
    order.books.map(({ book }) =>
      order.parts.filter((p) => p.book === book).reduce((sum, p) => sum + p.qty, 0),
    ),
    [9, 13],
  )
  assert.equal(order.templates.length, 4)
  assert.equal(order.examples.length, 4)
  assert.equal(order.photos.length, 8)
  assert.ok(order.photos.every((id) => order.parts.filter((p) => p.id === id).length === 1))
  assert.ok(order.templateJ7Formula)
  assert.equal(order.books[0].j7Formula, false)
  assert.equal(Math.round(order.books.reduce((n, b) => n + b.saved.area, 0) * 1e6), 4_821_526)
  assert.equal(
    order.books.reduce((n, b) => n + b.saved.D, 0),
    0,
  )
  assert.equal(Math.round(order.books.reduce((n, b) => n + b.saved.V, 0) * 1000), 36_710)
  const part = order.parts.find((p) => p.id === 26)
  assert.equal(part.decorRow, 17)
  assert.equal(part.thickness, null)
  assert.ok(order.nameMismatch)
  assert.ok(order.books.every((book) => book.missingContacts.length > 0))
  const json = JSON.stringify(order)
  for (const name of ['часть 1', 'часть 2', 'blank_dsp']) {
    const sheet = await getSheet(name)
    for (const cell of ['C5', 'G5', 'I5']) {
      const field = String(sheet[cell]?.v ?? '').trim()
      if (field) assert.ok(!json.includes(field), 'Реквизиты не должны выходить за пределы импортера')
    }
  }
  const media = join(dir, 'public/media')
  const files = await readdir(media)
  assert.equal(files.length, 12)
  for (const file of files) {
    assert.match(file, /\.(gif|jpg)$/)
    assert.ok(!(await sharp(join(media, file)).metadata()).exif)
  }
})

orderTest('Повторный импорт копии с C11 = 428 изменяет только данные этой ячейки', async (t) => {
  const dir = await workspace(t)
  const source = join(data, 'часть 2.xls')
  const copy = join(dir, 'data/часть 2.xls')
  await copyFile(join(data, 'часть 1.xls'), join(dir, 'data/часть 1.xls'))
  await copyFile(source, copy)
  const before = await importOrder(dir)
  assert.equal(before.photos.length, 0)
  const workbook = XLSX.readFile(copy)
  workbook.Sheets['1'].C11 = { t: 'n', v: 428 }
  XLSX.writeFile(workbook, copy, { bookType: 'biff8' })
  const after = await importOrder(dir)
  const changed = before.parts.find((p) => p.book === 2 && p.row === 11)
  assert.equal(changed.c, 326)
  changed.c = 428
  changed.cells[2] = 428
  assert.ok(JSON.stringify(after.parts) === JSON.stringify(before.parts))
  assert.equal((await getSheet('часть 2')).C11.v, 326)
})

test('Без одной или обеих книг CLI обнуляет демонстрацию и очищает только свои изображения', async (t) => {
  const dir = await workspace(t)
  const media = join(dir, 'public', 'media')
  await mkdir(media, { recursive: true })
  const run = async () => {
    for (const name of ['7.jpg', 'uncorrect-1.jpg', 'correct-3.gif', 'product.jpg'])
      await writeFile(join(media, name), 'пример')
    const result = await importOrder(dir, { allowEmpty: true })
    assert.equal(result.parts.length, 0)
    assert.equal(result.photos.length, 0)
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'src/generated/order.json'), 'utf8')), result)
    assert.deepEqual(await readdir(media), ['product.jpg'])
  }
  await run()
  await writeFile(join(dir, 'data/часть 1.xls'), 'вторая книга отсутствует')
  await writeFile(join(dir, 'data/7.jpg'), 'нельзя публиковать')
  await run()
  await rm(join(dir, 'data'), { recursive: true })
  await run()
})

test('Пример WebP конвертируется локально в JPEG без EXIF', async (t) => {
  const dir = await workspace(t)
  const wb = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([])
  XLSX.utils.sheet_add_aoa(sheet, [[1, 2]], { origin: 'B9' })
  XLSX.utils.sheet_add_aoa(sheet, [[1, 2]], { origin: 'I10' })
  XLSX.utils.book_append_sheet(wb, sheet, '1')
  for (const name of ['часть 1.xls', 'часть 2.xls'])
    XLSX.writeFile(wb, join(dir, 'data', name), { bookType: 'biff8' })
  await sharp({ create: { width: 8, height: 8, channels: 3, background: 'white' } })
    .webp()
    .withMetadata()
    .toFile(join(dir, 'data/uncorrect-1.webp'))
  const result = await importOrder(dir)
  assert.deepEqual(result.examples, ['uncorrect-1.jpg'])
  const image = await sharp(join(dir, 'public/media/uncorrect-1.jpg')).metadata()
  assert.equal(image.format, 'jpeg')
  assert.equal(image.exif, undefined)
})
