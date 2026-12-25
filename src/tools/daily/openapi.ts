/** Read an OpenAPI 3 or Swagger 2 file. Pure. */
import { parse as parseYaml } from 'yaml'
import { shellQuote } from '@/lib/shell'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Obj => (isObj(v) ? v : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v))

export interface Param {
  name: string
  where: string
  required: boolean
  type: string
  about: string
  example: unknown
}
export interface Endpoint {
  id: string
  method: string
  path: string
  summary: string
  about: string
  group: string
  deprecated: boolean
  params: Param[]
  body: { type: string; example: unknown; fields: SchemaField[]; required: boolean } | null
  responses: { status: string; about: string; example: unknown; fields: SchemaField[] }[]
  auth: string[]
}
export interface SchemaField {
  name: string
  type: string
  required: boolean
  about: string
  depth: number
}
export interface Api {
  title: string
  version: string
  about: string
  server: string
  endpoints: Endpoint[]
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']

export function readApi(text: string): Api {
  let root: unknown
  try {
    root = /^\s*\{/.test(text) ? JSON.parse(text) : parseYaml(text)
  } catch (e) {
    throw new Error(`This file could not be read. ${e instanceof Error ? e.message.split('\n')[0] : ''}`, { cause: e })
  }
  const doc = obj(root)
  if (!doc.openapi && !doc.swagger) throw new Error('This is not an OpenAPI file. It should start with “openapi: 3…” or “swagger: 2.0”.')
  const follow = (v: unknown, hops = 0): Obj => {
    const o = obj(v)
    if (typeof o.$ref !== 'string' || hops > 20) return o
    if (!o.$ref.startsWith('#/')) return {}
    let at: unknown = doc
    for (const k of o.$ref.slice(2).split('/')) at = obj(at)[decodeURIComponent(k).replace(/~1/g, '/').replace(/~0/g, '~')]
    return follow(at, hops + 1)
  }
  const refName = (v: unknown) => str(obj(v).$ref).split('/').pop()!
  /** Combine allOf into one object, and take the first choice of oneOf or anyOf. */
  const flat = (v: unknown, depth = 0): Obj => {
    const s = follow(v)
    if (depth > 8) return s
    if (Array.isArray(s.allOf)) {
      const all = [...s.allOf.map((x) => flat(x, depth + 1)), { ...s, allOf: undefined }]
      return Object.assign({}, ...all, { properties: Object.assign({}, ...all.map((x) => obj(x.properties))), required: all.flatMap((x) => arr(x.required)) }) as Obj
    }
    const pick = arr(s.oneOf)[0] ?? arr(s.anyOf).find((x) => obj(x).type !== 'null')
    return pick ? { ...flat(pick, depth + 1), description: s.description ?? obj(pick).description } : s
  }
  const typeName = (v: unknown, depth = 0): string => {
    if (depth > 4) return 'object'
    const raw = obj(v)
    const s = flat(v)
    const choice = arr(raw.oneOf ?? raw.anyOf)
    if (choice.length > 1) return choice.map((x) => typeName(x, depth + 1)).join(' or ')
    if (Array.isArray(s.enum)) return s.enum.map((x) => JSON.stringify(x)).join(' | ')
    const t = Array.isArray(s.type) ? s.type.filter((x) => x !== 'null').map(str).join(' or ') : str(s.type)
    if (t === 'array') return `${typeName(s.items, depth + 1)}[]`
    if (raw.$ref && (t === 'object' || !t)) return refName(raw)
    return (t || (s.properties ? 'object' : 'any')) + (s.format ? ` (${str(s.format)})` : '')
  }
  /** `write` leaves out fields only the server sets; otherwise fields it never returns. */
  const example = (v: unknown, write: boolean, seen: string[] = []): unknown => {
    const ref = str(obj(v).$ref)
    // A schema that contains itself stops here instead of going on for ever.
    if ((ref && seen.includes(ref)) || seen.length > 12) return null
    const path = ref ? [...seen, ref] : [...seen, '']
    const s = flat(v)
    if (s.example !== undefined) return s.example
    if (arr(s.examples).length) return arr(s.examples)[0]
    if (s.default !== undefined) return s.default
    if (s.const !== undefined) return s.const
    if (arr(s.enum).length) return arr(s.enum)[0]
    const t = Array.isArray(s.type) ? s.type.find((x) => x !== 'null') : s.type
    if (t === 'object' || s.properties) return Object.fromEntries(Object.entries(obj(s.properties)).filter(([, p]) => !flat(p)[write ? 'readOnly' : 'writeOnly']).map(([k, p]) => [k, example(p, write, path)]))
    switch (t) {
      case 'array': {
        const x = example(s.items, write, path)
        return x === null ? [] : [x]
      }
      case 'integer':
      case 'number': return typeof s.minimum === 'number' ? s.minimum : t === 'integer' ? 1 : 1.5
      case 'boolean': return true
      case 'string': return ({ date: '2026-01-31', 'date-time': '2026-01-31T09:30:00Z', email: 'ada@example.com', uuid: '018f3c1e-7b2a-7c44-9d1e-2f6a8b0c4d5e', uri: 'https://example.com', url: 'https://example.com', password: 'password' } as Record<string, string>)[str(s.format)] ?? 'text'
      default: return null
    }
  }
  const fields = (v: unknown, depth = 0, seen: string[] = []): SchemaField[] => {
    const ref = str(obj(v).$ref)
    if (depth > 3 || (ref && seen.includes(ref))) return []
    let s = flat(v)
    if (s.type === 'array') return fields(s.items, depth, ref ? [...seen, ref] : seen)
    s = flat(s)
    const need = arr(s.required)
    return Object.entries(obj(s.properties)).flatMap(([name, p]) => [{ name, type: typeName(p), required: need.includes(name), about: str(flat(p).description), depth }, ...fields(p, depth + 1, ref ? [...seen, ref] : seen)])
  }

  const swagger = Boolean(doc.swagger)
  const server = swagger ? (doc.host ? `${str(arr(doc.schemes)[0]) || 'https'}://${str(doc.host)}${str(doc.basePath)}` : str(doc.basePath)) : str(obj(arr(doc.servers)[0]).url).replace(/\{(\w+)\}/g, (all, k: string) => str(obj(obj(obj(arr(doc.servers)[0]).variables)[k]).default) || all)
  const schemes = obj(swagger ? doc.securityDefinitions : obj(doc.components).securitySchemes)
  const endpoints: Endpoint[] = []
  for (const [path, rawItem] of Object.entries(obj(doc.paths))) {
    const item = follow(rawItem)
    for (const method of METHODS) {
      if (!isObj(item[method])) continue
      const op = obj(item[method])
      // An operation's own parameter replaces the one shared by the path.
      const merged = new Map<string, Obj>()
      for (const p of [...arr(item.parameters), ...arr(op.parameters)].map((x) => follow(x))) merged.set(`${str(p.in)}:${str(p.name)}`, p)
      const params = [...merged.values()]
      const bodyParam = params.find((p) => p.in === 'body')
      const content = obj(follow(op.requestBody).content)
      const media = Object.keys(content).find((k) => /json/.test(k)) ?? Object.keys(content)[0]
      const form = params.filter((p) => p.in === 'formData')
      const mediaExample = (m: Obj) => m.example ?? obj(Object.values(obj(m.examples)).map((x) => follow(x))[0]).value
      const bodySchema = media ? obj(content[media]).schema : bodyParam?.schema
      const body = media || bodyParam
        ? { type: media ?? 'application/json', example: (media && mediaExample(obj(content[media]))) ?? example(bodySchema, true), fields: fields(bodySchema), required: Boolean(media ? follow(op.requestBody).required : bodyParam?.required) }
        : form.length ? { type: 'application/x-www-form-urlencoded', example: Object.fromEntries(form.map((p) => [str(p.name), example(p, true)])), fields: form.map((p) => ({ name: str(p.name), type: typeName(p), required: Boolean(p.required), about: str(p.description), depth: 0 })), required: true } : null
      endpoints.push({
        id: `${method} ${path}`, method: method.toUpperCase(), path, summary: str(op.summary), about: str(op.description), group: str(arr(op.tags)[0]) || 'Other', deprecated: Boolean(op.deprecated), body,
        params: params.filter((p) => ['path', 'query', 'header', 'cookie'].includes(str(p.in))).map((p) => {
          const schema = p.schema ?? obj(Object.values(obj(p.content))[0]).schema ?? p
          return { name: str(p.name), where: str(p.in), required: Boolean(p.required) || p.in === 'path', type: typeName(schema), about: str(p.description), example: p.example ?? example(schema, true) }
        }),
        responses: Object.entries(obj(op.responses)).map(([status, r]) => {
          const x = follow(r)
          const c = obj(x.content)
          const m = Object.keys(c).find((k) => /json/.test(k)) ?? Object.keys(c)[0]
          const schema = m ? obj(c[m]).schema : x.schema
          return { status, about: str(x.description), example: (m && mediaExample(obj(c[m]))) ?? (schema ? example(schema, false) : undefined), fields: fields(schema) }
        }),
        auth: [...new Set(arr(op.security ?? doc.security).flatMap((x) => Object.keys(obj(x))))].map((n) => {
          const d = follow(schemes[n])
          const type = str(d.type)
          return type === 'http' ? (/basic/i.test(str(d.scheme)) ? 'basic' : 'bearer') : type === 'basic' ? 'basic' : type === 'apiKey' ? `${str(d.in)}:${str(d.name)}` : 'bearer'
        }),
      })
    }
  }
  if (!endpoints.length) throw new Error('This API file has no endpoints in it.')
  const info = obj(doc.info)
  return { title: str(info.title) || 'API', version: str(info.version), about: str(info.description), server, endpoints }
}

export function endpointCurl(e: Endpoint, server: string): string {
  const base = /^https?:/.test(server) ? server.replace(/\/$/, '') : `https://api.example.com${server.replace(/\/$/, '')}`
  const val = (p: Param) => (p.example === null || p.example === undefined || typeof p.example === 'object' ? (Array.isArray(p.example) ? p.example.join(',') : 'value') : String(p.example))
  const path = e.path.replace(/\{([^}]+)\}/g, (_, n: string) => encodeURIComponent(val(e.params.find((p) => p.where === 'path' && p.name === n) ?? ({ example: n } as Param))))
  const query = new URLSearchParams(e.params.filter((p) => p.where === 'query' && p.required).map((p) => [p.name, val(p)]))
  const headers = e.params.filter((p) => p.where === 'header' && p.required).map((p) => `${p.name}: ${val(p)}`)
  let user = ''
  const auth = e.auth[0]
  if (auth === 'bearer') headers.push('Authorization: Bearer YOUR_TOKEN')
  else if (auth === 'basic') user = '-u USER:PASSWORD'
  else if (auth?.startsWith('header:')) headers.push(`${auth.slice(7)}: YOUR_KEY`)
  else if (auth?.startsWith('query:')) query.set(auth.slice(6), 'YOUR_KEY')
  const qs = query.toString()
  const lines = [`curl ${e.method === 'GET' ? '' : `-X ${e.method} `}${shellQuote(`${base}${path}${qs ? `?${qs}` : ''}`)}`]
  if (user) lines.push(user)
  if (e.body && !/multipart/.test(e.body.type)) headers.push(`Content-Type: ${e.body.type}`)
  for (const h of headers) lines.push(`-H ${shellQuote(h)}`)
  if (e.body) {
    if (/json/.test(e.body.type)) lines.push(`-d ${shellQuote(JSON.stringify(e.body.example, null, 2))}`)
    else if (/multipart/.test(e.body.type)) for (const [k, v] of Object.entries(obj(e.body.example))) lines.push(`-F ${shellQuote(`${k}=${isObj(v) ? JSON.stringify(v) : str(v)}`)}`)
    else if (isObj(e.body.example)) lines.push(`-d ${shellQuote(new URLSearchParams(Object.entries(e.body.example).map(([k, v]) => [k, str(v)])).toString())}`)
  }
  return lines.join(' \\\n  ')
}
