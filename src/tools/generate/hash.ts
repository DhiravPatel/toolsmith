/** Hashing helpers: MD5 via js-md5 (streamable), SHA family + HMAC via Web Crypto. */
import { md5 } from 'js-md5'

export type HashAlgo = 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'
export const HASH_ALGOS: HashAlgo[] = ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']
export const SHA_ALGOS = HASH_ALGOS.filter((a) => a !== 'MD5') as Exclude<HashAlgo, 'MD5'>[]

export const HASH_BITS: Record<HashAlgo, number> = { MD5: 128, 'SHA-1': 160, 'SHA-256': 256, 'SHA-384': 384, 'SHA-512': 512 }

/** Largest file hashed with Web Crypto (it needs the whole buffer in memory). MD5 streams any size. */
export const MAX_WEBCRYPTO_FILE = 512 * 1024 * 1024
export const CHUNK_SIZE = 4 * 1024 * 1024

export type OutputEncoding = 'hex' | 'HEX' | 'base64'

export function bytesToHex(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += b.toString(16).padStart(2, '0')
  return s
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export function encodeDigest(bytes: Uint8Array, enc: OutputEncoding): string {
  if (enc === 'base64') return bytesToBase64(bytes)
  const hex = bytesToHex(bytes)
  return enc === 'HEX' ? hex.toUpperCase() : hex
}

/** Digest bytes for one algorithm (optionally HMAC with `key`). */
export async function digest(algo: HashAlgo, data: Uint8Array, key?: Uint8Array): Promise<Uint8Array> {
  if (algo === 'MD5') {
    const buf = key ? md5.hmac.arrayBuffer(key, data) : md5.arrayBuffer(data)
    return new Uint8Array(buf)
  }
  if (key) {
    const k = await crypto.subtle.importKey('raw', toBuffer(key.length ? key : new Uint8Array(0)), { name: 'HMAC', hash: algo }, false, ['sign'])
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, toBuffer(data)))
  }
  return new Uint8Array(await crypto.subtle.digest(algo, toBuffer(data)))
}

/** Copy into a plain ArrayBuffer-backed view (Web Crypto rejects SharedArrayBuffer views in TS types). */
function toBuffer(u: Uint8Array): Uint8Array<ArrayBuffer> {
  return u.buffer instanceof ArrayBuffer ? (u as Uint8Array<ArrayBuffer>) : new Uint8Array(u)
}

export async function digestAll(data: Uint8Array, key?: Uint8Array, algos: HashAlgo[] = HASH_ALGOS): Promise<Partial<Record<HashAlgo, Uint8Array>>> {
  const entries = await Promise.all(algos.map(async (a) => [a, await digest(a, data, key)] as const))
  return Object.fromEntries(entries)
}

/** Normalise a pasted digest for comparison: trims, strips spaces/colons and an "algo:" prefix; hex is case-insensitive. */
export function normalizeDigest(s: string): string {
  return s
    .trim()
    .replace(/^(md5|sha-?\d+)[:=\s]+/i, '')
    .replace(/[\s:]/g, '')
}

/** Which computed digests match `expected` (hex compared case-insensitively, Base64 exactly). */
export function findMatches(expected: string, digests: Partial<Record<HashAlgo, Uint8Array>>): HashAlgo[] {
  const want = normalizeDigest(expected)
  if (!want) return []
  const out: HashAlgo[] = []
  for (const algo of HASH_ALGOS) {
    const d = digests[algo]
    if (!d) continue
    if (bytesToHex(d) === want.toLowerCase() || bytesToBase64(d) === want || bytesToBase64(d).replace(/=+$/, '') === want) out.push(algo)
  }
  return out
}

/** Guess the algorithm from a hex digest's length. */
export function guessAlgo(expected: string): HashAlgo | null {
  const want = normalizeDigest(expected)
  if (!/^[0-9a-f]+$/i.test(want)) return null
  return HASH_ALGOS.find((a) => HASH_BITS[a] / 4 === want.length) ?? null
}

export interface FileHashProgress {
  done: number
  total: number
}

/**
 * Hash a file in chunks. MD5 updates incrementally so it works for any size; the SHA
 * algorithms need the whole buffer, so they are skipped above MAX_WEBCRYPTO_FILE.
 */
export async function hashFile(
  file: Blob,
  opts: { key?: Uint8Array; onProgress?: (p: FileHashProgress) => void; signal?: AbortSignal },
): Promise<{ digests: Partial<Record<HashAlgo, Uint8Array>>; skippedSha: boolean }> {
  const { key, onProgress, signal } = opts
  const hasher = key ? md5.hmac.create(key) : md5.create()
  const keepWhole = file.size <= MAX_WEBCRYPTO_FILE
  const whole = keepWhole ? new Uint8Array(file.size) : null
  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
    if (signal?.aborted) throw new DOMException('Hashing cancelled', 'AbortError')
    const chunk = new Uint8Array(await file.slice(offset, offset + CHUNK_SIZE).arrayBuffer())
    hasher.update(chunk)
    whole?.set(chunk, offset)
    onProgress?.({ done: Math.min(file.size, offset + chunk.length), total: file.size })
  }
  const digests: Partial<Record<HashAlgo, Uint8Array>> = { MD5: new Uint8Array(hasher.arrayBuffer()) }
  if (whole) Object.assign(digests, await digestAll(whole, key, SHA_ALGOS))
  onProgress?.({ done: file.size, total: file.size })
  return { digests, skippedSha: !whole }
}

export const utf8 = (s: string) => new TextEncoder().encode(s)

/** Decode a key typed as text, hex or Base64. */
export function parseKey(text: string, format: 'text' | 'hex' | 'base64'): Uint8Array {
  if (format === 'text') return utf8(text)
  if (format === 'hex') {
    const clean = text.replace(/\s|^0x/gi, '')
    if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) throw new Error('The key is not valid hex (use pairs of 0–9, a–f).')
    return new Uint8Array(clean.match(/../g)?.map((h) => parseInt(h, 16)) ?? [])
  }
  try {
    const bin = atob(text.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/'))
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    throw new Error('The key is not valid Base64.')
  }
}
