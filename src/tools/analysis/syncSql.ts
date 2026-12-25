/** SQL that makes the "before" table match the "after" one. Pure. */
import type { Dataset, Table } from '@/lib/data/types'
import { planColumns, sqlParts, type SqlDialect } from '../database/rowsToSql'
import type { Comparison, RowStatus } from './compare'

export function syncSql(a: Table, b: Table, c: Comparison, keys: string[], table: string, dialect: SqlDialect, include: RowStatus[]): string {
  if (c.duplicateKeys) throw new Error('Some rows share a key, so an UPDATE or DELETE could change the wrong one. Add another key column first.')
  const cols = c.shared
  const key = keys.map((k) => cols.indexOf(k))
  const pick = (t: Table, rows: number[]): Table => {
    const idx = cols.map((x) => t.columns.indexOf(x))
    return { name: table, columns: cols, rows: rows.map((r) => idx.map((i) => t.rows[r][i] ?? null)) }
  }
  // Types come from both files, so a value is written the same way everywhere.
  const both = pick(a, a.rows.map((_, i) => i))
  const plan = planColumns({ ...both, rows: [...both.rows, ...pick(b, b.rows.map((_, i) => i)).rows] } as Dataset, dialect)
  const base = { dialect, table, create: false, batch: 500 } as const
  const parts: string[] = []
  if (include.includes('removed')) {
    const gone = c.rows.filter((r) => r.status === 'removed').map((r) => r.a)
    if (gone.length) parts.push(`-- Remove ${gone.length}\n${[...sqlParts(pick(a, gone), plan, { ...base, statement: 'delete', keys: key })].join('')}`)
  }
  if (include.includes('changed')) {
    const lines = c.rows.filter((r) => r.status === 'changed').map((r) => {
      // Only the columns that changed. The row is found by its old key, which may be written differently.
      const use = [...key, ...r.changed]
      const [was, now] = [pick(a, [r.a]).rows[0], pick(b, [r.b]).rows[0]]
      return [...sqlParts({ name: table, columns: use.map((i) => cols[i]), rows: [use.map((i) => (key.includes(i) ? was[i] : now[i]))] }, use.map((i) => plan[i]), { ...base, statement: 'update', keys: key.map((_, i) => i) })].join('')
    })
    if (lines.length) parts.push(`-- Change ${lines.length}\n${lines.join('')}`)
  }
  if (include.includes('added')) {
    const fresh = c.rows.filter((r) => r.status === 'added').map((r) => r.b)
    if (fresh.length) parts.push(`-- Add ${fresh.length}\n${[...sqlParts(pick(b, fresh), plan, { ...base, statement: 'insert', keys: [] })].join('').trimEnd()}\n`)
  }
  if (!parts.length) return ''
  const begin = dialect === 'mssql' ? 'BEGIN TRANSACTION;' : dialect === 'mysql' ? 'START TRANSACTION;' : 'BEGIN;'
  return `${begin}\n\n${parts.join('\n')}\nCOMMIT;\n`
}
