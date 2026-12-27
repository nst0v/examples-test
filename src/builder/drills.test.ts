import { describe, expect, it } from 'vitest'
import { checkDrills, drillTypes, holeBounds } from './drills'
import { MAX_HOLES } from './limits'
import { sides, type Concern, type Cut, type Hole } from './types'

const bare: Cut['edges'] = { left: '', right: '', top: '', bottom: '' }
const root: Cut = {
  key: 'p',
  id: 1,
  b: 600,
  c: 400,
  qty: 1,
  decor: 'Дуб',
  thickness: 16,
  edgeColor: 'в тон',
  edges: bare,
  edgeConfirmed: true,
  needsSketch: false,
  holes: [],
  note: '',
}
const bore: Hole = { key: 'a', kind: 'face', x: 88, y: 112, diameter: 8, depth: 13 }
function concerns(h: Partial<Hole>, part: Partial<Cut> = {}, second?: Partial<Hole>) {
  const out: Concern[] = []
  const holes = [{ ...bore, ...h }]
  if (second) holes.push({ ...bore, ...second, key: 'second' })
  checkDrills({ ...root, ...part, holes }, out)
  return out
}
function errors(h: Partial<Hole>, part: Partial<Cut> = {}, second?: Partial<Hole>) {
  return concerns(h, part, second).filter((c) => c.level === 'error')
}

describe('Селекторы присадки', () => {
  it('различает пласть и торцы по прайсу, исключает вариант МДФ', () => {
    for (const thickness of [16, 25, 32]) {
      const part = { ...root, thickness }
      expect(drillTypes(part, 'face')).toEqual([
        '5x13',
        '8x13',
        '15x13',
        '20x13',
        '35x12',
        '50x12',
        '5x0',
        '8x0',
        '60x0',
      ])
      for (const side of sides) expect(drillTypes(part, side)).toEqual(['5x34', '8x24', '8x34'])
    }
    expect(errors({ diameter: 35, depth: 13.5 }, { thickness: 25 })).not.toHaveLength(0)
  })
  it('показывает для 8 мм только сквозные отверстия пласти и торцевое Ø5, исключает оргалит', () => {
    const thin = { ...root, thickness: 8 }
    expect(drillTypes(thin, 'face')).toEqual(['5x0', '8x0', '60x0'])
    expect(drillTypes(thin, 'left')).toEqual(['5x34'])
    expect(errors({}, thin)[0].title).toContain('насквозь')
    expect(errors({ kind: 'left', depth: 24 }, thin)[0].title).toContain('толщины')
    for (const thickness of [0, 3.2, 16]) {
      const fibre = { ...root, decor: 'Оргалит', thickness }
      for (const kind of ['face', ...sides] as const) expect(drillTypes(fibre, kind)).toEqual([])
      expect(errors({ depth: 0 }, fibre)[0].title).toContain('недоступно')
    }
  })
  it('оставляет только типоразмеры, которые в принципе умещаются', () => {
    expect(drillTypes({ ...root, c: 4 }, 'face')).toEqual([])
    expect(drillTypes({ ...root, c: 5 }, 'face')).toEqual(['5x13', '5x0'])
    expect(drillTypes({ ...root, c: 59 }, 'face')).not.toContain('60x0')
    expect(drillTypes({ ...root, c: 60 }, 'face')).toContain('60x0')
    expect(drillTypes({ ...root, b: 41, c: 40 }, 'face')).not.toContain('15x13')
    expect(drillTypes({ ...root, b: 42, c: 40 }, 'face')).toContain('15x13')
    for (const kind of sides) {
      const small = kind === 'left' || kind === 'right' ? { ...root, b: 34 } : { ...root, c: 34 }
      expect(drillTypes(small, kind)).toEqual(['8x24'])
      expect(errors({ kind, depth: 34 }, small)[0].title).toContain('глубокое')
      expect(errors({ kind, depth: 24 }, small)).toEqual([])
      expect(drillTypes({ ...root, b: 24, c: 24 }, kind)).toEqual([])
    }
  })
  it('не доверяет устаревшим полям, произвольным числам и типам из хранилища', () => {
    for (const patch of [
      { x: NaN },
      { y: Infinity },
      { x: -0.1 },
      { x: 0 },
      { y: 9000 },
      { x: 11.234 },
      { diameter: 0 },
      { diameter: -1 },
      { diameter: 7 },
      { diameter: 8, depth: 12 },
      { diameter: 5, depth: 34 },
      { depth: -1 },
      { depth: 1e6 },
      { kind: 'left', depth: 13 },
      { kind: 'bottom', depth: 0 },
      { kind: 'unknown' },
    ] as Partial<Hole>[])
      expect(errors(patch).length).toBeGreaterThan(0)
    const out: Concern[] = []
    checkDrills({ ...root, holes: Array(MAX_HOLES + 1).fill(bore) }, out)
    expect(out[0].title).toContain('много')
  })
})

