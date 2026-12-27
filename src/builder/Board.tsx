import {
  type CSSProperties,
  useLayoutEffect,
  useMemo,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ArrowRight } from 'lucide-react'
import './boardMotion.css'
import type { Concern, Cut, Hole, Side } from './types'
import { sides } from './types'
import { finished } from './rules'
import { fmt, sideTitle, samples, face, type Step } from './base'
import { bandLabel, issueText } from './Overview'

const tiles = new Map<string, string>()
function veneer(dark: boolean) {
  const key = dark ? 'w' : 'o'
  if (tiles.has(key)) return tiles.get(key)
  const c = document.createElement('canvas'),
    w = 1400,
    h = 800
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return ''
  let seed = 127
  const rnd = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  const pix = g.createImageData(w, h),
    base = dark ? [138, 98, 75] : [232, 210, 178]
  const signal = Array.from({ length: 5000 }, () => rnd() - 0.5)
  for (let x = 0; x < w; x++) {
    const bend = 4 * Math.sin(x / 418) + Math.cos(x / 62) * 0.24
    for (let y = 0; y < h; y++) {
      const u =
        y +
        12 +
        bend * (0.72 + Math.sin(y / 38) * 0.15) +
        2.6 * Math.sin(x / 171 + y / 45) +
        0.53 * Math.sin(x / 76 + y / 9)
      const r = 2.8 * u,
        t = Math.floor(r)
      const band = (signal[t] * (1 - r + t) + signal[t + 1] * (r - t)) * 15
      const f =
        band +
        Math.sin(u * 0.32) * 2.1 +
        Math.sin(u * 0.095) * 2 +
        Math.cos(u * 0.81) * 1.5 +
        (rnd() - 0.5) * 8 +
        6 * (1 - y / h)
      const o = (y * w + x) * 4
      for (let i = 0; i < 3; i++) pix.data[o + i] = base[i] + 0.62 * f
      pix.data[o + 3] = 255
    }
  }
  g.putImageData(pix, 0, 0)
  for (let i = 0; i < 7200; i++) {
    const x = rnd() * w,
      y = rnd() * h,
      l = rnd() ** 4 * 85 + 2
    g.strokeStyle = i % 4 ? 'rgba(75,35,6,' + rnd() * 0.09 + ')' : 'rgba(255,251,211,.14)'
    g.lineWidth = 0.2 + rnd() * 1.7
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + l, y + l * (Math.cos(x / 177 + y / 45) * 0.014 + (rnd() - 0.5) * 0.02))
    g.stroke()
  }
  const url = c.toDataURL('image/jpeg', 0.91)
  tiles.set(key, url)
  return url
}
// Position only the number tags. A dense row of holes can leave less room
// between centres than a digit takes, especially on a phone. Prefer the
// selected tag, then errors. Covered tags remain available on focus or hover.
function arrangeNumbers(box: HTMLElement) {
  const bounds = box.getBoundingClientRect()
  const marks = [...box.querySelectorAll<HTMLButtonElement>('.cb-bore')].map((button) => {
    const circle = button.querySelector('span')!.getBoundingClientRect()
    const label = button.querySelector('b')
    const selected = button.matches('.cb-selected')
    const error = button.matches('.cb-problem')
    return {
      x: circle.left + circle.width / 2 - bounds.left,
      y: circle.top + circle.height / 2 - bounds.top,
      radius: circle.width / 2 + (selected && error ? 11 : selected || error ? 8 : 3),
      label,
      half: (label?.offsetWidth ?? 0) / 2,
      selected,
      priority: selected ? 2 : error ? 1 : 0,
    }
  })
  const occupied = marks.map(({ x, y, radius }) => ({ x, y, w: radius, h: radius }))
  for (const { x, y, radius, label, half, selected } of marks.sort((a, b) => b.priority - a.priority)) {
    if (!label) continue
    const dx = (radius + half + 2) * (x < bounds.width / 2 ? 1 : -1)
    const dy = (radius + 11) * (y < bounds.height / 2 ? 1 : -1)
    const candidates = [
      [dx, 0],
      [0, dy],
      [-dx, 0],
      [0, -dy],
      [dx, dy],
      [dx, -dy],
      [-dx, dy],
      [-dx, -dy],
    ]
    const free = candidates.find(([u, v]) => {
      const px = x + u,
        py = y + v
      if (px - half < -10 || py - 9 < -10 || px + half > bounds.width + 10 || py + 9 > bounds.height + 10)
        return false
      return !occupied.some((r) => Math.abs(r.x - px) < r.w + half + 1 && Math.abs(r.y - py) < r.h + 10)
    })
    label.toggleAttribute('data-crowded', !free && !selected)
    // On a very narrow strip the only free space is outside the dimension line.
    const [u, v] = free ?? [bounds.width < 60 ? dx + Math.sign(dx) * 40 : dx, 0]
    label.style.setProperty('--shift-x', u + 'px')
    label.style.setProperty('--shift-y', v + 'px')
    if (free || selected) occupied.push({ x: x + u, y: y + v, w: half, h: 9 })
  }
}

