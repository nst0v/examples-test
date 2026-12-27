import type { Part, Sketch, Side } from './model'
import { mm, number as fmt } from './calculations'

export interface Finding {
  partId?: number
  key: string
  status: 'error' | 'ask' | 'ok'
  title: string
  detail: string
  source: string
  location: string
  original: string
  calculation: string
  confidence: string
  question: string
  url: string
}

const references = {
  form: ['Правила заполнения', 'instrukcii.html'],
  drill: ['Правила присадки', 'i_prisadka.html'],
  offset: ['Отступы от кромки', 'otstup-8mm.html'],
  edge: ['Условия кромления', 'naneseniekromki.html'],
  thin: ['Бланк G34:G38 и прайс', 'ceni.html'],
  step: ['Система 32', 'System_32.pdf'],
}
type Report = (rule: keyof typeof references, finding: Omit<Finding, 'source' | 'url' | 'confidence'>) => void
type Drawing = Sketch['drawing']
const sideNames: Record<Side, string> = { left: 'слева', right: 'справа', top: 'сверху', bottom: 'снизу' }
const dimensions = (x: number, y: number) => fmt(x) + ' × ' + mm(y)
const value = (p: Part, column: number) => String(p.cells[column] ?? '').trim()
const noEdge = (raw: string) => /^(0|нет|[-–—])$/i.test(raw)
const code = (raw: string) => (noEdge(raw) ? '' : raw)
const validCode = (s: string) => /^[LDV]{0,2}$/.test(s)
const positive = (n: number | null): n is number => n !== null && n > 0 && Number.isInteger(n)

// Коды I идут вдоль B и наращивают C. Коды J идут вдоль C и наращивают B.
// Считаем в десятых миллиметра, включая смешанные пары DL.
function tenths(raw: string, thickness = 32): number {
  const edges = code(raw)
  if (!validCode(edges)) return 0
  return [...edges].reduce(
    (sum, edge) => sum + (edge === 'L' ? 4 : edge === 'D' ? 8 : thickness === 32 ? 20 : 0),
    0,
  )
}

export function finish(part: Part): { b: number; c: number } {
  const t = part.thickness ?? 0
  return {
    b: ((part.b ?? 0) * 10 + tenths(value(part, 9), t)) / 10,
    c: ((part.c ?? 0) * 10 + tenths(value(part, 8), t)) / 10,
  }
}

export function sawSize(final: number, code: string): number {
  return Math.round((Math.round(final * 10) - tenths(code)) / 10)
}

