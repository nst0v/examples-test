import data from './generated/order.json'
import { sketches, type Order, type Part } from './model'
import { checkPart } from './checks'
import { amount, cachedTotal, lineTotal, metricKeys, metrics, plural } from './calculations'

export const order: Order = data as Order
export const bookLabel = (n: number) => 'Часть ' + n
export const partKey = (part: Part) => part.book + '-' + part.row
export const positions = order.parts.map((part) => {
  const matches = order.parts.filter((p) => p.id === part.id)
  const sketch =
    matches.length === 1 && order.photos.includes(part.id)
      ? sketches.find((s) => s.partId === part.id)
      : undefined
  const findings = checkPart(part, sketch)
  if (matches.length > 1 && part.id)
    findings.unshift({
      key: 'duplicate',
      status: 'ask',
      title: 'Номер повторяется в заказе',
      detail: 'Уточните, к какой строке относится эскиз.',
      source: 'Бланки',
      location: 'A' + part.row,
      original: String(part.id),
      calculation: 'Строк с этим номером — ' + matches.length,
      confidence: 'Номер неоднозначен',
      question: 'Уточните номера деталей и связь с эскизами.',
      url: 'https://dspkomplekt.ru/instrukcii.html',
    })
  return { part, sketch, findings, key: partKey(part), status: findings[0].status }
})
export type Position = (typeof positions)[number]
export const context =
  'Демонстрационный заказ · ' +
  plural(order.books.length, 'бланк', 'бланка', 'бланков') +
  ' и ' +
  plural(order.photos.length, 'эскиз', 'эскиза', 'эскизов')
const attached = positions.filter((p) => p.sketch && p.sketch.writtenQuantity == null).map((p) => p.part.id)
const contacts = order.books
  .filter((b) => b.missingContacts.length)
  .map((b) => bookLabel(b.book) + ' (' + b.missingContacts.join(', ') + ')')
const different = metricKeys.filter((m) => lineTotal(order.parts, m) !== cachedTotal(order.books, m))
export const commonQuestions = [
  ...(attached.length
    ? [
        {
          key: 'sheets',
          title: 'Количество на эскизах',
          detail:
            'На листах № ' +
            attached.join(', ') +
            ' нет количества экземпляров. Надпись «4 отв.» относится к сверлению. На фото есть бледные линии, проверьте читаемость при печати на А4.',
          question:
            'Укажите количество экземпляров на эскизах № ' +
            attached.join(', ') +
            '. Проверьте читаемость размеров на печати.',
        },
      ]
    : []),
  ...(order.nameMismatch
    ? [
        {
          key: 'name',
          title: 'Написание имени',
          detail: 'В ячейках C5 двух бланков имя записано по-разному.',
          question: 'Уточните, как правильно указать имя в обоих бланках.',
        },
      ]
    : []),
  ...(contacts.length
    ? [
        {
          key: 'contacts',
          title: 'Контактные данные',
          detail: 'Не заполнены поля в бланках. ' + contacts.join(', ') + '.',
          question: 'Заполните недостающие контактные данные в бланках.',
        },
      ]
    : []),
  ...(different.length
    ? [
        {
          key: 'totals',
          title: 'Сохранённые итоги',
          detail: different
            .map(
              (m) =>
                metrics[m].label +
                ' по строкам ' +
                amount(lineTotal(order.parts, m), m) +
                ', в XLS ' +
                amount(cachedTotal(order.books, m), m) +
                '.',
            )
            .join(' '),
          question:
            'Перепроверьте итоги в обоих бланках. Сохранённые значения ' +
            different.map((m) => metrics[m].address).join(', ') +
            ' отличаются от расчёта по строкам.',
        },
      ]
    : []),
]
