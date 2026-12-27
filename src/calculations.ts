import type { Book, Part, Totals } from './model'

export const number = (value: number, precision?: number) =>
  value.toLocaleString('ru-RU', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision ?? 6,
    useGrouping: false,
  })
export const mm = (value: number) => number(value) + '\u00a0мм'
export function pieces(parts: Part[]) {
  return parts.reduce((sum, p) => sum + (p.qty ?? 0), 0)
}
export const cellCode = (p: Part, column: 'I' | 'J') =>
  String(p.cells[column === 'I' ? 8 : 9] ?? '')
    .trim()
    .toUpperCase()
export const metrics: Record<
  keyof Totals,
  { label: string; address: string; factor: number; digits: number; unit: string }
> = {
  area: { label: 'ЛДСП', address: 'H41', factor: 1e6, digits: 6, unit: 'м²' },
  fiber: { label: 'Оргалит', address: 'H42', factor: 1e6, digits: 6, unit: 'м²' },
  L: { label: 'Кромка L', address: 'H43', factor: 1000, digits: 3, unit: 'м' },
  D: { label: 'Кромка D', address: 'H44', factor: 1000, digits: 3, unit: 'м' },
  V: { label: 'Кромка V', address: 'H45', factor: 1000, digits: 3, unit: 'м' },
}
export type Metric = keyof Totals
export const metricKeys = Object.keys(metrics) as Metric[]

// Work in mm and mm² until the very last formatting step.
export function contribution(p: Part, m: Metric) {
  const b = p.b ?? 0,
    c = p.c ?? 0,
    qty = p.qty ?? 0
  if (m === 'area' || m === 'fiber') {
    const matches = p.material === (m === 'fiber' ? 'Оргалит' : 'ЛДСП')
    return { value: matches ? b * c * qty : 0, expr: matches ? `${b} × ${c} × ${qty}` : 'Другой материал' }
  }
  const i = cellCode(p, 'I').split(m).length - 1,
    j = cellCode(p, 'J').split(m).length - 1
  return { value: (b * i + c * j) * qty, expr: `(${b} × ${i} + ${c} × ${j}) × ${qty}` }
}
export function lineTotal(parts: Part[], m: Metric) {
  return parts.reduce((sum, p) => sum + contribution(p, m).value, 0)
}
export function cachedTotal(books: Book[], m: Metric) {
  if (books.some((b) => b.saved[m] == null)) return null
  return books.reduce((sum, b) => sum + Math.round(b.saved[m]! * metrics[m].factor), 0)
}
export function amount(n: number | null, m: Metric) {
  const { digits, factor, unit } = metrics[m]
  return n == null ? 'Нет данных' : number(n / factor, digits) + '\u00a0' + unit
}
export function plural(n: number, one: string, two: string, many: string) {
  return (
    n +
    ' ' +
    (n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? two : many)
  )
}
export function withTrial(part: Part, c: number): Part {
  const cells = [...part.cells]
  cells[2] = c
  return { ...part, c, cells }
}
