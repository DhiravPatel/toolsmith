/**
 * Infer types from sample JSON and emit TypeScript, Zod, JSON Schema, Go,
 * Python and Rust. Pure — unit tested.
 *
 * Inference builds a "shape": the set of JSON kinds seen at a position.
 * Array elements are merged, so a field missing from some elements becomes
 * optional and a field that is sometimes null becomes nullable.
 */

export type Lang = 'typescript' | 'zod' | 'jsonschema' | 'go' | 'python' | 'rust'

export interface TypegenOptions {
  lang: Lang
  rootName: string
  /** TypeScript: interface vs type alias. */
  tsStyle: 'interface' | 'type'
  exportTypes: boolean
  readonly: boolean
  /** Python flavour. */
  pyStyle: 'dataclass' | 'pydantic'
}

export const DEFAULT_TYPEGEN: TypegenOptions = { lang: 'typescript', rootName: 'Root', tsStyle: 'interface', exportTypes: true, readonly: false, pyStyle: 'pydantic' }

// ── inference ────────────────────────────────────────────────────────────

interface Field {
  shape: Shape
  /** Number of objects that had this key. */
  seen: number
}

export interface ObjShape {
  fields: Map<string, Field>
  /** Number of objects merged into this shape. */
  count: number
  /** Assigned during naming. */
  name?: string
}

export interface Shape {
  string?: true
  number?: { integer: boolean }
  boolean?: true
  null?: true
  array?: Shape
  object?: ObjShape
}

export function infer(v: unknown): Shape {
  if (v === null || v === undefined) return { null: true }
  if (typeof v === 'string') return { string: true }
  if (typeof v === 'number') return { number: { integer: Number.isInteger(v) } }
  if (typeof v === 'boolean') return { boolean: true }
  if (Array.isArray(v)) return { array: v.reduce<Shape>((acc, x) => merge(acc, infer(x)), {}) }
  const fields = new Map<string, Field>()
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) fields.set(k, { shape: infer(x), seen: 1 })
  return { object: { fields, count: 1 } }
}

export function merge(a: Shape, b: Shape): Shape {
  const out: Shape = {}
  if (a.string || b.string) out.string = true
  if (a.boolean || b.boolean) out.boolean = true
  if (a.null || b.null) out.null = true
  if (a.number || b.number) out.number = { integer: (a.number?.integer ?? true) && (b.number?.integer ?? true) }
  if (a.array || b.array) out.array = a.array && b.array ? merge(a.array, b.array) : (a.array ?? b.array)
  if (a.object && b.object) {
    const fields = new Map<string, Field>()
    for (const [k, f] of a.object.fields) {
      const g = b.object.fields.get(k)
      fields.set(k, g ? { shape: merge(f.shape, g.shape), seen: f.seen + g.seen } : f)
    }
    for (const [k, g] of b.object.fields) if (!fields.has(k)) fields.set(k, g)
    out.object = { fields, count: a.object.count + b.object.count }
  } else if (a.object || b.object) out.object = a.object ?? b.object
  return out
}

const isOptional = (o: ObjShape, f: Field) => f.seen < o.count

/** Kinds present in a shape, ignoring null. */
function kinds(s: Shape): ('string' | 'number' | 'boolean' | 'array' | 'object')[] {
  const k: ('string' | 'number' | 'boolean' | 'array' | 'object')[] = []
  if (s.string) k.push('string')
  if (s.number) k.push('number')
  if (s.boolean) k.push('boolean')
  if (s.array) k.push('array')
  if (s.object) k.push('object')
  return k
}

const isEmptyShape = (s: Shape) => !s.null && kinds(s).length === 0

// ── naming ───────────────────────────────────────────────────────────────

/** "shipping_address" / "createdAt" / "first name" → "ShippingAddress" / "CreatedAt" / "FirstName" */
export function pascalCase(s: string): string {
  const words = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  let out = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('')
  if (!out) out = 'Type'
  if (/^\d/.test(out)) out = `T${out}`
  return out
}

export function camelCase(s: string): string {
  const p = pascalCase(s)
  return p[0].toLowerCase() + p.slice(1)
}

export function snakeCase(s: string): string {
  const out = s
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .join('_')
    .toLowerCase()
  if (!out) return 'field'
  return /^\d/.test(out) ? `field_${out}` : out
}