describe('Допуски и привязки', () => {
  it('задаёт пределы центра по радиусу от готового края', () => {
    const p = { ...root, edges: { ...bare, left: 'D', right: 'D', top: 'L' } as Cut['edges'] }
    expect(holeBounds(p, bore, 'x')).toEqual({ min: 4, max: 597.6 })
    expect(holeBounds(p, bore, 'y')).toEqual({ min: 4, max: 396.4 })
    expect(errors({ x: 597.6 }, p)).toHaveLength(0)
    expect(errors({ x: 597.61 }, p)[0].side).toBe('right')
    expect(errors({ y: 396.41 }, p)[0].side).toBe('bottom')
    expect(errors({ x: 3.99 }, p)[0].side).toBe('left')
    expect(errors({ x: 4, y: 4 }, p)).toEqual([])
  })
  it('отделяет 8,5 мм и 10 мм от геометрических ошибок, сохраняет особые дробные размеры', () => {
    for (const left of ['L', 'D', 'V'] as const) {
      const part = { thickness: left === 'V' ? 32 : 16, edges: { ...bare, left } }
      const x = left === 'V' ? 10 : 8.5
      expect(concerns({ x }, part)).toEqual([])
      expect(concerns({ x: x - 0.01 }, part)[0]).toMatchObject({ level: 'ask', side: 'left' })
    }
    expect(concerns({ x: 14.2 })[0]).toMatchObject({
      level: 'ask',
      title: expect.stringContaining('дробный'),
    })
    expect(concerns({ x: 14.2 }, { edges: { ...bare, left: 'L' } })).toEqual([])
    expect(concerns({ x: 593.1 }, { edges: { ...bare, left: 'D', right: 'D' } })).toEqual([])
  })
  it('у Ø20 × 13 разрешает строго одно открытие 0,5 мм с обязательным согласованием', () => {
    const ex = { ...bore, diameter: 20 }
    expect(holeBounds(root, ex, 'x')).toEqual({ min: 9.5, max: 590.5 })
    for (const pos of [{ x: 9.5 }, { x: 590.5 }, { y: 9.5 }, { y: 390.5 }]) {
      const result = concerns({ ...ex, ...pos })
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({ level: 'ask', detail: expect.stringContaining('0,5') })
    }
    for (const pos of [
      { x: 9.49 },
      { x: 9.51 },
      { x: 10 },
      { x: 21 },
      { x: 9.5, y: 9.5 },
      { x: 9.5, y: 9.99 },
    ])
      expect(errors({ ...ex, ...pos }).length).toBeGreaterThan(0)
  })
  it('эксцентрик проверяет от торца сопряжённого сверления с любым из двух штоков', () => {
    for (const depth of [24, 34]) {
      const end = { kind: 'right' as const, depth }
      expect(errors({ diameter: 15, x: 566 }, {}, end)).toEqual([])
      expect(errors({ diameter: 15, x: 34 }, {}, end)[0].side).toBe('right')
      expect(errors({ diameter: 15, x: 566.01 }, {}, end)[0].side).toBe('right')
    }
  })
  it('отличает петли по прайсу и образцу, не навязывает им шаг 32', () => {
    const h = { diameter: 35, depth: 12, x: 22.5 }
    expect(concerns(h, {}, { ...h, y: 270 })).toEqual([])
    expect(concerns({ ...h, x: 22 })[0].level).toBe('ask')
    expect(errors({ ...h, x: 22.49 })[0].title).toContain('петли')
    expect(errors({ ...h, x: 22.51 })[0].title).toContain('петли')
    expect(concerns({ ...h, x: 577.5 })).toEqual([])
  })
  it('проверяет кратность по ширине, включая ручки и кабель-каналы, но не по длине', () => {
    for (const [diameter, depth] of [
      [5, 13],
      [50, 12],
      [60, 0],
    ]) {
      const h = { diameter, depth }
      expect(errors(h, {}, { ...h, y: bore.y + 64 })).toEqual([])
      expect(errors(h, {}, { ...h, y: bore.y + 65 })[0].title).toContain('шаг')
      expect(errors(h, {}, { ...h, x: bore.x + 65 })).toEqual([])
    }
  })
})
