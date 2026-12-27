import { Fragment } from 'react'
import { type Step, fmt, sideTitle, decors } from './base'
import { availableEdges, edgeMm, finished, isFibre } from './limits'
import { type Cut, type Concern, type Edge, type Side, sides } from './types'

export const steps = [
  { id: 'size', name: 'Деталь', next: 'Далее: кромка' },
  { id: 'edge', name: 'Кромка', next: 'Далее: отверстия' },
  { id: 'holes', name: 'Отверстия', next: 'Проверить заказ' },
] as const

export function stepFor(a?: Concern): Step {
  return a?.field === 'edge' || a?.field === 'holes' ? a.field : 'size'
}
export function bandLabel(edge: Edge) {
  return edge ? fmt(edgeMm(edge)) + ' мм' : 'Без кромки'
}

const plural = new Intl.PluralRules('ru')
export function holeCount(n: number) {
  const form = plural.select(n)
  return n + (form === 'one' ? ' отверстие' : form === 'few' ? ' отверстия' : ' отверстий')
}
export function summary(step: Step, p: Cut) {
  if (step === 'holes') return p.holes.length ? holeCount(p.holes.length) : 'Без отверстий'
  if (step === 'size') {
    const thickness = p.thickness || (isFibre(p) ? 3.2 : 0)
    const dimensions = [p.b, p.c, thickness].map((v) => (v ? fmt(v) : '—')).join(' × ')
    const decor = decors.includes(p.decor) ? p.decor.replace(/ [A-Z]\d{3,4} ST\d+$/, '') : p.decor
    return dimensions + ' мм, ' + (decor || 'без декора') + ', ' + (p.qty || '—') + ' шт.'
  }
  const banded = sides.filter((s) => p.edges[s])
  if (!banded.length) return p.edgeConfirmed ? 'Без кромки' : 'Стороны не выбраны'
  const first = p.edges[banded[0]]
  if (banded.every((s) => p.edges[s] === first)) {
    const where =
      banded.length === 4 ? 'со всех сторон' : banded.map((s) => sideTitle[s].toLowerCase()).join(', ')
    return bandLabel(first) + ' ' + where
  }
  return banded.map((s) => sideTitle[s] + ' ' + bandLabel(p.edges[s])).join(', ')
}

// Only presentation is grouped. Each original concern retains its navigation target.
export function groupIssues(list: Concern[]) {
  const groups = new Map<string, Concern[]>()
  for (const a of list) {
    const key = JSON.stringify([a.level, a.title, a.detail, a.field])
    const group = groups.get(key)
    if (group) group.push(a)
    else groups.set(key, [a])
  }
  return Array.from(groups.values())
}
// The workbook uses letter codes. In the editor the same edges are named in millimetres.
export function displayIssue(a: Concern): Concern {
  const expand = (value: string) =>
    value.replace(/(?<![A-Z])([DLV])(?![A-Z])/g, (_, code: Edge) => bandLabel(code))
  return a.field === 'edge' ? { ...a, title: expand(a.title), detail: expand(a.detail) } : a
}
export function issueText(a: Concern) {
  return a.title + '. ' + a.detail
}
export function Issue({
  part,
  group,
  show,
  compact = false,
}: {
  part: Cut
  group: Concern[]
  show?: (a: Concern) => void
  compact?: boolean
}) {
  const issue = group[0]
  if (!issue) return null
  const keys = new Set(group.map((a) => a.hole).filter(Boolean))
  const numbers = part.holes.flatMap((h, i) => (keys.has(h.key) ? [i + 1] : []))
  const many = numbers.length > 1
  const heading = many
    ? holeCount(numbers.length) + ' · № ' + numbers.slice(0, 6).join(', ') + (numbers.length > 6 ? '…' : '')
    : numbers.length
      ? 'Отверстие № ' + numbers[0]
      : ''
  return (
    <div className={'cb-issue ' + issue.level + (compact ? ' compact' : '')}>
      <div>
        {heading && <span className="issue-numbers">{heading}</span>}
        <strong>{issue.title}.</strong> {issue.detail}
      </div>
      {show && issue.hole && (
        <button className="issue-link" onClick={() => show(issue)}>
          Показать отверстие
        </button>
      )}
    </div>
  )
}

// Use the same included edge codes and final dimensions as the order preview.
export function Measurement({ p }: { p: Cut }) {
  const size = finished(p)
  const options = availableEdges(p)
  const edge = (s: Side) => fmt(options.includes(p.edges[s]) ? edgeMm(p.edges[s]) : 0)
  const axes = [
    ['Длина', 'b', 'left', 'right'],
    ['Ширина', 'c', 'top', 'bottom'],
  ] as const
  if (!p.b || !p.c) return null
  return (
    <div className="measurement" aria-label="Расчёт готовых размеров в миллиметрах" role="group">
      <span>мм</span>
      <span>Распил</span>
      <span />
      <span>Кромка</span>
      <span />
      <span>Готовая</span>
      {axes.map(([name, key, a, b]) => (
        <Fragment key={key}>
          <span>{name}</span>
          <b>{fmt(p[key])}</b>
          <span>+</span>
          <b>
            {edge(a)} + {edge(b)}
          </b>
          <span>=</span>
          <strong>{fmt(size[key])}</strong>
        </Fragment>
      ))}
    </div>
  )
}
