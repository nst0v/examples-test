import { read, utils, write, type WorkSheet } from 'xlsx'
import type { Customer, Cut, Edge } from './types'
import { needsDrawing } from './base'

const first = 11
const last = 40
const columns = 'ABCDEFGHIJ'
const text = (value: unknown) =>
  String(value ?? '')
    .trim()
    .normalize('NFC')
const normalize = (value: unknown) => text(value).toLowerCase().replace(/\s+/gu, ' ')
const instruction = /^(?:\d+\)|из конечных|толщину кромки|поясняем|кромка v\s*[-–—]|[ldv]{1,2}\s*[-–—])/i
const operation = /^(?:эскиз|по эскизу|[rр]\s*\d|в тон|радиус|присадка|фрезеровка|петл|примечание\s*·)/iu
const fiber = /оргалит|двп|хдф|hdf/iu

function parseNumber(s: string) {
  // Reject partial numbers and units instead of silently rounding or truncating.
  if (!/^[+-]?(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.]\d+)?$/.test(s)) return 0
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function openSheet(bytes: Uint8Array): WorkSheet {
  const xls = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((v, i) => bytes[i] === v)
  const zip = [0x50, 0x4b, 3, 4].every((v, i) => bytes[i] === v)
  if (!xls && !zip) throw new Error('Выберите бланк распила в формате XLS или XLSX.')
  if (bytes.length > 10 * 1024 * 1024) throw new Error('Размер бланка не должен превышать 10 МБ.')
  let sheet: WorkSheet | undefined
  try {
    // Read cell values only. No formulas, macros, HTML, external data or formatting are propagated.
    sheet = read(bytes, {
      type: 'array',
      sheets: ['1'],
      sheetRows: last,
      cellFormula: false,
      bookVBA: false,
      cellHTML: false,
      cellText: false,
    }).Sheets['1']
  } catch {
    throw new Error('Не удалось прочитать книгу Excel. Проверьте файл и защиту паролем.')
  }
  if (
    !sheet ||
    !['B9', 'C9', 'I10', 'J10'].every((address, i) =>
      new RegExp('размер[а-я]*\\s*' + ((i % 2) + 1), 'i').test(normalize(sheet[address]?.v)),
    )
  ) {
    throw new Error('На листе «1» нет таблицы распила ЛДСП. Выберите заполненный бланк ДСП Комплект.')
  }
  return sheet
}

// I runs along B. J runs along C. A single or mixed code does not identify a physical side.
function edgePair(value: string) {
  const code = /^(?:0|нет|[-–—])$/i.test(value) ? '' : value
  const valid = /^[LDV]{0,2}$/.test(code)
  const entries = valid ? (code.split('') as Edge[]) : []
  return { valid, assumed: entries[0] !== entries[1], one: entries[0] ?? '', two: entries[1] ?? '' }
}

let importIndex = 0

export function parseBook(bytes: Uint8Array, name: string): Cut[] {
  const sheet = openSheet(bytes)
  const val = (address: string) => text(sheet[address]?.v)
  if (
    /бланк заполнен для примера/.test(normalize(val('G22'))) &&
    (/^blank_dsp\./i.test(name) || (/^r\s*500/i.test(val('G12')) && fiber.test(val('G19'))))
  ) {
    throw new Error('В бланке остались учебные позиции. Удалите их или создайте новый заказ.')
  }
  const key = ++importIndex
  const parts: Cut[] = []
  let decor = val('G10'),
    thickness = 0,
    edgeColor = ''
  function startGroup(label: string) {
    decor = label
    thickness = 0
    edgeColor = ''
  }
  for (let row = first; row <= last; row++) {
    const [a, b, c, qty, e, , g, h, i, j] = Array.from(columns, (l) => val(l + row))
    const remark = normalize(g)
    const isInstruction = row >= 22 && row <= 39 && instruction.test(remark)
    const isOperation = operation.test(remark)
    // The sample form has pre-numbered empty lines. A or a heading alone is not a part.
    if (![b, c, qty, e, val('F' + row), h, i, j].some(Boolean) && !isOperation) {
      if (!isInstruction) startGroup(g)
      continue
    }
    if (!isInstruction && g && !isOperation && normalize(decor) !== remark) startGroup(g)
    if (e) thickness = parseNumber(e)
    if (h) edgeColor = h
    const along = edgePair(i),
      across = edgePair(j)
    const assumed = along.assumed || across.assumed
    const problems: string[] = []
    if (!along.valid) problems.push('Проверьте код кромки I' + row + ' «' + i + '».')
    if (!across.valid) problems.push('Проверьте код кромки J' + row + ' «' + j + '».')
    if (fiber.test(decor) || /мдф|mdf|фанера|стекло|зеркало|металл/iu.test(decor))
      problems.push('Проверьте материал. Конструктор рассчитан на ЛДСП.')
    const note = isOperation ? g.replace(/^(?:эскиз|примечание)\s*·\s*/iu, '').replace(/^эскиз$/iu, '') : ''
    parts.push({
      key: 'xls-' + key + '-' + row,
      id: parseNumber(a),
      b: parseNumber(b),
      c: parseNumber(c),
      qty: parseNumber(qty),
      thickness,
      decor,
      edgeColor,
      edges: { top: along.one, bottom: along.two, left: across.one, right: across.two },
      edgeConfirmed: !!(i || j) && !assumed && along.valid && across.valid,
      holes: [],
      needsSketch: isOperation && /эскиз|присадка|петл|фрезеровка|радиус|^[rр]\s*\d/iu.test(g),
      note,
      source: { book: name, row, assumed, unsupported: problems.join(' ') || undefined },
    })
  }
  if (!parts.length) throw new Error('В бланке нет заполненных позиций.')
  return parts
}

