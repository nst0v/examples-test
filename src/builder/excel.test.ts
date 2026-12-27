import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { read, utils, write } from 'xlsx'
import type { Customer, Cut } from './types'
import { parseBook, writeBooks } from './excel'
import { validate } from './rules'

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
        [4, 222, 210, 1, 16, null, null, null, 'D', 'LD'],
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
    expect(parts[3]).toMatchObject({
      edgeConfirmed: false,
      edges: { top: 'D', bottom: '', left: 'L', right: 'D' },
    })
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
      expect(() => writeBooks(parts, customer)).toThrow(/толщину/)
      const files = writeBooks(
        parts.map((p) => (p.id === 26 ? { ...p, thickness: 16 } : p)),
        customer,
      )
      expect(files).toHaveLength(2)
      expect(files.flatMap((x) => parseBook(x.bytes, x.name)).map((p) => p.id)).toEqual(
        parts.map((p) => p.id),
      )
    },
  )
})

describe('Границы и сохранность данных', () => {
  it.each(['biff8', 'xlsx'] as const)(
    'просит сверить произвольный текст в G и сохраняет материал группы в %s',
    (type) => {
      const note = 'Шаблон согласовать с мастером'
      const [first, next] = parseBook(
        workbook(
          [
            [1, 598, 398, 2, 16, null, note, 'в тон', 'DD', 'DD'],
            [2, 260, 100, 1, null, null, null, null, 'DD', 'DD'],
          ],
          type,
        ),
        'распил.xls',
      )
      expect(first).toMatchObject({ decor: 'Орех', note })
      expect(validate(first, [first, next])).toMatchObject([
        { level: 'ask', detail: expect.stringContaining('G11') },
      ])
      expect(next).toMatchObject({ decor: 'Орех', note: '', edgeColor: 'в тон', thickness: 16 })
      const [saved] = writeBooks([first, next], customer)
      const sheet = read(saved.bytes).Sheets['1']
      expect(sheet.G10.v).toBe('Орех')
      expect(sheet.G11.v).toContain(note)
    },
  )

  it('принимает цвета, артикулы и произвольный заголовок новой группы', () => {
    const names = [
      'Белый',
      'Чёрный',
      'Дуб Бардолино H1145 ST10',
      'Белый классический шагрень W 960 ST7',
      'Гикори натуральный H 3730 ST10',
      'U708 ST9 влагостойкий',
    ]
    const rows = names.map((value, i) => [i + 1, 598, 398, 1, 16, null, value, 'в тон', 'DD', 'DD'])
    const group = 'Декор по образцу заказчика'
    const parts = parseBook(
      workbook([...rows, [], [null, null, null, null, null, null, group], [6, 250, 150, 1, 16]]),
      'распил.xls',
    )
    expect(parts.map((p) => p.decor)).toEqual([...names, group])
    expect(parts.every((p) => !p.source?.unsupported && !p.note)).toBe(true)
  })

  it('сохраняет точные стороны без лишнего эскиза и не путает примечание с отметкой сверления', () => {
    const p = cut()
    p.edges = { top: '', bottom: 'D', left: 'D', right: 'L' }
    p.note = 'Эскиз · полка'
    const [book] = writeBooks([p], { ...customer, pack: false })
    const meta: { pack?: boolean } = {}
    const [loaded] = parseBook(book.bytes, 'образец.xls', meta)
    expect(meta.pack).toBe(false)
    expect(loaded).toMatchObject({ edgeConfirmed: true, edges: p.edges, needsSketch: false, note: p.note })
    const sheet = read(book.bytes, { type: 'array' }).Sheets['1']
    expect(sheet.I11.v).toBe('D')
    expect(sheet.J11.v).toBe('DL')
    expect(sheet.G11.v).toContain('снизу D')
    expect(() =>
      parseBook(workbook([[1, 400, 300, 1, 16, null, sheet.G11.v, null, 'DD', 'DL']]), 'изм.xls'),
    ).toThrow(/G11/)
  })

  it('различает неуказанную и подтверждённую обработку торцов и сохраняет примечание с отверстием', () => {
    const p = cut()
    p.edges = { top: '', bottom: '', left: '', right: '' }
    p.note = 'Верхняя полка'
    p.needsSketch = true
    const [book] = writeBooks([p, { ...p, id: 2, edgeConfirmed: false }], customer)
    const [known, unknown] = parseBook(book.bytes, book.name)
    expect(known).toMatchObject({ needsSketch: true, note: p.note, edgeConfirmed: true, edges: p.edges })
    expect(unknown.edgeConfirmed).toBe(false)
  })

  it('принимает целые на границе и числа с тысячными разделителями, не теряет незаполненные поля или дубликаты', () => {
    const parts = parseBook(
      workbook([
        ['9 999', '2\u00a0770', '2\u202f040,000', '9 999', 32, null, null, 'в тон', 'VV', 'VV'],
        [9999, 1, 1, 1],
        [null, 1, null, 1],
      ]),
      'r.xlsx',
    )
    expect(parts[0]).toMatchObject({ id: 9999, b: 2770, c: 2040, qty: 9999, thickness: 32 })
    expect(parts[1]).toMatchObject({ id: 9999, b: 1, c: 1, qty: 1, thickness: 32 })
    expect(parts[2]).toMatchObject({ id: 0, b: 1, c: 0, qty: 1, thickness: 32 })
    expect(() => writeBooks(parts, customer)).toThrow('Позиция 3')
  })

  it.each(['biff8', 'xlsx'] as const)(
    'проверяет каждое числовое поле в %s и указывает адрес ячейки',
    (type) => {
      const row = [1, 500, 500, 1, 16]
      for (const [col, bad] of [
        [0, [0, 10000, '1,1']],
        [1, [0, -1, '+1', 2771, '500 мм', '5e2', '10 20', '1.000000000000000001', true]],
        [2, [2041, '1.2', '−2', '1.000,00']],
        [3, [10000, '0,0', '9999999999999999999', 'NaN', '1/2']],
        [4, [0, 3.2, 999, 41, '16 мм', '1e1']],
      ] as const) {
        for (const value of bad) {
          const cells: unknown[] = [...row]
          cells[col] = value
          expect(() => parseBook(workbook([cells], type), 'r.xls')).toThrow('ABCDE'[col] + '11')
        }
      }
    },
  )
  it('не считает дату, процент и формулу размерами', () => {
    for (const cell of [
      { t: 'n', v: 100, z: '0%' },
      { t: 'n', v: 100, z: 'd/m/yy' },
      { t: 'n', v: 100, f: '50+50' },
      { t: 'e', v: 7 },
    ]) {
      const doc = read(workbook([[1, 100, 100, 1, 16]]), { type: 'array' })
      doc.Sheets['1'].B11 = cell
      const bytes = new Uint8Array(write(doc, { type: 'array', bookType: 'xlsx' }))
      expect(() => parseBook(bytes, 'r.xlsx')).toThrow('B11')
    }
  })

  it('отклоняет посторонние символы в кодах кромки, включая кириллицу и пробелы между буквами', () => {
    for (const code of ['D D', 'ДД', 'в', 'dv', 'L/L', '0', 'D2', 'DDV', 'd', 'Д', 'D\u200b']) {
      expect(() => parseBook(workbook([[1, 500, 200, 1, 16, null, null, 'в тон', code]]), 'r.xlsx')).toThrow(
        'I11',
      )
    }
    expect(() =>
      parseBook(workbook([[1, 500, 200, 1, 16, null, null, 'в тон', 'DD', 'LLU']]), 'r.xlsx'),
    ).toThrow('J11')
    expect(
      parseBook(workbook([[1, 500, 200, 1, 16, null, null, 'в тон', ' DD ', 'LL']]), 'r.xlsx')[0].edges,
    ).toEqual({ top: 'D', bottom: 'D', left: 'L', right: 'L' })
  })

  it('не отбрасывает вставленные строки, включая позиции за итогами', () => {
    for (const index of [30, 39, 300]) {
      const rows = Array.from({ length: index + 1 }, (_, i) =>
        i === 0 || i === index ? [i + 1, 500, 300, 2, 16] : [],
      )
      expect(() => parseBook(workbook(rows), 'r.xlsx')).toThrow(/40/)
    }
  })

  it('учитывает ДВПО 3,2 мм с разделителем и отдельными итогами, включая начало второй книги', () => {
    const [p, q] = parseBook(
      workbook([
        [null, null, null, null, null, null, 'Оргалит'],
        [1, 2715, 1670, 3, null, null, 'в тон Акация лейкленд светл.'],
        [2, 2715, 1670, 1, '3,20', null, 'в тон Белый'],
      ]),
      'r.xlsx',
    )
    expect(p).toMatchObject({ decor: 'Оргалит', thickness: 0, note: 'в тон Акация лейкленд светл.' })
    expect(q).toMatchObject({ decor: 'Оргалит', thickness: 3.2, note: 'в тон Белый' })
    const panels = Array.from({ length: 31 }, (_, i) => ({ ...q, id: i + 1 }))
    const [book, next] = writeBooks(panels, customer)
    const sheet = read(book.bytes, { type: 'array' }).Sheets['1']
    expect(sheet.G11.v).toBe('Оргалит')
    expect(sheet.H41.v).toBe(0)
    expect(sheet.H42.v).toBe((29 * 2715 * 1670) / 1e6)
    expect(parseBook(book.bytes, book.name)).toHaveLength(29)
    expect(parseBook(next.bytes, next.name)).toHaveLength(2)
    const [mixed] = writeBooks([{ ...q, decor: 'ДВПО белый', source: undefined }, cut()], customer)
    expect(parseBook(mixed.bytes, mixed.name).map((p) => p.decor)).toEqual(['Дуб', 'ДВПО белый'])
    for (const [b, c, e, col] of [
      [2716, 1670, 3.2, 'B'],
      [2715, 1671, 3.2, 'C'],
      [500, 200, 16, 'E'],
      [500, 200, 0, 'E'],
    ] as const)
      expect(() => parseBook(workbook([[1, b, c, 1, e, null, 'ДВПО']]), 'r.xlsx')).toThrow(col + '11')
  })

  it('повторно проверяет числа перед записью файла даже при обходе формы', () => {
    for (const invalid of [
      { b: 0 },
      { b: 2771 },
      { c: -1 },
      { c: 2041 },
      { id: NaN },
      { id: 10000 },
      { qty: Infinity },
      { qty: 1.5 },
      { qty: 10000 },
      { thickness: 0 },
      { thickness: 25.5 },
      { decor: 'ДВП', thickness: 3.2, b: 2716 },
    ]) {
      expect(() => writeBooks([{ ...cut(), ...invalid }], customer)).toThrow('Позиция 1')
    }
  })

  it.skipIf(!existsSync('data/blank_dsp.xls'))('отклоняет учебный бланк и другие формы', () => {
    for (const file of [
      'blank_dsp.xls',
      'blank_pokraska_mdf.xls',
      'blank-zakaza-dveri-kupe.xls',
      'price_kuhni.xls',
    ]) {
      if (!existsSync('data/' + file)) continue
      const bytes = new Uint8Array(readFileSync('data/' + file))
      expect(() => parseBook(bytes, file)).toThrow(/учебные|бланк/)
    }
  })
})

