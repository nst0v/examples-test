import { sides, type Concern, type Cut, type Edge, type Hole, type Side } from './types'

const edgeTenths: Record<Edge, number> = { '': 0, L: 4, D: 8, V: 20 }
const sideName: Record<Side, string> = { top: 'сверху', bottom: 'снизу', left: 'слева', right: 'справа' }
const positive = (n: number) => Number.isSafeInteger(n) && n > 0
const equal = (a: number, b: number) => Math.abs(a - b) < 1e-7
const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3, useGrouping: false })
const mm = (n: number) => fmt.format(n) + ' мм'

export function edgeMm(code: Edge): number {
  return edgeTenths[code] / 10
}

export function finished(part: Cut): { b: number; c: number } {
  // Прибавляем к размеру поперёк торца. Не округляем контур перед проверкой отверстий.
  function add(side: Side) {
    const code = part.edges[side]
    if (code === 'V' && part.thickness !== 32) return 0
    return edgeTenths[code] ?? 0
  }
  return {
    b: (part.b * 10 + add('left') + add('right')) / 10,
    c: (part.c * 10 + add('top') + add('bottom')) / 10,
  }
}

function checkStock(p: Cut, all: Cut[], out: Concern[]) {
  const sizeError = (title: string, detail: string) =>
    out.push({ level: 'error', field: 'size', title, detail })
  if (!positive(p.id)) sizeError('Укажите номер детали', 'Нужен целый номер больше нуля.')
  else if (all.some((other) => other.key !== p.key && other.id === p.id))
    sizeError(
      'Номер детали повторяется',
      'Присвойте каждой позиции свой номер, чтобы точно связать её с эскизом.',
    )
  if (!positive(p.b) || !positive(p.c))
    sizeError('Проверьте размеры распила', 'Укажите длину и ширину в целых миллиметрах больше нуля.')
  if (!positive(p.qty)) sizeError('Укажите количество', 'Нужно целое число деталей больше нуля.')

  const fibre = /оргалит|двп|хдф|hdf/i.test(p.decor)
  if (!p.decor.trim())
    out.push({
      level: 'error',
      field: 'material',
      title: 'Не указан декор',
      detail: 'Укажите цвет или артикул материала.',
    })
  if (!positive(p.thickness) && !(fibre && p.thickness === 0))
    out.push({
      level: 'error',
      field: 'material',
      title: 'Укажите толщину плиты',
      detail: 'Проверьте толщину материала для этой детали.',
    })
  if (p.source?.unsupported)
    out.push({
      level: 'ask',
      field: 'material',
      title: 'Уточните данные бланка',
      detail: p.source.unsupported,
    })
  if (/мдф|mdf|фанера|стекло|зеркало|металл/i.test(p.decor)) {
    out.push({
      level: 'ask',
      field: 'material',
      title: 'Уточните формат материала',
      detail: 'Автоматическая проверка формата доступна для ЛДСП и оргалита.',
    })
  } else {
    const [maxB, maxC] = fibre ? [2715, 1670] : [2770, 2040]
    if (p.b > maxB || p.c > maxC)
      sizeError(
        'Деталь больше листа',
        'Предельный размер распила — ' + maxB + ' × ' + mm(maxC) + ' с учётом направления текстуры.',
      )
  }
}

