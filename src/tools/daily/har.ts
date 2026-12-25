/** Read a network capture (HAR) from browser dev tools. Pure. */
import { formatBytes } from '@/lib/format'
import { shellQuote } from '@/lib/shell'

export interface NameValue {
  name: string
  value: string
}
export interface HarRequest {
  index: number
  method: string
  url: string
  host: string
  path: string
  status: number
  statusText: string
  type: string
  /** Bytes sent over the network. */
  size: number
  /** Milliseconds from the first request. */
  start: number
  time: number
  wait: number
  parts: { label: string; ms: number }[]
  requestHeaders: NameValue[]
  responseHeaders: NameValue[]
  requestBody: string
  responseBody: string
  cached: boolean
}
export interface HarSummary {
  requests: HarRequest[]
  /** Length of the whole capture. */
  span: number
  findings: string[]
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {})
const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0)
const pairs = (v: unknown): NameValue[] => (Array.isArray(v) ? v.map((x) => ({ name: String(obj(x).name ?? ''), value: String(obj(x).value ?? '') })) : [])

function kindOf(mime: string, url: string, resource: string): string {
  if (/^(xhr|fetch)$/.test(resource) || /json/.test(mime)) return 'Data'
  if (/html/.test(mime)) return 'Page'
  if (/javascript|ecmascript/.test(mime) || /\.m?js(\?|$)/.test(url)) return 'Script'
  if (/css/.test(mime)) return 'Style'
  if (/^image\//.test(mime)) return 'Image'
  if (/font|woff/.test(mime) || /\.woff2?(\?|$)/.test(url)) return 'Font'
  if (/^(video|audio)\//.test(mime)) return 'Media'
  return 'Other'
}

export function parseHar(text: string): HarSummary {
  let root: unknown
  try {
    root = JSON.parse(text.replace(/^\ufeff/, ''))
  } catch {
    throw new Error('This file is not valid JSON, so it may be cut short. Export it again from your browser.')
  }
  const entries = obj(obj(root).log).entries
  if (!Array.isArray(entries)) throw new Error('This is not a network capture. In your browser’s dev tools, open Network and choose “Save all as HAR”.')
  const starts = entries.map((e) => Date.parse(String(obj(e).startedDateTime))).filter((t) => !Number.isNaN(t))
  const first = starts.reduce((a, b) => Math.min(a, b), Infinity)
  const requests = entries.map((raw, index): HarRequest => {
    const e = obj(raw)
    const req = obj(e.request)
    const res = obj(e.response)
    const content = obj(res.content)
    const t = obj(e.timings)
    const url = String(req.url ?? '')
    let [host, path] = ['', url]
    try {
      const u = new URL(url)
      ;[host, path] = [u.host, u.pathname + u.search]
    } catch {
      // Keep odd addresses as they are.
    }
    const mime = String(content.mimeType ?? '').toLowerCase()
    const sent = num(res._transferSize) || Math.max(0, num(res.bodySize)) + num(res.headersSize)
    let body = String(content.text ?? '')
    if (content.encoding === 'base64') {
      if (/json|text|xml|javascript/.test(mime))
        try {
          body = new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)))
        } catch {
          body = ''
        }
      else body = body ? `(${mime || 'binary'}, ${formatBytes(num(content.size))})` : ''
    }
    // "connect" already includes the time for "ssl".
    const parts = [['Waiting in line', num(t.blocked)], ['Finding the server (DNS)', num(t.dns)], ['Connecting', num(t.connect)], ['Sending', num(t.send)], ['Waiting for the server', num(t.wait)], ['Downloading', num(t.receive)]] as const
    return {
      index, method: String(req.method ?? 'GET'), url, host, path, status: Number(res.status) || 0, statusText: String(res.statusText ?? ''), type: kindOf(mime, url, String(e._resourceType ?? '')), size: sent,
      start: Math.max(0, (Date.parse(String(e.startedDateTime)) || first) - first), time: num(e.time), wait: num(t.wait), parts: parts.filter(([, v]) => v > 0).map(([label, v]) => ({ label, ms: v })),
      requestHeaders: pairs(req.headers), responseHeaders: pairs(res.headers), requestBody: String(obj(req.postData).text ?? ''), responseBody: body,
      cached: Number(res.status) === 304 || res._fromCache !== undefined || /^(memory|disk)$/.test(String(e._fromCache ?? '')),
    }
  })
  const span = requests.reduce((a, r) => Math.max(a, r.start + r.time), 0)
  return { requests, span, findings: findings(requests) }
}

