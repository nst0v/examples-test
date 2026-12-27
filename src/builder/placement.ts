import type { Cut, Hole } from './types'
import { drillTypes, holeBounds } from './drills'
import { face } from './base'
import { MAX_HOLES } from './limits'

export function drillConfig(value: string) {
  const [diameter, depth] = value.split('x').map(Number)
  return { diameter, depth }
}
export function firstDrill(p: Cut, kind: Hole['kind']) {
  const options = drillTypes(p, kind)
  const preferred = kind === 'face' ? ['8x13', '8x0', '5x0'] : ['8x34']
  return preferred.find((v) => options.includes(v)) ?? options[0]
}
export function placeDrill(p: Cut, x: number, y: number) {
  const type = firstDrill(p, 'face')
  if (!type || p.holes.length >= MAX_HOLES) return
  const h = { ...face(x, y), ...drillConfig(type) }
  for (const axis of ['x', 'y'] as const) {
    const { min, max } = holeBounds(p, h, axis)
    if (!Number.isFinite(h[axis]) || h[axis] < min || h[axis] > max) return
  }
  return h
}
