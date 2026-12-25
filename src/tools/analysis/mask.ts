/** Hide personal data while keeping a table useful for testing. */
import { cellText, isEmpty, isNumeric } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'

export type MaskMethod = 'keep' | 'remove' | 'name' | 'email' | 'phone' | 'code' | 'partial' | 'redact' | 'shift-date' | 'noise' | 'blank'
export const MASKS: { value: MaskMethod; label: string; example: string }[] = [
  { value: 'keep', label: 'Leave as it is', example: '' },
  { value: 'name', label: 'Made-up name', example: 'Ada Lovelace → Maya Fischer' },
  { value: 'email', label: 'Made-up email', example: 'ada@corp.com → user_3f9a1c@example.com' },
  { value: 'phone', label: 'Scrambled digits', example: '+44 20 7946 0958 → +71 93 0264 8815' },
  { value: 'code', label: 'Random code', example: 'C-1042 → 9b1f0c7a2e' },
  { value: 'partial', label: 'Show the ends only', example: '4111 1111 1111 1111 → 41***11' },
  { value: 'shift-date', label: 'Move dates', example: '1990-05-14 → 1990-03-02' },
  { value: 'noise', label: 'Change numbers slightly', example: '52000 → 49870' },
  { value: 'redact', label: 'Replace with [hidden]', example: '' },
  { value: 'blank', label: 'Empty the cells', example: '' },
  { value: 'remove', label: 'Remove the column', example: '' },
]

const FIRST = 'Maya Leo Amira Jonas Priya Mateo Hana Oscar Zoe Ravi Elena Tomas Aisha Lucas Mei Noah Sofia Omar Clara Kenji Ines Felix Nadia Hugo Tara Emil Leila Simon Yuki Marco Freya Amit'.split(' ')
const LAST = 'Fischer Okafor Silva Novak Tanaka Moreau Patel Lindqvist Garcia Haddad Kowalski Nguyen Rossi Andersen Mensah Dubois Varga Costa Khan Berg Ortiz Sato Weber Larsen Mehta Quinn Romero Jansen Farah Bauer Reyes Holm'.split(' ')

const TESTS: [MaskMethod, RegExp, RegExp | null][] = [
  ['email', /e-?mail/i, /^[^\s@]+@[^\s@]+\.\w{2,}$/],
  ['partial', /(card|iban|account_?(no|num)|passport|ssn|national|tax_?id|aadhaar|pan)(\b|_|$)/i, /^(\d[ -]?){13,19}$/],
  ['phone', /(phone|mobile|tel|fax)(\b|_|$)/i, /^\+\d[\d\s().-]{7,}$/],
  ['shift-date', /(birth|dob)/i, null],
  ['code', /(^|_)ip(_|$|\b)|ip_?addr/i, /^\d{1,3}(\.\d{1,3}){3}$/],
  ['redact', /(address|street|password|secret|token|api_?key|postcode|zip|lat|lng|latitude|longitude)(\b|_|$)/i, null],
  ['name', /(^|_|\b)(first|last|full|sur|customer|user|contact|employee|patient)?_?name$/i, null],
  ['noise', /(salary|income|wage)/i, null],
]

/** Guess from the column name, or from what most of its values look like. */
export function suggestMask(t: Table): MaskMethod[] {
  return t.columns.map((name, c) => {
    const n = name.replace(/([a-z])([A-Z])/g, '$1_$2')
    // "product_name" or "file_name" is not a person.
    if (/(product|file|company|category|country|city|event|table|column|brand|store|item|plan|host|domain)_?name$/i.test(n)) return 'keep'
    const sample = t.rows.slice(0, 200).map((r) => cellText(r[c] ?? null).trim()).filter(Boolean)
    const hit = TESTS.find(([, byName, byValue]) => byName.test(n) || (byValue && sample.length > 0 && sample.filter((s) => byValue.test(s)).length > sample.length * 0.6))
    return hit?.[0] ?? 'keep'
  })
}

export interface MaskOptions {
  methods: MaskMethod[]
  /** The same secret gives the same results in every file, so tables still join. */
  secret: string
}

const DAY = 86_400_000

export async function maskTable(t: Table, o: MaskOptions, cancelled: () => boolean = () => false): Promise<Table | null> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(o.secret || 'x'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const keep = t.columns.map((_, i) => i).filter((i) => o.methods[i] !== 'remove')
  const rows: Cell[][] = t.rows.map(() => new Array<Cell>(keep.length).fill(null))
  for (const [to, c] of keep.entries()) {
    const method = o.methods[c] ?? 'keep'
    if (method === 'keep' || method === 'blank' || method === 'redact') {
      t.rows.forEach((r, i) => {
        const v = r[c] ?? null
        rows[i][to] = method === 'keep' ? v : method === 'blank' || isEmpty(v) ? null : '[hidden]'
      })
      continue
    }
    // One keyed digest per distinct value: repeatable, but not reversible without the secret.
    const cache = new Map<string, Cell>()
    const distinct = [...new Set(t.rows.map((r) => r[c] ?? null).filter((v) => !isEmpty(v)).map((v) => cellText(v)))]
    for (let i = 0; i < distinct.length; i += 2000) {
      await Promise.all(
        distinct.slice(i, i + 2000).map(async (s) => {
          const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(s.trim().toLowerCase())))
          cache.set(s, transform(s, method, sig))
        }),
      )
      if (cancelled()) return null
    }
    t.rows.forEach((r, i) => {
      const v = r[c] ?? null
      const out = isEmpty(v) ? null : (cache.get(cellText(v)) ?? null)
      rows[i][to] = typeof v === 'number' && typeof out === 'string' && isNumeric(out) ? Number(out) : out
    })
  }
  return { name: `${t.name}_masked`, columns: keep.map((i) => t.columns[i]), rows }
}

function transform(s: string, method: MaskMethod, h: Uint8Array): Cell {
  const hex = (n: number) => [...h.slice(0, n)].map((b) => b.toString(16).padStart(2, '0')).join('')
  const frac = ((h[0] << 16) | (h[1] << 8) | h[2]) / 0xffffff
  switch (method) {
    case 'name': {
      const [first, last] = [FIRST[h[0] % FIRST.length], LAST[h[1] % LAST.length]]
      return /\s/.test(s.trim()) ? `${first} ${last}` : first
    }
    case 'email': return `user_${hex(6)}@example.com`
    case 'code': return hex(8)
    case 'phone': {
      let i = 0
      return s.replace(/\d/g, () => String(h[i++ % h.length] % 10))
    }
    case 'partial': {
      const v = s.replace(/[\s-]/g, '')
      return v.length <= 6 ? '***' : `${v.slice(0, 2)}***${v.slice(-2)}`
    }
    case 'noise': {
      if (!isNumeric(s.trim())) return '[hidden]'
      const n = Number(s) * (0.9 + frac * 0.2)
      const digits = /\.(\d+)$/.exec(s)?.[1].length ?? 0
      return Number(n.toFixed(digits))
    }
    case 'shift-date': {
      const m = /^(\d{4}-\d{2}-\d{2})(.*)$/.exec(s.trim())
      const d = m ? Date.parse(m[1]) : NaN
      if (isNaN(d)) return '[hidden]'
      // 1 to 90 days either way, never zero.
      const days = (1 + (h[3] % 90)) * (h[4] % 2 ? 1 : -1)
      return new Date(d + days * DAY).toISOString().slice(0, 10) + m![2]
    }
    default: return s
  }
}
