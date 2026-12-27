import type { Part, Sketch } from './model'
import { finish } from './checks'
import { cellCode } from './calculations'

export function compare(part: Part, { drawing: d }: Sketch) {
  const size = finish(part)
  const vertical = d.swapAxesForXls ? 'b' : 'c'
  const horizontal = d.swapAxesForXls ? 'c' : 'b'
  // Only switch the diagram to the long side when its mismatch is dominant.
  const length = Math.abs(Math.round(size[horizontal]) - d.x) > Math.abs(Math.round(size[vertical]) - d.y)
  const axis = length ? horizontal : vertical
  const target = length ? d.x : d.y
  const ready = size[axis]
  const cut = part[axis] ?? 0
  const thickness = (Math.round(ready * 10) - Math.round(cut * 10)) / 10
  const code = cellCode(part, axis === 'c' ? 'I' : 'J')
  const points = length
    ? d.faceHoleXs
    : [...new Set([...d.faceHoleYs, ...d.endDrills.flatMap((drill) => drill.ys)])].sort((a, b) => a - b)
  const diff = (target * 10 - Math.round(ready * 10)) / 10
  const last = points.at(-1) ?? 0
  const outside = (last * 10 - Math.round(ready * 10)) / 10
  const matches = Math.round(ready) === target
  return { axis, code, length, points, ready, cut, thickness, diff, last, outside, target, matches }
}
export type Comparison = ReturnType<typeof compare>