function checkForm(p: Part, report: Report) {
  const r = p.row
  const fields = [p.id, p.b, p.c, p.qty]
  const bad = fields.flatMap((n, k) => (positive(n) ? [] : ['A', 'B', 'C', 'D'][k] + r))
  if (bad.length)
    report('form', {
      key: 'fields',
      status: fields.some((n, k) => n !== null && !positive(n) && (k !== 0 || value(p, k))) ? 'error' : 'ask',
      title: 'Проверьте строку заказа',
      detail: `В ${bad.join(', ')} нужны целые числа больше нуля.`,
      location: bad.join(', '),
      original: bad.map((cell) => value(p, 'ABCD'.indexOf(cell[0])) || 'пусто').join(', '),
      calculation: 'Номер, размеры распила и количество должны быть положительными целыми.',
      question: `Укажите положительные целые значения в ${bad.join(', ')}.`,
    })
  if (p.material === 'Неизвестно' || !p.decor)
    report('form', {
      key: 'material',
      status: 'ask',
      title: 'Уточните материал',
      detail: 'Нужны тип плиты и декор для этой группы.',
      location: 'G' + (p.decorRow ?? r),
      original: p.decor || 'пусто',
      calculation: 'От материала зависят допустимый формат и обработка.',
      question: 'Какой материал и декор использовать?',
    })
  if (p.material !== 'Оргалит' && !positive(p.thickness)) {
    const header = p.decorRow && p.decorRow < r ? 'G' + p.decorRow : ''
    report('form', {
      key: 'thickness',
      status: 'ask',
      title: header ? 'Уточните толщину новой группы' : 'Уточните толщину плиты',
      detail:
        (header ? `После заголовка ${header} толщина в E${r} не задана.` : `Укажите толщину плиты в E${r}.`) +
        (!value(p, 8) && !value(p, 9) ? ' Кромки тоже не указаны.' : ''),
      location: [header, 'E' + r].filter(Boolean).join(', '),
      original: value(p, 4) || 'пусто',
      calculation: 'Толщину предыдущей группы нельзя переносить без подтверждения.',
      question: `Какую толщину плиты указать в E${r}?`,
    })
  }
  if (p.material === 'Неизвестно' || !positive(p.b) || !positive(p.c)) return
  const [maxB, maxC] = p.material === 'Оргалит' ? [2715, 1670] : [2770, 2040]
  if (p.b > maxB || p.c > maxC)
    report('form', {
      key: 'format',
      status: 'error',
      title: 'Превышен формат листа',
      detail: `Пильный размер ${dimensions(p.b, p.c)}. Максимум для материала — ${dimensions(maxB, maxC)}.`,
      location: `B${r}:C${r}`,
      original: dimensions(p.b, p.c),
      calculation: `Вдоль текстуры до ${mm(maxB)}, поперёк до ${mm(maxC)}.`,
      question: 'Уточните габариты с учётом формата листа и направления текстуры.',
    })
}

function checkProcessing(p: Part, sketch: Sketch | undefined, report: Report): boolean {
  const r = p.row
  const i = value(p, 8),
    j = value(p, 9)
  const codes = [code(i), code(j)]
  const location = `I${r}:J${r}`
  const original = [i || 'пусто', j || 'пусто'].join(' / ')
  if (codes.some((s) => !validCode(s))) {
    report('form', {
      key: 'code',
      status: 'ask',
      title: 'Проверьте обозначения кромок',
      detail: 'Укажите одну или две латинские буквы без пробелов.',
      location,
      original,
      calculation: 'Каждая буква D, L или V обозначает обработку одного торца.',
      question: `Уточните коды кромок в ${location}.`,
    })
    return false
  }
  if (codes.some((s) => s.includes('V')) && p.thickness !== 32) {
    report('edge', {
      key: 'veneer',
      status: 'ask',
      title: 'Кромку V нужно согласовать',
      detail: 'V толщиной 2 мм рассчитана на склейку 16 + 16 мм. В габарит её пока не включаем.',
      location,
      original,
      calculation: `Толщина плиты — ${p.thickness ? mm(p.thickness) : 'не указана'}.`,
      question: 'Подтвердите толщину плиты и возможность нанести кромку V.',
    })
    return false
  }
  if (codes.some((s) => s.includes('L'))) {
    const double = codes.includes('LL')
    report('thin', {
      key: 'thin',
      status: double ? 'ask' : 'ok',
      title: 'Толщина кромки L по бланку — 0,4 мм',
      detail: 'В общей инструкции встречается 0,45 мм. Для одной тонкой кромки можно обойтись без вычета.',
      location,
      original,
      calculation: double
        ? 'Для LL разница составляет 0,1 мм. В расчёте принято 2 × 0,4 мм.'
        : 'В расчёте принято 0,4 мм на каждую L.',
      question: double ? 'Подтвердите толщину кромки L для расчёта габаритов.' : '',
    })
  }
  if (positive(p.b) && positive(p.c) && (p.c < 55 || p.b < 200) && codes.some((s) => s.length > 1)) {
    report('edge', {
      key: 'small',
      status: 'ask',
      title: 'Согласуйте кромление узкой детали',
      detail: `${p.c < 55 ? 'Ширина ' + mm(p.c) : 'Длина ' + mm(p.b)}. По бланку обработать нужно ${codes[0].length + codes[1].length} торца.`,
      location: `B${r}:C${r}, ${location}`,
      original,
      calculation:
        'При ширине меньше 55 мм или длине меньше 200 мм допускается обработка одной длины и одной ширины.',
      question: `Как обработать торцы детали ${dimensions(p.b, p.c)} с учётом ограничения на кромление?`,
    })
  }
  if (!i && !j && p.material === 'ЛДСП')
    report('form', {
      key: 'processing',
      status: 'ask',
      title: 'Обработка торцов не указана',
      detail: `В I${r} и J${r} нет отметок о кромке.`,
      location,
      original,
      calculation: 'Пустые поля не подтверждают отсутствие кромки.',
      question: 'Нужна ли кромка и на каких торцах?',
    })
  for (const [k, s] of codes.entries()) {
    if (s.length !== 1) continue
    const horizontal = k === Number(sketch?.drawing.swapAxesForXls ?? false)
    const marked = sketch?.drawing.markedDEdges.filter(
      (side) => ['top', 'bottom'].includes(side) === horizontal,
    )
    if (s === 'D' && marked?.length === 1) continue
    report('form', {
      key: 'single-' + k,
      status: 'ask',
      title: 'Уточните торец для кромки',
      detail: `Одна кромка ${s} вдоль ${k ? 'C' : 'B'}. Нужна привязка к торцу.`,
      location: (k ? 'J' : 'I') + r,
      original: s,
      calculation: 'Одна буква задаёт количество сторон без указания конкретной стороны.',
      question: `На какой торец вдоль ${k ? 'C' : 'B'} нанести кромку ${s}?`,
    })
  }
  return true
}

