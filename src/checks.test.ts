import { describe, expect, it } from 'vitest'
import data from './generated/order.json'
import { sketches, type Part, type Order, type Sketch } from './model'
import { withTrial } from './calculations'
import { checkPart, finish, sawSize } from './checks'

const parts = (data as Order).parts
const part = (id: number) => parts.find((p) => p.id === id)!
const photo = (id: number) => sketches.find((s) => s.partId === id)!
const check = (id: number) => checkPart(part(id), photo(id))
const keys = (p: Part, sketch?: Sketch) => checkPart(p, sketch).map((f) => f.key)
function edges(i: string | null, j: string | null, thickness = 16): Part {
  const base = part(7)
  return { ...base, b: 500, c: 250, thickness, cells: [...base.cells.slice(0, 6), null, null, i, j] }
}

describe('Габариты', () => {
  it('кромление вдоль B увеличивает C и наоборот', () => {
    expect(finish(edges('DD', ''))).toEqual({ b: 500, c: 251.6 })
    expect(finish(edges('', 'DD'))).toEqual({ b: 501.6, c: 250 })
    expect(finish(edges('DL', 'LL'))).toEqual({ b: 500.8, c: 251.2 })
  })
  it('учитывает L 0,4 и отсутствие вычета для одной тонкой кромки', () => {
    expect(sawSize(400, 'L')).toBe(400)
    expect(sawSize(400, 'LL')).toBe(399)
    expect(sawSize(400, 'DL')).toBe(399)
    expect(checkPart(edges('LL', 'нет')).find((f) => f.key === 'thin')?.detail).toContain('0,45')
  })
  it('не прибавляет V автоматически на плите 16 мм', () => {
    expect(finish(edges('V', ''))).toEqual({ b: 500, c: 250 })
    expect(keys(edges('V', ''))).toContain('veneer')
    expect(finish(edges('V', 'VV', 32))).toEqual({ b: 504, c: 252 })
  })
  it('одиночная кромка требует указания торца, пустые поля не равны явному отказу', () => {
    expect(keys(edges('D', null))).toContain('single-0')
    const marked = { ...part(8), cells: [...part(8).cells.slice(0, 9), 'D'] }
    expect(keys(marked, photo(8))).toEqual(['step'])
    expect(keys(edges(null, null))).toContain('processing')
    expect(keys(edges('нет', 'нет'))).toEqual(['match'])
  })
  it('не подменяет направление текстуры при проверке максимального формата', () => {
    const base = edges('нет', 'нет')
    expect(keys({ ...base, b: 2770, c: 2040 })).not.toContain('format')
    expect(keys({ ...base, b: 2040, c: 2770 })).toContain('format')
    expect(keys({ ...base, b: 2715, c: 1670, material: 'Оргалит' })).not.toContain('format')
    expect(keys({ ...base, b: 2715, c: 1671, material: 'Оргалит' })).toContain('format')
    expect(keys({ ...base, material: 'Неизвестно' })).toContain('material')
  })
  it('сохраняет ошибку при нуле, пропуске, отрицательном или дробном значении', () => {
    for (const n of [0, null, -1, 23.1]) {
      for (const field of ['b', 'c', 'qty'])
        expect(keys({ ...edges('нет', 'нет'), [field]: n })).toContain('fields')
    }
  })
})

