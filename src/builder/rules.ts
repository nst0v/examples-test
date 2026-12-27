import { sides, type Concern, type Cut } from './types'
import { availableEdges, isFibre, MAX_ID, MAX_QTY, narrow, stockLimits, validThickness } from './limits'
import { checkDrills } from './drills'
import { decorProblem } from './decor'
import { textProblem } from './fields'
import { sideTitle } from './base'

export { edgeMm, finished } from './limits'
const positive = (n: number) => Number.isSafeInteger(n) && n > 0

function checkStock(p: Cut, all: Cut[], out: Concern[]) {
  const sizeError = (title: string, detail: string, field = 'size') =>
    out.push({ level: 'error', field, title, detail })
  if (!positive(p.id) || p.id > MAX_ID)
    sizeError('Укажите номер детали', 'В конструкторе допустимы номера от 1 до ' + MAX_ID + '.', 'number')
  else if (all.some((other) => other.key !== p.key && other.id === p.id))
    sizeError(
      'Номер детали повторяется',
      'Присвойте каждой позиции свой номер, чтобы точно связать её с эскизом.',
      'number',
    )
  const limit = stockLimits(p)
  if (!positive(p.b) || !positive(p.c))
    sizeError('Проверьте размеры распила', 'Укажите длину и ширину в целых миллиметрах больше нуля.')
  else if (p.b > limit.b || p.c > limit.c)
    sizeError(
      'Деталь больше листа',
      'Предельный размер распила — ' + limit.b + ' × ' + limit.c + ' мм. Проверьте направление текстуры.',
    )
  if (!positive(p.qty) || p.qty > MAX_QTY)
    sizeError('Укажите количество', 'Конструктор принимает от 1 до ' + MAX_QTY + ' штук в одной позиции.')
  if (textProblem(p.decor)) sizeError('Не указан декор', 'Укажите цвет или артикул материала.', 'material')
  if (textProblem(p.note, false))
    sizeError('Проверьте примечание', 'Уберите служебные символы или сократите текст.', 'number')
  if (!validThickness(p))
    sizeError(
      'Укажите толщину плиты',
      isFibre(p) ? 'Для оргалита укажите 3,2 мм.' : 'Выберите толщину ЛДСП из списка.',
      'material',
    )
  if (p.source?.unsupported)
    out.push({
      level: 'ask',
      field: 'material',
      title: 'Уточните данные бланка',
      detail: p.source.unsupported,
    })
  if (/мдф|mdf|фанера|хдф|hdf|^(?:стекло|зеркало|металл)$/iu.test(p.decor.trim())) {
    out.push({
      level: 'ask',
      field: 'material',
      title: 'Уточните формат материала',
      detail: 'Автоматическая проверка формата доступна для ЛДСП и оргалита.',
    })
  } else if (!isFibre(p) && validThickness(p)) {
    const problem = decorProblem(p.decor, p.thickness)
    if (problem) out.push({ level: 'ask', field: 'material', title: 'Уточните декор', detail: problem })
  }
  if (
    /(?:^|\s)(?:[rр]\s*\d|радиус|скос|фрезеров|вырез|паз(?:\s|$)|под углом|наклонный рез|скруглен|криволин|закруглен)/iu.test(
      p.note,
    )
  ) {
    out.push({
      level: 'ask',
      field: 'number',
      title: 'Проверьте дополнительные работы',
      detail: 'Приложите отдельный эскиз. Конструктор рисует только прямоугольную заготовку и сверление.',
    })
  }
}
function checkEdges(p: Cut, out: Concern[]) {
  const values = sides.map((s) => p.edges[s])
  const hasEdge = values.some(Boolean)
  const ask = (title: string, detail: string) => out.push({ level: 'ask', field: 'edge', title, detail })
  const options = availableEdges(p)
  const invalid = sides.find((s) => !options.includes(p.edges[s]))
  if (invalid)
    out.push({
      level: 'error',
      field: 'edge',
      side: invalid,
      title: 'Кромка не подходит к плите',
      detail:
        sideTitle[invalid] +
        ' выбрана кромка ' +
        p.edges[invalid] +
        '. Исправьте обработку или толщину. В размер эта кромка не включена.',
    })
  if (!p.edgeConfirmed) {
    if (hasEdge)
      ask('Уточните стороны с кромкой', 'Подтвердите торцы на чертеже. Отступы от кромки пока не проверены.')
    else ask('Уточните обработку торцов', 'Выберите кромку или подтвердите, что она не нужна.')
  }
  if (hasEdge && textProblem(p.edgeColor))
    out.push({
      level: 'error',
      field: 'edge',
      title: 'Укажите цвет кромки',
      detail: 'Выберите цвет в тон детали или укажите другой декор.',
    })
  if (values.includes('L') && p.thickness === 8)
    ask('Согласуйте кромку L', 'Для ЛДСП 8 мм возможность такой обработки нужно уточнить у производства.')
  if (values.includes('V') && p.thickness === 32)
    ask(
      'Уточните наличие кромки V',
      'На склейку 16 + 16 мм нужна широкая кромка 2 мм. Цвет и наличие подтверждает производство.',
    )
  const { left, right, top, bottom } = p.edges
  if (narrow(p) && ((left && right) || (top && bottom)))
    out.push({
      level: 'error',
      field: 'edge',
      side: top && bottom ? 'bottom' : 'right',
      title: 'Кромление узкой детали',
      detail:
        'При длине меньше 200 мм или ширине меньше 55 мм оставьте не более одной стороны по каждой оси.',
    })
}
export function validate(part: Cut, all: Cut[]): Concern[] {
  const out: Concern[] = []
  checkStock(part, all, out)
  checkEdges(part, out)
  checkDrills(part, out)
  return out.sort((a, b) => Number(a.level === 'ask') - Number(b.level === 'ask'))
}
