import { useId, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, ChevronDown, Copy, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import {
  amount,
  cachedTotal,
  contribution,
  lineTotal,
  metrics,
  metricKeys,
  pieces,
  type Metric,
} from './calculations'
import { bookLabel, commonQuestions, context, order } from './order'

export function Dialog({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const heading = useId()
  const element = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = element.current!
    const trigger = document.activeElement as HTMLElement
    dialog.showModal()
    const field = dialog.querySelector<HTMLTextAreaElement>('textarea')
    field?.focus()
    return () => {
      dialog.close()
      trigger?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={element}
      aria-labelledby={heading}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-title">
          <h2 id={heading}>{title}</h2>
          <button className="square" onClick={close} aria-label="Закрыть">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export type Question = { key: string; title: string; text: string }
export function Editor({
  q,
  existing,
  save,
  close,
}: {
  q: Question
  existing: boolean
  save: (q: Question) => void
  close: () => void
}) {
  const [text, setText] = useState(q.text)
  return (
    <form
      className="dialog-content"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) save({ ...q, text: text.trim() })
      }}
    >
      <label className="field">
        {q.title}
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="subtle">Вопрос останется в черновике на этом устройстве. Отправки нет.</p>
      <div className="actions">
        <button type="button" className="btn quiet" onClick={close}>
          Отмена
        </button>
        <button className="btn primary" disabled={!text.trim()}>
          {existing ? <Check /> : <Plus />}
          {existing ? 'Сохранить' : 'Добавить в список'}
        </button>
      </div>
    </form>
  )
}

export function Questions({
  items,
  change,
  edit,
}: {
  items: Question[]
  change: (v: Question[]) => void
  edit: (v: Question) => void
}) {
  const [status, setStatus] = useState('')
  const [confirm, setConfirm] = useState(false)
  const content = items.map((q, i) => `${i + 1}. ${q.title}. ${q.text}`).join('\n\n')
  async function copy() {
    try {
      await navigator.clipboard.writeText(content)
      setStatus('Список скопирован')
    } catch {
      setStatus('Выделите и скопируйте текст вручную')
    }
  }
  return (
    <div className="dialog-content">
      <p className="subtle">Локальный черновик. Сообщения заказчику не отправляются.</p>
      {items.length === 0 ? (
        <div className="empty">
          <strong>Список пока пуст</strong>
          <p>Добавьте вопрос из проверки детали или выберите общий вопрос ниже.</p>
        </div>
      ) : (
        <>
          <ol className="questions">
            {items.map((q) => (
              <li key={q.key}>
                <div className="line">
                  <strong>{q.title}</strong>
                  <span className="spacer" />
                  <button
                    className="square"
                    onClick={() => edit(q)}
                    aria-label={'Изменить вопрос · ' + q.title}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="square"
                    onClick={() => {
                      change(items.filter((i) => i.key !== q.key))
                      setStatus('')
                      setConfirm(false)
                    }}
                    aria-label={'Удалить вопрос · ' + q.title}
                  >
                    <Trash2 />
                  </button>
                </div>
                <p>{q.text}</p>
              </li>
            ))}
          </ol>
          {confirm ? (
            <div className="actions">
              <strong>Удалить все вопросы?</strong>
              <button className="btn" onClick={() => setConfirm(false)}>
                Отмена
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  change([])
                  setStatus('')
                  setConfirm(false)
                }}
              >
                Удалить все
              </button>
            </div>
          ) : (
            <div className="actions">
              <button className="btn quiet" onClick={() => setConfirm(true)}>
                <RotateCcw />
                Сбросить черновик
              </button>
              <button className="btn primary" onClick={copy}>
                <Copy />
                Скопировать список
              </button>
            </div>
          )}
          <p role="status" className="success">
            {status}
          </p>
          {status.includes('вручную') && (
            <textarea
              value={content}
              rows={6}
              aria-label="Текст для копирования"
              readOnly
              onFocus={(e) => e.target.select()}
            />
          )}
        </>
      )}
      <h3>Общие вопросы по заказу</h3>
      {commonQuestions.map(({ key, title, detail, question }) => {
        const item = items.find((i) => i.key === key)
        return (
          <div key={key} className="common-question">
            <div>
              <strong>{title}</strong>
              <p>{detail}</p>
            </div>
            <button className="btn" onClick={() => edit(item ?? { key, title, text: question })}>
              {item ? <Pencil /> : <Plus />}
              {item ? 'Изменить' : 'Добавить'}
            </button>
          </div>
        )
      })}
    </div>
  )
}

