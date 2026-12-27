import { finished, isFibre, validThickness, MAX_HOLES } from './limits'
import { sides, type Concern, type Cut, type Hole, type Side } from './types'

// Прайс «ДСП Комплект» от 01.11.2026, строки 219–235. Ø35 × 13,5 относится
// только к МДФ от 19 мм. Глубина 0 обозначает сквозное сверление пласти.
const faceTypes = ['5x13', '8x13', '15x13', '20x13', '35x12', '50x12', '5x0', '8x0', '60x0']
const endTypes = ['5x34', '8x24', '8x34']
const sideName: Record<Side, string> = { top: 'сверху', bottom: 'снизу', left: 'слева', right: 'справа' }
const positive = (n: number) => Number.isSafeInteger(n) && n > 0
const equal = (a: number, b: number) => Math.abs(a - b) < 1e-7
const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3, useGrouping: false })
const mm = (n: number) => fmt.format(n) + ' мм'
const alongY = (s: Side) => s === 'left' || s === 'right'
const axis = (h: Hole) => (h.kind === 'face' || alongY(h.kind) ? h.y : h.x)
const isFastener = (h: Hole) => [5, 8, 15, 20].includes(h.diameter)
const isReinforced = (h: Hole) => h.kind === 'face' && h.diameter === 20 && h.depth === 13
const isHinge = (h: Hole) => h.kind === 'face' && h.diameter === 35 && h.depth === 12
const isPart = (p: Cut) => !isFibre(p) && validThickness(p)

export function drillTypes(p: Cut, kind: Hole['kind']): string[] {
  if (!isPart(p) || (kind !== 'face' && !sides.includes(kind))) return []
  const { b, c } = finished(p)
  // До задания размеров варианты ограничены материалом и толщиной.
  const sized = positive(p.b) && positive(p.c)
  const face = kind === 'face'
  return (face ? faceTypes : endTypes).filter((type) => {
    const [diameter, depth] = type.split('x').map(Number)
    if (!face) {
      const along = alongY(kind)
      return diameter < p.thickness && (!sized || ((along ? c : b) >= diameter && (along ? b : c) > depth))
    }
    if (depth >= p.thickness) return false
    if (!sized) return true
    // Нужно место хотя бы с одной стороны для обязательной привязки.
    const short = Math.min(b, c),
      long = Math.max(b, c)
    if (diameter === 20) return short >= 19.5 && long >= 20
    if (diameter === 15) return short >= 15 && long >= 34 + 7.5
    if (diameter === 35) return short >= 35 && long >= 22 + 17.5
    return short >= diameter
  })
}

// Диапазон для координаты центра. На торце редактируется только координата
// вдоль него. Радиус не заменяет проверку технологического отступа от кромки.
export function holeBounds(p: Cut, h: Hole, axis: 'x' | 'y'): { min: number; max: number } {
  const size = finished(p)
  const length = axis === 'x' ? size.b : size.c
  const min = isReinforced(h) ? 9.5 : h.diameter / 2
  // Сотые и десятые в полях не должны превращаться в 595,599999….
  return { min, max: Math.round((length - min) * 1e6) / 1e6 }
}

function margins(h: Hole, size: { b: number; c: number }) {
  const offsets = { left: h.x, right: size.b - h.x, top: h.y, bottom: size.c - h.y }
  return sides
    .filter((s) => h.kind === 'face' || alongY(h.kind) !== alongY(s))
    .map((side) => ({ side, gap: offsets[side] }))
}

// По п. 11 инструкции на эскизе нужны целые мм, кроме отступа от L.
// Точные значения отступов из специальных правил не округляем (в т.ч.
// при задании от противоположного торца с учётом дробной толщины кромки).
function fractional(p: Cut, h: Hole, axis: 'x' | 'y', length: number) {
  const n = h[axis]
  const [a, b]: Side[] = axis === 'x' ? ['left', 'right'] : ['top', 'bottom']
  if (Number.isInteger(n) || (p.edgeConfirmed && (p.edges[a] === 'L' || p.edges[b] === 'L'))) return false
  return ![n, length - n].some(
    (gap) =>
      (isFastener(h) && equal(gap, 8.5)) ||
      (isReinforced(h) && equal(gap, 9.5)) ||
      (isHinge(h) && equal(gap, 22.5)) ||
      (h.diameter === 15 && equal(gap, 34)),
  )
}

