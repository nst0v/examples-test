import { describe, expect, it } from 'vitest'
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

describe('Чертёж для сверки на A4', () => {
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