function compareEdges(p: Part, sketch: Sketch, report: Report) {
  const { markedDEdges: sides, swapAxesForXls: swap, x, y } = sketch.drawing
  const alongX = sides.filter((side) => side === 'top' || side === 'bottom').length
  const alongY = sides.length - alongX
  const expected = swap ? [alongY, alongX] : [alongX, alongY]
  const actual = [value(p, 8), value(p, 9)].map((s) => [...s].filter((ch) => ch === 'D').length)
  const r = p.row
  const different = [0, 1].filter((k) => expected[k] !== actual[k])
  const cells = ['I' + r, 'J' + r]
  if (!different.length) return false
  const original = `${cells[0]} — ${value(p, 8) || 'пусто'}, ${cells[1]} — ${value(p, 9) || 'пусто'}`
  const marked = sides.map((side) => sideNames[side]).join(' и ')
  const swapped = expected[0] === actual[1] && expected[1] === actual[0]
  const second = different.length === 1 && actual[different[0]] === 2 && expected[different[0]] === 1
  const cell = cells[different[0]]
  const from = cells[actual[0] > actual[1] ? 0 : 1]
  const to = cells[actual[0] > actual[1] ? 1 : 0]
  const edgeLength = alongX > alongY ? x : y
  const missing = (Object.keys(sideNames) as Side[])
    .filter((s) => !sides.includes(s))
    .map((s) => sideNames[s])
    .join(' и ')
  const edgeCount = actual[0] + actual[1]
  const countLabel = edgeCount === 1 ? '1 кромка' : edgeCount === 0 ? '0 кромок' : edgeCount + ' кромки'
  const cut = different[0] === 0 ? p.c : p.b
  const byCount = (n: number) => {
    const result = ((cut ?? 0) * 10 + 8 * n) / 10
    return fmt(result) + ' → ' + mm(Math.round(result))
  }
  const location = `${different.map((k) => cells[k]).join(', ')}, ${sketch.file}`
  if (swapped)
    report('form', {
      key: 'direction',
      status: 'error',
      title: 'Кромки указаны по другой стороне',
      detail: `На эскизе D идут вдоль стороны ${mm(edgeLength)}. В бланке DD стоит в ${from} вместо ${to}.`,
      location,
      original,
      calculation: `При этой ориентации кромки ${marked} относятся к ${to}.`,
      question: `Перенести DD из ${from} в ${to}, вдоль стороны ${mm(edgeLength)}?`,
    })
  else
    report('form', {
      key: 'edges',
      status: 'ask',
      title: second ? `Уточните вторую кромку в ${cell}` : 'Уточните количество кромок',
      detail: `В бланке ${countLabel} D. ${marked ? 'На эскизе D видна только ' + marked : 'На эскизе D не отмечена'}.`,
      location,
      original,
      calculation:
        second && positive(cut)
          ? `С двумя кромками D получается ${byCount(2)}, с одной — ${byCount(1)}.`
          : 'Неподписанные торцы требуют подтверждения.',
      question: second
        ? `Точно ли нужны обе кромки D в ${cell}?`
        : missing
          ? `Нужна ли кромка D ${missing}?`
          : 'Сверьте число кромок D с эскизом.',
    })
  return true
}

