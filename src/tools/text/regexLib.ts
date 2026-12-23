/** Pure helpers for the Regex tester (shared by the UI and the worker). */

export const ALL_FLAGS = ['g', 'i', 'm', 's', 'u', 'v', 'y'] as const
export type Flag = (typeof ALL_FLAGS)[number]

export const FLAG_INFO: Record<Flag, string> = {
  g: 'Global — find all matches',
  i: 'Ignore case',
  m: 'Multiline — ^ and $ match at line breaks',
  s: 'Dot-all — . matches newlines',
  u: 'Unicode — code points, \\u{…} and \\p{…}',
  v: 'Unicode sets — set operations in character classes',
  y: 'Sticky — match only at lastIndex',
}

/** Whether the JS engine supports a flag (v is ES2024). */
export function flagSupported(flag: Flag): boolean {
  try {
    new RegExp('', flag)
    return true
  } catch {
    return false
  }
}

/** Normalise a flag string: known flags only, canonical order, u/v mutually exclusive (v wins). */
export function normalizeFlags(flags: string): string {
  const set = new Set(flags.split(''))
  if (set.has('v')) set.delete('u')
  return ALL_FLAGS.filter((f) => set.has(f)).join('')
}

export type CompileResult = { ok: true; re: RegExp } | { ok: false; error: string }

export function compile(pattern: string, flags: string): CompileResult {
  try {
    return { ok: true, re: new RegExp(pattern, normalizeFlags(flags)) }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // V8: "Invalid regular expression: /x/: Unterminated group" → keep the reason.
    return { ok: false, error: msg.replace(/^Invalid regular expression: \/.*\/[a-z]*: /s, '') }
  }
}

export interface MatchInfo {
  index: number
  end: number
  text: string
  /** Numbered groups 1..n (undefined when the group did not participate). */
  groups: (string | undefined)[]
  named: Record<string, string | undefined>
}

export interface MatchResult {
  matches: MatchInfo[]
  /** Total matches found (may exceed matches.length when capped). */
  total: number
  /** True when counting stopped at the count limit. */
  totalCapped: boolean
}

/**
 * Collect matches like String#matchAll, but capped. Without the g flag only the
 * first match is returned. Zero-length matches advance by one code unit (or one
 * code point in u/v mode) so the loop always terminates.
 */
export function collectMatches(re: RegExp, text: string, detailCap = 5000, countCap = 200_000): MatchResult {
  const matches: MatchInfo[] = []
  const toInfo = (m: RegExpExecArray): MatchInfo => ({
    index: m.index,
    end: m.index + m[0].length,
    text: m[0],
    groups: m.slice(1),
    named: m.groups ? { ...m.groups } : {},
  })
  if (!re.global) {
    const r = new RegExp(re.source, re.flags)
    const m = r.exec(text)
    if (m) matches.push(toInfo(m))
    return { matches, total: matches.length, totalCapped: false }
  }
  const r = new RegExp(re.source, re.flags)
  const unicode = r.unicode || r.flags.includes('v')
  let total = 0
  let m: RegExpExecArray | null
  while ((m = r.exec(text)) !== null) {
    total++
    if (matches.length < detailCap) matches.push(toInfo(m))
    if (m[0] === '') {
      const cp = unicode ? text.codePointAt(r.lastIndex) : undefined
      r.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1
    }
    if (total >= countCap) return { matches, total, totalCapped: true }
  }
  return { matches, total, totalCapped: false }
}

/**
 * Expand a replacement template for a single match, following the semantics of
 * String#replace: $$, $&, $`, $', $1–$99 and $<name>.
 */
export function expandReplacement(template: string, match: MatchInfo, input: string, hasNamedGroups = Object.keys(match.named).length > 0): string {
  const n = match.groups.length
  return template.replace(/\$(\$|&|`|'|\d{1,2}|<([^>]*)>)/g, (whole, token: string, name: string | undefined) => {
    if (token === '$') return '$'
    if (token === '&') return match.text
    if (token === '`') return input.slice(0, match.index)
    if (token === "'") return input.slice(match.end)
    if (name !== undefined) {
      if (!hasNamedGroups) return whole
      return match.named[name] ?? ''
    }
    // Two-digit references fall back to one digit when the group does not exist.
    const two = Number(token)
    if (token.length === 2 && two >= 1 && two <= n) return match.groups[two - 1] ?? ''
    const one = Number(token[0])
    if (one >= 1 && one <= n) return (match.groups[one - 1] ?? '') + token.slice(1)
    return whole
  })
}

/** Format as a JavaScript regex literal: /pattern/flags with / and line breaks escaped. */
export function toJsLiteral(pattern: string, flags: string): string {
  let out = ''
  let inClass = false
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '\\') {
      out += ch + (pattern[i + 1] ?? '')
      i++
      continue
    }
    if (ch === '[') inClass = true
    else if (ch === ']') inClass = false
    if (ch === '/' && !inClass) out += '\\/'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else out += ch
  }
  return `/${out || '(?:)'}/${normalizeFlags(flags)}`
}

