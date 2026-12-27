import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Expand,
  Focus,
  Minus,
  Plus,
  RotateCw,
  Scan,
} from 'lucide-react'
import type { Sketch } from './model'

// Centre and height of a useful fragment of each photograph, in image coordinates.
// The crop is purely visual. It is never used to derive millimetres.
const crops: Record<number, number[]> = {
  1: [0.71, 0.48, 0.42],
  2: [0.302, 0.615, 0.54],
  3: [0.4, 0.28, 0.42],
  4: [0.35, 0.657, 0.49],
  7: [0.195, 0.344, 0.43],
  8: [0.166, 0.382, 0.43],
  9: [0.59, 0.396, 0.44],
  10: [0.346, 0.6, 0.51],
}
// The supplied bounding boxes for 430 and 384 overlap on the paper.
// Inset the ink highlight while keeping the original bounds for centring.
function markBox({ rect: [x, y, w, h] }: Sketch['marks'][number], marks: Sketch['marks']) {
  const right = marks.find(({ rect: [a, b, , d] }) => a > x && a < x + w && b < y + h && b + d > y)
  return {
    left: x * 100 + '%',
    top: y * 100 + '%',
    width: (right ? right.rect[0] - x - 0.004 : w) * 100 + '%',
    height: h * 100 + '%',
  }
}
type Point = { x: number; y: number }
const origin = { x: 0, y: 0 }
const limit = (n: number, v: number) => Math.max(-v, Math.min(v, n))

