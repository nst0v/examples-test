import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, parse, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import XLSX from 'xlsx'

const root = fileURLToPath(new URL('../', import.meta.url))
const templates = ['blank_dsp', 'blank_pokraska_mdf', 'blank-zakaza-dveri-kupe', 'price_kuhni']
const examples = ['correct-1', 'correct-2', 'correct-3', 'uncorrect-1']
// Only the photographed sheets whose numbers were checked against the order.
const photos = [1, 2, 3, 4, 7, 8, 9, 10]
const books = ['часть 1', 'часть 2']

const normalize = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase()

export function classify(path) {
  const stem = normalize(parse(path).name)
  if (examples.includes(stem)) return { kind: 'example', stem }
  if (templates.includes(stem)) return { kind: 'template', stem }
  if (books.includes(stem)) return { kind: 'order', stem }
  if (photos.some((id) => String(id) === stem)) return { kind: 'photo', stem }
  return null
}

async function discover(dir, files = new Map()) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await discover(path, files)
    if (!entry.isFile()) continue
    const source = classify(path)
    if (!source) continue
    if (files.has(source.stem))
      throw new Error(`Неоднозначный источник «${source.stem}». Найдено несколько файлов.`)
    files.set(source.stem, path)
  }
  return files
}

// Require the original compound document and BIFF8 workbook stream. There is
// no formula evaluation, macro execution or traversal of workbook links.
export async function readWorkbook(path, namesOnly = false) {
  const bytes = await readFile(path)
  const ole = bytes.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1'
  const stream = ole && XLSX.CFB.find(XLSX.CFB.read(bytes, { type: 'buffer' }), 'Workbook')?.content
  if (
    !stream ||
    stream.length < 8 ||
    stream.readUInt16LE(0) !== 0x0809 ||
    stream.readUInt16LE(4) !== 0x0600
  ) {
    throw new Error('Для импорта требуется книга XLS в формате BIFF8.')
  }
  const workbook = XLSX.read(bytes, {
    type: 'buffer',
    bookSheets: namesOnly,
    bookVBA: false,
    bookFiles: false,
    sheetRows: 45,
    cellHTML: false,
    cellText: false,
    cellFormula: true,
  })
  if (namesOnly) return workbook.SheetNames
  const sheet = workbook.Sheets['1']
  if (!sheet?.B9 || !sheet.C9 || !sheet.I10 || !sheet.J10) {
    throw new Error('Не найдена таблица распила на листе «1».')
  }
  return sheet
}

function value(sheet, address) {
  const raw = sheet[address]?.v
  if (typeof raw === 'number') return raw
  return typeof raw === 'string' && raw.trim() ? raw : null
}

function measurement(raw) {
  if (typeof raw === 'number') return raw
  const text = normalize(raw)
  return /^[+-]?\d+(?:[,.]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : null
}

function materialOf(decor) {
  if (/оргалит|двп|хдф|hdf/iu.test(decor)) return 'Оргалит'
  if (!decor || /мдф|mdf|фанера|стекло|зеркало|металл/iu.test(decor)) return 'Неизвестно'
  // The DSP form describes ЛДСП by default. G commonly gives only a colour.
  return 'ЛДСП'
}

function rowKind(cells, row) {
  const g = normalize(cells[6])
  // A is often pre-numbered all the way through the instruction block.
  if (cells.some((v, i) => i !== 0 && i !== 6 && v !== null)) return 'part'
  if (!g) return 'separator'
  if (
    row >= 22 &&
    row <= 39 &&
    /^(?:\d+\)|из конечных|толщину кромки|поясняем|[ldv]{1,2}\s*[-–—])/i.test(g)
  ) {
    return 'instruction'
  }
  return isNote(g) ? 'part' : 'heading'
}

const isNote = (text) => /^(?:эскиз|по эскизу|[rр]\s*\d|в тон|радиус|присадка|фрезеровка|петл)/iu.test(text)