describe('Проверка вариантов бланка', () => {
  it('сохраняет все варианты обработки четырёх торцов для стандартных плит', () => {
    const options = [
      [16, ['', 'D', 'L']],
      [25, ['', 'D']],
      [32, ['', 'V']],
    ] as const
    const parts: Cut[] = []
    for (const [thickness, codes] of options) {
      for (const top of codes)
        for (const bottom of codes)
          for (const left of codes)
            for (const right of codes)
              parts.push({
                ...cut(parts.length + 1),
                thickness,
                edges: { top, bottom, left, right },
                note: 'Заметка',
              })
    }
    const loaded = writeBooks(parts, customer).flatMap((book) => parseBook(book.bytes, book.name))
    expect(loaded).toHaveLength(113)
    for (const [i, p] of parts.entries())
      expect(loaded[i]).toMatchObject({
        id: p.id,
        edgeConfirmed: true,
        edges: p.edges,
        note: p.note,
        thickness: p.thickness,
        needsSketch: false,
      })
  })

  it('не заменяет некорректную упаковку и слишком длинные поля другими значениями', () => {
    const doc = read(workbook([[1, 400, 300, 1, 16]]), { type: 'array' })
    const sheet = doc.Sheets['1']
    sheet.J8 = { t: 's', v: '???' }
    sheet['!ref'] = 'A8:J11'
    const bytes = new Uint8Array(write(doc, { type: 'array', bookType: 'xlsx' }))
    expect(() => parseBook(bytes, 'r.xlsx')).toThrow('J8')
    const long = 'а'.repeat(181)
    expect(() => parseBook(workbook([[1, 400, 300, 1, 16, null, long]]), 'r.xlsx')).toThrow('G11')
    expect(() => parseBook(workbook([[1, 400, 300, 1, 16, null, null, long]]), 'r.xlsx')).toThrow('H11')
    expect(() => parseBook(workbook([[1, 400, 300, 1, 16, null, 'Кромка [сверху @@]']]), 'r.xlsx')).toThrow(
      'G11',
    )
  })
})
