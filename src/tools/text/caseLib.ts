/** Pure case-conversion helpers for the Case converter tool. */

/**
 * Split text into words for programmer cases. Handles separators, punctuation,
 * camel/Pascal boundaries, acronyms (XMLHttpRequest → XML Http Request) and
 * digits (digits stick to the preceding word: utf8String → utf8 String).
 */
export function splitWords(text: string): string[] {
  const spaced = text
    // Drop apostrophes inside words: don't → dont.
    .replace(/(\p{L})['’](\p{L})/gu, '$1$2')
    // lower/digit → Upper: fooBar, utf8String
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    // Acronym end: XMLHttp → XML Http
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
  return spaced.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

const lower = (s: string) => s.toLowerCase()
const upper = (s: string) => s.toUpperCase()
const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s)

export const toCamel = (t: string) =>
  splitWords(t)
    .map((w, i) => (i === 0 ? lower(w) : capitalize(w)))
    .join('')
export const toPascal = (t: string) => splitWords(t).map(capitalize).join('')
export const toSnake = (t: string) => splitWords(t).map(lower).join('_')
export const toScreamingSnake = (t: string) => splitWords(t).map(upper).join('_')
export const toKebab = (t: string) => splitWords(t).map(lower).join('-')
export const toCobol = (t: string) => splitWords(t).map(upper).join('-')
export const toTrain = (t: string) => splitWords(t).map(capitalize).join('-')
export const toDot = (t: string) => splitWords(t).map(lower).join('.')
export const toPath = (t: string) => splitWords(t).map(lower).join('/')

/** Words that stay lower-case in Title Case unless first or last. */
export const SMALL_WORDS = new Set(
  'a an and as at but by en for if in nor of on or per the to v v. vs vs. via with from into onto over up yet so'.split(' '),
)

/** Expose camel and snake boundaries as spaces, keeping other punctuation. */
function humanize(text: string): string {
  return text
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/_+/g, ' ')
}

/** Title Case with the small-words rule; preserves punctuation and spacing. */
export function toTitle(text: string): string {
  const src = humanize(text).toLowerCase()
  const re = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu
  const matches = [...src.matchAll(re)]
  let out = ''
  let last = 0
  matches.forEach((m, i) => {
    const start = m.index
    const word = m[0]
    const before = src.slice(last, start)
    // Capitalise after sentence punctuation or a colon, even for small words.
    const afterBreak = /[:.!?\n]/.test(before)
    const isEdge = i === 0 || i === matches.length - 1
    const keepSmall = SMALL_WORDS.has(word) && !isEdge && !afterBreak
    out += before + (keepSmall ? word : word.charAt(0).toUpperCase() + word.slice(1))
    last = start + word.length
  })
  return out + src.slice(last)
}

/** Sentence case: lower-case, capitalise the first letter of each sentence and the pronoun "I". */
export function toSentence(text: string): string {
  const src = humanize(text).toLowerCase()
  return src.replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, pre: string, ch: string) => pre + ch.toUpperCase()).replace(/\bi\b(?=['’\s.,!?;:]|$)/g, 'I')
}

export function toAlternating(text: string): string {
  let i = 0
  let out = ''
  for (const ch of text) {
    if (/\p{L}/u.test(ch)) {
      out += i % 2 === 0 ? ch.toLowerCase() : ch.toUpperCase()
      i++
    } else out += ch
  }
  return out
}

export function toInverse(text: string): string {
  let out = ''
  for (const ch of text) {
    const u = ch.toUpperCase()
    out += ch === u ? ch.toLowerCase() : u
  }
  return out
}

const SLUG_MAP: Record<string, string> = { ß: 'ss', æ: 'ae', Æ: 'ae', ø: 'o', Ø: 'o', œ: 'oe', Œ: 'oe', đ: 'd', Đ: 'd', ł: 'l', Ł: 'l', þ: 'th', Þ: 'th', ð: 'd' }

/** URL slug: accents stripped (NFKD), lower-case ASCII, hyphen-separated. */
export function toSlug(text: string): string {
  return humanize(text)
    .replace(/[ßæÆøØœŒđĐłŁþÞð]/g, (c) => SLUG_MAP[c] ?? c)
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface CaseDef {
  id: string
  label: string
  fn: (text: string) => string
}

export const CASES: CaseDef[] = [
  { id: 'camel', label: 'camelCase', fn: toCamel },
  { id: 'pascal', label: 'PascalCase', fn: toPascal },
  { id: 'snake', label: 'snake_case', fn: toSnake },
  { id: 'screaming', label: 'SCREAMING_SNAKE_CASE', fn: toScreamingSnake },
  { id: 'kebab', label: 'kebab-case', fn: toKebab },
  { id: 'cobol', label: 'COBOL-CASE', fn: toCobol },
  { id: 'train', label: 'Train-Case', fn: toTrain },
  { id: 'dot', label: 'dot.case', fn: toDot },
  { id: 'path', label: 'path/case', fn: toPath },
  { id: 'title', label: 'Title Case', fn: toTitle },
  { id: 'sentence', label: 'Sentence case', fn: toSentence },
  { id: 'lower', label: 'lower case', fn: lower },
  { id: 'upper', label: 'UPPER CASE', fn: upper },
  { id: 'alternating', label: 'aLtErNaTiNg', fn: toAlternating },
  { id: 'inverse', label: 'InVeRsE', fn: toInverse },
  { id: 'slug', label: 'slug', fn: toSlug },
]

/** Apply a conversion to the whole text or to each line separately. */
export function convert(text: string, fn: (t: string) => string, perLine: boolean): string {
  if (!perLine) return fn(text)
  return text
    .split(/\r?\n/)
    .map((line) => fn(line))
    .join('\n')
}
