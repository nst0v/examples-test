import { describe, expect, it } from 'vitest'
import type { Cut, Hole } from './types'
import { edgeMm, finished, validate } from './rules'

const clear: Cut['edges'] = { left: '', right: '', top: '', bottom: '' }
const banded: Cut['edges'] = { left: 'D', right: 'D', top: 'D', bottom: 'D' }

function hole(x: number, y: number, opts: Partial<Hole> = {}): Hole {
  return { key: x + '-' + y, x, y, diameter: 8, depth: 13, kind: 'face', ...opts }
}
function part(changes: Partial<Cut> = {}): Cut {
  return {
    key: 'first',
    id: 1,
    b: 748,
    c: 326,
    qty: 2,
    thickness: 16,
    decor: 'Гикори',
    edgeColor: 'в тон',
    edges: clear,
    edgeConfirmed: true,
    holes: [],
    needsSketch: false,
    note: '',
    ...changes,
  }
}
function check(changes: Partial<Cut>) {
  const cut = part(changes)
  return validate(cut, [cut])
}

describe('Размеры распила и кромки', () => {
  it('прибавляет кромки к перпендикулярной стороне без округления до целого', () => {
    expect(['', 'L', 'D', 'V'].map((v) => edgeMm(v as Cut['edges']['top']))).toEqual([0, 0.4, 0.8, 2])
    expect(finished(part({ edges: { left: 'L', right: 'D', top: 'D', bottom: '' } }))).toEqual({
      b: 749.2,
      c: 326.8,
    })
  })
  it('не учитывает толстую кромку на неподходящей плите', () => {
    const edges: Cut['edges'] = { ...clear, top: 'V' }
    expect(finished(part({ edges })).c).toBe(326)
    expect(check({ edges })[0].field).toBe('edge')
    expect(finished(part({ edges, thickness: 32 })).c).toBe(328)
    expect(check({ edges, thickness: 32 })[0].title).toContain('наличие')
  })
  it('различает пустой ответ, неподтверждённую сторону и явное отсутствие кромок', () => {
    expect(check({})).toEqual([])
    expect(check({ edgeConfirmed: false })[0].field).toBe('edge')
    expect(
      check({ edgeConfirmed: false, edges: { ...clear, left: 'D' }, holes: [hole(8, 96)] }),
    ).toHaveLength(1)
    expect(check({ edges: banded, edgeColor: '' })[0].title).toContain('цвет')
  })
  it('запрашивает подтверждение для узкой детали с обработкой по кругу', () => {
    expect(check({ c: 46, edges: banded })[0].title).toContain('узкой')
    expect(check({ c: 46, edges: { ...clear, left: 'D', top: 'D' } })).toEqual([])
    expect(check({ c: 55, edges: banded })).toEqual([])
  })
  it('проверяет формат с учётом материала и исходного направления', () => {
    expect(check({ b: 2770, c: 2040 })).toEqual([])
    expect(check({ b: 2040, c: 2770 })[0].level).toBe('error')
    expect(check({ decor: 'Оргалит', b: 2715, c: 1671 })[0].level).toBe('error')
  })
  it('проверяет поля и повторные номера, оставляет импортированные предупреждения', () => {
    const p = part({
      thickness: 0,
      qty: 0,
      source: { book: 'part.xls', row: 18, unsupported: 'Проверьте дополнительные работы' },
    })
    const result = validate(p, [p, part({ key: 'other' })])
    expect(result.map((r) => r.title).join(' ')).toMatch(/повторяется.*количество.*толщину/)
    expect(result.at(-1)).toMatchObject({ level: 'ask', detail: p.source!.unsupported })
    expect(check({ id: 0, b: 12.4, decor: '  ' })).toHaveLength(3)
    expect(check({ needsSketch: true })[0].field).toBe('holes')
  })
})