const IRREGULAR: Record<string, string> = { people: 'person', children: 'child', men: 'man', women: 'woman', mice: 'mouse', geese: 'goose', feet: 'foot', teeth: 'tooth', indices: 'index', matrices: 'matrix', vertices: 'vertex', criteria: 'criterion', analyses: 'analysis', statuses: 'status', aliases: 'alias' }

/** Naive English singular: "categories" → "category", "boxes" → "box", "items" → "item". */
export function singular(word: string): string {
  const lower = word.toLowerCase()
  const keep = (s: string) => (word[0] === word[0].toUpperCase() ? s[0].toUpperCase() + s.slice(1) : s)
  if (IRREGULAR[lower]) return keep(IRREGULAR[lower])
  if (/[^aeiou]ies$/i.test(word)) return word.slice(0, -3) + 'y'
  if (/(ss|x|z|ch|sh)es$/i.test(word)) return word.slice(0, -2)
  if (/(ss|us|is)$/i.test(word)) return word
  if (/s$/i.test(word) && word.length > 1) return word.slice(0, -1)
  return word
}

/** Structural signature, so identical nested objects share one type. */
function signature(s: Shape): string {
  const parts: string[] = []
  if (s.string) parts.push('s')
  if (s.number) parts.push(s.number.integer ? 'i' : 'n')
  if (s.boolean) parts.push('b')
  if (s.null) parts.push('0')
  if (s.array) parts.push(`[${signature(s.array)}]`)
  if (s.object) {
    const o = s.object
    parts.push(
      `{${[...o.fields.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, f]) => `${JSON.stringify(k)}${isOptional(o, f) ? '?' : ''}:${signature(f.shape)}`)
        .join(',')}}`,
    )
  }
  return parts.join('|')
}

export interface Model {
  root: Shape
  rootName: string
  /** Named object types in definition order (root first, then depth-first). */
  decls: ObjShape[]
}

/** Assign unique PascalCase names to every object shape. */
export function buildModel(value: unknown, rootName: string): Model {
  const root = infer(value)
  const base = pascalCase(rootName.trim() || 'Root')
  const used = new Set<string>()
  const bySig = new Map<string, string>()
  const decls: ObjShape[] = []
  const unique = (n: string) => {
    let name = n
    for (let i = 2; used.has(name); i++) name = `${n}${i}`
    used.add(name)
    return name
  }
  // Breadth-first so shallower types get the plain names.
  const queue: { shape: Shape; hint: string }[] = [{ shape: root, hint: base }]
  while (queue.length) {
    const { shape, hint } = queue.shift()!
    if (shape.object) {
      const o = shape.object
      const sig = signature({ object: o })
      const existing = bySig.get(sig)
      if (existing) o.name = existing
      else {
        o.name = unique(hint)
        bySig.set(sig, o.name)
        decls.push(o)
        for (const [k, f] of o.fields) queue.push({ shape: f.shape, hint: pascalCase(k) })
      }
    }
    if (shape.array) {
      const itemHint = hint === base && shape === root ? `${base}Item` : singular(hint) === hint ? `${hint}Item` : singular(hint)
      queue.push({ shape: shape.array, hint: itemHint })
    }
  }
  return { root, rootName: base, decls }
}

// ── emitters ─────────────────────────────────────────────────────────────

const TS_IDENT = /^[A-Za-z_$][\w$]*$/
const tsKey = (k: string) => (TS_IDENT.test(k) ? k : JSON.stringify(k))

function tsType(s: Shape): string {
  const parts: string[] = []
  if (s.string) parts.push('string')
  if (s.number) parts.push('number')
  if (s.boolean) parts.push('boolean')
  if (s.object) parts.push(s.object.name!)
  if (s.array) {
    const inner = tsType(s.array)
    parts.push(/[ |]/.test(inner) ? `(${inner})[]` : `${inner}[]`)
  }
  if (s.null) parts.push('null')
  return parts.length ? parts.join(' | ') : 'unknown'
}

function emitTypescript(m: Model, o: TypegenOptions): string {
  const ex = o.exportTypes ? 'export ' : ''
  const ro = o.readonly ? 'readonly ' : ''
  const blocks: string[] = []
  if (!m.root.object || kinds(m.root).length > 1 || m.root.null) blocks.push(`${ex}type ${m.rootName} = ${tsType(m.root)}`)
  for (const d of m.decls) {
    const lines = [...d.fields].map(([k, f]) => `  ${ro}${tsKey(k)}${isOptional(d, f) ? '?' : ''}: ${tsType(f.shape)}`)
    if (o.tsStyle === 'interface') blocks.push(`${ex}interface ${d.name} {\n${lines.join('\n')}${lines.length ? '\n' : ''}}`)
    else blocks.push(`${ex}type ${d.name} = {\n${lines.join('\n')}${lines.length ? '\n' : ''}}`)
  }
  return blocks.join('\n\n') + '\n'
}

