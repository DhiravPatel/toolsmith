/** Escape / unescape strings for various languages and formats. */
import { unescapeHtml } from './entities'

export type EscapeFormat = 'json' | 'js' | 'java' | 'sql' | 'csv' | 'regex' | 'shell' | 'html-attr' | 'xml'
export type JsQuote = "'" | '"' | '`'

export interface EscapeOptions {
  quote?: JsQuote
  /** Escape every non-ASCII character as \uXXXX (JSON, JS, Java/C). */
  asciiOnly?: boolean
}

export const FORMATS: { value: EscapeFormat; label: string; hint: string }[] = [
  { value: 'json', label: 'JSON string', hint: 'Backslash escapes as in JSON (\\n, \\", \\uXXXX).' },
  { value: 'js', label: 'JavaScript string', hint: 'Escapes for a JS string in the chosen quote style.' },
  { value: 'java', label: 'Java / C string', hint: 'C-family escapes: \\n \\t \\" \\\\ and \\uXXXX.' },
  { value: 'sql', label: 'SQL literal', hint: "Single quotes are doubled: O'Brien → O''Brien." },
  { value: 'csv', label: 'CSV field', hint: 'Quotes the field when needed and doubles inner quotes (RFC 4180).' },
  { value: 'regex', label: 'Regular expression', hint: 'Escapes characters with special meaning in a regex.' },
  { value: 'shell', label: 'Shell (POSIX)', hint: "Wraps in single quotes; embedded ' becomes '\\''." },
  { value: 'html-attr', label: 'HTML attribute', hint: 'Escapes & < > " \' for use inside an attribute value.' },
  { value: 'xml', label: 'XML', hint: 'The five predefined XML entities.' },
]

export class EscapeError extends Error {
  readonly index: number
  constructor(message: string, index: number) {
    super(`${message} (at position ${index + 1})`)
    this.index = index
  }
}

const hex = (n: number, len: number) => n.toString(16).toUpperCase().padStart(len, '0')
const u4 = (code: number) => `\\u${hex(code, 4)}`

/** \uXXXX for each UTF-16 unit of a non-ASCII char. */
const utf16Escape = (ch: string) => Array.from({ length: ch.length }, (_, i) => u4(ch.charCodeAt(i))).join('')

function escapeJson(s: string, asciiOnly: boolean): string {
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if (ch === '"') out += '\\"'
    else if (ch === '\\') out += '\\\\'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\b') out += '\\b'
    else if (ch === '\f') out += '\\f'
    else if (c < 0x20 || (c >= 0xd800 && c <= 0xdfff)) out += u4(c)
    else if (asciiOnly && c > 0x7e) out += utf16Escape(ch)
    else out += ch
  }
  return out
}

function escapeJs(s: string, quote: JsQuote, asciiOnly: boolean): string {
  let out = ''
  const chars = Array.from(s)
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const c = ch.codePointAt(0)!
    if (ch === '\\') out += '\\\\'
    else if (ch === quote) out += '\\' + ch
    else if (quote === '`' && ch === '$' && chars[i + 1] === '{') out += '\\$'
    else if (ch === '\n') out += quote === '`' ? '\n' : '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\b') out += '\\b'
    else if (ch === '\f') out += '\\f'
    else if (ch === '\v') out += '\\v'
    else if (ch === '\0') out += /[0-9]/.test(chars[i + 1] ?? '') ? '\\x00' : '\\0'
    else if (c < 0x20 || c === 0x7f) out += `\\x${hex(c, 2)}`
    else if (c === 0x2028 || c === 0x2029) out += u4(c)
    else if (asciiOnly && c > 0x7e) out += c > 0xffff ? `\\u{${hex(c, 1)}}` : u4(c)
    else out += ch
  }
  return out
}

function escapeJava(s: string, asciiOnly: boolean): string {
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if (ch === '\\') out += '\\\\'
    else if (ch === '"') out += '\\"'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\b') out += '\\b'
    else if (ch === '\f') out += '\\f'
    else if (c < 0x20 || c === 0x7f) out += u4(c)
    else if (asciiOnly && c > 0x7e) out += utf16Escape(ch)
    else out += ch
  }
  return out
}

