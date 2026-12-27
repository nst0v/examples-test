// Column G may contain either a decor or an instruction (order form, points 7–8).
// Keep even a negated instruction as a note, without asking for an extra drawing.
const profiles = [
  /[rр]\s*=?\s*\d+|радиус|скругл|закругл|округл[а-я]* уг|криволин|фигурн|волнообразн/,
  /(?:полу)?овал|полукруг|эллипс|арочн|трапец|треугольн|многоугольн|[гптlz]-? ?образн/,
  // «Кромка по кругу» and «круглое отверстие» do not change the outline.
  /кругл(?![а-я]* отверст)|(?:в форме|в виде) круга|круг(?=$| [ø⌀дd\d])/,
  /скос|скошен|срез|(?:отрезать|спилить|обрезать) угол|под углом|(?:наклонный|косой) рез/,
  /фрезер|вырез|выемк|выпил|пропил|запил|фаск|паз(?:а|ы|ов|ом|ами)?(?![а-я])/,
]
const contour = new RegExp(
  String.raw`(?<![\p{L}\d])(?:${profiles.map((p) => p.source).join('|')})\p{L}*`,
  'u',
)
const drilling = /(?<!\p{L})(?:присадк|присадоч|присадить|(?:про|за)?сверл|отверсти|петл|петель)\p{L}*/u
const negativeBefore =
  /(?:^| )(?:без(?: дополнительн\p{L}+)?(?: \p{L}+ и)?|не(?: делать| выполнять| надо| нуж\p{L}+| требуется)?) $/u
const negativeAfter =
  /^(?: (?:под петл|форм|полк|детал|столешниц|угол)\p{L}*)?\s*[-–—:]?\s*(?:не (?:нуж|надо|требу|дела|выполня|сверл)|нет$)/u

// Evaluate the two kinds of work independently, e.g. «Скруглить угол без сверления».
function requested(phrase: string, match: RegExpExecArray) {
  const before = phrase.slice(0, match.index)
  const after = phrase.slice(match.index + match[0].length)
  return !negativeBefore.test(before) && !negativeAfter.test(after)
}

export function operations(note: string) {
  let mentioned = false
  let shape = false
  let drill = false
  const text = note
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[‐‑–—]/gu, '-')
    .replace(/\s+/gu, ' ')
  const uncertain = /\d\s*(?:мм\s*)?\?/u.test(text)
  for (const phrase of text.split(/[,;.!?·]| (?:но|а) /u)) {
    const profile = contour.exec(phrase)
    const holes = drilling.exec(phrase)
    if (profile || holes) mentioned = true
    if (profile && requested(phrase, profile)) shape = true
    if (holes && requested(phrase, holes)) drill = true
  }
  return { mentioned: mentioned || uncertain, shape, drill, uncertain }
}
