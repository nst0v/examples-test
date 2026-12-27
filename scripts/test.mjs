import { readFile } from 'node:fs/promises'
import { startVitest } from 'vitest/node'
import { configDefaults } from 'vitest/config'

const order = JSON.parse(await readFile(new URL('../src/generated/order.json', import.meta.url), 'utf8'))
const exclude = [...configDefaults.exclude]
if (!order.books.length) {
  // Both suites read specific values directly from the two private Excel fixtures.
  console.log('Без исходных книг пропущены проверки расчётов демонстрационного заказа.')
  exclude.push('src/checks.test.ts', 'src/calculations.test.ts')
}
const filters = process.argv.slice(2)
await startVitest(filters.length ? filters : ['src'], { watch: false, exclude })
