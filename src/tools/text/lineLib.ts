/** Pure line operations for the Line tools pipeline. */

export type SortMode = 'alpha' | 'natural' | 'numeric' | 'length'

export type Step =
  | { op: 'sort'; mode: SortMode; descending: boolean; caseInsensitive: boolean }
  | { op: 'reverse' }
  | { op: 'shuffle'; nonce: number }
  | { op: 'unique'; caseInsensitive: boolean; keep: 'first' | 'last'; trimCompare: boolean }
  | { op: 'dedupeAdjacent'; caseInsensitive: boolean }
  | { op: 'removeEmpty'; whitespaceOnly: boolean }
  | { op: 'trim'; side: 'both' | 'start' | 'end' }
  | { op: 'affix'; prefix: string; suffix: string }
  | { op: 'number'; format: string; start: number; pad: boolean }
  | { op: 'filter'; mode: 'contains' | 'notContains' | 'regex' | 'notRegex'; query: string; caseSensitive: boolean }
  | { op: 'replace'; find: string; replace: string; regex: boolean; caseSensitive: boolean }
  | { op: 'join'; separator: string; quote: string }
  | { op: 'split'; delimiter: string; regex: boolean; trim: boolean }
  | { op: 'take'; from: 'first' | 'last'; count: number }
  | { op: 'wrap'; width: number }

export type OpName = Step['op']

export const OP_LABELS: Record<OpName, string> = {
  sort: 'Sort',
  reverse: 'Reverse order',
  shuffle: 'Shuffle',
  unique: 'Remove duplicates',
  dedupeAdjacent: 'Remove adjacent duplicates',
  removeEmpty: 'Remove empty lines',
  trim: 'Trim whitespace',
  affix: 'Add prefix / suffix',
  number: 'Number lines',
  filter: 'Filter lines',
  replace: 'Find & replace',
  join: 'Join lines',
  split: 'Split into lines',
  take: 'Keep first / last N',
  wrap: 'Wrap at width',
}

export function defaultStep(op: OpName): Step {
  switch (op) {
    case 'sort':
      return { op, mode: 'alpha', descending: false, caseInsensitive: false }
    case 'reverse':
      return { op }
    case 'shuffle':
      return { op, nonce: 0 }
    case 'unique':
      return { op, caseInsensitive: false, keep: 'first', trimCompare: false }
    case 'dedupeAdjacent':
      return { op, caseInsensitive: false }
    case 'removeEmpty':
      return { op, whitespaceOnly: true }
    case 'trim':
      return { op, side: 'both' }
    case 'affix':
      return { op, prefix: '', suffix: '' }
    case 'number':
      return { op, format: '{n}. ', start: 1, pad: false }
    case 'filter':
      return { op, mode: 'contains', query: '', caseSensitive: false }
    case 'replace':
      return { op, find: '', replace: '', regex: false, caseSensitive: true }
    case 'join':
      return { op, separator: ', ', quote: '' }
    case 'split':
      return { op, delimiter: ',', regex: false, trim: true }
    case 'take':
      return { op, from: 'first', count: 10 }
    case 'wrap':
      return { op, width: 80 }
  }
}

export const splitLines = (text: string): string[] => (text === '' ? [] : text.split(/\r\n|\r|\n/))

