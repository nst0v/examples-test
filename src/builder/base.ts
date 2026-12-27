import type { Cut, Hole, Edge, Side } from './types'
export type Step = 'size' | 'edge' | 'holes'
export const sideTitle: Record<Side, string> = {
  left: 'Слева',
  top: 'Сверху',
  right: 'Справа',
  bottom: 'Снизу',
}
export const edgeTitle: Record<Edge, string> = {
  '': 'Без кромки',
  L: '0,4 мм · L',
  D: '0,8 мм · D',
  V: '2 мм · V',
}
export const decors = [
  'Дуб Бардолино H1145 ST10',
  'Белый классический W960 ST7',
  'Графит U961 ST7',
  'Орех Линкольн H1714 ST19',
]
export function uid() {
  return crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)
}
export const fmt = (n: number) => n.toLocaleString('ru-RU', { useGrouping: false, maximumFractionDigits: 2 })
export function ring(edge: Edge): Cut['edges'] {
  return { top: edge, right: edge, bottom: edge, left: edge }
}
export function face(x: number, y: number): Hole {
  return { key: uid(), kind: 'face', x, y, diameter: 8, depth: 13 }
}
export function blank(id = 1): Cut {
  return {
    key: uid(),
    id,
    b: 0,
    c: 0,
    qty: 1,
    thickness: 16,
    decor: '',
    edgeColor: 'в тон',
    edges: ring(''),
    edgeConfirmed: false,
    holes: [],
    needsSketch: false,
    note: '',
  }
}
export function example(conflict = false): Cut {
  const b = conflict ? 748 : 598,
    c = conflict ? 326 : 398
  // The starter shelf uses 16 × 10 intervals of 32 mm, centred to whole millimetres.
  const xs = conflict ? [8, 742] : [44, 556],
    ys = conflict ? [23, 407] : [40, 360]
  return {
    ...blank(conflict ? 7 : 1),
    b,
    c,
    decor: decors[conflict ? 1 : 0],
    edges: ring('D'),
    edgeConfirmed: true,
    holes: ys.flatMap((y) => xs.map((x) => face(x, y))),
  }
}
export const isSolid = (name: string) => /бел|графит|серый|чёрн|черн|^w\s*\d/i.test(name)
export const isDark = (name: string) => /графит|чёрн|черн/i.test(name)
export const isWalnut = (name: string) => /орех|венге/i.test(name)
export function samples(name: string) {
  return isDark(name)
    ? 'coal'
    : isSolid(name)
      ? 'chalk'
      : isWalnut(name)
        ? 'walnut'
        : name
          ? 'oak'
          : 'neutral'
}

// Plain rectangular panels only go in the workbook (инструкция, п. 9).
export const needsDrawing = (p: Cut) => p.holes.length > 0
