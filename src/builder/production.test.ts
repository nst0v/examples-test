import { describe, expect, it } from 'vitest'
import { example, face, ring } from './base'
import { pitchGaps } from './drills'
import { conflictExample, conflictExamples } from './examples'
import { prepareFiles } from './orderFiles'
import { validate } from './rules'
import type { Cut, Hole } from './types'

const customer = { name: '', phone: '', email: '', pack: false }
const check = (p: Cut) => validate(p, [p])

describe('Допуск к выгрузке', () => {
  it('стартовая полка проходит проверку без замечаний и рекомендаций по шагу', () => {
    const p = example()
    expect(check(p)).toEqual([])
    expect(p.holes).toHaveLength(4)
    expect(pitchGaps(p.holes, 'x')).toEqual([])
    expect(pitchGaps(p.holes, 'y')).toEqual([])
  })

  it.each(conflictExamples)('пример № %i блокируется и после смены номера', async (id) => {
    const part = { ...conflictExample(id), id: 101 }
    const order = [example(), part]
    expect(check(part)[0].level).toBe('error')
    for (const sketches of [false, true]) {
      await expect(prepareFiles(order, customer, sketches, new AbortController().signal)).rejects.toThrow(
        'Деталь № 101',
      )
    }
  })

  it('проверяет распил из строки B14 по фактической оси эксцентрика', () => {
    const p = conflictExample(3)
    expect(check(p)[0].detail).toContain('29')
    expect(check({ ...p, b: 1192 })).toEqual([])
    expect(p.b).toBe(1187)
  })

  it('пропускает согласованную геометрию № 9 с шагом 192 мм', () => {
    const holes = [29, 221].flatMap((y) => [
      ...[34, 559].map((x) => ({ ...face(x, y), diameter: 15 })),
      ...(['left', 'right'] as const).map((kind) => ({ ...face(0, y), kind, depth: 34 })),
    ])
    const p: Cut = {
      ...example(),
      id: 9,
      b: 593,
      c: 248,
      qty: 4,
      edges: { ...ring(''), top: 'D', bottom: 'D' },
      holes,
    }
    expect(check(p)).toEqual([])
  })

  it('различает верную сумму и неуточнённые размеры учебного эскиза № 21', () => {
    const p = { ...example(), id: 21, b: 1810 + 760, c: 135, holes: [], edges: ring('') }
    expect(check(p)).toEqual([])
    expect(check({ ...p, note: '1810? + 760' })[0]).toMatchObject({ level: 'ask', field: 'note' })
  })

  it('выявляет пропущенный эскиз и неизвестную структуру декора', () => {
    expect(check({ ...example(), note: 'Эскиз', holes: [] })[0].level).toBe('ask')
    expect(check({ ...example(), decor: 'U708 ST999' })[0].level).toBe('ask')
  })

  it('файлы не создаются при ошибке печатной цепочки, даже если выбрана только таблица', async () => {
    const holes = [34, 565.6].map((x) => ({ ...face(x, 40), diameter: 15 }))
    const p = { ...example(), holes }
    expect(check(p)[0].detail).toContain('531,6')
    await expect(prepareFiles([p], customer, false, new AbortController().signal)).rejects.toThrow('531,6')
  })

  it('не пропускает встречные глухие отверстия без подтверждения', () => {
    const holes = (['top', 'bottom'] as const).map((kind) => ({ ...face(120, 0), kind, depth: 34 }))
    const p = { ...example(), edges: ring(''), holes, c: 60 }
    expect(check(p)[0]).toMatchObject({ level: 'ask', detail: expect.stringContaining('68') })
    expect(check({ ...p, c: 70 })).toEqual([])
  })

  it('не выгружает отступ 8,5 мм от голого торца даже в черновик', async () => {
    const p = { ...example(), edges: ring(''), holes: [face(8.5, 50)] }
    for (const mode of ['draft', 'order'] as const) {
      for (const sketches of [false, true]) {
        await expect(
          prepareFiles([p], customer, sketches, new AbortController().signal, mode),
        ).rejects.toThrow('дробный отступ')
      }
    }
    p.edges.left = 'D'
    expect(check(p)).toEqual([])
  })

  it('отделяет черновик фигурной детали от комплекта для производства', async () => {
    const part = { ...example(), holes: [], note: 'Сделать столешницу овальной формы' }
    const signal = new AbortController().signal
    for (const sketches of [false, true]) {
      await expect(prepareFiles([part], customer, sketches, signal)).rejects.toThrow('отдельный эскиз')
    }
    expect((await prepareFiles([part], customer, false, signal, 'draft')).blob.size).toBeGreaterThan(0)
    const saved = { ...part, note: '', decor: 'Полукруглая полка' }
    expect(check(saved)[0]).toMatchObject({ level: 'error', field: 'material' })
  })
})