function checkEdges(p: Cut, out: Concern[]) {
  const values = sides.map((side) => p.edges[side])
  const hasEdge = values.some(Boolean)
  const ask = (title: string, detail: string) => out.push({ level: 'ask', field: 'edge', title, detail })
  if (!p.edgeConfirmed) {
    if (hasEdge)
      ask('Уточните стороны с кромкой', 'Подтвердите торцы на чертеже. Отступы от кромки пока не проверены.')
    else ask('Уточните обработку торцов', 'Выберите кромку или подтвердите, что она не нужна.')
  }
  if (hasEdge && !p.edgeColor.trim())
    ask('Укажите цвет кромки', 'Выберите цвет в тон детали или укажите другой декор.')
  if (values.includes('V') && p.thickness !== 32)
    ask('Согласуйте кромку 2 мм', 'Она предназначена для плиты 32 мм. В размер пока не включена.')
  if (positive(p.thickness)) {
    if (values.includes('D') && ![16, 25].includes(p.thickness))
      ask('Проверьте кромку 0,8 мм', 'По правилам производства она подходит для плит толщиной 16 или 25 мм.')
    if (values.includes('L') && p.thickness !== 16)
      ask('Проверьте кромку 0,4 мм', 'По правилам производства она подходит для плиты толщиной 16 мм.')
  }
  const { left, right, top, bottom } = p.edges
  if (positive(p.b) && positive(p.c) && (p.b < 200 || p.c < 55) && ((left && right) || (top && bottom)))
    ask(
      'Согласуйте кромление узкой детали',
      'Для такого размера обычно обрабатывают не более одной стороны по длине и одной по ширине.',
    )
}

const faceTypes = new Set(['5×13', '8×13', '8×0', '15×13', '20×13', '35×12', '50×12', '5×0', '60×0'])
const endTypes = new Set(['5×34', '8×24', '8×34'])
const alongY = (s: Side) => s === 'left' || s === 'right'
const axis = (h: Hole) => (h.kind === 'face' || alongY(h.kind) ? h.y : h.x)
const isFastener = (h: Hole) => [5, 8, 15, 20].includes(h.diameter)

// Пласть проверяется по двум координатам. Для торца одна координата задаёт
// центр сверления вдоль стороны, вторая задана самим торцом.
function margins(h: Hole, size: { b: number; c: number }) {
  const offsets = { left: h.x, right: size.b - h.x, top: h.y, bottom: size.c - h.y }
  const checked = sides.filter((side) => h.kind === 'face' || alongY(h.kind) !== alongY(side))
  return checked.map((side) => ({ side, gap: offsets[side] }))
}

