import { finished, MAX_ID, MAX_QTY, stockLimits, validThickness, canBand } from './limits'
import { checkDrills, holeBounds } from './drills'
import { sides, type Concern, type Cut, type Hole } from './types'

// All drawing coordinates are millimetres on landscape A4, independent of the screen DPI.
const fmt = (n: number) => Number(n.toFixed(3)).toString().replace('.', ',')
const crowded = () => new Error('Размеры не умещаются на А4. Проверьте эскиз вручную.')
const invalid = () => new Error('Проверьте размеры и положение отверстий перед выгрузкой эскиза.')
const line = (x: number, y: number, a: number, b: number) => `<path d="M${x} ${y}L${a} ${b}"/>`
const label = (x: number, y: number, s: string, anchor = 'middle', size = 6.2) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" stroke="none" fill="black">${s}</text>`
const tick = (x: number, y: number) => line(x - 1.3, y + 1.3, x + 1.3, y - 1.3)
const vertical = (x: number, y: number, body: string) =>
  `<g transform="translate(${x} ${y}) rotate(-90)">${body}</g>`

// Draw the dimensions in one local coordinate system, rotated for the right edge.
// The last clearance is already established by the overall dimension.
function chain(entries: [number, number][], scale: number, run: number, flip: boolean, reverse: boolean) {
  // При фиксированной привязке от дальнего края ставим на чертеже
  // непосредственно этот размер, а не разность с округлённым габаритом.
  if (reverse) {
    entries = entries.map(([v, gap]) => [run / scale - v, gap])
    flip = !flip
  }
  const values = new Map<number, number>()
  for (const [offset, gap] of entries) values.set(offset, Math.min(values.get(offset) ?? Infinity, gap))
  const positions = [0, ...Array.from(values.keys()).sort((a, b) => a - b)]
  if (!entries.length) return ''
  const far = positions[positions.length - 1] * scale
  const p = (v: number) => (flip ? run - v * scale : v * scale)
  const elements = [line(p(0), 1, p(0), 16), tick(p(0), 14)]
  const intervals: { a: number; b: number; count: number; delta: number }[] = []
  for (let i = 1; i < positions.length; i++) {
    const a = positions[i - 1],
      b = positions[i],
      delta = b - a
    if (delta * scale < 0.7) throw crowded()
    const offset = p(b)
    elements.push(line(offset, -(values.get(b) ?? 0), offset, 16))
    const prev = intervals.at(-1)
    if (prev && Math.abs(prev.delta - delta) < 0.00001) {
      prev.count++
      prev.b = b
    } else intervals.push({ a, b, count: 1, delta })
  }
  let start = -3,
    end = far + 3
  const spans = intervals.map(({ a, b, count, delta }) => {
    const text = count > 1 ? `${count} × ${fmt(delta)}` : fmt(delta)
    return {
      start: a * scale,
      end: b * scale,
      text,
      half: text.length * 1.93 + (text.includes(',') ? 0.3 : 1),
    }
  })
  // Move short labels beyond a terminal tick. Never reduce font size to fit.
  let occupied = -22
  for (const [i, s] of spans.entries()) {
    let mid = (s.start + s.end) / 2
    if (s.end - s.start < s.half * 2) {
      if (i === 0) {
        mid = -s.half - 1
        start = mid - s.half
      } else if (i === spans.length - 1) {
        mid = s.end + s.half + 1
        end = mid + s.half
      }
    }
    if (mid - s.half < occupied || mid + s.half > run + 21) throw crowded()
    occupied = mid + s.half
    elements.push(tick(p(s.end / scale), 14), label(flip ? run - mid : mid, 21, s.text))
  }
  elements.push(line(flip ? run - start : start, 14, flip ? run - end : end, 14))
  return elements.join('')
}

function holeType(h: Hole) {
  return `${h.kind === 'face' ? 'Пласть' : 'Торец'} · Ø${fmt(h.diameter)} ${h.depth ? '× ' + fmt(h.depth) : 'сквозн.'}`
}

// Stable labels for orders containing more than one drill size on a given surface.
const codes = [
  '5/13',
  '8/13',
  '8/0',
  '15/13',
  '20/13',
  '35/12',
  '50/12',
  '5/0',
  '60/0',
  '5/34',
  '8/24',
  '8/34',
]
function drillCode(h: Hole) {
  const n = codes.indexOf(h.diameter + '/' + h.depth)
  if (n < 0) throw invalid()
  return 'АБВГДЕЖЗИКЛМ'[n]
}

