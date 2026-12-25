/** Dataset → CREATE TABLE plus INSERT, upsert, UPDATE or DELETE statements. Pure. */
import { isEmpty, isNumeric } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'

export type SqlDialect = 'postgresql' | 'mysql' | 'sqlite' | 'mssql'
export const SQL_DIALECTS: { value: SqlDialect; label: string }[] = [
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'mssql', label: 'SQL Server' },
]
export type Statement = 'insert' | 'upsert' | 'update' | 'delete' | 'none'

type Kind = 'int' | 'bigint' | 'decimal' | 'bool' | 'date' | 'datetime' | 'datetimetz' | 'text'
export interface SqlColumn {
  name: string
  kind: Kind
  type: string
  nullable: boolean
  /** Every value is present and different. */
  unique: boolean
}

export const quoteName = (s: string, d: SqlDialect) => (d === 'mysql' ? `\`${s.replace(/`/g, '``')}\`` : d === 'mssql' ? `[${s.replace(/]/g, ']]')}]` : `"${s.replace(/"/g, '""')}"`)

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/

function kindOf(rows: Cell[][], c: number): { kind: Kind; length: number; scale: number; whole: number; nullable: boolean; unique: boolean } {
  // Reads every row: a type guessed from a sample could reject a later row.
  const seen = new Set<string>()
  let [n, ints, nums, bools, dates, stamps, zoned, length, scale, whole] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  let big = false
  let nullable = false
  let unique = true
  for (const r of rows) {
    const v = r[c]
    if (isEmpty(v ?? null)) {
      nullable = true
      continue
    }
    n++
    const s = String(v)
    if (unique) {
      if (seen.has(s)) unique = false
      seen.add(s)
    }
    length = Math.max(length, s.length)
    if (typeof v === 'boolean' || /^(true|false)$/i.test(s)) bools++
    else if (typeof v === 'number' ? Number.isFinite(v) : isNumeric(s)) {
      nums++
      if (/^[-+]?\d+$/.test(s)) {
        ints++
        if (Math.abs(Number(s)) > 2147483647) big = true
        if (s.replace(/^[-+]/, '').length > 18) big = true
      }
      const m = /^[-+]?(\d*)(?:\.(\d+))?$/.exec(s)
      if (m) {
        whole = Math.max(whole, m[1].length)
        scale = Math.max(scale, m[2]?.length ?? 0)
      } else scale = 99
    } else if (DATE.test(s)) dates++
    else if (DATETIME.test(s)) {
      stamps++
      if (/(Z|[+-]\d{2}:?\d{2})$/.test(s)) zoned++
    }
  }
  const kind: Kind = !n ? 'text' : ints === n ? (whole > 18 ? 'decimal' : big ? 'bigint' : 'int') : nums === n ? 'decimal' : bools === n ? 'bool' : dates === n ? 'date' : dates + stamps === n ? (zoned === stamps && dates === 0 ? 'datetimetz' : zoned ? 'text' : 'datetime') : 'text'
  return { kind, length, scale, whole, nullable, unique: unique && !nullable && n > 0 }
}

export function planColumns(t: Table, d: SqlDialect): SqlColumn[] {
  return t.columns.map((name, c) => {
    const k = kindOf(t.rows, c)
    const exact = k.scale < 99 && k.whole + k.scale <= 30
    const size = [20, 50, 100, 255, 500, 1000, 4000].find((x) => x >= k.length)
    const decimal = exact ? `(${Math.max(10, k.whole + k.scale + 2)},${k.scale})` : ''
    const types: Record<Kind, Record<SqlDialect, string>> = {
      int: { postgresql: 'integer', mysql: 'INT', sqlite: 'INTEGER', mssql: 'INT' },
      bigint: { postgresql: 'bigint', mysql: 'BIGINT', sqlite: 'INTEGER', mssql: 'BIGINT' },
      decimal: { postgresql: exact ? `numeric${decimal}` : 'double precision', mysql: exact ? `DECIMAL${decimal}` : 'DOUBLE', sqlite: 'REAL', mssql: exact ? `DECIMAL${decimal}` : 'FLOAT' },
      bool: { postgresql: 'boolean', mysql: 'BOOLEAN', sqlite: 'INTEGER', mssql: 'BIT' },
      date: { postgresql: 'date', mysql: 'DATE', sqlite: 'TEXT', mssql: 'DATE' },
      datetime: { postgresql: 'timestamp', mysql: 'DATETIME(6)', sqlite: 'TEXT', mssql: 'DATETIME2' },
      datetimetz: { postgresql: 'timestamptz', mysql: 'DATETIME(6)', sqlite: 'TEXT', mssql: 'DATETIMEOFFSET' },
      text: { postgresql: 'text', mysql: size ? `VARCHAR(${size})` : 'LONGTEXT', sqlite: 'TEXT', mssql: size ? `NVARCHAR(${size})` : 'NVARCHAR(MAX)' },
    }
    return { name, kind: k.kind, type: types[k.kind][d], nullable: k.nullable, unique: k.unique }
  })
}

