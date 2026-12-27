import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Trash2, Plus, MousePointer2, X } from 'lucide-react'
import type { Cut, Edge, Hole, Side } from './types'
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
  numberIssue?: string
  step: Step
  side: Side
  setSide: (s: Side) => void
  position: string
  pick: (key: string) => void
  update: (partial: Partial<Cut>) => void
  switchStep: (s: Step) => void
  place: boolean
  setPlace: (p: boolean) => void
  finish: () => void
}
export function Controls({
  p,
  numberIssue,
  step,
  side,
  setSide,
  position,
  pick,
  update,
  switchStep,
  place,
  setPlace,
  finish,
}: Props) {
  const size = finished(p)
  const limits = stockLimits(p)
  const fibre = p.thickness === 3.2 || (isFibre(p) && p.thickness === 0)
  const colour = fibre ? p.decor.replace(/(?:оргалит|двпо?)\s*[·-]?\s*/iu, '').trimStart() : p.decor
  const [more, setMore] = useState(false)
  const [materialTip, setTip] = useState('')
  useEffect(() => setTip(''), [p.decor, p.thickness])
  useEffect(() => {
    if (numberIssue) setMore(true)
  }, [numberIssue])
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
      <>
        <div className="cb-form">
          <div className="cb-pair">
            <Num title="Длина распила" min={1} max={limits.b} value={p.b} edit={(b) => update({ b })} />
            <Num title="Ширина распила" min={1} max={limits.c} value={p.c} edit={(c) => update({ c })} />
          </div>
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
            </label>
            <Num
              title="Количество"
              min={1}
              max={MAX_QTY}
              unit="шт."
              value={p.qty}
              edit={(qty) => update({ qty })}
            />
          </div>
          {p.thickness === 32 && <p className="hint">Склейка двух плит по 16 мм.</p>}
          {materialTip && (
            <p className="hint warn" role="alert">
              {materialTip}
            </p>
          )}
          <Text
            title={fibre ? 'Цвет ДВПО' : 'Цвет или артикул ЛДСП'}
            list={fibre ? undefined : 'egger-finishes'}
            problem={p.decor ? textProblem(p.decor) : ''}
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
          {!fibre && (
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
          <details open={more || !!numberIssue} onToggle={(e) => setMore(e.currentTarget.open)}>
            <summary>Номер и примечание</summary>
            <Num
              title="Номер детали"
              min={1}
              max={MAX_ID}
              problem={numberIssue}
              unit=""
              value={p.id}
              edit={(id) => update({ id })}
            />
            <Text
              title="Примечание"
              problem={textProblem(p.note, false)}
              value={p.note}
              edit={(note) => update({ note })}
            />
            {p.source && (
              <p>
                {p.source.book} · строка {p.source.row}
              </p>
            )}
          </details>
        </div>
        <button className="cta next" onClick={() => switchStep('edge')}>
          Выбрать кромку
          <ArrowRight />
        </button>
      </>
    )
  if (step === 'edge') {
    const chosen = p.edges[side]
    const options = availableEdges(p)
    const restricted = narrow(p)
    const allAllowed = !chosen || (!restricted && options.includes(chosen))
    const setEdges = (edges: Cut['edges'], confirmed = p.edgeConfirmed) =>
      update({ edges, edgeConfirmed: confirmed })
    return (
      <>
        <div className="cb-form">
          <p className="hint">Нажмите на сторону детали или выберите её здесь.</p>
          <div className="cb-edge-grid">
            {sides.map((s) => (
              <button aria-pressed={s === side} key={s} onClick={() => setSide(s)}>
                <span>{sideTitle[s]}</span>
                <b>{p.edges[s] || '—'}</b>
              </button>
            ))}
          </div>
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
                  {edgeTitle[k]}
                  {k === 'L' && p.thickness === 8 ? ' · согласовать' : ''}
                </option>
              ))}
            </select>
          </label>
          {restricted && (
            <p className="hint">
              При длине меньше 200 мм или ширине меньше 55 мм возможна кромка только на одной стороне по
              каждой оси. Предусмотрена наценка.
            </p>
          )}
          {!options.includes(chosen) && (
            <p className="hint warn">После смены толщины замените прежнюю кромку или уберите её.</p>
          )}
          <button
            className="secondary cb-all"
            disabled={!allAllowed}
            onClick={() => allAllowed && setEdges(ring(chosen), true)}
          >
            {chosen ? 'Применить ко всем сторонам' : 'Убрать кромку со всех сторон'}
          </button>
          {sides.some((s) => p.edges[s]) && (
            <Text
              title="Цвет кромки"
              problem={p.edgeColor ? textProblem(p.edgeColor) : ''}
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
            <p className="hint">
              Для L взято 0,4 мм по бланку. Уточните толщину, если поставщик указывает 0,45 мм.
            </p>
          )}
        </div>
        <button className="cta next" onClick={() => switchStep('holes')}>
          Перейти к отверстиям
          <ArrowRight />
        </button>
      </>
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
  return (
    <>
      <div className="cb-form">
        {h && !place && (
          <>
            <div className="cb-hole-nav">
              <button
                className="icon"
                aria-label="Предыдущее отверстие"
                disabled={!index}
                onClick={() => pick(list[index - 1].key)}
              >
                <ChevronLeft />
              </button>
              <label className="holepick">
                <select aria-label="Выбрать отверстие" value={h.key} onChange={(e) => pick(e.target.value)}>
                  {list.map((v, i) => (
                    <option key={v.key} value={v.key}>
                      Отверстие {i + 1} из {list.length}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="icon"
                aria-label="Следующее отверстие"
                disabled={index >= list.length - 1}
                onClick={() => pick(list[index + 1].key)}
              >
                <ChevronRight />
              </button>
              <button
                className="icon danger"
                aria-label="Удалить отверстие"
                onClick={() => {
                  update({ holes: list.filter((v) => v.key !== h.key) })
                  pick(list[index - 1]?.key ?? list[1]?.key ?? '')
                }}
              >
                <Trash2 />
              </button>
            </div>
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
            <div className="cb-pair">
              {editX && (
                <Num
                  key={h.key + code + h.kind + 'x'}
                  title="От левого края"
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
                  {...holeBounds(p, h, 'y')}
                  decimal
                  value={h.y}
                  edit={(y) => change({ y })}
                />
              )}
            </div>
            <label className="cb-field">
              <span>Диаметр × глубина, мм</span>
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
            <p className="cb-guide">
              <MousePointer2 />
              Нажмите на деталь в точке сверления. Координаты можно уточнить вручную.
            </p>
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
      <button className="cta next" onClick={finish}>
        Проверить заказ
        <ArrowRight />
      </button>
    </>
  )
}
