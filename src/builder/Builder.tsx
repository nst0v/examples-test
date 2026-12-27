import { useEffect, useRef, useState } from 'react'
import {
  Plus,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Download,
  ChevronDown,
  ChevronRight,
  List,
  PlusCircle,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  Scan,
  FileImage,
  TriangleAlert,
  CircleAlert,
  Check,
  ListChecks,
  Pencil,
  Layers,
  MoreHorizontal,
} from 'lucide-react'
import { Board } from './Board'
import { Modal, Text, Controls } from './Controls'
import { blank, example, samples, uid, needsDrawing, type Step } from './base'
import { validate } from './rules'
import type { Customer, Cut, Side, Concern } from './types'
import { drawingSvg, drawingJpeg } from './drawingExport'

const tabs: { id: Step; name: string }[] = [
  { id: 'size', name: 'Размеры' },
  { id: 'edge', name: 'Кромка' },
  { id: 'holes', name: 'Отверстия' },
]
type Order = { parts: Cut[]; current: string; demo: boolean }
type Dialog =
  | 'new'
  | 'load'
  | 'actions'
  | 'list'
  | 'check'
  | 'export'
  | 'drawing'
  | 'delete'
  | 'examples'
  | 'error'
  | null
const cacheKey = 'dsp.builder.v1'
function start(parts: Cut[], demo = false): Order {
  return { parts, current: parts[0].key, demo }
}
function read() {
  try {
    const o = JSON.parse(localStorage.getItem(cacheKey) || 'null') as Order
    if (
      o?.parts?.length &&
      o.parts.every(
        (c) =>
          c.key &&
          c.edges &&
          Array.isArray(c.holes) &&
          typeof c.decor === 'string' &&
          typeof c.note === 'string',
      )
    )
      return o
  } catch {}
  return start([example()], true)
}
const quantity = (n: number) =>
  n +
  ' ' +
  (n % 10 === 1 && n % 100 !== 11
    ? 'деталь'
    : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
      ? 'детали'
      : 'деталей')
