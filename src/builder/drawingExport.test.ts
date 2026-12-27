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
