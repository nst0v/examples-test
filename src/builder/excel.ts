import { read, utils, write, type WorkSheet } from 'xlsx'
import type { Customer, Cut, Edge } from './types'
import { needsDrawing } from './base'
import { palette, tones } from './decorPalette'
import samples from './decorSamples.json'
import { operations } from './operations'
import { MAX_ID, MAX_QTY, MAX_TEXT, isFibre, stockLimits, validThickness } from './limits'

const first = 11
const last = 40
const columns = 'ABCDEFGHIJ'
const text = (value: unknown) =>
  String(value ?? '')
    .trim()
    .normalize('NFC')
const normalize = (value: unknown) => text(value).toLowerCase().replace(/\s+/gu, ' ')
const materialName = (s: string) => normalize(s).replaceAll('ё', 'е')
const materialNames = new Set([
  ...tones.map(([name]) => materialName(name)),
  ...Object.values(samples).map(([name]) => materialName(String(name))),
  ...palette.flatMap(({ name }) => [materialName(name), materialName(name.split(' ')[0])]),
])

// G10 and standalone headings declare a material. In an occupied part row G
// can also be a request for work, so don't silently replace an inherited decor.
function materialLabel(value: string) {
  const label = materialName(value)
  if (isFibre({ decor: label }) || /^(?:л?дсп|л?мдф|mdf|хдф|hdf|фанера)(?:\s|$)/u.test(label)) return true
  const name = label.replace(
    /(?:^|\s)(?:a?[uwf]|[hн])\s*\d{3,5}(?:\s*[-/]?\s*(?:st\s*\d+|sm))?(?: влагостойкий)?$/u,
    '',
  )
  return !name || materialNames.has(name)
}

const instruction = /^(?:\d+\)|из конечных|толщину кромки|поясняем|кромка v\s*[-–—]|[ldv]{1,2}\s*[-–—])/i
const noEdge = /^(?:нет|[-–—])$/iu
const maxSheetRows = 256

function invalid(address: string, reason: string): never {
  throw new Error(address + ' — ' + reason)
}

function short(value: string, address: string) {
  if (value.length > MAX_TEXT) invalid(address, 'Сократите текст до ' + MAX_TEXT + ' символов.')
  return value
}

// Empty cells stay editable. Explicit zeros, signs, units, exponents, partial
// decimals and non-zero fractions must never be treated as missing cells.
function readNumber(value: string, address: string, max: number): number {
  if (!value) return 0
  if (/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.]0+)?$/u.test(value)) {
    const n = Number(value.replace(/\s/g, '').replace(',', '.'))
    if (Number.isSafeInteger(n) && n > 0 && n <= max) return n
  }
  return invalid(address, 'Укажите целое число от 1 до ' + max + '.')
}

function readThickness(value: string, decor: string, address: string) {
  if (isFibre({ decor }) && /^0*3[.,]20*$/.test(value)) return 3.2
  if (!isFibre({ decor }) && /^\d+(?:[,.]0+)?$/.test(value)) {
    const thickness = Number(value.replace(',', '.'))
    if (thickness && validThickness({ decor, thickness })) return thickness
  }
  return invalid(
    address,
    isFibre({ decor })
      ? 'Для оргалита укажите 3,2 мм числом или оставьте ячейку пустой.'
      : 'В бланке ЛДСП укажите толщину 8, 16, 25 или 32 мм.',
  )
}

function readCell(sheet: WorkSheet, address: string) {
  const cell = sheet[address]
  if (!cell) return ''
  if (cell.f || cell.F) invalid(address, 'Замените формулу её числовым или текстовым значением.')
  if (cell.t === 'z') return ''
  if ((cell.t !== 'n' && cell.t !== 's') || (cell.t === 'n' && String(cell.z).includes('%')))
    invalid(address, 'Нужны данные бланка. Проверьте тип ячейки, формат и ошибки Excel.')
  return text(cell.v)
}

