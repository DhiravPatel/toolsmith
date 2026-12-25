/** SQLite in the browser. The engine ships with the app, so this works offline. */
import initSqlJs, { type Database } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { isEmpty } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'
import { quoteName, planColumns, sqlParts } from './rowsToSql'

let engine: ReturnType<typeof initSqlJs> | null = null
const load = () => (engine ??= initSqlJs({ locateFile: () => wasmUrl }).catch((e: unknown) => {
  engine = null
  throw e
}))

export const quote = (s: string) => quoteName(s, 'sqlite')

export interface SqliteTable {
  name: string
  kind: 'table' | 'view'
  rows: number | null
  sql: string
}

export async function openSqlite(file: File): Promise<Database> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (new TextDecoder('latin1').decode(bytes.slice(0, 15)) !== 'SQLite format 3') throw new Error('This is not a SQLite database, or it is encrypted.')
  const SQL = await load()
  const db = new SQL.Database(bytes)
  db.exec('SELECT count(*) FROM sqlite_master')
  return db
}

/** Put tables into a new database. Reuses the column types and keys of "Data to SQL". */
export async function buildSqlite(tables: Table[]): Promise<Database> {
  const SQL = await load()
  const db = new SQL.Database()
  for (const t of tables) {
    const cols = planColumns(t, 'sqlite')
    db.run([...sqlParts(t, cols, { dialect: 'sqlite', table: '', statement: 'none', create: true, keys: [], batch: 1 })].join('').replace('CREATE TABLE ""', () => `CREATE TABLE ${quote(t.name)}`))
    if (!t.rows.length) continue
    db.run('BEGIN')
    const st = db.prepare(`INSERT INTO ${quote(t.name)} VALUES (${cols.map(() => '?').join(', ')})`)
    for (const r of t.rows)
      st.run(cols.map((c, i) => {
        const v = r[i] ?? null
        if (isEmpty(v)) return null
        if (c.kind === 'bool') return String(v).toLowerCase() === 'true' ? 1 : 0
        if (c.kind === 'int' || c.kind === 'decimal') return Number(v)
        return typeof v === 'boolean' ? String(v) : v
      }))
    st.free()
    db.run('COMMIT')
  }
  return db
}

const cell = (v: unknown): Cell => (v instanceof Uint8Array ? `[${v.length} bytes]` : ((v as Cell) ?? null))

export function runSqlite(db: Database, sql: string, name = 'query_result'): Table | null {
  // Not db.exec(): the browser build of sql.js renames the fields of its result.
  let last: Table | null = null
  for (const st of db.iterateStatements(sql)) {
    const rows: Cell[][] = []
    let more = st.step()
    const columns = st.getColumnNames()
    for (; more; more = st.step()) rows.push(st.get().map(cell))
    if (columns.length) last = { name, columns, rows }
  }
  return last
}

export function listTables(db: Database): SqliteTable[] {
  const t = runSqlite(db, "SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name")
  return (t?.rows ?? []).map(([name, type, sql]) => {
    let rows: number | null = null
    try {
      rows = Number(runSqlite(db, `SELECT count(*) FROM ${quote(String(name))}`)?.rows[0][0])
    } catch {
      // A virtual table can need an extension that is not here.
    }
    return { name: String(name), kind: type === 'view' ? 'view' : 'table', rows, sql: String(sql ?? '') }
  })
}

export const schemaSql = (db: Database): string => (runSqlite(db, "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type = 'index', rowid")?.rows ?? []).map((r) => `${r[0]};`).join('\n\n')
