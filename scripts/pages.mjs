import { readFile, readdir, writeFile } from 'node:fs/promises'

// The public branch is a standalone constructor. Fail closed if a local build
// adds customer data, photos, source maps or the review page to dist/.
const files = await readdir('dist', { recursive: true })
for (const path of files) {
  const name = path.replaceAll('\\', '/')
  if (!['assets', 'index.html'].includes(name) && !/^assets\/[\w-]+\.(js|css|woff2)$/.test(name))
    throw new Error('В публичной сборке есть лишний файл: ' + path)
}
const licenses = []
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'xlsx',
  'fflate',
  '@fontsource-variable/inter',
]) {
  const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8')
  licenses.push(name + '\n' + license.trim())
}
await writeFile('dist/licenses.txt', licenses.join('\n\n') + '\n')
await writeFile('dist/.nojekyll', '\n')
