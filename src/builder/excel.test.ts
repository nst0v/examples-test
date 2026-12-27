import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { read, utils, write } from 'xlsx'
import type { Customer, Cut } from './types'
import { parseBook, writeBooks } from './excel'

const customer: Customer = { name: 'Тест', email: 'test@example.invalid', phone: '+70000000000', pack: true }
function cut(id = 1): Cut {
  return {
    key: String(id),
    id,
    b: 500,
    c: 350,
    qty: 2,
    thickness: 16,
    decor: 'Дуб',
    edgeColor: 'в тон',
    edges: { top: 'D', bottom: 'D', left: '', right: '' },
    edgeConfirmed: true,
    holes: [],
    needsSketch: false,
    note: '',
  }
}
function workbook(rows: unknown[][], type: 'xlsx' | 'biff8' = 'xlsx') {
  const sheet = utils.aoa_to_sheet([])
  utils.sheet_add_aoa(sheet, rows, { origin: 'A11' })
  utils.sheet_add_aoa(
    sheet,
    [
      [null, 'Размер 1', 'Размер 2'],
      [null, null, null, null, null, null, 'Орех', null, 'По размеру 1', 'По размеру 2'],
    ],
    { origin: 'A9' },
  )
  const doc = utils.book_new()
  utils.book_append_sheet(doc, sheet, '1')
  return new Uint8Array(write(doc, { type: 'array', bookType: type }))
}
describe('Бланк распила', () => {
  it('выгружает настоящий XLS BIFF8 и сохраняет значения при повторном чтении', () => {
    const [book] = writeBooks(
      [{ ...cut(), holes: [{ key: 'h', kind: 'face', x: 20, y: 25, diameter: 8, depth: 13 }] }],
      customer,
    )
    expect(book.name.endsWith('.xls')).toBe(true)
    expect(Array.from(book.bytes.slice(0, 8))).toEqual([208, 207, 17, 224, 161, 177, 26, 225])
    const sheet = read(book.bytes, { type: 'array' }).Sheets['1']
    expect(
      [
        'C5',
        'G5',
        'I5',
        'J8',
        'G10',
        'A11',
        'B11',
        'C11',
        'D11',
        'E11',
        'G11',
        'H11',
        'I11',
        'D41',
        'H41',
        'H44',
      ].map((k) => sheet[k].v),
    ).toEqual([
      customer.name,
      customer.email,
      customer.phone,
      'ДА',
      'Дуб',
      1,
      500,
      350,
      2,
      16,
      'Эскиз',
      'в тон',
      'DD',
      2,
      0.35,
      2,
    ])
    const parts = parseBook(book.bytes, 'с любым именем.xls')
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ needsSketch: true, holes: [], edges: cut().edges, edgeConfirmed: true })
  })
  it('отделяет группы, не подставляет толщину из предыдущей, различает коды и неизвестные торцы', () => {
    const parts = parseBook(
      workbook([
        [1, '1 234', '210,0', 2, 16, null, 'Эскиз', 'белая', 'DD', 'LL'],
        [2, 130, 80, 2, null, null, null, null, 'D', 'DL'],
        [],
        [null, null, null, null, null, null, 'Белый'],
        [3, 976, 300, 1],
        [4, 222, 210, 1, 16, null, null, null, 'Д', 'LD'],
        [5, 230, 200, 1, null, null, null, null, 'нет', '-'],
      ]),
      'детали.xlsx',
    )
    expect(parts).toHaveLength(5)
    expect(parts[0]).toMatchObject({ b: 1234, c: 210, decor: 'Орех', needsSketch: true, edgeConfirmed: true })
    expect(parts[1]).toMatchObject({
      thickness: 16,
      edgeColor: 'белая',
      edgeConfirmed: false,
      source: { assumed: true },
    })
    expect(parts[2]).toMatchObject({ thickness: 0, decor: 'Белый', edgeConfirmed: false, edgeColor: '' })
    expect(parts[3].source?.unsupported).toContain('I16')
    expect(parts[4]).toMatchObject({
      thickness: 16,
      edgeConfirmed: true,
      edges: { top: '', bottom: '', left: '', right: '' },
    })
  })
  it('сортирует группы и учитывает пустые разделители в лимите 30 строк', () => {
    const parts = Array.from({ length: 31 }, (_, i) => cut(i + 1))
    parts[1].decor = 'Вишня'
    parts[2].decor = 'Вишня'
    const pages = writeBooks(parts, customer)
    const out = pages.map((file) => parseBook(file.bytes, file.name))
    expect(out.map((o) => o.length)).toEqual([29, 2])
    expect(out[1].map((p) => p.id)).toEqual([2, 3])
    expect(out[1][0].decor).toBe('Вишня')
    expect(
      writeBooks(parts.slice(0, 5), customer).map((b) => parseBook(b.bytes, b.name)[3].source?.row),
    ).toEqual([16])
    expect(
      writeBooks(
        Array.from({ length: 32 }, (_, i) => cut(i + 1)),
        customer,
      ).map((b) => parseBook(b.bytes, b.name).length),
    ).toEqual([30, 2])
  })
  it('выводит текст как текст и не теряет пользовательский комментарий', () => {
    const [b] = writeBooks([{ ...cut(), note: 'Нижняя полка', decor: '=1+1' }], customer)
    const sheet = read(b.bytes, { type: 'array' }).Sheets['1']
    expect(sheet.G10.t).toBe('s')
    expect(sheet.G10.f).toBeUndefined()
    expect(parseBook(b.bytes, b.name)[0]).toMatchObject({ note: 'Нижняя полка', decor: '=1+1' })
  })
  it('отклоняет посторонние и пустые файлы', () => {
    expect(() => parseBook(new Uint8Array([0, 1]), 'лист.xls')).toThrow(/бланк/)
    expect(() => parseBook(workbook([[1], [2]]), 'лист.xlsx')).toThrow(/нет заполненных/)
    expect(() => writeBooks([], customer)).toThrow(/деталь/)
  })
  it.skipIf(!existsSync('data/часть 1.xls') || !existsSync('data/часть 2.xls'))(
    'проверяет обе локальные книги и повторно читает экспорт',
    () => {
      const parts = ['часть 1.xls', 'часть 2.xls'].flatMap((name) =>
        parseBook(new Uint8Array(readFileSync('data/' + name)), name),
      )
      expect(parts).toHaveLength(10)
      expect(parts.find((p) => p.id === 7)).toMatchObject({
        b: 748,
        c: 326,
        edgeConfirmed: true,
        needsSketch: true,
      })
      expect(parts.find((p) => p.id === 26)).toMatchObject({ thickness: 0, edgeConfirmed: false })
      const files = writeBooks(parts, customer)
      expect(files).toHaveLength(2)
      expect(files.flatMap((x) => parseBook(x.bytes, x.name)).map((p) => p.id)).toEqual(
        parts.map((p) => p.id),
      )
    },
  )
})

it('отмечает эскиз при разной кромке на противоположных сторонах', () => {
  const p = cut()
  p.edges.top = ''
  const [book] = writeBooks([p], customer)
  const [loaded] = parseBook(book.bytes, 'образец.xls')
  expect(loaded.edgeConfirmed).toBe(false)
  expect(loaded.needsSketch).toBe(true)
})
