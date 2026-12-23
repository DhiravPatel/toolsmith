/** UUID (v4, v7, nil, max), ULID and Nano ID generation and inspection. Pure + unit tested. */
import { randomBytes, randomInt } from './random'

export type IdKind = 'uuid4' | 'uuid7' | 'ulid' | 'nanoid' | 'nil' | 'max'

export const NIL_UUID = '00000000-0000-0000-0000-000000000000'
export const MAX_UUID = 'ffffffff-ffff-ffff-ffff-ffffffffffff'

const HEX: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

export function bytesToUuid(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < 16; i++) {
    if (i === 4 || i === 6 || i === 8 || i === 10) s += '-'
    s += HEX[b[i]]
  }
  return s
}

/** Random UUID version 4 (122 random bits). */
export function uuidV4(): string {
  const b = randomBytes(16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  return bytesToUuid(b)
}

const COUNTER_BITS = 74n // rand_a (12) + rand_b (62)
const COUNTER_MAX = (1n << COUNTER_BITS) - 1n

function randomBigInt(bits: number): bigint {
  const bytes = randomBytes(Math.ceil(bits / 8))
  let v = 0n
  for (const x of bytes) v = (v << 8n) | BigInt(x)
  return v & ((1n << BigInt(bits)) - 1n)
}

/**
 * UUID v7 factory (RFC 9562 §5.7). Layout: 48-bit Unix ms timestamp, 4-bit version,
 * 12-bit rand_a, 2-bit variant, 62-bit rand_b. rand_a‖rand_b form a 74-bit counter that is
 * seeded randomly each new millisecond (top bit clear for headroom) and incremented by a
 * random step within the same millisecond, so IDs from one factory are strictly increasing
 * (RFC 9562 §6.2 method 2), even when the clock stalls or moves backwards.
 */
export function createUuidV7(now: () => number = Date.now): () => string {
  let lastMs = -1
  let counter = 0n
  return () => {
    let ms = Math.floor(now())
    if (ms > lastMs) {
      counter = randomBigInt(73)
    } else {
      ms = lastMs
      counter += 1n + BigInt(randomInt(1 << 16))
      if (counter > COUNTER_MAX) {
        ms = lastMs + 1
        counter = randomBigInt(73)
      }
    }
    lastMs = ms
    return encodeUuidV7(ms, counter)
  }
}

export function encodeUuidV7(ms: number, counter: bigint): string {
  const b = new Uint8Array(16)
  let t = ms
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256
    t = Math.floor(t / 256)
  }
  const randA = Number(counter >> 62n) & 0xfff
  const randB = counter & ((1n << 62n) - 1n)
  b[6] = 0x70 | (randA >> 8)
  b[7] = randA & 0xff
  b[8] = 0x80 | Number((randB >> 56n) & 0x3fn)
  for (let i = 0; i < 7; i++) b[15 - i] = Number((randB >> BigInt(i * 8)) & 0xffn)
  return bytesToUuid(b)
}

// ---------- ULID ----------

export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ULID_MAX_TIME = 2 ** 48 - 1

export function encodeUlidTime(ms: number): string {
  if (!Number.isInteger(ms) || ms < 0 || ms > ULID_MAX_TIME) throw new RangeError('ULID time must be a 48-bit integer')
  let s = ''
  let t = ms
  for (let i = 0; i < 10; i++) {
    s = CROCKFORD[t % 32] + s
    t = Math.floor(t / 32)
  }
  return s
}

/** 80 random bits as sixteen base-32 digits. */
function randomUlidDigits(): number[] {
  return Array.from({ length: 16 }, () => randomInt(32))
}

/** Add one to a base-32 digit array; returns false on overflow. */
function incrementDigits(d: number[]): boolean {
  for (let i = d.length - 1; i >= 0; i--) {
    if (d[i] < 31) {
      d[i]++
      return true
    }
    d[i] = 0
  }
  return false
}

/**
 * ULID factory. With `monotonic`, IDs within the same millisecond increment the random part
 * by one (per the ULID spec), so they sort in generation order.
 */
export function createUlid(monotonic = true, now: () => number = Date.now): () => string {
  let lastMs = -1
  let digits: number[] = []
  return () => {
    let ms = Math.floor(now())
    if (!monotonic || ms > lastMs) {
      digits = randomUlidDigits()
    } else {
      ms = lastMs
      if (!incrementDigits(digits)) {
        ms = lastMs + 1
        digits = randomUlidDigits()
      }
    }
    lastMs = ms
    return encodeUlidTime(ms) + digits.map((x) => CROCKFORD[x]).join('')
  }
}

// ---------- Nano ID ----------

