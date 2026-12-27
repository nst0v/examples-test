import { displayDecor } from './decorPalette'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Plus, Trash2 } from 'lucide-react'
import { Swatch } from './Palette'
import type { Concern, Cut } from './types'

type Props = {
  checks: { part: Cut; list: Concern[] }[]
  p: Cut
  add: (copy?: boolean) => void
  select: (key: string) => void
  remove: () => void
  examples: () => void
  fresh: () => void
}
export function PartMenu({ checks, p, add, remove, examples, select, fresh }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const dismiss = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  function hide() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  return (
    <div
      ref={box}
      className="menu-anchor"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          hide()
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        if (!open) setOpen(true)
        const direction = e.key === 'ArrowDown' ? 1 : -1
        requestAnimationFrame(() => {
          if (!box.current) return
          const buttons = Array.from(
            box.current.querySelectorAll<HTMLButtonElement>('.part-menu button:enabled'),
          ).filter((b) => b.getClientRects().length > 0)
          const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
          buttons[
            i < 0 && direction < 0 ? buttons.length - 1 : (i + direction + buttons.length) % buttons.length
          ]?.focus()
        })
      }}
    >
      <button
        className="cb-title"
        ref={trigger}
        aria-expanded={open}
        aria-controls={open ? 'part-menu' : undefined}
        onClick={() => setOpen(!open)}
      >
        Деталь № {p.id || '—'} <ChevronDown />
      </button>
      {open && (
        <div
          className="part-menu"
          id="part-menu"
          role="group"
          aria-label="Действия с деталью"
          onClick={(e) => {
            if ((e.target as Element).closest('button')) hide()
          }}
        >
          <div className="part-options">
            {checks.map(({ part: c, list }) => (
              <button
                key={c.key}
                aria-current={p.key === c.key ? 'true' : undefined}
                onClick={() => select(c.key)}
              >
                <Swatch value={c.decor} />
                <span>
                  <strong>
                    № {c.id || '—'} · {c.b || '—'} × {c.c || '—'} мм · {c.qty || '—'} шт.
                  </strong>
                  <small>{displayDecor(c.decor) || 'Без декора'}</small>
                  {list[0] && <small className={list[0].level}>{list[0].title}</small>}
                </span>
                {c.key === p.key && <Check />}
              </button>
            ))}
          </div>
          <button onClick={() => add()}>
            <Plus /> Добавить деталь
          </button>
          <button onClick={() => add(true)}>
            <Copy /> Дублировать
          </button>
          <button className="mobile-new" onClick={fresh}>
            Новый заказ
          </button>
          <button className="example-option" onClick={examples}>
            Примеры
          </button>
          <button className="remove" onClick={remove}>
            <Trash2 /> Удалить
          </button>
        </div>
      )}
    </div>
  )
}
