import { readdir, writeFile } from 'node:fs/promises'

// Local QA artefacts live outside the Vite build and can be opened offline.
const titles = {
  '01-compare': '№ 7 · Сравнение',
  '01-full': '№ 7 · Вся страница',
  '02-excel': 'Исходная ячейка C11',
  '03-photo': 'Фото с отметками',
  '04-original': 'Полный снимок',
  '05-trial': 'Проба 428 мм',
  '05-trial-full': 'Проба · Вся страница',
  '06-detail': 'Подробности проверки',
  '07-drawing': 'Чертёж',
  '07-list': 'Выбор детали',
  '08-rotation': '№ 10 · Поворот',
  '09-editor': 'Редактор вопроса',
  '10-questions': 'Список вопросов',
  '11-sources': 'Источники',
  '12-examples': 'Примеры оформления',
  '13-totals': 'Сверка итогов',
  '14-formula': 'Вклад строк',
  '15-match': '№ 9 · Совпадение',
}
const groups = []
const dirs = (await readdir('screenshots')).filter((name) => /^\d+x\d+(-200)?$/.test(name))
for (const dir of dirs) {
  const files = (await readdir('screenshots/' + dir)).filter((f) => /^[\da-z-]+\.png$/.test(f))
  const label = dir.replace('x', ' × ').replace('-200', ' · текст 200%')
  const links = files.map((file) => {
    const key = file.split('.')[0]
    const desc = titles[key] || 'Деталь № ' + key.split('-').at(-1)
    return `<a href="${dir}/${file}"><img loading="lazy" src="${dir}/${file}" alt=""><span>${desc}</span></a>`
  })
  groups.push({ dir, label, links })
}
groups.sort((a, b) =>
  a.dir === '1366x768' ? -1 : b.dir === '1366x768' ? 1 : b.links.length - a.links.length,
)
await writeFile(
  'screenshots/index.html',
  `<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,"><title>Проверка заказа · Снимки экрана</title>
<style>
*{box-sizing:border-box}body{max-width:1600px;margin:auto;padding:20px;font:16px/1.45 system-ui;color:#222b28;background:#f3f3f0}
h1{font-size:24px;margin:12px 0 20px}h2{font-size:18px;margin:32px 0 12px}
a{color:#005a51;text-decoration:none;background:white;border-radius:6px;overflow:hidden;border:1px solid #dfe3dd}
a:hover,a:focus-visible{outline:2px solid #0a6b60}
nav{display:flex;flex-wrap:wrap;gap:8px}nav a,span{display:block;padding:10px 12px;font-size:15px;font-weight:550}
section{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(315px,100%),1fr));gap:16px}
img{display:block;height:240px;width:100%;object-fit:contain;object-position:top;background:#e6e9e5;border-bottom:1px solid #dfe3dd}
</style></head>
<body><h1>Проверка заказа · Снимки экрана</h1>
<nav>${groups.map((g) => `<a href="#s${g.dir}">${g.label}</a>`).join('')}</nav>
${groups.map((g) => `<h2 id="s${g.dir}">${g.label}</h2><section>${g.links.join('')}</section>`).join('')}
</body></html>`,
)