function compareDimensions(p: Part, sketch: Sketch, uncertainEdges: boolean, report: Report) {
  const d = sketch.drawing
  const final = finish(p)
  const target = d.swapAxesForXls ? { b: d.y, c: d.x } : { b: d.x, c: d.y }
  const r = p.row
  const mismatches = (['b', 'c'] as const).filter((k) => Math.round(final[k]) !== target[k])
  // При разных обозначениях кромок проверяем и вариант по рисунку.
  // Если он объясняет разницу, не выдаём её за вторую независимую ошибку.
  for (const k of mismatches) {
    const isY = d.swapAxesForXls ? k === 'b' : k === 'c'
    const marked = d.markedDEdges.filter((s) => ['top', 'bottom'].includes(s) === isY)
    const raw = p[k]!
    const finished = final[k]
    const cell = k.toUpperCase() + r
    const edges = value(p, k === 'b' ? 9 : 8)
    const location = `${cell}, ${sketch.file}`
    const original = `${cell} — ${mm(raw)}, эскиз — ${mm(target[k])}`
    const axes = isY ? d.faceHoleYs : d.faceHoleXs
    const first = Math.min(...axes),
      last = Math.max(...axes)
    const span = last - first
    if (k === 'c' && last > finished) {
      const deficit = (target[k] * 10 - finished * 10) / 10
      const excess = (last * 10 - finished * 10) / 10
      report('drill', {
        key: 'overflow',
        status: 'error',
        title: 'Отверстия не помещаются по ширине',
        detail:
          (span > finished ? `Между центрами ${mm(span)}.` : `Дальняя ось на ${mm(last)}.`) +
          ` По бланку ширина с кромкой всего ${mm(finished)}.`,
        location,
        original,
        calculation: `До ширины ${mm(target[k])} не хватает ${mm(deficit)}. Ось на ${mm(last)} выходит за край на ${mm(excess)}.`,
        question: `На эскизе ширина ${mm(target[k])}, в ${cell} указано ${mm(raw)} до кромления. Какую ширину принять для распила?`,
      })
      continue
    }
    if (uncertainEdges && sawSize(target[k], 'D'.repeat(marked.length)) === raw) continue
    const label = k === 'b' ? 'Длина' : 'Ширина'
    const other = k === 'b' ? 'c' : 'b'
    const matched = !mismatches.includes(other) && p[other] !== target[other]
    report('form', {
      key: 'size-' + k,
      status: 'error',
      title: `${label} расходится с эскизом на ${mm(Math.abs(target[k] - Math.round(finished)))}`,
      detail: `В ${cell} указано ${mm(raw)}. На эскизе ${mm(target[k])}. Уточните ${k === 'b' ? 'длину' : 'ширину'}.`,
      location,
      original,
      calculation:
        `Под ${mm(target[k])} нужен распил ${mm(sawSize(target[k], edges))}.` +
        (matched
          ? ` По другой оси с кромкой ${p[other]} → ${fmt(final[other])} → ${mm(target[other])}.`
          : ''),
      question: `Какую ${k === 'b' ? 'длину' : 'ширину'} принять для распила при размере ${mm(target[k])} на эскизе и ${mm(raw)} в ${cell}?`,
    })
  }
}

