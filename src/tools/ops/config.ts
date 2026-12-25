/** Convert between JSON, YAML, TOML, .env and .properties. Pure. */
import { parse as parseToml, stringify as tomlStringify, TomlError } from 'smol-toml'
import { jsonToYaml, yamlToJson, unflattenObject } from '../json/convert'
import { parseJson } from '../json/lib'
import { parseEnv, quoteEnv } from './env'
import type { ConfigFormat } from './guessFormat'

export type { ConfigFormat }
export const CONFIG_FORMATS: { value: ConfigFormat; label: string; file: string }[] = [
  { value: 'json', label: 'JSON', file: 'config.json' },
  { value: 'yaml', label: 'YAML', file: 'config.yaml' },
  { value: 'toml', label: 'TOML', file: 'config.toml' },
  { value: 'env', label: '.env', file: '.env' },
  { value: 'properties', label: '.properties', file: 'application.properties' },
]

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Turn dates and big integers from TOML into JSON-friendly values. */
function plain(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'bigint') return v <= BigInt(Number.MAX_SAFE_INTEGER) && v >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(v) : String(v)
  if (Array.isArray(v)) return v.map(plain)
  if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  return v
}

function parseProperties(text: string): Record<string, unknown> {
  const flat: Record<string, unknown> = {}
  const unescape = (s: string) => s.replace(/\\u([\da-f]{4})|\\(.)/gi, (_, u: string, c: string) => (u ? String.fromCharCode(parseInt(u, 16)) : ({ n: '\n', t: '\t', r: '\r', f: '\f' })[c] ?? c))
  for (const raw of text.replace(/\\\r?\n[ \t]*/g, '').split(/\r?\n/)) {
    const line = raw.trimStart()
    if (!line || /^[#!]/.test(line)) continue
    const m = /^((?:\\.|[^\\=:\s])+)\s*[=:\s]?\s*(.*)$/.exec(line)
    if (m) flat[unescape(m[1])] = unescape(m[2])
  }
  // "a=1" together with "a.b=2" cannot be nested, so keep such files flat.
  const keys = Object.keys(flat)
  const clash = keys.some((k) => keys.some((o) => o.startsWith(`${k}.`)))
  return clash ? flat : unflattenObject(flat)
}

function flatten(v: Record<string, unknown>, prefix: string[] = []): [string[], string][] {
  return Object.entries(v).flatMap(([k, x]): [string[], string][] => {
    const path = [...prefix, k]
    if (isObject(x)) return flatten(x, path)
    if (Array.isArray(x)) return [[path, x.every((i) => typeof i !== 'object') ? x.join(',') : JSON.stringify(x)]]
    return [[path, x === null || x === undefined ? '' : String(x)]]
  })
}

export function parseConfig(text: string, from: ConfigFormat): unknown {
  switch (from) {
    case 'json': {
      const r = parseJson(text)
      if (!r.ok) throw new Error(`${r.error.message}${r.error.line ? ` (line ${r.error.line})` : ''}`)
      return r.value
    }
    case 'yaml': {
      const r = yamlToJson(text, { indent: 2, sortKeys: false })
      if (!r.ok) throw new Error(`${r.error.message}${r.error.line ? ` (line ${r.error.line})` : ''}`)
      return JSON.parse(r.text)
    }
    case 'toml':
      try {
        return plain(parseToml(text, { integersAsBigInt: 'asNeeded' }))
      } catch (e) {
        if (e instanceof TomlError) throw new Error(`${e.message.split('\n')[0].replace(/^Invalid TOML document: /, '')} (line ${e.line})`, { cause: e })
        throw e
      }
    case 'env': {
      const { entries, problems } = parseEnv(text)
      if (problems.length) throw new Error(problems[0])
      return Object.fromEntries(entries.map((e) => [e.key, e.value]))
    }
    case 'properties':
      return parseProperties(text)
  }
}

/** TOML has no null, so those keys are left out and counted. */
function dropNulls(v: unknown, count: { n: number }): unknown {
  if (Array.isArray(v)) return v.filter((x) => x !== null || (count.n++, false)).map((x) => dropNulls(x, count))
  if (isObject(v)) return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null || (count.n++, false)).map(([k, x]) => [k, dropNulls(x, count)]))
  return v
}

export function convertConfig(text: string, from: ConfigFormat, to: ConfigFormat): { text: string; notes: string[] } {
  const value = parseConfig(text, from)
  const notes: string[] = []
  if (to === 'json') return { text: `${JSON.stringify(value, null, 2)}\n`, notes }
  if (to === 'yaml') {
    const r = jsonToYaml(JSON.stringify(value), { indent: 2, sortKeys: false })
    if (!r.ok) throw new Error(r.error.message)
    return { text: r.text, notes }
  }
  if (!isObject(value)) throw new Error(`${to === 'toml' ? 'TOML' : `A ${to === 'env' ? '.env' : '.properties'} file`} needs named keys at the top level, not a list or a single value.`)
  if (to === 'toml') {
    const nulls = { n: 0 }
    const clean = dropNulls(value, nulls) as Record<string, unknown>
    if (nulls.n) notes.push(`TOML has no null, so ${nulls.n} empty value${nulls.n > 1 ? 's were' : ' was'} left out.`)
    return { text: tomlStringify(clean), notes }
  }
  const flat = flatten(value)
  if (to === 'env') {
    const seen = new Set<string>()
    const lines = flat.map(([path, v]) => {
      const key = path.join('_').replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/[^A-Za-z\d_]/g, '_').replace(/^(\d)/, '_$1').toUpperCase()
      if (seen.has(key)) notes.push(`${key} appears twice because two keys look the same in a .env file.`)
      seen.add(key)
      return `${key}=${quoteEnv(v)}`
    })
    if (flat.some(([p]) => p.length > 1)) notes.push('Nested keys were joined with an underscore.')
    return { text: `${lines.join('\n')}\n`, notes }
  }
  const escKey = (s: string) => s.replace(/[\\=:\s#!]/g, '\\$&')
  const escVal = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/^ /, '\\ ')
  return { text: `${flat.map(([p, v]) => `${p.map(escKey).join('.')}=${escVal(v)}`).join('\n')}\n`, notes }
}
