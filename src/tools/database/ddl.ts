/** Read CREATE TABLE scripts (PostgreSQL, MySQL, SQLite, SQL Server) into a schema model. Pure. */
export interface Column {
  name: string
  type: string
  nullable: boolean
  default: string | null
  auto: boolean
  comment: string | null
  /** From CHECK (col IN ('a', 'b')). */
  allowed?: string[]
}
export interface ForeignKey {
  name: string | null
  columns: string[]
  refTable: string
  refColumns: string[]
  onDelete: string | null
  onUpdate: string | null
}
export interface Index {
  name: string | null
  columns: string[]
  unique: boolean
}
export interface TableDef {
  name: string
  columns: Column[]
  primaryKey: string[]
  uniques: Index[]
  indexes: Index[]
  foreignKeys: ForeignKey[]
  comment: string | null
}
export interface Schema {
  tables: TableDef[]
  enums: { name: string; values: string[] }[]
  /** Things worth telling the user, such as a statement that could not be read. */
  notes: string[]
}

interface Token {
  k: 'word' | 'quoted' | 'string' | 'number' | 'punct'
  v: string
  start: number
  end: number
}

export function tokenize(sql: string): Token[] {
  const out: Token[] = []
  const n = sql.length
  let i = 0
  const until = (close: string, from: number) => {
    let v = ''
    let j = from
    for (; j < n; j++) {
      if (sql[j] === close) {
        if (sql[j + 1] !== close) return { v, end: j + 1 }
        j++
      } else if (close === "'" && sql[j] === '\\' && (sql[j + 1] === "'" || sql[j + 1] === '\\')) j++
      v += sql[j]
    }
    return { v, end: n }
  }
  while (i < n) {
    const c = sql[i]
    if (/\s/.test(c)) i++
    else if (sql.startsWith('--', i) || (c === '#' && sql[i + 1] !== '>')) while (i < n && sql[i] !== '\n') i++
    else if (sql.startsWith('/*', i)) {
      const e = sql.indexOf('*/', i + 2)
      i = e < 0 ? n : e + 2
    } else if (c === '[' && out.at(-1)?.k === 'word' && out.at(-1)!.v.toLowerCase() === 'array') {
      // ARRAY['a', 'b'] is a list, not a quoted name.
      out.push({ k: 'punct', v: c, start: i, end: ++i })
    } else if (c === "'" || c === '"' || c === '`' || c === '[') {
      // "[" quotes a name in SQL Server, but follows a type for arrays: text[]
      if (c === '[' && /^\[\d*\]/.test(sql.slice(i, i + 12))) {
        const e = sql.indexOf(']', i) + 1
        out.push({ k: 'punct', v: sql.slice(i, e), start: i, end: e })
        i = e
        continue
      }
      const r = until(c === '[' ? ']' : c, i + 1)
      out.push({ k: c === "'" ? 'string' : 'quoted', v: r.v, start: i, end: r.end })
      i = r.end
    } else if (c === '$' && /^\$\w*\$/.test(sql.slice(i, i + 64))) {
      const tag = /^\$\w*\$/.exec(sql.slice(i, i + 64))![0]
      const e = sql.indexOf(tag, i + tag.length)
      const end = e < 0 ? n : e + tag.length
      out.push({ k: 'string', v: sql.slice(i + tag.length, e < 0 ? n : e), start: i, end })
      i = end
    } else if (/[\p{L}_@]/u.test(c)) {
      let j = i + 1
      while (j < n && /[\p{L}\p{N}_$@]/u.test(sql[j])) j++
      out.push({ k: 'word', v: sql.slice(i, j), start: i, end: j })
      i = j
    } else if (/\d/.test(c)) {
      let j = i + 1
      while (j < n && /[\d.eE]/.test(sql[j])) j++
      out.push({ k: 'number', v: sql.slice(i, j), start: i, end: j })
      i = j
    } else {
      const v = sql.startsWith('::', i) ? '::' : c
      out.push({ k: 'punct', v, start: i, end: i + v.length })
      i += v.length
    }
  }
  return out
}

/** Words that end a type or a default expression. */
const STOP = new Set('not null default primary unique references check constraint generated auto_increment autoincrement identity comment collate on key as deferrable initially invisible visible stored virtual'.split(' '))