export function Photo({ sketch, open }: { sketch: Sketch; open?: () => void }) {
  const [ratio, setRatio] = useState(0)
  const [error, setError] = useState(false)
  const [view, setView] = useState({ w: 0, h: 0 })
  const [rotation, rotate] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [full, setFull] = useState(false)
  const [pan, setPan] = useState(origin)
  const [show, setShow] = useState(true)
  const [focus, setFocus] = useState<number>()
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<Point | null>(null)
  const { w, h } = view
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) => setView({ w: e.contentRect.width, h: e.contentRect.height }))
    if (viewport.current) observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])
  const [cx, cy, ch] = crops[sketch.partId] ?? [0.5, 0.5, 1]
  const [mx, my, mw, mh] = focus != null ? sketch.marks[focus].rect : [0, 0, 0, 0]
  const sideways = rotation % 180 !== 0
  const natural = ratio || 1
  const fit = Math.min((sideways ? h : w) / natural, sideways ? w : h)
  const base = full
    ? fit
    : focus != null
      ? Math.min(h / (mh * 3.4), w / (mw * natural * 3.4))
      : Math.min((sideways ? w : h) / ch, (sideways ? h : w) / (ch * (open ? 0.82 : 0.7)))
  const height = Math.max(fit, base) * zoom
  const width = height * natural
  const x = full ? 0 : width * (0.5 - (focus != null ? mx + mw / 2 : cx))
  const y = full ? 0 : height * (0.5 - (focus != null ? my + mh / 2 : cy))
  const boundX = (sideways ? height : width) * 0.5
  const boundY = (sideways ? width : height) * 0.5
  const dx = limit([x, -y, -x, y][rotation / 90], Math.max(0, boundX - w / 2))
  const dy = limit([y, x, -y, -x][rotation / 90], Math.max(0, boundY - h / 2))
  const moveX = limit(dx + pan.x, boundX),
    moveY = limit(dy + pan.y, boundY)
  const move = (x: number, y: number) =>
    setPan({ x: limit(moveX + x, boundX) - dx, y: limit(moveY + y, boundY) - dy })
  const changeZoom = (scale: number) => {
    const next = Math.max(fit / Math.max(base, fit, 1), Math.min(6, zoom * scale))
    setPan({ x: (pan.x * next) / zoom, y: (pan.y * next) / zoom })
    setZoom(next)
  }
  function reset(original: boolean, index?: number) {
    setFull(original)
    setShow(!original)
    setFocus(index)
    setPan(origin)
    setZoom(1)
    rotate(0)
  }
  const pointer = (e: PointerEvent<HTMLDivElement>) => ({ x: e.clientX, y: e.clientY })
  const scene = (
    <div
      ref={viewport}
      className="photo-window"
      tabIndex={open ? undefined : 0}
      role={open ? undefined : 'group'}
      aria-label={open ? undefined : 'Снимок. Стрелки перемещают, плюс и минус меняют масштаб'}
      onPointerDown={(e) => {
        if (!open) {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = pointer(e)
        }
      }}
      onPointerMove={(e) => {
        if (drag.current) {
          move(e.clientX - drag.current.x, e.clientY - drag.current.y)
          drag.current = pointer(e)
        }
      }}
      onLostPointerCapture={() => (drag.current = null)}
      onKeyDown={(e) => {
        const keys: Record<string, () => void> = {
          ArrowLeft: () => move(54, 0),
          ArrowRight: () => move(-54, 0),
          ArrowUp: () => move(0, 54),
          ArrowDown: () => move(0, -54),
          '+': () => changeZoom(1.25),
          '=': () => changeZoom(1.25),
          '-': () => changeZoom(0.8),
        }
        if (!e.ctrlKey && !e.metaKey && keys[e.key]) {
          e.preventDefault()
          keys[e.key]()
        }
      }}
    >
      {error ? (
        <span className="no-photo">Не удалось открыть {sketch.file}</span>
      ) : (
        <div
          className="photo-plane"
          style={{
            width,
            height,
            left: w / 2 + moveX - width / 2,
            top: h / 2 + moveY - height / 2,
            transform: `rotate(${rotation}deg)`,
            visibility: ratio ? 'visible' : 'hidden',
          }}
        >
          <img
            src={'/media/' + sketch.file}
            draggable={false}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            onError={() => setError(true)}
            alt={'Рукописный эскиз детали № ' + sketch.partId}
          />
          {show &&
            sketch.marks.map((mark, i) => (
              <span
                key={mark.label}
                aria-label={mark.label}
                role="img"
                className={'photo-mark' + (focus === i ? ' focused' : '')}
                style={markBox(mark, sketch.marks)}
              />
            ))}
        </div>
      )}
    </div>
  )
  if (open)
    return (
      <button
        type="button"
        className="photo-preview"
        onClick={open}
        aria-label={'Открыть фрагмент ' + sketch.file}
      >
        {scene}
        <span className="filename">{sketch.file}</span>
        <span className="expand">
          <Expand size={18} />
        </span>
      </button>
    )
  return (
    <section className="viewer" aria-label="Фото эскиза">
      <div className="photo-tools">
        <strong>{sketch.file}</strong>
        <button className="btn quiet" onClick={() => reset(false)}>
          <Focus />
          Фрагмент
        </button>
        <button className="btn quiet" onClick={() => reset(true)}>
          <Scan />
          Весь снимок
        </button>
        <span className="spacer" />
        <button
          className="square"
          aria-label="Уменьшить фото"
          disabled={height <= fit + 0.01}
          onClick={() => changeZoom(0.8)}
        >
          <Minus />
        </button>
        <button
          className="square"
          aria-label="Увеличить фото"
          disabled={zoom >= 6}
          onClick={() => changeZoom(1.25)}
        >
          <Plus />
        </button>
        <button
          className="square"
          aria-label="Повернуть фото"
          onClick={() => {
            rotate((rotation + 90) % 360)
            setPan({ x: -pan.y, y: pan.x })
          }}
        >
          <RotateCw />
        </button>
        <button className="btn quiet" onClick={() => reset(false)}>
          Сбросить
        </button>
      </div>
      {scene}
      <div className="photo-tools bottom">
        <label>
          <input type="checkbox" checked={show} onChange={() => setShow(!show)} />
          Показать отметки
        </label>
        <span className="spacer" />
        <span className="subtle">Сдвиг</span>
        <button className="square" aria-label="Переместить влево" onClick={() => move(-60, 0)}>
          <ArrowLeft />
        </button>
        <button className="square" aria-label="Переместить вправо" onClick={() => move(60, 0)}>
          <ArrowRight />
        </button>
        <button className="square" aria-label="Переместить вверх" onClick={() => move(0, -60)}>
          <ArrowUp />
        </button>
        <button className="square" aria-label="Переместить вниз" onClick={() => move(0, 60)}>
          <ArrowDown />
        </button>
      </div>
      <div className="marks-row">
        {sketch.marks.map(({ label }, i) => (
          <button
            className="btn quiet"
            aria-pressed={i === focus && show}
            key={label}
            onClick={() => reset(false, i)}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
