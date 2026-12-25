/** JSON Schema validation with readable errors. */
import { Ajv, type ErrorObject } from 'ajv'
import { Ajv2020 } from 'ajv/dist/2020'
import { Ajv2019 } from 'ajv/dist/2019'
import addFormatsImport from 'ajv-formats'

// ajv-formats is CommonJS, so the function may arrive wrapped.
const addFormats = ((addFormatsImport as unknown as { default?: typeof addFormatsImport }).default ?? addFormatsImport) as unknown as (a: Ajv) => void

export interface SchemaIssue {
  path: string
  message: string
}

const show = (v: unknown) => {
  const s = JSON.stringify(v)
  return s === undefined ? '' : s.length > 60 ? `${s.slice(0, 57)}…` : s
}
const TYPE: Record<string, string> = { object: 'an object', array: 'a list', integer: 'a whole number', number: 'a number', string: 'text', boolean: 'true or false', null: 'null' }

function describe(e: ErrorObject): string {
  const p = e.params as Record<string, unknown>
  switch (e.keyword) {
    case 'required': return `"${String(p.missingProperty)}" is missing.`
    case 'additionalProperties': case 'unevaluatedProperties': return `"${String(p.additionalProperty ?? p.unevaluatedProperty)}" is not allowed here.`
    case 'type': return `Should be ${[p.type].flat().map((t) => TYPE[String(t)] ?? String(t)).join(' or ')}, but is ${show(e.data)}.`
    case 'enum': return `Should be one of ${(p.allowedValues as unknown[]).map(show).join(', ')}, but is ${show(e.data)}.`
    case 'const': return `Should be ${show(p.allowedValue)}, but is ${show(e.data)}.`
    case 'format': return `${show(e.data)} is not a valid ${String(p.format)}.`
    case 'pattern': return `${show(e.data)} does not match the pattern ${String(p.pattern)}.`
    default: return `${(e.message ?? 'is not valid').replace(/^./, (c) => c.toUpperCase())}${typeof e.data === 'object' ? '' : ` (is ${show(e.data)})`}.`
  }
}

/** /items/0/price → items[0].price */
export function readablePath(pointer: string): string {
  if (!pointer) return '(top level)'
  return pointer.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~')).reduce((a, s) => (/^\d+$/.test(s) ? `${a}[${s}]` : /^[A-Za-z_$][\w$]*$/.test(s) ? (a ? `${a}.${s}` : s) : `${a}["${s}"]`), '')
}

export function validateSchema(schema: unknown, data: unknown): SchemaIssue[] {
  if (typeof schema !== 'boolean' && (typeof schema !== 'object' || schema === null || Array.isArray(schema))) throw new Error('A JSON Schema should be an object.')
  const draft = String((schema as { $schema?: unknown }).$schema ?? '')
  const opts = { allErrors: true, strict: false, verbose: true, logger: false } as const
  const ajv = draft.includes('2019-09') ? new Ajv2019(opts) : /draft-0[4-7]/.test(draft) ? new Ajv(opts) : new Ajv2020(opts)
  addFormats(ajv as unknown as Ajv)
  let input = schema
  // Ajv has no draft-04/06 meta-schema; the keywords people use are the same.
  if (/draft-0[46]/.test(draft)) {
    const { $schema: _drop, id: _id, ...rest } = schema as Record<string, unknown>
    input = rest
  }
  const validate = ajv.compile(input as object)
  if (validate(data)) return []
  const seen = new Set<string>()
  return (validate.errors ?? []).flatMap((e) => {
    const issue = { path: readablePath(e.instancePath), message: describe(e) }
    const k = issue.path + issue.message
    return seen.has(k) ? [] : (seen.add(k), [issue])
  })
}