class Reader {
  i = 0
  readonly t: Token[]
  readonly sql: string
  constructor(t: Token[], sql: string) {
    this.t = t
    this.sql = sql
  }
  get done() {
    return this.i >= this.t.length
  }
  peek(o = 0): Token | undefined {
    return this.t[this.i + o]
  }
  is(...words: string[]): boolean {
    return words.every((w, o) => {
      const x = this.t[this.i + o]
      return x !== undefined && (x.k === 'word' || x.k === 'punct') && x.v.toLowerCase() === w
    })
  }
  eat(...words: string[]): boolean {
    if (!this.is(...words)) return false
    this.i += words.length
    return true
  }
  /** A possibly schema-qualified name; the default schemas are dropped. */
  name(): string {
    const parts: string[] = []
    do {
      const x = this.t[this.i++]
      if (!x || (x.k !== 'word' && x.k !== 'quoted' && x.k !== 'string')) throw new Error('expected a name')
      parts.push(x.v)
    } while (this.eat('.'))
    if (parts.length > 1 && /^(public|dbo|main)$/i.test(parts.at(-2)!)) return parts.at(-1)!
    return parts.slice(-2).join('.')
  }
  /** Contents of a (...) group as its own reader. */
  group(): Reader {
    if (!this.eat('(')) throw new Error('expected "("')
    const from = this.i
    let depth = 1
    while (!this.done) {
      if (this.is('(')) depth++
      else if (this.is(')') && --depth === 0) return new Reader(this.t.slice(from, this.i++), this.sql)
      this.i++
    }
    throw new Error('a "(" is never closed')
  }
  /** Split on top-level commas. */
  items(): Reader[] {
    const out: Token[][] = [[]]
    let depth = 0
    for (const x of this.t.slice(this.i)) {
      if (x.k === 'punct' && (x.v === '(' || x.v === '[')) depth++
      if (x.k === 'punct' && (x.v === ')' || x.v === ']')) depth--
      if (x.k === 'punct' && x.v === ',' && depth === 0) out.push([])
      else out.at(-1)!.push(x)
    }
    return out.filter((x) => x.length).map((x) => new Reader(x, this.sql))
  }
  /** Column names in a key: ignores lengths such as name(10), ASC/DESC and operator classes, but keeps expressions such as lower(name). */
  columnList(): string[] {
    return this.group()
      .items()
      .map((r) => (r.t[0].k === 'punct' || (r.t[1]?.v === '(' && r.t[2]?.k !== 'number') ? r.text() : r.t[0].v))
  }
  text(from = 0, to = this.t.length): string {
    return to > from ? this.sql.slice(this.t[from].start, this.t[to - 1].end).replace(/\s+/g, ' ') : ''
  }
  skipGroup() {
    if (this.is('(')) this.group()
  }
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

function references(r: Reader, columns: string[], name: string | null): ForeignKey {
  const fk: ForeignKey = { name, columns, refTable: r.name(), refColumns: r.is('(') ? r.columnList() : [], onDelete: null, onUpdate: null }
  while (r.is('on', 'delete') || r.is('on', 'update') || r.is('match')) {
    if (r.eat('match')) {
      r.i++
      continue
    }
    const del = r.is('on', 'delete')
    r.i += 2
    const action = r.eat('set', 'null') ? 'SET NULL' : r.eat('set', 'default') ? 'SET DEFAULT' : r.eat('no', 'action') ? null : (r.t[r.i++]?.v.toUpperCase() ?? null)
    if (del) fk.onDelete = action
    else fk.onUpdate = action
  }
  return fk
}

/** The list in CHECK (status IN ('a', 'b')), or in the form pg_dump writes: = ANY (ARRAY['a'::text]). */
function allowedValues(check: Reader): { column: string; values: string[] } | null {
  const text = check.text()
  const strings = check.t.filter((x) => x.k === 'string').map((x) => x.v)
  if (!strings.length || !/\bin\s*\(|=\s*any\s*\(/i.test(text) || /\b(not|or|and)\b/i.test(text.replace(/'(?:[^']|'')*'/g, ''))) return null
  const name = check.t.find((x) => x.k === 'word' || x.k === 'quoted')
  return name ? { column: name.v, values: strings } : null
}

function readColumn(r: Reader, table: TableDef) {
  const name = r.t[r.i++].v
  const col: Column = { name, type: '', nullable: true, default: null, auto: false, comment: null }
  const start = r.i
  while (!r.done && !(r.peek()!.k === 'word' && STOP.has(r.peek()!.v.toLowerCase()))) {
    if (r.is('character', 'set') || r.is('charset')) break
    if (r.is('(')) r.group()
    else r.i++
  }
  col.type = r.text(start, r.i).replace(/\s+\(/g, '(').replace(/\s*,\s*/g, ',').replace(/^"?(public|dbo)"?\./i, '') || 'text'
  if (/^(small|big)?serial\d?$/i.test(col.type)) {
    col.auto = true
    col.nullable = false
  }
  let constraint: string | null = null
  while (!r.done) {
    if (r.eat('constraint')) constraint = r.name()
    else if (r.eat('not', 'null')) col.nullable = false
    else if (r.eat('null')) col.nullable = true
    else if (r.eat('default')) {
      const from = r.i
      if (r.is('(')) r.group()
      else r.i++
      while (!r.done && !(r.peek()!.k === 'word' && STOP.has(r.peek()!.v.toLowerCase()))) {
        if (r.is('(')) r.group()
        else r.i++
      }
      col.default = r.text(from, r.i)
      if (/^nextval\(/i.test(col.default)) col.auto = true
    } else if (r.eat('primary', 'key') || r.eat('primary')) {
      table.primaryKey = [name]
      col.nullable = false
    } else if (r.eat('unique')) {
      r.eat('key')
      table.uniques.push({ name: constraint, columns: [name], unique: true })
    } else if (r.eat('references')) table.foreignKeys.push(references(r, [name], constraint))
    else if (r.eat('auto_increment') || r.eat('autoincrement')) col.auto = true
    else if (r.eat('identity')) {
      col.auto = true
      r.skipGroup()
    } else if (r.eat('generated')) {
      while (!r.done && !r.is('as')) r.i++
      r.eat('as')
      if (r.eat('identity')) col.auto = true
      r.skipGroup()
    } else if (r.eat('comment')) col.comment = r.t[r.i++]?.v ?? null
    else if (r.eat('check') && r.is('(')) {
      const a = allowedValues(r.group())
      if (a && same(a.column, name)) col.allowed = a.values
    } else if (r.is('(')) r.group()
    else if (!r.done) r.i++
  }
  table.columns.push(col)
}

function readTableItem(r: Reader, table: TableDef) {
  let name: string | null = null
  const first = r.peek()!
  // A quoted word is always a column name, never a keyword.
  const word = first.k === 'word' ? first.v.toLowerCase() : ''
  if (word === 'constraint') {
    r.i++
    if (!r.is('primary') && !r.is('unique') && !r.is('foreign') && !r.is('check')) name = r.name()
  }
  if (r.eat('primary', 'key')) {
    while (!r.done && !r.is('(')) r.i++
    table.primaryKey = r.columnList()
  } else if (r.eat('foreign', 'key')) {
    if (!r.is('(')) r.name()
    const cols = r.columnList()
    if (r.eat('references')) table.foreignKeys.push(references(r, cols, name))
  } else if (r.is('unique') && (name !== null || word === 'unique')) {
    r.i++
    if (!r.eat('key')) r.eat('index')
    while (!r.done && !r.is('(')) name = r.t[r.i++].v
    table.uniques.push({ name, columns: r.columnList(), unique: true })
  } else if (/^(key|index)$/.test(word) && r.t.some((x, i) => i < 4 && x.v === '(')) {
    r.i++
    if (!r.is('(')) name = r.t[r.i++].v
    while (!r.done && !r.is('(')) r.i++
    table.indexes.push({ name, columns: r.columnList(), unique: false })
  } else if (r.eat('check') && r.is('(')) {
    const a = allowedValues(r.group())
    const col = a && table.columns.find((c) => same(c.name, a.column))
    if (a && col) col.allowed = a.values
  } else if (/^(check|exclude|like|fulltext|spatial|period)$/.test(word) || r.is('check')) return
  else readColumn(r, table)
}

export function parseSchema(sql: string): Schema {
  const schema: Schema = { tables: [], enums: [], notes: [] }
  // pg_dump writes table data between COPY … FROM stdin; and \.
  const src = sql.replace(/^COPY [^\n]*FROM stdin;[\s\S]*?^\\\.$/gim, '').replace(/^\s*(GO|DELIMITER.*)\s*$/gim, ';')
  const tokens = tokenize(src)
  const statements: Token[][] = [[]]
  for (const t of tokens) {
    if (t.k === 'punct' && t.v === ';') statements.push([])
    else statements.at(-1)!.push(t)
  }
  const find = (name: string) => schema.tables.find((t) => same(t.name, name))
  for (const st of statements) {
    if (!st.length) continue
    const r = new Reader(st, src)
    try {
      if (r.eat('create')) {
        r.eat('or', 'replace')
        while (r.eat('temporary') || r.eat('temp') || r.eat('unlogged') || r.eat('global') || r.eat('local')) continue
        if (r.eat('table')) {
          r.eat('if', 'not', 'exists')
          const name = r.name()
          if (!r.is('(')) {
            schema.notes.push(`"${name}" is made from a query, so its columns are not listed here.`)
            continue
          }
          const table: TableDef = { name, columns: [], primaryKey: [], uniques: [], indexes: [], foreignKeys: [], comment: null }
          for (const item of r.group().items()) readTableItem(item, table)
          while (!r.done) {
            if (r.eat('comment')) {
              r.eat('=')
              table.comment = r.t[r.i++]?.v ?? null
            } else r.i++
          }
          if (find(name)) schema.notes.push(`"${name}" is defined twice. The first one is used.`)
          else schema.tables.push(table)
        } else if (r.is('type')) {
          r.i++
          const name = r.name()
          if (r.eat('as', 'enum')) schema.enums.push({ name, values: r.group().t.filter((t) => t.k === 'string').map((t) => t.v) })
        } else {
          const unique = r.eat('unique')
          while (r.eat('clustered') || r.eat('nonclustered')) continue
          if (!r.eat('index')) continue
          r.eat('concurrently')
          r.eat('if', 'not', 'exists')
          const name = r.is('on') ? null : r.name()
          r.eat('on')
          r.eat('only')
          const table = find(r.name())
          while (!r.done && !r.is('(')) r.i++
          const columns = r.columnList()
          // A partial unique index does not make the column unique.
          const partial = r.is('where')
          if (table) (unique && !partial ? table.uniques : table.indexes).push({ name, columns, unique })
        }
      } else if (r.eat('alter', 'table')) {
        r.eat('if', 'exists')
        r.eat('only')
        const table = find(r.name())
        if (!table) continue
        while (!r.done && r.is('with')) r.i += 2
        for (const item of new Reader(r.t.slice(r.i), src).items()) {
          if (item.eat('add')) {
            item.eat('column')
            item.eat('if', 'not', 'exists')
            readTableItem(new Reader(item.t.slice(item.i), src), table)
          } else if (item.eat('alter')) {
            item.eat('column')
            const col = table.columns.find((c) => same(c.name, item.peek()?.v ?? ''))
            item.i++
            if (!col) continue
            if (item.eat('set', 'default')) {
              col.default = item.text(item.i)
              if (/^nextval\(/i.test(col.default)) col.auto = true
            } else if (item.eat('set', 'not', 'null')) col.nullable = false
            else if (item.eat('add', 'generated')) col.auto = true
          }
        }
      } else if (r.eat('comment', 'on')) {
        const kind = r.t[r.i++]?.v.toLowerCase()
        const parts: string[] = []
        while (!r.done && !r.eat('is')) if (!r.eat('.')) parts.push(r.t[r.i++].v)
        const text = r.peek()?.k === 'string' ? r.peek()!.v : null
        if (kind === 'table') {
          const t = find(parts.at(-1)!)
          if (t) t.comment = text
        } else if (kind === 'column') {
          const c = find(parts.at(-2) ?? '')?.columns.find((x) => same(x.name, parts.at(-1)!))
          if (c) c.comment = text
        }
      }
    } catch (e) {
      schema.notes.push(`Skipped "${r.text(0, Math.min(6, st.length))}…" because ${e instanceof Error ? e.message : 'it could not be read'}.`)
    }
  }
  for (const t of schema.tables) {
    for (const c of t.columns) if (t.primaryKey.some((k) => same(k, c.name))) c.nullable = false
    for (const fk of t.foreignKeys) {
      const target = find(fk.refTable)
      if (target) {
        fk.refTable = target.name
        if (!fk.refColumns.length) fk.refColumns = target.primaryKey
      }
    }
  }
  return schema
}

export type Family = 'int' | 'bigint' | 'float' | 'decimal' | 'boolean' | 'date' | 'datetime' | 'time' | 'json' | 'uuid' | 'binary' | 'enum' | 'text'

export function typeInfo(type: string, enums: Schema['enums'] = []): { family: Family; array: boolean; values: string[] } {
  const array = /\[\d*\]$/.test(type)
  const t = type.toLowerCase().replace(/(\[\d*\])+$/, '').trim()
  const named = enums.find((e) => same(e.name, t.replace(/"/g, '')))
  if (named) return { family: 'enum', array, values: named.values }
  if (/^enum\(/.test(t)) return { family: 'enum', array, values: [...type.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'")) }
  const f: Family = /^(bool|bit(\(1\))?$|tinyint\(1\))/.test(t) ? 'boolean'
    : /^(bigint|bigserial|int8|serial8)/.test(t) ? 'bigint'
    : /^(int(?!erval)|integer|smallint|tinyint|mediumint|serial|smallserial|year)/.test(t) ? 'int'
    : /^(decimal|numeric|money|smallmoney|number)/.test(t) ? 'decimal'
    : /^(real|float|double)/.test(t) ? 'float'
    : /^(timestamp|datetime|smalldatetime)/.test(t) ? 'datetime'
    : /^date/.test(t) ? 'date'
    : /^time/.test(t) ? 'time'
    : /^json/.test(t) ? 'json'
    : /^(uuid|uniqueidentifier)/.test(t) ? 'uuid'
    : /^(bytea|(tiny|medium|long)?blob|(var)?binary|image)/.test(t) ? 'binary'
    : 'text'
  return { family: f, array, values: [] }
}