function checkDrills(sketch: Sketch, rotatedMatch: boolean, report: Report) {
  const d = sketch.drawing
  const { faceHoleXs: xs, faceHoleYs: ys, faceDiameter: diameter, faceDepth: depth } = d
  const location = sketch.file
  const original = 'Ø' + dimensions(diameter, depth)
  const unsupported =
    !['5×13', '8×13', '8×0', '15×13', '20×13', '35×12', '50×12', '5×0', '60×0'].includes(
      `${diameter}×${depth}`,
    ) || d.endDrills.some((h) => !['5×34', '8×24', '8×34'].includes(`${h.diameter}×${h.depth}`))
  if (unsupported)
    report('drill', {
      key: 'drill',
      status: 'ask',
      title: 'Согласуйте вид сверления',
      detail: 'Сверьте диаметр и глубину с таблицей разрешённых отверстий.',
      location,
      original: [original, ...d.endDrills.map((h) => 'Ø' + dimensions(h.diameter, h.depth))].join(', '),
      calculation: 'Типы сверления в пласти и в торце проверяются отдельно.',
      question: 'Уточните тип крепежа, диаметры и глубину сверления.',
    })
  const offsets = {
    left: Math.min(...xs),
    right: d.x - Math.max(...xs),
    top: Math.min(...ys),
    bottom: d.y - Math.max(...ys),
  }
  if (
    Object.values(offsets).some((n) => n < diameter / 2) ||
    d.endDrills.some((h) => h.ys.some((y) => y < h.diameter / 2 || d.y - y < h.diameter / 2))
  ) {
    report('drill', {
      key: 'bounds',
      status: 'error',
      title: 'Отверстие пересекает край детали',
      detail: 'По размерам эскиза отверстие выходит за контур.',
      location,
      original,
      calculation: 'Проверьте расстояние от центра до края с учётом радиуса отверстия.',
      question: 'Уточните привязку отверстий к краям детали.',
    })
  }
  if (diameter === 35) return
  const tooClose = d.markedDEdges.filter((side) => offsets[side] < 8.5)
  if (tooClose.length) {
    const sides = tooClose.map((side) => sideNames[side]).join(' и ')
    const sizes = [...new Set(tooClose.map((side) => mm(offsets[side])))].join(' и ')
    const cap = sides[0].toUpperCase() + sides.slice(1)
    report('offset', {
      key: 'offset',
      status: 'ask',
      title: rotatedMatch ? 'После поворота размеры совпадают' : `Проверьте отступ ${sides}`,
      detail: `${cap} до оси ${sizes}. При кромке D нужно не менее 8,5 мм.`,
      location: `${location} · ${sides}`,
      original: `${original}, отступ ${sizes}`,
      calculation:
        (rotatedMatch
          ? `Эскиз ${dimensions(d.x, d.y)} после поворота на 90° даёт ${dimensions(d.y, d.x)}. `
          : '') + 'Отступ проверен только от торцов с отметкой D.',
      question: `Какой отступ принять ${sides} вместо ${sizes}? Для кромки D нужно не менее 8,5 мм.`,
    })
  }
  if (diameter !== 15 || depth !== 13) return
  const ends = [...new Set(d.endDrills.flatMap((h) => h.sides))]
  const offending = (ends.length ? ends : (['left', 'right'] as Side[])).filter((s) => offsets[s] !== 34)
  if (offending.length) {
    const sizes = [...new Set(offending.map((side) => mm(offsets[side])))].join(' и ')
    const sides = offending.map((side) => sideNames[side]).join(' и ')
    const end = d.endDrills.find((h) => h.diameter === 8 && h.depth === 34)
    report('drill', {
      key: 'eccentric',
      status: 'error',
      title: 'Проверьте центры эксцентриков',
      detail: `В пласти ${sides} до центра Ø15 × 13 указано ${sizes}. Требуется 34 мм.`,
      location: `${location} · ${sides}`,
      original: `${original}, отступ ${sizes}`,
      calculation:
        'Для Ø15 × 13 центр должен быть в 34 мм от края.' +
        (end ? ' В торце Ø8 × 34 число 34 задаёт глубину.' : ''),
      question: `Уточните отступ до центра Ø15 × 13 ${sides}. Для эксцентрика требуется 34 мм вместо ${sizes}.`,
    })
  }
}

