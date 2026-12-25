/** Turn a schema into TypeScript, Zod, Prisma, Mermaid or Markdown. Pure. */
import { camelCase, pascalCase, singular } from '../json/typegen'
import { typeInfo, type Column, type Schema, type TableDef } from './ddl'

export type SchemaOutput = 'typescript' | 'zod' | 'prisma' | 'mermaid' | 'markdown'
export const SCHEMA_OUTPUTS: { value: SchemaOutput; label: string; file: string; editor: 'typescript' | 'markdown' | 'text' }[] = [
  { value: 'typescript', label: 'TypeScript', file: 'schema.ts', editor: 'typescript' },
  { value: 'zod', label: 'Zod', file: 'schema.ts', editor: 'typescript' },
  { value: 'prisma', label: 'Prisma', file: 'schema.prisma', editor: 'text' },
  { value: 'mermaid', label: 'Mermaid', file: 'schema.mmd', editor: 'text' },
  { value: 'markdown', label: 'Docs', file: 'schema.md', editor: 'markdown' },
]

const base = (table: string) => table.split('.').pop()!
const modelName = (table: string) => {
  const words = base(table).replace(/([a-z\d])([A-Z])/g, '$1_$2').split(/[^A-Za-z\d]+/).filter(Boolean)
  if (words.length) words[words.length - 1] = singular(words.at(-1)!)
  return pascalCase(words.join('_')) || 'Model'
}
const key = (s: string) => (/^[A-Za-z_$][\w$]*$/.test(s) ? s : JSON.stringify(s))
const TS = { int: 'number', bigint: 'string', float: 'number', decimal: 'string', boolean: 'boolean', date: 'string', datetime: 'string', time: 'string', json: 'unknown', uuid: 'string', binary: 'Uint8Array', text: 'string' }
const ZOD = { int: 'z.number().int()', bigint: 'z.string()', float: 'z.number()', decimal: 'z.string()', boolean: 'z.boolean()', date: 'z.string()', datetime: 'z.string()', time: 'z.string()', json: 'z.unknown()', uuid: 'z.string().uuid()', binary: 'z.instanceof(Uint8Array)', text: 'z.string()' }

export const isUnique = (t: TableDef, cols: string[]) => [t.primaryKey, ...t.uniques.map((u) => u.columns)].some((k) => k.length === cols.length && k.every((x) => cols.includes(x)))

function typescript(s: Schema): string {
  return s.tables
    .map((t) => {
      const lines = t.columns.map((c) => {
        const i = typeInfo(c.type, s.enums)
        const one = i.family === 'enum' ? i.values.map((v) => JSON.stringify(v)).join(' | ') || 'string' : TS[i.family]
        return `${c.comment ? `  /** ${c.comment.replace(/\*\//g, '* /')} */\n` : ''}  ${key(c.name)}: ${i.array ? `${/\|/.test(one) ? `(${one})` : one}[]` : one}${c.nullable ? ' | null' : ''}`
      })
      return `${t.comment ? `/** ${t.comment.replace(/\*\//g, '* /')} */\n` : ''}export interface ${modelName(t.name)} {\n${lines.join('\n')}\n}`
    })
    .join('\n\n')
}

function zod(s: Schema): string {
  const body = s.tables.map((t) => {
    const lines = t.columns.map((c) => {
      const i = typeInfo(c.type, s.enums)
      const max = i.family === 'text' ? /char[a-z ]*\((\d+)\)/i.exec(c.type)?.[1] : undefined
      const one = i.family === 'enum' ? (i.values.length ? `z.enum([${i.values.map((v) => JSON.stringify(v)).join(', ')}])` : 'z.string()') : `${ZOD[i.family]}${max ? `.max(${max})` : ''}`
      return `  ${key(c.name)}: ${one}${i.array ? '.array()' : ''}${c.nullable ? '.nullable()' : ''},`
    })
    const v = camelCase(modelName(t.name))
    return `export const ${v}Schema = z.object({\n${lines.join('\n')}\n})\nexport type ${modelName(t.name)} = z.infer<typeof ${v}Schema>`
  })
  return `import { z } from 'zod'\n\n${body.join('\n\n')}`
}