function findings(rs: HarRequest[]): string[] {
  const out: string[] = []
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`
  const failed = rs.filter((r) => r.status >= 400)
  const lost = rs.filter((r) => r.status === 0)
  if (failed.length) out.push(`${n(failed.length, 'request')} failed with an error (${[...new Set(failed.map((r) => r.status))].join(', ')}).`)
  if (lost.length) out.push(`${n(lost.length, 'request')} got no answer. They may have been blocked, cancelled or stopped by CORS.`)
  const slow = rs.filter((r) => r.wait > 1000)
  if (slow.length) out.push(`${n(slow.length, 'request')} waited over a second for the server.`)
  const same = new Map<string, number>()
  for (const r of rs) if (r.method === 'GET' && !r.cached) same.set(r.url, (same.get(r.url) ?? 0) + 1)
  const repeats = [...same].filter(([, k]) => k > 1)
  if (repeats.length) out.push(`${n(repeats.length, 'address', 'addresses')} ${repeats.length === 1 ? 'was' : 'were'} fetched more than once.`)
  const big = rs.filter((r) => r.size > 1_000_000)
  if (big.length) out.push(`${n(big.length, 'response')} ${big.length === 1 ? 'is' : 'are'} larger than 1 MB.`)
  const plain = rs.filter((r) => /Script|Style|Data|Page/.test(r.type) && r.size > 20_000 && r.responseHeaders.length > 0 && !r.responseHeaders.some((h) => h.name.toLowerCase() === 'content-encoding'))
  if (plain.length) out.push(`${n(plain.length, 'text response')} over 20 KB ${plain.length === 1 ? 'was' : 'were'} sent without compression.`)
  return out
}

export function toCurl(r: HarRequest): string {
  const skip = /^(:|host$|content-length$|connection$|accept-encoding$)/i
  const lines = [`curl ${r.method === 'GET' || (r.method === 'POST' && r.requestBody) ? '' : `-X ${r.method} `}${shellQuote(r.url)}`, ...r.requestHeaders.filter((h) => !skip.test(h.name)).map((h) => `-H ${shellQuote(`${h.name}: ${h.value}`)}`)]
  if (r.requestBody) lines.push(`--data-raw ${shellQuote(r.requestBody)}`)
  return lines.join(' \\\n  ')
}

const PRIVATE_HEADER = /^(cookie|set-cookie|authorization|proxy-authorization|x-api-key|x-auth-token|x-csrf-token|x-xsrf-token)$|token|secret|api-?key/i
const PRIVATE_PARAM = /token|secret|password|passwd|api_?key|signature|session|^(key|code|sig|auth)$/i

/** The same capture without logins, bodies or cookies, so it can go in a bug report. */
export function cleanHar(text: string): string {
  const root = JSON.parse(text.replace(/^\ufeff/, '')) as Obj
  const hide = (v: unknown) => {
    if (Array.isArray(v)) for (const h of v) if (PRIVATE_HEADER.test(String(obj(h).name))) obj(h).value = '[removed]'
  }
  const cleanUrl = (u: string) => {
    try {
      const x = new URL(u)
      for (const k of [...x.searchParams.keys()]) if (PRIVATE_PARAM.test(k)) x.searchParams.set(k, 'removed')
      if (x.password) x.password = 'removed'
      // An access token can be in the part after # too.
      if (PRIVATE_PARAM.test(x.hash.replace(/[=&#]/g, '_'))) x.hash = ''
      return x.toString()
    } catch {
      return u
    }
  }
  const log = obj(root.log)
  for (const p of Array.isArray(log.pages) ? log.pages : []) if (typeof obj(p).title === 'string') obj(p).title = cleanUrl(String(obj(p).title))
  for (const raw of log.entries as unknown[]) {
    const e = obj(raw)
    const req = obj(e.request)
    const res = obj(e.response)
    req.url = cleanUrl(String(req.url))
    if (Array.isArray(req.queryString)) for (const q of req.queryString) if (PRIVATE_PARAM.test(String(obj(q).name))) obj(q).value = 'removed'
    for (const side of [req, res]) {
      hide(side.headers)
      if (Array.isArray(side.headers)) for (const h of side.headers) if (/^(referer|location)$/i.test(String(obj(h).name))) obj(h).value = cleanUrl(String(obj(h).value))
      side.cookies = []
    }
    if (typeof res.redirectURL === 'string') res.redirectURL = cleanUrl(res.redirectURL)
    if (req.postData) req.postData = { mimeType: String(obj(req.postData).mimeType ?? ''), text: '[removed]' }
    if (obj(res.content).text !== undefined) {
      delete obj(res.content).encoding
      obj(res.content).text = '[removed]'
    }
    // Chrome adds stack traces and socket messages, which can hold private data.
    for (const k of Object.keys(e)) if (k === '_webSocketMessages' || k === '_initiator') delete e[k]
  }
  return JSON.stringify(root, null, 2)
}