export function drawingSvg(p: Cut): string {
  const sheet = stockLimits(p)
  if (
    ![p.id, p.qty, p.b, p.c].every((n) => Number.isSafeInteger(n) && n > 0) ||
    p.b > sheet.b ||
    p.c > sheet.c ||
    p.id > MAX_ID ||
    p.qty > MAX_QTY ||
    !validThickness(p) ||
    p.thickness <= 0
  )
    throw new Error('Укажите номер детали, размеры, количество и толщину.')
  if (!p.edgeConfirmed || sides.some((s) => !canBand(p, s, p.edges[s])))
    throw new Error('Подтвердите кромку на каждой стороне детали.')
  if (p.needsSketch && !p.holes.length) throw new Error('Укажите отверстия для эскиза.')
  const actual = finished(p)
  const { b, c } = actual
  const issues: Concern[] = []
  checkDrills(p, issues)
  const error = issues.find((item) => item.level === 'error')
  if (error) throw new Error(invalid().message + ' ' + error.detail)
  let reverseX = false,
    reverseY = false
  function markDimension(h: Hole, axis: 'x' | 'y') {
    const { min, max } = holeBounds(p, h, axis)
    const n = h[axis]
    if (n < min - 1e-7 || n > max + 1e-7) throw invalid()
    const far = (axis === 'x' ? b : c) - n
    const fixed =
      h.kind === 'face' &&
      ((h.diameter === 35 && (Math.abs(far - 22.5) < 1e-7 || Math.abs(far - 22) < 1e-7)) ||
        (h.diameter === 20 && Math.abs(far - 9.5) < 1e-7) ||
        (h.diameter === 15 && Math.abs(far - 34) < 1e-7))
    return fixed || ([5, 8, 15, 20].includes(h.diameter) && Math.abs(far - 8.5) < 1e-7)
  }
  const groups = new Map<string, Hole[]>()
  for (const h of p.holes) {
    const face = h.kind === 'face',
      horizontal = h.kind === 'top' || h.kind === 'bottom'
    const across = face || horizontal,
      down = face || !horizontal
    if (across && markDimension(h, 'x')) reverseX = true
    if (down && markDimension(h, 'y')) reverseY = true
    const type = holeType(h)
    const group = groups.get(type) ?? []
    group.push(h)
    groups.set(type, group)
  }
  const drills = Array.from(groups.values())
  const needsCode = (h: Hole) =>
    drills.filter((g) => (g[0].kind === 'face') === (h.kind === 'face')).length > 1
  const notes = drills.map(
    (g) => `${needsCode(g[0]) ? drillCode(g[0]) + ' · ' : ''}${holeType(g[0])} · ${g.length} отв.`,
  )
  if (notes.length > 6) throw crowded()
  const rows = Math.ceil(notes.length / 2)
  const availH = 123 - rows * 10
  // A strongly elongated panel is schematic. The dimensions remain authoritative.
  const scale = Math.min(232 / b, availH / c)
  const w = Math.max(86, b * scale),
    height = Math.max(64, c * scale)
  const sx = w / b,
    sy = height / c
  const originX = (297 - w) / 2,
    originY = 42 + (availH - height) / 2
  const out = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">',
    '<rect width="297" height="210" fill="white"/>',
    '<g fill="none" stroke="black" stroke-width=".32" font-family="Arial, sans-serif">',
    label(9, 14, `Деталь № ${p.id} · ${p.qty} шт.`, 'start', 7.1),
    label(160, 14, `Плита ${fmt(p.thickness)} мм`),
    label(288, 14, 'Для проверки', 'end'),
    line(9, 19, 288, 19),
    `<g transform="translate(${originX} ${originY})">`,
    `<rect width="${w}" height="${height}" stroke-width=".64"/>`,
    line(-2, -13, w + 2, -13),
    tick(0, -13),
    tick(w, -13),
    label(w / 2, -15, fmt(Math.round(b))),
    line(-13, -2, -13, height + 2),
    tick(-13, 0),
    tick(-13, height),
    vertical(-15, height / 2, label(0, 0, fmt(Math.round(c)))),
  ]
  for (const x of [0, w]) out.push(line(x, -1, x, -15))
  for (const y of [0, height]) out.push(line(-1, y, -15, y))
  const edge = p.edges
  if (edge.top) out.push(label(w / 2, -4, edge.top))
  if (edge.left) out.push(vertical(-4, height / 2, label(0, 0, edge.left)))

  const xx: [number, number][] = [],
    yy: [number, number][] = []
  const marks: { x: number; y: number; r: number; letter: string }[] = []
  for (const h of p.holes) {
    const face = h.kind === 'face',
      hor = h.kind === 'top' || h.kind === 'bottom'
    const x = h.kind === 'left' ? 0 : h.kind === 'right' ? w : h.x * sx
    const y = h.kind === 'top' ? 0 : h.kind === 'bottom' ? height : h.y * sy
    if (face || hor) xx.push([h.x, height - y])
    if (face || !hor) yy.push([h.y, w - x])
    const r = Math.max(0.65, (h.diameter * scale) / 2)
    if (face) {
      out.push(
        `<circle cx="${x}" cy="${y}" r="${r}" stroke-width=".64"/>`,
        line(x - r - 1, y, x + r + 1, y),
        line(x, y - r - 1, x, y + r + 1),
      )
    } else {
      const dx = hor ? h.diameter * sx : h.depth * sx,
        dy = hor ? h.depth * sy : h.diameter * sy
      const ax = hor ? x - dx / 2 : h.kind === 'left' ? x : x - dx
      const ay = hor ? (h.kind === 'top' ? y : y - dy) : y - dy / 2
      out.push(
        `<rect x="${ax}" y="${ay}" width="${dx}" height="${dy}" stroke-dasharray="1.1 .7"/>`,
        hor ? line(x, ay - 1, x, ay + dy + 1) : line(ax - 1, y, ax + dx + 1, y),
      )
    }
    marks.push({ x, y, r, letter: needsCode(h) ? drillCode(h) : '' })
  }
  // Place letters in a clear interval between dimension extension lines.
  function free(run: number, projection: number[]) {
    for (let i = 0; i < run / 2 - 4; i++)
      for (const sign of [1, -1]) {
        const mid = run / 2 + i * sign
        if (projection.every((v) => Math.abs(mid - v) > 5)) return mid
      }
    throw crowded()
  }
  if (edge.bottom)
    out.push(
      label(
        free(
          w,
          xx.map(([x]) => x * sx),
        ),
        height + 8,
        edge.bottom,
      ),
    )
  if (edge.right)
    out.push(
      vertical(
        w + 8,
        free(
          height,
          yy.map(([y]) => y * sy),
        ),
        label(0, 0, edge.right),
      ),
    )
  const placed: { x: number; y: number }[] = []
  for (const mark of marks) {
    if (!mark.letter) continue
    const d = mark.r + 6
    const candidate = [
      [d, d],
      [-d, d],
      [d, -d],
      [-d, -d],
      [0, d],
      [0, -d],
      [d, 0],
      [-d, 0],
    ]
      .map(([dx, dy]) => ({ x: mark.x + dx, y: mark.y + dy }))
      .find(
        ({ x, y }) =>
          x > 3 &&
          x < w - 3 &&
          y > 3 &&
          y < height - 3 &&
          xx.every(([dim, gap]) => y < height - gap - 4 || Math.abs(dim * sx - x) > 4) &&
          yy.every(([dim, gap]) => x < w - gap - 4 || Math.abs(dim * sy - y) > 4) &&
          marks.every((m) => Math.hypot(m.x - x, m.y - y) > m.r + 3) &&
          placed.every((m) => Math.hypot(m.x - x, m.y - y) > 7),
      )
    if (!candidate) throw crowded()
    placed.push(candidate)
    out.push(label(candidate.x, candidate.y + 2, mark.letter))
  }
  out.push(
    `<g transform="translate(0 ${height})">${chain(xx, sx, w, false, reverseX)}</g>`,
    vertical(w, height, chain(yy, sy, height, true, reverseY)),
    '</g>',
  )
  const noteY = 192 - rows * 10
  out.push(line(9, noteY, 288, noteY))
  notes.forEach((s, i) => out.push(label(i % 2 ? 151 : 9, noteY + 8 + Math.floor(i / 2) * 10, s, 'start')))
  out.push(
    label(9, 201, 'Вид на отверстия · Размеры после кромления, мм', 'start'),
    label(288, 201, 'Без масштаба', 'end'),
    '</g></svg>',
  )
  return out.join('')
}

export async function drawingJpeg(p: Cut): Promise<Blob> {
  const svg = drawingSvg(p)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 3508
    canvas.height = 2480
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Не удалось создать лист А4.')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const encoded = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (data) => (data ? resolve(data) : reject(new Error('Не удалось сохранить JPEG.'))),
        'image/jpeg',
        0.98,
      ),
    )
    // Canvas encoders default to screen DPI. Mark the A4 bitmap as 300 dpi
    // when the encoder includes a JFIF density field, without re-encoding.
    const head = new Uint8Array(await encoded.slice(0, 18).arrayBuffer())
    if (
      head.length === 18 &&
      head[2] === 0xff &&
      head[3] === 0xe0 &&
      String.fromCharCode(...head.slice(6, 10)) === 'JFIF'
    ) {
      head.set([1, 1, 44, 1, 44], 13)
      return new Blob([head, encoded.slice(18)], { type: 'image/jpeg' })
    }
    return encoded
  } finally {
    URL.revokeObjectURL(url)
  }
}