type Row = (string | number | null)[]
type Page = { rows: Row[]; parts: Cut[] }
function newPage(customer: Customer): Page {
  const rows: Row[] = Array.from({ length: 45 }, () => [])
  rows[0][6] = 'Размеры деталей, заказ на распил ЛДСП'
  rows[4] = ['Клиент', null, customer.name, null, null, 'E-mail', customer.email, 'Телефон', customer.phone]
  rows[7] = [
    'Пильные размеры до кромления, мм',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    'Упаковка',
    customer.pack ? 'ДА' : 'НЕТ',
  ]
  rows[8] = [
    '№',
    'Размер 1, мм',
    'Размер 2, мм',
    'Кол-во',
    'Толщина, мм',
    'Сложность',
    'Цвет детали',
    'Нанесение кромки на торцы детали',
  ]
  rows[9] = [null, null, null, null, null, null, null, 'Цвет кромки', 'По размеру 1', 'По размеру 2']
  return { rows, parts: [] }
}

// Group equal materials without changing any part numbers. A new group needs a blank
// separator and a separate heading because G on the actual part may contain «Эскиз».
function paginate(parts: Cut[], customer: Customer) {
  const books = new Map<string, Map<string, Cut[]>>()
  for (const p of parts) {
    const name = p.source?.book ?? ''
    if (!books.has(name)) books.set(name, new Map())
    const groups = books.get(name)!
    const material = JSON.stringify([p.decor, p.thickness])
    if (!groups.has(material)) groups.set(material, [])
    groups.get(material)!.push(p)
  }
  const pages: Page[] = []
  for (const groups of books.values()) {
    let page: Page | undefined
    let row = first
    for (const group of groups.values()) {
      for (const [index, p] of group.entries()) {
        if (!page || row + (index === 0 ? 2 : 0) > last) {
          page = newPage(customer)
          pages.push(page)
          row = first
          page.rows[9][6] = p.decor
        } else if (index === 0) {
          row++ // separator
          page.rows[row - 1][6] = p.decor
          row++
        }
        const { top, bottom, left, right } = p.edges
        const hasSketch = p.needsSketch || needsDrawing(p)
        const note = p.note.trim()
        const g = hasSketch ? 'Эскиз' + (note ? ' · ' + note : '') : note ? 'Примечание · ' + note : null
        page.rows[row - 1] = [
          p.id || null,
          p.b || null,
          p.c || null,
          p.qty || null,
          p.thickness || null,
          null,
          g,
          p.edgeColor || null,
          top + bottom || null,
          left + right || null,
        ]
        page.parts.push(p)
        row++
      }
    }
  }
  return pages
}

function serialize({ rows, parts }: Page): Uint8Array {
  // Static subtotals at the standard addresses. Re-export after changing the order.
  const totals = { pieces: 0, area: 0, fiber: 0, D: 0, L: 0, V: 0 }
  for (const p of parts) {
    totals.pieces += p.qty
    totals[fiber.test(p.decor) ? 'fiber' : 'area'] += p.b * p.c * p.qty
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const edge = p.edges[side]
      if (edge) totals[edge] += (side === 'top' || side === 'bottom' ? p.b : p.c) * p.qty
    }
  }
  rows[40] = ['Всего', null, null, totals.pieces, 'шт.', null, 'Площадь ДСП, м²', totals.area / 1e6]
  rows[41][6] = 'Площадь оргалита, м²'
  rows[41][7] = totals.fiber / 1e6
  for (const [offset, key] of (['L', 'D', 'V'] as const).entries()) {
    rows[42 + offset][6] = 'Кромка ' + key + ', м'
    rows[42 + offset][7] = totals[key] / 1000
  }
  const sheet = utils.aoa_to_sheet(rows)
  sheet['!ref'] = 'A1:J45'
  sheet['!cols'] = [10, 16, 16, 11, 16, 13, 44, 17, 17, 17].map((wch) => ({ wch }))
  sheet['!merges'] = [
    'G1:J1',
    'C5:E5',
    'I5:J5',
    'A8:G8',
    'A9:A10',
    'B9:B10',
    'C9:C10',
    'D9:D10',
    'E9:E10',
    'F9:F10',
    'H9:J9',
  ].map(utils.decode_range)
  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, '1')
  return new Uint8Array(write(book, { bookType: 'biff8', type: 'array', cellStyles: true }))
}

/** New BIFF8 files. Never copy unknown formulas, VBA streams or contacts from an input workbook. */
export function writeBooks(parts: Cut[], customer: Customer): { name: string; bytes: Uint8Array }[] {
  if (!parts.length) throw new Error('Добавьте хотя бы одну деталь.')
  return paginate(parts, customer).map((page, i) => ({
    name: 'Распил — часть ' + (i + 1) + '.xls',
    bytes: serialize(page),
  }))
}
