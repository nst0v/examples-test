import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Trash2, Plus, X } from 'lucide-react'
import type { Cut, Edge, Hole, Side, Concern } from './types'
import { sides } from './types'
import {
  availableEdges,
  canBand,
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
import { availableDecors } from './decor'
import { drillTypes, holeBounds } from './drills'
import { firstDrill, drillConfig, placeDrill } from './placement'
import { textProblem } from './fields'
import { Num, Text } from './Inputs'
import { sideTitle, edgeTitle, fmt, ring, decors, samples, type Step } from './base'

import { bandLabel, Measurement, Issue, groupIssues, issueText } from './Overview'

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
  useEffect(() => {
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
  showHole: (a: Concern) => void
  allSides: boolean
  setAllSides: (v: boolean) => void
  step: Step
  side: Side
  setSide: (s: Side) => void
  position: string
  pick: (key: string) => void
  update: (partial: Partial<Cut>) => void
  place: boolean
  setPlace: (p: boolean) => void
}
export function Controls({
  p,
  alerts,
  showHole,
  allSides,
  setAllSides,
  step,
  side,
  setSide,
  position,
  pick,
  update,
  place,
  setPlace,
}: Props) {
  const size = finished(p)
  const errorText = (match: RegExp) => {
    const issue = alerts.find((a) => a.level === 'error' && match.test(a.title))
    return issue && issueText(issue)
  }
  const drillRows = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const rows = drillRows.current
    const row = rows?.querySelector<HTMLElement>('.drill-row.selected')
    if (rows && row) {
      if (row.offsetTop < rows.scrollTop) rows.scrollTop = row.offsetTop
      if (row.offsetTop + row.offsetHeight > rows.scrollTop + rows.clientHeight)
        rows.scrollTop = row.offsetTop + row.offsetHeight - rows.clientHeight
    }
  }, [position, place, p.holes.length])
  const limits = stockLimits(p)
  const fibre = p.thickness === 3.2 || (isFibre(p) && p.thickness === 0)
  const colour = fibre ? p.decor.replace(/(?:оргалит|двпо?)\s*[·-]?\s*/iu, '').trimStart() : p.decor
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
  if (step === 'size') {
    const dimensions = errorText(/размеры распила|больше листа/iu)
    const issueFor = (value: number, limit: number) =>
      dimensions && (!Number.isSafeInteger(value) || value <= 0 || value > limit) ? 'size-message' : undefined
    return (
      <div className="cb-form">
        <Text
          prefix="Материал · "
          title={fibre ? 'Цвет ДВПО' : 'Цвет или артикул ЛДСП'}
          list={fibre ? undefined : 'egger-finishes'}
          problem={errorText(/декор/iu) || (p.decor ? textProblem(p.decor) : '')}
          len={fibre ? MAX_TEXT - 'Оргалит · '.length : MAX_TEXT}
          value={colour}
          edit={(text) => update({ decor: fibre ? 'Оргалит' + (text ? ' · ' + text : '') : text })}
          hint={fibre ? 'Укажите цвет' : 'Введите название декора'}
        />
        {!fibre && (
          <datalist id="egger-finishes">
            {availableDecors(p.thickness).map((d) => (
              <option value={d} key={d} />
            ))}
          </datalist>
        )}

        <div className="cb-pair">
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
            {errorText(/толщину/iu) && <small className="field-error">{errorText(/толщину/iu)}</small>}
          </label>

          {!fibre && (
            <div className="swatch-group">
              <span>Примеры декоров</span>
              <div className="cb-swatches" role="group" aria-label="Примеры декоров">
                {decors.map((d) => (
                  <button
                    key={d}
                    title={d}
                    className={'cb-swatch cb-' + samples(d)}
                    aria-label={d}
                    aria-pressed={p.decor === d}
                    onClick={() => update({ decor: d })}
                  >
                    {p.decor === d && <Check size={18} />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {p.thickness === 32 && <p className="hint">Склейка двух плит по 16 мм.</p>}
        {materialTip && (
          <p className="hint warn" role="alert">
            {materialTip}
          </p>
        )}
        {fibre && (
          <p className="hint">
            Оргалит 3,2 мм, до 2715 × 1670 мм. В этом режиме доступны только прямоугольные детали без
            обработки.
          </p>
        )}

        <div className="cb-pair">
          <Num
            title="Длина распила"
            issueId={issueFor(p.b, limits.b)}
            min={1}
            max={limits.b}
            value={p.b}
            edit={(b) => update({ b })}
          />
          <Num
            title="Ширина распила"
            issueId={issueFor(p.c, limits.c)}
            min={1}
            max={limits.c}
            value={p.c}
            edit={(c) => update({ c })}
          />
        </div>
        {dimensions && (
          <p id="size-message" className="field-error">
            {dimensions}
          </p>
        )}
        <Measurement p={p} />
        <div className="cb-pair">
          <Num
            title="Количество"
            min={1}
            max={MAX_QTY}
            unit="шт."
            problem={errorText(/количество/iu)}
            value={p.qty}
            edit={(qty) => update({ qty })}
          />
          <Num
            title="Номер детали"
            min={1}
            max={MAX_ID}
            problem={errorText(/номер/iu)}
            unit=""
            value={p.id}
            edit={(id) => update({ id })}
          />
        </div>
        <Text
          title="Примечание"
          problem={errorText(/примечание/iu) || textProblem(p.note, false)}
          value={p.note}
          edit={(note) => update({ note })}
          hint="Необязательно"
        />
        {alerts
          .filter((a) => a.level === 'ask')
          .map((a, i) => (
            <Issue key={i} part={p} group={[a]} />
          ))}
        {p.source?.unsupported && (
          <button
            className="textbtn"
            onClick={() => update({ source: { ...p.source!, unsupported: undefined } })}
          >
            Данные строки сверены
          </button>
        )}
        {p.source && (
          <p className="hint">
            {p.source.book} · строка {p.source.row}
          </p>
        )}
      </div>
    )
  }
  if (step === 'edge') {
    const chosen = p.edges[side]
    const mixed = sides.some((s) => p.edges[s] !== chosen)
    const options = availableEdges(p)
    const restricted = narrow(p)
    const enabled = (edge: Edge) =>
      allSides ? !edge || (!restricted && options.includes(edge)) : canBand(p, side, edge)
    const applyAll = (edge: Edge) => {
      if (!edge || (!restricted && options.includes(edge))) {
        update({ edges: ring(edge), edgeConfirmed: true })
        setAllSides(true)
      }
    }
    const label = 'Кромка · ' + (allSides ? 'все стороны' : sideTitle[side].toLowerCase())
    const hasEdges = sides.some((s) => p.edges[s])
    return (
      <div className="cb-form bands">
        <div className="cb-edge-grid" role="group" aria-label="Стороны детали">
          {sides.map((s) => (
            <button
              className={'edge-' + s}
              key={s}
              aria-pressed={!allSides && s === side}
              onClick={() => setSide(s)}
            >
              <span>{sideTitle[s]}</span>
              <b>{p.edges[s] ? bandLabel(p.edges[s]) : '—'}</b>
            </button>
          ))}
          <button className="edge-all" aria-pressed={allSides} onClick={() => setAllSides(true)}>
            Все стороны
          </button>
        </div>
        <div className="band-inputs">
          <label className="cb-field">
            <span>{label}</span>
            <select
              aria-label={label}
              value={allSides && mixed ? 'mixed' : chosen}
              aria-invalid={
                allSides ? sides.some((s) => !canBand(p, s, p.edges[s])) : !canBand(p, side, chosen)
              }
              onChange={(e) => {
                const edge = e.target.value as Edge
                if (!enabled(edge)) return
                if (allSides) applyAll(edge)
                else update({ edges: { ...p.edges, [side]: edge } })
              }}
            >
              {allSides && mixed && (
                <option value="mixed" disabled>
                  Разная толщина
                </option>
              )}
              {(Object.keys(edgeTitle) as Edge[]).map((k) => (
                <option key={k} value={k} disabled={!enabled(k)}>
                  {bandLabel(k)}
                  {k === 'L' && p.thickness === 8 ? ' · согласовать' : ''}
                </option>
              ))}
            </select>
          </label>
          {hasEdges && (
            <Text
              title="Цвет кромки"
              problem={errorText(/цвет кромки/iu) || (p.edgeColor ? textProblem(p.edgeColor) : '')}
              value={p.edgeColor}
              edit={(edgeColor) => update({ edgeColor })}
              hint="В тон или артикул"
            />
          )}
        </div>
        {mixed && !allSides && (
          <button
            className="textbtn cb-all"
            disabled={!!chosen && (restricted || !options.includes(chosen))}
            onClick={() => applyAll(chosen)}
          >
            {chosen ? 'Применить ко всем сторонам' : 'Убрать кромку со всех сторон'}
          </button>
        )}
        {alerts
          .filter((a) => a.side)
          .map((a, i) => (
            <Issue key={i} part={p} group={[a]} />
          ))}
        {restricted && !alerts.some((a) => a.title.includes('узкой')) && (
          <p className="hint">
            При длине меньше 200 мм или ширине меньше 55 мм возможна кромка только на одной стороне по каждой
            оси. Предусмотрена наценка.
          </p>
        )}
        <Measurement p={p} />
        {!p.edgeConfirmed && (
          <label className="check">
            <input type="checkbox" checked={false} onChange={() => update({ edgeConfirmed: true })} />
            {hasEdges ? 'Подтверждаю стороны кромления' : 'Кромка не нужна'}
          </label>
        )}
        {alerts
          .filter((a) => a.level === 'ask')
          .map((a, i) => (
            <Issue key={i} part={p} group={[a]} />
          ))}
        {p.thickness > 0 && sides.some((s) => p.edges[s] === 'L') && (
          <p className="hint">
            В расчёте принято 0,4 мм по бланку. Уточните толщину, если поставщик указывает 0,45 мм.
          </p>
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

  const current = alerts.filter((a) => a.hole === h?.key)
  const errors = current.filter((a) => a.level === 'error')
  const axisIssue = (a: Concern, axis: 'x' | 'y') => {
    if (!supported) return false
    if (a.side) return (a.side === 'left' || a.side === 'right') === (axis === 'x')
    if (a.title === 'Проверьте шаг отверстий') return axis === 'y'
    return true
  }
  const byAxis = (axis: 'x' | 'y') => (errors.some((a) => axisIssue(a, axis)) ? 'drill-message' : undefined)
  const other = alerts.find((a) => a.hole && a.hole !== h?.key && a.level === 'error')
  return (
    <div className={'cb-form drills' + (errors.length ? ' with-error' : '')}>
      {h && !place && (
        <>
          <div className="drill-table" role="group" aria-label="Отверстия в миллиметрах">
            <div className="drill-header">
              <span>№</span>
              <span>X</span>
              <span>Y</span>
              <span>Ø × глубина</span>
            </div>
            <div className="drill-rows" ref={drillRows}>
              {list.map((v, i) => {
                const active = v.key === h.key
                const issue = alerts.find((a) => a.hole === v.key)
                const description = [
                  v.kind === 'face' ? 'Плоскость' : 'Торец · ' + sideTitle[v.kind],
                  issue && issueText(issue),
                ]
                  .filter(Boolean)
                  .join('. ')
                return (
                  <div
                    className={'drill-row ' + (active ? 'selected ' : '') + (issue?.level || '')}
                    key={v.key}
                  >
                    <button
                      className="drill-pick"
                      aria-pressed={active}
                      aria-describedby={'row-' + i}
                      title={description}
                      onClick={() => pick(v.key)}
                    >
                      <b>
                        <span className="sr-only">Отверстие </span>
                        {i + 1}
                        {issue && (
                          <span className="drill-flag" aria-hidden="true">
                            !
                          </span>
                        )}
                      </b>
                      <span aria-hidden="true">
                        {v.kind === 'left' || v.kind === 'right' ? '—' : fmt(v.x)}
                      </span>
                      <span aria-hidden="true">
                        {v.kind === 'top' || v.kind === 'bottom' ? '—' : fmt(v.y)}
                      </span>
                      <span aria-hidden="true">
                        {fmt(v.diameter)}
                        {v.depth ? ' × ' + fmt(v.depth) : ' сквоз.'}
                      </span>
                    </button>
                    <span hidden id={'row-' + i}>
                      {v.kind !== 'left' && v.kind !== 'right' && 'X ' + fmt(v.x) + '. '}
                      {v.kind !== 'top' && v.kind !== 'bottom' && 'Y ' + fmt(v.y) + '. '}
                      {'Диаметр ' +
                        fmt(v.diameter) +
                        (v.depth ? ', глубина ' + fmt(v.depth) : ', сквозное') +
                        '. '}
                      {description}
                    </span>
                    <button
                      className="icon"
                      aria-label={'Удалить отверстие ' + (i + 1)}
                      title={'Удалить отверстие ' + (i + 1)}
                      onClick={() => {
                        update({ holes: list.filter((item) => item.key !== v.key) })
                        if (active) pick(list[i - 1]?.key ?? list[i + 1]?.key ?? '')
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="drill-edit">
            <strong>Отверстие № {index + 1}</strong>
            <button
              className="textbtn"
              disabled={!hasSize || !firstDrill(p, 'face') || list.length >= MAX_HOLES}
              onClick={() => setPlace(true)}
            >
              <Plus />
              Добавить отверстие
            </button>
          </div>
          <div className="cb-pair">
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
              <span>Диаметр × глубина, мм</span>
              <select
                aria-label="Диаметр × глубина, мм"
                value={code}
                aria-invalid={!supported}
                aria-describedby={current.length ? 'drill-message' : undefined}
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
                prefix="X · "
                title="От левого края"
                issueId={byAxis('x')}
                {...holeBounds(p, h, 'x')}
                decimal
                value={h.x}
                edit={(x) => change({ x })}
              />
            )}
            {editY && (
              <Num
                key={h.key + code + h.kind + 'y'}
                prefix="Y · "
                title="От верхнего края"
                issueId={byAxis('y')}
                {...holeBounds(p, h, 'y')}
                decimal
                value={h.y}
                edit={(y) => change({ y })}
              />
            )}
          </div>
        </>
      )}
      {!place && current.length > 0 && (
        <div id="drill-message" className="drill-issues">
          {groupIssues(current).map((group, i) => (
            <Issue key={i} part={p} group={group} show={showHole} />
          ))}
        </div>
      )}
      {other && !errors.length && !place && (
        <Issue
          part={p}
          group={alerts.filter((a) => a.title === other.title && a.detail === other.detail)}
          show={showHole}
        />
      )}
      {h && !place && h.kind === 'face' && [15, 20, 35].includes(h.diameter) && (
        <p className="hint">
          {h.diameter === 35 ? 'Петля' : h.diameter === 15 ? 'Эксцентрик' : 'Усиленный эксцентрик'} · до
          центра от торца {h.diameter === 35 ? '22,5' : h.diameter === 15 ? '34' : '9,5'} мм.
        </p>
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
        !h && (
          <button
            className="secondary"
            disabled={!hasSize || !firstDrill(p, 'face') || list.length >= MAX_HOLES}
            onClick={() => setPlace(true)}
          >
            <Plus />
            Добавить отверстие
          </button>
        )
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
