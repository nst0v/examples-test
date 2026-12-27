import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Trash2, Plus, X } from 'lucide-react'
import type { Concern, Cut, Edge, Hole, Side } from './types'
import { sides } from './types'
import {
  availableEdges,
  canBand,
  edgeMm,
  finished,
  isFibre,
  MAX_HOLES,
  MAX_TEXT,
  MAX_ID,
  MAX_QTY,
  narrow,
  sheetThicknesses,
  stockLimits,
  validThickness,
} from './limits'
import { MaterialField } from './Palette'
import { drillTypes, holeBounds } from './drills'
import { firstDrill, drillConfig, placeDrill } from './placement'
import { StepHeader, stepFor, steps } from './Summary'
import { Num, Text } from './Inputs'
import { sideTitle, edgeTitle, fmt, ring, type Step } from './base'

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'cb-wide' : ''}
      onCancel={close}
      aria-labelledby="modal-heading"
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="cb-inner">
        <header>
          <h2 id="modal-heading">{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

type Props = {
  p: Cut
  alerts: Concern[]
  show: (issue: Concern) => void
  step: Step
  side: Side
  setSide: (s: Side) => void
  position: string
  pick: (key: string) => void
  update: (partial: Partial<Cut>) => void
  switchStep: (s: Step) => void
  place: boolean
  setPlace: (p: boolean) => void
  openPalette: () => void
  finish: () => void
}

function StepBody({ id, active, children }: { id: Step; active: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [present, setPresent] = useState(active)

  // Keep the outgoing fields only while the row is shrinking. An interrupted
  // transition must never unmount a step that has already been reopened.
  useLayoutEffect(() => {
    if (active) {
      setPresent(true)
      return
    }
    const motion = ref
      .current!.getAnimations()
      .find((a) => a instanceof CSSTransition && a.transitionProperty === 'grid-template-rows')
    if (!motion) {
      setPresent(false)
      return
    }
    const done = () => setPresent(false)
    motion.addEventListener('finish', done)
    motion.addEventListener('cancel', done)
    return () => {
      motion.removeEventListener('finish', done)
      motion.removeEventListener('cancel', done)
    }
  }, [active])

  return (
    <div
      ref={ref}
      id={'step-' + id}
      className="step-body"
      inert={!active}
      role="region"
      aria-labelledby={'trigger-' + id}
    >
      <div>{(active || present) && children}</div>
    </div>
  )
}

export function Controls(props: Props) {
  const { step, p, alerts, show, switchStep, finish } = props
  const container = useRef<HTMLDivElement>(null)
  const wasPlacing = useRef(false)
  useLayoutEffect(() => {
    if (step === 'holes' && wasPlacing.current !== props.place) {
      const area = document.getElementById('step-holes')
      const target = area?.querySelector<HTMLButtonElement>('.hole-row [aria-pressed=true], .secondary')
      target?.focus({ preventScroll: true })
    }
    wasPlacing.current = props.place
  }, [step, props.place])
  useEffect(() => {
    const el = container.current!
    const trigger = el.querySelector<HTMLButtonElement>('[aria-expanded="true"]')!
    el.scrollTop = trigger.offsetTop + trigger.offsetHeight > el.clientHeight ? trigger.offsetTop : 0
  }, [step])
  function advance() {
    if (step === 'holes') return finish()
    const next = step === 'size' ? 'edge' : 'holes'
    switchStep(next)
    document.getElementById('trigger-' + next)?.focus({ preventScroll: true })
  }
  return (
    <>
      <div className="steps" ref={container}>
        {steps.map(({ id }, index) => {
          const active = step === id
          const concerns = alerts.filter((a) => stepFor(a) === id)
          return (
            <section className={'step' + (active ? ' active' : '')} key={id}>
              <StepHeader
                index={index}
                active={active}
                alerts={concerns}
                p={p}
                show={show}
                expand={() => {
                  if (!active) switchStep(id)
                }}
              />
              <StepBody id={id} active={active}>
                <Fields {...props} step={id} alerts={concerns} />
              </StepBody>
            </section>
          )
        })}
      </div>
      <div className="step-action">
        <button className="cta next" onClick={advance}>
          {step === 'size' ? 'Далее: кромка' : step === 'edge' ? 'Далее: отверстия' : 'Проверить заказ'}
          <ArrowRight />
        </button>
      </div>
    </>
  )
}

function Fields({
  p,
  alerts,
  show,
  step,
  side,
  setSide,
  position,
  pick,
  update,
  place,
  setPlace,
  openPalette,
}: Props) {
  const size = finished(p)
  const limits = stockLimits(p)
  const fibre = p.thickness === 3.2 || (isFibre(p) && p.thickness === 0)
  const colour = fibre ? p.decor.replace(/(?:оргалит|двпо?)\s*[·-]?\s*/iu, '').trimStart() : p.decor
  const errors = alerts.filter((a) => a.level === 'error')
  const error = (title: string) => errors.find((a) => a.title === title)?.title
  const materialError = error('Не указан декор') ?? error('Вместо материала указаны работы')
  const noteReview = alerts.find((a) => a.field === 'note' && a.level === 'ask')
  const lengthIssue = (n: number, max: number) =>
    !n ? error('Проверьте размеры распила') : n > max ? error('Деталь больше листа') : undefined
  const sizeIssue = lengthIssue(p.b, limits.b) || lengthIssue(p.c, limits.c)
  const [materialTip, setTip] = useState('')
  useEffect(() => setTip(''), [p.decor, p.thickness])

  const thicknessValue = fibre && p.thickness === 0 ? 3.2 : p.thickness
  const chooseThickness = (value: string) => {
    const thickness = Number(value)
    if (thickness === 3.2) {
      if (!isFibre(p) && ('Оргалит · ' + p.decor).length > MAX_TEXT) {
        setTip(
          'Сократите название до ' +
            (MAX_TEXT - 'Оргалит · '.length) +
            ' символов, чтобы добавить пометку «Оргалит».',
        )
        return
      }
      update({
        thickness,
        decor: isFibre(p) ? p.decor : 'Оргалит' + (p.decor ? ' · ' + p.decor : ''),
        ...(!sides.some((s) => p.edges[s]) ? { edgeConfirmed: true } : {}),
      })
    } else if (sheetThicknesses.some((v) => v === thickness)) {
      update({
        thickness,
        ...(fibre
          ? { decor: p.decor.replace(/(?:оргалит|двпо?)\s*[·-]?\s*/iu, '').trim(), edgeConfirmed: false }
          : {}),
      })
    }
  }
  if (step === 'size')
    return (
      <div className="cb-form">
        {fibre ? (
          <Text
            title="Цвет ДВПО"
            problem={materialError}
            len={MAX_TEXT - 'Оргалит · '.length}
            value={colour}
            edit={(text) => update({ decor: 'Оргалит' + (text ? ' · ' + text : '') })}
            hint="Укажите цвет"
          />
        ) : (
          <MaterialField
            value={p.decor}
            edit={(decor) => update({ decor })}
            problem={materialError}
            open={openPalette}
          />
        )}
        <label className="cb-field">
          <span>Толщина плиты</span>
          <select
            aria-label="Толщина плиты"
            value={thicknessValue}
            aria-invalid={!validThickness(p)}
            onChange={(e) => chooseThickness(e.target.value)}
          >
            {!validThickness(p) && (
              <option value={p.thickness} disabled>
                {p.thickness ? fmt(p.thickness) + ' мм · проверить' : 'Выберите'}
              </option>
            )}
            {sheetThicknesses.map((mm) => (
              <option key={mm} value={mm}>
                {mm} мм
              </option>
            ))}
            <option value={3.2}>ДВПО 3,2</option>
          </select>
          {error('Укажите толщину плиты') && (
            <small className="field-error">{error('Укажите толщину плиты')}</small>
          )}
        </label>
        {p.thickness === 32 && <p className="hint">Склейка двух плит по 16 мм.</p>}
        {materialTip && (
          <p className="hint warn" role="alert">
            {materialTip}
          </p>
        )}

        <div className="cb-pair size-pair">
          <Num
            externalProblem
            title="Длина распила"
            min={1}
            max={limits.b}
            value={p.b}
            problem={lengthIssue(p.b, limits.b)}
            edit={(b) => update({ b })}
          />
          <Num
            externalProblem
            title="Ширина распила"
            min={1}
            max={limits.c}
            value={p.c}
            problem={lengthIssue(p.c, limits.c)}
            edit={(c) => update({ c })}
          />
          {sizeIssue && <small className="field-error">{sizeIssue}</small>}
        </div>
        <div className="cb-pair">
          <Num
            title="Количество"
            min={1}
            max={MAX_QTY}
            unit="шт."
            value={p.qty}
            problem={error('Укажите количество')}
            edit={(qty) => update({ qty })}
          />
          <Num
            title="Номер детали"
            min={1}
            max={MAX_ID}
            unit=""
            value={p.id}
            problem={errors.find((a) => a.field === 'number' && /номер/iu.test(a.title))?.title}
            edit={(id) => update({ id })}
          />
        </div>
        <Text
          title="Примечание"
          problem={error('Проверьте примечание')}
          value={p.note}
          hint="Необязательно"
          edit={(note) => update({ note })}
        />
        {noteReview && (
          <p className="hint" role="status">
            {noteReview.detail}
          </p>
        )}
        {p.source && (
          <p className="hint">
            {p.source.book} · строка {p.source.row}
          </p>
        )}
        {fibre && (
          <p className="hint">
            Оргалит 3,2 мм, до 2715 × 1670 мм. В этом режиме доступны только прямоугольные детали без
            обработки.
          </p>
        )}
        {p.source?.unsupported && (
          <div>
            <p className="hint">{p.source.unsupported}</p>
            <button
              className="textbtn"
              onClick={() => update({ source: { ...p.source!, unsupported: undefined } })}
            >
              Данные строки сверены
            </button>
          </div>
        )}
      </div>
    )
  if (step === 'edge') {
    const chosen = p.edges[side]
    const options = availableEdges(p)
    const restricted = narrow(p)
    const allAllowed = !chosen || (!restricted && options.includes(chosen))
    const setEdges = (edges: Cut['edges'], confirmed = p.edgeConfirmed) =>
      update({ edges, edgeConfirmed: confirmed })
    return (
      <div className="cb-form">
        <div className="cb-edge-grid" role="group" aria-label="Стороны детали">
          {sides.map((s) => (
            <button
              aria-pressed={s === side}
              aria-label={p.edges[s] ? undefined : sideTitle[s] + ' · Без кромки'}
              data-edge={p.edges[s]}
              className={'edge-' + s + (canBand(p, s, p.edges[s]) ? '' : ' invalid')}
              key={s}
              onClick={() => setSide(s)}
            >
              <span>{sideTitle[s]}</span>
              {p.edges[s] && <b>{fmt(edgeMm(p.edges[s]))} мм</b>}
            </button>
          ))}
          <button
            className="cb-all"
            disabled={!allAllowed}
            title={
              chosen
                ? 'Применить ' + fmt(edgeMm(chosen)) + ' мм ко всем сторонам'
                : 'Убрать кромку со всех сторон'
            }
            onClick={() => allAllowed && setEdges(ring(chosen), true)}
          >
            <span>Все стороны</span>
            <b>{chosen ? 'Задать ' + fmt(edgeMm(chosen)) + ' мм' : 'Снять'}</b>
          </button>
        </div>
        <p className="hint">Выберите сторону здесь или на чертеже.</p>
        <label className="cb-field">
          <span>Кромка · {sideTitle[side].toLowerCase()}</span>
          <select
            aria-label={'Кромка · ' + sideTitle[side].toLowerCase()}
            value={chosen}
            aria-invalid={!canBand(p, side, chosen)}
            onChange={(e) => {
              const edge = e.target.value as Edge
              if (canBand(p, side, edge)) setEdges({ ...p.edges, [side]: edge })
            }}
          >
            {(Object.keys(edgeTitle) as Edge[]).map((k) => (
              <option key={k} value={k} disabled={!canBand(p, side, k)}>
                {k ? fmt(edgeMm(k)) + ' мм' : edgeTitle[k]}
                {k === 'L' && p.thickness === 8 ? ' · согласовать' : ''}
              </option>
            ))}
          </select>
          {errors
            .filter((a) => a.side && a.side === side)
            .map((a) => (
              <small className="field-error" key={a.title}>
                {a.title}
              </small>
            ))}
        </label>
        {restricted && (
          <p className="hint">
            При длине меньше 200 мм или ширине меньше 55 мм возможна кромка только на одной стороне по каждой
            оси. Предусмотрена наценка.
          </p>
        )}
        {!options.includes(chosen) && (
          <p className="hint warn">После смены толщины замените прежнюю кромку или уберите её.</p>
        )}
        {sides.some((s) => p.edges[s]) && (
          <Text
            title="Цвет кромки"
            problem={error('Укажите цвет кромки')}
            value={p.edgeColor}
            edit={(edgeColor) => update({ edgeColor })}
            hint="В тон или артикул"
          />
        )}
        {!p.edgeConfirmed && (
          <label className="check">
            <input type="checkbox" checked={false} onChange={() => update({ edgeConfirmed: true })} />
            {sides.some((s) => p.edges[s]) ? 'Подтверждаю стороны кромления' : 'Кромка не нужна'}
          </label>
        )}
        {p.thickness > 0 && sides.some((s) => p.edges[s] === 'L') && (
          <p className="hint">В бланке указано 0,4 мм. Уточните толщину, если поставщик указывает 0,45 мм.</p>
        )}
      </div>
    )
  }
  const list = p.holes
  const index = Math.max(
    0,
    list.findIndex((h) => h.key === position),
  )
  const h = list[index]
  function change(patch: Partial<Hole>) {
    update({ holes: list.map((v) => (v.key === h.key ? { ...v, ...patch } : v)) })
  }
  const available = h ? drillTypes(p, h.kind) : []
  const code = h ? h.diameter + 'x' + h.depth : ''
  const supported = available.includes(code)
  function addCentre() {
    const newHole =
      placeDrill(p, Math.round(size.b / 2), Math.round(size.c / 2)) ?? placeDrill(p, size.b / 2, size.c / 2)
    if (!newHole) return
    update({ holes: [...list, newHole] })
    pick(newHole.key)
    setPlace(false)
  }
  const editX = h && (h.kind === 'face' || h.kind === 'top' || h.kind === 'bottom')
  const editY = h && (h.kind === 'face' || h.kind === 'left' || h.kind === 'right')
  const hasSize = p.b > 0 && p.c > 0
  const issue = alerts.find((a) => a.hole === h?.key)
  const axisError =
    issue?.level === 'error' && issue.side && issue.side !== h?.kind
      ? issue.side === 'left' || issue.side === 'right'
        ? 'x'
        : 'y'
      : undefined
  return (
    <div className="cb-form">
      {h && !place && (
        <>
          <HoleList list={list} index={index} alerts={alerts} pick={pick} update={update} />
          <div className="cb-pair drill-setup">
            <label className="cb-field">
              <span>Сверление</span>
              <select
                aria-label="Сверление"
                value={h.kind}
                onChange={(e) => {
                  const kind = e.target.value as Hole['kind']
                  const type = firstDrill(p, kind)
                  if (type) change({ kind, ...drillConfig(type) })
                }}
              >
                <option value="face" disabled={!firstDrill(p, 'face')}>
                  На плоскости
                </option>
                {sides.map((s) => (
                  <option key={s} value={s} disabled={!firstDrill(p, s)}>
                    В торец · {sideTitle[s].toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="cb-field">
              <span>Ø × глубина, мм</span>
              <select
                aria-label="Диаметр × глубина, мм"
                value={code}
                aria-invalid={!supported}
                disabled={!available.length}
                onChange={(e) => {
                  const next = e.target.value
                  if (available.includes(next)) change(drillConfig(next))
                }}
              >
                {!supported && (
                  <option disabled value={code}>
                    {available.length
                      ? h.diameter + ' × ' + (h.depth || 'сквозное') + ' · замените'
                      : 'Удалите отверстие'}
                  </option>
                )}
                {available.map((v) => (
                  <option key={v} value={v}>
                    {v.replace('x0', ' · сквозное').replace('x', ' × ')}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="cb-pair">
            {editX && (
              <Num
                key={h.key + code + h.kind + 'x'}
                title="От левого края"
                label="X · от левого края"
                externalProblem
                problem={axisError === 'x' ? issue?.title : ''}
                {...holeBounds(p, h, 'x')}
                decimal
                value={h.x}
                edit={(x) => change({ x })}
              />
            )}
            {editY && (
              <Num
                key={h.key + code + h.kind + 'y'}
                title="От верхнего края"
                label="Y · от верхнего края"
                externalProblem
                problem={axisError === 'y' ? issue?.title : ''}
                {...holeBounds(p, h, 'y')}
                decimal
                value={h.y}
                edit={(y) => change({ y })}
              />
            )}
          </div>
          {issue?.hole && (
            <div className={'hole-issue ' + issue.level}>
              <strong>{issue.title}</strong>
              <small>{issue.detail}</small>
              <button className="textbtn show-hole" onClick={() => show(issue)}>
                Показать отверстие
              </button>
            </div>
          )}
          {h.kind === 'face' && [15, 20, 35].includes(h.diameter) && (
            <p className="hint">
              {h.diameter === 35 ? 'Петля' : h.diameter === 15 ? 'Эксцентрик' : 'Усиленный эксцентрик'} · до
              центра от торца {h.diameter === 35 ? '22,5' : h.diameter === 15 ? '34' : '9,5'} мм.
            </p>
          )}
        </>
      )}
      {!h && !place && <p className="hint">Для простой детали можно пропустить этот шаг.</p>}
      {place ? (
        <>
          <p className="cb-guide">Нажмите на деталь в точке сверления. Координаты можно уточнить вручную.</p>
          <button className="secondary" onClick={addCentre}>
            Добавить по центру
          </button>
          <button className="textbtn" onClick={() => setPlace(false)}>
            Отменить
          </button>
        </>
      ) : (
        <button
          className="secondary"
          disabled={!hasSize || !firstDrill(p, 'face') || list.length >= MAX_HOLES}
          onClick={() => setPlace(true)}
        >
          <Plus />
          Добавить отверстие
        </button>
      )}
      {p.needsSketch && !list.length && (
        <button className="textbtn" onClick={() => update({ needsSketch: false })}>
          Подтвердить, что отверстия не нужны
        </button>
      )}
      {list.length >= MAX_HOLES && (
        <p className="hint">На одной детали можно задать до {MAX_HOLES} отверстий.</p>
      )}
      {hasSize && !firstDrill(p, 'face') && (
        <p className="hint">Для этого материала или габарита нет доступного сверления.</p>
      )}
      {!hasSize && <p className="hint">Сначала заполните размеры.</p>}
    </div>
  )
}

function HoleList({
  list,
  index,
  alerts,
  pick,
  update,
}: Pick<Props, 'pick' | 'update' | 'alerts'> & { list: Hole[]; index: number }) {
  const viewport = useRef<HTMLDivElement>(null)
  const selected = list[index].key
  useEffect(() => {
    const el = viewport.current!
    const row = el.children[index] as HTMLElement
    if (row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop
    if (row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight)
      el.scrollTop = row.offsetTop + row.offsetHeight - el.clientHeight
  }, [selected, index])
  function remove(h: Hole) {
    const next = list.filter((v) => v.key !== h.key)
    update({ holes: next })
    if (h.key === selected) pick(next[Math.max(0, index - 1)]?.key ?? '')
    requestAnimationFrame(() => {
      const target =
        viewport.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]') ??
        document.querySelector<HTMLButtonElement>('#step-holes .secondary')
      target?.focus({ preventScroll: true })
    })
  }
  return (
    <div className="hole-list" role="group" aria-label="Отверстия в миллиметрах">
      <div className="hole-columns" aria-hidden="true">
        <span>№</span>
        <span>X</span>
        <span>Y</span>
        <span>Ø × глубина</span>
      </div>
      <div className="hole-scroll" ref={viewport}>
        {list.map((h, i) => {
          const issue = alerts.find((a) => a.hole === h.key)
          const x = h.kind === 'left' || h.kind === 'right' ? '—' : fmt(h.x)
          const y = h.kind === 'top' || h.kind === 'bottom' ? '—' : fmt(h.y)
          const drilling = fmt(h.diameter) + (h.depth ? ' × ' + fmt(h.depth) : ' сквозное')
          const name =
            'Отверстие ' + (i + 1) + (h.kind === 'face' ? '' : ', торец ' + sideTitle[h.kind].toLowerCase())
          return (
            <div className={'hole-row ' + (issue?.level ?? '')} key={h.key}>
              <button
                aria-pressed={index === i}
                onClick={() => pick(h.key)}
                title={issue?.title || name}
                aria-label={
                  'Отверстие ' + [i + 1, x, y, drilling].join(' ') + (issue ? ', ' + issue.title : '')
                }
                aria-description={name + ', X ' + x + ', Y ' + y + ', Ø ' + drilling}
              >
                <span>{i + 1}</span> <span>{x}</span> <span>{y}</span> <span>{drilling}</span>
              </button>
              <button
                className="icon"
                aria-label={'Удалить отверстие ' + (i + 1)}
                title={'Удалить отверстие ' + (i + 1)}
                onClick={() => remove(h)}
              >
                <Trash2 />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