describe('Присадка', () => {
  it('№ 7 — различает выход оси и выход окружности, после правки сохраняет проверку отступа', () => {
    const holes = [8, 742].flatMap((x) => [23, 407].map((y) => hole(x, y)))
    const p = part({ id: 7, holes, edges: banded })
    expect(finished(p)).toEqual({ b: 749.6, c: 327.6 })
    const errors = check(p).filter((x) => x.level === 'error')
    expect(errors.map((x) => x.hole)).toEqual(['8-407', '742-407', '8-23', '742-23'])
    expect(errors[0]).toMatchObject({ detail: expect.stringContaining('79,4'), side: 'bottom' })
    const partial = check({ ...p, c: 406 })
    expect(partial[0]).toMatchObject({
      title: 'Отверстие пересекает край',
      detail: expect.stringContaining('3,4'),
    })
    const trial = check({ ...p, c: 428 })
    expect(trial).toHaveLength(4)
    expect(trial.every((x) => x.level === 'error' && x.title.startsWith('Проверьте отступ'))).toBe(true)
    expect(trial.some((x) => x.side === 'right')).toBe(true)
    expect(p.c).toBe(326)
  })
  it('№ 4 — проверяет обе стороны, учитывает положение центра от готового края', () => {
    const p = part({ id: 4, b: 248, c: 198, edges: banded })
    const rows = (x: number) => [36, 164].map((y) => hole(x, y))
    const result = check({ ...p, holes: [...rows(8), ...rows(242)] })
    expect(result.map((r) => r.side)).toEqual(['left', 'left', 'right', 'right'])
    expect(result[0].detail).toContain('8,5')
    // Both offsets meet the minimum, but 241.1 − 8.5 leaves a fractional chain.
    expect(check({ ...p, holes: [...rows(8.5), ...rows(241.1)] })[0]).toMatchObject({
      level: 'error',
      detail: expect.stringContaining('232,6'),
    })
    expect(check({ ...p, holes: [...rows(8.5), ...rows(240.5)] })).toEqual([])
    expect(check({ holes: rows(8) })).toEqual([])
  })
  it('учитывает радиус по обеим осям, включая отверстия под петли', () => {
    expect(check({ holes: [hole(746, 180)] })[0].side).toBe('right')
    expect(check({ holes: [hole(200, 2)] })[0].side).toBe('top')
    expect(check({ holes: [hole(15, 100, { diameter: 35, depth: 12 })] })[0].side).toBe('left')
    expect(check({ holes: [hole(4, 4)] })).toEqual([])
  })
  it('проверяет шаг только по ширине на одной линии и исключает петли', () => {
    expect(check({ holes: [hole(12, 21), hole(12, 85), hole(102, 68)] })).toEqual([])
    expect(check({ holes: [hole(12, 21), hole(12, 83)] })[0].title).toContain('шаг')
    const hinge = { diameter: 35, depth: 12 }
    expect(check({ holes: [hole(22.5, 30, hinge), hole(22.5, 180, hinge)] })).toEqual([])
  })
  it('для торца учитывает только соответствующую координату и глубину', () => {
    const left = hole(0, 32, { kind: 'left', depth: 34 })
    const right = hole(748, 69, { kind: 'right', depth: 34 })
    expect(check({ holes: [left, right] })).toEqual([])
    expect(check({ holes: [left, { ...left, y: 94 }] })[0].title).toContain('шаг')
    expect(check({ holes: [hole(747, 0, { kind: 'top', depth: 24 })] })[0].side).toBe('right')
    expect(check({ c: 24, holes: [hole(44, 0, { kind: 'top', depth: 34 })] })[0].title).toContain('глубокое')
    expect(check({ holes: [{ ...left, depth: 0 }] })[0].level).toBe('error')
  })
  it('различает диаметр, глубину торца и отступ эксцентрика', () => {
    const end = hole(0, 34, { kind: 'left', depth: 34 })
    const face = hole(32, 34, { diameter: 15 })
    expect(check({ holes: [end, face] })[0].title).toContain('эксцентрика')
    expect(check({ holes: [end, { ...face, x: 34 }] })).toEqual([])
    expect(check({ holes: [hole(24, 40, { depth: 0 })] })).toEqual([])
    expect(check({ holes: [hole(24, 40, { depth: 18 })] })[0].level).toBe('error')
    expect(check({ holes: [hole(24, 40, { diameter: 7 })] })[0].level).toBe('error')
  })
  it('находит дубли и пересечения на одной плоскости', () => {
    expect(check({ holes: [hole(22, 67), hole(22, 67)] })[0].title).toContain('совпадают')
    expect(check({ holes: [hole(22, 67), hole(26, 69)] })[0].title).toContain('пересекаются')
  })
})
