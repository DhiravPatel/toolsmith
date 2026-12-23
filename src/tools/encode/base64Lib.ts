/** Base64 / data-URL helpers. Pure and DOM-free so they run in tests. */

const STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const URL_SAFE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

const DECODE = (() => {
  const table = new Int16Array(128).fill(-1)
  for (let i = 0; i < 64; i++) table[STD.charCodeAt(i)] = i
  table['-'.charCodeAt(0)] = 62
  table['_'.charCodeAt(0)] = 63
  return table
})()

export const utf8Encode = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)

/** Strict UTF-8 decode; returns null when the bytes are not valid UTF-8. */
export function utf8DecodeStrict(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return null
  }
}

export interface EncodeOptions {
  urlSafe?: boolean
  /** Insert a line break every 76 characters (MIME). */
  wrap?: boolean
}

export function bytesToBase64(bytes: Uint8Array, opts: EncodeOptions = {}): string {
  const alphabet = opts.urlSafe ? URL_SAFE : STD
  const parts: string[] = []
  const CHUNK = 3 * 4096
  for (let start = 0; start < bytes.length; start += CHUNK) {
    const end = Math.min(start + CHUNK, bytes.length)
    let out = ''
    let i = start
    for (; i + 2 < end; i += 3) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]
      out += alphabet[n >> 18] + alphabet[(n >> 12) & 63] + alphabet[(n >> 6) & 63] + alphabet[n & 63]
    }
    const rest = end - i
    if (rest === 1) {
      const n = bytes[i] << 16
      out += alphabet[n >> 18] + alphabet[(n >> 12) & 63] + (opts.urlSafe ? '' : '==')
    } else if (rest === 2) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8)
      out += alphabet[n >> 18] + alphabet[(n >> 12) & 63] + alphabet[(n >> 6) & 63] + (opts.urlSafe ? '' : '=')
    }
    parts.push(out)
  }
  const joined = parts.join('')
  return opts.wrap ? wrapLines(joined, 76) : joined
}

export function wrapLines(text: string, width: number): string {
  if (text.length <= width) return text
  const lines: string[] = []
  for (let i = 0; i < text.length; i += width) lines.push(text.slice(i, i + width))
  return lines.join('\n')
}

export const encodeText = (text: string, opts: EncodeOptions = {}) => bytesToBase64(utf8Encode(text), opts)

export type Variant = 'standard' | 'url-safe'

export type DecodeResult =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; variant: Variant; missingPadding: boolean; hadWhitespace: boolean }
  | { ok: false; error: string; index?: number }

const isSpace = (c: number) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 11

/**
 * Decode Base64 with auto-detection: standard or URL-safe alphabet,
 * optional padding, and whitespace/newlines anywhere ignored.
 */