function checkFooter(sheet: WorkSheet) {
  const range = sheet['!fullref'] || sheet['!ref']
  if (!range) return
  const end = utils.decode_range(range).e.r + 1
  if (end > maxSheetRows)
    invalid(
      'После строки 40',
      'Слишком большой лист. Проверьте лишние строки и перенесите детали в отдельный бланк.',
    )
  // The actual template has totals, prices, signatures and a version in rows
  // 41–48. No part can be silently lost by inserting a row before or after them.
  for (let row = last + 1; row <= end; row++) {
    const has = (col: string) => {
      const cell = sheet[col + row]
      return cell && (text(cell.v) || cell.f || cell.F)
    }
    const a = normalize(sheet['A' + row]?.v)
    const g = normalize(sheet['G' + row]?.v)
    const footer =
      /^(?:всего|исполнитель|заказчик)/u.test(a) ||
      /^(?:площадь|кромка|ver\.)/u.test(g) ||
      normalize(sheet['I' + row]?.v) === 'итого'
    const extra =
      ['B', 'C'].find(has) ||
      (a && /^[-+]?\d/.test(a) ? 'A' : undefined) ||
      (!footer && Array.from(columns).find(has))
    if (extra)
      invalid(
        extra + row,
        'Для деталей отведены строки 11–40. Перенесите остальные позиции в отдельный файл.',
      )
  }
}

function openSheet(bytes: Uint8Array): WorkSheet {
  const xls = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((v, i) => bytes[i] === v)
  const zip = [0x50, 0x4b, 3, 4].every((v, i) => bytes[i] === v)
  if (!xls && !zip) throw new Error('Выберите бланк распила в формате XLS или XLSX.')
  if (bytes.length > 10 * 1024 * 1024) throw new Error('Размер бланка не должен превышать 10 МБ.')
  let sheet: WorkSheet | undefined
  try {
    // Inspect formulas but never execute or copy them. Keep dates distinct from numeric dimensions.
    const book = read(bytes, {
      type: 'array',
      sheets: ['1'],
      sheetRows: maxSheetRows,
      cellFormula: true,
      cellDates: true,
      cellNF: true,
      bookVBA: false,
      cellHTML: false,
      cellText: false,
    })
    sheet = book.Sheets['1']
    if (book.SheetNames.length !== 1) sheet = undefined
  } catch {
    throw new Error('Не удалось прочитать книгу Excel. Проверьте файл и защиту паролем.')
  }
  if (
    !sheet ||
    !['B9', 'C9', 'I10', 'J10'].every((address, i) =>
      new RegExp('(?:^|\\s)размер[а-я]*\\s*' + ((i % 2) + 1) + '(?!\\d)', 'i').test(
        normalize(sheet[address]?.v),
      ),
    )
  ) {
    throw new Error(
      'Нужен бланк распила ЛДСП с единственным листом «1». Для дверей, фасадов и кухонь предусмотрены другие формы.',
    )
  }
  checkFooter(sheet)
  return sheet
}

// I runs along B, J along C. Accept explicit 'нет' and dashes as absence,
// but never silently discard an unrecognised code.
function edgePair(value: string, address: string) {
  const code = noEdge.test(value) ? '' : value
  if (!/^[LDV]{0,2}$/.test(code))
    invalid(
      address,
      'Допустимы одна или две заглавные латинские буквы L, D, V без пробелов. Если кромки нет, оставьте поле пустым.',
    )
  const [one = '', two = ''] = code.split('') as Edge[]
  return { code, one, two, assumed: one !== two }
}

// Plain rectangular details do not need sketches. Preserve the exact sides
// in a human-readable G annotation when the two axis codes are ambiguous.
const sidePattern = /^Кромка \[сверху ([LDV—]), снизу ([LDV—]), слева ([LDV—]), справа ([LDV—])\](?: · |$)/u
function annotation(p: Cut) {
  const { top, bottom, left, right } = p.edges
  const sketch = p.needsSketch || needsDrawing(p)
  const specify = p.edgeConfirmed && (top !== bottom || left !== right || !(top || left))
  const sides = specify
    ? `Кромка [сверху ${top || '—'}, снизу ${bottom || '—'}, слева ${left || '—'}, справа ${right || '—'}]`
    : ''
  const note = p.note.trim() ? 'Примечание · ' + p.note.trim() : ''
  return [sketch ? 'Эскиз' : '', sides, note].filter(Boolean).join(' · ') || null
}

