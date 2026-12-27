import { decors } from './base'
import { availableDecors } from './decor'
import { sheetThicknesses } from './limits'
import samples from './decorSamples.json'

// Display metadata from dspkomplekt.ru/colors_ldspegger.html (prices.json, 21.12.2026).
// Each record has a display name, the average sRGB of the supplier's sample,
// and an index into swatches.webp. The existing price matrix still decides availability.
const thicknesses = sheetThicknesses.map((mm) => ({ mm, codes: new Set(availableDecors(mm)) }))
function category(code: string) {
  if (code.startsWith('H')) return 'Дерево'
  if (code.startsWith('W')) return 'Белые'
  if (/^A?U/.test(code)) return 'Однотонные'
  return 'Фантазийные'
}
export const categories = ['Все', 'Дерево', 'Однотонные', 'Белые', 'Фантазийные'] as const

function normalize(s: string) {
  return s
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/c(?=[а-я])/gu, 'с')
    .replace(/н(?=\s*\d)/gu, 'h')
    .replace(/[\s\-/]+/g, '')
}

// These are colour family filters. Individual samples always use their catalogue image.
export const tones = [
  ['Белый', '#fffef9'],
  ['Серый', '#7b7b79'],
  ['Чёрный', '#101112'],
  ['Бежевый', '#e5d5bc'],
  ['Коричневый', '#66492f'],
  ['Жёлтый', '#f2b236'],
  ['Оранжевый', '#f06d01'],
  ['Красный', '#df2822'],
  ['Розовый', '#eaa2a9'],
  ['Зелёный', '#208442'],
  ['Синий', '#0064af'],
] as const

export function selectedTone(query: string) {
  const keyword = normalize(query)
  return tones.find(([name]) => normalize(name) === keyword)?.[0]
}

function luminance(rgb: string) {
  return [1, 3, 5].reduce((sum, offset, i) => {
    const channel = parseInt(rgb.slice(offset, offset + 2), 16) / 255
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    return sum + [0.2126, 0.7152, 0.0722][i] * linear
  }, 0)
}
export function darkColor(rgb: string) {
  return luminance(rgb) < 0.18
}

// Additional search terms describe the preview only. They never enter a workbook.
function shade(name: string, group: string, red: number) {
  if (group === 'Дерево') {
    if (/антрацит|серый|белый|белая/i.test(name)) return /антрацит/i.test(name) ? 'серый' : ''
    return red > 209 ? 'светлый бежевый' : red > 166 ? 'бежевый коричневый' : 'коричневый'
  }
  if (/лайм/i.test(name)) return 'зеленый'
  if (/серо-/i.test(name)) return 'серый'
  if (/красно-/i.test(name)) return 'красный'
  if (/голубой|альпийское озеро/i.test(name)) return 'синий'
  if (/оранж|карамель нюд/i.test(name)) return 'оранжевый'
  if (/беж$/i.test(name)) return 'бежевый'
  if (/серебристый|сланец|антрацит/i.test(name)) return 'серый'
  if (/кристалл/i.test(name)) return 'белый'
  if (/бронз|акапулько/i.test(name)) return 'коричневый'
  return ''
}

function wordStem(s: string) {
  return normalize(s).replace(/(ая|яя|ое|ее|ые|ый|ий|ой|ие)$/u, '')
}

const colourStems = new Set(tones.map(([name]) => wordStem(name)))
export const palette = Object.entries(samples)
  .map(([code, fields]) => {
    const [label, rgb, tile] = fields as [string, string, number]
    const resistant = code.endsWith(' влагостойкий')
    const article = code.replace(' влагостойкий', '')
    const preset = decors.findIndex((d) => d.endsWith(' ' + code))
    const value = decors[preset] ?? code
    const name = preset < 0 ? label : value.slice(0, -code.length - 1)
    const group = category(code)
    const sizes = thicknesses.filter((t) => t.codes.has(code)).map((t) => t.mm)
    const red = parseInt(rgb.slice(1, 3), 16)
    return {
      code,
      article,
      name,
      rgb,
      tile,
      group,
      sizes,
      resistant,
      value,
      dark: darkColor(rgb),
      priority: preset >= 0 ? preset : resistant ? decors.length : decors.length + 1,
      keywords: [name, code, label, group, shade(label, group, red), resistant ? 'влагостойкость' : '']
        .join(' ')
        .split(/[\s-]+/)
        .map(wordStem),
      reference: normalize(code),
    }
  })
  .sort((a, b) => a.priority - b.priority)

export type Decor = (typeof palette)[number]
const byCode = new Map(
  palette.flatMap((item) => [[normalize(item.code), item] as const, [normalize(item.value), item] as const]),
)
export function sampleFor(value: string) {
  return byCode.get(normalize(value))
}
export function matchesDecor(item: Decor, query: string) {
  const q = normalize(query)
  if (!q || item.reference.includes(q)) return true
  return query
    .trim()
    .split(/[\s-]+/)
    .every((word) => {
      const prefix = wordStem(word)
      // “Белый” should match “белая”, but not “Бельмонт”.
      if (prefix !== normalize(word) && colourStems.has(prefix)) return item.keywords.includes(prefix)
      return (
        item.keywords.some((keyword) => keyword.startsWith(prefix)) ||
        (/\d/.test(prefix) && item.reference.includes(prefix))
      )
    })
}
export function displayDecor(value: string) {
  const swatch = sampleFor(value)
  return swatch ? swatch.name + ' ' + swatch.code : value
}