const csvNeedsQuotes = (s: string) => /[",\r\n]/.test(s) || /^\s|\s$/.test(s)

export function escapeString(s: string, format: EscapeFormat, opts: EscapeOptions = {}): string {
  const asciiOnly = Boolean(opts.asciiOnly)
  switch (format) {
    case 'json':
      return escapeJson(s, asciiOnly)
    case 'js':
      return escapeJs(s, opts.quote ?? "'", asciiOnly)
    case 'java':
      return escapeJava(s, asciiOnly)
    case 'sql':
      return s.replace(/'/g, "''")
    case 'csv':
      return csvNeedsQuotes(s) ? `"${s.replace(/"/g, '""')}"` : s
    case 'regex':
      return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    case 'shell':
      return `'${s.replace(/'/g, `'\\''`)}'`
    case 'html-attr':
      return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
    case 'xml':
      return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)
  }
}

// ---------------------------------------------------------------- unescape

const HEX = /^[0-9a-fA-F]+$/

function readHex(s: string, at: number, len: number, what: string, escStart: number): number {
  const digits = s.slice(at, at + len)
  if (digits.length !== len || !HEX.test(digits)) throw new EscapeError(`Invalid ${what} escape: expected ${len} hex digits after "${s.slice(escStart, at)}"`, escStart)
  return parseInt(digits, 16)
}

function unescapeJson(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '"') throw new EscapeError('Unescaped double quote', i)
    if (ch.charCodeAt(0) < 0x20) throw new EscapeError(`Raw control character U+${hex(ch.charCodeAt(0), 4)} must be escaped in JSON`, i)
    if (ch !== '\\') {
      out += ch
      continue
    }
    const n = s[i + 1]
    if (n === undefined) throw new EscapeError('Trailing backslash', i)
    const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
    if (n in simple) {
      out += simple[n]
      i++
    } else if (n === 'u') {
      out += String.fromCharCode(readHex(s, i + 2, 4, '\\u', i))
      i += 5
    } else throw new EscapeError(`Invalid JSON escape "\\${n}"`, i)
  }
  return out
}

function codePointOrThrow(cp: number, at: number): string {
  if (cp > 0x10ffff) throw new EscapeError(`Code point U+${hex(cp, 1)} is beyond U+10FFFF`, at)
  return String.fromCodePoint(cp)
}

function unescapeBackslash(s: string, lang: 'js' | 'java'): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const n = s[i + 1]
    if (n === undefined) throw new EscapeError('Trailing backslash', i)
    const simple: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '\\': '\\', "'": "'", '"': '"' }
    if (lang === 'js') Object.assign(simple, { '`': '`', $: '$' })
    else Object.assign(simple, { a: '\x07', '?': '?' })
    if (n in simple) {
      out += simple[n]
      i++
    } else if (n === 'x') {
      if (lang === 'js') {
        out += String.fromCharCode(readHex(s, i + 2, 2, '\\x', i))
        i += 3
      } else {
        const m = /^[0-9a-fA-F]{1,2}/.exec(s.slice(i + 2))
        if (!m) throw new EscapeError('Invalid \\x escape: expected hex digits', i)
        out += String.fromCharCode(parseInt(m[0], 16))
        i += 1 + m[0].length
      }
    } else if (n === 'u') {
      if (lang === 'js' && s[i + 2] === '{') {
        const close = s.indexOf('}', i + 3)
        const digits = close < 0 ? '' : s.slice(i + 3, close)
        if (!digits || !HEX.test(digits)) throw new EscapeError('Invalid \\u{…} escape: expected hex digits and a closing brace', i)
        out += codePointOrThrow(parseInt(digits, 16), i)
        i = close
      } else {
        out += String.fromCharCode(readHex(s, i + 2, 4, '\\u', i))
        i += 5
      }
    } else if (n === 'U' && lang === 'java') {
      out += codePointOrThrow(readHex(s, i + 2, 8, '\\U', i), i)
      i += 9
    } else if (/[0-7]/.test(n)) {
      if (lang === 'js') {
        if (n === '0' && !/[0-9]/.test(s[i + 2] ?? '')) {
          out += '\0'
          i++
        } else throw new EscapeError(`Octal escape "\\${n}…" isn't allowed in modern JavaScript; use \\x or \\u`, i)
      } else {
        const m = /^[0-7]{1,3}/.exec(s.slice(i + 1))!
        out += String.fromCharCode(parseInt(m[0], 8))
        i += m[0].length
      }
    } else if (n === '\n' && lang === 'js') {
      i++ // line continuation
    } else if (n === '\r' && lang === 'js') {
      i += s[i + 2] === '\n' ? 2 : 1
    } else if (lang === 'js' && !/[0-9]/.test(n)) {
      out += n // identity escape, e.g. \q → q
      i++
    } else throw new EscapeError(`Invalid escape "\\${n}"`, i)
  }
  return out
}