interface Props {
  p: Cut
  step: Step
  side: Side
  allSides: boolean
  selectEdge: (s: Side) => void
  selectHole: (id: string) => void
  selected: string
  alerts: Concern[]
  createHole: (h: Hole) => void
  allowNew: boolean
}
export function Board({
  p,
  step,
  side,
  allSides,
  selectEdge,
  selectHole,
  selected,
  alerts,
  createHole,
  allowNew,
}: Props) {
  const width = useRef<HTMLDivElement>(null)
  const { b, c } = finished(p),
    finish = samples(p.decor)
  const surface = useMemo(
    () => (finish === 'walnut' || finish === 'oak' ? veneer(finish === 'walnut') : undefined),
    [finish],
  )
  const nonempty = p.b > 0 && p.c > 0 && b > 0 && c > 0
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = box.current
    if (!element?.querySelector('.cb-bore b')) return
    const layout = () => arrangeNumbers(element)
    const observer = new ResizeObserver(layout)
    observer.observe(element)
    element.addEventListener('transitionend', layout)
    layout()
    return () => {
      observer.disconnect()
      element.removeEventListener('transitionend', layout)
    }
  }, [p, step, selected, alerts, allowNew])
  if (!nonempty)
    return (
      <div className="cb-empty">
        <div className="cb-ghost" />
        Укажите размеры распила
      </div>
    )
  // Every mark uses the same dimensions, including centres outside the panel.
  const holes = p.holes.map((h) => ({
    ...h,
    x: h.kind === 'right' ? b : h.kind === 'left' ? 0 : h.x,
    y: h.kind === 'bottom' ? c : h.kind === 'top' ? 0 : h.y,
    issue: alerts.find((a) => a.hole === h.key),
  }))
  const placement = step === 'holes' && allowNew
  const active = step === 'holes' && !placement ? holes.find((h) => selected === h.key) : undefined
  const farX = Math.max(0, ...holes.map((h) => h.x))
  const farY = Math.max(0, ...holes.map((h) => h.y))
  const extent = {
    '--cb-b': b,
    '--cb-c': c,
    '--cb-far-x': farX,
    '--cb-far-y': farY,
  } as CSSProperties
  function place(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !placement || !width.current) return
    const rc = width.current.getBoundingClientRect()
    const x = Math.round(((e.clientX - rc.left) * b) / rc.width),
      y = Math.round(((e.clientY - rc.top) * c) / rc.height)
    if (x >= 0 && y >= 0 && x <= b && y <= c) createHole(face(x, y))
  }
  return (
    <div className="cb-canvas" data-dimensioned={!!active || undefined}>
      <div ref={box} className="cb-box" data-placing={placement || undefined} style={extent}>
        <div
          className={'cb-board cb-' + finish + (placement ? ' cb-place' : '')}
          style={{
            backgroundImage: surface ? 'url(' + surface + ')' : undefined,
          }}
          ref={width}
          onPointerUp={place}
        >
          <div className="cb-dim cb-width">
            <span>{fmt(b)}</span>
          </div>
          <div className="cb-dim cb-height">
            <span>{fmt(c)}</span>
          </div>
          {sides.map((s) => {
            const chosen = step === 'edge' && (allSides || s === side)
            return (
              <button
                type="button"
                aria-label={sideTitle[s] + ' · ' + bandLabel(p.edges[s])}
                aria-pressed={chosen}
                key={s}
                onPointerUp={(e) => e.stopPropagation()}
                className={'cb-side cb-' + s + ' edge' + p.edges[s] + (chosen ? ' cb-hot' : '')}
                disabled={step === 'holes'}
                onClick={() => selectEdge(s)}
              >
                <span />
                {chosen && !allSides && <em>{sideTitle[s]}</em>}
              </button>
            )
          })}
          {(finish === 'oak' || finish === 'walnut') &&
          step !== 'holes' &&
          !p.holes.some(
            (h) => h.kind === 'face' && Math.abs(h.x / b - 0.5) < 0.2 && Math.abs(h.y / c - 0.5) < 0.13,
          ) ? (
            <span className="cb-direction">
              <ArrowRight strokeWidth={1.2} size={30} /> <span>Вдоль текстуры</span>
            </span>
          ) : null}
        </div>
        <div className="cb-overflow" aria-hidden="true" />
        {active && (
          <div
            key={active.key}
            className={'cb-offsets' + (active.issue?.level === 'error' ? ' cb-problem' : '')}
            style={{ '--cb-x': active.x, '--cb-y': active.y } as CSSProperties}
          >
            {active.kind !== 'left' && active.kind !== 'right' && (
              <div className="cb-dim cb-offset-x">
                <span>X {fmt(active.x)}</span>
              </div>
            )}
            {active.kind !== 'top' && active.kind !== 'bottom' && (
              <div className="cb-dim cb-offset-y">
                <span>Y {fmt(active.y)}</span>
              </div>
            )}
          </div>
        )}
        {holes.map(({ issue, ...h }, i) => {
          const label = 'Отверстие ' + (i + 1) + ' · Ø' + fmt(h.diameter)
          return (
            <button
              type="button"
              key={h.key}
              className={
                'cb-bore cb-kind-' +
                h.kind +
                (issue?.level === 'error' ? ' cb-problem' : issue ? ' cb-attention' : '') +
                (active?.key === h.key ? ' cb-selected' : '')
              }
              style={
                {
                  '--cb-x': h.x,
                  '--cb-y': h.y,
                  '--cb-diameter': h.diameter,
                } as CSSProperties
              }
              onClick={() => selectHole(h.key)}
              title={issue ? label + ' · ' + issueText(issue) : label}
              aria-pressed={active?.key === h.key}
              aria-description={issue && issueText(issue)}
              aria-label={'Изменить отверстие ' + (i + 1)}
            >
              <span />
              {(step === 'holes' || issue?.level === 'error') && <b aria-hidden="true">{i + 1}</b>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