describe('Отверстия на разных поверхностях', () => {
  const end = (kind: Exclude<Hole['kind'], 'face'>, n: number): Hole => ({ ...face(n, n), kind, depth: 24 })
  const part = (holes: Hole[]) => ({ ...example(), b: 600, c: 400, edges: ring(''), holes })
  const review = { level: 'ask', title: 'Возможно пересечение каналов' }

  it.each([
    ['top', 100, 20],
    ['bottom', 100, 380],
    ['left', 20, 100],
    ['right', 580, 100],
  ] as const)('проверяет пересечение с торцом %s в обоих порядках', async (kind, x, y) => {
    const holes = [end(kind, 100), face(x, y)]
    for (const pair of [holes, [...holes].reverse()]) {
      const p = part(pair)
      expect(check(p)[0]).toMatchObject({ ...review, hole: pair[1].key })
      await expect(prepareFiles([p], customer, false, new AbortController().signal)).rejects.toThrow(
        'каналов',
      )
    }
  })

  it('учитывает радиус и глубину, не считает касание или пустой угол пересечением', () => {
    const e = end('top', 100)
    for (const h of [face(100, 28), face(108, 20), face(107, 27)]) {
      expect(check(part([h, e]))).toEqual([])
    }
    expect(check(part([face(106, 27), e]))[0]).toMatchObject(review)
  })

  it('находит пересечения в углу и со смещённым встречным каналом', () => {
    expect(check(part([end('left', 20), end('top', 20)]))[0]).toMatchObject(review)
    expect(check(part([end('left', 29), end('top', 20)]))).toEqual([])
    const near = { ...part([end('top', 100), end('bottom', 105)]), c: 45 }
    expect(check(near)[0]).toMatchObject(review)
    expect(check({ ...near, c: 49 })).toEqual([])
  })

  it('сохраняет штатную пару эксцентрика со штоком', () => {
    const pair = [
      { ...end('top', 100), depth: 34 },
      { ...face(100, 34), diameter: 15 },
    ]
    expect(check(part(pair))).toEqual([])
    expect(check(part([...pair].reverse()))).toEqual([])
  })

  it('предупреждает о шаге 33 мм вдоль длины без запрета и не путает ряды', () => {
    const holes = [face(134, 50), end('top', 120), face(101, 50), end('top', 153), face(37, 50)]
    expect(pitchGaps(holes, 'x').map((v) => v.gap)).toEqual([33, 33])
    expect(pitchGaps(holes, 'y')).toEqual([])
    // Test the two rows on separate sheets: when combined, the four
    // close projections do not leave enough room for A4 labels.
    expect(check(part([holes[0], holes[2]]))).toEqual([])
    expect(check(part([holes[1], holes[3]]))).toEqual([])
    expect(check(part(holes))[0].detail).toContain('А4')
    expect(pitchGaps([{ ...face(13, 50), diameter: 35, depth: 12 }, face(80, 50)], 'x')).toEqual([])
    expect(holes[0].x).toBe(134)
  })
})