function lines(d: Drawing) {
  // Привязка по Y для каждой линии сверления своя. Торцевые Ø8 × 24 и Ø8 × 34
  // могут принадлежать одной линии. Центры на разных торцах не смешиваем.
  const sides = [...new Set(d.endDrills.flatMap((h) => h.sides))]
  return [
    d.faceHoleYs,
    ...sides.map((s) => d.endDrills.flatMap((h) => (h.sides.includes(s) ? h.ys : []))),
  ].map((ys) => [...new Set(ys)].sort((a, b) => a - b))
}

function checkChain(sketch: Sketch, report: Report) {
  const d = sketch.drawing
  const chain = d.chainY
  const original = chain.join(' + ')
  const allLines = lines(d)
  const centers = [...new Set(allLines.flat())].sort((a, b) => a - b)
  const total = chain.reduce((a, b) => a + b, 0)
  if (
    total !== d.y ||
    centers.length !== chain.length - 1 ||
    centers.some((v, i) => v !== chain.slice(0, i + 1).reduce((a, b) => a + b, 0))
  ) {
    report('drill', {
      key: 'chain',
      status: 'ask',
      title: 'Проверьте размерную цепочку',
      detail: 'Сверьте привязку центров и общий размер на эскизе.',
      location: sketch.file,
      original,
      calculation: `${original} = ${mm(total)}. Габарит ${mm(d.y)}.`,
      question: 'Уточните габарит и привязки всех центров на эскизе.',
    })
  }
  if (d.faceDiameter === 35) return
  const bad = allLines.find((line) => line.some((axis, i) => i > 0 && (axis - line[i - 1]) % 32 !== 0))
  if (!bad) return
  const intervals = bad.slice(1).map((axis, i) => axis - bad[i])
  const relative = bad[1] - bad[0]
  const proposed = Math.round(relative / 32) * 32
  const other = bad[2] - bad[0] - proposed
  const alternative =
    bad.length === 3 && proposed > 0 && other > 0 && other % 32 === 0
      ? `Вариант ${proposed} и ${mm(other)} сдвинет среднюю ось с ${bad[1]} до ${mm(bad[0] + proposed)}. Без ответной детали не применять.`
      : 'Сверьте расположение отверстий с ответной деталью.'
  report('step', {
    key: 'step',
    status: d.swapAxesForXls ? 'ask' : 'error',
    title: d.swapAxesForXls ? 'Уточните ось ширины' : 'Шаг не кратен 32 мм',
    detail: `На стороне ${mm(d.y)} интервалы ${intervals.join(' и ')} мм. ${d.swapAxesForXls ? 'Если это ширина, нужен шаг, кратный 32 мм.' : 'Межцентровые расстояния должны быть кратны 32 мм.'}`,
    location: sketch.file,
    original: `${original} = ${mm(total)}`,
    calculation: alternative,
    question: `Какая сторона считается шириной? Сверьте интервалы ${intervals.join(' и ')} мм с ответной деталью.`,
  })
}

