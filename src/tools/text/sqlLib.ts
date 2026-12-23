import type { SqlLanguage } from 'sql-formatter'

/** Dialects offered in the SQL formatter (all supported by sql-formatter 15). */
export const DIALECTS: { value: SqlLanguage; label: string }[] = [
  { value: 'sql', label: 'Standard SQL' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'mariadb', label: 'MariaDB' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'bigquery', label: 'BigQuery' },
  { value: 'snowflake', label: 'Snowflake' },
  { value: 'redshift', label: 'Amazon Redshift' },
  { value: 'transactsql', label: 'SQL Server (T-SQL)' },
  { value: 'plsql', label: 'Oracle PL/SQL' },
  { value: 'spark', label: 'Spark SQL' },
  { value: 'trino', label: 'Trino / Presto' },
  { value: 'duckdb', label: 'DuckDB' },
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'hive', label: 'Hive' },
  { value: 'db2', label: 'IBM Db2' },
  { value: 'db2i', label: 'IBM Db2 for i' },
  { value: 'singlestoredb', label: 'SingleStoreDB' },
  { value: 'tidb', label: 'TiDB' },
  { value: 'n1ql', label: 'Couchbase N1QL' },
]

/** Dialects where a backslash escapes the next character inside string literals. */
const BACKSLASH_DIALECTS = new Set<string>(['mysql', 'mariadb', 'bigquery', 'spark', 'hive', 'singlestoredb', 'tidb', 'n1ql', 'clickhouse'])
export const usesBackslashEscapes = (dialect: string) => BACKSLASH_DIALECTS.has(dialect)

export interface MinifyOptions {
  /** Treat \ as an escape inside quoted strings (MySQL-style). */
  backslashEscapes?: boolean
}

/**
 * Minify SQL: strip comments and collapse whitespace while leaving string
 * literals, quoted identifiers and PostgreSQL dollar-quoted bodies untouched.
 * Optimizer hints (/*+ … *\/) and MySQL executable comments (/*! … *\/) are kept.
 */
export function minifySql(sql: string, opts: MinifyOptions = {}): string {
  const out: string[] = []
  let pendingSpace = false
  const push = (s: string) => {
    if (pendingSpace && out.length && out[out.length - 1] !== '(' && out[out.length - 1] !== ',') out.push(' ')
    pendingSpace = false
    out.push(s)
  }
  const n = sql.length
  let i = 0
  while (i < n) {
    const ch = sql[i]
    const next = sql[i + 1]
    // Whitespace
    if (/\s/.test(ch)) {
      pendingSpace = true
      i++
      continue
    }
    // Line comment
    if (ch === '-' && next === '-') {
      const end = sql.indexOf('\n', i)
      i = end === -1 ? n : end
      pendingSpace = true
      continue
    }
    // Block comment (hints are preserved)
    if (ch === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2)
      const stop = end === -1 ? n : end + 2
      const third = sql[i + 2]
      if (third === '+' || third === '!') push(sql.slice(i, stop))
      else pendingSpace = true
      i = stop
      continue
    }
    // Quoted strings / identifiers
    if (ch === "'" || ch === '"' || ch === '`') {
      let j = i + 1
      while (j < n) {
        const c = sql[j]
        if (c === '\\' && opts.backslashEscapes && ch !== '`') {
          j += 2
          continue
        }
        if (c === ch) {
          if (sql[j + 1] === ch) {
            j += 2
            continue
          }
          break
        }
        j++
      }
      push(sql.slice(i, Math.min(j + 1, n)))
      i = j + 1
      continue
    }
    // Dollar-quoted string: $$ … $$ or $tag$ … $tag$
    if (ch === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64))
      if (m) {
        const tag = m[0]
        const end = sql.indexOf(tag, i + tag.length)
        const stop = end === -1 ? n : end + tag.length
        push(sql.slice(i, stop))
        i = stop
        continue
      }
    }
    // Punctuation that never needs surrounding spaces
    if (ch === ',' || ch === ';' || ch === '(' || ch === ')') {
      // Spaces before , ; ( ) are dropped; a statement break keeps one after ;
      out.push(ch)
      pendingSpace = ch === ';'
      i++
      continue
    }
    // Any other run of characters up to the next special character
    let j = i + 1
    while (j < n && !/[\s'"`,;()$]/.test(sql[j]) && !(sql[j] === '-' && sql[j + 1] === '-') && !(sql[j] === '/' && sql[j + 1] === '*')) j++
    push(sql.slice(i, j))
    i = j
  }
  return out.join('').trim()
}