export function base64ToBytes(input: string): DecodeResult {
  let hasStd = false
  let hasUrl = false
  let hadWhitespace = false
  let padding = 0
  const values: number[] = []
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    if (isSpace(c)) {
      hadWhitespace = true
      continue
    }
    if (c === 61 /* = */) {
      padding++
      if (padding > 2) return { ok: false, error: `Too much padding: unexpected "=" at position ${i + 1}.`, index: i }
      continue
    }
    const v = c < 128 ? DECODE[c] : -1
    if (v < 0) {
      const ch = String.fromCodePoint(input.codePointAt(i) ?? c)
      return { ok: false, error: `Invalid character "${ch}" at position ${i + 1}. Base64 only uses A–Z, a–z, 0–9, + / (or - _ for URL-safe) and = padding.`, index: i }
    }
    if (padding > 0) return { ok: false, error: `Padding "=" can only appear at the end (found data after it at position ${i + 1}).`, index: i }
    if (c === 43 || c === 47) hasStd = true
    else if (c === 45 || c === 95) hasUrl = true
    values.push(v)
  }
  if (hasStd && hasUrl) return { ok: false, error: 'Mixed alphabets: the input contains both "+ /" (standard) and "- _" (URL-safe) characters.' }
  const n = values.length
  if (n % 4 === 1) return { ok: false, error: `Invalid length: ${n} Base64 characters can't encode whole bytes (one character too many or too few).` }
  if (padding > 0 && (n + padding) % 4 !== 0) return { ok: false, error: `Incorrect padding: ${n} characters followed by ${padding} "=".` }

  const outLen = Math.floor((n * 3) / 4)
  const bytes = new Uint8Array(outLen)
  let o = 0
  let i = 0
  for (; i + 3 < n; i += 4) {
    const v = (values[i] << 18) | (values[i + 1] << 12) | (values[i + 2] << 6) | values[i + 3]
    bytes[o++] = v >> 16
    bytes[o++] = (v >> 8) & 255
    bytes[o++] = v & 255
  }
  const rest = n - i
  if (rest === 2) {
    bytes[o++] = ((values[i] << 18) | (values[i + 1] << 12)) >> 16
  } else if (rest === 3) {
    const v = (values[i] << 18) | (values[i + 1] << 12) | (values[i + 2] << 6)
    bytes[o++] = v >> 16
    bytes[o++] = (v >> 8) & 255
  }
  return { ok: true, bytes, variant: hasUrl ? 'url-safe' : 'standard', missingPadding: n % 4 !== 0 && padding === 0, hadWhitespace }
}

export type TextDecodeResult =
  | { ok: true; text: string; bytes: Uint8Array<ArrayBuffer>; variant: Variant; missingPadding: boolean }
  | { ok: false; error: string; index?: number; binary?: Uint8Array<ArrayBuffer> }

/** Decode Base64 to UTF-8 text. Binary (non-UTF-8) payloads are returned as `binary`. */
export function decodeText(input: string): TextDecodeResult {
  const r = base64ToBytes(input)
  if (!r.ok) return r
  const text = utf8DecodeStrict(r.bytes)
  if (text === null) return { ok: false, error: 'The decoded bytes are not valid UTF-8 text — this looks like binary data.', binary: r.bytes }
  return { ok: true, text, bytes: r.bytes, variant: r.variant, missingPadding: r.missingPadding }
}

export interface MimeInfo {
  mime: string
  ext: string
  label: string
}

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => b.length >= offset + sig.length && sig.every((x, i) => b[offset + i] === x)
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0))

/** Detect common file types from their leading "magic" bytes. */
export function detectMime(bytes: Uint8Array): MimeInfo | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', ext: 'png', label: 'PNG image' }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg', label: 'JPEG image' }
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a'))) return { mime: 'image/gif', ext: 'gif', label: 'GIF image' }
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return { mime: 'image/webp', ext: 'webp', label: 'WebP image' }
  if (startsWith(bytes, ascii('%PDF-'))) return { mime: 'application/pdf', ext: 'pdf', label: 'PDF document' }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0x50, 0x4b, 0x05, 0x06]) || startsWith(bytes, [0x50, 0x4b, 0x07, 0x08]))
    return { mime: 'application/zip', ext: 'zip', label: 'ZIP archive' }
  if (startsWith(bytes, [0x1f, 0x8b])) return { mime: 'application/gzip', ext: 'gz', label: 'Gzip archive' }
  if (startsWith(bytes, ascii('BM')) && bytes.length > 14) return { mime: 'image/bmp', ext: 'bmp', label: 'BMP image' }
  if (startsWith(bytes, [0x00, 0x00, 0x01, 0x00])) return { mime: 'image/x-icon', ext: 'ico', label: 'ICO icon' }
  return null
}

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/gzip': 'gz',
  'application/json': 'json',
  'application/xml': 'xml',
  'text/plain': 'txt',
  'text/html': 'html',
  'text/css': 'css',
  'text/csv': 'csv',
  'text/javascript': 'js',
  'application/javascript': 'js',
  'font/woff2': 'woff2',
  'font/woff': 'woff',
  'audio/mpeg': 'mp3',
  'video/mp4': 'mp4',
}