function saveFile(name: string, data: Blob) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(data)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
const noContacts: Customer = { name: '', phone: '', email: '', pack: true }
function drawing(p: Cut) {
  try {
    return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(drawingSvg(p)) }
  } catch (e) {
    return { message: e instanceof Error ? e.message : 'Эскиз недоступен' }
  }
}
function unique(list: Concern[]) {
  return list.filter((a, i) => list.findIndex((x) => x.title === a.title && x.detail === a.detail) === i)
}
export function Builder() {
  const [order, setOrder] = useState<Order>(read)
  const { parts, demo } = order,
    p = parts.find((v) => v.key === order.current) ?? parts[0]
  const [step, setStep] = useState<Step>('size'),
    [side, setSide] = useState<Side>('top')
  const [hole, setHole] = useState(''),
    [place, setPlace] = useState(false)
  const [panel, setPanel] = useState<Dialog>(null),
    [err, setErr] = useState(''),
    [working, setWorking] = useState(false)
  const [customer, setCustomer] = useState(noContacts)
  const [local, setLocal] = useState(true)
  const history = useRef<{ past: Order[]; future: Order[] }>({ past: [], future: [] })
  const upload = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Cut[]>([])
  const [out, setOut] = useState('')
  const tray = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = tray.current
    const current = el?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (el && current) el.scrollLeft = current.offsetLeft - el.clientWidth / 2 + current.clientWidth / 2
  }, [p.key])
  useEffect(() => {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(order))
      setLocal(true)
    } catch {
      setLocal(false)
    }
  }, [order])
  const checks = parts.map((part) => ({ part, list: validate(part, parts) }))
  const warnings = checks.filter((v) => v.list.length)
  const alerts = checks.find((v) => v.part.key === p.key)!.list
  const problem = alerts[0]
  const blocking = warnings.some((v) => v.list.some((a) => a.level === 'error'))
  const selected = step === 'holes' && !place ? (p.holes.find((h) => h.key === hole) ?? p.holes[0])?.key : ''
  const mode = (s: Step) => {
    setPlace(false)
    setStep(s)
  }
  const close = () => {
    setPending([])
    setPanel(null)
  }
  function select(key: string, issue?: Concern) {
    setOrder({ ...order, current: key })
    setHole(issue?.hole ?? '')
    setSide(issue?.side ?? 'top')
    mode(issue?.field === 'holes' ? 'holes' : issue?.field === 'edge' ? 'edge' : 'size')
    close()
    window.scrollTo({ top: 0 })
  }
  function commit(o: Order) {
    history.current = { past: [...history.current.past.slice(-49), order], future: [] }
    setOrder(o)
  }
  function changeOrder(o: Order) {
    commit(o)
    mode('size')
    close()
    setSide('top')
    setHole('')
    setPending([])
    setCustomer(noContacts)
  }
  function undo(redo = false) {
    const { past, future } = history.current
    const other = (redo ? future : past).pop()
    if (!other) return
    ;(redo ? past : future).push(order)
    setOrder(other)
    setPlace(false)
  }
  function update(data: Partial<Cut>) {
    commit({ ...order, parts: parts.map((v) => (v.key === p.key ? { ...v, ...data } : v)) })
  }
  function add(copy = false) {
    const id = Math.max(0, ...parts.map((v) => (Number.isSafeInteger(v.id) ? v.id : 0))) + 1
    const item = copy
      ? { ...p, key: uid(), id, source: undefined, holes: p.holes.map((h) => ({ ...h, key: uid() })) }
      : { ...blank(id), decor: p.decor, thickness: p.thickness || 16 }
    const group = parts.concat(item)
    commit({ ...order, parts: group, current: item.key, demo: false })
    setHole('')
    mode('size')
    close()
  }
  async function load(files: File[]) {
    if (!files.length) return
    setWorking(true)
    try {
      const { parseBook } = await import('./excel')
      const loaded: Cut[] = []
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) throw new Error('Файл больше 10 МБ.')
        const rows = parseBook(new Uint8Array(await file.arrayBuffer()), file.name)
        for (const row of rows) loaded.push({ ...row, key: uid() })
      }
      if (!loaded.length) throw new Error('В выбранных файлах нет деталей.')
      setPending(loaded)
      setPanel('load')
    } catch (error) {
      fail(error)
    } finally {
      setWorking(false)
    }
  }
  function fail(e: unknown) {
    setErr(e instanceof Error ? e.message : 'Не удалось обработать файл.')
    setPanel('error')
  }
  function openExport() {
    setOut('')
    setPanel(warnings.length ? 'check' : 'export')
  }
  async function download(what: 'xls' | 'zip' | 'jpg') {
    setWorking(true)
    try {
      if (what === 'jpg') {
        saveFile('Деталь ' + p.id + '.jpg', await drawingJpeg(p))
        return
      }
      const { writeBooks } = await import('./excel')
      const books = writeBooks(parts, customer)
      const draft = warnings.length > 0 || !customer.name.trim() || !customer.phone.trim()
      if (what === 'xls' && books.length === 1) {
        saveFile(
          (draft ? 'Черновик — ' : '') + books[0].name,
          new Blob([books[0].bytes.slice().buffer], { type: 'application/vnd.ms-excel' }),
        )
      } else {
        const { zipSync } = await import('fflate')
        const files: Record<string, Uint8Array> = {}
        for (const book of books) files[book.name] = book.bytes
        if (what === 'zip') {
          for (const part of parts.filter(needsDrawing)) {
            try {
              files['Эскизы/Деталь ' + part.id + '.jpg'] = new Uint8Array(
                await (await drawingJpeg(part)).arrayBuffer(),
              )
            } catch (e) {
              throw new Error(
                'Деталь № ' + part.id + '. ' + (e instanceof Error ? e.message : 'Эскиз недоступен.'),
              )
            }
          }
        }
        const bytes = zipSync(files, { level: 1 })
        saveFile(
          (draft ? 'Черновик' : 'Заказ') + ' на распил.zip',
          new Blob([bytes.slice().buffer], { type: 'application/zip' }),
        )
      }
      setOut(what === 'xls' ? 'Сохранены только бланки. Эскизы скачиваются с заказом.' : 'Архив подготовлен.')
    } catch (e) {
      fail(e)
    } finally {
      setWorking(false)
    }
  }
  const preview = panel === 'drawing' ? drawing(p) : null
  const count = parts.filter(needsDrawing).length
  const damaged = alerts.filter((a) => a.title === problem?.title && a.detail === problem.detail).length
  const summary =
    damaged === 2 && problem?.title === 'Центр отверстия за краем'
      ? 'Два отверстия за краем детали'
      : problem?.title
  const setCurrentHole = (key: string) => {
    mode('holes')
    setHole(key)
  }
  return (
    <>
      <input
        hidden
        ref={upload}
        type="file"
        multiple
        accept=".xls,.xlsx"
        aria-label="Выберите бланки Excel"
        onChange={(e) => {
          void load(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <b>ДСП Комплект</b>
          <span>Конструктор деталей</span>
        </div>
        <div className="toolbar">
          <button className="quiet" onClick={() => setPanel('new')}>
            <Plus />
            <span>Новый заказ</span>
          </button>
          <button
            className="secondary"
            aria-label="Открыть Excel"
            disabled={working}
            onClick={() => upload.current?.click()}
          >
            <FileSpreadsheet />
            <span>Открыть Excel</span>
          </button>
          <button className="cta" disabled={working} onClick={openExport}>
            <Download />
            <span>
              Скачать<span className="long"> заказ</span>
            </span>
          </button>
        </div>
      </header>
      <main className="cb-layout">
        <section className="workspace" aria-label="Вид детали">
          <div className="cb-head">
            <div className="pick-title">
              <button className="cb-title" onClick={() => setPanel('list')}>
                Деталь № {p.id || '—'}
                <ChevronDown />
              </button>
              {demo && (
                <button className="sample" onClick={() => setPanel('examples')}>
                  Пример
                </button>
              )}
            </div>
            <div className="mini-tools">
              <button
                className="icon"
                aria-label="Отменить действие"
                title="Отменить"
                disabled={!history.current.past.length}
                onClick={() => undo()}
              >
                <Undo2 />
              </button>
              <button
                className="icon"
                aria-label="Вернуть действие"
                title="Вернуть"
                disabled={!history.current.future.length}
                onClick={() => undo(true)}
              >
                <Redo2 />
              </button>
              <i />
              <button className="quiet" aria-label="Эскиз для печати" onClick={() => setPanel('drawing')}>
                <Scan />
                <span>Эскиз</span>
              </button>
              <button className="icon" aria-label="Действия с деталью" onClick={() => setPanel('actions')}>
                <MoreHorizontal />
              </button>
            </div>
          </div>
          <div className="cb-sheet">
            <Board
              p={p}
              alerts={alerts}
              step={step}
              side={side}
              selectEdge={(s) => {
                setSide(s)
                mode('edge')
              }}
              selectHole={setCurrentHole}
              selected={selected ?? ''}
              allowNew={place}
              createHole={(h) => {
                update({ holes: p.holes.concat(h) })
                setCurrentHole(h.key)
              }}
            />
            <div className="canvas-hint">
              {place
                ? 'Нажмите в точке сверления'
                : step === 'edge'
                  ? 'Выберите сторону детали'
                  : step === 'holes' && p.holes.length
                    ? 'Выберите отверстие на детали'
                    : 'Готовый размер с кромкой, мм'}
            </div>
          </div>
          <button
            className={'report ' + (problem?.level ?? 'good')}
            onClick={() => (problem ? select(p.key, problem) : setPanel('check'))}
          >
            {problem?.level === 'error' ? <CircleAlert /> : problem ? <TriangleAlert /> : <CheckCircle2 />}
            <span aria-live="polite">
              <strong>{summary ?? 'По этой детали замечаний нет'}</strong>
              {problem && <small>{problem.detail}</small>}
            </span>
            <ChevronRight />
          </button>
        </section>
        <aside className="inspector">
          <h1>Параметры детали</h1>
          <div className="tabs" role="group" aria-label="Настройка детали">
            {tabs.map((t) => (
              <button key={t.id} aria-pressed={t.id === step} onClick={() => mode(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
          <Controls
            key={p.key}
            p={p}
            step={step}
            side={side}
            setSide={setSide}
            position={hole}
            pick={setHole}
            update={update}
            switchStep={mode}
            place={place}
            setPlace={setPlace}
            finish={() => setPanel('check')}
          />
        </aside>
      </main>
      <footer className="tray">
        <button className="quiet list" onClick={() => setPanel('list')}>
          <List />
          {quantity(parts.length)}
        </button>
        <div ref={tray} className="tray-scroll" style={{ position: 'relative' }}>
          {checks.map(({ part: c, list }) => (
            <button
              className="token"
              key={c.key}
              onClick={() => select(c.key)}
              aria-pressed={c.key === p.key}
            >
              <span className={'chip cb-' + samples(c.decor)} />№ {c.id || '—'}
              {list.length > 0 && <i className={list[0].level} />}
            </button>
          ))}
          <button
            className="icon add"
            aria-label="Добавить деталь"
            title="Добавить деталь"
            onClick={() => add()}
          >
            <Plus />
          </button>
        </div>
        <button className="quiet check-order" onClick={() => setPanel('check')}>
          <ListChecks />
          Проверить заказ{warnings.length > 0 && <span>{warnings.length}</span>}
        </button>
      </footer>
      {!local && <div role="alert">Браузер не смог сохранить черновик. Скачайте заказ перед закрытием.</div>}
      {panel === 'list' && (
        <Modal title="Детали заказа" close={close}>
          <div className="order-list">
            {checks.map(({ part: v, list }) => (
              <button key={v.key} onClick={() => select(v.key)}>
                <span className={'chip cb-' + samples(v.decor)} />
                <span>
                  <b>
                    № {v.id || '—'} · {v.b || '—'} × {v.c || '—'} мм
                  </b>
                  <small>
                    {v.decor || 'Без декора'} · {v.qty} шт.
                  </small>
                </span>
                {list.length ? <TriangleAlert className="warn" /> : <Check />}
              </button>
            ))}
          </div>
          <button className="cta" onClick={() => add()}>
            <Plus />
            Добавить деталь
          </button>
          <button className="textbtn" onClick={() => setPanel('examples')}>
            Открыть пример
          </button>
        </Modal>
      )}
      {panel === 'actions' && (
        <Modal title={'Деталь № ' + (p.id || '—')} close={close}>
          <button className="quiet" onClick={() => add(true)}>
            <Copy />
            Создать копию
          </button>
          <button className="quiet" onClick={() => add()}>
            <PlusCircle />
            Добавить деталь
          </button>
          <button className="quiet" onClick={() => setPanel('new')}>
            <Pencil />
            Новый заказ
          </button>
          <button className="quiet" onClick={() => setPanel('examples')}>
            <Layers />
            Примеры
          </button>
          <button className="quiet danger" onClick={() => setPanel('delete')}>
            <Trash2 />
            Удалить деталь
          </button>
        </Modal>
      )}
      {panel === 'new' && (
        <Modal title="Новый заказ" close={close}>
          <p>Текущий черновик в этом браузере заменится. Если он нужен, сначала скачайте заказ.</p>
          <button className="cta" onClick={() => changeOrder(start([blank()]))}>
            Начать с чистого бланка
          </button>
          <button className="secondary" onClick={() => setPanel('examples')}>
            Открыть пример
          </button>
        </Modal>
      )}
      {panel === 'examples' && (
        <Modal title="Примеры" close={close}>
          <p>Готовые примеры с вручную заданными отверстиями. Выбор заменит текущий черновик.</p>
          <button className="secondary" onClick={() => changeOrder(start([example()], true))}>
            Полка с четырьмя отверстиями
          </button>
          <button className="secondary" onClick={() => changeOrder(start([example(true)], true))}>
            № 7 · Отверстия за краем
          </button>
        </Modal>
      )}
      {panel === 'delete' && (
        <Modal title={'Удалить деталь № ' + (p.id || '—') + '?'} close={close}>
          <button
            className="secondary danger"
            onClick={() => {
              const rest = parts.filter((v) => v.key !== p.key)
              const next = rest.length ? rest : [blank()]
              commit(start(next, !!rest.length && demo))
              mode('size')
              close()
            }}
          >
            Удалить
          </button>
          <button className="textbtn" onClick={close}>
            Отменить
          </button>
        </Modal>
      )}
      {panel === 'load' && (
        <Modal title={'В бланках ' + quantity(pending.length)} close={close}>
          <p>
            Распил и кромки будут загружены из Excel. Отверстия из отдельных эскизов нужно ввести вручную.
            Контакты не переносятся.
          </p>
          <button className="cta" onClick={() => changeOrder(start(pending))}>
            Заменить текущий заказ
          </button>
          {!demo && (
            <button
              className="secondary"
              onClick={() => {
                commit({ ...order, parts: parts.concat(pending), current: pending[0].key })
                mode('size')
                setPending([])
                close()
              }}
            >
              Добавить в текущий
            </button>
          )}
        </Modal>
      )}
      {panel === 'check' && (
        <Modal title={warnings.length ? 'Что нужно проверить' : 'Замечаний по деталям нет'} close={close}>
          {!warnings.length ? (
            <p>Проверено {quantity(parts.length)}. Перед отправкой сверьте эскизы с проектом.</p>
          ) : (
            <div className="order-list">
              {warnings.map(({ part: v, list }) => (
                <div key={v.key}>
                  <h3>Деталь № {v.id || '—'}</h3>
                  {unique(list).map((a, i) => (
                    <button onClick={() => select(v.key, a)} key={i}>
                      {a.level === 'error' ? (
                        <CircleAlert className="danger" />
                      ) : (
                        <TriangleAlert className="warn" />
                      )}
                      <span>
                        <b>{a.title}</b>
                        <small>{a.detail}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          <button
            className={warnings.length ? 'secondary' : 'cta'}
            onClick={() => {
              setOut('')
              setPanel('export')
            }}
          >
            {warnings.length ? 'Скачать черновик' : 'К скачиванию'}
            <ArrowRight />
          </button>
        </Modal>
      )}
      {panel === 'drawing' && (
        <Modal title="Эскиз для печати" close={close} wide>
          {preview?.src ? (
            <>
              <img className="sheet-preview" src={preview.src} alt={'Эскиз детали ' + p.id} />
              {!!alerts.length && <p>Есть замечания. Эскиз только для сверки.</p>}
              <button className="cta" disabled={working} onClick={() => void download('jpg')}>
                <FileImage />
                Скачать JPEG
              </button>
            </>
          ) : (
            <p>{preview?.message}</p>
          )}
        </Modal>
      )}
      {panel === 'export' && (
        <Modal title={warnings.length ? 'Скачать черновик' : 'Скачать заказ'} close={close}>
          <p>
            {quantity(parts.length)} · Эскизов — {count}. Новый XLS без макросов, исходники не меняются.
          </p>
          {warnings.length > 0 && (
            <p className="warn">
              В заказе остались вопросы. До согласования используйте файлы только для проверки.
            </p>
          )}
          <details>
            <summary>Контакты и упаковка</summary>
            <Text
              title="Фамилия и имя"
              edit={(name) => setCustomer({ ...customer, name })}
              value={customer.name}
            />
            <Text
              title="Телефон"
              edit={(phone) => setCustomer({ ...customer, phone })}
              value={customer.phone}
            />
            <Text
              title="Электронная почта"
              edit={(email) => setCustomer({ ...customer, email })}
              value={customer.email}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={customer.pack}
                onChange={(e) => setCustomer({ ...customer, pack: e.target.checked })}
              />
              Нужна упаковка
            </label>
          </details>
          {count > 0 && (
            <button className="cta" disabled={working || blocking} onClick={() => void download('zip')}>
              <Download />
              {working ? 'Подготовка…' : 'Excel и эскизы в ZIP'}
            </button>
          )}
          {count > 0 && blocking && (
            <small>Для выгрузки эскизов исправьте ошибки размеров и сверления.</small>
          )}
          <button
            className={count ? 'secondary' : 'cta'}
            disabled={working}
            onClick={() => void download('xls')}
          >
            <FileSpreadsheet />
            Скачать {count ? 'только ' : ''}Excel
          </button>
          {out && <p role="status">{out}</p>}
          <small>
            Без имени и телефона файл сохранится как черновик. Данные обрабатываются на этом устройстве.
          </small>
        </Modal>
      )}
      {panel === 'error' && (
        <Modal title="Проверьте данные" close={close}>
          <p role="alert">{err}</p>
          <button className="secondary" onClick={close}>
            Вернуться
          </button>
        </Modal>
      )}
    </>
  )
}
