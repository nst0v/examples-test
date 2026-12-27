import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Files,
  FileSpreadsheet,
  Image,
  List,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  ScanLine,
  TriangleAlert,
  DraftingCompass,
  Undo2,
} from 'lucide-react'
import { order, positions, context, type Position } from './order'
import { mm, pieces, plural, withTrial } from './calculations'
import { finish, sawSize, type Finding } from './checks'
import { compare, type Comparison } from './geometry'
import { Diagram } from './Diagram'
import { Drawing } from './Drawing'
import { Photo } from './Photo'
import { Excel } from './Excel'
import { Dialog, Editor, Sources, Questions, TotalsPanel, type Question } from './Dialogs'

const statuses = {
  error: { text: 'Расхождение', filter: 'Расхождения', Icon: CircleX },
  ask: { text: 'Уточнить', filter: 'Уточнить', Icon: TriangleAlert },
  ok: { text: 'Совпадает', filter: 'Совпадает', Icon: CircleCheck },
}
const tabs = [
  { id: 'compare', title: 'Сравнение', Icon: ScanLine },
  { id: 'photo', title: 'Фото', Icon: Image },
  { id: 'excel', title: 'Строка Excel', Icon: FileSpreadsheet },
  { id: 'drawing', title: 'Чертёж', Icon: DraftingCompass },
] as const
type Tab = (typeof tabs)[number]['id']
type Status = keyof typeof statuses
type Filter = 'all' | Status
type Panel = 'questions' | 'sources' | 'totals' | 'parts' | null
const labels = { questions: 'Вопросы', sources: 'Источники', totals: 'Сверка итогов', parts: 'Детали заказа' }
const filters: Filter[] = ['all', 'error', 'ask', 'ok']
const filtered = (filter: Filter) => positions.filter((v) => filter === 'all' || v.status === filter)
function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    return JSON.parse(localStorage.getItem('dsp.v1.' + key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
function persist(key: string, value: unknown) {
  try {
    localStorage.setItem('dsp.v1.' + key, JSON.stringify(value))
  } catch {
    /* Session state still works when storage is disabled. */
  }
}

function StatusMark({ status, iconOnly = false }: { status: Status; iconOnly?: boolean }) {
  const { Icon, text } = statuses[status]
  return (
    <span className={'status ' + status + (iconOnly ? ' icon-only' : '')}>
      <Icon size={18} />
      <span className={iconOnly ? 'visually-hidden' : ''}>{text}</span>
    </span>
  )
}

function PartList({
  filter,
  select,
  active,
  onFilter,
}: {
  filter: Filter
  select: (p: Position) => void
  active?: string
  onFilter: (v: Filter) => void
}) {
  const list = filtered(filter)
  return (
    <>
      <div className="filters" role="group" aria-label="Фильтр деталей">
        {filters.map((f) => {
          const Icon = f === 'all' ? List : statuses[f].Icon
          return (
            <button key={f} onClick={() => onFilter(f)} aria-pressed={f === filter}>
              <Icon className={f} size={16} />
              {f === 'all' ? 'Все' : statuses[f].filter}
              <span>{filtered(f).length}</span>
            </button>
          )
        })}
      </div>
      {!list.length && (
        <div className="empty">
          <p>По фильтру нет деталей</p>
          <button className="btn" onClick={() => onFilter('all')}>
            Показать все
          </button>
        </div>
      )}
      {order.books.map(({ book }) => {
        const group = list.filter((v) => v.part.book === book)
        if (!group.length) return null
        const decor = group[0].part.decor
        const code = decor.match(/[HНW]\s?\d{3,4}\s?ST\d+/i)?.[0]
        const name = decor
          .replace(code ?? '', '')
          .trim()
          .replace(/^./, (c) => c.toUpperCase())
        return (
          <section className="material" key={book}>
            <h3>
              <span className={'swatch ' + (code?.startsWith('W') ? 'white' : 'wood')} aria-hidden="true" />
              <span>
                {name || 'Декор не указан'}
                <small>
                  Часть {book}
                  {code ? ' · ' + code : ''}
                </small>
              </span>
            </h3>
            <ul>
              {group.map((v) => {
                const { part: p, key, status } = v
                return (
                  <li key={key}>
                    <button
                      onClick={() => select(v)}
                      aria-current={key === active ? 'true' : undefined}
                      className="part-row"
                    >
                      <span className="part-num">№ {p.id || '—'}</span>
                      <span>
                        {p.b ?? '—'} × {p.c ?? '—'}
                      </span>
                      <span className="qty">{p.qty ?? '—'} шт.</span>
                      <StatusMark status={status} iconOnly />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </>
  )
}

function Evidence({ finding: f }: { finding: Finding }) {
  return (
    <div className="evidence">
      <dl>
        <div>
          <dt>{f.location}</dt>
          <dd>{f.original}</dd>
        </div>
        <div>
          <dt>{f.confidence}</dt>
          <dd>{f.calculation}</dd>
        </div>
      </dl>
      <a target="_blank" rel="noreferrer" href={f.url}>
        {f.source}
        <ArrowUpRight size={16} />
      </a>
    </div>
  )
}

const validCut = (value: string) => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 2040
function Trial({
  p,
  m,
  value,
  change,
}: {
  p: Position
  m: Comparison
  value: string
  change: (v: string | null) => void
}) {
  const valid = validCut(value)
  return (
    <div className="trial">
      <div className="trial-fields">
        <label htmlFor="trial">Проба C{p.part.row}</label>
        <div className="sized-input">
          <input
            inputMode="numeric"
            id="trial"
            autoComplete="off"
            value={value}
            aria-invalid={!valid}
            aria-describedby="trial-result"
            onChange={(e) => change(e.target.value)}
          />
          <span>мм</span>
        </div>
        <button className="btn quiet" onClick={() => change(null)}>
          <RotateCcw />
          Сбросить
        </button>
      </div>
      <div role="status" id="trial-result">
        {valid ? (
          <>
            <strong>
              {value} + {mm(m.thickness)} = {mm(m.ready)} ≈ {mm(Math.round(m.ready))}
            </strong>
            <p>Четыре кромки D. Вариант не утверждён. Исходная строка и итоги не меняются.</p>
          </>
        ) : (
          <span className="error">Введите целое число от 1 до 2040. Показаны исходные размеры.</span>
        )}
      </div>
    </div>
  )
}
function Orientation({ position: { part, sketch, findings } }: { position: Position }) {
  if (!sketch) return null
  const [main] = findings
  const direction = findings.find((f) => f.key === 'direction')
  const { x, y, swapAxesForXls } = sketch.drawing
  if (main.key === 'step')
    return (
      <p className="orientation">
        {main.original}. {main.calculation}
      </p>
    )
  if (direction) return <p className="orientation">{direction.detail}</p>
  if (!swapAxesForXls) return null
  const ready = finish(part)
  return (
    <p className="orientation">
      На фото {x} × {mm(y)}. При повороте на 90° — {y} × {mm(x)}. По бланку с кромкой {mm(ready.b)} ×{' '}
      {mm(ready.c)}.
    </p>
  )
}
function Workbench({
  position: v,
  items,
  edit,
}: {
  position: Position
  items: Question[]
  edit: (q: Question) => void
}) {
  const { part, sketch, findings } = v
  const [main, ...others] = findings
  const [tab, setTab] = useState<Tab>(sketch ? 'compare' : 'excel')
  const [evidence, setEvidence] = useState(false)
  const [value, setValue] = useState<string | null>(null)
  const trial = value !== null
  const valid = trial && validCut(value)
  const original = sketch ? compare(part, sketch) : null
  const m = sketch && valid ? compare(withTrial(part, Number(value)), sketch) : original
  const cell =
    sketch && m
      ? m.axis.toUpperCase() + part.row
      : (main.location.match(/[A-J]\d+/g)?.find((a) => a.slice(1) === String(part.row)) ?? 'B' + part.row)
  const canTry =
    original?.axis === 'c' && original.code === 'DD' && part.cells[9] === 'DD' && main.key === 'overflow'
  const tabBar = useRef<HTMLDivElement>(null)
  const tryButton = useRef<HTMLButtonElement>(null)
  function startTrial(keyboard: boolean) {
    if (!original) return
    setValue(String(sawSize(original.target, original.code)))
    setTab('compare')
    window.scrollTo({ top: 0 })
    if (keyboard)
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>('#trial')
        input?.focus()
        input?.select()
      })
  }
  function updateTrial(next: string | null) {
    setValue(next)
    if (next === null) requestAnimationFrame(() => tryButton.current?.focus({ preventScroll: true }))
  }
  function changeTab(next: Tab) {
    setTab(next)
    if (!tabBar.current?.contains(document.activeElement)) {
      tabBar.current
        ?.querySelectorAll('button')
        [tabs.findIndex((t) => t.id === next)]?.focus({ preventScroll: true })
    }
    if ((tabBar.current?.getBoundingClientRect().top ?? 0) < 0) window.scrollTo({ top: 0 })
  }
  function ask(f: Finding, primary = false) {
    if (!f.question) return null
    const key = v.key + '-' + f.key
    const existing = items.find((i) => i.key === key)
    return (
      <button
        className={'btn ' + (primary ? 'primary' : '')}
        onClick={() => edit(existing ?? { key, title: 'Деталь № ' + (part.id || '—'), text: f.question })}
      >
        {existing ? <Pencil /> : <Plus />}
        {existing ? 'Изменить вопрос' : 'Добавить вопрос'}
      </button>
    )
  }
  const changed = trial && valid && tab === 'compare' && m
  const uncertain = main.key === 'step' || main.key === 'eccentric'
  const title = changed
    ? m.matches
      ? 'Ширина совпадает после округления'
      : m.outside > 0
        ? 'Ось выходит за край'
        : 'Ширина расходится с эскизом'
    : main.title
  const remaining = others.map((o) => (o.key === 'offset' ? o.detail : o.title + '.')).join(' ')
  const detail = changed ? remaining || `С кромкой получается ${mm(m.ready)}.` : main.detail
  return (
    <>
      {sketch && (
        <div ref={tabBar} className="tabs" role="group" aria-label="Вид детали">
          {tabs.map(({ id, title, Icon }) => (
            <button key={id} onClick={() => changeTab(id)} aria-pressed={tab === id}>
              <Icon size={17} />
              {title}
            </button>
          ))}
        </div>
      )}
      <div className="work-content">
        <div className="conclusion">
          <h2>{title}</h2>
          <p>{detail}</p>
        </div>
        {tab === 'compare' && m && original && sketch && (
          <>
            {trial && <Trial p={v} m={m} value={value} change={updateTrial} />}
            <div className="comparison">
              <Diagram model={m} trial={valid} uncertain={uncertain} photo={() => changeTab('photo')} />
              <Photo sketch={sketch} open={() => changeTab('photo')} />
            </div>
            <div className="proof">
              <div className="formula">
                <button className="source-link" onClick={() => changeTab('excel')}>
                  <FileSpreadsheet size={17} />
                  {cell}
                  <span>
                    {mm(original.cut)}
                    <ArrowUpRight size={14} />
                  </span>
                </button>
                {valid ? (
                  <span>Проба · {mm(m.cut)}</span>
                ) : m.thickness > 0 ? (
                  <span>
                    + {m.code === 'DD' ? '2 × 0,8 мм' : mm(m.thickness)} = <strong>{mm(m.ready)}</strong>
                  </span>
                ) : (
                  <span>Размер по бланку</span>
                )}
              </div>
              <strong className={'difference ' + (m.matches ? 'ok' : uncertain ? 'ask' : 'error')}>
                {m.matches ? (
                  <>
                    <Check size={17} />
                    {sketch.drawing.swapAxesForXls ? 'Поворот 90° · ' : ''}
                    {mm(m.ready)} ≈ {mm(m.target)}
                  </>
                ) : m.diff > 0 ? (
                  'Не хватает ' + mm(m.diff)
                ) : (
                  'Больше на ' + mm(-m.diff)
                )}
              </strong>
            </div>
          </>
        )}
        {tab === 'excel' && <Excel part={part} cell={cell} />}
        {tab === 'photo' && sketch && <Photo sketch={sketch} />}
        {tab === 'drawing' && sketch && <Drawing part={part} sketch={sketch} />}
        {sketch && tab === 'compare' && <Orientation position={v} />}
        <div className="work-actions">
          <button
            className="btn quiet rules"
            onClick={() => setEvidence(!evidence)}
            aria-expanded={evidence}
            aria-controls="calculation"
          >
            Как проверили
            <ChevronDown />
          </button>
          <div className="spacer" />
          {tab !== 'compare' && sketch && (
            <button className="btn" onClick={() => changeTab('compare')}>
              К сравнению
            </button>
          )}
          {canTry && original && !trial && (
            <button ref={tryButton} className="btn try" onClick={(e) => startTrial(e.detail === 0)}>
              <Calculator />
              Проверить вариант
            </button>
          )}
          {ask(main, true)}
        </div>
        <div hidden={!evidence} id="calculation" className="main-evidence">
          <Evidence finding={main} />
          {canTry && original && (
            <p>
              Пильный размер при четырёх кромках D — {original.target} − {mm(original.thickness)} ={' '}
              {mm((original.target * 10 - original.thickness * 10) / 10)} ≈{' '}
              {mm(sawSize(original.target, original.code))}.
            </p>
          )}
          {sketch && (
            <p className="subtle">
              Номер на фото совпадает с A{part.row}. Размеры прочитаны вручную. {sketch.reading}{' '}
              {sketch.writtenQuantity === null
                ? 'Количество экземпляров не указано. Общий пункт доступен в «Вопросах».'
                : ''}
            </p>
          )}
        </div>
      </div>
      {others.length > 0 && (
        <section className="more">
          <h3>
            Что ещё проверить <span>{others.length}</span>
          </h3>
          {others.map((f) => (
            <details key={f.key}>
              <summary>
                <StatusMark status={f.status} iconOnly />
                <span>{f.title}</span>
                <ChevronDown />
              </summary>
              <div className="extra-detail">
                <p>{f.detail}</p>
                <Evidence finding={f} />
                {ask(f)}
              </div>
            </details>
          ))}
        </section>
      )}
    </>
  )
}

export default function App() {
  const [filter, setFilter] = useState<Filter>(() => {
    const f = read<Filter>('filter', 'all')
    return filters.includes(f) ? f : 'all'
  })
  const [key, setKey] = useState(() =>
    read('selected', positions.find((p) => p.part.id === 7 && p.part.book === 2)?.key ?? positions[0]?.key),
  )
  const [panel, setPanel] = useState<Panel>(null)
  const [editor, setEditor] = useState<Question | null>(null)
  const [items, setItems] = useState<Question[]>(() => read('questions', []))
  const [undo, setUndo] = useState<Question | null>(null)
  const group = filtered(filter)
  const pos = group.find((v) => v.key === key) ?? group[0]
  const current = group.indexOf(pos)
  const part = pos?.part
  useEffect(() => {
    persist('questions', items)
  }, [items])
  useEffect(() => {
    persist('filter', filter)
    persist('selected', key)
  }, [filter, key])
  useEffect(() => {
    if (undo) {
      const t = setTimeout(() => setUndo(null), 7000)
      return () => clearTimeout(t)
    }
  }, [undo])
  function choose(p: Position) {
    setKey(p.key)
    setPanel(null)
    window.scrollTo({ top: 0 })
  }
  const list = (
    <PartList
      filter={filter}
      active={pos?.key}
      select={choose}
      onFilter={(v) => {
        setFilter(v)
        const next = filtered(v)
        if (!next.some((n) => n.key === key) && next.length) setKey(next[0].key)
        window.scrollTo({ top: 0 })
      }}
    />
  )
  const save = (q: Question) => {
    if (items.some((i) => i.key === q.key)) setItems(items.map((i) => (i.key === q.key ? q : i)))
    else {
      setItems([...items, q])
      if (!panel) setUndo(q)
    }
    setEditor(null)
  }
  return (
    <>
      <header className="bar">
        <div className="bar-content">
          <div className="identity">
            <h1>Проверка заказа</h1>
            <span>ДСП Комплект</span>
          </div>
          <div className="overview">
            {plural(positions.length, 'позиция', 'позиции', 'позиций')} · {pieces(order.parts)} шт.
          </div>
          <nav aria-label="Заказ">
            <button className="btn quiet" aria-label="Сверка итогов" onClick={() => setPanel('totals')}>
              <Calculator />
              <span>Сверка итогов</span>
            </button>
            <button className="btn quiet" aria-label="Источники" onClick={() => setPanel('sources')}>
              <Files />
              <span>Источники</span>
            </button>
            <button
              className="btn questions-btn"
              aria-label={'Вопросы ' + items.length}
              onClick={() => {
                setUndo(null)
                setPanel('questions')
              }}
            >
              <MessageSquareText />
              <span>Вопросы </span>
              <b>{items.length}</b>
            </button>
          </nav>
        </div>
      </header>
      <main>
        <aside className="rail">
          <h2>Детали заказа</h2>
          {list}
        </aside>
        <article className="workspace">
          {pos ? (
            <>
              <div className="part-heading">
                <button
                  className="select-part"
                  onClick={() => setPanel('parts')}
                  aria-label={'Выбрать деталь · № ' + part.id}
                >
                  <List />
                  Деталь № {part.id || '—'}
                  <ChevronDown />
                </button>
                <h2>Деталь № {part.id || '—'}</h2>
                <StatusMark status={pos.status} />
                <div className="part-meta">
                  <span>Часть {part.book}</span>
                  <span>
                    {part.b ?? '—'} × {part.c ?? '—'} мм
                  </span>
                  <span>{part.qty ?? '—'} шт.</span>
                </div>
                <div className="arrows">
                  <button
                    aria-label="Предыдущая деталь"
                    disabled={current <= 0}
                    onClick={() => choose(group[current - 1])}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    aria-label="Следующая деталь"
                    disabled={current >= group.length - 1}
                    onClick={() => choose(group[current + 1])}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
              <Workbench key={pos.key} position={pos} items={items} edit={setEditor} />
            </>
          ) : (
            <div className="empty">
              <h2>{positions.length ? 'По фильтру нет деталей' : 'Нет заполненных позиций'}</h2>
              {positions.length > 0 && (
                <button className="btn" onClick={() => setFilter('all')}>
                  Показать все
                </button>
              )}
            </div>
          )}
        </article>
      </main>
      <footer>
        <span>{context}</span>
        <span>Демо WebPrizma</span>
      </footer>
      {panel && (
        <Dialog title={labels[panel]} close={() => setPanel(null)} wide={panel === 'totals'}>
          {panel === 'parts' ? (
            <div className="list-dialog">{list}</div>
          ) : panel === 'sources' ? (
            <Sources />
          ) : panel === 'totals' ? (
            <TotalsPanel />
          ) : (
            <Questions items={items} change={setItems} edit={setEditor} />
          )}
        </Dialog>
      )}
      {editor && (
        <Dialog
          title={items.some((i) => i.key === editor.key) ? 'Изменить вопрос' : 'Добавить вопрос'}
          close={() => setEditor(null)}
        >
          <Editor
            q={editor}
            save={save}
            close={() => setEditor(null)}
            existing={items.some((i) => i.key === editor.key)}
          />
        </Dialog>
      )}
      {undo && (
        <div className="toast" role="status">
          Вопрос добавлен
          <button
            className="btn quiet"
            onClick={() => {
              setItems(items.filter((i) => i.key !== undo.key))
              setUndo(null)
            }}
          >
            <Undo2 />
            Отменить
          </button>
        </div>
      )}
    </>
  )
}