const PRISMA = { int: 'Int', bigint: 'BigInt', float: 'Float', decimal: 'Decimal', boolean: 'Boolean', date: 'DateTime', datetime: 'DateTime', time: 'DateTime', json: 'Json', uuid: 'String', binary: 'Bytes', text: 'String' }

function prisma(s: Schema): string {
  const enums = new Map<string, string[]>()
  const field = (name: string) => (/^[A-Za-z]\w*$/.test(name) ? name : camelCase(name) || `f_${name.replace(/\W/g, '')}`)
  const defaultOf = (c: Column, family: string): string => {
    if (c.auto) return ' @default(autoincrement())'
    const d = c.default?.replace(/::[\w\s"[\].]+$/, '').trim()
    if (!d || /^null$/i.test(d)) return ''
    if (/^(now\(\)|current_timestamp(\(\d*\))?|getdate\(\)|sysdatetime\(\))$/i.test(d)) return ' @default(now())'
    if (/^(gen_random_uuid|uuid_generate_v4)\(\)$/i.test(d)) return ' @default(uuid())'
    if (family === 'boolean' && /^(true|false|0|1|b'[01]')$/i.test(d)) return ` @default(${/^(true|1|b'1')$/i.test(d)})`
    const str = /^'((?:[^']|'')*)'$/.exec(d)
    if (str && family === 'enum') return /^[A-Za-z]\w*$/.test(str[1]) ? ` @default(${str[1]})` : ''
    if (str && family === 'text') return ` @default(${JSON.stringify(str[1].replace(/''/g, "'"))})`
    if (/^-?\d+(\.\d+)?$/.test(d) && ['int', 'bigint', 'float', 'decimal'].includes(family)) return ` @default(${d})`
    return ` @default(dbgenerated(${JSON.stringify(d)}))`
  }
  const back = new Map<string, string[]>()
  const extra = new Map<string, string[]>()
  for (const t of s.tables) {
    const used = new Set(t.columns.map((c) => field(c.name)))
    for (const fk of t.foreignKeys) {
      const target = s.tables.find((x) => x.name === fk.refTable)
      if (!target || !fk.refColumns.length) continue
      const many = t.foreignKeys.filter((x) => x.refTable === fk.refTable).length > 1 || fk.refTable === t.name
      const relation = many ? `"${modelName(t.name)}_${fk.columns.join('_')}", ` : ''
      const optional = fk.columns.some((c) => t.columns.find((x) => x.name === c)?.nullable)
      let name = fk.columns.length === 1 ? camelCase(fk.columns[0].replace(/_?id$/i, '')) || camelCase(modelName(target.name)) : camelCase(modelName(target.name))
      while (used.has(name)) name += 'Ref'
      used.add(name)
      const action = (a: string | null) => a && a.toLowerCase().split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join('')
      const on = `${fk.onDelete ? `, onDelete: ${action(fk.onDelete)}` : ''}${fk.onUpdate ? `, onUpdate: ${action(fk.onUpdate)}` : ''}`
      const add = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v])
      add(extra, t.name, `  ${name} ${modelName(target.name)}${optional ? '?' : ''} @relation(${relation}fields: [${fk.columns.map(field).join(', ')}], references: [${fk.refColumns.map(field).join(', ')}]${on})`)
      const one = isUnique(t, fk.columns)
      const listName = `${camelCase(one ? modelName(t.name) : base(t.name))}${many ? `By${pascalCase(name)}` : ''}`
      const taken = new Set([...target.columns.map((c) => field(c.name)), ...(back.get(target.name) ?? []).map((l) => l.trim().split(' ')[0])])
      add(back, target.name, `  ${taken.has(listName) ? `${listName}List` : listName} ${modelName(t.name)}${one ? '?' : '[]'}${many ? ` @relation(${relation.slice(0, -2)})` : ''}`)
    }
  }
  const models = s.tables.map((t) => {
    const single = t.primaryKey.length === 1
    const lines = t.columns.map((c) => {
      const i = typeInfo(c.type, s.enums)
      let type: string = i.family === 'enum' ? 'String' : PRISMA[i.family]
      if (i.family === 'enum' && i.values.length && i.values.every((v) => /^[A-Za-z]\w*$/.test(v))) {
        type = pascalCase(s.enums.find((e) => e.name.toLowerCase() === c.type.replace(/["[\]]/g, '').toLowerCase())?.name ?? `${modelName(t.name)}_${c.name}`)
        enums.set(type, i.values)
      }
      const f = field(c.name)
      const id = single && t.primaryKey[0] === c.name ? ' @id' : ''
      const uniq = !id && t.uniques.some((u) => u.columns.length === 1 && u.columns[0] === c.name) ? ' @unique' : ''
      return `  ${f} ${type}${i.array ? '[]' : c.nullable ? '?' : ''}${id}${uniq}${defaultOf(c, i.family)}${f === c.name ? '' : ` @map(${JSON.stringify(c.name)})`}`
    })
    lines.push(...(extra.get(t.name) ?? []), ...(back.get(t.name) ?? []))
    const cols = (x: string[]) => x.map(field).join(', ')
    const known = (x: string[]) => x.every((n) => t.columns.some((c) => c.name === n))
    const attrs = [
      ...(t.primaryKey.length > 1 ? [`  @@id([${cols(t.primaryKey)}])`] : []),
      ...t.uniques.filter((u) => u.columns.length > 1 && known(u.columns)).map((u) => `  @@unique([${cols(u.columns)}])`),
      ...t.indexes.filter((x) => known(x.columns)).map((x) => `  @@index([${cols(x.columns)}])`),
      ...(modelName(t.name) === t.name ? [] : [`  @@map(${JSON.stringify(base(t.name))})`]),
    ]
    return `model ${modelName(t.name)} {\n${lines.join('\n')}${attrs.length ? `\n\n${attrs.join('\n')}` : ''}\n}`
  })
  return [...models, ...[...enums].map(([n, v]) => `enum ${n} {\n${v.map((x) => `  ${x}`).join('\n')}\n}`)].join('\n\n')
}

function mermaid(s: Schema): string {
  const id = (x: string) => x.replace(/\W/g, '_')
  const tables = s.tables.map((t) => {
    const rows = t.columns.map((c) => {
      const marks = [t.primaryKey.includes(c.name) && 'PK', t.foreignKeys.some((f) => f.columns.includes(c.name)) && 'FK', t.uniques.some((u) => u.columns.length === 1 && u.columns[0] === c.name) && 'UK'].filter(Boolean)
      return `    ${id(c.type.replace(/\(.*/, '')) || 'text'} ${id(c.name)}${marks.length ? ` ${marks.join(', ')}` : ''}`
    })
    return `  ${id(t.name)} {\n${rows.join('\n')}\n  }`
  })
  const links = s.tables.flatMap((t) => t.foreignKeys.map((f) => `  ${id(f.refTable)} ${f.columns.some((c) => t.columns.find((x) => x.name === c)?.nullable) ? '|o' : '||'}--${isUnique(t, f.columns) ? 'o|' : 'o{'} ${id(t.name)} : "${f.columns.join(', ')}"`))
  return ['erDiagram', ...tables, ...links].join('\n')
}

function markdown(s: Schema): string {
  const esc = (x: string) => x.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  return s.tables
    .map((t) => {
      const rows = t.columns.map((c) => {
        const fk = t.foreignKeys.find((f) => f.columns.includes(c.name))
        const notes = [t.primaryKey.includes(c.name) && 'Primary key', fk && `References ${fk.refTable}${fk.refColumns.length ? `.${fk.refColumns[fk.columns.indexOf(c.name)] ?? fk.refColumns[0]}` : ''}`, t.uniques.some((u) => u.columns.length === 1 && u.columns[0] === c.name) && 'Unique', c.auto && 'Auto-numbered', c.comment].filter(Boolean)
        return `| ${esc(c.name)} | ${esc(c.type)} | ${c.nullable ? 'Yes' : 'No'} | ${c.default ? `\`${esc(c.default)}\`` : ''} | ${esc(notes.join('. '))} |`
      })
      return `## ${t.name}\n\n${t.comment ? `${t.comment}\n\n` : ''}| Column | Type | Can be empty | Default | Notes |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}`
    })
    .join('\n\n')
}

export function schemaCode(s: Schema, out: SchemaOutput): string {
  if (!s.tables.length) return ''
  return `${{ typescript, zod, prisma, mermaid, markdown }[out](s)}\n`
}