describe('Сопоставление реального заказа', () => {
  it('возвращает только один главный статус на позицию', () => {
    expect(parts.map((p) => check(p.id)[0].status)).toEqual([
      'ask',
      'error',
      'error',
      'ask',
      'ask',
      'error',
      'ask',
      'ok',
      'ask',
      'ask',
    ])
    for (const p of parts) {
      for (const finding of check(p.id)) {
        expect(finding.partId).toBe(p.id)
        expect(finding.url).toMatch(/^https:\/\/dspkomplekt\.ru\//)
        for (const key of ['location', 'original', 'calculation', 'confidence', 'source'] as const) {
          expect(finding[key]).not.toBe('')
        }
        expect(finding.question === '').toBe(finding.status === 'ok')
      }
    }
  })
  it('отличает дефицит ширины от выхода оси за край', () => {
    const issue = check(7)[0]
    expect(issue.key).toBe('overflow')
    expect(issue.detail).toBe('Между центрами 384 мм. По бланку ширина с кромкой всего 327,6 мм.')
    expect(issue.calculation).toContain('102,4 мм')
    expect(issue.calculation).toContain('79,4 мм')
    const renamed = { ...part(7), id: 70 }
    expect(keys(renamed, { ...photo(7), partId: 70 })).toContain('overflow')
  })
  it('проба на копии снимает только коллизию ширины, без изменения исходника', () => {
    const base = part(7)
    const saw = sawSize(photo(7).drawing.y, String(base.cells[8]))
    expect(saw).toBe(428)
    const trial = withTrial(base, saw)
    expect(finish(trial).c).toBe(429.6)
    expect(Math.round(finish(trial).c)).toBe(430)
    expect(checkPart(trial, photo(7))).toEqual(check(7).filter((f) => f.key !== 'overflow'))
    expect(keys(trial, photo(7))).toEqual(['offset', 'edges'])
    expect(base.cells[2]).toBe(326)
    expect(base.c).toBe(326)
  })
  it('проверяет минимум от конкретного торца с D', () => {
    for (const id of [1, 7]) {
      const offset = check(id).find((f) => f.key === 'offset')!
      expect(offset.detail).toContain('Справа')
      expect(offset.detail).not.toContain('слева')
      expect(check(id).map((f) => f.key)).toContain('edges')
    }
    for (const id of [4, 10]) expect(check(id)[0].detail).toContain('Слева и справа')
  })
  it('№ 2 разделяет центр эксцентрика, торцевую глубину и стороны кромления', () => {
    const issues = check(2)
    expect(issues.map((f) => f.key)).toEqual(['eccentric', 'direction', 'reference'])
    expect(issues[0].detail).toContain('32 мм')
    expect(issues[0].detail).toContain('34 мм')
    expect(issues[1].detail).toContain('J13 вместо I13')
    expect(issues[2].location).toContain('G13')
  })
  it('№ 3 фиксирует расхождение только вдоль B', () => {
    expect(keys(part(3), photo(3))).toEqual(['size-b'])
    expect(check(3)[0].detail).toContain('1187 мм')
    expect(check(3)[0].detail).toContain('1192 мм')
    expect(check(3)[0].calculation).toContain('198 → 199,6 → 200')
  })
  it('№ 5 и 26 проверяются без эскизов', () => {
    expect(keys(part(5))).toEqual(['small'])
    expect(keys(part(26))).toEqual(['thickness', 'processing'])
    expect(check(26)[0].location).toContain('G17')
    expect(check(26)[0].location).toContain('E18')
    expect(keys(part(7))).toContain('photo')
    expect(keys(part(7), photo(8))).toEqual(['number'])
  })
  it('№ 8 оставляет спорный шаг вопросом и сохраняет исходные оси', () => {
    const sketch = structuredClone(photo(8))
    const issues = checkPart(part(8), sketch)
    expect(issues.map((f) => f.key)).toEqual(['step', 'edges'])
    expect(issues[0].status).toBe('ask')
    expect(issues[0].original).toContain('23 + 92 + 292 + 23 = 430')
    expect(issues[0].calculation).toContain('96 и 288')
    expect(issues[0].calculation).toContain('115 до 119')
    expect(issues[1].location).toContain('J12')
    expect(issues[1].calculation).toContain('430,6 → 431')
    expect(issues[1].calculation).toContain('429,8 → 430')
    expect(sketch).toEqual(photo(8))
  })
  it('№ 9 учитывает только межосевой шаг, № 10 допускает поворот', () => {
    expect(check(9)[0].status).toBe('ok')
    expect(check(9)[0].detail).toContain('192 мм')
    expect(finish(part(10))).toEqual({ b: 249.6, c: 247.6 })
    expect(keys(part(10), photo(10))).toEqual(['offset'])
    expect(check(10)[0].title).toContain('поворота')
  })
  it('проверяет замыкание цепочки и не навязывает петлям шаг 32', () => {
    const altered = structuredClone(photo(9))
    altered.drawing.chainY[1] = 193
    expect(keys(part(9), altered)).toContain('chain')
    altered.drawing.faceHoleYs[1] += 1
    altered.drawing.chainY[2] -= 1
    altered.drawing.endDrills = []
    expect(keys(part(9), altered)).toContain('step')
    altered.drawing.faceDiameter = 35
    altered.drawing.faceDepth = 12
    expect(keys(part(9), altered)).not.toContain('step')
  })
})
it('отличает количество экземпляров от числа отверстий', () => {
  const base = part(9)
  const sheet = photo(9)
  expect(sheet.writtenQuantity).toBeNull()
  expect(keys(base, { ...sheet, writtenQuantity: 1 })).toContain('quantity')
  expect(keys(base, { ...sheet, writtenQuantity: base.qty })).toEqual(['match'])
})
