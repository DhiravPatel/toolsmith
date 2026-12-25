/** A pasted list → IN (…), VALUES or an array. Pure. */
import { isNumeric } from '@/lib/data/infer'

export type ListForm = 'in' | 'not-in' | 'values' | 'array' | 'plain'
export interface ListOptions {
  form: ListForm
  column: string
  quote: 'auto' | 'always' | 'never'
  unique: boolean
  perLine: boolean
}

/** One value per line; a single line is split on commas, semicolons or tabs. */
export function splitList(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const parts = lines.length === 1 ? lines[0].split(/[,;\t]/) : lines.map((l) => l.replace(/[,;]$/, ''))
  return parts.map((p) => p.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/''/g, "'")).filter((p) => p !== '')
}

/** Oracle rejects more than 1,000 values in one IN list, and others slow down. */
export const IN_LIMIT = 1000

export function buildList(text: string, o: ListOptions): { sql: string; count: number; duplicates: number; notes: string[] } {
  const all = splitList(text)
  const values = o.unique ? [...new Set(all)] : all
  const notes: string[] = []
  if (!values.length) return { sql: '', count: 0, duplicates: 0, notes }
  const numeric = values.every(isNumeric)
  const quoted = o.quote === 'always' || (o.quote === 'auto' && !numeric)
  if (o.quote === 'never' && !numeric) notes.push('Some values are not numbers, so this will probably fail without quotes.')
  const lit = values.map((v) => (quoted ? `'${v.replace(/'/g, "''")}'` : v))
  const join = (x: string[]) => (o.perLine ? `\n  ${x.join(',\n  ')}\n` : x.join(', '))
  const col = o.column.trim() || 'id'
  let sql: string
  if (o.form === 'in' || o.form === 'not-in') {
    const op = o.form === 'in' ? 'IN' : 'NOT IN'
    const groups = Array.from({ length: Math.ceil(lit.length / IN_LIMIT) }, (_, i) => lit.slice(i * IN_LIMIT, (i + 1) * IN_LIMIT))
    sql = groups.map((g) => `${col} ${op} (${join(g)})`).join(o.form === 'in' ? '\n  OR ' : '\n  AND ')
    if (groups.length > 1) {
      if (o.form === 'in') sql = `(${sql})`
      notes.push(`Split into ${groups.length} groups, because some databases allow only 1,000 values in a list. For this many, joining to a VALUES list is often faster.`)
    }
  } else if (o.form === 'values') sql = `WITH list (${col}) AS (\n  VALUES\n    ${lit.map((v) => `(${v})`).join(o.perLine ? ',\n    ' : ', ')}\n)\nSELECT t.*\nFROM your_table AS t\nJOIN list ON list.${col} = t.${col};`
  else if (o.form === 'array') sql = `${col} = ANY (ARRAY[${join(lit)}])`
  else sql = join(lit).trim()
  return { sql: `${sql}\n`, count: values.length, duplicates: all.length - new Set(all).size, notes }
}
