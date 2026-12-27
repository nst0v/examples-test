// Build an offline copy of the constructor with no customer files or external services.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { strToU8, unzipSync, zipSync } from 'fflate'

const { output } = await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  mode: 'pages',
  base: './',
  plugins: [react()],
  build: {
    write: false,
    emptyOutDir: false,
    copyPublicDir: false,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    sourcemap: false,
    reportCompressedSize: false,
    rolldownOptions: { input: resolve('index.html'), output: { codeSplitting: false } },
  },
})

const entry = output.find((f) => f.fileName === 'index.html')
const js = output.find((f) => f.type === 'chunk' && f.isEntry)
const css = output.find((f) => f.fileName.endsWith('.css'))
assert(
  entry && js && css && output.length === 3,
  'Unexpected bundle: ' + output.map((f) => f.fileName).join(', '),
)
assert.deepEqual([...js.imports, ...js.dynamicImports], [])
assert(!Object.keys(js.modules).some((id) => /[/\\](data|src[/\\]generated)[/\\]|review\.html$/.test(id)))
assert(!/<\/script\b/i.test(js.code) && !/<\/style\b|@import\b/i.test(css.source))
for (const url of css.source.matchAll(/url\(\s*["']?([^)"']+)/gi)) assert(url[1].startsWith('data:'))
assert(css.source.includes('data:image/webp') && css.source.match(/data:font\/woff2/g)?.length >= 2)

const packages = [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'xlsx',
  'fflate',
  '@fontsource-variable/inter',
]
const notices = await Promise.all(
  packages.map(async (name) => {
    const dir = 'node_modules/' + name
    const { version } = JSON.parse(await readFile(dir + '/package.json', 'utf8'))
    return name + ' ' + version + '\n' + (await readFile(dir + '/LICENSE', 'utf8'))
  }),
)
const licenses = notices.join('\n\n')
assert(!/<\/script\b/i.test(licenses))

// Use callbacks so minified replacement strings such as "$&" remain unchanged.
const html = entry.source
  .replace(
    '</body>',
    () => '  <script type="text/plain" id="third-party-licenses">\n' + licenses + '\n</script>\n  </body>',
  )
  .replace(
    '<script type="module" crossorigin src="./' + js.fileName + '"></script>',
    () => '<script type="module">\n' + js.code + '\n</script>',
  )
  .replace(
    '<link rel="stylesheet" crossorigin href="./' + css.fileName + '">',
    () => '<style>\n' + css.source + '\n</style>',
  )
assert(html.includes(js.code) && html.includes(css.source) && html.includes(licenses))
assert(!html.includes('./assets/') && !html.includes('review.html'))

const name = 'konstruktor.html'
const bytes = strToU8(html)
const archive = zipSync({ [name]: bytes }, { level: 9 })
const extracted = unzipSync(archive)
assert.deepEqual(Object.keys(extracted), [name])
assert.deepEqual(extracted[name], bytes)
await mkdir('screenshots/demo', { recursive: true })
await writeFile('screenshots/demo/' + name, bytes)
await writeFile('screenshots/demo.zip', archive)
console.log('screenshots/demo/' + name, bytes.length, 'bytes')
console.log('screenshots/demo.zip', archive.length, 'bytes')
