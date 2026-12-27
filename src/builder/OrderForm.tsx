import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, ChevronDown, Download, FileImage, FileSpreadsheet, Send } from 'lucide-react'
import { Modal } from './Controls'
import { LengthPitch } from './Summary'
import { Text } from './Inputs'
import { needsDrawing } from './base'
import { contactMax, contactProblem, contactStatus } from './fields'
import { prepareFiles, saveFile, sketchName } from './orderFiles'
import type { Customer, Cut } from './types'
import './orderForm.css'

type Props = {
  parts: Cut[]
  customer: Customer
  edit: (customer: Customer) => void
  draft: boolean
  blocking: boolean
  close: () => void
}

const recipient = 'dspkomplekt@mail.ru'
const plurals = new Intl.PluralRules('ru')
function positions(n: number) {
  const form = plurals.select(n)
  return n + (form === 'one' ? ' позиция' : form === 'few' ? ' позиции' : ' позиций')
}
const fields = [
  ['name', 'Фамилия, имя, отчество', 'Иванов Иван Иванович', 'text'],
  ['phone', 'Телефон', '+7 (___) ___-__-__', 'tel'],
  ['email', 'Электронная почта', 'name@example.ru', 'email'],
] as const

export function OrderForm({ parts, customer, edit, draft, blocking, close }: Props) {
  const [books, setBooks] = useState<string[]>([])
  const [attempted, setAttempted] = useState(false)
  const [action, setAction] = useState<'submit' | 'xls' | 'zip' | null>(null)
  const [prepared, setPrepared] = useState<Awaited<ReturnType<typeof prepareFiles>>>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  const active = useRef<AbortController | null>(null)
  const contacts = contactStatus(customer)
  const sketches = parts.filter(needsDrawing)
  const busy = !!action
  const canDownload = !busy && !blocking && !contacts.invalid
  useEffect(() => {
    let live = true
    import('./excel')
      .then(({ bookNames }) => {
        if (live) setBooks(bookNames(parts))
      })
      .catch(() => {
        if (live) setError('Не удалось загрузить модуль Excel. Откройте форму ещё раз.')
      })
    return () => {
      live = false
      active.current?.abort()
    }
  }, [parts])
  useEffect(() => {
    if (prepared) {
      done.current?.closest('dialog')?.scrollTo(0, 0)
      done.current?.focus({ preventScroll: true })
    }
  }, [prepared])

  function update(patch: Partial<Customer>) {
    edit({ ...customer, ...patch })
    setMessage('')
    setError('')
  }

  async function prepare(mode: 'submit' | 'xls' | 'zip') {
    if (active.current || !canDownload || (mode === 'submit' && (draft || !contacts.complete))) return
    const controller = new AbortController()
    active.current = controller
    setAction(mode)
    setMessage('')
    setError('')
    try {
      const files = await prepareFiles(
        parts,
        customer,
        mode !== 'xls' && sketches.length > 0,
        controller.signal,
        draft ? 'draft' : 'order',
      )
      if (controller.signal.aborted) return
      if (mode === 'submit') {
        // Demo only. A successful result means the complete bundle was built locally.
        setPrepared(files)
        return
      }
      const incomplete = draft || !contacts.complete || (mode === 'xls' && sketches.length > 0)
      const name = incomplete
        ? files.name.endsWith('.zip')
          ? 'Черновик на распил.zip'
          : 'Черновик — ' + files.name
        : files.name
      saveFile(name, files.blob)
      setMessage(
        mode === 'xls' && sketches.length
          ? 'Сохранены только бланки, без эскизов.'
          : 'Файл подготовлен для скачивания.',
      )
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Не удалось подготовить заказ.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setAction(null)
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (draft || blocking || busy) return
    setAttempted(true)
    if (!contacts.complete) {
      const index = fields.findIndex(([key]) => !customer[key].trim() || contactProblem(key, customer[key]))
      form.current?.querySelectorAll('input')[index]?.focus()
      return
    }
    void prepare('submit')
  }
  const attachments = (
    <details className="order-attachments" open={books.length + sketches.length <= 3}>
      <summary>
        <span>Вложения</span>
        <span>
          {books.length || '…'} XLS
          {sketches.length > 0 && ' · ' + sketches.length + ' JPEG'}
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <ul>
        {books.map((name) => (
          <li key={name}>
            <FileSpreadsheet aria-hidden="true" />
            {name}
          </li>
        ))}
        {sketches.map((p) => (
          <li key={p.key}>
            <FileImage aria-hidden="true" />
            {sketchName(p)}
          </li>
        ))}
      </ul>
    </details>
  )
  const summary = (
    <div className="order-target">
      {!draft && (
        <p>
          <span>Получатель</span>
          <strong>ДСП Комплект</strong> <span>{recipient}</span>
        </p>
      )}
      <p>
        <span>Заказ</span>
        <strong>{positions(parts.length)}</strong>
        <span>Всего {parts.reduce((sum, p) => sum + p.qty, 0)} шт.</span>
      </p>
    </div>
  )
  if (prepared)
    return (
      <Modal title="Заказ подготовлен" close={close}>
        <div role="status" className="order-success">
          <Check aria-hidden="true" />
          <p>
            <strong>Демонстрация завершена</strong>
            <br />
            Письмо не отправлено. Файлы сформированы в браузере.
          </p>
        </div>
        {summary}
        {attachments}
        <div className="order-receipt">
          <strong>{customer.name}</strong>
          <span>
            {customer.phone} · {customer.email}
          </span>
          <span>{customer.pack ? 'С упаковкой' : 'Без упаковки'}</span>
        </div>
        <button className="cta" ref={done} onClick={close}>
          Готово
        </button>
        <button className="textbtn save-complete" onClick={() => saveFile(prepared.name, prepared.blob)}>
          <Download />
          Скачать {prepared.name.endsWith('.zip') ? 'комплект в ZIP' : 'Excel'}
        </button>
      </Modal>
    )
  return (
    <Modal title={draft ? 'Скачать черновик' : 'Оформление заказа'} close={close}>
      <form className="order-form" ref={form} onSubmit={submit} noValidate autoComplete="off">
        {summary}
        {attachments}
        {!draft && <LengthPitch parts={parts} />}
        {draft && (
          <p className="hint">Остались вопросы по деталям. До согласования доступен только черновик.</p>
        )}
        <fieldset className="order-fields" disabled={busy}>
          <legend className="sr-only">Контакты и упаковка</legend>
          {fields.map(([key, title, hint, mode]) => (
            <Text
              key={key}
              title={title}
              hint={hint}
              len={contactMax[key]}
              mode={mode}
              problem={
                contactProblem(key, customer[key]) ||
                (attempted && !customer[key].trim() ? 'Заполните поле.' : '')
              }
              value={customer[key]}
              edit={(v) => update({ [key]: v })}
            />
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={customer.pack}
              onChange={(e) => update({ pack: e.target.checked })}
            />
            Нужна упаковка
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        {!draft && (
          <div className="order-submit">
            <p id="demo-note">
              <strong>Демо.</strong> Письмо не отправится. Данные останутся в браузере.
            </p>
            <button
              type="submit"
              className="cta send-order"
              disabled={busy || blocking}
              aria-describedby="demo-note"
            >
              <Send aria-hidden="true" />
              {action === 'submit' ? 'Готовим файлы…' : 'Отправить заказ'}
            </button>
          </div>
        )}
        <div className="order-downloads">
          {sketches.length > 0 && (
            <button
              type="button"
              className={draft ? 'cta' : 'textbtn'}
              disabled={!canDownload}
              onClick={() => void prepare('zip')}
            >
              <Download />
              {action === 'zip' ? 'Подготовка…' : 'Расчет и эскизы'}
            </button>
          )}
          <button
            type="button"
            className={draft && !sketches.length ? 'cta' : 'textbtn'}
            disabled={!canDownload}
            onClick={() => void prepare('xls')}
          >
            {!sketches.length && <Download />}
            {action === 'xls'
              ? 'Подготовка…'
              : sketches.length
                ? 'Скачать только расчет в Excel'
                : 'Скачать Excel'}
          </button>
        </div>
        {message && <small role="status">{message}</small>}
      </form>
    </Modal>
  )
}
