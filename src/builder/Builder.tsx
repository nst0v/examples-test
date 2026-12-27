import { useEffect, useRef, useState } from 'react'
import {
  Plus,
  ArrowRight,
  FileSpreadsheet,
  Download,
  ChevronDown,
  ChevronRight,
  List,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  Scan,
  FileImage,
  TriangleAlert,
  Check,
} from 'lucide-react'
import { displayIssue, Issue, steps, groupIssues, stepFor, summary } from './Overview'
import { Board } from './Board'
import { Modal, Controls } from './Controls'
import { blank, example, samples, uid, needsDrawing, type Step } from './base'
import { validate } from './rules'
import { Text } from './Inputs'
import { contactStatus, contactProblem, contactMax } from './fields'
import { MAX_ID, validStoredPart, isFibre } from './limits'
import { placeDrill } from './placement'
import type { Customer, Cut, Side, Concern } from './types'
import { drawingSvg, drawingJpeg } from './drawingExport'

type Order = { parts: Cut[]; current: string; demo: boolean }
type Dialog =
  'new' | 'load' | 'rules' | 'list' | 'check' | 'export' | 'drawing' | 'delete' | 'examples' | 'error' | null
const cacheKey = 'dsp.builder.v1'
function start(parts: Cut[], demo = false): Order {
  return { parts, current: parts[0].key, demo }
}
function read() {
  try {
    const o = JSON.parse(localStorage.getItem(cacheKey) || 'null') as Order
    if (
      Array.isArray(o?.parts) &&
      o.parts.length > 0 &&
      o.parts.length <= MAX_ID &&
      o.parts.every(validStoredPart) &&
      new Set(o.parts.map((part) => part.key)).size === o.parts.length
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
export function Builder() {
  const [order, setOrder] = useState<Order>(read)
  const { parts, demo } = order,
    p = parts.find((v) => v.key === order.current) ?? parts[0]
  const [step, setStep] = useState<Step>('size'),
    [side, setSide] = useState<Side>('top')
  const [allSides, setAllSides] = useState(false)
  const [menu, setMenu] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const title = useRef<HTMLButtonElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const accordion = useRef<HTMLDivElement>(null)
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
  const [pack, setPack] = useState<boolean | undefined>()
  const [placeError, warnPlacement] = useState(false)
  const contacts = contactStatus(customer)
  useEffect(() => {
    warnPlacement(false)
  }, [place, p.key])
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
  const checks = parts.map((part) => ({ part, list: validate(part, parts).map(displayIssue) }))
  const warnings = checks.filter((v) => v.list.length)
  const alerts = checks.find((v) => v.part.key === p.key)!.list
  const blocking = warnings.some((v) => v.list.some((a) => a.level === 'error'))
  const selected = step === 'holes' && !place ? (p.holes.find((h) => h.key === hole) ?? p.holes[0])?.key : ''
  useEffect(() => {
    if (!menu) return
    const dismiss = (e: Event) => {
      if (!actions.current?.contains(e.target as Node)) setMenu(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false)
        title.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  useEffect(() => {
    if (!deleted) return
    const timer = window.setTimeout(() => setDeleted(false), 8000)
    return () => window.clearTimeout(timer)
  }, [deleted])
  useEffect(() => {
    setAllSides(false)
  }, [p.key])
  useEffect(() => {
    const el = accordion.current
    if (!el) return
    const current = el.querySelector<HTMLElement>('.step.open')
    if (current)
      el.scrollTop = current.offsetTop + current.offsetHeight > el.clientHeight ? current.offsetTop : 0
  }, [step, p.key, place])
  const mode = (s: Step) => {
    setPlace(false)
    setStep(s)
  }
  function revealEditor() {
    const stage = document.querySelector('.cb-stage')
    const form = document.querySelector('.cb-form')
    const footer = document.querySelector('.next-action')
    if (!stage || !form || !footer || !matchMedia('(max-width:760px)').matches) return
    const excess = window.scrollY + form.getBoundingClientRect().bottom - footer.getBoundingClientRect().top
    const beforeDrawing = window.scrollY + stage.getBoundingClientRect().top
    const header = document.querySelector('.topbar')?.getBoundingClientRect().height ?? 0
    const offset = excess <= 0 ? 0 : excess <= header ? header : beforeDrawing
    window.scrollTo({ top: offset })
  }
  const openStep = (s: Step) => {
    if (s === 'edge' && step !== 'edge' && !allSides) {
      const problemSide = alerts.find((a) => a.field === 'edge' && a.level === 'error' && a.side)?.side
      if (problemSide) setSide(problemSide)
    }
    if (s === 'holes' && step !== 'holes' && !p.holes.some((h) => h.key === hole)) {
      const badHole = alerts.find((a) => a.hole && a.level === 'error')?.hole
      if (badHole) setHole(badHole)
    }
    mode(s)
    requestAnimationFrame(() => {
      document.getElementById('step-' + s)?.focus({ preventScroll: true })
      revealEditor()
    })
  }
  const close = () => {
    setMenu(false)
    setPending([])
    setPanel(null)
  }
  function select(key: string, issue?: Concern) {
    setOrder({ ...order, current: key })
    setHole(issue?.hole ?? '')
    setSide(issue?.field === 'edge' && issue.side ? issue.side : 'top')
    setAllSides(false)
    mode(stepFor(issue))
    close()
    window.scrollTo({ top: 0 })
    if (issue)
      requestAnimationFrame(() => {
        if (issue.hole) focusHole()
        else {
          const first = accordion.current?.querySelector<HTMLElement>(
            '.step.open :is(input, select)[aria-invalid=true]:not(:disabled)',
          )
          const target = first || document.getElementById('step-' + stepFor(issue))
          target?.focus({ preventScroll: true })
          target?.scrollIntoView({ block: 'nearest' })
        }
      })
  }
  function commit(o: Order) {
    setDeleted(false)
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
    setDeleted(false)
    ;(redo ? past : future).push(order)
    setOrder(other)
    setPlace(false)
  }
  function update(data: Partial<Cut>) {
    commit({ ...order, parts: parts.map((v) => (v.key === p.key ? { ...v, ...data } : v)) })
  }
  function add(copy = false) {
    const used = new Set(parts.map((v) => v.id))
    if (parts.length >= MAX_ID) {
      fail(new Error('В этом заказе закончились номера деталей. Начните новый заказ.'))
      return
    }
    let id = Math.max(0, ...used) + 1
    if (id > MAX_ID) {
      id = 1
      while (used.has(id)) id++
    }
    const item = copy
      ? { ...p, key: uid(), id, source: undefined, holes: p.holes.map((h) => ({ ...h, key: uid() })) }
      : {
          ...blank(id),
          decor: p.decor,
          thickness: p.thickness || (isFibre(p) ? 3.2 : 16),
          edgeConfirmed: isFibre(p),
        }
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
      const packs = new Set<boolean>()
      if (files.length > Math.ceil(MAX_ID / 30)) throw new Error('В одной загрузке слишком много файлов.')
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) throw new Error('Файл больше 10 МБ.')
        const meta: { pack?: boolean } = {}
        const rows = await file.arrayBuffer().then((buffer) => {
          try {
            return parseBook(new Uint8Array(buffer), file.name, meta)
          } catch (error) {
            throw new Error(
              file.name + ' · ' + (error instanceof Error ? error.message : 'Не удалось прочитать бланк.'),
            )
          }
        })
        if (meta.pack !== undefined) packs.add(meta.pack)
        for (const row of rows) loaded.push({ ...row, key: uid() })
      }
      if (!loaded.length) throw new Error('В выбранных файлах нет деталей.')
      if (loaded.length > MAX_ID) throw new Error('Слишком много деталей для одного заказа.')
      setPack(packs.size === 1 ? [...packs][0] : undefined)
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
        if (alerts.some((a) => a.level === 'error')) throw new Error('Сначала исправьте ошибки детали.')
        saveFile('Деталь ' + p.id + '.jpg', await drawingJpeg(p))
        return
      }
      if (blocking || contacts.invalid) throw new Error('Сначала исправьте выделенные поля.')
      const { writeBooks } = await import('./excel')
      const books = writeBooks(parts, {
        name: customer.name.trim(),
        phone: customer.phone.trim(),
        email: customer.email.trim(),
        pack: customer.pack,
      })
      const draft = warnings.length > 0 || !contacts.complete || (what === 'xls' && count > 0)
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
  const setCurrentHole = (key: string) => {
    mode('holes')
    setHole(key)
  }
  function focusHole() {
    document.querySelector<HTMLElement>('.cb-bore.cb-selected')?.focus({ preventScroll: true })
    revealEditor()
  }
  const showHole = (a: Concern) => {
    if (!a.hole) return
    setCurrentHole(a.hole)
    requestAnimationFrame(focusHole)
  }
  function selectEdge(s: Side) {
    setSide(s)
    setAllSides(false)
    mode('edge')
  }
  function action(dialog: Dialog) {
    setMenu(false)
    title.current?.focus()
    setPanel(dialog)
  }
  const next = steps[steps.findIndex((t) => t.id === step) + 1]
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
          <h1>Конструктор деталей</h1>
        </div>
        <div className="toolbar">
          <button className="rules-link" aria-haspopup="dialog" onClick={() => setPanel('rules')}>
            Правила
          </button>
          <button className="quiet new-order" onClick={() => setPanel('new')}>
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
          <button
            className="secondary download"
            aria-label="Скачать заказ"
            disabled={working}
            onClick={openExport}
          >
            <Download />
            <span>
              Скачать<span className="long"> заказ</span>
            </span>
          </button>
        </div>
      </header>
      <main className="cb-layout">
        <section
          className={'workspace' + (parts.length === 1 && !place ? ' single' : '')}
          aria-label="Вид детали"
        >
          <div className="cb-head">
            <div className="pick-title">
              <div className="part-actions" ref={actions}>
                <button
                  className="cb-title"
                  ref={title}
                  aria-expanded={menu}
                  aria-controls={menu ? 'part-menu' : undefined}
                  onClick={() => setMenu(!menu)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      setMenu(true)
                      requestAnimationFrame(() =>
                        actions.current?.querySelector<HTMLButtonElement>('.part-menu button')?.focus(),
                      )
                    }
                  }}
                >
                  Деталь № {p.id || '—'}
                  <ChevronDown />
                </button>
                {menu && (
                  <div
                    className="part-menu"
                    id="part-menu"
                    role="group"
                    aria-label="Действия с деталью"
                    onKeyDown={(e) => {
                      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
                      e.preventDefault()
                      const items = Array.from(e.currentTarget.querySelectorAll('button')).filter(
                        (b) => b.getClientRects().length,
                      )
                      const i = items.indexOf(e.target as HTMLButtonElement)
                      const dir = e.key === 'ArrowDown' ? 1 : -1
                      items[
                        e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? items.length - 1
                            : (i + dir + items.length) % items.length
                      ].focus()
                    }}
                  >
                    <button
                      onClick={() => {
                        add()
                        title.current?.focus()
                      }}
                    >
                      <Plus />
                      Добавить деталь
                    </button>
                    <button
                      onClick={() => {
                        add(true)
                        title.current?.focus()
                      }}
                    >
                      <Copy />
                      Дублировать
                    </button>
                    <button onClick={() => action('list')}>Детали заказа</button>
                    <button onClick={() => action('examples')}>Примеры</button>
                    <button className="mobile-order" onClick={() => action('new')}>
                      Новый заказ
                    </button>
                    <button className="remove" onClick={() => action('delete')}>
                      <Trash2 />
                      Удалить
                    </button>
                  </div>
                )}
              </div>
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
            </div>
          </div>
          <div className="cb-stage">
            <Board
              p={p}
              alerts={alerts}
              step={step}
              side={side}
              allSides={allSides}
              selectEdge={selectEdge}
              selectHole={setCurrentHole}
              selected={selected ?? ''}
              allowNew={place}
              createHole={(h) => {
                const newHole = placeDrill(p, h.x, h.y)
                if (!newHole) {
                  warnPlacement(true)
                  return
                }
                update({ holes: p.holes.concat(newHole) })
                setCurrentHole(newHole.key)
              }}
            />
          </div>
          <div className={'canvas-hint' + (place && placeError ? ' danger' : '')} aria-live="polite">
            {place ? (
              placeError ? (
                'Слишком близко к краю. Выберите точку внутри детали.'
              ) : (
                'Нажмите в точке сверления'
              )
            ) : (
              <>
                <span>
                  Готовый размер<span className="long"> с кромкой</span>, мм
                </span>
                {Object.values(p.edges).some(Boolean) && <span className="edge-key">Кромка</span>}
              </>
            )}
          </div>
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
          </footer>
          {deleted && (
            <div className="restore" role="status">
              Деталь удалена<button onClick={() => undo()}>Отменить</button>
            </div>
          )}
        </section>
        <aside className="inspector" aria-label="Параметры детали">
          <div className="steps" ref={accordion}>
            {steps.map((t, i) => {
              const open = t.id === step
              const issues = alerts.filter((a) => stepFor(a) === t.id)
              const group = groupIssues(issues)[0]
              const detail = summary(t.id, p)
              return (
                <section className={'step' + (open ? ' open' : '')} key={t.id}>
                  <h2>
                    <button
                      id={'step-' + t.id}
                      className="step-toggle"
                      aria-expanded={open}
                      aria-controls={'fields-' + t.id}
                      aria-describedby={
                        open ? undefined : 'summary-' + t.id + (group ? ' issue-' + t.id : '')
                      }
                      onClick={() => openStep(t.id)}
                      onKeyDown={(e) => {
                        const movement = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
                        if (!movement) return
                        e.preventDefault()
                        document
                          .getElementById('step-' + steps[(i + movement + steps.length) % steps.length].id)
                          ?.focus()
                      }}
                    >
                      <span aria-hidden="true" className="step-number">
                        {i + 1}
                      </span>
                      <span className="step-copy">
                        {t.name}
                        {!open && (
                          <span
                            aria-hidden="true"
                            className="step-summary"
                            id={'summary-' + t.id}
                            title={detail}
                          >
                            {detail}
                          </span>
                        )}
                      </span>
                      <ChevronDown />
                    </button>
                  </h2>
                  {!open && group && (
                    <div id={'issue-' + t.id}>
                      <Issue part={p} group={group} show={showHole} compact />
                    </div>
                  )}
                  <div id={'fields-' + t.id} hidden={!open} role="region" aria-labelledby={'step-' + t.id}>
                    {open && (
                      <Controls
                        key={p.key}
                        alerts={issues}
                        p={p}
                        step={step}
                        side={side}
                        allSides={allSides}
                        setAllSides={setAllSides}
                        setSide={selectEdge}
                        position={hole}
                        pick={setHole}
                        showHole={showHole}
                        update={update}
                        place={place}
                        setPlace={(v) => {
                          setPlace(v)
                          if (v) window.scrollTo({ top: 0 })
                        }}
                      />
                    )}
                  </div>
                </section>
              )
            })}
          </div>
          <div className="next-action">
            <button className="cta next" onClick={() => (next ? openStep(next.id) : setPanel('check'))}>
              {steps.find((t) => t.id === step)!.next}
              <ArrowRight />
            </button>
          </div>
        </aside>
      </main>
      {!local && (
        <div className="storage-error" role="alert">
          Браузер не смог сохранить черновик. Скачайте заказ перед закрытием.
        </div>
      )}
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
                {list.length ? (
                  <TriangleAlert className={list[0].level === 'error' ? 'danger' : 'warn'} />
                ) : (
                  <Check />
                )}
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
            className="secondary"
            onClick={() => {
              const rest = parts.filter((v) => v.key !== p.key)
              const next = rest.length ? rest : [blank()]
              commit(start(next, !!rest.length && demo))
              setDeleted(true)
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
          {pack === undefined && (
            <p className="warn">
              Упаковка не указана или отличается в бланках. Проверьте её перед выгрузкой.
            </p>
          )}
          <button
            className="cta"
            onClick={() => {
              changeOrder(start(pending))
              setCustomer({ ...noContacts, pack: pack ?? true })
            }}
          >
            Заменить текущий заказ
          </button>
          {!demo && (
            <button
              className="secondary"
              onClick={() => {
                if (parts.length + pending.length > MAX_ID) {
                  fail(new Error('Слишком много деталей для одного заказа.'))
                  return
                }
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

                  {groupIssues(list).map((group, i) => (
                    <div className="result" key={i}>
                      <Issue part={v} group={group} />
                      {group[0].hole ? (
                        <div className="issue-actions">
                          {group.map((a) => (
                            <button className="issue-link" key={a.hole} onClick={() => select(v.key, a)}>
                              Показать отверстие № {v.holes.findIndex((h) => h.key === a.hole) + 1}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <button className="issue-link" onClick={() => select(v.key, group[0])}>
                          К полю
                          <ChevronRight />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {blocking ? (
            <button
              className="cta"
              onClick={() => {
                const first = warnings.find((v) => v.list.some((a) => a.level === 'error'))!
                select(
                  first.part.key,
                  first.list.find((a) => a.level === 'error'),
                )
              }}
            >
              Перейти к ошибке <ArrowRight />
            </button>
          ) : (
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
          )}
        </Modal>
      )}
      {panel === 'rules' && (
        <Modal title="Правила производства" close={close}>
          <div className="references">
            <p>
              Проверяются прямоугольные детали. Другие операции и наличие декоров уточните у производства.
            </p>
            <p>
              Номер и количество до 9999, до 120 отверстий на детали — ограничения конструктора. В одном
              бланке 30 строк.
            </p>
            <nav aria-label="Правила ДСП Комплект">
              {[
                ['Бланки и размеры', 'instrukcii.html'],
                ['Распил', 'raspil_dsp.html'],
                ['Кромка', 'naneseniekromki.html'],
                ['Сверление', 'i_prisadka.html'],
                ['Отступы', 'otstup-8mm.html'],
                ['Прайс-листы', 'ceni.html'],
                ['Система 32 (PDF)', 'System_32.pdf'],
              ].map(([label, path]) => (
                <a href={'https://dspkomplekt.ru/' + path} target="_blank" rel="noreferrer" key={path}>
                  {label}
                </a>
              ))}
            </nav>
          </div>
        </Modal>
      )}
      {panel === 'drawing' && (
        <Modal title="Эскиз для печати" close={close} wide>
          {preview?.src ? (
            <>
              <img className="sheet-preview" src={preview.src} alt={'Эскиз детали ' + p.id} />
              {!!alerts.length && <p>Есть замечания. Эскиз только для сверки.</p>}
              <button
                className="cta"
                disabled={working || alerts.some((a) => a.level === 'error')}
                onClick={() => void download('jpg')}
              >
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
            <summary>Контакты и упаковка{contacts.invalid ? ' · проверьте поля' : ''}</summary>
            <Text
              title="Фамилия и имя"
              mode="text"
              len={contactMax.name}
              problem={contactProblem('name', customer.name)}
              edit={(name) => setCustomer({ ...customer, name })}
              value={customer.name}
            />
            <Text
              title="Телефон"
              mode="tel"
              len={contactMax.phone}
              problem={contactProblem('phone', customer.phone)}
              edit={(phone) => setCustomer({ ...customer, phone })}
              value={customer.phone}
            />
            <Text
              title="Электронная почта"
              mode="email"
              len={contactMax.email}
              problem={contactProblem('email', customer.email)}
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
            <button
              className="cta"
              disabled={working || blocking || contacts.invalid}
              onClick={() => void download('zip')}
            >
              <Download />
              {working ? 'Подготовка…' : 'Excel и эскизы в ZIP'}
            </button>
          )}
          {count > 0 && blocking && (
            <small>Для выгрузки эскизов исправьте ошибки размеров и сверления.</small>
          )}
          <button
            className={count ? 'secondary' : 'cta'}
            disabled={working || blocking || contacts.invalid}
            onClick={() => void download('xls')}
          >
            <FileSpreadsheet />
            Скачать {count ? 'только ' : ''}Excel
          </button>
          {out && <p role="status">{out}</p>}
          <small>
            {contacts.invalid
              ? 'Исправьте контакты перед скачиванием.'
              : !contacts.complete
                ? 'Без ФИО, телефона и почты получится черновик. '
                : ''}
            {count > 0 ? 'В отдельном Excel координат отверстий нет. ' : ''}
            Данные остаются на устройстве.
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
