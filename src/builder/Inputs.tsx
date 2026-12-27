import { useEffect, useId, useRef, useState, type HTMLAttributes } from 'react'
import { fmt } from './base'
import { interpretNumber, forbidden, type Bounds } from './fields'
import { MAX_TEXT } from './limits'

type NumProps = Bounds & {
  issueId?: string
  prefix?: string
  title: string
  value: number
  edit: (n: number) => void
  unit?: string
  problem?: string
}
export function Num({
  issueId,
  prefix,
  title,
  value,
  edit,
  unit = 'мм',
  min,
  max,
  decimal = false,
  problem = '',
}: NumProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [warning, warn] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const initial = useRef(value)
  const rejected = useRef(false)
  const expiry = useRef<number | undefined>(undefined)
  const id = useId()
  const previous =
    max < min
      ? 'Нет места для отверстия.'
      : value > 0 && (value < min || value > max)
        ? 'От ' + fmt(min) + ' до ' + fmt(max) + '.'
        : ''
  const error = warning || problem || (issueId ? '' : previous)
  const invalid = !!error || !!issueId
  // During entry the input can hold a prefix (e.g. “2” in 22,5).
  // Never send a partial decimal, an empty string or a rejected paste to geometry.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(expiry.current)
    },
    [],
  )
  function reset() {
    window.clearTimeout(timer.current)
    setDraft(null)
    if (initial.current !== value) edit(initial.current)
  }
  function complete() {
    window.clearTimeout(timer.current)
    if (draft === null) return
    const parsed = interpretNumber(draft, { min, max, decimal })
    if (parsed.empty) {
      if (value) edit(0)
      warn('Заполните поле.')
    } else if (parsed.value === undefined) {
      warn('Не принято. ' + parsed.message)
      reset()
      return
    } else {
      if (parsed.value !== value) edit(parsed.value)
      warn('')
    }
    setDraft(null)
  }
  return (
    <label className="cb-field">
      <span>
        {prefix}
        {title}
      </span>
      <div className={'cb-input' + (invalid ? ' invalid' : '')}>
        <input
          aria-label={title}
          aria-invalid={invalid}
          aria-describedby={issueId ? id + ' ' + issueId : id}
          autoComplete="off"
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={draft ?? (value ? fmt(value) : '')}
          placeholder="—"
          onFocus={(e) => {
            window.clearTimeout(expiry.current)
            rejected.current = false
            initial.current = value
            warn('')
            e.target.select()
          }}
          onPointerDown={() => {
            rejected.current = false
          }}
          onBlur={() => {
            complete()
            expiry.current = window.setTimeout(() => warn(''), 3800)
          }}
          onPaste={(e) => {
            // Browsers remove newlines from single-line inputs. Do not join pasted cells into one number.
            const input = e.currentTarget
            const raw = e.clipboardData.getData('text')
            const combined =
              input.value.slice(0, input.selectionStart ?? 0) +
              raw.trim() +
              input.value.slice(input.selectionEnd ?? input.value.length)
            const result = interpretNumber(combined, { min, max, decimal })
            if (result.value === undefined || /[\r\n\t]/.test(raw.trim())) {
              e.preventDefault()
              rejected.current = true
              reset()
              warn('Не принято. ' + (result.message || 'Вставьте одно число.'))
            }
          }}

          onKeyDown={(e) => {
            // If a sign or exponent was just rejected, never append the remaining
            // keystrokes to the previous valid number. Resume on explicit correction.
            if (rejected.current) {
              const target = e.currentTarget
              if (
                e.ctrlKey ||
                e.metaKey ||
                ['Escape', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight'].includes(e.key) ||
                (target.value && target.selectionStart === 0 && target.selectionEnd === target.value.length)
              )
                rejected.current = false
              else if (e.key.length === 1) {
                e.preventDefault()
                return
              }
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
            if (e.key === 'Escape') {
              e.preventDefault()
              reset()
              warn('')
            }
          }}
          onChange={(e) => {
            window.clearTimeout(timer.current)
            const result = interpretNumber(e.target.value, { min, max, decimal })
            if (result.empty) {
              setDraft('')
              warn('')
              return
            }
            if (result.prefix !== undefined) {
              setDraft(result.prefix)
              warn('')
              return
            }
            if (result.value === undefined) {
              rejected.current = true
              warn('Не принято. ' + result.message)
              reset()
              return
            }
            rejected.current = false
            setDraft(result.display!)
            warn('')
            const number = result.value
            if (value !== number) timer.current = window.setTimeout(() => edit(number), 140)
          }}
        />
        <small>{unit}</small>
      </div>
      <small id={id} role={error ? 'alert' : undefined} className={error ? 'field-error' : 'sr-only'}>
        {error || 'От ' + fmt(min) + ' до ' + fmt(max) + ' ' + unit}
      </small>
    </label>
  )
}

type TextProps = {
  prefix?: string
  title: string
  value: string
  edit: (v: string) => void
  hint?: string
  len?: number
  problem?: string
  mode?: HTMLAttributes<HTMLInputElement>['inputMode']
  list?: string
}
export function Text({
  prefix,
  title,
  value,
  edit,
  hint = '',
  len = MAX_TEXT,
  problem = '',
  mode = 'text',
  list,
}: TextProps) {
  const [warning, warn] = useState('')
  const id = useId()
  const message = problem || warning
  return (
    <label className="cb-field">
      <span>
        {prefix}
        {title}
      </span>
      <input
        aria-label={title}
        type="text"
        inputMode={mode}
        list={list}
        value={value}
        aria-invalid={!!message}
        aria-describedby={message ? id : undefined}
        onChange={(e) => {
          const text = e.target.value
          if ((text.length > len || forbidden.test(text)) && text.length >= value.length) {
            warn('До ' + len + ' символов без служебных знаков.')
            return
          }
          edit(text)
          warn('')
        }}
        placeholder={hint}
      />
      {message && (
        <small id={id} role="alert" className="field-error">
          {message}
        </small>
      )}
    </label>
  )
}
