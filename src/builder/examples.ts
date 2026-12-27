import { example, face, ring } from './base'
import type { Cut, Hole } from './types'

// Edited examples also carry demo=true. Only replace an exact copy of the
// previous starter shelf, including the drill order, finish and all fields.
export function refreshStarter(p: Cut): Cut {
  if (p.holes.length !== 4) return p
  const shelf = example()
  const holes = shelf.holes.map((h, i) => ({ ...h, key: p.holes[i].key }))
  const current = { ...shelf, key: p.key, holes }
  const previous = { ...current, holes: holes.map((h, i) => ({ ...h, x: i % 2 ? 564 : 36 })) }
  return JSON.stringify(p) === JSON.stringify(previous) ? current : p
}

// Размеры распила и кромки из строк заказа, оси перенесены с эскизов.
// Декор демонстрационный. Номера не участвуют в проверке.
export const conflictExamples = [
  [2, 'Эксцентрики на 32 мм от края'],
  [3, 'Распил 1187 мм, на эскизе 1192 мм'],
  [4, 'Отступ 8 мм от кромки'],
  [5, 'Кромка по периметру при ширине 46 мм'],
  [7, 'Отверстия за краем'],
] as const

export function conflictExample(id: (typeof conflictExamples)[number][0]): Cut {
  const p = { ...example(true), id, qty: 2 }
  if (id === 7) return p
  if (id === 5) return { ...p, b: 1191, c: 46, qty: 1, holes: [] }
  if (id === 4) return { ...p, b: 248, c: 198, holes: [36, 164].flatMap((y) => [face(8, y), face(242, y)]) }

  const first = id === 2
  const xs = first ? [32, 366] : [34, 1158]
  const ys = first ? [30, 350] : [36, 164]
  const holes: Hole[] = ys.flatMap((y) => xs.map((x) => ({ ...face(x, y), diameter: 15 })))
  for (const kind of ['left', 'right'] as const) {
    for (const y of ys) holes.push({ ...face(0, y), kind, depth: 34 })
    if (first) holes.push({ ...face(0, 190), kind, depth: 24 })
  }
  return {
    ...p,
    b: first ? 398 : 1187,
    c: first ? 378 : 198,
    edges: first ? { ...ring(''), left: 'D', right: 'D' } : { ...ring(''), top: 'D', bottom: 'D' },
    holes,
  }
}