/** Parse a pasted literal like /ab+c/gi. Returns null if it is not a literal. */
export function parseJsLiteral(text: string): { pattern: string; flags: string } | null {
  const m = /^\/(.+)\/([dgimsuvy]*)$/s.exec(text.trim())
  if (!m) return null
  return { pattern: m[1].replace(/\\\//g, '/'), flags: normalizeFlags(m[2].replace('d', '')) }
}

export interface CheatItem {
  token: string
  desc: string
}

export const CHEAT_SHEET: { title: string; items: CheatItem[] }[] = [
  {
    title: 'Characters',
    items: [
      { token: '.', desc: 'Any character except newline' },
      { token: '\\d', desc: 'Digit 0–9' },
      { token: '\\w', desc: 'Word character [A-Za-z0-9_]' },
      { token: '\\s', desc: 'Whitespace' },
      { token: '\\D', desc: 'Not a digit' },
      { token: '\\W', desc: 'Not a word character' },
      { token: '\\S', desc: 'Not whitespace' },
      { token: '[abc]', desc: 'Any of a, b or c' },
      { token: '[^abc]', desc: 'Not a, b or c' },
      { token: '[a-z]', desc: 'Range a to z' },
      { token: '\\p{L}', desc: 'Any letter (u flag)' },
    ],
  },
  {
    title: 'Anchors',
    items: [
      { token: '^', desc: 'Start of string / line (m)' },
      { token: '$', desc: 'End of string / line (m)' },
      { token: '\\b', desc: 'Word boundary' },
      { token: '\\B', desc: 'Not a word boundary' },
    ],
  },
  {
    title: 'Quantifiers',
    items: [
      { token: '*', desc: '0 or more' },
      { token: '+', desc: '1 or more' },
      { token: '?', desc: '0 or 1' },
      { token: '{3}', desc: 'Exactly 3' },
      { token: '{2,5}', desc: '2 to 5' },
      { token: '{2,}', desc: '2 or more' },
      { token: '+?', desc: 'Lazy (as few as possible)' },
    ],
  },
  {
    title: 'Groups & lookaround',
    items: [
      { token: '(abc)', desc: 'Capture group' },
      { token: '(?<name>abc)', desc: 'Named capture group' },
      { token: '(?:abc)', desc: 'Non-capturing group' },
      { token: '\\1', desc: 'Back-reference to group 1' },
      { token: 'a|b', desc: 'a or b' },
      { token: '(?=abc)', desc: 'Lookahead' },
      { token: '(?!abc)', desc: 'Negative lookahead' },
      { token: '(?<=abc)', desc: 'Lookbehind' },
      { token: '(?<!abc)', desc: 'Negative lookbehind' },
    ],
  },
]

export const COMMON_PATTERNS: { name: string; pattern: string; flags: string }[] = [
  { name: 'Email', pattern: "[\\w.!#$%&'*+/=?^`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+", flags: 'g' },
  { name: 'URL', pattern: "https?:\\/\\/[\\w.-]+(?:\\.[\\w-]+)+(?::\\d+)?(?:[\\/?#][^\\s\"'<>]*)?", flags: 'gi' },
  { name: 'IPv4', pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b', flags: 'g' },
  { name: 'ISO date', pattern: '\\b(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])\\b', flags: 'g' },
  { name: 'UUID', pattern: '\\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\b', flags: 'gi' },
  { name: 'Hex colour', pattern: '#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\\b', flags: 'gi' },
]

/** Messages exchanged with regex.worker.ts. */
export interface WorkerRequest {
  id: number
  pattern: string
  flags: string
  text: string
  replacement: string | null
  detailCap: number
}

export type WorkerResponse = { id: number; ok: true; result: MatchResult; replaced: string | null } | { id: number; ok: false; error: string }

/** The work the worker does — kept pure so it can be unit-tested. */
export function runRegexJob(req: WorkerRequest): WorkerResponse {
  const c = compile(req.pattern, req.flags)
  if (!c.ok) return { id: req.id, ok: false, error: c.error }
  const result = collectMatches(c.re, req.text, req.detailCap)
  let replaced: string | null = null
  if (req.replacement !== null) replaced = req.text.replace(new RegExp(c.re.source, c.re.flags), req.replacement)
  return { id: req.id, ok: true, result, replaced }
}

/**
 * Names of capture groups in numbering order (undefined for unnamed groups),
 * derived from the pattern source so named groups line up with $1, $2…
 */
export function captureGroupNames(pattern: string): (string | undefined)[] {
  const names: (string | undefined)[] = []
  let inClass = false
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (inClass) {
      if (ch === ']') inClass = false
      continue
    }
    if (ch === '[') inClass = true
    else if (ch === '(') {
      if (pattern[i + 1] !== '?') names.push(undefined)
      else if (pattern[i + 2] === '<' && pattern[i + 3] !== '=' && pattern[i + 3] !== '!') {
        const end = pattern.indexOf('>', i + 3)
        names.push(end === -1 ? undefined : pattern.slice(i + 3, end))
      }
    }
  }
  return names
}