/** Dependencies before dependents (needed by Zod consts and Python). */
function postOrder(m: Model): ObjShape[] {
  const byName = new Map(m.decls.map((d) => [d.name!, d]))
  const out: ObjShape[] = []
  const done = new Set<string>()
  const visitShape = (s: Shape) => {
    if (s.array) visitShape(s.array)
    if (s.object) visit(s.object.name!)
  }
  const visit = (name: string) => {
    const d = byName.get(name)
    if (!d || done.has(name)) return
    done.add(name)
    for (const f of d.fields.values()) visitShape(f.shape)
    out.push(d)
  }
  m.decls.forEach((d) => visit(d.name!))
  return out
}

function zodType(s: Shape): string {
  const parts: string[] = []
  if (s.string) parts.push('z.string()')
  if (s.number) parts.push('z.number()')
  if (s.boolean) parts.push('z.boolean()')
  if (s.object) parts.push(`${s.object.name}Schema`)
  if (s.array) parts.push(`z.array(${zodType(s.array)})`)
  if (!parts.length) return s.null ? 'z.null()' : 'z.unknown()'
  const t = parts.length === 1 ? parts[0] : `z.union([${parts.join(', ')}])`
  return s.null ? `${t}.nullable()` : t
}

function emitZod(m: Model, o: TypegenOptions): string {
  const ex = o.exportTypes ? 'export ' : ''
  const blocks = ["import { z } from 'zod'"]
  for (const d of postOrder(m)) {
    const lines = [...d.fields].map(([k, f]) => `  ${tsKey(k)}: ${zodType(f.shape)}${isOptional(d, f) ? '.optional()' : ''},`)
    const obj = lines.length ? `z.object({\n${lines.join('\n')}\n})` : 'z.object({})'
    blocks.push(`${ex}const ${d.name}Schema = ${o.readonly ? `${obj}.readonly()` : obj}\n${ex}type ${d.name} = z.infer<typeof ${d.name}Schema>`)
  }
  if (!m.root.object || kinds(m.root).length > 1 || m.root.null) blocks.push(`${ex}const ${m.rootName}Schema = ${zodType(m.root)}\n${ex}type ${m.rootName} = z.infer<typeof ${m.rootName}Schema>`)
  return blocks.join('\n\n') + '\n'
}

type Schema = Record<string, unknown>

function schemaType(s: Shape, inline?: ObjShape): Schema {
  const alts: Schema[] = []
  const prims: string[] = []
  if (s.string) prims.push('string')
  if (s.number) prims.push(s.number.integer ? 'integer' : 'number')
  if (s.boolean) prims.push('boolean')
  if (s.null) prims.push('null')
  if (s.object) alts.push(s.object === inline ? objectSchema(s.object) : { $ref: `#/$defs/${s.object.name}` })
  if (s.array) alts.push(isEmptyShape(s.array) ? { type: 'array' } : { type: 'array', items: schemaType(s.array) })
  if (!alts.length) return prims.length === 0 ? {} : { type: prims.length === 1 ? prims[0] : prims }
  if (!prims.length && alts.length === 1) return alts[0]
  if (prims.length) alts.push({ type: prims.length === 1 ? prims[0] : prims })
  return { anyOf: alts }
}

function objectSchema(d: ObjShape): Schema {
  const properties: Record<string, Schema> = {}
  const required: string[] = []
  for (const [k, f] of d.fields) {
    properties[k] = schemaType(f.shape)
    if (!isOptional(d, f)) required.push(k)
  }
  const out: Schema = { type: 'object', properties }
  if (required.length) out.required = required
  return out
}

function emitJsonSchema(m: Model): string {
  const rootObj = m.root.object && kinds(m.root).length === 1 && !m.root.null ? m.root.object : undefined
  const doc: Schema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: m.rootName, ...schemaType(m.root, rootObj) }
  const defs = m.decls.filter((d) => d !== rootObj)
  if (defs.length) doc.$defs = Object.fromEntries(defs.map((d) => [d.name!, objectSchema(d)]))
  return JSON.stringify(doc, null, 2) + '\n'
}

