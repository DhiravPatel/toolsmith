/** Made-up rows for every table in a schema, with links that point to real rows. Pure. */
import { isUnique } from './schemaCode'
import { typeInfo, type Column, type Schema, type TableDef } from './ddl'
import { tableOrder } from './convertSchema'
import { quoteName, sqlParts, type SqlColumn, type SqlDialect } from './rowsToSql'
import { createRng, generateRows, seedFrom, type FieldOptions, type FieldType } from '../generate/mockLib'
import type { Cell, Table } from '@/lib/data/types'

export interface SeedOptions {
  rows: number
  /** Different number of rows for some tables. */
  perTable: Record<string, number>
  seed: string
  /** 0–100: how often an optional column is empty. */
  emptyPct: number
}

const NAMES: [RegExp, FieldType, FieldOptions?][] = [
  [/e_?mail/, 'email'], [/first_?name|given_?name/, 'firstName'], [/last_?name|surname|family_?name/, 'lastName'], [/user_?name|login|handle/, 'username'],
  [/company|organi[sz]ation|employer|vendor|supplier/, 'company'], [/product|item_?name/, 'productName'], [/full_?name|(customer|contact|author|person|employee)_?name|^name$/, 'fullName'],
  [/phone|mobile|^tel/, 'phone'], [/job|position|occupation/, 'jobTitle'], [/street|address/, 'street'], [/city|town/, 'city'], [/country_?code/, 'countryCode'], [/country|nation/, 'country'],
  [/zip|post_?code|postal/, 'zip'], [/currency/, 'currencyCode'], [/url|website|link|homepage/, 'url'], [/^ip|_ip$|ip_?addr/, 'ipv4'], [/user_?agent/, 'userAgent'], [/colou?r/, 'hexColor'], [/status|state/, 'status'],
  [/title|subject|label|name/, 'words', { words: 3 }], [/desc|body|content|comment|note|bio|message|summary|text/, 'sentence'],
]