function readRemark(value: string, address: string) {
  const sketch = /^эскиз(?:\s*·\s*|$)/iu
  const body = value.replace(sketch, '')
  const sides = sidePattern.exec(body)
  if (!sides && /^кромка\s*\[/iu.test(body))
    invalid(address, 'Проверьте обозначения четырёх сторон кромления.')
  const rest = sides ? body.slice(sides[0].length) : body
  const isNote = /^примечание\s*·/iu.test(rest)
  const work = operations(rest)
  const needsSketch = sketch.test(value) || (!isNote && (work.drill || /^(?:эскиз|по эскизу)/iu.test(rest)))
  const isOperation = needsSketch || work.mentioned || !!sides || isNote || /^в тон(?:\s|$)/iu.test(rest)
  const note = isOperation ? rest.replace(/^примечание\s*·\s*/iu, '') : ''
  return { needsSketch, isOperation, sides, note }
}

let importIndex = 0

export function parseBook(bytes: Uint8Array, name: string, metadata?: { pack?: boolean }): Cut[] {
  const sheet = openSheet(bytes)
  const val = (address: string) => readCell(sheet, address)
  if (
    /бланк заполнен для примера/.test(normalize(val('G22'))) &&
    (/^blank_dsp\./i.test(name) || (/^r\s*500/i.test(val('G12')) && isFibre({ decor: val('G19') })))
  ) {
    throw new Error('В бланке остались учебные позиции. Удалите их или создайте новый заказ.')
  }
  const pack = normalize(val('J8'))
  if (pack && !['да', 'нет'].includes(pack)) invalid('J8', 'Укажите «ДА» или «НЕТ» для упаковки.')
  const key = ++importIndex
  const parts: Cut[] = []
  let decor = short(val('G10'), 'G10'),
    thickness = 0,
    edgeColor = ''
  function startGroup(label: string) {
    decor = label
    thickness = 0
    edgeColor = ''
  }
  for (let row = first; row <= last; row++) {
    const [a, b, c, qty, e, f, g, h, i, j] = Array.from(columns, (l) => val(l + row))
    const remark = readRemark(g, 'G' + row)
    const isInstruction = row >= 22 && row <= 39 && instruction.test(normalize(g))
    // The sample form has pre-numbered empty lines. A or a heading alone is not a part.
    if (![b, c, qty, e, f, h, i, j].some(Boolean) && !remark.isOperation) {
      if (!isInstruction) startGroup(short(g, 'G' + row))
      continue
    }
    const problems: string[] = []
    if (!isInstruction && g && !remark.isOperation && normalize(decor) !== normalize(g)) {
      if (!decor || materialLabel(g)) startGroup(short(g, 'G' + row))
      else {
        remark.note = g
        problems.push(
          'Текст из G' +
            row +
            ' сохранён в примечании. Если это новый декор, укажите его в материале и проверьте следующие строки.',
        )
      }
    }
    if (e) thickness = readThickness(e, decor, 'E' + row)
    if (h) edgeColor = short(h, 'H' + row)
    const along = edgePair(i, 'I' + row)
    const across = edgePair(j, 'J' + row)
    let edges: Cut['edges'] = { top: along.one, bottom: along.two, left: across.one, right: across.two }
    if (remark.sides) {
      const [top, bottom, left, right] = remark.sides.slice(1).map((s) => (s === '—' ? '' : (s as Edge)))
      if (top + bottom !== along.code || left + right !== across.code)
        invalid('G' + row, 'Указанные стороны не совпадают с кодами в I' + row + ' и J' + row + '.')
      edges = { top, bottom, left, right }
    }
    const assumed = !remark.sides && (along.assumed || across.assumed)
    if (/мдф|mdf|фанера|стекло|зеркало|^металл$|хдф|hdf/iu.test(decor))
      problems.push('Проверьте материал. Конструктор рассчитан на ЛДСП и оргалит.')
    if (f) problems.push('Проверьте сложность в F' + row + '. Значение не переносится в новый бланк.')
    const limit = stockLimits({ decor })
    parts.push({
      key: 'xls-' + key + '-' + row,
      id: readNumber(a, 'A' + row, MAX_ID),
      b: readNumber(b, 'B' + row, limit.b),
      c: readNumber(c, 'C' + row, limit.c),
      qty: readNumber(qty, 'D' + row, MAX_QTY),
      thickness,
      decor,
      edgeColor,
      edges,
      edgeConfirmed: !!remark.sides || (!!(i || j) && !assumed),
      holes: [],
      needsSketch: remark.needsSketch,
      note: short(remark.note, 'G' + row),
      source: { book: name, row, assumed, unsupported: problems.join(' ') || undefined },
    })
  }
  if (!parts.length) throw new Error('В бланке нет заполненных позиций.')
  if (metadata) metadata.pack = pack ? pack === 'да' : undefined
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
    // The sample form uses a literal Оргалит heading inside G11:G40.
    // Its area calculation treats everything below that marker as fibreboard.
    const sorted = Array.from(groups.values()).sort((a, b) => Number(isFibre(a[0])) - Number(isFibre(b[0])))
    for (const group of sorted) {
      for (const [index, p] of group.entries()) {
        const headers = isFibre(p) ? (p.decor === 'Оргалит' ? ['Оргалит'] : ['Оргалит', p.decor]) : [p.decor]
        if (!page || row + (index === 0 ? 1 + headers.length : 0) > last) {
          page = newPage(customer)
          pages.push(page)
          row = first
          if (!isFibre(p)) page.rows[9][6] = p.decor
          else for (const caption of headers) page.rows[row++ - 1][6] = caption
        } else if (index === 0) {
          row++ // separator
          for (const caption of headers) page.rows[row++ - 1][6] = caption
        }
        const { top, bottom, left, right } = p.edges
        page.rows[row - 1] = [
          p.id || null,
          p.b || null,
          p.c || null,
          p.qty || null,
          p.thickness || null,
          null,
          annotation(p),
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
    totals[isFibre(p) ? 'fiber' : 'area'] += p.b * p.c * p.qty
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

const bookName = (i: number) => 'Распил — часть ' + (i + 1) + '.xls'

export function bookNames(parts: Cut[]) {
  return paginate(parts, { name: '', phone: '', email: '', pack: false }).map((_, i) => bookName(i))
}

/** New BIFF8 files. Never copy unknown formulas, VBA streams or contacts from an input workbook. */
export function writeBooks(parts: Cut[], customer: Customer): { name: string; bytes: Uint8Array }[] {
  if (!parts.length) throw new Error('Добавьте хотя бы одну деталь.')
  for (const [index, p] of parts.entries()) {
    const limit = stockLimits(p)
    const address = 'Позиция ' + (index + 1)
    const guard = (value: number, max: number, label: string) => {
      if (!Number.isSafeInteger(value) || value <= 0 || value > max)
        invalid(address, label + ' — целое число от 1 до ' + max + '.')
    }
    guard(p.id, MAX_ID, 'Номер')
    guard(p.b, limit.b, 'Размер 1')
    guard(p.c, limit.c, 'Размер 2')
    guard(p.qty, MAX_QTY, 'Количество')
    if (!validThickness(p)) invalid(address, 'Проверьте толщину материала.')
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      if (!['', 'L', 'D', 'V'].includes(p.edges[side])) invalid(address, 'Проверьте обозначения кромки.')
    }
    for (const value of [p.decor, p.edgeColor, p.note]) short(value, address)
  }
  return paginate(parts, customer).map((page, i) => ({
    name: bookName(i),
    bytes: serialize(page),
  }))
}
