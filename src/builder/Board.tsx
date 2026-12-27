import { type CSSProperties, useState, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import './boardMotion.css'
import type { Concern, Cut, Hole, Side } from './types'
import { sides } from './types'
import { finished } from './rules'
import { fmt, sideTitle, edgeTitle, samples, face, type Step } from './base'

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
    base = dark ? [146, 100, 68] : [222, 192, 153]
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
      for (let i = 0; i < 3; i++) pix.data[o + i] = base[i] + f
      pix.data[o + 3] = 255
    }
  }
  g.putImageData(pix, 0, 0)
  for (let i = 0; i < 7200; i++) {
    const x = rnd() * w,
      y = rnd() * h,
      l = rnd() ** 4 * 85 + 2
    g.strokeStyle = i % 4 ? 'rgba(75,35,6,' + rnd() * 0.18 + ')' : 'rgba(255,251,211,.23)'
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
interface Props {
  p: Cut
  step: Step
  side: Side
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
  selectEdge,
  selectHole,
  selected,
  alerts,
  createHole,
  allowNew,
}: Props) {
  const [hover, setHover] = useState<Side | null>(null)
  const width = useRef<HTMLDivElement>(null)
  const { b, c } = finished(p),
    finish = samples(p.decor)
  const surface = useMemo(
    () => (finish === 'walnut' || finish === 'oak' ? veneer(finish === 'walnut') : undefined),
    [finish],
  )
  const nonempty = p.b > 0 && p.c > 0 && b > 0 && c > 0
  if (!nonempty)
    return (
      <div className="cb-empty">
        <div className="cb-ghost">
          <span />
        </div>
        Укажите размеры распила
      </div>
    )
  // Keep the true dimensions in the order. The board alone interpolates in mm.
  const extent = {
    '--cb-b': b,
    '--cb-c': c,
    '--cb-far-x': Math.max(0, ...p.holes.map((h) => (h.kind === 'left' || h.kind === 'right' ? 0 : h.x))),
    '--cb-far-y': Math.max(0, ...p.holes.map((h) => (h.kind === 'top' || h.kind === 'bottom' ? 0 : h.y))),
  } as CSSProperties
  const placement = step === 'holes' && allowNew
  function place(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !placement || !width.current) return
    const rc = width.current.getBoundingClientRect()
    const x = Math.round(((e.clientX - rc.left) * b) / rc.width),
      y = Math.round(((e.clientY - rc.top) * c) / rc.height)
    if (x >= 0 && y >= 0 && x <= b && y <= c) createHole(face(x, y))
  }
  return (
    <div className="cb-canvas">
      <div className="cb-box" data-placing={placement || undefined} style={extent}>
        <div
          className={'cb-board cb-' + finish + (placement ? ' cb-place' : '')}
          style={{
            backgroundImage: surface ? 'url(' + surface + ')' : undefined,
          }}
          ref={width}
          onPointerUp={place}
        >
          <div className="cb-width">
            <span>{fmt(b)}</span>
          </div>
          <div className="cb-height">
            <span>{fmt(c)}</span>
          </div>
          {sides.map((s) => (
            <button
              type="button"
              aria-label={sideTitle[s] + ' · ' + edgeTitle[p.edges[s]]}
              key={s}
              onPointerUp={(e) => e.stopPropagation()}
              className={
                'cb-side cb-' +
                s +
                ' edge' +
                p.edges[s] +
                ((step === 'edge' && side === s) || hover === s ? ' cb-hot' : '') +
                (step === 'holes' ? ' cb-lock' : '')
              }
              disabled={step === 'holes'}
              onClick={() => selectEdge(s)}
              onMouseEnter={() => setHover(s)}
              onMouseLeave={() => setHover(null)}
            >
              <span />
              {((step === 'edge' && side === s) || hover === s) && <em>{sideTitle[s]}</em>}
            </button>
          ))}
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
        {p.holes.map((h, i) => {
          const cx = h.kind === 'right' ? b : h.kind === 'left' ? 0 : h.x,
            cy = h.kind === 'bottom' ? c : h.kind === 'top' ? 0 : h.y
          const issue = alerts.find((a) => a.hole === h.key)
          return (
            <button
              type="button"
              key={h.key}
              className={
                'cb-bore cb-kind-' +
                h.kind +
                (issue?.level === 'error' ? ' cb-problem' : issue ? ' cb-attention' : '') +
                (step === 'holes' && selected === h.key ? ' cb-selected' : '')
              }
              style={
                {
                  '--cb-x': Math.max(0, cx),
                  '--cb-y': Math.max(0, cy),
                  '--cb-diameter': h.diameter,
                } as CSSProperties
              }
              onClick={() => selectHole(h.key)}
              title={'Отверстие ' + (i + 1) + ' · Ø' + fmt(h.diameter)}
              aria-label={'Изменить отверстие ' + (i + 1)}
            >
              <span />
            </button>
          )
        })}
      </div>
    </div>
  )
}
