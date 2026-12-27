import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { categories, matchesDecor, palette, sampleFor, selectedTone, tones, type Decor } from './decorPalette'
import { availableDecors } from './decor'
import { samples } from './base'
import { Text } from './Inputs'
import './palette.css'

export function Swatch({ item, value = '' }: { item?: Decor; value?: string }) {
  const sample = item ?? sampleFor(value)
  if (!sample) return <span aria-hidden="true" className={'swatch cb-' + samples(value)} />
  const index = sample.tile
  return (
    <span className="swatch" aria-hidden="true" style={{ backgroundColor: sample.rgb }}>
      <span
        style={{ backgroundPosition: ((index % 12) * 100) / 11 + '% ' + Math.floor(index / 12) * 10 + '%' }}
      />
    </span>
  )
}

type Choice = { value: string; edit: (value: string) => void }
export function MaterialField({
  value,
  edit,
  problem,
  open,
}: Choice & { problem?: string; open: () => void }) {
  const [manual, setManual] = useState(false)
  const current = sampleFor(value)
  const errorId = useId()
  const ref = useRef<HTMLDivElement>(null)
  function toggle() {
    setManual(!manual)
    if (manual) open()
    else requestAnimationFrame(() => ref.current?.querySelector('input')?.focus())
  }
  return (
    <div className="material" ref={ref}>
      {manual ? (
        <Text
          title="Цвет или артикул ЛДСП"
          problem={problem}
          value={value}
          edit={edit}
          hint="Введите название декора"
        />
      ) : (
        <div className="cb-field">
          <span>Цвет или артикул ЛДСП</span>
          <button
            type="button"
            className="palette-trigger"
            aria-haspopup="dialog"
            aria-invalid={!!problem}
            aria-describedby={problem ? errorId : undefined}
            onClick={open}
          >
            <Swatch item={current} value={value} />
            <span>
              <strong>{current?.name || value || 'Выбрать цвет'}</strong>
              <small>{current?.code || 'Открыть палитру'}</small>
            </span>
            <ChevronDown />
          </button>
          {problem && (
            <small id={errorId} className="field-error" role="alert">
              {problem}
            </small>
          )}
        </div>
      )}
      <button className="manual-mode textbtn" onClick={toggle}>
        {manual ? 'Выбрать из палитры' : 'Ввести вручную'}
      </button>
    </div>
  )
}

export function Palette({
  value,
  edit,
  thickness,
  close,
}: Choice & { thickness: number; close: () => void }) {
  const [query, search] = useState('')
  const [group, selectGroup] = useState<(typeof categories)[number]>('Все')
  const [moisture, setMoisture] = useState(false)
  const results = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const current = sampleFor(value)
  const tone = selectedTone(query)
  const allowed = useMemo(() => new Set(availableDecors(thickness)), [thickness])
  const visible = palette
    .filter(
      (item) =>
        (group === 'Все' || group === item.group) &&
        (!moisture || item.resistant) &&
        matchesDecor(item, query),
    )
    .sort((a, b) => Number(allowed.has(b.code)) - Number(allowed.has(a.code)))
  useLayoutEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return
    const frame = requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [])
  useLayoutEffect(() => {
    results.current!.scrollTop = 0
  }, [query, group, moisture])
  function move(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || !results.current) return
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    const buttons = Array.from(results.current.querySelectorAll<HTMLButtonElement>('.palette-item'))
    const index = buttons.indexOf(e.target as HTMLButtonElement)
    if (index === -1) {
      if (e.target !== input.current) return
      const first = buttons.find((b) => !b.disabled)
      if (e.key === 'ArrowDown' || (e.key === 'Enter' && query.trim())) {
        e.preventDefault()
        if (e.key === 'Enter' && buttons.filter((b) => !b.disabled).length === 1) first?.click()
        else first?.focus()
      }
      return
    }
    const cols = getComputedStyle(results.current).gridTemplateColumns.split(' ').length
    const jumps: Record<string, number> = { ArrowDown: cols, ArrowUp: -cols, ArrowLeft: -1, ArrowRight: 1 }
    const delta = jumps[e.key]
    if (!delta) return
    e.preventDefault()
    let next = index + delta
    while (buttons[next]?.disabled) next += delta
    if (next < 0 && e.key === 'ArrowUp') input.current?.focus()
    else buttons[next]?.focus()
  }
  return (
    <div className="palette" onKeyDown={move}>
      <div className="palette-tools">
        <label className="palette-search">
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            autoComplete="off"
            placeholder="Цвет, название или артикул"
            aria-label="Поиск по цвету, названию или артикулу"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="palette-tones" role="group" aria-label="Поиск по оттенку">
          {tones.map(([name, rgb]) => {
            const selected = tone === name
            return (
              <button
                key={name}
                aria-label={name}
                title={name}
                aria-pressed={selected}
                onClick={() => search(selected ? '' : name)}
              >
                <span style={{ backgroundColor: rgb }}>{selected && <Check aria-hidden="true" />}</span>
              </button>
            )
          })}
        </div>
        <label className="check">
          <input type="checkbox" checked={moisture} onChange={(e) => setMoisture(e.target.checked)} />
          Влагостойкие
        </label>
      </div>
      <div className="palette-categories" role="group" aria-label="Тип декора">
        {categories.map((c) => (
          <button key={c} aria-pressed={group === c} onClick={() => selectGroup(c)}>
            {c}
          </button>
        ))}
      </div>
      <div ref={results} className="palette-results">
        {visible.map((item) => {
          const chosen = current === item,
            available = allowed.has(item.code)
          return (
            <button
              className="palette-item"
              key={item.code}
              aria-pressed={chosen}
              disabled={!available}
              onClick={() => edit(chosen ? value : item.value)}
            >
              <span className="palette-sample">
                <Swatch item={item} />
                {item.resistant && <span className="moisture">Влагостойкий</span>}
                {chosen && <Check aria-hidden="true" />}
              </span>
              <strong>{item.name}</strong>
              <span className="palette-data">
                <small>{item.article}</small>
                <span className="palette-sizes" title={'Толщина плиты — ' + item.sizes.join(', ') + ' мм'}>
                  {available ? item.sizes.join('/') + ' мм' : 'Нет для ' + thickness + ' мм'}
                </span>
              </span>
            </button>
          )
        })}
        {!visible.length && (
          <div className="no-results">
            <strong>Декоры не найдены</strong>
            <button
              className="textbtn"
              onClick={() => {
                search('')
                selectGroup('Все')
                setMoisture(false)
                input.current?.focus()
              }}
            >
              Сбросить фильтры
            </button>
          </div>
        )}
      </div>
      <div className="palette-caption">
        <span role="status">
          Показано {visible.length} из {palette.length}
        </span>
        <span>Плита {thickness} мм</span>
      </div>
    </div>
  )
}
