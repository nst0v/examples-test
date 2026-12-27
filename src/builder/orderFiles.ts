import { needsDrawing } from './base'
import { drawingJpeg } from './drawingExport'
import { validate } from './rules'
import type { Customer, Cut } from './types'

export function saveFile(name: string, data: Blob) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(data)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export const sketchName = (part: Cut) => 'Деталь ' + part.id + '.jpg'

// The same in-memory files back both the demonstration and explicit downloads.
export async function prepareFiles(
  parts: Cut[],
  customer: Customer,
  sketches: boolean,
  signal: AbortSignal,
  mode: 'order' | 'draft' = 'order',
) {
  // Apply the same checks to Excel alone, ZIP and the demo form.
  for (const part of parts) {
    signal.throwIfAborted()
    const error = validate(part, parts).find((issue) => issue.level === 'error' || mode === 'order')
    if (error) throw new Error('Деталь № ' + part.id + '. ' + error.title + '. ' + error.detail)
  }
  const { writeBooks } = await import('./excel')
  signal.throwIfAborted()
  const books = writeBooks(parts, {
    name: customer.name.trim(),
    phone: customer.phone.trim(),
    email: customer.email.trim(),
    pack: customer.pack,
  })
  const files: Record<string, Uint8Array> = {}
  for (const book of books) files[book.name] = book.bytes
  if (sketches) {
    for (const part of parts.filter(needsDrawing)) {
      signal.throwIfAborted()
      try {
        files['Эскизы/' + sketchName(part)] = new Uint8Array(await (await drawingJpeg(part)).arrayBuffer())
      } catch (e) {
        throw new Error('Деталь № ' + part.id + '. ' + (e instanceof Error ? e.message : 'Эскиз недоступен.'))
      }
    }
  }
  signal.throwIfAborted()
  if (!sketches && books.length === 1) {
    return {
      name: books[0].name,
      blob: new Blob([books[0].bytes.slice().buffer], { type: 'application/vnd.ms-excel' }),
    }
  }
  const { zipSync } = await import('fflate')
  signal.throwIfAborted()
  const bytes = zipSync(files, { level: 1 })
  return { name: 'Заказ на распил.zip', blob: new Blob([bytes.slice().buffer], { type: 'application/zip' }) }
}