export function checkDrills(p: Cut, out: Concern[]) {
  if (p.holes.length > MAX_HOLES) {
    out.push({
      level: 'error',
      field: 'holes',
      title: 'Слишком много отверстий',
      detail: 'В конструкторе доступно до ' + MAX_HOLES + ' отверстий на детали.',
    })
    return
  }
  const size = finished(p)
  const hasSize = positive(p.b) && positive(p.c)
  if (p.needsSketch && !p.holes.length)
    out.push({
      level: 'ask',
      field: 'holes',
      title: 'Нужен эскиз',
      detail: 'В бланке отмечен эскиз. Введите отверстия или подтвердите, что их нет.',
    })
  const valid: Hole[] = []
  for (const h of p.holes) {
    const flag = (level: Concern['level'], title: string, detail: string, side?: Side) =>
      out.push({ level, field: 'holes', hole: h.key, side, title, detail })
    const face = h.kind === 'face'
    if (
      (h.kind !== 'face' && !sides.includes(h.kind)) ||
      ![h.x, h.y].every(Number.isFinite) ||
      !positive(h.diameter) ||
      !Number.isSafeInteger(h.depth) ||
      h.depth < 0 ||
      (!face && h.depth === 0)
    ) {
      flag('error', 'Проверьте параметры сверления', 'Укажите положение центра, диаметр и глубину отверстия.')
      continue
    }
    if (![axis(h), ...(face ? [h.x] : [])].every((n) => equal(n * 100, Math.round(n * 100)))) {
      flag('error', 'Сверьте точность координат', 'Введите не более двух цифр после запятой.')
      continue
    }
    if (!isPart(p)) {
      flag(
        'error',
        'Сверление недоступно',
        'Проверьте материал и толщину плиты. Присадка предусмотрена для ЛДСП.',
      )
      continue
    }
    if (!(face ? faceTypes : endTypes).includes(h.diameter + 'x' + h.depth)) {
      flag(
        'error',
        'Выберите вид сверления',
        'Такого сочетания диаметра и глубины нет в перечне для сверления ' +
          (face ? 'в пласти.' : 'в торце.'),
      )
      continue
    }
    if (face && h.depth >= p.thickness) {
      flag('error', 'Сверление пройдёт насквозь', 'Уменьшите глубину или выберите сквозное отверстие.')
      continue
    }
    if (!face && h.diameter >= p.thickness) {
      flag('error', 'Для сверления недостаточно толщины', 'Диаметр сверла должен быть меньше толщины плиты.')
      continue
    }
    if (!hasSize) continue
    const distances = margins(h, size)
    // У Ø20 × 13 в прайсе задан центр 9,5 мм. Только один такой
    // отступ допускает открытый паз на 0,5 мм. Угол и соседние торцы
    // по-прежнему проверяются по полному радиусу.
    const notch = isReinforced(h) ? distances.find((d) => equal(d.gap, 9.5)) : undefined
    const closest = distances.filter((d) => d !== notch).reduce((a, b) => (a.gap < b.gap ? a : b))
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
    if (h.kind !== 'face' && h.depth >= (alongY(h.kind) ? size.b : size.c)) {
      flag('error', 'Слишком глубокое сверление', 'Сверло выйдет с противоположного торца.', h.kind)
      continue
    }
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
    if (face && h.diameter === 15) {
      const paired = distances.filter(({ side }) =>
        p.holes.some(
          (end) =>
            end.kind === side &&
            end.diameter === 8 &&
            [24, 34].includes(end.depth) &&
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
    if (isReinforced(h)) {
      if (!notch)
        flag(
          'error',
          'Проверьте центр усиленного эксцентрика',
          'Для Ø20 × 13 от торца до центра должно быть 9,5 мм.',
        )
      else
        flag(
          'ask',
          'Согласуйте открытое отверстие',
          'При отступе 9,5 мм по прайсу отверстие Ø20 выходит за край на 0,5 мм.',
          notch.side,
        )
    }
    if (isHinge(h) && !distances.some((d) => equal(d.gap, 22.5))) {
      const example = distances.find((d) => equal(d.gap, 22))
      if (example)
        flag(
          'ask',
          'Уточните отступ петли',
          'На образце показано 22 мм, в прайсе для Ø35 × 12 указано 22,5 мм. Сверьте с производством.',
          example.side,
        )
      else
        flag(
          'error',
          'Проверьте центр петли',
          'По прайсу от торца до центра чашки Ø35 × 12 должно быть 22,5 мм.',
        )
    }
    if (
      ((h.kind === 'face' || !alongY(h.kind)) && fractional(p, h, 'x', size.b)) ||
      ((h.kind === 'face' || alongY(h.kind)) && fractional(p, h, 'y', size.c))
    )
      flag(
        'ask',
        'Сверьте дробный отступ',
        'В эскизе нужны целые миллиметры, кроме специальных отступов и размеров от кромки L. Координаты сохранены без округления.',
      )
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
  // По ширине проверяются центры отверстий на одной прямой одной
  // поверхности. Расстояние от края, длина и чашки петель сюда не входят.
  const lines = new Map<string, Hole[]>()
  for (const h of valid) {
    if (isHinge(h) || h.kind === 'top' || h.kind === 'bottom') continue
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
