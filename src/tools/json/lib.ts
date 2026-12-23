/** Shared JSON helpers for the JSON tools. Pure functions — unit tested. */

export type Indent = 2 | 4 | 'tab'
export const indentString = (i: Indent) => (i === 'tab' ? '\t' : ' '.repeat(i))

export interface JsonError {
  message: string
  line?: number
  column?: number
}

export type ParseResult = { ok: true; value: unknown } | { ok: false; error: JsonError }

/** Parse JSON and report a friendly error with line/column when possible. */
export function parseJson(text: string): ParseResult {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (e) {
    return { ok: false, error: describeJsonError(text, e) }
  }
}

export function describeJsonError(text: string, e: unknown): JsonError {
  const raw = e instanceof Error ? e.message : String(e)
  // V8: "... at position 42 (line 3 column 5)" / "... at position 42"; Firefox: "at line 3 column 5".
  const lc = raw.match(/line (\d+) column (\d+)/i)
  if (lc) return { message: cleanMessage(raw), line: Number(lc[1]), column: Number(lc[2]) }
  const pos = raw.match(/position (\d+)/i)
  if (pos) {
    const p = Number(pos[1])
    const before = text.slice(0, p)
    const line = before.split('\n').length
    const column = p - before.lastIndexOf('\n')
    return { message: cleanMessage(raw), line, column }
  }
  const at = locateJsonError(text)
  if (at !== null && at < text.length) {
    const before = text.slice(0, at)
    const line = before.split('\n').length
    return { message: cleanMessage(raw), line, column: at - before.lastIndexOf('\n') }
  }
  if (/unexpected end/i.test(raw) || at === text.length) {
    const lines = text.split('\n')
    return { message: 'Unexpected end of input — a bracket, brace or quote is probably not closed.', line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 }
  }
  return { message: cleanMessage(raw) }
}

/**
 * Offset of the first syntax error in `text` (text.length = unexpected end),
 * or null if it is valid. Engines stopped reporting positions in messages,
 * so this small scanner finds it.
 */
export function locateJsonError(text: string): number | null {
  let i = 0
  const n = text.length
  class Fail {
    at: number
    constructor(at: number) {
      this.at = at
    }
  }
  const ws = () => {
    while (i < n && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) i++
  }
  const fail = (): never => {
    throw new Fail(i)
  }
  const lit = (word: string) => {
    if (text.startsWith(word, i)) i += word.length
    else fail()
  }
  const str = () => {
    i++
    while (i < n && text[i] !== '"') {
      const c = text.charCodeAt(i)
      if (c < 0x20) fail()
      if (text[i] === '\\') {
        i++
        if (text[i] === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) fail()
          i += 4
        } else if (!'"\\/bfnrt'.includes(text[i] ?? '')) fail()
      }
      i++
    }
    if (i >= n) fail()
    i++
  }
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 400))
    if (!m || !m[0]) fail()
    i += m![0].length
  }
  const value = (): void => {
    ws()
    if (i >= n) fail()
    const c = text[i]
    if (c === '{') {
      i++
      ws()
      if (text[i] === '}') return void i++
      for (;;) {
        ws()
        if (text[i] !== '"') fail()
        str()
        ws()
        if (text[i] !== ':') fail()
        i++
        value()
        ws()
        if (text[i] === ',') i++
        else if (text[i] === '}') return void i++
        else fail()
      }
    }
    if (c === '[') {
      i++
      ws()
      if (text[i] === ']') return void i++
      for (;;) {
        value()
        ws()
        if (text[i] === ',') i++
        else if (text[i] === ']') return void i++
        else fail()
      }
    }
    if (c === '"') return str()
    if (c === 't') return lit('true')
    if (c === 'f') return lit('false')
    if (c === 'n') return lit('null')
    return num()
  }
  try {
    value()
    ws()
    return i < n ? i : null
  } catch (e) {
    if (e instanceof Fail) return Math.min(e.at, n)
    return null // stack overflow on absurd nesting: give up on locating
  }
}

function cleanMessage(m: string) {
  return m
    .replace(/^JSON\.parse: /, '')
    .replace(/ in JSON at position \d+( \(line \d+ column \d+\))?/, '')
    .replace(/ at line \d+ column \d+ of the JSON data/, '')
    .replace(/, "[\s\S]*" is not valid JSON$/, '')
    .replace(/^"[\s\S]*" is not valid JSON$/, 'Not valid JSON')
}

/** Recursively sort object keys (arrays keep their order). */
export function sortKeysDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeysDeep)
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v as object)
        .sort((a, b) => a.localeCompare(b))
        .map((k) => [k, sortKeysDeep((v as Record<string, unknown>)[k])]),
    )
  }
  return v
}

export function stringify(v: unknown, indent: Indent | 0): string {
  return JSON.stringify(v, null, indent === 0 ? undefined : indentString(indent)) ?? ''
}

export interface JsonStats {
  objects: number
  arrays: number
  keys: number
  values: number
  depth: number
}

export function jsonStats(v: unknown): JsonStats {
  const s: JsonStats = { objects: 0, arrays: 0, keys: 0, values: 0, depth: 0 }
  const walk = (x: unknown, d: number) => {
    s.depth = Math.max(s.depth, d)
    if (Array.isArray(x)) {
      s.arrays++
      x.forEach((y) => walk(y, d + 1))
    } else if (x && typeof x === 'object') {
      s.objects++
      for (const [, y] of Object.entries(x)) {
        s.keys++
        walk(y, d + 1)
      }
    } else s.values++
  }
  walk(v, 0)
  return s
}

/**
 * Best-effort repair of "almost JSON": comments, trailing commas, single
 * quotes, unquoted keys, Python literals. Works on a token level so string
 * contents are never touched.
 */
export function repairJson(input: string): string {
  let out = ''
  let i = 0
  const n = input.length
  while (i < n) {
    const ch = input[i]
    // Strings (double or single quoted) → always emit double-quoted.
    if (ch === '"' || ch === "'") {
      const q = ch
      let s = ''
      i++
      while (i < n && input[i] !== q) {
        if (input[i] === '\\' && i + 1 < n) {
          const next = input[i + 1]
          s += next === "'" ? "'" : `\\${next}`
          i += 2
          continue
        }
        if (input[i] === '"') s += '\\"'
        else if (input[i] === '\n') s += '\\n'
        else s += input[i]
        i++
      }
      i++
      out += `"${s}"`
      continue
    }
    // Comments.
    if (ch === '/' && input[i + 1] === '/') {
      while (i < n && input[i] !== '\n') i++
      continue
    }
    if (ch === '/' && input[i + 1] === '*') {
      i += 2
      while (i < n && !(input[i] === '*' && input[i + 1] === '/')) i++
      i += 2
      continue
    }
    // Bare words: keys or literals.
    if (/[A-Za-z_$]/.test(ch)) {
      let w = ''
      while (i < n && /[\w$]/.test(input[i])) w += input[i++]
      let j = i
      while (j < n && /\s/.test(input[j])) j++
      if (input[j] === ':') out += `"${w}"`
      else if (w === 'True') out += 'true'
      else if (w === 'False') out += 'false'
      else if (w === 'None' || w === 'undefined') out += 'null'
      else out += w
      continue
    }
    // Trailing commas before } or ].
    if (ch === ',') {
      let j = i + 1
      while (j < n && /\s/.test(input[j])) j++
      if (input[j] === '}' || input[j] === ']') {
        i++
        continue
      }
    }
    out += ch
    i++
  }
  return out
}

/** Type label for display. */
export function jsonType(v: unknown): 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v as 'object' | 'string' | 'number' | 'boolean'
}