export function TotalsPanel() {
  const [selected, setSelected] = useState<{ metric: Metric; book: number }>({ metric: 'area', book: 0 })
  const { book, metric } = selected
  const parts = order.parts.filter((p) => !book || p.book === book)
  const label = book ? bookLabel(book) : 'Вместе'
  const { address, factor } = metrics[metric]
  const detail = useRef<HTMLDivElement>(null)
  return (
    <div className="dialog-content totals">
      <p>
        Сравнение с сохранёнными результатами формул XLS. Перепроверьте отличающиеся суммы. Пробные размеры
        здесь не учитываются.
      </p>
      <div className="table-box" role="region" aria-label="Сверка итогов по книгам" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Показатель</th>
              <th>В бланке</th>
              <th>По строкам</th>
            </tr>
          </thead>
          {[0, ...order.books.map((b) => b.book)].map((n) => {
            const group = order.parts.filter((p) => !n || p.book === n)
            const books = order.books.filter((b) => !n || b.book === n)
            return (
              <tbody key={n}>
                <tr>
                  <th colSpan={3} scope="rowgroup">
                    {n ? bookLabel(n) : 'Вместе'} · {pieces(group)} шт.
                  </th>
                </tr>
                {metricKeys.map((m) => {
                  const saved = cachedTotal(books, m),
                    calc = lineTotal(group, m)
                  return (
                    <tr key={m} className={book === n && metric === m ? 'current' : ''}>
                      {[metrics[m].label + ' · ' + metrics[m].address, amount(saved, m), amount(calc, m)].map(
                        (s, i) => (
                          <td key={i}>
                            <button
                              className={i === 1 && saved !== calc ? 'different' : ''}
                              onClick={() => {
                                setSelected({ metric: m, book: n })
                                detail.current?.scrollIntoView({ block: 'nearest' })
                                detail.current?.focus({ preventScroll: true })
                              }}
                            >
                              {s}
                            </button>
                          </td>
                        ),
                      )}
                    </tr>
                  )
                })}
              </tbody>
            )
          })}
        </table>
      </div>
      <div className="total-detail" ref={detail} tabIndex={-1} aria-live="polite">
        <h3>
          {metrics[metric].label} · {label}
        </h3>
        <p className="subtle">
          {address} — значение, сохранённое Excel. Расчёт по строкам для каждой позиции
        </p>
        <p>
          <strong>
            {factor === 1e6
              ? 'B × C × D ÷ 1 000 000'
              : `(B × число ${metric} в I + C × число ${metric} в J) × D ÷ 1000`}
          </strong>
        </p>
        <div className="table-box" tabIndex={0} role="region" aria-label="Вклад строк">
          <table>
            <thead>
              <tr>
                <th>Деталь</th>
                <th>{factor === 1e6 ? 'мм²' : 'мм'}</th>
                <th>Вклад</th>
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => {
                const c = contribution(p, metric)
                return (
                  <tr key={p.book + '-' + p.row}>
                    <td>№ {p.id}</td>
                    <td>{c.expr}</td>
                    <td>{amount(c.value, metric)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={2}>Итого</th>
                <th>{amount(lineTotal(parts, metric), metric)}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      {order.templateJ7Formula && order.books[0]?.j7Zero && (
        <p className="subtle">
          В J7 эталона — формула остатка, в первой части заказа — число 0. Это различие версий бланка и на
          проверку изготовления не влияет.
        </p>
      )}
    </div>
  )
}

const forms: Record<string, string> = {
  'blank_dsp.xls':
    'Эталон распила ЛДСП, лист «1». В A11:J40 отведено 30 строк. В G22:G39 — правила и коды кромок. Семь демонстрационных позиций исключены из заказа.',
  'blank_pokraska_mdf.xls':
    'Фасады МДФ. В G указывают артикул, поверхность и фрезеровку, в H и I — обработку граней. R2R2 означает скругления. Эмаль габарит не меняет.',
  'blank-zakaza-dveri-kupe.xls':
    'Прямой шкаф. Проём, профиль, ручка, заполнение, направляющие и позиционеры. При комбинированном заполнении нужен эскиз каждой двери.',
  'price_kuhni.xls':
    'Прайс и заказ готовых корпусов. Листы «Прайс ПОЛКИ ВЕРХНИЕ», «Прайс СТОЛЫ» и «Прайс ПЕНАЛЫ». Выбор артикула, декора и количества по ценовой группе.',
}
const examples: Record<string, [string, string]> = {
  'correct-1.gif': [
    '№ 4 · Петли',
    'Указаны вид, количество, размеры и четыре центра Ø35 × 12. У петель шаг может отличаться от 32 мм. Размеры относятся к этому примеру.',
  ],
  'correct-2.gif': [
    '№ 15 · Фигурная деталь',
    'Читаются габариты 1700 × 1400 мм, выноски радиусов R200 и R400 и обозначения кромок D и L.',
  ],
  'correct-3.gif': [
    '№ 17 · Радиус и кромка',
    'Указаны три экземпляра, габариты 297 × 536 мм и R240. Толщина кромки 0,8 мм подписана числом рядом с линией.',
  ],
  'uncorrect-1.jpg': [
    '№ 21 · Нужны уточнения',
    'Контур и цифры бледные, часть пометок перекрывает размеры, есть знаки вопроса. Сумма 1810 + 760 = 2570 верна, но спорные размеры нужно подтвердить. Рисовать от руки можно.',
  ],
}
const references = [
  ['Бланки и правила заполнения', 'instrukcii.html'],
  ['Присадка и отверстия', 'i_prisadka.html'],
  ['Отступы от кромки', 'otstup-8mm.html'],
  ['Условия кромления', 'naneseniekromki.html'],
  ['Прайс ЛДСП', 'ceni.html'],
  ['Система 32 · PDF', 'System_32.pdf'],
]
export function Sources() {
  return (
    <div className="dialog-content sources">
      <p>{context}</p>
      <h3>Исходные файлы</h3>
      {order.books.map((b) => (
        <div className="file-row" key={b.book}>
          <strong>{b.file}</strong> · лист «1» · {pieces(order.parts.filter((p) => p.book === b.book))} шт. ·
          упаковка {b.packing.toLowerCase() || 'не указана'}
        </div>
      ))}
      <p>{order.photos.map((id) => id + '.jpg').join(', ')}</p>
      <p className="subtle">
        Номера, размеры, отверстия и кромки прочитаны с фотографий вручную. Программа сопоставляет номера с
        колонкой A, проверяет размерные цепочки и пересчитывает габариты, площадь и метраж.
      </p>
      <details>
        <summary>
          Бланки предприятия <ChevronDown />
        </summary>
        <p>Проверка рассчитана на распил ЛДСП. Строки образцов не входят в заказ.</p>
        {order.templates.map((f) => (
          <div key={f} className="file-row">
            <strong>{f}</strong>
            <p>{forms[f]}</p>
          </div>
        ))}
      </details>
      <details>
        <summary>
          Примеры оформления <ChevronDown />
        </summary>
        <p>Учебные листы исключены из заказа независимо от их номеров.</p>
        {order.examples.map((f) => (
          <figure key={f}>
            <figcaption>
              <strong>{examples[f][0]}</strong> · {f}
              <p>{examples[f][1]}</p>
            </figcaption>
            <img loading="lazy" src={'/media/' + f} alt={examples[f][0]} />
          </figure>
        ))}
      </details>
      <h3>Правила предприятия</h3>
      <p className="subtle">
        D — 0,8 мм. Для L использовано 0,4 мм по G34:G38 эталона и прайсу. В общей инструкции встречается
        0,45 мм. Одиночную тонкую кромку можно не вычитать. V — 2 мм для склейки 16 + 16 мм.
      </p>
      {references.map(([name, path]) => (
        <a href={'https://dspkomplekt.ru/' + path} target="_blank" rel="noreferrer" key={path}>
          {name}
          <ArrowUpRight size={16} />
        </a>
      ))}
    </div>
  )
}