function fieldFor(c: Column, t: TableDef, s: Schema): { type: FieldType; options: FieldOptions } | null {
  const i = typeInfo(c.type, s.enums)
  const n = c.name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()
  const max = Number(/\((\d+)/.exec(c.type)?.[1] ?? 0)
  switch (i.family) {
    case 'boolean': return { type: 'boolean', options: { probability: /delet|archiv|block|ban/.test(n) ? 8 : 60 } }
    case 'int':
    case 'bigint': {
      const top = /^(tinyint)/i.test(c.type) ? 100 : /percent|pct|rating_?pct|discount|_off$/.test(n) ? 50 : /rating|stars|score/.test(n) ? 5 : /quantity|qty|count/.test(n) ? 10 : /age/.test(n) ? 80 : /year/.test(n) ? 2026 : /cents|amount|price|total/.test(n) ? 50000 : 1000
      return { type: 'integer', options: { min: /year/.test(n) ? 2000 : /age/.test(n) ? 18 : 1, max: top } }
    }
    case 'decimal':
    case 'float': {
      const [, p, d] = /\((\d+),?(\d+)?\)/.exec(c.type) ?? []
      const decimals = p ? Number(d ?? 0) : 2
      if (/^lat/.test(n)) return { type: 'latitude', options: {} }
      if (/^(lng|lon)/.test(n)) return { type: 'longitude', options: {} }
      return { type: 'float', options: { min: 1, max: Math.min(500, p ? 10 ** (Number(p) - decimals) - 1 : 500) || 0.9, decimals } }
    }
    case 'date': return { type: 'date', options: /birth|dob/.test(n) ? { from: '1950-01-01', to: '2006-12-31' } : { from: '2024-01-01', to: '2026-12-31' } }
    case 'datetime': return { type: 'datetime', options: { from: '2024-01-01', to: '2026-12-31' } }
    case 'time': return { type: 'time', options: {} }
    case 'uuid': return { type: 'uuid', options: {} }
    case 'enum': return i.values.length ? { type: 'enum', options: { values: '' } } : null
    case 'json':
    case 'binary': return null
    default: {
      if (/uuid|guid/.test(n)) return { type: 'uuid', options: {} }
      if (/(^|_)(sku|code|slug|token|ref|reference|hash)$/.test(n)) return null
      // "name" on a products table is a product, not a person.
      if (/^name$/.test(n) && !/user|customer|person|people|employee|contact|author|member|patient|student|staff/i.test(t.name)) return { type: /product|item/i.test(t.name) ? 'productName' : /compan|vendor|supplier|organi/i.test(t.name) ? 'company' : 'words', options: { words: 2 } }
      const hit = NAMES.find(([re]) => re.test(n))
      if (hit && !(max && max < 6)) return { type: hit[1], options: hit[2] ?? {} }
      return { type: 'words', options: { words: max && max < 20 ? 1 : 3 } }
    }
  }
}

export interface Seeded {
  table: TableDef
  data: Table
}

export function seedTables(s: Schema, o: SeedOptions): { tables: Seeded[]; notes: string[] } {
  const notes: string[] = []
  const { tables } = tableOrder(s)
  const done = new Map<string, Table>()
  const out: Seeded[] = []
  for (const t of tables) {
    let n = Math.max(0, Math.min(50_000, Math.floor(o.perTable[t.name] ?? o.rows)))
    const base = seedFrom(`${o.seed}:${t.name}`)
    const rand = createRng(base)
    const int = (k: number) => Math.floor(rand() * k)
    const columns = t.columns.map((c) => c.name)
    const at = (name: string) => t.columns.findIndex((c) => c.name.toLowerCase() === name.toLowerCase())
    const rows: Cell[][] = Array.from({ length: n }, () => new Array<Cell>(columns.length).fill(null))
    const linked = new Set(t.foreignKeys.flatMap((f) => f.columns.map(at)))

    t.columns.forEach((c, i) => {
      if (linked.has(i)) return
      const info = typeInfo(c.type, s.enums)
      const unique = isUnique(t, [c.name])
      const max = info.family === 'text' ? Number(/\((\d+)\)/.exec(c.type)?.[1] ?? 0) : 0
      const isKey = t.primaryKey.includes(c.name)
      if (c.auto || (unique && (info.family === 'int' || info.family === 'bigint')) || (isKey && ['int', 'bigint'].includes(info.family))) {
        rows.forEach((r, k) => (r[i] = k + 1))
        return
      }
      const f = fieldFor(c, t, s)
      const values = f && f.type !== 'enum' ? generateRows([{ id: 'x', name: 'x', type: f.type, nullPct: 0, options: f.options }], n, base + i + 1).map((r) => r[0]) : null
      const seen = new Set<string>()
      rows.forEach((r, k) => {
        if (c.nullable && !unique && rand() * 100 < o.emptyPct) return
        let v: Cell
        if (info.array) v = info.family === 'text' ? `{${['new', 'sale', 'popular', 'limited'].slice(0, 1 + int(3)).join(',')}}` : info.family === 'int' ? `{${1 + int(9)},${1 + int(9)}}` : '{}'
        else if (c.allowed) v = c.allowed[int(c.allowed.length)]
        else if (info.family === 'enum') v = info.values.length ? info.values[int(info.values.length)] : null
        else if (info.family === 'json') v = JSON.stringify({ source: ['web', 'app', 'import'][int(3)], score: int(100) })
        else if (info.family === 'binary') v = null
        else if (!values) v = `${c.name.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase()}-${(1000 + k).toString(36).toUpperCase()}${int(36).toString(36).toUpperCase()}`
        else v = values[k]
        if (typeof v === 'string' && max) v = v.slice(0, max)
        if (unique && v !== null) {
          // Names and emails repeat, so number the second one.
          let tail = k + 1
          while (seen.has(String(v).toLowerCase())) {
            const suffix = String(tail++)
            const text: string = String(v)
            const mail: number = text.indexOf('@')
            v = mail > 0 ? `${text.slice(0, mail)}${suffix}${text.slice(mail)}` : `${max ? text.slice(0, Math.max(0, max - suffix.length)) : text}${suffix}`
          }
          seen.add(String(v).toLowerCase())
        }
        r[i] = v
      })
    })

    for (const f of t.foreignKeys) {
      const idx = f.columns.map(at)
      const self = f.refTable === t.name
      const target = self ? null : done.get(f.refTable)
      const cols = idx.map((i) => t.columns[i])
      const optional = cols.some((c) => c?.nullable)
      if (!self && !target) {
        notes.push(optional ? `${t.name}.${f.columns.join(', ')} is left empty, because ${f.refTable} ${s.tables.some((x) => x.name === f.refTable) ? 'also depends on this table' : 'is not in the script'}.` : `${t.name}.${f.columns.join(', ')} needs a row in ${f.refTable}, which ${s.tables.some((x) => x.name === f.refTable) ? 'also needs this table' : 'is not in the script'}. The database will reject these rows.`)
        if (!optional) rows.forEach((r) => idx.forEach((i) => (r[i] = 1)))
        continue
      }
      const ref = f.refColumns.map((c) => (self ? at(c) : target!.columns.findIndex((x) => x.toLowerCase() === c.toLowerCase())))
      const single = isUnique(t, f.columns)
      const pool = self ? 0 : target!.rows.length
      const order = single ? Array.from({ length: pool }, (_, i) => i) : []
      for (let i = order.length - 1; i > 0; i--) {
        const j = int(i + 1)
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      rows.forEach((r, k) => {
        if (self) {
          // Point to an earlier row, so the row it needs is already there.
          if (k === 0 || (optional && rand() < 0.3)) idx.forEach((i, j) => (r[i] = optional ? null : r[ref[j]]))
          else {
            const from = rows[int(k)]
            idx.forEach((i, j) => (r[i] = from[ref[j]]))
          }
          return
        }
        if (optional && rand() * 100 < o.emptyPct) return
        const pick = single ? order[k] : int(pool)
        const from = pick === undefined ? undefined : target!.rows[pick]
        idx.forEach((i, j) => (r[i] = from?.[ref[j]] ?? null))
      })
    }

    // Drop rows that break a key, such as the same product twice on one order.
    const keys = [t.primaryKey, ...t.uniques.map((u) => u.columns)].filter((k) => k.length && k.every((c) => at(c) >= 0)).map((k) => k.map(at))
    const required = t.columns.map((c, i) => (c.nullable ? -1 : i)).filter((i) => i >= 0 && typeInfo(t.columns[i].type).family !== 'binary')
    const seen = keys.map(() => new Set<string>())
    const kept = rows.filter((r) => {
      if (required.some((i) => r[i] === null)) return false
      const ids = keys.map((k) => (k.some((i) => r[i] === null) ? null : JSON.stringify(k.map((i) => (typeof r[i] === 'string' ? (r[i] as string).toLowerCase() : r[i])))))
      if (ids.some((id, i) => id !== null && seen[i].has(id))) return false
      ids.forEach((id, i) => id !== null && seen[i].add(id))
      return true
    })
    if (kept.length < n) notes.push(`${t.name} has ${kept.length} rows instead of ${n}, because its keys allow only so many different combinations of the linked rows.`)
    n = kept.length
    const data = { name: t.name, columns, rows: kept }
    done.set(t.name, data)
    out.push({ table: t, data })
  }
  return { tables: out, notes }
}

export function seedSql(s: Schema, seeded: Seeded[], d: SqlDialect, limit = Infinity): string {
  const q = (x: string) => x.split('.').map((p) => quoteName(p, d)).join('.')
  const kind: Record<string, SqlColumn['kind']> = { int: 'int', bigint: 'int', decimal: 'decimal', float: 'decimal', boolean: 'bool', date: 'date', datetime: 'datetimetz' }
  return seeded
    .filter((x) => x.data.rows.length)
    .map(({ table, data }) => {
      const cols: SqlColumn[] = table.columns.map((c) => {
        const i = typeInfo(c.type, s.enums)
        return { name: c.name, kind: i.array ? 'text' : (kind[i.family] ?? 'text'), type: c.type, nullable: c.nullable, unique: false }
      })
      const auto = table.columns.find((c) => c.auto)
      const body = [...sqlParts(data, cols, { dialect: d, table: table.name, statement: 'insert', create: false, keys: [], batch: 500, overriding: d === 'postgresql' && !!auto }, limit)].join('').trimEnd()
      if (!auto) return body
      if (d === 'mssql') return `SET IDENTITY_INSERT ${q(table.name)} ON;\n${body}\nSET IDENTITY_INSERT ${q(table.name)} OFF;`
      // Move the counter past the ids used here, or the next insert would clash.
      if (d === 'postgresql') return `${body}\nSELECT setval(pg_get_serial_sequence('${q(table.name).replace(/'/g, "''")}', '${auto.name.replace(/'/g, "''")}'), ${data.rows.length ? Math.max(...data.rows.map((r) => Number(r[table.columns.indexOf(auto)]) || 0)) : 1});`
      return body
    })
    .join('\n\n')
}