/** Source cells remain separate from effective (inherited) attributes. */
export function extractParts(sheet, book) {
  const parts = []
  let decor = '',
    decorRow = null,
    thickness = null,
    thicknessRow = null
  function startGroup(label, row) {
    decor = String(label ?? '').trim()
    decorRow = decor ? row : null
    thickness = null
    thicknessRow = null
  }
  startGroup(value(sheet, 'G10'), 10)
  for (let row = 11; row <= 40; row++) {
    const cells = Array.from('ABCDEFGHIJ', (column) => value(sheet, column + row))
    const kind = rowKind(cells, row)
    if (kind === 'instruction') continue
    if (kind !== 'part') {
      startGroup(cells[6], row)
      continue
    }
    const [a, b, c, qty, e, , g] = cells
    if (g && !isNote(normalize(g)) && normalize(g) !== normalize(decor)) startGroup(g, row)
    if (e !== null) {
      thickness = measurement(e)
      thicknessRow = row
    }
    parts.push({
      id: measurement(a) ?? 0,
      book,
      row,
      b: measurement(b),
      c: measurement(c),
      qty: measurement(qty),
      thickness,
      thicknessRow,
      decor,
      decorRow,
      material: materialOf(decor),
      cells,
    })
  }
  return parts
}

function bookInfo(sheet, book) {
  // The cached values in H are only for comparison with the row calculation.
  const saved = Object.fromEntries(
    ['area', 'fiber', 'L', 'D', 'V'].map((key, index) => [
      key,
      measurement(value(sheet, 'H' + (41 + index))),
    ]),
  )
  return {
    book,
    file: books[book - 1] + '.xls',
    saved,
    j7Formula: Boolean(sheet.J7?.f),
    j7Zero: !sheet.J7?.f && value(sheet, 'J7') === 0,
    missingContacts: ['C5', 'G5', 'I5'].filter((address) => !normalize(value(sheet, address))),
    packing: String(value(sheet, 'J8') ?? ''),
  }
}

async function prepareImage(path, name, dir) {
  const input = sharp(path)
  const { format } = await input.metadata()
  if (format !== 'jpeg' && format !== 'gif' && format !== 'webp')
    throw new Error(`Неожиданный формат изображения «${name}».`)
  // Re-encode without EXIF, GPS, device details, comments or a thumbnail.
  const output = input.rotate()
  if (name.endsWith('.gif')) await output.gif().toFile(join(dir, name))
  else await output.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(join(dir, name))
}

// The constructor is independent of the optional local demonstration. Never leave
// a previous client's generated files in a new build when those sources are missing.
export async function importOrder(directory = root, { allowEmpty = false } = {}) {
  const data = join(directory, 'data')
  const sources = await discover(data).catch((error) => {
    if (allowEmpty && error.code === 'ENOENT' && error.path === data) return new Map()
    throw error
  })
  const missing = books.find((stem) => !sources.has(stem))
  if (missing) {
    if (!allowEmpty) throw new Error(`Не найдена книга «${missing}».`)
    return saveOrder(directory, new Map(), {
      parts: [],
      books: [],
      photos: [],
      templates: [],
      examples: [],
      nameMismatch: false,
      templateJ7Formula: false,
    })
  }
  const availableTemplates = templates.filter((stem) => sources.has(stem))
  let templateJ7Formula = false
  for (const stem of availableTemplates) {
    if (stem === 'blank_dsp') {
      const sheet = await readWorkbook(sources.get(stem))
      templateJ7Formula = Boolean(sheet.J7?.f)
    } else {
      await readWorkbook(sources.get(stem), true)
    }
  }
  const sheets = await Promise.all(books.map((stem) => readWorkbook(sources.get(stem))))
  const names = sheets.map((sheet) => normalize(value(sheet, 'C5'))).filter(Boolean)
  const order = {
    parts: sheets.flatMap((sheet, index) => extractParts(sheet, index + 1)),
    books: sheets.map((sheet, index) => bookInfo(sheet, index + 1)),
    nameMismatch: new Set(names).size > 1,
    photos: photos.filter((id) => sources.has(String(id))),
    examples: examples
      .filter((stem) => sources.has(stem))
      .map((stem) => stem + (stem === 'uncorrect-1' ? '.jpg' : '.gif')),
    templates: availableTemplates.map((stem) => stem + '.xls'),
    templateJ7Formula,
  }
  return saveOrder(directory, sources, order)
}

async function saveOrder(directory, sources, order) {
  const media = join(directory, 'public/media')
  const generated = join(directory, 'src/generated')
  await mkdir(media, { recursive: true })
  await mkdir(generated, { recursive: true })
  for (const stem of [...examples, ...photos.map(String)]) {
    const name = stem + (stem.startsWith('correct-') ? '.gif' : '.jpg')
    if (sources.has(stem)) await prepareImage(sources.get(stem), name, media)
    else await rm(join(media, name), { force: true })
  }
  await writeFile(join(generated, 'order.json'), JSON.stringify(order) + '\n')
  return order
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url))
  await importOrder(root, { allowEmpty: true })
