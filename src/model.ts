import marks from './sketches.json'

export type Side = 'left' | 'right' | 'top' | 'bottom'
export interface Sketch {
  partId: number
  writtenQuantity: number | null
  reading: string
  file: string
  marks: { label: string; rect: [number, number, number, number] }[]
  drawing: {
    x: number
    y: number
    markedDEdges: Side[]
    swapAxesForXls: boolean
    chainY: number[]
    faceHoleXs: number[]
    faceHoleYs: number[]
    faceDiameter: number
    faceDepth: number
    endDrills: { sides: Side[]; ys: number[]; diameter: number; depth: number }[]
  }
}
export const sketches = marks as Sketch[]
export interface Part {
  id: number
  book: number
  row: number
  b: number | null
  c: number | null
  qty: number | null
  thickness: number | null
  thicknessRow: number | null
  decor: string
  decorRow: number | null
  material: 'ЛДСП' | 'Оргалит' | 'Неизвестно'
  cells: (number | string | null)[]
}
export interface Totals {
  area: number
  fiber: number
  D: number
  L: number
  V: number
}
export interface Book {
  book: number
  file: string
  saved: Record<keyof Totals, number | null>
  j7Formula: boolean
  j7Zero: boolean
  missingContacts: string[]
  packing: string
}
export interface Order {
  parts: Part[]
  books: Book[]
  nameMismatch: boolean
  photos: number[]
  examples: string[]
  templates: string[]
  templateJ7Formula: boolean
}
