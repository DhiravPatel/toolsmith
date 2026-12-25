/** Data quality rules. Pure. */
import { cellText, inferColumnType, isEmpty, isNumeric } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'

export type RuleKind = 'required' | 'unique' | 'number' | 'whole' | 'date' | 'email' | 'url' | 'min' | 'max' | 'max-length' | 'one-of' | 'pattern'
export interface Rule {
  id: string
  column: string
  kind: RuleKind
  value: string
}
export const RULES: { kind: RuleKind; label: string; input?: { label: string; placeholder: string } }[] = [
  { kind: 'required', label: 'is filled in' },
  { kind: 'unique', label: 'has no duplicates' },
  { kind: 'number', label: 'is a number' },
  { kind: 'whole', label: 'is a whole number' },
  { kind: 'min', label: 'is at least', input: { label: 'Smallest value', placeholder: '0' } },
  { kind: 'max', label: 'is at most', input: { label: 'Largest value', placeholder: '100' } },
  { kind: 'date', label: 'is a real date (YYYY-MM-DD)' },
  { kind: 'email', label: 'is an email address' },
  { kind: 'url', label: 'is a web address' },
  { kind: 'max-length', label: 'is no longer than', input: { label: 'Most characters', placeholder: '50' } },
  { kind: 'one-of', label: 'is one of', input: { label: 'Allowed values', placeholder: 'Paid, Pending, Refunded' } },
  { kind: 'pattern', label: 'matches the pattern', input: { label: 'Regular expression', placeholder: '^[A-Z]{2}\\d+$' } },
]
const needsValue = (k: RuleKind) => RULES.find((r) => r.kind === k)?.input !== undefined

export interface RuleResult {
  rule: Rule
  /** Set when the rule itself cannot run. */
  error: string | null
  failed: number[]
}

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z\d-]{2,}$/i

export function isRealDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

export function describeRule(r: Rule): string {
  const def = RULES.find((x) => x.kind === r.kind)!
  return `${r.column} ${def.label}${def.input ? ` ${r.value}` : ''}`
}

export function runRule(t: Table, rule: Rule): RuleResult {
  const fail = (error: string): RuleResult => ({ rule, error, failed: [] })
  const c = t.columns.indexOf(rule.column)
  if (c < 0) return fail(`This file has no column called ${rule.column}.`)
  const v = rule.value.trim()
  if (needsValue(rule.kind) && !v) return fail('Fill in the value to check against.')
  if (['min', 'max', 'max-length'].includes(rule.kind) && !isNumeric(v)) return fail('The value should be a number.')
  let test: (s: string) => boolean
  const n = Number(v)
  switch (rule.kind) {
    case 'required': {
      const failed: number[] = []
      t.rows.forEach((r, i) => (isEmpty(r[c] ?? null) || !cellText(r[c]).trim()) && failed.push(i))
      return { rule, error: null, failed }
    }
    case 'unique': {
      const first = new Map<string, number>()
      const failed = new Set<number>()
      t.rows.forEach((r, i) => {
        if (isEmpty(r[c] ?? null)) return
        const s = cellText(r[c]).trim()
        const f = first.get(s)
        if (f === undefined) first.set(s, i)
        else failed.add(f).add(i)
      })
      return { rule, error: null, failed: [...failed].sort((a, b) => a - b) }
    }
    case 'number': test = isNumeric; break
    case 'whole': test = (s) => isNumeric(s) && Number.isInteger(Number(s)); break
    case 'date': test = isRealDate; break
    case 'email': test = (s) => EMAIL.test(s); break
    case 'url': test = (s) => /^https?:\/\//i.test(s) && URL.canParse(s); break
    case 'min': test = (s) => isNumeric(s) && Number(s) >= n; break
    case 'max': test = (s) => isNumeric(s) && Number(s) <= n; break
    case 'max-length': test = (s) => [...s].length <= n; break
    case 'one-of': {
      const allowed = new Set(v.split(',').map((x) => x.trim()))
      test = (s) => allowed.has(s)
      break
    }
    case 'pattern':
      try {
        const re = new RegExp(v, 'u')
        test = (s) => re.test(s)
      } catch {
        return fail('This is not a valid regular expression.')
      }
  }
  const failed: number[] = []
  // Empty cells are the job of "is filled in", so other rules skip them.
  t.rows.forEach((r, i) => {
    if (!isEmpty(r[c] ?? null) && !test(cellText(r[c]).trim())) failed.push(i)
  })
  return { rule, error: null, failed }
}

let seq = 0
export const newRule = (column: string, kind: RuleKind, value = ''): Rule => ({ id: `r${Date.now().toString(36)}${seq++}`, column, kind, value })

/** Rules that mostly hold already, so the exceptions stand out. */
export function suggestRules(t: Table): Rule[] {
  const out: Rule[] = []
  const n = t.rows.length
  if (!n) return out
  t.columns.forEach((name, c) => {
    const values = t.rows.map((r) => r[c] ?? null).filter((v) => !isEmpty(v)).map((v) => cellText(v).trim())
    const filled = values.length
    if (!filled) return
    if (filled >= n * 0.95) out.push(newRule(name, 'required'))
    const share = (f: (s: string) => boolean) => values.filter(f).length / filled
    const distinct = new Set(values)
    if (/(^|_|\b)(id|uuid|sku|code|key|email)$/i.test(name) && distinct.size >= filled * 0.95) out.push(newRule(name, 'unique'))
    const type = inferColumnType(t.rows, c)
    if (/e-?mail/i.test(name) || share((s) => EMAIL.test(s)) > 0.8) out.push(newRule(name, 'email'))
    else if (type === 'date' || share((s) => /^\d{4}-\d{2}-\d{2}/.test(s)) > 0.8) out.push(newRule(name, 'date'))
    else if (type === 'integer' || type === 'number' || share(isNumeric) > 0.8) {
      out.push(newRule(name, 'number'))
      if (/(price|total|amount|qty|quantity|count|age|cost|stock)/i.test(name)) out.push(newRule(name, 'min', '0'))
    } else if (/(status|type|state|channel|category|currency|gender|plan|role)$/i.test(name) && distinct.size <= 12) {
      // Rare spellings are left out, so typos fail the check.
      const counts = new Map<string, number>()
      for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
      const common = [...counts].filter(([v, k]) => k > Math.max(1, filled * 0.01) && !v.includes(',')).map(([v]) => v)
      if (common.length) out.push(newRule(name, 'one-of', common.sort().join(', ')))
    }
  })
  return out
}
