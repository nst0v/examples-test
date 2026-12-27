import { useId, useState, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowRight } from 'lucide-react'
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
  const pattern = 'h' + useId().replace(/:/g, '')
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
  const maxX = Math.max(b, ...p.holes.map((h) => (h.kind === 'left' || h.kind === 'right' ? 0 : h.x)))
  const maxY = Math.max(c, ...p.holes.map((h) => (h.kind === 'top' || h.kind === 'bottom' ? 0 : h.y)))
  const ratio = maxX / maxY
  const sx = (100 * b) / maxX,
    sy = (100 * c) / maxY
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
      <div
        className="cb-box"
        style={{ width: 'min(100%, ' + ratio * 100 + 'cqh)', aspectRatio: String(ratio) }}
      >
        <div
          className={'cb-board cb-' + finish + (placement ? ' cb-place' : '')}
          style={{
            width: sx + '%',
            height: sy + '%',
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
        {(maxY > c || maxX > b) && (
          <svg className="cb-overflow" width="100%" height="100%" aria-hidden="true">
            <defs>
              <pattern
                id={pattern}
                patternUnits="userSpaceOnUse"
                width="9"
                height="9"
                patternTransform="rotate(35)"
              >
                <rect width="9" height="9" fill="#fff1eb" />
                <path stroke="#e8a496" d="M1 0V9" />
              </pattern>
            </defs>
            <rect x={sx + '%'} y="0" width={100 - sx + '%'} height="100%" fill={'url(#' + pattern + ')'} />
            <rect
              x="0"
              y={sy + '%'}
              width={sx + '%'}
              height={100 - sy + '%'}
              fill={'url(#' + pattern + ')'}
            />
            {sy < 100 && (
              <line x1="0" x2={sx + '%'} y1={sy + '%'} y2={sy + '%'} stroke="#b53a1a" strokeWidth="2" />
            )}
            {sx < 100 && (
              <line x1={sx + '%'} x2={sx + '%'} y1="0" y2={sy + '%'} stroke="#b53a1a" strokeWidth="2" />
            )}
          </svg>
        )}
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
              style={{
                left: (Math.max(0, cx) / maxX) * 100 + '%',
                top: (Math.max(0, cy) / maxY) * 100 + '%',
              }}
              onClick={() => selectHole(h.key)}
              title={'Отверстие ' + (i + 1) + ' · Ø' + fmt(h.diameter)}
              aria-label={'Изменить отверстие ' + (i + 1)}
            >
              <span style={{ width: 'clamp(7px, ' + (h.diameter / maxX) * 100 + 'cqw, 82px)' }} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
