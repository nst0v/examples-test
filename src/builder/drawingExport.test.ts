import { describe, expect, it } from 'vitest'
import { example, ring } from './base'
import { drawingSvg } from './drawingExport'
import type { Cut } from './types'

const sample: Cut = {
  key: 'a',
  id: 7,
  b: 748,
  c: 428,
  qty: 2,
  thickness: 16,
  decor: 'Белый',
  edgeColor: 'в тон',
  edges: { left: 'D', right: 'D', top: 'D', bottom: 'D' },
  edgeConfirmed: true,
  holes: [8, 742].flatMap((x) =>
    [23, 407].map((y) => ({ kind: 'face' as const, key: x + '-' + y, x, y, diameter: 8, depth: 13 })),
  ),
  needsSketch: true,
  note: '',
}

function arrows(svg: string) {
  return Array.from(svg.matchAll(/<polygon fill="black" stroke="none" points="([^"]+)"/g), ([, points]) => {
    const [x, y, a, b, , , c, d] = points.split(/[ ,]/).map(Number)
    const angle = 2 * Math.atan2(Math.hypot(a - c, b - d), Math.hypot(a + c - 2 * x, b + d - 2 * y))
    expect((angle * 180) / Math.PI).toBeCloseTo(20)
    return { x, y, baseX: (a + c) / 2, baseY: (b + d) / 2 }
  })
}

describe('Чертёж для сверки на A4', () => {
  it('расшифровывает каждую используемую кромку один раз, сохраняя обозначения у торцов', () => {
    const shelf = example()
    const one = drawingSvg(shelf)
    expect(one.match(/>D<\/text>/g)).toHaveLength(4)
    expect(one.match(/>Кромка D — 0,8 мм<\/text>/g)).toHaveLength(1)
    const mixed = drawingSvg({ ...shelf, edges: { ...ring('D'), left: 'L', right: '' } })
    expect(mixed).toContain('>Кромка L — 0,4 мм · D — 0,8 мм</text>')
    expect(mixed.match(/>D<\/text>/g)).toHaveLength(2)
    expect(mixed.match(/>L<\/text>/g)).toHaveLength(1)
    expect(drawingSvg({ ...shelf, thickness: 32, edges: ring('V') })).toContain('>Кромка V — 2 мм</text>')
    expect(drawingSvg({ ...shelf, edges: ring('') })).not.toContain('Кромка')
  })

  it('ставит вершины габаритных стрелок на выносных линиях', () => {
    const svg = drawingSvg(sample)
    const [, width, height] = svg.match(/<rect width="([.\d]+)" height="([.\d]+)" stroke-width="\.64"/)!
    const [left, right, top, bottom] = arrows(svg)
    expect([left.x, right.x, top.y, bottom.y]).toEqual([0, Number(width), 0, Number(height)])
    expect(left.baseX).toBeGreaterThan(left.x)
    expect(right.baseX).toBeLessThan(right.x)
    expect(top.baseY).toBeGreaterThan(top.y)
    expect(bottom.baseY).toBeLessThan(bottom.y)
  })
  it('выносит стрелки короткого отступа наружу при отсчёте от каждого из четырёх торцов', () => {
    for (const reverse of [false, true]) {
      const x = reverse ? 749.6 - 8.5 : 8.5
      const y = reverse ? 429.6 - 8.5 : 8.5
      const svg = drawingSvg({ ...sample, holes: [{ ...sample.holes[0], x, y }] })
      const heads = arrows(svg).slice(4)
      expect(heads).toHaveLength(4)
      for (const [a, b] of [heads.slice(0, 2), heads.slice(2)]) {
        expect((a.baseX - a.x) * (b.x - a.x)).toBeLessThan(0)
        expect((b.baseX - b.x) * (a.x - b.x)).toBeLessThan(0)
      }
    }
  })
  it('сохраняет зазор между стрелками соседних коротких размеров', () => {
    const holes = [10, 18, 30].map((x, i) => ({ ...sample.holes[0], key: String(i), x, y: 44 + i * 80 }))
    const heads = arrows(drawingSvg({ ...sample, holes })).slice(4, 8)
    expect(new Set(heads.map((h) => h.x)).size).toBe(4)
    for (let i = 1; i < heads.length; i++) {
      const a = heads[i - 1],
        b = heads[i]
      expect(Math.max(a.x, a.baseX)).toBeLessThan(Math.min(b.x, b.baseX))
    }
  })

  it('показывает габариты после кромления, четыре торца, осевые привязки и количество', () => {
    const svg = drawingSvg(sample)
    expect(svg).toContain('width="297mm" height="210mm"')
    expect(svg).toContain('Деталь № 7 · 2 шт.')
    expect(svg).toContain('>750</text>')
    expect(svg).toContain('>430</text>')
    expect(svg.match(/>D<\/text>/g)).toHaveLength(4)
    expect(svg.match(/<circle /g)).toHaveLength(4)
    expect(svg).toContain('>23</text>')
    expect(svg).toContain('>384</text>')
    expect(svg).toContain('Пласть · Ø8 × 13 · 4 отв.')
    expect(svg).not.toMatch(/NaN|undefined|Infinity/)
  })
  it('не обрезает выходящие за край отверстия при экспорте', () => {
    expect(() => drawingSvg({ ...sample, c: 326 })).toThrow('положение отверстий')
    expect(() => drawingSvg({ ...sample, c: 406 })).toThrow('положение отверстий')
    expect(() => drawingSvg({ ...sample, edgeConfirmed: false })).toThrow('Подтвердите кромку')
    expect(() => drawingSvg({ ...sample, holes: [] })).toThrow('Укажите отверстия')
  })
  it('отделяет торцевое сверление и его глубину от отверстий в пласти', () => {
    const svg = drawingSvg({
      ...sample,
      holes: [...sample.holes, { key: 'e', kind: 'right', x: 0, y: 215, diameter: 5, depth: 34 }],
    })
    expect(svg).toContain('Торец · Ø5 × 34 · 1 отв.')
    expect(svg).toContain('stroke-dasharray=')
  })
  it('сохраняет дробный отступ и группирует повторяющийся шаг для узкой детали', () => {
    const svg = drawingSvg({
      ...sample,
      b: 2480,
      c: 100,
      holes: [20, 52, 84].map((y) => ({ key: String(y), kind: 'face', x: 8.5, y, diameter: 8, depth: 13 })),
    })
    expect(svg).toContain('>8,5</text>')
    expect(svg).toContain('>2 × 32</text>')
  })
})