const collator = new Intl.Collator(undefined, { sensitivity: 'variant' })
const collatorCi = new Intl.Collator(undefined, { sensitivity: 'base' })
const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'variant' })
const naturalCollatorCi = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Leading number of a line (NaN when none), for numeric sort. */
function leadingNumber(s: string): number {
  const m = /^\s*[-+]?(?:\d[\d,_]*(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?/i.exec(s)
  return m ? Number(m[0].replace(/[,_\s]/g, '')) : Number.NaN
}

export function sortLines(lines: string[], mode: SortMode, descending: boolean, caseInsensitive: boolean): string[] {
  let cmp: (a: string, b: string) => number
  if (mode === 'natural') cmp = (caseInsensitive ? naturalCollatorCi : naturalCollator).compare
  else if (mode === 'numeric') {
    const base = (caseInsensitive ? collatorCi : collator).compare
    cmp = (a, b) => {
      const x = leadingNumber(a)
      const y = leadingNumber(b)
      const xn = Number.isNaN(x)
      const yn = Number.isNaN(y)
      // Lines without a number go last, then alphabetically.
      if (xn || yn) return xn && yn ? base(a, b) : xn ? 1 : -1
      return x - y || base(a, b)
    }
  } else if (mode === 'length') cmp = (a, b) => a.length - b.length || collator.compare(a, b)
  else cmp = (caseInsensitive ? collatorCi : collator).compare
  const sorted = [...lines].sort(cmp)
  return descending ? sorted.reverse() : sorted
}

/** Unbiased random integer in [0, max) using Web Crypto. */
export function cryptoRandomInt(max: number): number {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x1_0000_0000 / max) * max
  let x: number
  do {
    crypto.getRandomValues(buf)
    x = buf[0]
  } while (x >= limit)
  return x % max
}

/** Fisher–Yates shuffle. */
export function shuffle<T>(items: T[], randomInt: (max: number) => number = cryptoRandomInt): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function unique(lines: string[], caseInsensitive: boolean, keep: 'first' | 'last', trimCompare = false): string[] {
  const key = (s: string) => {
    let k = trimCompare ? s.trim() : s
    if (caseInsensitive) k = k.toLowerCase()
    return k
  }
  if (keep === 'first') {
    const seen = new Set<string>()
    return lines.filter((l) => {
      const k = key(l)
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  }
  const lastIndex = new Map<string, number>()
  lines.forEach((l, i) => lastIndex.set(key(l), i))
  return lines.filter((l, i) => lastIndex.get(key(l)) === i)
}

export function dedupeAdjacent(lines: string[], caseInsensitive: boolean): string[] {
  const norm = (s: string) => (caseInsensitive ? s.toLowerCase() : s)
  return lines.filter((l, i) => i === 0 || norm(l) !== norm(lines[i - 1]))
}

export function numberLines(lines: string[], format: string, start: number, pad: boolean): string[] {
  const width = String(start + lines.length - 1).length
  const tpl = format.includes('{n}') ? format : `{n}${format}`
  return lines.map((l, i) => {
    const n = String(start + i)
    return tpl.replace(/\{n\}/g, pad ? n.padStart(width, '0') : n) + l
  })
}

/** Escape a string for literal use in a RegExp. */
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Hard-wrap a line at `width` columns, breaking at spaces where possible. */
export function wrapLine(line: string, width: number): string[] {
  if (width < 1 || line.length <= width) return [line]
  const out: string[] = []
  let rest = line
  while (rest.length > width) {
    let cut = rest.lastIndexOf(' ', width)
    if (cut <= 0) cut = width
    out.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).replace(/^ /, '')
  }
  out.push(rest)
  return out
}

export class StepError extends Error {}

export function applyStep(lines: string[], step: Step, randomInt?: (max: number) => number): string[] {
  switch (step.op) {
    case 'sort':
      return sortLines(lines, step.mode, step.descending, step.caseInsensitive)
    case 'reverse':
      return [...lines].reverse()
    case 'shuffle':
      return shuffle(lines, randomInt)
    case 'unique':
      return unique(lines, step.caseInsensitive, step.keep, step.trimCompare)
    case 'dedupeAdjacent':
      return dedupeAdjacent(lines, step.caseInsensitive)
    case 'removeEmpty':
      return lines.filter((l) => (step.whitespaceOnly ? l.trim() !== '' : l !== ''))
    case 'trim':
      return lines.map((l) => (step.side === 'start' ? l.trimStart() : step.side === 'end' ? l.trimEnd() : l.trim()))
    case 'affix':
      return lines.map((l) => step.prefix + l + step.suffix)
    case 'number':
      return numberLines(lines, step.format, Number.isFinite(step.start) ? step.start : 1, step.pad)
    case 'filter': {
      if (!step.query) return lines
      const isRegex = step.mode === 'regex' || step.mode === 'notRegex'
      const negate = step.mode === 'notContains' || step.mode === 'notRegex'
      let test: (l: string) => boolean
      if (isRegex) {
        const re = makeRegex(step.query, step.caseSensitive ? '' : 'i')
        test = (l) => re.test(l)
      } else if (step.caseSensitive) test = (l) => l.includes(step.query)
      else {
        const q = step.query.toLowerCase()
        test = (l) => l.toLowerCase().includes(q)
      }
      return lines.filter((l) => test(l) !== negate)
    }
    case 'replace': {
      if (!step.find) return lines
      const re = makeRegex(step.regex ? step.find : escapeRegExp(step.find), step.caseSensitive ? 'g' : 'gi')
      // Literal mode: "$" in the replacement must not be treated as a group reference.
      return step.regex ? lines.map((l) => l.replace(re, step.replace)) : lines.map((l) => l.replace(re, () => step.replace))
    }
    case 'join':
      return lines.length ? [lines.map((l) => step.quote + l + step.quote).join(unescapeSeparator(step.separator))] : []
    case 'split': {
      if (!step.delimiter) return lines
      const sep = step.regex ? makeRegex(step.delimiter, '') : unescapeSeparator(step.delimiter)
      const out = lines.flatMap((l) => l.split(sep))
      return step.trim ? out.map((s) => s.trim()) : out
    }
    case 'take': {
      const n = Math.max(0, Math.floor(step.count) || 0)
      return step.from === 'first' ? lines.slice(0, n) : n === 0 ? [] : lines.slice(-n)
    }
    case 'wrap':
      return lines.flatMap((l) => wrapLine(l, Math.floor(step.width)))
  }
}

function makeRegex(source: string, flags: string): RegExp {
  try {
    return new RegExp(source, flags)
  } catch (e) {
    throw new StepError(e instanceof Error ? e.message.replace(/^Invalid regular expression: /, '') : 'Invalid regular expression')
  }
}

/** Interpret \n, \t and \\ in separator fields. */
export function unescapeSeparator(s: string): string {
  return s.replace(/\\([nt\\])/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'))
}

export interface PipelineResult {
  lines: string[]
  /** Error per step index (steps with errors are skipped). */
  errors: Record<number, string>
}

/** Run enabled steps in order. Join/split produce text that later steps see as lines. */
export function runPipeline(input: string, steps: (Step & { enabled?: boolean })[], randomInt?: (max: number) => number): PipelineResult {
  let lines = splitLines(input)
  const errors: Record<number, string> = {}
  steps.forEach((step, i) => {
    if (step.enabled === false) return
    try {
      // A join can create a single line containing \n separators: re-split so line counts stay honest.
      lines = applyStep(lines, step, randomInt).flatMap((l) => (step.op === 'join' ? splitLines(l) : [l]))
    } catch (e) {
      errors[i] = e instanceof Error ? e.message : String(e)
    }
  })
  return { lines, errors }
}