function checkDrills(p: Cut, out: Concern[]) {
  const size = finished(p)
  const hasSize = positive(p.b) && positive(p.c)
  if (p.needsSketch && !p.holes.length) {
    out.push({
      level: 'ask',
      field: 'holes',
      title: 'Нужен эскиз',
      detail: 'В бланке отмечен эскиз. Введите отверстия или подтвердите, что их нет.',
    })
  }
  const valid: Hole[] = []
  for (const h of p.holes) {
    const flag = (level: Concern['level'], title: string, detail: string, side?: Side) =>
      out.push({ level, field: 'holes', hole: h.key, side, title, detail })
    const face = h.kind === 'face'
    if (
      !Number.isFinite(axis(h)) ||
      (face && !Number.isFinite(h.x)) ||
      !Number.isFinite(h.diameter) ||
      h.diameter <= 0 ||
      !Number.isFinite(h.depth) ||
      h.depth < 0 ||
      (!face && h.depth === 0)
    ) {
      flag('error', 'Проверьте параметры сверления', 'Укажите положение центра, диаметр и глубину отверстия.')
      continue
    }
    const supported = (face ? faceTypes : endTypes).has(h.diameter + '×' + h.depth)
    if (!supported)
      flag(
        'ask',
        'Согласуйте вид сверления',
        'Такого сочетания диаметра и глубины нет в перечне для сверления ' +
          (face ? 'в пласти.' : 'в торце.'),
      )
    if (positive(p.thickness)) {
      if (face && h.depth > 0 && h.depth >= p.thickness)
        flag('error', 'Сверление пройдёт насквозь', 'Уменьшите глубину или выберите сквозное отверстие.')
      if (!face && h.diameter > p.thickness)
        flag('error', 'Отверстие шире торца', 'Сверьте диаметр сверла с толщиной плиты.')
    }
    if (!hasSize) continue
    const distances = margins(h, size)
    const closest = distances.reduce((a, b) => (a.gap < b.gap ? a : b))
    if (closest.gap < h.diameter / 2 && !equal(closest.gap, h.diameter / 2)) {
      const where = sideName[closest.side]
      if (closest.gap < 0)
        flag(
          'error',
          'Центр отверстия за краем',
          'Ось ' + where + ' выходит за край на ' + mm(-closest.gap) + '.',
          closest.side,
        )
      else
        flag(
          'error',
          'Отверстие пересекает край',
          'С учётом радиуса отверстие выходит за край ' +
            where +
            ' на ' +
            mm(h.diameter / 2 - closest.gap) +
            '.',
          closest.side,
        )
      continue
    }
    if (h.kind !== 'face' && h.depth > (alongY(h.kind) ? size.b : size.c))
      flag('error', 'Слишком глубокое сверление', 'Сверло выйдет с противоположного торца.', h.kind)
    if (p.edgeConfirmed && isFastener(h)) {
      for (const { side, gap } of distances) {
        const code = p.edges[side]
        if (!code || (code === 'V' && p.thickness !== 32)) continue
        const min = code === 'V' ? 10 : 8.5
        if (gap < min && !equal(gap, min))
          flag(
            'ask',
            'Проверьте отступ ' + sideName[side],
            'До оси ' + mm(gap) + '. От края с кромкой нужно минимум ' + mm(min) + '.',
            side,
          )
      }
    }
    if (face && h.diameter === 15 && h.depth === 13) {
      const paired = distances.filter(({ side }) =>
        p.holes.some(
          (end) =>
            end.kind === side &&
            end.diameter === 8 &&
            end.depth === 34 &&
            equal(axis(end), alongY(side) ? h.y : h.x),
        ),
      )
      if (!(paired.length ? paired : distances).some(({ gap }) => equal(gap, 34)))
        flag(
          'error',
          'Проверьте центр эксцентрика',
          'От торца крепления до центра должно быть 34 мм.',
          paired.length === 1 ? paired[0].side : undefined,
        )
    }
    const duplicate = valid.find(
      (prev) => h.kind === prev.kind && equal(axis(h), axis(prev)) && (!face || equal(h.x, prev.x)),
    )
    if (duplicate) {
      flag('error', 'Отверстия совпадают', 'Два отверстия заданы в одном месте. Проверьте координаты.')
      continue
    }
    if (
      valid.some(
        (prev) =>
          h.kind === prev.kind &&
          Math.hypot(face ? h.x - prev.x : 0, axis(h) - axis(prev)) < (h.diameter + prev.diameter) / 2 - 1e-7,
      )
    )
      flag('error', 'Отверстия пересекаются', 'Сверьте расположение центров и диаметры.')
    valid.push(h)
  }
  // По ширине проверяются только крепёжные отверстия на одной линии.
  // Центры на разных торцах и расстояния до края в эту проверку не входят.
  const lines = new Map<string, Hole[]>()
  for (const h of valid) {
    if (!isFastener(h) || h.kind === 'top' || h.kind === 'bottom') continue
    const key = h.kind === 'face' ? 'x' + h.x : h.kind
    if (!lines.has(key)) lines.set(key, [])
    lines.get(key)!.push(h)
  }
  for (const line of lines.values()) {
    line.sort((a, b) => a.y - b.y)
    for (let i = 1; i < line.length; i++) {
      const gap = line[i].y - line[i - 1].y
      if (!equal(gap, Math.round(gap / 32) * 32))
        out.push({
          level: 'error',
          field: 'holes',
          hole: line[i].key,
          title: 'Проверьте шаг отверстий',
          detail: 'Между центрами ' + mm(gap) + '. По ширине нужен шаг, кратный 32 мм.',
        })
    }
  }
}

export function validate(part: Cut, all: Cut[]): Concern[] {
  const out: Concern[] = []
  checkStock(part, all, out)
  checkEdges(part, out)
  checkDrills(part, out)
  return out.sort((a, b) => Number(a.level === 'ask') - Number(b.level === 'ask'))
}