describe('Проверки перед сохранением эскиза', () => {
  const single = (x: number, y: number, diameter: number, depth: number) =>
    drawingSvg({ ...sample, holes: [{ ...sample.holes[0], x, y, diameter, depth }] })
  it('показывает специальные отступы от фактического торца с учётом кромки', () => {
    for (const [diameter, depth, gap] of [
      [35, 12, 22.5],
      [20, 13, 9.5],
      [15, 13, 34],
      [8, 13, 8.5],
    ]) {
      const label = '>' + String(gap).replace('.', ',') + '</text>'
      expect(single(gap, 100, diameter, depth)).toContain(label)
      expect(single(749.6 - gap, 100, diameter, depth)).toContain(label)
      expect(single(200, 429.6 - gap, diameter, depth)).toContain(label)
    }
  })
  it('не округляет введённую дробную привязку в черновике', () => {
    expect(single(41.25, 100, 8, 13)).toContain('>41,25</text>')
  })
  it('блокирует недопустимые размеры, типы, нарушения шага и привязок вне основного UI', () => {
    expect(() => single(10, 100, 20, 13)).toThrow('9,5')
    expect(() => single(22.7, 100, 35, 12)).toThrow('22,5')
    expect(() => single(33, 100, 15, 13)).toThrow('34')
    expect(() => single(130, 100, 30, 13)).toThrow()
    expect(() => single(90, 100, 5, 34)).toThrow()
    expect(() => drawingSvg({ ...sample, b: 2771 })).toThrow()
    expect(() => drawingSvg({ ...sample, holes: [sample.holes[0], { ...sample.holes[1], y: 408 }] })).toThrow(
      '32 мм',
    )
  })
})
