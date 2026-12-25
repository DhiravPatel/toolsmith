/** Ready-to-use queries for a table: list, get, create, update, delete. Pure. */
import type { TableDef } from './ddl'
import { quoteName, type SqlDialect } from './rowsToSql'

export type ParamStyle = 'dollar' | 'question' | 'colon' | 'at'
export const PARAM_STYLES: { value: ParamStyle; label: string }[] = [
  { value: 'dollar', label: '$1, $2 (Node pg, Go pgx)' },
  { value: 'question', label: '? (mysql2, JDBC, SQLite)' },
  { value: 'colon', label: ':name (SQLAlchemy, PDO, JPA)' },
  { value: 'at', label: '@name (.NET, SQL Server)' },
]
const PLAIN = /^[a-z_][a-z\d_]*$/
const RESERVED = new Set('user order group table select from where index key values default check column constraint primary references limit offset end desc asc left right join on to all and or not null rank rows row system groups read write condition option'.split(' '))

export interface CrudQuery {
  title: string
  sql: string
  /** Values to pass, in order. */
  params: string[]
}

export function crudQueries(t: TableDef, d: SqlDialect, style: ParamStyle): CrudQuery[] {
  const q = (s: string) => s.split('.').map((p) => (PLAIN.test(p) && !RESERVED.has(p) ? p : quoteName(p, d))).join('.')
  const name = q(t.name)
  const key = t.primaryKey.length ? t.primaryKey : (t.uniques[0]?.columns ?? [])
  const cols = t.columns.map((c) => c.name)
  /** The database fills these in. */
  const automatic = t.columns.filter((c) => c.auto || (c.default !== null && /now\(\)|current_timestamp|getdate|sysdatetime|random_uuid|uuid_generate|newid/i.test(c.default))).map((c) => c.name)
  const writable = cols.filter((c) => !automatic.includes(c))
  const make = (title: string, build: (p: (name: string) => string) => string): CrudQuery => {
    const params: string[] = []
    const p = (n: string) => {
      const id = n.replace(/\W+/g, '_')
      if (style === 'question') {
        params.push(n)
        return '?'
      }
      // Named and numbered values can be used twice.
      if (!params.includes(n)) params.push(n)
      return style === 'dollar' ? `$${params.indexOf(n) + 1}` : `${style === 'colon' ? ':' : '@'}${id}`
    }
    return { title, sql: `${build(p)};`, params }
  }
  const list = (c: string[]) => c.map(q).join(', ')
  const where = (p: (n: string) => string) => key.map((k) => `${q(k)} = ${p(k)}`).join(' AND ')
  const back = d === 'postgresql' || d === 'sqlite' ? `\nRETURNING ${list(cols)}` : ''
  const output = d === 'mssql' ? `\nOUTPUT ${cols.map((c) => `INSERTED.${q(c)}`).join(', ')}` : ''
  const page = (p: (n: string) => string) => (d === 'mssql' ? `\nOFFSET ${p('offset')} ROWS FETCH NEXT ${p('limit')} ROWS ONLY` : `\nLIMIT ${p('limit')} OFFSET ${p('offset')}`)
  const order = key.length ? key : cols.slice(0, 1)
  const out = [make('List, one page at a time', (p) => `SELECT ${list(cols)}\nFROM ${name}\nORDER BY ${list(order)}${page(p)}`), make('Count', () => `SELECT COUNT(*) AS total\nFROM ${name}`)]
  if (key.length) out.push(make('Get one', (p) => `SELECT ${list(cols)}\nFROM ${name}\nWHERE ${where(p)}`))
  for (const f of t.foreignKeys) if (f.columns.join() !== key.join()) out.push(make(`List by ${f.columns.join(' and ')}`, (p) => `SELECT ${list(cols)}\nFROM ${name}\nWHERE ${f.columns.map((c) => `${q(c)} = ${p(c)}`).join(' AND ')}\nORDER BY ${list(order)}`))
  if (writable.length) out.push(make('Create', (p) => `INSERT INTO ${name} (${list(writable)})${output}\nVALUES (${writable.map(p).join(', ')})${back}`))
  const editable = writable.filter((c) => !key.includes(c))
  if (key.length && editable.length) out.push(make('Update', (p) => `UPDATE ${name}\nSET ${editable.map((c) => `${q(c)} = ${p(c)}`).join(',\n    ')}${output}\nWHERE ${where(p)}${back}`))
  if (key.length) out.push(make('Delete', (p) => `DELETE FROM ${name}\nWHERE ${where(p)}`))
  return out
}
