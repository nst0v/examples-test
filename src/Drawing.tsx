import { useLayoutEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { Part, Sketch, Side } from './model'
import './drawing.css'

type Props = { part: Part; sketch: Sketch }
const sides = { top: 'сверху', bottom: 'снизу', left: 'слева', right: 'справа' }

export function Drawing(props: Props) {
  return <Sheet key={props.sketch.partId} {...props} />
}

function Sheet({ part, sketch }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const [width, setWidth] = useState(0)
  const [zoom, setZoom] = useState(1)

  useLayoutEffect(() => {
    const node = panel.current!
    const observer = new ResizeObserver(() => setWidth(node.clientWidth))
    observer.observe(node)
    setWidth(node.clientWidth)
    return () => observer.disconnect()
  }, [])

  const d = sketch.drawing
  const { faceHoleXs: xs, faceHoleYs: ys, markedDEdges: edges } = d
  const compact = width < 600
  const left = edges.includes('left') ? 96 : 80
  const right = compact ? 56 : 212
  // Scale geometry in millimetres. Keep lettering and dimension offsets legible at any zoom.
  const scale = Math.min((Math.max(266, width) - left - right) / d.x, 300 / d.y) * zoom
  const w = d.x * scale
  const h = d.y * scale
  const r = (d.faceDiameter * scale) / 2
  const chain = d.chainY.map((_, i) => d.chainY.slice(0, i).reduce((a, b) => a + b, 0) * scale)
  const [first, last] = [xs[0], xs[xs.length - 1]]
  const narrowSpan = chain.length === 3 && chain[2] - chain[1] < 34
  const chainLeft = narrowSpan ? 17 : left - 51
  const edgeLabel: Record<Side, [number, number]> = {
    top: [w / 2, -13],
    bottom: [w / 2, h + 24],
    left: [-16, h / 2 + 5],
    right: [w + 16, h / 2 + 5],
  }
  const drills = [
    {
      x: last * scale,
      y: ys[0] * scale,
      lift: -20,
      kind: 'Пласть',
      count: xs.length * ys.length,
      diameter: d.faceDiameter,
      depth: d.faceDepth,
    },
    ...d.endDrills.map((drill) => ({
      x: w - (drill.depth * scale) / 3,
      y: drill.ys[drill.ys.length - 1] * scale,
      lift: drill.ys.length > 1 ? 20 : 0,
      kind: 'Торец',
      count: drill.ys.length * drill.sides.length,
      diameter: drill.diameter,
      depth: drill.depth,
    })),
  ]
    .sort((a, b) => a.y - b.y)
    .map((drill, i) => ({
      ...drill,
      index: 'АБВ'[i],
      label: `${drill.count} отв. Ø${drill.diameter} × ${drill.depth}`,
    }))

  return (
    <section className="drawing-sheet" aria-label="Чистовой вид по эскизу">
      <div className="drawing-heading">
        <div className="drawing-title">
          <strong>Деталь № {part.id}</strong>
          <span>{part.qty == null ? 'Количество не указано' : `${part.qty} шт. по бланку`}</span>
        </div>
        <span className="drawing-stamp">Для проверки</span>
        <div className="drawing-tools" role="group" aria-label="Масштаб эскиза">
          <button
            type="button"
            aria-label="Уменьшить эскиз"
            disabled={zoom === 1}
            onClick={() => setZoom(zoom - 0.5)}
          >
            <Minus size={17} />
          </button>
          <button
            type="button"
            aria-label={zoom * 100 + '% · Сбросить масштаб эскиза'}
            title="Вписать эскиз"
            onClick={() => setZoom(1)}
            disabled={zoom === 1}
          >
            {zoom * 100}%
          </button>
          <button
            type="button"
            aria-label="Увеличить эскиз"
            disabled={zoom === 4}
            onClick={() => setZoom(zoom + 0.5)}
          >
            <Plus size={17} />
          </button>
        </div>
      </div>

      <div
        ref={panel}
        className="drawing-scroll"
        role="region"
        aria-label="Эскиз с размерами"
        tabIndex={zoom > 1 || width < 266 ? 0 : undefined}
        onPointerDown={(event) => {
          const node = event.currentTarget
          if (event.pointerType !== 'mouse' || event.button || node.tabIndex !== 0) return
          node.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX + node.scrollLeft, y: event.clientY + node.scrollTop }
        }}
        onPointerMove={(event) => {
          if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.scrollTo(drag.current.x - event.clientX, drag.current.y - event.clientY)
          }
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        <svg
          width={Math.ceil(w + left + right)}
          height={Math.ceil(h + 140)}
          role="img"
          aria-label={
            `Деталь № ${part.id}, ${d.x} × ${d.y} мм. Кромка D ${edges.map((s) => sides[s]).join(', ')}. ` +
            `Цепочка по вертикали ${d.chainY.join(' + ')} мм. Центры от краёв слева и справа ${first} и ${d.x - last} мм. ` +
            drills.map((hole) => `${hole.kind}, ${hole.label}`).join('. ')
          }
        >
          <g transform={`translate(${left},72)`} stroke="#111" strokeWidth="1" fill="none">
            <rect width={w} height={h} strokeWidth={r < 1.5 ? 1.5 : 2} />
            {edges.map((edge) => (
              <text key={edge} x={edgeLabel[edge][0]} y={edgeLabel[edge][1]}>
                {'D'}
              </text>
            ))}

            {d.endDrills.map((drill) =>
              drill.sides.map((side) =>
                drill.ys.map((y) => (
                  <rect
                    key={side + y}
                    x={side === 'left' ? 0 : w - drill.depth * scale}
                    y={(y - drill.diameter / 2) * scale}
                    width={drill.depth * scale}
                    height={drill.diameter * scale}
                    strokeDasharray="4 2"
                  />
                )),
              ),
            )}
            {xs.map((x) =>
              ys.map((y) => (
                <g key={x + '-' + y} transform={`translate(${x * scale},${y * scale})`}>
                  <circle r={r} fill="white" strokeWidth={Math.min(1.7, r)} />
                  <path d={`M${-r - 4} 0H${r + 4} M0 ${-r - 4}V${r + 4}`} strokeWidth=".8" />
                </g>
              )),
            )}

            <g strokeWidth=".9">
              {/* Overall dimensions and extensions */}
              <path d={`M0 -4V-49 M${w} -4V-49 M-5 -43H${w + 5} M-3 -40l6 -6 M${w - 3} -40l6 -6`} />
              <text x={w / 2} y="-50">
                {d.x}
              </text>
              <path
                d={`M-4 0H${-left + 21} M-4 ${h}H${-left + 21} M${-left + 27} -5V${h + 5}
              M${-left + 24} 3l6 -6 M${-left + 24} ${h + 3}l6 -6`}
              />
              <text transform={`translate(${-left + 20},${h / 2}) rotate(-90)`}>{d.y}</text>

              {/* For short spans, place the value beyond the end of the chain. */}
              <path d={`M${-chainLeft} -8V${h + 8}`} />
              {[...chain, h].map((y, i) => (
                <g key={i}>
                  <path d={`M${-chainLeft - 3} ${y + 3}l6 -6`} />
                  {i > 0 && i < chain.length && <path d={`M${-chainLeft} ${y}H${first * scale - r - 3}`} />}
                  {narrowSpan && i === 2 ? (
                    <text x="-35" y={(chain[1] + y) / 2 + 5}>
                      {d.chainY[1]}
                    </text>
                  ) : (
                    i > 0 && (
                      <text
                        transform={`translate(${-chainLeft - 6},
                ${
                  y - chain[i - 1] < 25 && (i === 1 || i === chain.length)
                    ? i === 1
                      ? -15
                      : h + 15
                    : (chain[i - 1] + y) / 2
                }) rotate(-90)`}
                      >
                        {d.chainY[i - 1]}
                      </text>
                    )
                  )}
                </g>
              ))}

              {[
                [0, first],
                [w, d.x - last],
              ].map(([x, offset]) => {
                const length = offset * scale
                return (
                  <g key={x} transform={`translate(${x},${h})`}>
                    <g transform={`scale(${x === 0 ? 1 : -1},1)`}>
                      <path
                        d={`M0 4V48 M${length} ${(ys[ys.length - 1] - d.y) * scale + r + 3}V48
                    M-7 42H${length + 28} M-3 45l6 -6 M${length - 3} 45l6 -6`}
                      />
                    </g>
                    <text x={(x === 0 ? 1 : -1) * (length + 14)} y="35">
                      {offset}
                    </text>
                  </g>
                )
              })}
            </g>

            {drills.map(({ x, y, lift, kind, index, label }) => (
              <g key={index} transform={`translate(${w},${y + lift})`}>
                <path d={`M${x - w} ${-lift}L${compact ? 21 : 47} 0H${compact ? 33 : 198}`} />
                {compact ? (
                  <>
                    <circle cx="34" cy="0" r="11" fill="white" />
                    <text x="34" y="5">
                      {index}
                    </text>
                  </>
                ) : (
                  <>
                    <text x="122" y="-6">
                      {label}
                    </text>
                    <text x="122" y="18">
                      {kind}
                    </text>
                  </>
                )}
              </g>
            ))}
          </g>
        </svg>
      </div>
      {compact && (
        <div className="drawing-legend">
          {drills.map(({ kind, label, index }) => (
            <div key={index}>
              <b>{index}</b>
              <span>{kind}</span>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
      <div className="drawing-caption">Вид на отверстия по фото · Размеры в мм · D — кромка 0,8 мм</div>
    </section>
  )
}
