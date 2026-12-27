import { useId, useLayoutEffect, useRef, useState } from 'react'
import { mm, number } from './calculations'
import type { Comparison } from './geometry'

export function Diagram({
  model: m,
  photo,
  trial,
  uncertain,
}: {
  model: Comparison
  photo: () => void
  trial: boolean
  uncertain: boolean
}) {
  const [width, setWidth] = useState(560)
  const [compact, setCompact] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const id = useId().replaceAll(':', '')
  useLayoutEffect(() => {
    const el = root.current!
    const landscape = window.matchMedia('(min-width: 568px) and (max-height: 520px)')
    const resize = () => setCompact(landscape.matches)
    resize()
    landscape.addEventListener('change', resize)
    const observer = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 64) setWidth(Math.floor(e.contentRect.width))
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      landscape.removeEventListener('change', resize)
    }
  }, [])
  const small = width < 460
  const pad = small ? 20 : 36
  const scale = (width - pad * 2) / Math.max(m.target, m.ready, 1)
  const x = (v: number) => pad + scale * v
  const left = x(0),
    target = x(m.target),
    edge = x(Math.max(0, m.ready)),
    last = x(m.last)
  const conflict = m.outside > 0
  const short = m.diff > 0 && !m.matches
  const points = [0, ...m.points, m.target]
  const bar = compact ? 33 : small ? 42 : 46
  const top = compact ? 45 : 56,
    bottom = top + bar + (compact ? 29 : small ? 45 : 52)
  const end = bottom + bar
  const height = end + (compact ? 58 : small ? 68 : 74)
  const dimColor = '#4b5959'
  const brick = uncertain ? 'var(--ask)' : 'var(--error)'
  // Labels sit between the projected drill centres. A third centre splits the
  // usable interval in two, so centring blindly in the band would cover it.
  function freeSpace(end: number, need: number) {
    const marks = [left, ...m.points.map(x).filter((t) => t < end), end]
    let length = 0,
      center = 0
    for (let i = 1; i < marks.length; i++) {
      const gap = marks[i] - marks[i - 1]
      if (gap > length) {
        length = gap
        center = (marks[i] + marks[i - 1]) / 2
      }
    }
    return length >= need ? center : null
  }
  const upper = freeSpace(target, small ? 133 : 154),
    lower = freeSpace(edge, small ? 152 : 216)
  const showAxis = conflict && upper && lower
  const thinStrokes = small ? 1 : 1.15
  const segment = (a: number, b: number, y: number, color: string) => {
    const arrow = Math.min(6, (b - a) * 0.22)
    return (
      <g stroke={color} fill={color} strokeWidth={1}>
        <path d={`M${a} ${y}H${b}`} />
        <path d={`M${a} ${y}l${arrow} -2v4zM${b} ${y}l-${arrow} -2v4z`} />
      </g>
    )
  }
  const stacked = !upper && !lower
  const linkStyle = {
    left: upper ?? width / 2,
    top: stacked ? 21 : upper ? top + bar / 2 : top + bar + (bottom - top - bar) / 2,
  }
  const note = conflict
    ? `Ось за краем на ${mm(m.outside)}`
    : m.matches
      ? 'Размер совпадает после округления'
      : m.diff > 0
        ? `Не хватает ${mm(m.diff)}`
        : `Больше на ${mm(-m.diff)}`
  return (
    <div ref={root} className="diagram" style={{ minHeight: height, paddingTop: stacked ? 38 : 0 }}>
      <svg
        role="img"
        aria-label={`По эскизу ${mm(m.target)}. Оси от общей базы в мм — ${m.points.map((p) => number(p)).join(', ')}. С кромкой ${mm(m.ready)}. ${note}.`}
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        textAnchor="middle"
      >
        <defs>
          <pattern
            id={id + 'hatch'}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(32)"
          >
            <rect width="8" height="8" fill="#fff5f1" />
            <line x1="0" x2="0" y2="8" stroke="#dc8973" strokeWidth="1.7" />
          </pattern>
          <pattern id={id + 'dots'} width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="8" cy="8" r=".75" fill="#d4dcd8" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill={`url(#${id}dots)`} />
        <g strokeWidth={thinStrokes}>
          <rect x={left} y={top} width={target - left} height={bar} fill="#e1f1ef" stroke="#17675e" />
          <rect
            x={left}
            y={bottom}
            width={edge - left}
            height={bar}
            fill={trial && m.matches ? '#e1f1ef' : '#e9edec'}
            stroke={trial && m.matches ? '#17675e' : '#647270'}
          />
          {short && (
            <>
              <rect
                x={edge}
                y={bottom}
                width={target - edge}
                height={bar}
                fill={`url(#${id}hatch)`}
                stroke={brick}
                strokeDasharray="4 3"
              />
              <path stroke={brick} strokeWidth={2} d={`M${edge} ${bottom - 3}V${end + 3}`} />
            </>
          )}
          <path stroke="#6b7976" d={`M${left} 28V${end + 16} M${target} 28V${top} `} />
          <path stroke="#87948e" strokeDasharray="3 4" d={`M${target} ${top + bar}V${bottom}`} />
        </g>
        {points.slice(1).map((v, i) => {
          const a = x(points[i]),
            b = x(v)
          const tight = b - a < 30
          const first = i === 0,
            final = i === points.length - 2
          const hideMiddle = b - a < 24 && !(first || final)
          return hideMiddle ? null : (
            <g key={i}>
              {!tight && segment(a, b, 35, dimColor)}
              {tight && <path d={`M${a} 35H${b}`} stroke={dimColor} />}
              <text
                x={(a + b) / 2}
                y={25}
                fontSize={small ? 13 : 14}
                fontWeight={first || final ? 500 : 650}
                fill="#303c3a"
              >
                {number(v - points[i])}
                {!(first || final) && !small ? ' мм' : ''}
              </text>
            </g>
          )
        })}
        {m.points.map((p, i) => {
          const a = x(p)
          const beyond = p > m.ready
          return (
            <g key={i}>
              <path stroke="#586b68" d={`M${a} 28V${top}`} />
              <path
                stroke={beyond ? '#b64932' : '#627b76'}
                strokeDasharray="6 3 1 3"
                d={`M${a} ${top - 6}V${end + 9}`}
              />
              {[top, bottom].map((y, row) => {
                const cy = y + bar / 2
                const bad = !!row && beyond
                const r = Math.min(
                  small ? 5.4 : 7,
                  Math.max(2.5, (a - left) * 0.62),
                  Math.max(2.5, (target - a) * 0.62),
                )
                const line = bad ? brick : row ? '#495957' : '#155e55'
                return (
                  <g key={row} stroke={line}>
                    <circle cx={a} cy={cy} r={r} fill="white" strokeWidth={bad ? 2.3 : 1.65} />
                    <path
                      d={`M${a - r - 4} ${cy}h${r * 2 + 8}M${a} ${cy - r - 4}v${r * 2 + 8}`}
                      strokeWidth={bad ? 1.45 : 1.1}
                    />
                  </g>
                )
              })}
            </g>
          )
        })}
        <g fontSize={small ? 13 : 15} fill="#344240">
          {lower && (
            <text x={lower} y={bottom + bar / 2 + 5}>
              {trial ? 'Вариант' : small ? 'Бланк' : 'Бланк с кромкой'}
              <tspan fontWeight="680" dx="8">
                {mm(m.ready)}
              </tspan>
            </text>
          )}
          {!lower && (
            <text
              x={width / 2}
              y={bottom - (compact ? 10 : 16)}
              stroke="#fbfcfa"
              strokeWidth="6"
              paintOrder="stroke"
            >
              {trial ? 'Вариант' : 'С кромкой'} · {mm(m.ready)}
            </text>
          )}
        </g>
        {showAxis && (
          <g>
            {segment(left, last, top + bar + (bottom - top - bar) / 2, dimColor)}
            <text
              x={(left + last) / 2}
              y={top + bar + (bottom - top - bar) / 2 + 4.5}
              fontSize={small ? 12.5 : 13}
              fontWeight="530"
              stroke="#fbfcfa"
              strokeWidth="9"
              strokeLinejoin="round"
              paintOrder="stroke"
              fill={dimColor}
            >
              {mm(m.last)} до оси
            </text>
          </g>
        )}
        {conflict && (
          <>
            <path d={`M${edge} ${end + 3}v23M${last} ${end + 3}v23`} stroke={brick} strokeWidth={1} />
            {segment(edge, last, end + 19, brick)}
            <text
              x={target}
              textAnchor="end"
              y={end + 47}
              fontSize={small ? 13 : 14}
              fontWeight="620"
              fill={brick}
            >
              {note}
            </text>
          </>
        )}
        {!conflict && (
          <>
            <path stroke="#667773" d={`M${edge} ${end}v28M${left} ${end}v28`} />
            {segment(left, edge, end + 20, dimColor)}
            <text
              x={width / 2}
              y={end + 48}
              fontSize={small ? 13 : 14}
              fontWeight="600"
              fill={m.matches ? 'var(--accent)' : brick}
            >
              {note}
            </text>
          </>
        )}
        {conflict && edge - left > 52 && (
          <text textAnchor="start" x={left} y={end + 35} fontSize={13} fill="#566260">
            0
          </text>
        )}
      </svg>
      <button className={'diagram-link' + (upper ? '' : ' outside')} style={linkStyle} onClick={photo}>
        Эскиз{' '}
        <span>
          {mm(m.target)}
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="M3 13 13 3M4 3h9v9" />
          </svg>
        </span>
      </button>
    </div>
  )
}
