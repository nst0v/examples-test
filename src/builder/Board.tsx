import {
  type CSSProperties,
  useLayoutEffect,
  useState,
  useMemo,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import './board.css'
import './boardMotion.css'
import type { Concern, Cut, Hole, Side } from './types'
import { sides } from './types'
import { sampleFor } from './decorPalette'
import { canBand, edgeMm, finished } from './limits'
import { fmt, sideTitle, samples, face, type Step } from './base'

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
    base = 128
  // The grain follows the long axis. Both finishes use the same local,
  // deterministic sample, without requesting textures when a decor changes.
  const noise = Array.from({ length: 4200 }, () => rnd() - 0.5)
  function sample(n: number) {
    const k = Math.floor(n)
    return noise[k] + (noise[k + 1] - noise[k]) * (n - k)
  }
  for (let x = 0; x < w; x++) {
    const bend = 5 * Math.sin(x / 390) + Math.cos(x / 91) * 0.8
    for (let y = 0; y < h; y++) {
      const row = y + 32 + bend + 4 * Math.sin(x / 235 + y / 71) + 1.6 * Math.sin(x / 156 - y / 51)
      const u = row + 0.6 * Math.sin(x / 93 + y / 11) + 0.3 * sample(x / 34 + y / 8)
      const growth = (u - 246) ** 2 + (x - 340) ** 2 * 0.009
      const ring = Math.sqrt(growth) * 0.051
      const lines = Math.sin(0.13 * u + 2.2 * sample(u / 42))
      const fibres = sample(u * 3.5) * 17 + sample(u * 0.68) * 8 + sample(u * 0.04) * 9
      const pores = rnd() * 6 + sample(u * 1.1 + x / 42) ** 2 * -36
      const f =
        fibres +
        pores +
        lines * 3 +
        ((dark ? 1.3 : 1) * (sample(ring) * 20 - 10 * Math.cos(ring * 5 + sample(ring)) ** 16)) /
          (1 + growth / 19000)
      const o = (y * w + x) * 4
      for (let i = 0; i < 3; i++) pix.data[o + i] = base + f
      pix.data[o + 3] = 255
    }
  }
  g.putImageData(pix, 0, 0)
  const url = c.toDataURL('image/jpeg', 0.91)
  tiles.set(key, url)
  return url
}
type Point = { x: number; y: number }
type Centre = Point & { radius: number }

// Only move the captions when several centres project close together. The
// underlying holes and their coordinates always stay exactly where entered.
function labelOffsets(points: Centre[], width: number, height: number, selected: number) {
  const labels: Point[] = []
  const centre = points[selected]
  return points.map((point, index) => {
    const gap = Math.max(22, point.radius + 18)
    const inward = point.x < (points.length > 12 ? width - gap - 12 : width / 2) ? 1 : -1
    const down = point.y < height / 2 ? 1 : -1
    const overflow = point.y - height
    const nearest = points.reduce(
      (distance, p) =>
        p === point ? distance : Math.min(distance, Math.hypot(p.x - point.x, p.y - point.y)),
      44,
    )
    let best = { x: inward * gap, y: 0 }
    let lowest = Infinity
    for (const distance of [gap, gap + 14, gap + 26]) {
      for (const [dx, dy] of [
        [inward, overflow > 20 ? -Math.min(1, overflow / (2 * distance)) : 0],
        [0, down],
        [inward, down],
        [inward, -down],
        [0, -down],
        [-inward, 0],
        [-inward, down],
        [-inward, -down],
      ]) {
        const x = point.x + distance * dx
        const y = point.y + distance * dy
        let score = x < 10 || y < 10 || x > width - 10 || y > Math.max(height, point.y) - 10 ? 2 : 0
        if (
          centre &&
          centre !== point &&
          ((Math.abs(y - centre.y) < 11 && x < centre.x) || (Math.abs(x - centre.x) < 11 && y < centre.y))
        )
          score += 1
        if (points.some((p) => Math.abs(x - p.x) < p.radius + 12 && Math.abs(y - p.y) < p.radius + 12))
          score += 12
        if (labels.some((p) => Math.abs(x - p.x) < (index >= 99 ? 28 : 21) && Math.abs(y - p.y) < 19))
          score += 9
        if (score < lowest) {
          lowest = score
          best = { x: distance * dx, y: distance * dy }
        }
        if (!score) break
      }
      if (!lowest) break
    }
    // At high densities the list retains all numbers. Reveal obstructed ones
    // individually on focus, hover or selection instead of covering the bores.
    const compact =
      lowest >= (points.length > 12 ? 2 : 8) ||
      (points.length > 12 && Math.max(Math.abs(best.x), Math.abs(best.y)) > gap)
    if (compact) best = { x: inward * gap, y: 0 }
    else labels.push({ x: point.x + best.x, y: point.y + best.y })
    return { ...best, compact, hit: Math.max(8, nearest) }
  })
}