function unescapeSql(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "'") {
      if (s[i + 1] !== "'") throw new EscapeError("Unescaped single quote — inside a SQL literal it must be doubled ('')", i)
      i++
    }
    out += s[i]
  }
  return out
}

function unescapeCsv(s: string): string {
  if (!s.startsWith('"')) {
    const q = s.indexOf('"')
    if (q >= 0) throw new EscapeError('A field containing quotes must be wrapped in double quotes', q)
    return s
  }
  if (s.length < 2 || !s.endsWith('"')) throw new EscapeError('Missing closing double quote', s.length - 1)
  const inner = s.slice(1, -1)
  let out = ''
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '"') {
      if (inner[i + 1] !== '"') throw new EscapeError('Lone double quote inside a quoted field — it must be doubled ("")', i + 1)
      i++
    }
    out += inner[i]
  }
  return out
}

function unescapeRegex(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') {
      const n = s[i + 1]
      if (n === undefined) throw new EscapeError('Trailing backslash', i)
      if (/[a-zA-Z0-9]/.test(n)) throw new EscapeError(`"\\${n}" is a regex class or escape, not an escaped literal`, i)
      out += n
      i++
    } else out += s[i]
  }
  return out
}

/** Parse a POSIX shell word: '…', "…", backslash escapes and concatenations. */
function unescapeShell(s: string): string {
  let out = ''
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    if (ch === "'") {
      const end = s.indexOf("'", i + 1)
      if (end < 0) throw new EscapeError('Unterminated single quote', i)
      out += s.slice(i + 1, end)
      i = end + 1
    } else if (ch === '"') {
      let j = i + 1
      for (;;) {
        if (j >= s.length) throw new EscapeError('Unterminated double quote', i)
        const c = s[j]
        if (c === '"') break
        if (c === '\\' && '$`"\\\n'.includes(s[j + 1] ?? '')) {
          if (s[j + 1] !== '\n') out += s[j + 1]
          j += 2
          continue
        }
        out += c
        j++
      }
      i = j + 1
    } else if (ch === '\\') {
      if (i + 1 >= s.length) throw new EscapeError('Trailing backslash', i)
      if (s[i + 1] !== '\n') out += s[i + 1]
      i += 2
    } else {
      out += ch
      i++
    }
  }
  return out
}

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function unescapeXml(s: string): string {
  return s.replace(/&([^;\s&]*);?/g, (m, body: string, offset: number) => {
    if (!m.endsWith(';')) throw new EscapeError(`Unterminated entity "${m}"`, offset)
    if (body in XML_ENTITIES) return XML_ENTITIES[body]
    const num = /^#(x[0-9a-fA-F]+|\d+)$/.exec(body)
    if (num) {
      const cp = num[1][0] === 'x' ? parseInt(num[1].slice(1), 16) : parseInt(num[1], 10)
      if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw new EscapeError(`Invalid character reference "${m}"`, offset)
      return String.fromCodePoint(cp)
    }
    throw new EscapeError(`Unknown XML entity "${m}" (XML only predefines &amp; &lt; &gt; &quot; &apos;)`, offset)
  })
}

/** Strip one pair of surrounding quotes when the whole input is a quoted literal. */
function stripQuotes(s: string, quotes: string[]): string {
  for (const q of quotes) if (s.length >= 2 && s.startsWith(q) && s.endsWith(q)) return s.slice(1, -1)
  return s
}

export function unescapeString(s: string, format: EscapeFormat): string {
  switch (format) {
    case 'json':
      return unescapeJson(stripQuotes(s, ['"']))
    case 'js':
      return unescapeBackslash(s, 'js')
    case 'java':
      return unescapeBackslash(s, 'java')
    case 'sql':
      return unescapeSql(s)
    case 'csv':
      return unescapeCsv(s)
    case 'regex':
      return unescapeRegex(s)
    case 'shell':
      return unescapeShell(s)
    case 'html-attr':
      return unescapeHtml(s).text
    case 'xml':
      return unescapeXml(s)
  }
}
