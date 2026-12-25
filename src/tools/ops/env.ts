/** .env parsing and comparison. Pure. */
export interface EnvEntry {
  key: string
  value: string
  line: number
}

export function parseEnv(text: string): { entries: EnvEntry[]; problems: string[]; duplicates: string[] } {
  const map = new Map<string, EnvEntry>()
  const problems: string[] = []
  const duplicates = new Set<string>()
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const at = i + 1
    const raw = lines[i].trim()
    if (!raw || raw.startsWith('#')) continue
    const m = /^(?:export\s+)?([A-Za-z_][\w.-]*)\s*=\s*(.*)$/.exec(raw)
    if (!m) {
      problems.push(`Line ${at} is not KEY=value.`)
      continue
    }
    const key = m[1]
    let value = m[2]
    const q = value[0]
    if (q === '"' || q === "'" || q === '`') {
      let body = value.slice(1)
      const closing = (s: string) => {
        for (let j = 0; j < s.length; j++) {
          if (s[j] === '\\' && q === '"') j++
          else if (s[j] === q) return j
        }
        return -1
      }
      let end = closing(body)
      while (end < 0 && i + 1 < lines.length) {
        body += `\n${lines[++i]}`
        end = closing(body)
      }
      if (end < 0) {
        problems.push(`The quote opened on line ${at} is never closed.`)
        break
      }
      value = body.slice(0, end)
      if (q === '"') value = value.replace(/\\([nrt"\\$])/g, (_, c: string) => ({ n: '\n', r: '\r', t: '\t' })[c] ?? c)
    } else value = value.replace(/(^|\s+)#.*$/, '').trim()
    if (map.has(key)) duplicates.add(key)
    map.set(key, { key, value, line: at })
  }
  return { entries: [...map.values()], problems, duplicates: [...duplicates] }
}

export function quoteEnv(v: string): string {
  if (v === '' || /^[\w./:@%+,-]+$/.test(v)) return v
  return `"${v.replace(/[\\"$]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`
}

export type EnvStatus = 'missing-right' | 'missing-left' | 'changed' | 'same'
export interface EnvRow {
  key: string
  left: string | null
  right: string | null
  status: EnvStatus
}

export function compareEnv(left: EnvEntry[], right: EnvEntry[]): EnvRow[] {
  const l = new Map(left.map((e) => [e.key, e.value]))
  const r = new Map(right.map((e) => [e.key, e.value]))
  const order: EnvStatus[] = ['missing-right', 'missing-left', 'changed', 'same']
  return [...new Set([...l.keys(), ...r.keys()])]
    .map((key): EnvRow => {
      const a = l.get(key) ?? null
      const b = r.get(key) ?? null
      return { key, left: a, right: b, status: b === null ? 'missing-right' : a === null ? 'missing-left' : a === b ? 'same' : 'changed' }
    })
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
}

/** The same keys with no values, for committing as .env.example. */
export function envExample(text: string): string {
  const { entries } = parseEnv(text)
  return entries.length ? `${entries.map((e) => `${e.key}=`).join('\n')}\n` : ''
}
