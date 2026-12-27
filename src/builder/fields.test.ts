import { describe, it, expect } from 'vitest'
import { interpretNumber, contactProblem, contactStatus, textProblem } from './fields'
import { availableEdges, canBand, stockLimits, validStoredPart, validThickness } from './limits'
import { availableDecors, decorProblem } from './decor'
import { blank, example, ring } from './base'
import { sides } from './types'
import { validate } from './rules'
import { placeDrill } from './placement'

describe('Поля конструктора', () => {
  it('пропускает только целые значения от 1 до включительной границы', () => {
    for (const max of [2770, 2040, 2715, 1670, 9999]) {
      const parse = (s: string) => interpretNumber(s, { min: 1, max })
      for (const value of ['1', '01', '  123  ', '1 001', '1 001', '1 001', String(max - 1), String(max)])
        expect(parse(value).value).toBe(Number(value.replace(/\s/g, '')))
      for (const bad of [
        String(max + 1),
        '0',
        '-0',
        '-1',
        '−42',
        '+32',
        '1,0',
        '1.5',
        '2e2',
        '0x20',
        '2*15',
        '1/2',
        '1 00',
        '100 мм',
        '1\t2',
        'Infinity',
        'NaN',
        '9999999999999999999',
        '1,2.1',
        '١٢٣',
        '---',
        '00',
      ])
        expect(parse(bad).value, bad).toBeUndefined()
      expect(parse('').empty).toBe(true)
    }
  })
  it('учитывает радиус, запятые, точки, незавершённый ввод и точность координат', () => {
    const coord = (s: string) => interpretNumber(s, { min: 4, max: 595.6, decimal: true })
    for (const s of ['4', '8.5', '8,50', ' 595,6 ', '595.60'])
      expect(coord(s).value).toBe(Number(s.replace(',', '.')))
    for (const s of ['1', '3,99', '4,', '8.501', '4e1', '+8,5', '8,5.5', '8,5,0', '595,61', '-999', '1e+15'])
      expect(coord(s).value).toBeUndefined()
    expect(coord('8.').prefix).toBe('8,')
  })
  it('проверяет реквизиты заказа и разрешает черновик без контактов', () => {
    const customer = {
      name: 'Иванов И. И.',
      phone: '+7 (999) 123-45-67',
      email: 'ivanov+1@example.ru',
      pack: true,
    }
    expect(contactStatus(customer)).toEqual({ invalid: false, complete: true })
    expect(contactStatus({ ...customer, email: '' })).toEqual({ invalid: false, complete: false })
    for (const name of ['Имя123', '123', 'Имя', '– –', 'Петров <П.>', 'Иванов 555', 'А'.repeat(101)])
      expect(contactProblem('name', name)).toBeTruthy()
    for (const name of ['Иванов-Сидоров Петр', 'Иванов Иван Иванович', 'O’Connor Andrew'])
      expect(contactProblem('name', name)).toBe('')
    for (const phone of ['+7 999 123 4567', '8(999)1234567', '9991234567', '+358 40 1234567'])
      expect(contactProblem('phone', phone)).toBe('')
    for (const phone of [
      '-9991234567',
      '+7 999 123 456',
      '123',
      '0000000000',
      '+799912345677',
      '+7++',
      '7999123абвг',
      '(((79991234567',
      '+88888888888888888888',
    ])
      expect(contactProblem('phone', phone), phone).toBeTruthy()
    for (const email of [
      'a',
      'user@',
      '@ya.ru',
      'a@@ya.ru',
      'a..b@ya.ru',
      'a b@ya.ru',
      'a@ya..ru',
      'a@ya',
      'a@-ya.ru',
      'a@ya.r',
      'a'.repeat(65) + '@ya.ru',
    ])
      expect(contactProblem('email', email)).toBeTruthy()
    for (const email of ['корпус@пример.рф', 'a+b@sub.company.org', 'mail.box@example.ru'])
      expect(contactProblem('email', email)).toBe('')
  })
  it('проверяет названия, пробелы, управляющие знаки и предельную длину', () => {
    for (const value of ['  ', '-1', '=1+1', '--', '_', '\u200bцвет', 'цвет\u0000', 'Ц'.repeat(181)])
      expect(textProblem(value), value).toBeTruthy()
    for (const value of ['в тон', 'RAL 9010', 'Дуб № 1', 'Ц'.repeat(180)]) expect(textProblem(value)).toBe('')
  })
  it('различает варианты артикулов, толщины, склейку и отсутствующие позиции', () => {
    for (const name of ['Гикори H 3730 ST10', 'h3730st10', 'Н3730 st 10', 'W960 SM', 'F528 ST20'])
      expect(decorProblem(name, 16), name).toBe('')
    expect(decorProblem('H1176 ST37', 16)).toContain('ЛМДФ')
    expect(decorProblem('U335 ST9', 8)).toContain('толщины')
    expect(decorProblem('U335 ST9', 32)).toBe('')
    expect(decorProblem('U99999 ST2', 32)).toBeTruthy()
    expect(decorProblem('W960', 16)).toContain('поверхности')
    for (const t of [8, 16, 25, 32])
      for (const code of availableDecors(t)) expect(decorProblem(code, t), code).toBe('')
  })
})
describe('Зависимые ограничения', () => {
  it('сверяет матрицу материалов с доступными вариантами кромки', () => {
    for (const [thickness, edges] of [
      [8, ['', 'L']],
      [16, ['', 'L', 'D']],
      [25, ['', 'D']],
      [32, ['', 'V']],
    ] as const) {
      const p = { ...example(), thickness }
      expect(availableEdges(p)).toEqual(edges)
      for (const side of sides)
        for (const code of ['', 'L', 'D', 'V'] as const) {
          const next = { ...p, edges: ring(code) }
          const ok = canBand(next, side, code)
          expect(ok).toBe(availableEdges(p).includes(code))
          expect(validate(next, [next]).some((e) => e.field === 'edge' && e.level === 'error')).toBe(!ok)
        }
    }
    for (const t of [-1, 0, 3.2, 9, 16.3, 18, 19, 24, 33, 41, 9999, NaN])
      expect(validThickness({ ...example(), thickness: t })).toBe(false)
    for (const decor of ['ДВП', 'Оргалит', 'двпо белый']) {
      const p = { ...blank(), decor, thickness: 3.2 }
      expect(stockLimits(p)).toEqual({ b: 2715, c: 1670 })
      expect(availableEdges(p)).toEqual([''])
      expect(validThickness(p)).toBe(true)
      expect(validThickness({ ...p, thickness: 0 })).toBe(true)
      expect(validThickness({ ...p, thickness: 16 })).toBe(false)
    }
  })
  it('ограничивает только параллельные стороны ниже 200 и 55 мм', () => {
    for (const b of [199, 200, 201])
      for (const c of [54, 55, 56]) {
        const p = { ...example(), b, c, holes: [], edges: { ...ring(''), left: 'L', top: 'D' } as const }
        for (const side of sides)
          expect(canBand(p, side, 'D')).toBe(side === 'top' || side === 'left' || (b >= 200 && c >= 55))
        expect(validate(p, [p])).toEqual([])
      }
  })
  it('не позволяет обойти пределы через импорт старого черновика', () => {
    const p = example()
    expect(validStoredPart(p)).toBe(true)
    for (const patch of [
      { b: -1 },
      { c: Infinity },
      { holes: [{ ...p.holes[0], x: -5 }] },
      { edges: { left: 'D' } },
      { qty: null },
      { thickness: '16' },
    ])
      expect(validStoredPart({ ...p, ...patch } as typeof p)).toBeFalsy()
    for (const patch of [
      { b: 2771 },
      { c: 2041 },
      { qty: 10000 },
      { id: 10000 },
      { qty: -1 },
      { thickness: 22 },
    ])
      expect(validate({ ...p, ...patch }, []).some((a) => a.level === 'error')).toBe(true)
  })
  it('при постановке отверстия использует разрешённое сверло и весь диаметр', () => {
    const p = example()
    expect(placeDrill(p, 4, 4)).toMatchObject({ diameter: 8, depth: 13 })
    expect(placeDrill(p, 3.99, 4)).toBeUndefined()
    expect(placeDrill(p, 596, 200)).toBeUndefined()
    expect(placeDrill({ ...p, thickness: 8 }, 8, 50)).toMatchObject({ depth: 0 })
    expect(placeDrill({ ...p, decor: 'Оргалит', thickness: 3.2 }, 20, 20)).toBeUndefined()
  })
})