export const extensionForMime = (mime: string) => EXT_BY_MIME[mime.toLowerCase()] ?? 'bin'

export interface DataUrl {
  mime: string
  params: string[]
  base64: boolean
  data: string
}

/** Split a data: URL into its parts. Returns null when the input isn't one. */
export function parseDataUrl(input: string): DataUrl | null {
  const s = input.trim()
  if (!/^data:/i.test(s)) return null
  const comma = s.indexOf(',')
  if (comma < 0) return null
  const meta = s.slice(5, comma).split(';').map((x) => x.trim())
  let base64 = false
  if (meta.length && meta[meta.length - 1].toLowerCase() === 'base64') {
    base64 = true
    meta.pop()
  }
  const mime = (meta.shift() || 'text/plain').toLowerCase()
  return { mime, params: meta.filter(Boolean), base64, data: s.slice(comma + 1) }
}

export const toDataUrl = (bytes: Uint8Array, mime: string) => `data:${mime || 'application/octet-stream'};base64,${bytesToBase64(bytes)}`

export type BinaryDecodeResult =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; mime: string; ext: string; label: string; source: 'data-url' | 'magic' | 'text' | 'unknown'; variant?: Variant }
  | { ok: false; error: string }

function percentDecodeBytes(data: string): Uint8Array<ArrayBuffer> {
  const out: number[] = []
  const enc = new TextEncoder()
  for (let i = 0; i < data.length; i++) {
    const c = data[i]
    if (c === '%' && /^[0-9a-f]{2}$/i.test(data.slice(i + 1, i + 3))) {
      out.push(parseInt(data.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      const cp = data.codePointAt(i) ?? 0
      const ch = String.fromCodePoint(cp)
      if (ch.length === 2) i++
      out.push(...enc.encode(ch))
    }
  }
  return Uint8Array.from(out)
}

/** Decode raw Base64 or a data: URL to bytes and work out what the file is. */
export function decodeBinary(input: string): BinaryDecodeResult {
  const data = parseDataUrl(input)
  if (data) {
    let bytes: Uint8Array<ArrayBuffer>
    let variant: Variant | undefined
    if (data.base64) {
      const r = base64ToBytes(data.data)
      if (!r.ok) return { ok: false, error: `Invalid Base64 in data URL: ${r.error}` }
      bytes = r.bytes
      variant = r.variant
    } else {
      bytes = percentDecodeBytes(data.data)
    }
    const sniffed = detectMime(bytes)
    const mime = data.mime || sniffed?.mime || 'application/octet-stream'
    return { ok: true, bytes, mime, ext: extensionForMime(mime) !== 'bin' ? extensionForMime(mime) : (sniffed?.ext ?? 'bin'), label: sniffed?.label ?? mime, source: 'data-url', variant }
  }
  const r = base64ToBytes(input)
  if (!r.ok) return { ok: false, error: r.error }
  if (r.bytes.length === 0) return { ok: false, error: 'The input decodes to zero bytes.' }
  const sniffed = detectMime(r.bytes)
  if (sniffed) return { ok: true, bytes: r.bytes, ...sniffed, source: 'magic', variant: r.variant }
  if (utf8DecodeStrict(r.bytes) !== null) return { ok: true, bytes: r.bytes, mime: 'text/plain', ext: 'txt', label: 'UTF-8 text', source: 'text', variant: r.variant }
  return { ok: true, bytes: r.bytes, mime: 'application/octet-stream', ext: 'bin', label: 'Unknown binary', source: 'unknown', variant: r.variant }
}

/** Space-separated hex of the first bytes, for previews. */
export function hexPreview(bytes: Uint8Array, max = 32): string {
  const parts: string[] = []
  for (let i = 0; i < Math.min(max, bytes.length); i++) parts.push(bytes[i].toString(16).padStart(2, '0'))
  return parts.join(' ') + (bytes.length > max ? ' …' : '')
}
