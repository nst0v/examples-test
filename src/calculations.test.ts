import { describe, expect, it } from 'vitest'
import data from './generated/order.json'
import { sketches, type Order, type Part } from './model'
import {
  amount,
  cachedTotal,
  contribution,
  lineTotal,
  metricKeys,
  mm,
  number,
  pieces,
  plural,
  withTrial,
} from './calculations'
import { compare } from './geometry'

const { parts, books } = data as Order
const part = (id: number) => parts.find((p) => p.id === id)!
const sketch = (id: number) => sketches.find((s) => s.partId === id)!
const totals = (rows: Part[]) => Object.fromEntries(metricKeys.map((key) => [key, lineTotal(rows, key)]))

describe('Сверка итогов', () => {
  it('суммирует строки в целых мм и мм² отдельно и по обеим книгам', () => {
    const first = parts.filter((p) => p.book === 1)
    const second = parts.filter((p) => p.book === 2)
    expect([parts.length, pieces(first), pieces(second), pieces(parts)]).toEqual([10, 9, 13, 22])
    expect(totals(first)).toEqual({ area: 2_056_422, fiber: 0, D: 18_022, L: 0, V: 0 })
    expect(totals(second)).toEqual({ area: 1_951_694, fiber: 0, D: 14_572, L: 0, V: 0 })
    expect(totals(parts)).toEqual({ area: 4_008_116, fiber: 0, D: 32_594, L: 0, V: 0 })
  })

  it('отделяет сохранённые результаты формул от суммы строк', () => {
    expect(books.map((b) => cachedTotal([b], 'area'))).toEqual([2_882_466, 1_939_060])
    expect(books.map((b) => cachedTotal([b], 'V'))).toEqual([22_038, 14_672])
    expect(cachedTotal(books, 'area')).toBe(4_821_526)
    expect(cachedTotal(books, 'D')).toBe(0)
    expect(cachedTotal(books, 'V')).toBe(36_710)
    const incomplete = structuredClone(books)
    Reflect.deleteProperty(incomplete[0].saved, 'D')
    expect(cachedTotal(incomplete, 'D')).toBeNull()
  })

  it('показывает в формуле длину по I вдоль B, по J вдоль C и число экземпляров', () => {
    expect(contribution(part(7), 'area')).toEqual({ value: 487_696, expr: '748 × 326 × 2' })
    expect(contribution(part(7), 'D')).toEqual({ value: 4296, expr: '(748 × 2 + 326 × 2) × 2' })
    expect(contribution(part(9), 'D').value).toBe(4744)
    expect(contribution(part(2), 'D').value).toBe(1512)
    const mixed = structuredClone(part(7))
    mixed.cells[8] = ' dl '
    mixed.cells[9] = 'LL'
    expect(contribution(mixed, 'L').value).toBe((748 + 326 * 2) * 2)
    expect(contribution(mixed, 'D').value).toBe(748 * 2)
  })

  it('различает материалы и не считает неполную строку за ещё один экземпляр', () => {
    const fiber: Part = { ...part(7), material: 'Оргалит' }
    expect(contribution(fiber, 'fiber').value).toBe(487_696)
    expect(contribution(fiber, 'area').value).toBe(0)
    const missing = { ...part(7), qty: null }
    expect(pieces([missing])).toBe(0)
    expect(totals([missing])).toEqual(totals([]))
  })
})

describe('Формат для технолога', () => {
  it('использует запятую, заданную точность и неразрывные пробелы перед единицами', () => {
    expect(number(1192)).toBe('1192')
    expect(mm(327.6)).toBe('327,6\u00a0мм')
    expect(amount(lineTotal(parts, 'area'), 'area')).toBe('4,008116\u00a0м²')
    expect(amount(cachedTotal(books, 'V'), 'V')).toBe('36,710\u00a0м')
    expect(amount(0, 'D')).toBe('0,000\u00a0м')
    expect(amount(null, 'D')).toBe('Нет данных')
  })

  it('склоняет счётчики позиций, включая числа от 11 до 14', () => {
    const label = (n: number) => plural(n, 'позиция', 'позиции', 'позиций')
    expect([0, 1, 2, 11, 14, 21, 22].map(label)).toEqual([
      '0 позиций',
      '1 позиция',
      '2 позиции',
      '11 позиций',
      '14 позиций',
      '21 позиция',
      '22 позиции',
    ])
  })
})

describe('Координаты сравнительной схемы', () => {
  it('отсчитывает обе оси от общего нуля и различает выход центра и дефицит ширины', () => {
    expect(compare(part(7), sketch(7))).toMatchObject({
      axis: 'c',
      length: false,
      code: 'DD',
      points: [23, 407],
      last: 407,
      ready: 327.6,
      cut: 326,
      thickness: 1.6,
      target: 430,
      diff: 102.4,
      outside: 79.4,
      matches: false,
    })
    // На соседних пильных размерах ось пересекает край, хотя ширины всё ещё мало.
    expect(compare(withTrial(part(7), 405), sketch(7))).toMatchObject({ outside: 0.4, diff: 23.4 })
    expect(compare(withTrial(part(7), 406), sketch(7))).toMatchObject({ outside: -0.6, diff: 22.4 })
  })

  it('показывает продольную ось при расхождении в B14', () => {
    expect(compare(part(3), sketch(3))).toMatchObject({
      axis: 'b',
      length: true,
      code: '',
      points: [34, 1158],
      ready: 1187,
      target: 1192,
      diff: 5,
      matches: false,
    })
  })

  it('при повороте сопоставляет высоту фото со столбцом B и объединяет совпадающие оси', () => {
    expect(compare(part(10), sketch(10))).toMatchObject({
      axis: 'b',
      length: false,
      code: 'DD',
      points: [29, 221],
      target: 250,
      ready: 249.6,
      matches: true,
    })
    expect(compare(part(8), sketch(8))).toMatchObject({
      axis: 'b',
      length: false,
      code: 'DD',
      points: [23, 115, 407],
    })
  })

  it('проба меняет только копию C11 и схему, оставляет итоги и исходные строки нетронутыми', () => {
    const original = part(7)
    const before = totals(parts)
    const trial = withTrial(original, 428)
    expect(trial.cells).not.toBe(original.cells)
    expect(trial.cells[2]).toBe(428)
    expect(compare(trial, sketch(7))).toMatchObject({
      cut: 428,
      ready: 429.6,
      target: 430,
      matches: true,
      diff: 0.4,
      outside: -22.6,
    })
    expect(lineTotal([trial], 'area') - lineTotal([original], 'area')).toBe(152_592)
    expect(lineTotal([trial], 'D') - lineTotal([original], 'D')).toBe(408)
    expect(original.cells[2]).toBe(326)
    expect(compare(original, sketch(7)).ready).toBe(327.6)
    expect(totals(parts)).toEqual(before)
    expect(cachedTotal(books, 'area')).toBe(4_821_526)
  })
})