export const NANOID_ALPHABETS = {
  urlsafe: { label: 'URL-safe (A–Z a–z 0–9 _ -)', chars: 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict' },
  alphanumeric: { label: 'Alphanumeric', chars: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz' },
  lowercase: { label: 'Lowercase + digits', chars: '0123456789abcdefghijklmnopqrstuvwxyz' },
  nolookalikes: { label: 'No look-alikes', chars: '346789ABCDEFGHJKLMNPQRTUVWXYabcdefghijkmnpqrtwxyz' },
  hex: { label: 'Hex', chars: '0123456789abcdef' },
  numbers: { label: 'Numbers', chars: '0123456789' },
} as const

export type NanoAlphabet = keyof typeof NANOID_ALPHABETS | 'custom'

/** Nano ID with an unbiased pick per character. Duplicate alphabet characters are removed. */
export function nanoid(length: number, alphabet: string): string {
  const chars = [...new Set(alphabet)]
  if (chars.length < 2) throw new Error('The alphabet needs at least 2 distinct characters.')
  if (chars.length > 256) throw new Error('The alphabet can have at most 256 characters.')
  let s = ''
  for (let i = 0; i < length; i++) s += chars[randomInt(chars.length)]
  return s
}

/** Collision-resistance bits of a Nano ID. */
export const nanoidBits = (length: number, alphabetSize: number) => length * Math.log2(Math.max(alphabetSize, 1))

// ---------- Generation + formatting ----------

export interface GenerateOptions {
  kind: IdKind
  count: number
  monotonic: boolean
  nanoLength: number
  nanoAlphabet: string
}

export function generateIds(o: GenerateOptions, now: () => number = Date.now): string[] {
  const count = Math.max(1, Math.min(1000, Math.floor(o.count) || 1))
  let make: () => string
  switch (o.kind) {
    case 'uuid4':
      make = uuidV4
      break
    case 'uuid7':
      make = createUuidV7(now)
      break
    case 'ulid':
      make = createUlid(o.monotonic, now)
      break
    case 'nanoid':
      make = () => nanoid(o.nanoLength, o.nanoAlphabet)
      break
    case 'nil':
      make = () => NIL_UUID
      break
    case 'max':
      make = () => MAX_UUID
      break
  }
  return Array.from({ length: count }, make)
}

export type Quote = 'none' | 'single' | 'double'
export type Layout = 'lines' | 'json' | 'sql' | 'csv'

export interface FormatOptions {
  uppercase: boolean
  hyphens: boolean
  braces: boolean
  quote: Quote
  layout: Layout
}

const isUuidKind = (k: IdKind) => k === 'uuid4' || k === 'uuid7' || k === 'nil' || k === 'max'

export function formatIds(ids: string[], kind: IdKind, o: FormatOptions): string {
  const items = ids.map((raw) => {
    if (!isUuidKind(kind)) return raw
    let s = o.uppercase ? raw.toUpperCase() : raw
    if (!o.hyphens) s = s.replace(/-/g, '')
    if (o.braces) s = `{${s}}`
    return s
  })
  switch (o.layout) {
    case 'json':
      return JSON.stringify(items, null, 2)
    case 'sql':
      return `(\n${items.map((s) => `  '${s.replace(/'/g, "''")}'`).join(',\n')}\n)`
    case 'csv':
      return items.map((s) => quoteWith(s, o.quote)).join(', ')
    case 'lines':
      return items.map((s) => quoteWith(s, o.quote)).join('\n')
  }
}

function quoteWith(s: string, q: Quote) {
  if (q === 'single') return `'${s}'`
  if (q === 'double') return `"${s}"`
  return s
}

// ---------- Inspector ----------

export interface IdInfo {
  type: 'UUID' | 'ULID'
  canonical: string
  version?: number
  versionName?: string
  variant?: string
  timestamp?: Date
  /** Extra decoded fields (clock sequence, node, random bits…). */
  fields: { label: string; value: string }[]
}

export type InspectResult = { ok: true; info: IdInfo } | { ok: false; error: string }

const VERSION_NAMES: Record<number, string> = {
  1: 'Time-based (Gregorian, MAC)',
  2: 'DCE Security',
  3: 'Name-based (MD5)',
  4: 'Random',
  5: 'Name-based (SHA-1)',
  6: 'Reordered time-based',
  7: 'Unix time-ordered',
  8: 'Custom / vendor-specific',
}

/** 100-ns intervals between 1582-10-15 (Gregorian epoch) and 1970-01-01. */
const GREGORIAN_OFFSET = 0x01b21dd213814000n

function gregorianToDate(ticks: bigint): Date {
  return new Date(Number((ticks - GREGORIAN_OFFSET) / 10_000n))
}