const GO_INITIALISMS = new Set(['id', 'url', 'uri', 'api', 'http', 'https', 'json', 'xml', 'html', 'sql', 'ip', 'uuid', 'utc', 'ttl', 'cpu', 'ram', 'os', 'ui', 'tls', 'ssl', 'tcp', 'udp', 'dns', 'sku', 'eta'])

export function goName(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  let out = words.map((w) => (GO_INITIALISMS.has(w.toLowerCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join('')
  if (!out) out = 'Field'
  if (/^\d/.test(out)) out = `Field${out}`
  return out
}

function goType(s: Shape): string {
  const k = kinds(s)
  if (k.length !== 1) return 'any'
  let t: string
  switch (k[0]) {
    case 'string':
      t = 'string'
      break
    case 'number':
      t = s.number!.integer ? 'int64' : 'float64'
      break
    case 'boolean':
      t = 'bool'
      break
    case 'array':
      t = `[]${goType(s.array!)}`
      break
    case 'object':
      t = s.object!.name!
      break
  }
  return s.null && k[0] !== 'array' ? `*${t}` : t
}

function emitGo(m: Model): string {
  const blocks = ['package main']
  if (!m.root.object || kinds(m.root).length > 1 || m.root.null) blocks.push(`type ${m.rootName} ${goType(m.root).replace(/^\*/, '')}`)
  for (const d of m.decls) {
    const used = new Set<string>()
    const rows = [...d.fields].map(([k, f]) => {
      let name = goName(k)
      for (let i = 2; used.has(name); i++) name = `${goName(k)}${i}`
      used.add(name)
      const opt = isOptional(d, f)
      let type = goType(f.shape)
      if (opt && f.shape.object && kinds(f.shape).length === 1 && !type.startsWith('*')) type = `*${type}`
      const tag = `\`json:"${k.replace(/[`"\\]/g, '_')}${opt ? ',omitempty' : ''}"\``
      return [name, type, tag]
    })
    const w0 = Math.max(0, ...rows.map((r) => r[0].length))
    const w1 = Math.max(0, ...rows.map((r) => r[1].length))
    const body = rows.map(([n, t, tag]) => `\t${n.padEnd(w0)} ${t.padEnd(w1)} ${tag}`).join('\n')
    blocks.push(`type ${d.name} struct {\n${body}${body ? '\n' : ''}}`)
  }
  return blocks.join('\n\n') + '\n'
}

const PY_KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'match', 'case', 'type'])

function pyType(s: Shape, uses: Set<string>): string {
  const parts: string[] = []
  if (s.string) parts.push('str')
  if (s.number) parts.push(s.number.integer ? 'int' : 'float')
  if (s.boolean) parts.push('bool')
  if (s.object) parts.push(s.object.name!)
  if (s.array) parts.push(`list[${pyType(s.array, uses)}]`)
  if (!parts.length && !s.null) {
    uses.add('Any')
    return 'Any'
  }
  if (s.null) parts.push('None')
  return parts.join(' | ')
}

function emitPython(m: Model, o: TypegenOptions): string {
  const uses = new Set<string>()
  const pydantic = o.pyStyle === 'pydantic'
  let aliases = false
  const blocks: string[] = []
  for (const d of postOrder(m)) {
    const used = new Set<string>()
    let classAliases = false
    const required: string[] = []
    const optional: string[] = []
    for (const [k, f] of d.fields) {
      let name = snakeCase(k)
      if (PY_KEYWORDS.has(name)) name = `${name}_`
      for (let i = 2; used.has(name); i++) name = `${snakeCase(k)}_${i}`
      used.add(name)
      const opt = isOptional(d, f)
      let type = pyType(f.shape, uses)
      if (opt && !f.shape.null) type = `${type} | None`
      const renamed = name !== k
      let line: string
      if (pydantic) {
        if (renamed) aliases = classAliases = true
        line = renamed ? `    ${name}: ${type} = Field(${opt ? 'default=None, ' : ''}alias=${JSON.stringify(k)})` : `    ${name}: ${type}${opt ? ' = None' : ''}`
      } else {
        line = `    ${name}: ${type}${opt ? ' = None' : ''}${renamed ? `  # JSON key: ${JSON.stringify(k)}` : ''}`
      }
      ;(opt ? optional : required).push(line)
    }
    const body = [...required, ...optional]
    if (pydantic) {
      const cfg = classAliases ? ['    model_config = ConfigDict(populate_by_name=True)', ''] : []
      blocks.push(`class ${d.name}(BaseModel):\n${[...cfg, ...body].join('\n') || '    pass'}`)
    } else {
      blocks.push(`@dataclass\nclass ${d.name}:\n${body.join('\n') || '    pass'}`)
    }
  }
  if (!m.root.object || kinds(m.root).length > 1 || m.root.null) blocks.push(`${m.rootName} = ${pyType(m.root, uses)}`)
  const head = ['from __future__ import annotations', '']
  if (uses.has('Any')) head.push('from typing import Any')
  if (pydantic) head.push(`from pydantic import BaseModel${aliases ? ', ConfigDict, Field' : ''}`)
  else head.push('from dataclasses import dataclass')
  return `${head.join('\n')}\n\n\n${blocks.join('\n\n\n')}\n`
}

const RUST_KEYWORDS = new Set(['as', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while', 'async', 'await', 'dyn', 'abstract', 'become', 'box', 'do', 'final', 'macro', 'override', 'priv', 'typeof', 'unsized', 'virtual', 'yield', 'try'])

function rustType(s: Shape): string {
  const k = kinds(s)
  if (k.length !== 1) return k.length === 0 && s.null ? 'Option<serde_json::Value>' : 'serde_json::Value'
  let t: string
  switch (k[0]) {
    case 'string':
      t = 'String'
      break
    case 'number':
      t = s.number!.integer ? 'i64' : 'f64'
      break
    case 'boolean':
      t = 'bool'
      break
    case 'array':
      t = `Vec<${rustType(s.array!)}>`
      break
    case 'object':
      t = s.object!.name!
      break
  }
  return s.null ? `Option<${t}>` : t
}

function emitRust(m: Model): string {
  const blocks = ['use serde::{Deserialize, Serialize};']
  if (!m.root.object || kinds(m.root).length > 1 || m.root.null) blocks.push(`pub type ${m.rootName} = ${rustType(m.root)};`)
  for (const d of m.decls) {
    const used = new Set<string>()
    const lines: string[] = []
    for (const [k, f] of d.fields) {
      let name = snakeCase(k)
      for (let i = 2; used.has(name); i++) name = `${snakeCase(k)}_${i}`
      used.add(name)
      let ident = name
      if (RUST_KEYWORDS.has(name)) ident = ['self', 'Self', 'super', 'crate'].includes(name) ? `${name}_` : `r#${name}`
      let type = rustType(f.shape)
      const opt = isOptional(d, f)
      if (opt && !type.startsWith('Option<')) type = `Option<${type}>`
      const attrs: string[] = []
      if (ident.replace(/^r#/, '') !== k) attrs.push(`rename = ${JSON.stringify(k)}`)
      if (opt) attrs.push('default', 'skip_serializing_if = "Option::is_none"')
      if (attrs.length) lines.push(`    #[serde(${attrs.join(', ')})]`)
      lines.push(`    pub ${ident}: ${type},`)
    }
    blocks.push(`#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]\npub struct ${d.name} {\n${lines.join('\n')}${lines.length ? '\n' : ''}}`)
  }
  return blocks.join('\n\n') + '\n'
}

/** Generate code for `value` in the chosen language. */
export function generateTypes(value: unknown, opts: TypegenOptions): string {
  const m = buildModel(value, opts.rootName)
  switch (opts.lang) {
    case 'typescript':
      return emitTypescript(m, opts)
    case 'zod':
      return emitZod(m, opts)
    case 'jsonschema':
      return emitJsonSchema(m)
    case 'go':
      return emitGo(m)
    case 'python':
      return emitPython(m, opts)
    case 'rust':
      return emitRust(m)
  }
}

export const LANG_META: Record<Lang, { label: string; editor: 'typescript' | 'json' | 'text'; file: string }> = {
  typescript: { label: 'TypeScript', editor: 'typescript', file: 'types.ts' },
  zod: { label: 'Zod', editor: 'typescript', file: 'schema.ts' },
  jsonschema: { label: 'JSON Schema', editor: 'json', file: 'schema.json' },
  go: { label: 'Go', editor: 'text', file: 'types.go' },
  python: { label: 'Python', editor: 'text', file: 'models.py' },
  rust: { label: 'Rust', editor: 'text', file: 'types.rs' },
}
