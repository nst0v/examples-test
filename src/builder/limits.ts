import { sides, type Cut, type Edge, type Side } from './types'

// Editor safeguards, not production limits. The 30-row limit applies per file.
export const MAX_QTY = 9999
export const MAX_ID = 9999
export const MAX_HOLES = 120
export const MAX_TEXT = 180
export const sheetThicknesses = [8, 16, 25, 32] as const
const edgeTenths: Record<Edge, number> = { '': 0, L: 4, D: 8, V: 20 }

export function isFibre(p: Pick<Cut, 'decor'>) {
  return /оргалит|(?:^|[^а-яё])двпо?(?![а-яё])/iu.test(p.decor)
}
export function stockLimits(p: Pick<Cut, 'decor'>) {
  return isFibre(p) ? { b: 2715, c: 1670 } : { b: 2770, c: 2040 }
}
export function validThickness(p: Pick<Cut, 'decor' | 'thickness'>) {
  if (isFibre(p)) return p.thickness === 0 || p.thickness === 3.2
  return sheetThicknesses.some((mm) => mm === p.thickness)
}
export function narrow(p: Pick<Cut, 'b' | 'c'>) {
  return (p.b > 0 && p.b < 200) || (p.c > 0 && p.c < 55)
}
export const opposite: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }
// The cutting page allows L on 8 mm by agreement. The edging page only lists 16 mm.
export function availableEdges(p: Pick<Cut, 'decor' | 'thickness'>): Edge[] {
  if (isFibre(p)) return ['']
  switch (p.thickness) {
    case 8:
      return ['', 'L']
    case 16:
      return ['', 'L', 'D']
    case 25:
      return ['', 'D']
    case 32:
      return ['', 'V']
    default:
      return ['']
  }
}
export function canBand(p: Cut, side: Side, edge: Edge) {
  return availableEdges(p).includes(edge) && (!edge || !narrow(p) || !p.edges[opposite[side]])
}
export function edgeMm(code: Edge) {
  return edgeTenths[code] / 10
}
export function finished(part: Cut): { b: number; c: number } {
  const options = availableEdges(part)
  function add(side: Side) {
    const code = part.edges[side]
    return options.includes(code) ? edgeTenths[code] : 0
  }
  return {
    b: (part.b * 10 + add('left') + add('right')) / 10,
    c: (part.c * 10 + add('top') + add('bottom')) / 10,
  }
}
export function validStoredPart(p: Cut) {
  const bounded = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max
  const text = (s: string) => typeof s === 'string' && s.length <= 4096
  return (
    p &&
    typeof p.key === 'string' &&
    p.key.length > 0 &&
    text(p.decor) &&
    text(p.edgeColor) &&
    text(p.note) &&
    bounded(p.b, 99999) &&
    bounded(p.c, 99999) &&
    bounded(p.id, 99999) &&
    bounded(p.qty, 99999) &&
    bounded(p.thickness, 99999) &&
    typeof p.edgeConfirmed === 'boolean' &&
    typeof p.needsSketch === 'boolean' &&
    p.edges &&
    sides.every((s) => Object.hasOwn(edgeTenths, p.edges[s]) && typeof p.edges[s] === 'string') &&
    Array.isArray(p.holes) &&
    p.holes.length <= MAX_HOLES &&
    new Set(p.holes.map((h) => h.key)).size === p.holes.length &&
    p.holes.every(
      (h) =>
        h &&
        typeof h.key === 'string' &&
        h.key &&
        (h.kind === 'face' || sides.includes(h.kind)) &&
        bounded(h.x, 9999.99) &&
        bounded(h.y, 9999.99) &&
        bounded(h.depth, 100) &&
        bounded(h.diameter, 100),
    ) &&
    (!p.source ||
      (text(p.source.book) &&
        Number.isSafeInteger(p.source.row) &&
        (!p.source.unsupported || text(p.source.unsupported))))
  )
}
