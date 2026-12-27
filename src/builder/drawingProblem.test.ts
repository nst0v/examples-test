import { describe, expect, it } from 'vitest'
import { example, face, ring } from './base'
import { drawingJpeg, drawingProblem, drawingSvg } from './drawingExport'
import type { Cut, Hole } from './types'

const panel = (...holes: Hole[]): Cut => ({ ...example(), holes })
const eccentric = (x: number) => ({ ...face(x, 40), diameter: 15 })

describe('Проверка размерных цепочек перед выгрузкой', () => {
  it('проверяет целый шаг между проекциями даже при разрешённом дробном отступе от L', async () => {
    const p = panel(face(123.25, 44), face(187.5, 124))
    p.edges = { ...ring(''), left: 'L' }
    const initial = structuredClone(p)
    expect(drawingSvg(p)).toContain('>64,25</text>')
    expect(drawingProblem(p)).toContain('64,25')
    await expect(drawingJpeg(p)).rejects.toThrow('64,25')
    expect(p).toEqual(initial)
    p.holes[1].x = 187.25
    expect(drawingProblem(p)).toBeUndefined()
    expect(drawingSvg(p)).toContain('>123,25</text>')
  })

  it('учитывает именно торец, от которого на эскизе показан отступ', async () => {
    const p = panel(face(123.25, 44))
    p.edges = { ...ring(''), right: 'L' }
    expect(drawingProblem(p)).toBeTruthy()
    await expect(drawingJpeg(p)).rejects.toThrow(drawingProblem(p))
    p.edges = { ...ring(''), left: 'L' }
    expect(drawingProblem(p)).toBeUndefined()
  })

  it('предотвращает выгрузку отступа 8,5 мм от любого торца без кромки', async () => {
    for (const [x, y] of [
      [8.5, 50],
      [589.5, 50],
      [50, 8.5],
      [50, 389.5],
    ]) {
      const p = panel(face(x, y))
      p.edges = ring('')
      expect(drawingProblem(p)).toContain('торца без кромки')
      await expect(drawingJpeg(p)).rejects.toThrow('торца без кромки')
    }
  })

  it('не переносит исключение для петли на первое отверстие цепочки', () => {
    const hinge = { ...face(22.5, 152), diameter: 35, depth: 12 }
    const p = panel(face(8.5, 50), hinge)
    p.edges = ring('')
    expect(drawingProblem(p)).toContain('8,5')
    p.edges.left = 'D'
    expect(drawingProblem(p)).toBeUndefined()
  })

  it('разворачивает цепочку 8,5 + 32 только к подтверждённой кромке на дальней стороне', () => {
    for (const [code, run] of [
      ['D', 598.8],
      ['L', 598.4],
    ] as const) {
      const p = panel(face(run - 8.5, 50), face(run - 40.5, 50))
      p.edges = { ...ring(''), right: code }
      expect(drawingProblem(p)).toBeUndefined()
      expect(drawingSvg(p)).toContain('>8,5</text>')
      expect(drawingSvg(p)).toContain('>32</text>')
      p.edges = { ...ring(''), left: 'D' }
      expect(drawingProblem(p)).toBeTruthy()
    }
  })

  it('проверяет размер по ширине между осями пласти и торца', () => {
    const p = panel(face(40, 35.25), { ...face(0, 100.5), kind: 'right', depth: 24 })
    p.edges = { ...ring(''), top: 'L' }
    expect(drawingProblem(p)).toContain('65,25')
    p.holes[1].y = 100.25
    expect(drawingProblem(p)).toBeUndefined()
    p.edges = { ...ring(''), bottom: 'L' }
    expect(drawingProblem(p)).toBeTruthy()
  })

  it('не округляет расстояние между встречными эксцентриками при развороте цепочки', async () => {
    const p = panel(eccentric(565.6), eccentric(34))
    expect(drawingProblem(p)).toContain('531,6')
    await expect(drawingJpeg(p)).rejects.toThrow('531,6')
    p.b = 600
    p.edges = ring('')
    p.holes[0].x = 566
    expect(drawingProblem(p)).toBeUndefined()
    expect(drawingSvg(p)).toContain('>532</text>')
  })

  it('оставляет специальные привязки от ближнего и дальнего торца', () => {
    for (const [diameter, depth, gap] of [
      [8, 13, 8.5],
      [20, 13, 9.5],
      [35, 12, 22.5],
      [15, 13, 34],
    ]) {
      for (const [x, y] of [
        [gap, 50],
        [599.6 - gap, 50],
        [50, gap],
        [50, 399.6 - gap],
      ]) {
        expect(drawingProblem(panel({ ...face(x, y), diameter, depth }))).toBeUndefined()
      }
    }
  })

  it('сообщает о переполнении А4 на этапе проверки, пропускает детали без отверстий', async () => {
    const p = panel(face(10, 40), face(11, 104))
    expect(drawingProblem(p)).toContain('А4')
    await expect(drawingJpeg(p)).rejects.toThrow('А4')
    expect(drawingProblem(panel())).toBeUndefined()
    expect(drawingProblem(example())).toBeUndefined()
  })
})
