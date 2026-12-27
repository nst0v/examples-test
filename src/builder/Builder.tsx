import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  ArrowRight,
  FileSpreadsheet,
  Send,
  ChevronRight,
  Undo2,
  Redo2,
  Download,
  FileImage,
  TriangleAlert,
  CircleAlert,
} from 'lucide-react'
import { Palette, Swatch } from './Palette'
import { PartMenu } from './PartMenu'
import { Dimensions, LengthPitch, Report, stepFor } from './Summary'
import { Board } from './Board'
import { Modal, Controls } from './Controls'
import { blank, fmt, example, uid, type Step } from './base'
import { conflictExample, conflictExamples, refreshStarter } from './examples'
import { validate } from './rules'
import { operations } from './operations'
import { OrderForm } from './OrderForm'
import { saveFile, sketchName } from './orderFiles'
import { edgeMm, MAX_ID, validStoredPart, isFibre } from './limits'
import { placeDrill } from './placement'
import type { Customer, Cut, Side, Concern } from './types'
import { drawingSvg, drawingJpeg } from './drawingExport'

type Order = { parts: Cut[]; current: string; demo: boolean }
type Dialog =
  'palette' | 'new' | 'load' | 'rules' | 'check' | 'export' | 'drawing' | 'examples' | 'error' | null
