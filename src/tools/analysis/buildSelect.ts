/** Query builder model → SQL, and {{placeholders}} in queries. Pure. */
import { identForEditor, quoteLiteral } from './duckdb'

export type Aggregate = '' | 'count' | 'count-distinct' | 'sum' | 'avg' | 'min' | 'max'
export const AGGREGATES: { value: Aggregate; label: string }[] = [
  { value: '', label: 'Show as is' },
  { value: 'count', label: 'Count' },
  { value: 'count-distinct', label: 'Count different' },
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Smallest' },
  { value: 'max', label: 'Largest' },
]
export type FilterOp = '=' | '<>' | '>' | '>=' | '<' | '<=' | 'contains' | 'starts' | 'empty' | 'not-empty'
export const FILTER_OPS: { value: FilterOp; label: string }[] = [
  { value: '=', label: 'is' },
  { value: '<>', label: 'is not' },
  { value: '>', label: 'is more than' },
  { value: '>=', label: 'is at least' },
  { value: '<', label: 'is less than' },
  { value: '<=', label: 'is at most' },
  { value: 'contains', label: 'contains' },
  { value: 'starts', label: 'starts with' },
  { value: 'empty', label: 'is empty' },
  { value: 'not-empty', label: 'is not empty' },
]
export interface BuilderState {
  table: string
  columns: { name: string; agg: Aggregate }[]
  filters: { column: string; op: FilterOp; value: string }[]
  sort: { index: number; desc: boolean } | null
  limit: number | null
}

const NUMBER = /^-?\d+(\.\d+)?$/
const isNumberType = (t: string) => /int|double|float|decimal|numeric|real|hugeint/i.test(t)

export function buildSelect(s: BuilderState, types: Record<string, string> = {}): string {
  const used = new Set<string>()
  const cols = s.columns.map((c) => {
    const id = identForEditor(c.name)
    if (!c.agg) return { sql: id, ref: id, agg: false }
    const fn = c.agg === 'count-distinct' ? `count(DISTINCT ${id})` : c.agg === 'avg' ? `round(avg(${id}), 2)` : `${c.agg}(${id})`
    let alias = `${c.agg.replace('-', '_')}_${c.name}`
    while (used.has(alias)) alias += '_2'
    used.add(alias)
    return { sql: `${fn} AS ${identForEditor(alias)}`, ref: identForEditor(alias), agg: true }
  })
  const grouped = cols.some((c) => c.agg)
  const where = s.filters.filter((f) => f.column && (f.op === 'empty' || f.op === 'not-empty' || f.value !== '')).map((f) => {
    const id = identForEditor(f.column)
    const numeric = isNumberType(types[f.column] ?? '')
    const value = numeric && NUMBER.test(f.value.trim()) ? f.value.trim() : quoteLiteral(f.value)
    const like = f.value.replace(/[\\%_]/g, '\\$&')
    const text = numeric ? `CAST(${id} AS VARCHAR)` : id
    switch (f.op) {
      case 'empty': return `${id} IS NULL`
      case 'not-empty': return `${id} IS NOT NULL`
      case 'contains': return `${text} ILIKE ${quoteLiteral(`%${like}%`)} ESCAPE '\\'`
      case 'starts': return `${text} ILIKE ${quoteLiteral(`${like}%`)} ESCAPE '\\'`
      default: return `${id} ${f.op} ${value}`
    }
  })
  const lines = [`SELECT ${cols.length ? cols.map((c) => c.sql).join(',\n       ') : '*'}`, `FROM ${identForEditor(s.table)}`]
  if (where.length) lines.push(`WHERE ${where.join('\n  AND ')}`)
  const plain = cols.filter((c) => !c.agg)
  if (grouped && plain.length) lines.push(`GROUP BY ${plain.map((c) => c.ref).join(', ')}`)
  if (s.sort && cols[s.sort.index]) lines.push(`ORDER BY ${cols[s.sort.index].ref}${s.sort.desc ? ' DESC' : ''}`)
  if (s.limit) lines.push(`LIMIT ${s.limit}`)
  return `${lines.join('\n')};`
}

const PARAM = /\{\{\s*([A-Za-z_]\w*)\s*\}\}/g
export const findParams = (sql: string): string[] => [...new Set([...sql.matchAll(PARAM)].map((m) => m[1]))]

/** Numbers go in as numbers, everything else as quoted text. */
export function fillParams(sql: string, values: Record<string, string>): string {
  return sql.replace(PARAM, (_, name: string) => {
    const v = values[name] ?? ''
    return NUMBER.test(v.trim()) ? v.trim() : quoteLiteral(v)
  })
}