export function uuidVariant(hex32: string): string {
  const n = parseInt(hex32[16], 16)
  if ((n & 0x8) === 0) return 'NCS (reserved, backward compatibility)'
  if ((n & 0xc) === 0x8) return 'RFC 9562 / RFC 4122'
  if ((n & 0xe) === 0xc) return 'Microsoft (reserved)'
  return 'Reserved for future use'
}

export function inspectId(input: string): InspectResult {
  const raw = input.trim().replace(/^["'`]|["'`]$/g, '').replace(/^urn:uuid:/i, '').replace(/^\{|\}$/g, '')
  if (!raw) return { ok: false, error: 'Paste a UUID or ULID to inspect it.' }

  const uuidMatch = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(raw)
  if (uuidMatch) return { ok: true, info: inspectUuid(raw.replace(/-/g, '').toLowerCase()) }

  if (raw.length === 26 && /^[0-9A-HJKMNP-TV-Z]+$/i.test(raw.replace(/[ILO]/gi, '0'))) return inspectUlid(raw)

  const hexOnly = raw.replace(/-/g, '')
  if (/^[0-9a-f]+$/i.test(hexOnly)) return { ok: false, error: `Looks like hex but has ${hexOnly.length} digits — a UUID has exactly 32.` }
  if (raw.length === 26) return { ok: false, error: 'Not a valid ULID: it contains characters outside Crockford base32 (0–9, A–Z without I, L, O, U).' }
  return { ok: false, error: `Not a UUID (32 hex digits, optionally hyphenated as 8-4-4-4-12) or a ULID (26 Crockford base32 characters). Got ${raw.length} characters.` }
}

function inspectUuid(h: string): IdInfo {
  const canonical = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  const fields: IdInfo['fields'] = []
  if (/^0+$/.test(h)) return { type: 'UUID', canonical, versionName: 'Nil UUID', fields: [{ label: 'Note', value: 'All 128 bits are zero (RFC 9562 §5.9).' }] }
  if (/^f+$/.test(h)) return { type: 'UUID', canonical, versionName: 'Max UUID', fields: [{ label: 'Note', value: 'All 128 bits are one (RFC 9562 §5.10).' }] }

  const version = parseInt(h[12], 16)
  const variant = uuidVariant(h)
  const rfc = variant.startsWith('RFC')
  let timestamp: Date | undefined
  if (rfc) {
    if (version === 1) {
      const ticks = (BigInt(`0x${h.slice(13, 16)}`) << 48n) | (BigInt(`0x${h.slice(8, 12)}`) << 32n) | BigInt(`0x${h.slice(0, 8)}`)
      timestamp = gregorianToDate(ticks)
    } else if (version === 6) {
      const ticks = (BigInt(`0x${h.slice(0, 8)}`) << 28n) | (BigInt(`0x${h.slice(8, 12)}`) << 12n) | BigInt(`0x${h.slice(13, 16)}`)
      timestamp = gregorianToDate(ticks)
    } else if (version === 7) {
      timestamp = new Date(parseInt(h.slice(0, 12), 16))
    }
    if (version === 1 || version === 6) {
      fields.push({ label: 'Clock sequence', value: String(parseInt(h.slice(16, 20), 16) & 0x3fff) })
      fields.push({ label: 'Node', value: h.slice(20).match(/../g)!.join(':') })
    }
    if (version === 7) fields.push({ label: 'Random bits', value: `${h.slice(13, 16)}…${h.slice(17)}` })
  }
  return {
    type: 'UUID',
    canonical,
    version: rfc ? version : undefined,
    versionName: rfc ? (VERSION_NAMES[version] ?? 'Unknown version') : undefined,
    variant,
    timestamp: timestamp && !Number.isNaN(timestamp.getTime()) ? timestamp : undefined,
    fields,
  }
}

function inspectUlid(raw: string): InspectResult {
  const norm = raw.toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0')
  if (norm.includes('U')) return { ok: false, error: 'Not a valid ULID: "U" is not part of Crockford base32.' }
  if (norm[0] > '7') return { ok: false, error: 'Not a valid ULID: the first character must be 0–7 (the timestamp would overflow 48 bits).' }
  const ms = decodeUlidTime(norm)
  return {
    ok: true,
    info: {
      type: 'ULID',
      canonical: norm,
      timestamp: new Date(ms),
      fields: [
        { label: 'Timestamp part', value: norm.slice(0, 10) },
        { label: 'Random part', value: norm.slice(10) },
        { label: 'Unix ms', value: String(ms) },
      ],
    },
  }
}

export function decodeUlidTime(ulid: string): number {
  let t = 0
  for (const c of ulid.slice(0, 10).toUpperCase()) {
    const v = CROCKFORD.indexOf(c)
    if (v < 0) throw new Error(`Invalid ULID character "${c}"`)
    t = t * 32 + v
  }
  return t
}
