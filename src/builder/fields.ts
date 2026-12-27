import type { Customer } from './types'
import { MAX_TEXT } from './limits'

export type Bounds = { min: number; max: number; decimal?: boolean }
export function interpretNumber(raw: string, { min, max, decimal }: Bounds) {
  const format = (n: number) => String(n).replace('.', ',')
  const range = 'От ' + format(min) + ' до ' + format(max) + '.'
  const s = raw
    .trim()
    .replace(/^(\d{1,3})[ \u00a0\u202f](\d{3})(?=[.,]|$)/, '$1$2')
    .replace('.', ',')
  if (!s) return raw === '' ? { empty: true, message: '' } : { message: range }
  if (!(decimal ? /^\d{1,4}(?:,\d{0,2})?$/ : /^\d{1,4}$/).test(s))
    return {
      message: decimal
        ? 'Нужны цифры и до двух знаков после запятой. ' + range
        : 'Введите целое число. ' + range,
    }
  const n = Number(s.replace(',', '.'))
  if (n > max || (n === 0 && !decimal)) return { message: range }
  if (n < min || s.endsWith(','))
    return { prefix: s, message: s.endsWith(',') ? 'Допишите дробную часть.' : range }
  return { value: n, display: s, message: '' }
}
export const forbidden = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u
export function textProblem(value: string, required = true) {
  const s = value.trim()
  if (!required && !s) return ''
  if (s.length > MAX_TEXT || forbidden.test(value))
    return 'Введите до ' + MAX_TEXT + ' символов без служебных знаков.'
  if (!/[\p{L}\p{N}]/u.test(s) || /^[=+@-]/.test(s)) return 'Укажите название или артикул.'
  return ''
}
export const contactMax = { name: 100, phone: 30, email: 254 }
export function contactProblem(field: keyof typeof contactMax, raw: string) {
  const s = raw.trim()
  if (!s) return ''
  if (raw.length > contactMax[field] || forbidden.test(raw)) return 'Проверьте длину и символы.'
  if (field === 'name') {
    if (
      !/^\p{L}[\p{L}\p{M} .’'\u00a0-]*$/u.test(s) ||
      s.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length < 2
    )
      return 'Укажите фамилию и имя буквами.'
  }
  if (field === 'phone') {
    const digits = s.replace(/\D/g, '')
    const lengthOK = s.startsWith('+')
      ? digits.startsWith('7')
        ? digits.length === 11
        : /^[1-9]/.test(digits) && digits.length >= 8 && digits.length <= 15
      : /^(?:[78]\d{10}|[1-9]\d{9})$/.test(digits)
    if (
      !lengthOK ||
      !/^\+?[\d() \u00a0-]+$/.test(s) ||
      !/^(?:[^()]*\(\d{1,5}\))?[^()]*$/.test(s) ||
      /--|-$|^-/.test(s) ||
      /^(\d)\1+$/.test(digits)
    )
      return 'Проверьте номер, например +7 (999) 123-45-67.'
  }
  if (field === 'email') {
    const [user, host, ...extra] = s.split('@')
    const domain = host?.split('.') ?? []
    if (
      extra.length ||
      !user ||
      user.length > 64 ||
      user.startsWith('.') ||
      user.endsWith('.') ||
      s.includes('..') ||
      !/^[\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-]+$/u.test(user) ||
      domain.length < 2 ||
      !domain.every((d) => /^[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u.test(d)) ||
      !/^(?:\p{L}{2,63}|xn--[a-z0-9-]{2,59})$/iu.test(domain.at(-1)!)
    )
      return 'Укажите адрес вида name@example.ru.'
  }
  return ''
}
export function contactStatus(customer: Customer) {
  const fields = ['name', 'phone', 'email'] as const
  const invalid = fields.some((f) => contactProblem(f, customer[f]))
  return { invalid, complete: !invalid && fields.every((f) => !!customer[f].trim()) }
}
