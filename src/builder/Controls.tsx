import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Trash2, Plus, MousePointer2, X } from 'lucide-react'
import type { Cut, Edge, Hole, Side } from './types'
import { sides } from './types'
import { finished } from './rules'
import { sideTitle, edgeTitle, fmt, ring, decors, samples, face, type Step } from './base'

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

export function Num({
  title,
  value,
  edit,
  unit = 'мм',
  decimal = false,
}: {
  title: string
  value: number
  edit: (n: number) => void
  unit?: string
  decimal?: boolean
}) {
  const [txt, setTxt] = useState(value ? fmt(value) : '')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (document.activeElement !== ref.current || Number(txt.replace(',', '.')) !== value)
      setTxt(value ? fmt(value) : '')
  }, [value])
  return (
    <label className="cb-field">
      <span>{title}</span>
      <div className="cb-input">
        <input
          aria-label={title}
          inputMode={decimal ? 'decimal' : 'numeric'}
          autoComplete="off"
          ref={ref}
          value={txt}
          placeholder="—"
          onFocus={(e) => e.target.select()}
          onBlur={() => setTxt(value ? fmt(value) : '')}
          onChange={(e) => {
            const next = e.target.value.replace('.', ',')
            if (!(decimal ? /^[0-9]{0,4}(,[0-9]{0,2})?$/ : /^[0-9]{0,5}$/).test(next)) return
            setTxt(next)
            edit(Number(next.replace(',', '.')) || 0)
          }}
        />
        <small>{unit}</small>
      </div>
    </label>
  )
}
export function Text({
  title,
  value,
  edit,
  hint = '',
  len = 180,
}: {
  title: string
  value: string
  edit: (v: string) => void
  hint?: string
  len?: number
}) {
  return (
    <label className="cb-field">
      <span>{title}</span>
      <input
        aria-label={title}
        type="text"
        value={value}
        onChange={(e) => edit(e.target.value)}
        maxLength={len}
        placeholder={hint}
      />
    </label>
  )
}
type Props = {
  p: Cut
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
  if (step === 'size')
    return (
      <>
        <div className="cb-form">
          <div className="cb-pair">
            <Num title="Длина распила" value={p.b} edit={(b) => update({ b })} />
            <Num title="Ширина распила" value={p.c} edit={(c) => update({ c })} />
          </div>
          <div className="cb-pair">
            <Num title="Толщина плиты" value={p.thickness} edit={(thickness) => update({ thickness })} />
            <Num title="Количество" unit="шт." value={p.qty} edit={(qty) => update({ qty })} />
          </div>
          <Text
            title="Цвет или артикул ЛДСП"
            value={p.decor}
            edit={(decor) => update({ decor })}
            hint="Введите название декора"
          />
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
          <details>
            <summary>Номер и примечание</summary>
            <Num title="Номер детали" unit="" value={p.id} edit={(id) => update({ id })} />
            <Text title="Примечание" value={p.note} edit={(note) => update({ note })} />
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
            <select value={chosen} onChange={(e) => setEdges({ ...p.edges, [side]: e.target.value as Edge })}>
              {(Object.keys(edgeTitle) as Edge[]).map((k) => (
                <option key={k} value={k}>
                  {edgeTitle[k]}
                </option>
              ))}
            </select>
          </label>
          <button className="secondary cb-all" onClick={() => setEdges(ring(chosen), true)}>
            {chosen ? 'Применить ко всем сторонам' : 'Убрать кромку со всех сторон'}
          </button>
          {sides.some((s) => p.edges[s]) && (
            <Text
              title="Цвет кромки"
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
  function addCentre() {
    const newHole = face(Math.max(0, Math.round(size.b / 2)), Math.max(0, Math.round(size.c / 2)))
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
                value={h.kind}
                onChange={(e) => {
                  const kind = e.target.value as Hole['kind']
                  change({ kind, depth: kind === 'face' ? 13 : 34, diameter: 8 })
                }}
              >
                <option value="face">На плоскости</option>
                {sides.map((s) => (
                  <option key={s} value={s}>
                    В торец · {sideTitle[s].toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <div className="cb-pair">
              {editX && <Num title="От левого края" decimal value={h.x} edit={(x) => change({ x })} />}
              {editY && <Num title="От верхнего края" decimal value={h.y} edit={(y) => change({ y })} />}
            </div>
            <label className="cb-field">
              <span>Диаметр × глубина, мм</span>
              <select
                value={h.diameter + 'x' + h.depth}
                onChange={(e) => {
                  const [diameter, depth] = e.target.value.split('x').map(Number)
                  change({ diameter, depth })
                }}
              >
                {(h.kind === 'face'
                  ? ['5x13', '8x13', '15x13', '20x13', '35x12', '50x12', '5x0', '8x0', '60x0']
                  : ['5x34', '8x24', '8x34']
                ).map((v) => (
                  <option key={v} value={v}>
                    {v.replace('x0', ' · сквозное').replace('x', ' × ')}
                  </option>
                ))}
              </select>
            </label>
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
            disabled={!hasSize || list.length >= 120}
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
        {!hasSize && <p className="hint">Сначала заполните размеры.</p>}
      </div>
      <button className="cta next" onClick={finish}>
        Проверить заказ
        <ArrowRight />
      </button>
    </>
  )
}
