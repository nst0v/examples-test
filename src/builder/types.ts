export type Side = 'top' | 'right' | 'bottom' | 'left'
export const sides: Side[] = ['top', 'right', 'bottom', 'left']
export type Edge = '' | 'D' | 'L' | 'V'
export type Cut = {
  key: string
  id: number
  b: number
  c: number
  qty: number
  thickness: number
  decor: string
  edgeColor: string
  edges: Record<Side, Edge>
  edgeConfirmed: boolean
  holes: Hole[]
  needsSketch: boolean
  note: string
  source?: { book: string; row: number; assumed?: boolean; unsupported?: string }
}
export type Hole = {
  key: string
  x: number
  y: number
  diameter: number
  depth: number
  kind: 'face' | 'left' | 'right' | 'top' | 'bottom'
}
export type Customer = { name: string; phone: string; email: string; pack: boolean }
export type Concern = {
  level: 'error' | 'ask'
  title: string
  detail: string
  field?: string
  hole?: string
  side?: Side
}
