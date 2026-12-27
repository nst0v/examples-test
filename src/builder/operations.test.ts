import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { example, face } from './base'
import { palette } from './decorPalette'
import { parseBook, writeBooks } from './excel'
import { operations } from './operations'
import { validate } from './rules'
import type { Cut } from './types'

const decor = 'Дуб Бардолино H1145 ST10'

function importNote(note: string) {
  const sheet = utils.aoa_to_sheet([])
  utils.sheet_add_aoa(
    sheet,
    [
      [null, 'Размер 1', 'Размер 2'],
      [null, null, null, null, null, null, decor, null, 'По размеру 1', 'По размеру 2'],
      [1, 598, 398, 2, 16, null, note, 'в тон', 'DD', 'DD'],
      [2, 260, 100, 1, null, null, null, null, 'DD', 'DD'],
    ],
    { origin: 'A9' },
  )
  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, '1')
  return parseBook(new Uint8Array(write(book, { type: 'array', bookType: 'biff8' })), 'распил.xls')
}

function issues(p: Cut) {
  return validate(p, [p]).map(({ title }) => title)
}

describe('Дополнительные работы в графе G и в примечании', () => {
  it.each([
    'Скруглить угол',
    'Под петли',
    'Присадка под петли',
    '2 петли',
    'Просверлить отверстия',
    'Полукруглая полка',
    'Сделать столешницу овальной формы',
  ])('не подменяет декор текстом «%s» и сохраняет запрос при повторной загрузке', (note) => {
    const [first, second] = importNote(note)
    expect(first).toMatchObject({ decor, note })
    expect(second).toMatchObject({ decor, note: '', edgeColor: 'в тон', thickness: 16 })
    expect(issues(first)).toHaveLength(1)
    const [saved] = writeBooks([first, second], { name: '', phone: '', email: '', pack: true })
    const [loaded] = parseBook(saved.bytes, saved.name)
    expect(loaded).toMatchObject({ decor, note })
    expect(issues(loaded)).toEqual(issues(first))
  })

  it.each([
    'Скруглить угол',
    'Закруглённые углы',
    'Сделать вырез',
    'R 500 мм',
    'Паз 5 мм',
    'Скруглить угол без сверления',
    'Срезать угол 100 × 100',
    'Сделать столешницу овальной формы',
    'Полукруглая полка',
    'Полка с пазом',
    'Г-образная деталь',
    'Стол в форме круга',
    'Круглая столешница',
    'По шаблону в виде трапеции',
    'Скошенный торец',
    'Без сверления, но овальная',
  ])('требует отдельный эскиз даже при наличии сверления для «%s»', (note) => {
    expect(issues({ ...example(), note })).toEqual(['Проверьте дополнительные работы'])
  })

  it('подтверждение отсутствия отверстий не отменяет запрос из примечания', () => {
    const [part] = importNote('Присадка под петли')
    expect(issues({ ...part, needsSketch: false })).toEqual(['Нужен эскиз'])
    const hinge = { ...face(22.5, 96), diameter: 35, depth: 12 }
    expect(issues({ ...part, holes: [hinge] })).toEqual([])
  })

  it.each(['Присадка под петлю', 'Сверление', 'Нужны отверстия', 'Без скруглений, но под петли'])(
    'проверяет запрос «%s» и при ручном вводе',
    (note) => {
      expect(issues({ ...example(), note, holes: [] })).toEqual(['Нужен эскиз'])
    },
  )

  it.each([
    'Без присадки под петли',
    'Отверстия не нужны',
    'Не скруглять',
    'Без фрезеровки',
    'Не делать овальной',
    'Без отверстий и скруглений',
    'Не нужен полукруг',
    'Овальная форма не нужна',
    'Без полукруглых вырезов',
    'Прямоугольная, не полукруглая',
  ])('сохраняет «%s» как примечание без требования эскиза', (note) => {
    const [part] = importNote(note)
    expect(part).toMatchObject({ decor, note, needsSketch: false })
    expect(issues(part)).toEqual([])
  })

  it('не требует контурного эскиза для кромки по кругу и круглого сверления', () => {
    expect(issues({ ...example(), holes: [], note: 'Кромка по кругу' })).toEqual([])
    expect(issues({ ...example(), note: 'Круглые отверстия' })).toEqual([])
  })

  it('отличает все названия и артикулы палитры от операций', () => {
    for (const { name, code, value } of palette) {
      for (const label of [name, code, value]) expect(operations(label).mentioned, label).toBe(false)
    }
  })
})