// Fit horizontal band captions between drill marks and their indices.
// Where even one caption will not fit, the same value remains in the side picker.
function bandCaptions(
  width: number,
  height: number,
  points: Centre[],
  offsets: ReturnType<typeof labelOffsets>,
  edges: Cut['edges'],
  active: Side,
  step: Step,
) {
  const positions = new Map<Side, string>()
  if (!width || !height || step === 'holes') return positions
  const occupied = points.flatMap(({ x, y, radius }, i) => {
    const r = radius + 5
    const index = offsets[i]
    const boxes = [{ x, y, w: r, h: r }]
    if (!index.compact) boxes.push({ x: x + index.x, y: y + index.y, w: 12, h: 10 })
    return boxes
  })
  const compact = width < 100 || height < 56
  for (const s of step === 'edge' && compact ? [active] : sides) {
    if (!edges[s]) continue
    const vertical = s === 'left' || s === 'right'
    const length = vertical ? height : width
    const w = step === 'size' && width > 150 ? 70 : 31
    const h = 14
    // The box includes the border. Lateral captions stay within 16px
    // of the board on the outside, leaving space for the dimensions.
    const inset = w - 16
    const limit = Math.max(0, length / 2 - (vertical ? h : w) - 6)
    // Search outwards from the midpoint on both sides.
    for (let i = 0; i <= 2 * Math.floor(limit / 8); i++) {
      const mid = length / 2 + Math.ceil(i / 2) * (i % 2 ? 8 : -8)
      const x = vertical ? (s === 'left' ? inset : width - inset) : mid
      const y = vertical ? mid : s === 'top' ? 0 : height
      if (occupied.some((p) => Math.abs(x - p.x) < w + p.w + 4 && Math.abs(y - p.y) < h + p.h + 4)) continue
      positions.set(s, (100 * mid) / length + '%')
      if (step === 'edge') occupied.push({ x, y, w, h })
      break
    }
  }
  return positions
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
  const width = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const { b, c } = finished(p),
    sample = sampleFor(p.decor)
  const finish = sample
    ? sample.group === 'Дерево'
      ? sample.dark
        ? 'walnut'
        : 'oak'
      : sample.dark
        ? 'coal'
        : 'chalk'
    : samples(p.decor)
  const surface = useMemo(
    () => (finish === 'walnut' || finish === 'oak' ? veneer(finish === 'walnut') : undefined),
    [finish],
  )
  const nonempty = p.b > 0 && p.c > 0 && b > 0 && c > 0
  useLayoutEffect(() => {
    if (!canvas.current) return
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect))
    observer.observe(canvas.current)
    return () => observer.disconnect()
  }, [nonempty])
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
  const centres = p.holes.map((h) => ({
    x: h.kind === 'right' ? b : h.kind === 'left' ? 0 : h.x,
    y: h.kind === 'bottom' ? c : h.kind === 'top' ? 0 : h.y,
  }))
  const farX = Math.max(0, ...p.holes.map((h) => (h.kind === 'left' || h.kind === 'right' ? 0 : h.x)))
  const farY = Math.max(0, ...p.holes.map((h) => (h.kind === 'top' || h.kind === 'bottom' ? 0 : h.y)))
  const scale = Math.min(size.width / Math.max(b, farX), size.height / Math.max(c, farY))
  const points = centres.map(({ x, y }, i) => ({
    x: x * scale,
    y: y * scale,
    radius: Math.min(41, (p.holes[i].diameter * scale) / 2),
  }))
  const offsets = labelOffsets(
    points,
    Math.max(b, farX) * scale,
    c * scale,
    p.holes.findIndex((h) => h.key === selected),
  )
  const captions = bandCaptions(b * scale, c * scale, points, offsets, p.edges, side, step)
  const extent = {
    '--cb-b': b,
    '--cb-c': c,
    '--cb-far-x': farX,
    '--cb-far-y': farY,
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
    <div ref={canvas} className="cb-canvas" data-step={step}>
      <div className="cb-box" data-placing={placement || undefined} data-sample={finish} style={extent}>
        <div
          className={'cb-board cb-' + finish + (placement ? ' cb-place' : '')}
          style={{
            backgroundImage: surface ? 'url(' + surface + ')' : undefined,
            backgroundColor: sample?.rgb,
            backgroundBlendMode: surface ? 'overlay' : undefined,
          }}
          ref={width}
          onPointerUp={place}
        >
          <div className="cb-width cb-measure">
            <i />
            <span>{fmt(b)}</span>
            <i />
          </div>
          <div className="cb-height cb-measure">
            <i />
            <span>{fmt(c)}</span>
            <i />
          </div>
          {sides.map((s) => {
            const active = step === 'edge' && side === s
            const code = p.edges[s]
            const invalid = !canBand(p, s, code)
            const value = code ? fmt(edgeMm(code)) + ' мм' : 'Без кромки'
            const label = sideTitle[s] + ' · ' + value
            const at = captions.get(s)
            return (
              <button
                type="button"
                aria-label={label}
                title={code ? label : undefined}
                aria-pressed={active}
                aria-invalid={invalid || undefined}
                data-edge={code}
                key={s}
                onPointerUp={(e) => e.stopPropagation()}
                className={
                  'cb-side cb-' + s + (active ? ' cb-hot' : '') + (step === 'holes' ? ' cb-lock' : '')
                }
                disabled={step === 'holes'}
                onClick={() => selectEdge(s)}
              >
                <span />
                {at && (
                  <em style={s === 'left' || s === 'right' ? { top: at } : { left: at }}>
                    {step === 'size' && b * scale > 150 ? label : value}
                  </em>
                )}
              </button>
            )
          })}
          {(finish === 'oak' || finish === 'walnut') &&
          step !== 'holes' &&
          !p.holes.some(
            (h) => h.kind === 'face' && Math.abs(h.x / b - 0.5) < 0.2 && Math.abs(h.y / c - 0.5) < 0.13,
          ) ? (
            <span className="cb-direction">
              <svg width="84" height="12" aria-hidden="true">
                <path d="M1 6H82M76 1L82 6L76 11" fill="none" stroke="currentColor" strokeWidth="1.25" />
              </svg>
              Вдоль текстуры
            </span>
          ) : null}
        </div>
        <div className="cb-overflow" aria-hidden="true" />
        {p.holes.map((h, i) => {
          const { x, y } = centres[i]
          const concerns = alerts.filter((a) => a.hole === h.key)
          const issue = concerns.find((a) => a.level === 'error') ?? concerns[0]
          const active = step === 'holes' && selected === h.key
          const xLabel = active && h.kind !== 'left' && h.kind !== 'right' ? 'X ' + fmt(x) : ''
          const yLabel = active && h.kind !== 'top' && h.kind !== 'bottom' ? 'Y ' + fmt(y) : ''
          const label = ['Изменить отверстие', i + 1, xLabel, yLabel].filter(Boolean).join(' ')
          const reason = issue ? ' · ' + issue.title : ''
          return (
            <button
              type="button"
              key={h.key}
              data-compact={offsets[i].compact || undefined}
              className={
                'cb-bore cb-kind-' +
                h.kind +
                (issue?.level === 'error' ? ' cb-problem' : issue ? ' cb-attention' : '') +
                (active ? ' cb-selected' : '')
              }
              style={
                {
                  '--cb-x': Math.max(0, x),
                  '--cb-y': Math.max(0, y),
                  '--cb-diameter': h.diameter,
                  '--cb-hit': offsets[i].hit + 'px',
                  '--cb-label-x': offsets[i].x + 'px',
                  '--cb-label-y': offsets[i].y + 'px',
                } as CSSProperties
              }
              onClick={() => selectHole(h.key)}
              title={'Отверстие ' + (i + 1) + ' · Ø' + fmt(h.diameter) + reason}
              aria-pressed={active}
              aria-label={label + reason}
            >
              <span className="cb-bit" />
              <b className="cb-index">{i + 1}</b>
              {xLabel && (
                <span className="cb-offset-x cb-offset">
                  <span className="cb-arrows" aria-hidden="true" />
                  <i> {xLabel}</i>
                </span>
              )}
              {yLabel && (
                <span className="cb-offset-y cb-offset">
                  <span className="cb-arrows" aria-hidden="true" />
                  <i> {yLabel}</i>
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
