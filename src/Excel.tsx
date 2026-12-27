import { FileSpreadsheet } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { mm } from './calculations'
import { finish } from './checks'
import type { Part } from './model'
import { order } from './order'

const header = [
  '№',
  'Вдоль текстуры',
  'Поперёк текстуры',
  'Кол-во',
  'Толщина',
  'Сложность',
  'Цвет детали',
  'Цвет кромки',
  'Вдоль B',
  'Вдоль C',
]
const col = 'ABCDEFGHIJ'
export function Excel({ part: p, cell }: { part: Part; cell: string }) {
  const active = col.indexOf(cell[0])
  const scroll = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLTableCellElement>(null)
  useLayoutEffect(() => {
    if (scroll.current && target.current) {
      scroll.current.scrollLeft =
        target.current.offsetLeft - (scroll.current.clientWidth - target.current.offsetWidth) / 2
    }
  }, [cell])
  const { b, c } = finish(p)
  const book = order.books.find((b) => b.book === p.book)
  return (
    <section className="sheet">
      <div className="sheet-top">
        <FileSpreadsheet size={19} />
        <strong>{book?.file}</strong> <span>Лист «1»</span>
        <span className="address">{cell}</span>
      </div>
      <div
        className="sheet-scroll"
        ref={scroll}
        role="region"
        aria-label="Оригинал строки, прокручивается по горизонтали"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th>
                <span className="visually-hidden">Строка</span>
              </th>
              {header.map((name, i) => (
                <th key={name} className={i === active ? 'active' : ''} scope="col">
                  {col[i]}
                </th>
              ))}
            </tr>
            <tr>
              <th>9‑10</th>
              {header.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th className="active" scope="row">
                {p.row}
              </th>
              {p.cells.map((v, i) => (
                <td
                  key={i}
                  ref={i === active ? target : undefined}
                  className={i === active ? 'selected-cell' : ''}
                  aria-label={col[i] + p.row + ' — ' + (v ?? 'пусто')}
                >
                  {v}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <dl className="facts">
        <div>
          <dt>Материал {p.decorRow ? '· G' + p.decorRow : ''}</dt>
          <dd>{p.decor || 'Уточнить'}</dd>
        </div>
        <div>
          <dt>Толщина {p.thicknessRow ? '· E' + p.thicknessRow : ''}</dt>
          <dd>
            {p.thickness ? mm(p.thickness) + (p.thicknessRow !== p.row ? ' по группе' : '') : 'Уточнить'}
          </dd>
        </div>
        <div>
          <dt>По указанным кромкам</dt>
          <dd>{p.b && p.c ? mm(b) + ' × ' + mm(c) : 'Нет габаритов'}</dd>
        </div>
      </dl>
      <p className="subtle">
        Пильные размеры указаны в миллиметрах. Кромки из I увеличивают размер C, из J — размер B. Пустые
        ячейки показаны как в исходной строке.
      </p>
    </section>
  )
}
