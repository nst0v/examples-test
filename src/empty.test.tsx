import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import App from './App'

vi.mock('./generated/order.json', () => ({
  default: {
    parts: [],
    books: [],
    photos: [],
    examples: [],
    templates: [],
    nameMismatch: false,
    templateJ7Formula: false,
  },
}))
it('показывает пустой заказ без вымышленной детали и без пробного расчёта', () => {
  const html = renderToStaticMarkup(<App />)
  expect(html).toContain('Нет заполненных позиций')
  expect(html).not.toContain('Проверить вариант')
  expect(html).not.toContain('Добавить вопрос')
})