const cacheKey = 'dsp.builder.v1'
function start(parts: Cut[], demo = false): Order {
  return { parts, current: parts[0].key, demo }
}
function read() {
  try {
    const o = JSON.parse(localStorage.getItem(cacheKey) || 'null') as Order & { demoVersion?: number }
    if (
      Array.isArray(o?.parts) &&
      o.parts.length > 0 &&
      o.parts.length <= MAX_ID &&
      o.parts.every(validStoredPart) &&
      new Set(o.parts.map((part) => part.key)).size === o.parts.length
    ) {
      if (
        o.demo === true &&
        o.demoVersion === undefined &&
        o.parts.length === 1 &&
        o.current === o.parts[0].key
      )
        return { ...o, parts: [refreshStarter(o.parts[0])] }
      return o
    }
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
  const [hole, setHole] = useState(''),
    [place, setPlace] = useState(false)
  const [panel, setPanel] = useState<Dialog>(null),
    [err, setErr] = useState(''),
    [working, setWorking] = useState(false)
  const [customer, setCustomer] = useState(noContacts)
  const [removed, setRemoved] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  const [local, setLocal] = useState(true)
  const history = useRef<{ past: Order[]; future: Order[] }>({ past: [], future: [] })
  const upload = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Cut[]>([])
  const [pack, setPack] = useState<boolean | undefined>()
  const [placeError, warnPlacement] = useState(false)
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
      // Remember the upgrade even if someone later enters the original coordinates by hand.
      localStorage.setItem(cacheKey, JSON.stringify(order.demo ? { ...order, demoVersion: 2 } : order))
      setLocal(true)
    } catch {
      setLocal(false)
    }
  }, [order])
  const checks = useMemo(() => parts.map((part) => ({ part, list: validate(part, parts) })), [parts])
  const warnings = checks.filter((v) => v.list.length)
  const alerts = checks.find((v) => v.part.key === p.key)!.list
  const blocking = warnings.some((v) => v.list.some((a) => a.level === 'error'))
  const selected = step === 'holes' && !place ? (p.holes.find((h) => h.key === hole) ?? p.holes[0])?.key : ''
  const focusStep = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      requestAnimationFrame(() => {
        const active = document.querySelector<HTMLElement>('.step.active')
        const layout = active?.closest<HTMLElement>('.cb-layout')
        if (!active || !layout) return
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          active.scrollIntoView({ block: 'start' })
          return
        }
        // Aim at the final header position, excluding the rows still folding above it.
        const inset = parseFloat(getComputedStyle(layout).scrollPaddingTop)
        let top =
          active.getBoundingClientRect().top - layout.getBoundingClientRect().top + layout.scrollTop - inset
        for (let prev = active.previousElementSibling; prev; prev = prev.previousElementSibling) {
          top -= prev.querySelector('.step-body')!.getBoundingClientRect().height
          for (const fold of prev.querySelectorAll('.step-fold')) {
            top += fold.firstElementChild!.scrollHeight - fold.clientHeight
          }
        }
        layout.scrollTo({ top, behavior: 'smooth' })
      })
    }
  }
  const scrollHome = () => {
    document.querySelector('.cb-layout')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }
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
    const id = stepFor(issue)
    mode(id)
    close()
    if (!issue) scrollHome()
    else if (issue.hole) {
      requestAnimationFrame(() => {
        const bore = sheet.current?.querySelector<HTMLButtonElement>('.cb-bore.cb-selected')
        bore?.focus({ preventScroll: true })
        if (window.matchMedia('(max-width:760px) and (max-height:610px)').matches) {
          sheet.current?.scrollIntoView({ block: 'start' })
        } else focusStep()
      })
    } else
      requestAnimationFrame(() => {
        const area = document.getElementById('step-' + id)
        const fields = Array.from(area?.querySelectorAll<HTMLLabelElement>('.cb-field') ?? [])
        const target =
          (issue.field === 'note'
            ? area?.querySelector<HTMLInputElement>('input[aria-label="Примечание"]')
            : null) ??
          fields
            .find((f) => f.textContent?.includes(issue.title))
            ?.querySelector<HTMLElement>('input,select') ??
          area?.querySelector<HTMLElement>('[aria-invalid=true]') ??
          area?.querySelector<HTMLElement>('input,select,button')
        target?.focus()
      })
  }
  function commit(o: Order) {
    setRemoved('')
    history.current = { past: [...history.current.past.slice(-49), order], future: [] }
    setOrder(o)
  }
  function changeOrder(o: Order) {
    commit(o)
    mode('size')
    scrollHome()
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
    setRemoved('')
    setOrder(other)
    setPlace(false)
  }
  function remove() {
    const rest = parts.filter((v) => v.key !== p.key)
    commit(start(rest.length ? rest : [blank()], !!rest.length && demo))
    setRemoved('Деталь № ' + (p.id || '—') + ' удалена')
    mode('size')
  }
  useEffect(() => {
    if (!removed) return
    const timer = window.setTimeout(() => setRemoved(''), 8000)
    return () => window.clearTimeout(timer)
  }, [removed])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (panel || e.defaultPrevented) return
      if (place && e.key === 'Escape') setPlace(false)
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')
      )
        return
      if (e.code === 'KeyZ' || e.code === 'KeyY') {
        e.preventDefault()
        undo(e.code === 'KeyY' || e.shiftKey)
      }
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  })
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
    scrollHome()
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
    setPanel(warnings.length ? 'check' : 'export')
  }
  async function downloadDrawing() {
    setWorking(true)
    try {
      if (alerts.some((a) => a.level === 'error')) throw new Error('Сначала исправьте ошибки детали.')
      saveFile((alerts.length ? 'Черновик — ' : '') + sketchName(p), await drawingJpeg(p))
    } catch (e) {
      fail(e)
    } finally {
      setWorking(false)
    }
  }
  const shaped = panel === 'drawing' && operations(p.note).shape
  const preview = panel === 'drawing' && (!shaped || p.holes.length) ? drawing(p) : null
  const drawingError = alerts.find((a) => a.level === 'error')
  const sample = demo && (
    <button className="sample" onClick={() => setPanel('examples')}>
      Пример
    </button>
  )
  const setCurrentHole = (key: string) => {
    mode('holes')
    setHole(key)
    focusStep()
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
          <h1>Конструктор деталей</h1>
        </div>
        <div className="toolbar">
          <button className="textbtn rules-link" onClick={() => setPanel('rules')}>
            Правила
          </button>
          <button className="quiet new-order" onClick={() => setPanel('new')}>
            <Plus />
            <span>Новый заказ</span>
          </button>
          <button
            className="quiet upload"
            aria-label="Открыть Excel"
            aria-disabled={working}
            onClick={() => {
              if (!working) upload.current?.click()
            }}
          >
            <FileSpreadsheet />
            <span>Открыть Excel</span>
          </button>
          <button
            className="secondary download"
            aria-label="Оформить заказ"
            disabled={working}
            onClick={openExport}
          >
            <Send />
            <span>
              Оформить<span className="long"> заказ</span>
            </span>
          </button>
        </div>
      </header>
      <main className="cb-layout">
        <section className="workspace" aria-label="Вид детали">
          <div className="cb-head">
            <div className="pick-title">
              <PartMenu
                p={p}
                checks={checks}
                select={select}
                remove={remove}
                add={add}
                fresh={() => setPanel('new')}
                examples={() => setPanel('examples')}
              />
              {sample}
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
              <button className="sketch-button" aria-haspopup="dialog" onClick={() => setPanel('drawing')}>
                <Download aria-hidden="true" />
                <span>Скачать эскиз</span>
              </button>
            </div>
          </div>
          <div ref={sheet} className="cb-sheet">
            <Board
              p={p}
              alerts={alerts}
              step={step}
              side={side}
              selectEdge={(s) => {
                setSide(s)
                mode('edge')
                focusStep()
              }}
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
          <div className="measurements">
            <Dimensions p={p} />
            {place ? (
              <p className={'place-hint' + (placeError ? ' error' : '')} role="status">
                {placeError
                  ? 'Слишком близко к краю. Выберите точку внутри детали.'
                  : 'Нажмите на деталь в точке сверления.'}
              </p>
            ) : (
              <Report p={p} alerts={alerts} show={(issue) => select(p.key, issue)} />
            )}
          </div>
          <footer className="tray">
            {removed ? (
              <div className="undo-removal" role="status">
                {removed}
                <button
                  className="textbtn"
                  onClick={() => {
                    undo()
                    document.querySelector<HTMLButtonElement>('.cb-title')?.focus()
                  }}
                >
                  Отменить
                </button>
              </div>
            ) : (
              <span className="part-count">{quantity(parts.length)}</span>
            )}
            {sample}

            <div ref={tray} className="tray-scroll" style={{ position: 'relative' }}>
              {checks.map(({ part: c, list }) => (
                <button
                  aria-label={
                    'Деталь № ' + (c.id || '—') + (list[0] ? ' · ' + list[0].title : '') + ' в заказе'
                  }
                  className="token"
                  key={c.key}
                  onClick={() => select(c.key)}
                  aria-pressed={c.key === p.key}
                >
                  <Swatch value={c.decor} />№ {c.id || '—'}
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
        </section>
        <aside className="inspector" aria-label="Параметры детали">
          <Controls
            key={p.key}
            alerts={alerts}
            show={(issue) => select(p.key, issue)}
            p={p}
            step={step}
            side={side}
            setSide={setSide}
            position={hole}
            pick={setHole}
            update={update}
            switchStep={(s) => {
              mode(s)
              focusStep()
            }}
            place={place}
            setPlace={(on) => {
              setPlace(on)
              if (!on) return focusStep()
              if (!window.matchMedia('(max-width: 760px)').matches) return
              // Finish scrolling before the next tap can set a drill coordinate.
              const showSheet =
                window.matchMedia('(max-height: 610px)').matches &&
                !document.activeElement?.matches(':focus-visible')
              const target = showSheet ? sheet.current : document.getElementById('trigger-holes')
              target?.scrollIntoView({ block: 'start', behavior: 'instant' })
            }}
            openPalette={() => setPanel('palette')}
            finish={() => setPanel('check')}
          />
        </aside>
      </main>
      {!local && <div role="alert">Браузер не смог сохранить черновик. Скачайте заказ перед закрытием.</div>}
      {panel === 'palette' && (
        <Modal title="Палитра ЛДСП" close={close} wide>
          <Palette
            value={p.decor}
            thickness={p.thickness}
            close={close}
            edit={(decor) => {
              if (decor !== p.decor) update({ decor })
              close()
            }}
          />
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
          <p>Выбор примера заменит текущий черновик. Изменения можно отменить.</p>
          <button className="secondary" onClick={() => changeOrder(start([example()], true))}>
            Полка с четырьмя отверстиями
          </button>
          <div className="conflict-examples">
            <h3>Примеры с ошибками</h3>
            <p className="hint">
              Размеры перенесены из бланков и эскизов. Исправьте ошибки, чтобы оформить заказ.
            </p>
            {conflictExamples.map(([id, title]) => (
              <button key={id} onClick={() => changeOrder(start([conflictExample(id)], true))}>
                <b>№ {id} ·</b> <span>{title}</span> <ChevronRight />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {panel === 'load' && (
        <Modal title={'В бланках ' + quantity(pending.length)} close={close}>
          <p>
            Распил и кромки будут загружены из Excel. Отверстия из отдельных эскизов нужно ввести вручную.
            Контакты не переносятся.
          </p>
          {(pack === undefined || (!demo && pack !== customer.pack)) && (
            <p className="warn">
              {pack === undefined
                ? 'Упаковка не указана или отличается в бланках. Проверьте её перед выгрузкой.'
                : 'Условия упаковки отличаются. При добавлении сохранится выбор текущего заказа.'}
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
      {panel === 'rules' && (
        <Modal title="Правила производства" close={close}>
          <p>Проверяются прямоугольные детали. Другие операции и наличие декоров уточните у производства.</p>
          <p>
            В бланке указывайте размеры распила в целых миллиметрах. На эскизе показаны размеры после
            кромления.
          </p>
          <p>
            Для крепежа от края с кромкой L или D до центра нужно минимум 8,5 мм, с V — 10 мм. Отступ 8,5 мм
            от края без кромки не допускается. По ширине шаг в одном ряду кратен 32 мм, кроме петель. По длине
            кратность 32 мм проверяется как рекомендация.
          </p>
          <p>
            Если каналы сверления с разных поверхностей пересекаются на чертеже, согласуйте соединение с
            производством. Штатное соединение эксцентрика Ø15 со штоком Ø8 × 34 учтено.
          </p>
          <p>
            Номер и количество до 9999, до 120 отверстий на детали — ограничения конструктора. В одном бланке
            30 строк.
          </p>
          <p>
            Обозначения кромки в бланке Excel
            <br />
            {(['L', 'D', 'V'] as const).map((k) => k + ' — ' + fmt(edgeMm(k)) + ' мм').join(', ')}
          </p>
          <p>
            В общей инструкции L указана как 0,45 мм. Здесь используется 0,4 мм по разделу «Кромка» и
            онлайн-бланку.
          </p>
          <p>
            На эскизе задавайте размеры в одном ряду от одной базы. Например, при ширине 270 мм укажите отступ
            55 мм и шаг 160 мм.
          </p>
          <p>
            Фото не распознаются автоматически. Проверьте читаемость размеров и совпадение номера детали с
            бланком. Вопросительные знаки рядом с размерами нужно уточнить даже при верной сумме.
          </p>
          <nav aria-label="Правила ДСП Комплект">
            {[
              ['Бланки и размеры', 'instrukcii.html'],
              ['Распил', 'raspil_dsp.html'],
              ['Кромка', 'naneseniekromki.html'],
              ['Сверление', 'i_prisadka.html'],
              ['Отступы', 'otstup-8mm.html'],
              ['Пример размерной цепочки', 'images/prav-neprav1.gif'],
              ['Нечитаемый эскиз № 21', 'img/i-5.jpg'],
              ['Прайс-листы', 'ceni.html'],
              ['Система 32 (PDF)', 'System_32.pdf'],
            ].map(([label, path]) => (
              <a href={'https://dspkomplekt.ru/' + path} target="_blank" rel="noreferrer" key={path}>
                {label}
              </a>
            ))}
          </nav>
        </Modal>
      )}
      {panel === 'check' && (
        <Modal title={warnings.length ? 'Что нужно проверить' : 'Проверка заказа'} close={close}>
          {blocking && (
            <p>
              Исправьте ошибки, чтобы скачать файлы или оформить заказ. Выберите строку для перехода к детали.
            </p>
          )}
          {!warnings.length ? (
            <>
              <p>
                В заказе {quantity(parts.length)}. Обязательные проверки пройдены. Сверьте эскизы с проектом.
              </p>
              <LengthPitch parts={parts} />
            </>
          ) : (
            <div className="order-list">
              {warnings.map(({ part: v, list }) => (
                <div key={v.key}>
                  <h3>Деталь № {v.id || '—'}</h3>
                  {list.map((a, i) => (
                    <button onClick={() => select(v.key, a)} key={i}>
                      {a.level === 'error' ? (
                        <CircleAlert className="danger" />
                      ) : (
                        <TriangleAlert className="warn" />
                      )}
                      <span>
                        <b className={a.level}>
                          {a.title}
                          {a.hole && ' · № ' + (1 + v.holes.findIndex((h) => h.key === a.hole))}
                        </b>
                        <small>{a.detail}</small>
                        {a.hole && <span className="show-hole">Показать отверстие</span>}
                      </span>
                      <ChevronRight />
                    </button>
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
            <button className={warnings.length ? 'secondary' : 'cta'} onClick={() => setPanel('export')}>
              {warnings.length ? 'Скачать черновик' : 'К оформлению'}
              <ArrowRight />
            </button>
          )}
        </Modal>
      )}
      {panel === 'drawing' && (
        <Modal title="Скачать эскиз" close={close} wide>
          {preview?.src && <img className="sheet-preview" src={preview.src} alt={'Эскиз детали ' + p.id} />}
          {drawingError ? (
            <>
              <p role="alert" className="error">
                {drawingError.title}. {drawingError.detail}
              </p>
              <button className="cta" onClick={() => select(p.key, drawingError)}>
                {drawingError.hole ? 'Показать отверстие' : 'Перейти к ошибке'} <ArrowRight />
              </button>
            </>
          ) : preview?.src ? (
            <>
              {shaped ? (
                <p>
                  Здесь показано только сверление прямоугольной заготовки. Для формы детали нужен отдельный
                  эскиз.
                </p>
              ) : (
                !!alerts.length && <p>Есть замечания. Эскиз только для сверки.</p>
              )}
              <button className="cta" disabled={working} onClick={() => void downloadDrawing()}>
                <FileImage />
                Скачать JPEG
              </button>
            </>
          ) : shaped && !p.holes.length ? (
            <p role="status">
              Для этой детали нужен отдельный эскиз формы. Конструктор рисует только прямоугольную заготовку и
              сверление.
            </p>
          ) : (
            <p>{preview?.message}</p>
          )}
        </Modal>
      )}
      {panel === 'export' && (
        <OrderForm
          parts={parts}
          customer={customer}
          edit={setCustomer}
          close={close}
          draft={warnings.length > 0}
          blocking={blocking}
        />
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
