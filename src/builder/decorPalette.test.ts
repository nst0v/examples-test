import { describe, it, expect } from 'vitest'
import { availableDecors, decorProblem } from './decor'
import { matchesDecor, palette, sampleFor, selectedTone, tones } from './decorPalette'
import { sheetThicknesses } from './limits'
import { decors } from './base'

const find = (q: string) => palette.filter((item) => matchesDecor(item, q)).map((item) => item.code)

describe('Палитра ЛДСП', () => {
  it('содержит 134 варианта из прайса с исходными ограничениями по толщине', () => {
    expect(palette).toHaveLength(134)
    expect(palette.map((item) => item.code).sort()).toEqual(availableDecors(16))
    for (const mm of sheetThicknesses) {
      const shown = palette.filter((item) => item.sizes.some((size) => size === mm))
      expect(shown.map((item) => item.code).sort()).toEqual(availableDecors(mm))
      for (const item of shown) expect(decorProblem(item.value, mm)).toBe('')
    }
  })
  it('сохраняет существующие названия и связывает каждый код с его образцом', () => {
    expect(palette.slice(0, 4).map((item) => item.value)).toEqual(decors)
    expect(new Set(palette.map((item) => item.tile))).toEqual(
      new Set(Array.from({ length: 132 }, (_, i) => i)),
    )
    for (const item of palette) {
      expect(item.rgb).toMatch(/^#[a-f0-9]{6}$/i)
      expect(sampleFor(item.code)).toBe(item)
      expect(sampleFor(item.value)).toBe(item)
      expect(matchesDecor(item, item.name)).toBe(true)
      expect(matchesDecor(item, item.code)).toBe(true)
    }
    expect(sampleFor('свой материал')).toBeUndefined()
  })
  it('различает влагостойкое и обычное исполнение при одинаковой текстуре', () => {
    const resistant = palette.filter((item) => item.resistant)
    expect(resistant.map((item) => item.code)).toEqual(['U708 ST9 влагостойкий', 'W960 SM влагостойкий'])
    for (const item of resistant) {
      expect(sampleFor(item.article)?.tile).toBe(item.tile)
      expect(sampleFor(item.article)?.resistant).toBe(false)
      expect(sampleFor(item.article)?.value).not.toBe(item.value)
    }
    expect(find('влагостойкие')).toHaveLength(2)
  })
  it('ищет по названию, оттенку, коду и структуре, учитывает е/ё и кириллическую Н', () => {
    expect(find('Орех Линкольн H1714 ST19')).toEqual(['H1714 ST19'])
    expect(find('н 1145-st10')).toEqual(['H1145 ST10'])
    expect(find('тёмно серый')).toContain('F187 ST9')
    expect(find('синий')).toContain('AU525 ST9')
    expect(find('синий').some((code) => code.startsWith('H'))).toBe(false)
    expect(find('белый')).not.toContain('H1303 ST12')
    expect(find('зеленый')).toEqual(find('Зелёный'))
    expect(selectedTone(' зелЕНый ')).toBe('Зелёный')
    expect(selectedTone('серо-зелёный')).toBeUndefined()
    for (const [name] of tones) expect(find(name).length).toBeGreaterThan(0)
  })
})
