/** Percent-encoding and URL parsing helpers. */

export type UrlMode = 'component' | 'uri' | 'form'

export class UrlCodecError extends Error {
  /** Index of the bad sequence within the processed string. */
  readonly index: number
  readonly length: number
  /** 1-based line when processing line by line. */
  line?: number
  constructor(message: string, index: number, length: number) {
    super(message)
    this.index = index
    this.length = length
  }
}

function firstLoneSurrogate(s: string): number {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = s.charCodeAt(i + 1)
      if (n >= 0xdc00 && n <= 0xdfff) {
        i++
        continue
      }
      return i
    }
    if (c >= 0xdc00 && c <= 0xdfff) return i
  }
  return -1
}

export function urlEncode(text: string, mode: UrlMode): string {
  const bad = firstLoneSurrogate(text)
  if (bad >= 0) throw new UrlCodecError(`Unpaired surrogate (U+${text.charCodeAt(bad).toString(16).toUpperCase()}) at position ${bad + 1} can't be encoded as UTF-8.`, bad, 1)
  if (mode === 'uri') return encodeURI(text)
  const enc = encodeURIComponent(text)
  if (mode === 'component') return enc
  // application/x-www-form-urlencoded (WHATWG): only *-._ and alphanumerics stay; space → +
  return enc.replace(/[!'()~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g, '+')
}

/** Characters decodeURI leaves encoded because they are URI delimiters. */
const URI_RESERVED = new Set(';/?:@&=+$,#'.split(''))

/**
 * Decode percent-escapes. Unlike decodeURIComponent, errors say exactly which
 * sequence is broken and where.
 */
export function urlDecode(text: string, mode: UrlMode): string {
  const input = mode === 'form' ? text.replace(/\+/g, ' ') : text
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let out = ''
  let i = 0
  while (i < input.length) {
    const pct = input.indexOf('%', i)
    if (pct < 0) {
      out += input.slice(i)
      break
    }
    out += input.slice(i, pct)
    // Gather a run of %XX escapes.
    const start = pct
    const bytes: number[] = []
    const raw: string[] = []
    let j = pct
    while (j < input.length && input[j] === '%') {
      const hex = input.slice(j + 1, j + 3)
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
        const shown = input.slice(j, j + 3)
        throw new UrlCodecError(`Malformed escape "${shown}" at position ${j + 1}: "%" must be followed by two hex digits (use %25 for a literal percent sign).`, j, Math.max(1, shown.length))
      }
      bytes.push(parseInt(hex, 16))
      raw.push(input.slice(j, j + 3))
      j += 3
    }
    // Decode the run, splitting into UTF-8 sequences so errors can point precisely.
    let k = 0
    while (k < bytes.length) {
      const b = bytes[k]
      const len = b < 0x80 ? 1 : b >= 0xc2 && b <= 0xdf ? 2 : b >= 0xe0 && b <= 0xef ? 3 : b >= 0xf0 && b <= 0xf4 ? 4 : 0
      const seqStart = start + k * 3
      if (len === 0) {
        throw new UrlCodecError(`Invalid UTF-8 at position ${seqStart + 1}: "${raw[k]}" can't start a character.`, seqStart, 3)
      }
      if (k + len > bytes.length) {
        const shown = raw.slice(k).join('')
        throw new UrlCodecError(`Incomplete UTF-8 sequence "${shown}" at position ${seqStart + 1}: expected ${len} bytes, found ${bytes.length - k}.`, seqStart, shown.length)
      }
      let ch: string
      try {
        ch = decoder.decode(Uint8Array.from(bytes.slice(k, k + len)))
      } catch {
        const shown = raw.slice(k, k + len).join('')
        throw new UrlCodecError(`Invalid UTF-8 sequence "${shown}" at position ${seqStart + 1}.`, seqStart, shown.length)
      }
      out += mode === 'uri' && len === 1 && URI_RESERVED.has(ch) ? raw[k] : ch
      k += len
    }
    i = j
  }
  return out
}

/** Apply fn to every line (keeping line endings), tagging errors with the line number. */
export function processLines(text: string, fn: (line: string) => string): string {
  const lines = text.split(/(\r?\n)/)
  let lineNo = 0
  return lines
    .map((part, idx) => {
      if (idx % 2 === 1) return part
      lineNo++
      try {
        return fn(part)
      } catch (e) {
        if (e instanceof UrlCodecError) {
          e.line = lineNo
          e.message = `Line ${lineNo}: ${e.message}`
        }
        throw e
      }
    })
    .join('')
}

// ---------------------------------------------------------------- URL parser

export const DEFAULT_PORTS: Record<string, string> = { 'http:': '80', 'https:': '443', 'ws:': '80', 'wss:': '443', 'ftp:': '21' }

export interface QueryParam {
  key: string
  value: string
}

export interface ParsedUrl {
  href: string
  protocol: string
  username: string
  password: string
  host: string
  hostname: string
  port: string
  defaultPort: string | null
  pathname: string
  segments: string[]
  search: string
  hash: string
  origin: string
  params: QueryParam[]
}

export type ParseUrlResult = { ok: true; url: ParsedUrl } | { ok: false; error: string; suggestion?: string }

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** Decode a query string into ordered key/value pairs (duplicates kept). */
export function parseQuery(search: string): QueryParam[] {
  const q = search.startsWith('?') ? search.slice(1) : search
  if (!q) return []
  return q
    .split('&')
    .filter((p) => p !== '')
    .map((pair) => {
      const eq = pair.indexOf('=')
      const k = eq < 0 ? pair : pair.slice(0, eq)
      const v = eq < 0 ? '' : pair.slice(eq + 1)
      return { key: safeDecode(k.replace(/\+/g, ' ')), value: safeDecode(v.replace(/\+/g, ' ')) }
    })
}

// encodeURIComponent, but keep characters that are legal and readable inside a query.
const encodeQueryPart = (s: string) =>
  encodeURIComponent(s).replace(/%(3A|2F|40|2C|3F|21|24|27|28|29|2A|3B)/gi, (m) => String.fromCharCode(parseInt(m.slice(1), 16)))

export function buildQuery(params: QueryParam[]): string {
  return params.map((p) => `${encodeQueryPart(p.key)}=${encodeQueryPart(p.value)}`).join('&')
}

export function parseUrl(input: string): ParseUrlResult {
  const s = input.trim()
  if (!s) return { ok: false, error: 'Enter a URL to parse.' }
  let u: URL
  try {
    u = new URL(s)
  } catch {
    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(s)
    if (!hasScheme || /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]|$)/i.test(s)) {
      const candidate = (s.startsWith('//') ? 'https:' : 'https://') + s
      try {
        new URL(candidate)
        return { ok: false, error: 'This is not an absolute URL — it has no scheme (like https://).', suggestion: candidate }
      } catch {
        // fall through
      }
    }
    if (/\s/.test(s)) return { ok: false, error: 'Invalid URL: it contains spaces. Percent-encode them as %20 or remove them.' }
    const port = /:(\d+)/.exec(s)
    if (port && Number(port[1]) > 65535) return { ok: false, error: `Invalid URL: port ${port[1]} is out of range (0–65535).` }
    return { ok: false, error: 'Invalid URL. Check the scheme (https://), the host name and any special characters.' }
  }
  const segments = u.pathname.split('/').filter(Boolean).map(safeDecode)
  return {
    ok: true,
    url: {
      href: u.href,
      protocol: u.protocol,
      username: safeDecode(u.username),
      password: safeDecode(u.password),
      host: u.host,
      hostname: u.hostname,
      port: u.port,
      defaultPort: DEFAULT_PORTS[u.protocol] ?? null,
      pathname: u.pathname,
      segments,
      search: u.search,
      hash: u.hash,
      origin: u.origin === 'null' ? '' : u.origin,
      params: parseQuery(u.search),
    },
  }
}

/** Rebuild `href` with a new set of query params, preserving everything else. */
export function withParams(href: string, params: QueryParam[]): string {
  const u = new URL(href)
  const hash = u.hash
  const qs = buildQuery(params)
  u.search = ''
  u.hash = ''
  return u.href + (qs ? `?${qs}` : '') + hash
}

const TRACKING_EXACT = new Set([
  'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'yclid', 'twclid', 'ttclid', 'igshid', 'li_fat_id',
  'mc_cid', 'mc_eid', '_ga', '_gl', '_hsenc', '_hsmi', 'mkt_tok', 'oly_anon_id', 'oly_enc_id', 'vero_id', 'vero_conv',
  's_cid', 'ref_src', 'ref_url', 'srsltid', 'si', 'wickedid', 'rb_clickid', 'trk', 'trkCampaign', 'sc_campaign',
])

export const isTrackingParam = (key: string) => {
  const k = key.toLowerCase()
  return k.startsWith('utm_') || k.startsWith('pk_') || k.startsWith('mtm_') || TRACKING_EXACT.has(k) || TRACKING_EXACT.has(key)
}
