import { displayDecor } from './decorPalette'
import { Check, ChevronDown, CircleAlert } from 'lucide-react'
import { fmt, sideTitle, type Step } from './base'
import { availableEdges, edgeMm, finished, isFibre } from './limits'
import { pitchGaps } from './drills'
import { sides, type Concern, type Cut, type Side } from './types'

export const steps = [
  { id: 'size', title: 'Деталь' },
  { id: 'edge', title: 'Кромка' },
  { id: 'holes', title: 'Отверстия' },
] as const

export function stepFor(a?: Concern): Step {
  return a?.field === 'edge' || a?.field === 'holes' ? a.field : 'size'
}

function holeCount(n: number) {
  const last = n % 10
  if (n % 100 < 11 || n % 100 > 14) {
    if (last === 1) return n + ' отверстие'
    if (last >= 2 && last <= 4) return n + ' отверстия'
  }
  return n + ' отверстий'
}

function summary(p: Cut, step: Step) {
  if (step === 'holes') return p.holes.length ? holeCount(p.holes.length) : 'Без отверстий'
  if (step === 'size') {
    const thickness = p.thickness || (isFibre(p) ? 3.2 : 0)
    const dimensions = [p.b, p.c, thickness].map((n) => (n ? fmt(n) : '—')).join(' × ')
    return (
      <>
        <span>
          {dimensions} мм · {p.qty || '—'} шт.
        </span>
        <span>{displayDecor(p.decor) || 'Материал не указан'}</span>
      </>
    )
  }
  const banded = sides.filter((s) => p.edges[s])
  if (!banded.length) return p.edgeConfirmed ? 'Без кромки' : 'Обработка не выбрана'
  const value = (s: Side) => fmt(edgeMm(p.edges[s])) + ' мм'
  if (sides.every((s) => p.edges[s] === p.edges.top)) return value('top') + ' со всех сторон'
  return banded.map((s) => sideTitle[s] + ' ' + value(s)).join(', ')
}

// A single hole may have several concerns. Count only the holes affected by this message.
function affected(p: Cut, alerts: Concern[], issue: Concern) {
  if (!issue.hole) return ''
  const keys = new Set(
    alerts.filter((a) => a.title === issue.title && a.level === issue.level).map((a) => a.hole),
  )
  const numbers = p.holes.flatMap((h, i) => (keys.has(h.key) ? [i + 1] : []))
  return numbers.length > 4 ? holeCount(numbers.length) : '№ ' + numbers.join(', ')
}

type IssueProps = {
  p: Cut
  alerts: Concern[]
  show: (issue: Concern) => void
}

export function StepHeader({
  p,
  alerts,
  show,
  index,
  active,
  expand,
}: IssueProps & {
  index: number
  active: boolean
  expand: () => void
}) {
  const { id, title } = steps[index]
  const issue = alerts[0]
  return (
    <h2>
      <button
        className="step-trigger"
        id={'trigger-' + id}
        aria-expanded={active}
        aria-disabled={active}
        aria-controls={'step-' + id}
        onClick={expand}
      >
        <span className="step-num">{index + 1}</span>
        <span className="step-info">
          <span className="step-name">{title}</span>
          <span className="step-fold" aria-hidden={active}>
            <span className="step-summary">
              {summary(p, id)}
              {issue && (
                <span className={'step-problem ' + issue.level}>
                  {issue.title}
                  {issue.hole && ' · ' + affected(p, alerts, issue)}
                </span>
              )}
            </span>
          </span>
        </span>
        <ChevronDown />
      </button>
      {issue?.hole && (
        <div className="step-fold" inert={active}>
          <div>
            <button className="textbtn show-hole" onClick={() => show(issue)}>
              Показать отверстие
            </button>
          </div>
        </div>
      )}
    </h2>
  )
}

export function Dimensions({ p }: { p: Cut }) {
  const size = finished(p)
  const options = availableEdges(p)
  const allowance = (s: Side) => (options.includes(p.edges[s]) ? fmt(edgeMm(p.edges[s])) : '0')
  function row(label: string, value: number, a: Side, b: Side, result: number) {
    return (
      <tr>
        <th scope="row">{label}</th>
        <td>{value ? fmt(value) : '—'}</td>
        <td>+</td>
        <td title={sideTitle[a] + ' + ' + sideTitle[b].toLowerCase()}>
          {allowance(a)} + {allowance(b)}
        </td>
        <td>=</td>
        <td>{value ? fmt(result) : '—'}</td>
      </tr>
    )
  }
  return (
    <table className="dimensions" aria-label="Расчёт готовых размеров в миллиметрах">
      <thead>
        <tr>
          <th>Размер, мм</th>
          <th scope="col">Распил</th>
          <td />
          <th scope="col">Кромка</th>
          <td />
          <th scope="col">Готовая</th>
        </tr>
      </thead>
      <tbody>
        {row('Длина', p.b, 'left', 'right', size.b)}
        {row('Ширина', p.c, 'top', 'bottom', size.c)}
      </tbody>
    </table>
  )
}

export function Report({ p, alerts, show }: IssueProps) {
  const issue = alerts[0]
  if (!issue)
    return (
      <div className="report good" role="status">
        <Check />
        Деталь без замечаний
      </div>
    )
  const same = alerts.filter((a) => a.title === issue.title && a.level === issue.level)
  const detail = same.every((a) => a.detail === issue.detail)
  return (
    <div className={'report ' + issue.level}>
      <CircleAlert />
      <div>
        <div role="status">
          <strong>
            {issue.title}
            {issue.hole && ' · ' + affected(p, alerts, issue)}
          </strong>
          <small>
            {!detail && '№ ' + (p.holes.findIndex((h) => h.key === issue.hole) + 1) + ' · '}
            {issue.detail}
          </small>
        </div>
        <button className={'textbtn' + (issue.hole ? ' show-hole' : '')} onClick={() => show(issue)}>
          {issue.hole ? 'Показать отверстие' : 'Перейти к полю'}
        </button>
      </div>
    </div>
  )
}

export function LengthPitch({ parts }: { parts: Cut[] }) {
  const rows = parts.flatMap((part) =>
    pitchGaps(part.holes, 'x').map(({ from, to, gap }) => ({
      part: part.id,
      from: part.holes.indexOf(from) + 1,
      to: part.holes.indexOf(to) + 1,
      gap,
    })),
  )
  if (!rows.length) return null
  const unique = new Set(rows.map((row) => row.gap))
  return (
    <details className="pitch-review">
      <summary>
        {unique.size === 1
          ? 'Шаг по длине ' + fmt(rows[0].gap) + ' мм не кратен 32 мм'
          : 'По длине есть интервалы, не кратные 32 мм'}
      </summary>
      <p>
        Если используете фурнитуру «Системы 32», сверьте эти расстояния. По длине это рекомендация, по ширине
        — требование.
      </p>
      <ul>
        {rows.map(({ part, from, to, gap }) => (
          <li key={part + '-' + to}>
            Деталь № {part} · отверстия {from} и {to} · {fmt(gap)} мм
          </li>
        ))}
      </ul>
    </details>
  )
}
