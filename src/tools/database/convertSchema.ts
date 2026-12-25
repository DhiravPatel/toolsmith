/** Write a schema for another database. Pure. */
import { typeInfo, type Column, type Schema, type TableDef } from './ddl'
import { quoteName, type SqlDialect } from './rowsToSql'

/** Parents first. `late` holds links that would point at a table that does not exist yet. */
export function tableOrder(s: Schema): { tables: TableDef[]; late: Set<string> } {
  const out: TableDef[] = []
  const late = new Set<string>()
  const state = new Map<string, 'open' | 'done'>()
  const visit = (t: TableDef) => {
    state.set(t.name, 'open')
    t.foreignKeys.forEach((f, i) => {
      if (f.refTable === t.name) return
      const target = s.tables.find((x) => x.name === f.refTable)
      if (!target) return
      if (state.get(target.name) === 'open') late.add(`${t.name}:${i}`)
      else if (!state.has(target.name)) visit(target)
    })
    state.set(t.name, 'done')
    out.push(t)
  }
  for (const t of s.tables) if (!state.has(t.name)) visit(t)
  return { tables: out, late }
}

export function convertSchema(s: Schema, to: SqlDialect, source = ''): { sql: string; notes: string[] } {
  const notes = new Set<string>(s.notes)
  const listed = s.tables.reduce((a, t) => a + t.columns.filter((c) => c.allowed).length, 0)
  if ((source.match(/\bcheck\s*\(/gi)?.length ?? 0) > listed) notes.add(listed ? 'Only CHECK rules with a list of values are carried over. Add the others by hand.' : 'CHECK rules are not carried over. Add them by hand.')
  if (/\bcreate\s+(or\s+replace\s+)?(view|function|procedure|trigger)\b/i.test(source)) notes.add('Views, functions and triggers are not carried over.')
  if (/\bgenerated\s+always\s+as\s*\(/i.test(source)) notes.add('Calculated columns become plain columns.')
  const q = (x: string) => x.split('.').map((p) => quoteName(p, to)).join('.')
  const str = (x: string) => `'${x.replace(/'/g, "''")}'`
  const short = (x: string) => x.split('.').pop()!
  const { tables, late } = tableOrder(s)

  const typeOf = (c: Column, t: TableDef): string => {
    const i = typeInfo(c.type, s.enums)
    const type = c.type.toLowerCase()
    const unsigned = /unsigned/.test(type)
    const len = /\((\d+)\)/.exec(type)?.[1]
    const prec = /\((\d+)(?:,(\d+))?\)/.exec(type)
    const keyed = [t.primaryKey, ...t.uniques.map((u) => u.columns), ...t.indexes.map((x) => x.columns), ...t.foreignKeys.map((f) => f.columns)].some((k) => k.includes(c.name)) || s.tables.some((o) => o.foreignKeys.some((f) => f.refTable === t.name && f.refColumns.includes(c.name)))
    const text = (n: number | null) => {
      if (to === 'postgresql') return n ? `varchar(${n})` : 'text'
      if (to === 'sqlite') return 'TEXT'
      // MySQL and SQL Server cannot index text without a length.
      if (!n && (keyed || (to === 'mysql' && c.default !== null))) {
        notes.add(`${short(t.name)}.${c.name} has no length limit, but ${to === 'mysql' ? 'MySQL' : 'SQL Server'} needs one here, so it is limited to 255 characters.`)
        n = 255
      }
      if (to === 'mysql') return !n ? 'LONGTEXT' : n > 16000 ? 'LONGTEXT' : `VARCHAR(${n})`
      return !n || n > 4000 ? 'NVARCHAR(MAX)' : `NVARCHAR(${n})`
    }
    if (i.array) {
      if (to === 'postgresql') return c.type
      notes.add(`${short(t.name)}.${c.name} is a list, which only PostgreSQL has, so it is stored as JSON.`)
      return to === 'mysql' ? 'JSON' : to === 'sqlite' ? 'TEXT' : 'NVARCHAR(MAX)'
    }
    const p = prec && prec[2] !== undefined ? `(${prec[1]},${prec[2]})` : prec ? `(${prec[1]},0)` : ''
    const zoned = /tz$|with time zone|datetimeoffset/.test(type)
    const small = /^(small|tiny|int2)/.test(type)
    switch (i.family) {
      case 'boolean': return { postgresql: 'boolean', mysql: 'BOOLEAN', sqlite: 'INTEGER', mssql: 'BIT' }[to]
      case 'int': {
        // An unsigned number needs the next size up where there is no unsigned type.
        if (unsigned && to !== 'mysql') return { postgresql: small ? 'integer' : 'bigint', sqlite: 'INTEGER', mssql: small ? 'INT' : 'BIGINT' }[to]
        return { postgresql: small ? 'smallint' : 'integer', mysql: `${small ? 'SMALLINT' : 'INT'}${unsigned ? ' UNSIGNED' : ''}`, sqlite: 'INTEGER', mssql: small ? 'SMALLINT' : 'INT' }[to]
      }
      case 'bigint': return { postgresql: unsigned ? 'numeric(20,0)' : 'bigint', mysql: `BIGINT${unsigned ? ' UNSIGNED' : ''}`, sqlite: 'INTEGER', mssql: unsigned ? 'DECIMAL(20,0)' : 'BIGINT' }[to]
      case 'decimal': {
        const d = p || (/money/.test(type) ? '(19,4)' : '')
        if (!d && to !== 'postgresql' && to !== 'sqlite') notes.add(`${short(t.name)}.${c.name} has no set precision, so (38,10) is used.`)
        return { postgresql: `numeric${d}`, mysql: `DECIMAL${d || '(38,10)'}`, sqlite: 'NUMERIC', mssql: `DECIMAL${d || '(38,10)'}` }[to]
      }
      case 'float': return { postgresql: /^(real|float4)/.test(type) ? 'real' : 'double precision', mysql: 'DOUBLE', sqlite: 'REAL', mssql: 'FLOAT' }[to]
      case 'date': return to === 'sqlite' ? 'TEXT' : to === 'postgresql' ? 'date' : 'DATE'
      case 'time': return to === 'sqlite' ? 'TEXT' : to === 'postgresql' ? 'time' : 'TIME'
      case 'datetime':
        if (zoned && to === 'mysql') notes.add('MySQL does not store time zones, so save these times in UTC.')
        return { postgresql: zoned ? 'timestamptz' : 'timestamp', mysql: 'DATETIME(6)', sqlite: 'TEXT', mssql: zoned ? 'DATETIMEOFFSET' : 'DATETIME2' }[to]
      case 'json': return { postgresql: 'jsonb', mysql: 'JSON', sqlite: 'TEXT', mssql: 'NVARCHAR(MAX)' }[to]
      case 'uuid': return { postgresql: 'uuid', mysql: 'CHAR(36)', sqlite: 'TEXT', mssql: 'UNIQUEIDENTIFIER' }[to]
      case 'binary': return { postgresql: 'bytea', mysql: 'LONGBLOB', sqlite: 'BLOB', mssql: 'VARBINARY(MAX)' }[to]
      case 'enum': {
        if (to === 'postgresql') return q(enumName(c, t))
        if (to === 'mysql') return `ENUM(${i.values.map(str).join(', ')})`
        return `${to === 'sqlite' ? 'TEXT' : `NVARCHAR(${Math.max(20, ...i.values.map((x) => x.length))})`} CHECK (${q(c.name)} IN (${i.values.map(str).join(', ')}))`
      }
      default: {
        if (/^(interval|point|polygon|geometry|geography|tsvector|inet|cidr|macaddr|xml|hstore|vector|set\()/.test(type)) {
          if (to === 'postgresql' && !/^set\(/.test(type)) return c.type
          notes.add(`${short(t.name)}.${c.name} is ${type}, which is stored as text here.`)
          return text(null)
        }
        return text(/char/.test(type) && len ? Number(len) : null)
      }
    }
  }
  const enumName = (c: Column, t: TableDef) => s.enums.find((e) => e.name.toLowerCase() === c.type.replace(/"/g, '').toLowerCase())?.name ?? `${short(t.name)}_${c.name}`

  const defaultOf = (c: Column, t: TableDef): string => {
    if (c.default === null || c.auto) return ''
    const d = c.default.replace(/::[\w\s".[\]]+(\(\d+\))?$/, '').replace(/^\((.*)\)$/, '$1').trim()
    const { family } = typeInfo(c.type, s.enums)
    if (/^null$/i.test(d)) return ''
    if (/^(now\(\)|current_timestamp(\(\d*\))?|getdate\(\)|getutcdate\(\)|sysdatetime\(\)|sysdatetimeoffset\(\)|localtimestamp|datetime\('now'\))$/i.test(d)) return ` DEFAULT ${{ postgresql: 'now()', mysql: 'CURRENT_TIMESTAMP(6)', sqlite: 'CURRENT_TIMESTAMP', mssql: 'SYSDATETIME()' }[to]}`
    if (/^current_date(\(\))?$/i.test(d) && to !== 'mssql') return to === 'mysql' ? ' DEFAULT (CURRENT_DATE)' : ' DEFAULT CURRENT_DATE'
    if (/^(gen_random_uuid|uuid_generate_v4|uuid|newid|newsequentialid)\(\)$/i.test(d)) {
      if (to === 'sqlite') notes.add(`SQLite cannot make UUIDs, so ${short(t.name)}.${c.name} has no default.`)
      return { postgresql: ' DEFAULT gen_random_uuid()', mysql: ' DEFAULT (UUID())', sqlite: '', mssql: ' DEFAULT NEWID()' }[to]
    }
    if (family === 'boolean' && /^(true|false|0|1|'[01tf]'|b'[01]')$/i.test(d)) {
      const on = /1|t/i.test(d.replace(/^b/i, '')) && !/false/i.test(d)
      return ` DEFAULT ${to === 'postgresql' || to === 'mysql' ? (on ? 'TRUE' : 'FALSE') : on ? '1' : '0'}`
    }
    if (/^-?\d+(\.\d+)?$/.test(d)) return ` DEFAULT ${d}`
    if (/^N?'(?:[^']|'')*'$/i.test(d)) {
      const v = d.replace(/^N/i, '')
      if (to === 'mysql' && (family === 'json' || typeInfo(c.type).array)) return family === 'json' ? ` DEFAULT (${v})` : ''
      if (typeInfo(c.type).array && to !== 'postgresql') return ''
      return ` DEFAULT ${v}`
    }
    notes.add(`The default of ${short(t.name)}.${c.name} (${d}) was left out, because it may not work in the new database.`)
    return ''
  }

  const out: string[] = []
  if (to === 'postgresql') {
    const made = new Set<string>()
    for (const t of tables)
      for (const c of t.columns) {
        const i = typeInfo(c.type, s.enums)
        const n = enumName(c, t)
        if (i.family !== 'enum' || made.has(n)) continue
        made.add(n)
        out.push(`CREATE TYPE ${q(n)} AS ENUM (${i.values.map(str).join(', ')});`)
      }
  }
  const action = (a: string | null, on: string) => {
    if (!a) return ''
    if (to === 'mssql' && a === 'RESTRICT') return ''
    if (to === 'mysql' && a === 'SET DEFAULT') return ''
    return ` ON ${on} ${a}`
  }
  const known = (name: string) => s.tables.some((t) => t.name === name)
  const after: string[] = []
  for (const t of tables) {
    const lines: string[] = []
    let inlinePk = false
    for (const c of t.columns) {
      const only = t.primaryKey.length === 1 && t.primaryKey[0] === c.name
      if (c.auto && to === 'sqlite' && only) {
        inlinePk = true
        lines.push(`${q(c.name)} INTEGER PRIMARY KEY AUTOINCREMENT`)
        continue
      }
      const auto = c.auto ? { postgresql: ' GENERATED BY DEFAULT AS IDENTITY', mysql: ' AUTO_INCREMENT', sqlite: '', mssql: ' IDENTITY(1,1)' }[to] : ''
      const comment = to === 'mysql' && c.comment ? ` COMMENT ${str(c.comment)}` : ''
      lines.push(`${q(c.name)} ${typeOf(c, t)}${auto}${c.nullable ? '' : ' NOT NULL'}${defaultOf(c, t)}${c.allowed ? ` CHECK (${q(c.name)} IN (${c.allowed.map(str).join(', ')}))` : ''}${comment}`)
      if (to === 'postgresql' && c.comment) after.push(`COMMENT ON COLUMN ${q(t.name)}.${q(c.name)} IS ${str(c.comment)};`)
    }
    if (t.primaryKey.length && !inlinePk) lines.push(`PRIMARY KEY (${t.primaryKey.map(q).join(', ')})`)
    const plain = (cols: string[]) => cols.every((x) => t.columns.some((c) => c.name.toLowerCase() === x.toLowerCase()))
    for (const u of t.uniques.filter((u) => plain(u.columns))) lines.push(`UNIQUE (${u.columns.map(q).join(', ')})`)
    t.foreignKeys.forEach((f, i) => {
      if (!known(f.refTable)) {
        notes.add(`The link from ${short(t.name)} to ${f.refTable} was left out, because that table is not in the script.`)
        return
      }
      const body = `FOREIGN KEY (${f.columns.map(q).join(', ')}) REFERENCES ${q(f.refTable)}${f.refColumns.length ? ` (${f.refColumns.map(q).join(', ')})` : ''}${action(f.onDelete, 'DELETE')}${action(f.onUpdate, 'UPDATE')}`
      // SQLite allows a link to a table that is created later, and has no ALTER for it.
      if (late.has(`${t.name}:${i}`) && to !== 'sqlite') after.push(`ALTER TABLE ${q(t.name)} ADD ${body};`)
      else lines.push(body)
    })
    out.push(`CREATE TABLE ${q(t.name)} (\n  ${lines.join(',\n  ')}\n);`)
    for (const x of [...t.indexes, ...t.uniques.filter((u) => !plain(u.columns))]) {
      const expr = !plain(x.columns)
      if (expr && to === 'mssql') {
        notes.add(`The index on ${x.columns.join(', ')} was left out, because SQL Server cannot index an expression directly.`)
        continue
      }
      const cols = x.columns.map((c) => (plain([c]) ? q(c) : `(${c.replace(/::\w+/g, '')})`)).join(', ')
      out.push(`CREATE ${x.unique ? 'UNIQUE ' : ''}INDEX ${q(x.name ?? `${short(t.name)}_${x.columns.join('_').replace(/\W+/g, '_')}_idx`)} ON ${q(t.name)} (${cols});`)
    }
  }
  return { sql: tables.length ? `${[...out, ...after].join('\n\n')}\n` : '', notes: [...notes] }
}