function literal(v: Cell | undefined, kind: Kind, d: SqlDialect): string {
  if (v === undefined || isEmpty(v)) return 'NULL'
  const s = String(v)
  if (kind === 'int' || kind === 'bigint' || kind === 'decimal') return s.replace(/^\+/, '')
  if (kind === 'bool') {
    const on = s.toLowerCase() === 'true'
    return d === 'sqlite' || d === 'mssql' ? (on ? '1' : '0') : on ? 'TRUE' : 'FALSE'
  }
  let text = s
  // MySQL does not accept the "Z" suffix.
  if (d === 'mysql' && kind === 'datetimetz') text = text.replace('T', ' ').replace(/Z$/, '+00:00').replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
  if (d === 'mysql') text = text.replace(/\\/g, '\\\\')
  return `${d === 'mssql' && kind === 'text' ? 'N' : ''}'${text.replace(/'/g, "''")}'`
}

export interface DataToSqlOptions {
  dialect: SqlDialect
  table: string
  statement: Statement
  create: boolean
  /** Column indices that identify a row. */
  keys: number[]
  /** Rows per INSERT. */
  batch: number
  /** PostgreSQL: allow ids for columns it normally numbers itself. */
  overriding?: boolean
}

/** Writes piece by piece so big files never sit in one giant string. */
export function* sqlParts(t: Table, columns: SqlColumn[], o: DataToSqlOptions, limit = Infinity): Generator<string> {
  const d = o.dialect
  const q = (s: string) => quoteName(s, d)
  const name = o.table.split('.').map(q).join('.')
  const keys = o.keys.filter((k) => k < columns.length)
  if (o.create) {
    const lines = columns.map((c, i) => `  ${q(c.name)} ${keys.includes(i) && c.type === 'LONGTEXT' ? 'VARCHAR(255)' : c.type}${c.nullable && !keys.includes(i) ? '' : ' NOT NULL'}`)
    if (keys.length) lines.push(`  PRIMARY KEY (${keys.map((k) => q(columns[k].name)).join(', ')})`)
    yield `CREATE TABLE ${name} (\n${lines.join(',\n')}\n);\n\n`
  }
  if (o.statement === 'none') return
  const n = Math.min(t.rows.length, limit)
  const lit = (r: Cell[], i: number) => literal(r[i], columns[i].kind, d)
  const others = columns.map((_, i) => i).filter((i) => !keys.includes(i))
  if (o.statement === 'update' || o.statement === 'delete') {
    if (!keys.length) throw new Error('Choose the column that identifies each row.')
    if (o.statement === 'update' && !others.length) throw new Error('There is nothing to update, because every column is part of the key.')
    for (let i = 0; i < n; i++) {
      const r = t.rows[i]
      const where = keys.map((k) => (lit(r, k) === 'NULL' ? `${q(columns[k].name)} IS NULL` : `${q(columns[k].name)} = ${lit(r, k)}`)).join(' AND ')
      yield o.statement === 'delete' ? `DELETE FROM ${name} WHERE ${where};\n` : `UPDATE ${name} SET ${others.map((c) => `${q(columns[c].name)} = ${lit(r, c)}`).join(', ')} WHERE ${where};\n`
    }
    return
  }
  if (o.statement === 'upsert' && !keys.length) throw new Error('Choose the column that identifies each row.')
  const cols = columns.map((c) => q(c.name)).join(', ')
  // SQL Server allows at most 1,000 rows in one VALUES list.
  const batch = Math.max(1, d === 'mssql' ? Math.min(o.batch, 1000) : o.batch)
  for (let i = 0; i < n; i += batch) {
    const values = t.rows.slice(i, Math.min(n, i + batch)).map((r) => `  (${columns.map((_, c) => lit(r, c)).join(', ')})`).join(',\n')
    if (o.statement === 'insert') yield `INSERT INTO ${name} (${cols})${o.overriding ? ' OVERRIDING SYSTEM VALUE' : ''} VALUES\n${values};\n\n`
    else if (d === 'mssql') {
      const set = others.length ? `WHEN MATCHED THEN UPDATE SET ${others.map((c) => `${q(columns[c].name)} = source.${q(columns[c].name)}`).join(', ')}\n` : ''
      yield `MERGE INTO ${name} AS target\nUSING (VALUES\n${values}\n) AS source (${cols})\nON ${keys.map((k) => `target.${q(columns[k].name)} = source.${q(columns[k].name)}`).join(' AND ')}\n${set}WHEN NOT MATCHED THEN INSERT (${cols}) VALUES (${columns.map((c) => `source.${q(c.name)}`).join(', ')});\n\n`
    } else {
      const first = q(columns[keys[0]].name)
      const tail = d === 'mysql'
        ? `AS new ON DUPLICATE KEY UPDATE ${others.length ? others.map((c) => `${q(columns[c].name)} = new.${q(columns[c].name)}`).join(', ') : `${first} = new.${first}`}`
        : `ON CONFLICT (${keys.map((k) => q(columns[k].name)).join(', ')}) DO ${others.length ? `UPDATE SET ${others.map((c) => `${q(columns[c].name)} = excluded.${q(columns[c].name)}`).join(', ')}` : 'NOTHING'}`
      yield `INSERT INTO ${name} (${cols}) VALUES\n${values}\n${tail};\n\n`
    }
  }
}