function matched(p: Part, sketch: Sketch | undefined, report: Report) {
  const r = p.row
  const final = finish(p)
  const d = sketch?.drawing
  const steps = d ? d.faceHoleYs.slice(1).map((axis, i) => axis - d.faceHoleYs[i]) : []
  const step = d && d.faceDiameter !== 35 && steps.length ? ` Шаг ${steps.join(' и ')} мм кратен 32 мм.` : ''
  report(d ? 'drill' : 'form', {
    key: 'match',
    status: 'ok',
    title: d ? 'Размеры и присадка совпадают' : 'Пильные размеры в пределах формата',
    detail: d
      ? `После кромления и округления ${dimensions(Math.round(final.b), Math.round(final.c))}.${step}`
      : 'Для простой прямоугольной детали эскиз не нужен.',
    location: `B${r}:C${r}` + (sketch ? ', ' + sketch.file : ''),
    original: dimensions(p.b!, p.c!),
    calculation:
      `По указанным кромкам получается ${dimensions(final.b, final.c)}.` +
      (d?.swapAxesForXls ? ' Сравнение после поворота эскиза на 90°.' : ''),
    question: '',
  })
}

export function checkPart(part: Part, sketch?: Sketch): Finding[] {
  const results: Finding[] = []
  const report: Report = (rule, entry) => {
    const [source, path] = references[rule]
    const confidence = entry.status === 'ask' ? 'Нужно подтверждение' : 'Проверено расчётом'
    results.push({ ...entry, source, confidence, url: 'https://dspkomplekt.ru/' + path, partId: part.id })
  }
  checkForm(part, report)
  if (sketch && sketch.partId !== part.id) {
    report('form', {
      key: 'number',
      status: 'ask',
      title: 'Номера детали не совпадают',
      detail: 'Сверьте номер на листе с колонкой A.',
      location: 'A' + part.row,
      original: String(part.id),
      calculation: `На эскизе указан № ${sketch.partId}.`,
      question: 'Уточните, к какой строке относится эскиз.',
    })
    return results
  }
  const usable = checkProcessing(part, sketch, report)
  if (sketch) {
    const d = sketch.drawing,
      size = finish(part)
    const rotatedMatch = d.swapAxesForXls && Math.round(size.b) === d.y && Math.round(size.c) === d.x
    checkDrills(sketch, rotatedMatch, report)
    checkChain(sketch, report)
    if (sketch.writtenQuantity != null && sketch.writtenQuantity !== part.qty) {
      report('form', {
        key: 'quantity',
        status: 'ask',
        title: 'Уточните количество экземпляров',
        detail: `На листе ${sketch.writtenQuantity} шт., в бланке ${part.qty ?? '—'} шт.`,
        location: `D${part.row}, ${sketch.file}`,
        original: value(part, 3) || 'пусто',
        calculation: 'Количество экземпляров на листе отличается от количества в заказе.',
        question: 'Сколько экземпляров изготовить?',
      })
    }
    if (usable) {
      const uncertainEdges = compareEdges(part, sketch, report)
      if (positive(part.b) && positive(part.c)) compareDimensions(part, sketch, uncertainEdges, report)
    }
    if (!value(part, 6))
      report('form', {
        key: 'reference',
        status: 'ask',
        title: 'В бланке нет пометки «Эскиз»',
        detail: `Снимок ${sketch.file} приложен, но G${part.row} пуста.`,
        location: `G${part.row}, ${sketch.file}`,
        original: 'пусто',
        calculation: 'Номер на листе совпадает с номером в колонке A.',
        question: `Подтвердите связь с ${sketch.file} и укажите «Эскиз» в G${part.row}.`,
      })
  } else if (/эскиз/i.test(value(part, 6))) {
    report('form', {
      key: 'photo',
      status: 'ask',
      title: 'Эскиз не найден',
      detail: 'В бланке есть пометка «Эскиз», но снимок к строке не приложен.',
      location: 'G' + part.row,
      original: value(part, 6),
      calculation: 'Присадку невозможно сверить без эскиза.',
      question: 'Приложите эскиз с номером детали.',
    })
  }
  if (!results.length) matched(part, sketch, report)
  const rank = { error: 0, ask: 1, ok: 2 }
  return results.sort((a, b) => rank[a.status] - rank[b.status])
}
