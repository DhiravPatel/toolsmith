/** Minimal DER reader for X.509 certificates and CSRs. Decodes; it does not verify trust. */
export interface CertInfo {
  type: 'Certificate' | 'Certificate request'
  subject: [string, string][]
  issuer: [string, string][]
  serial: string | null
  notBefore: Date | null
  notAfter: Date | null
  names: string[]
  key: string
  signature: string
  isCa: boolean
  selfIssued: boolean
  usages: string[]
  der: Uint8Array<ArrayBuffer>
}

interface Node {
  tag: number
  body: Uint8Array
  kids: () => Node[]
}

function read(b: Uint8Array, at: number): [Node, number] {
  if (at + 2 > b.length) throw new Error('truncated')
  let len = b[at + 1]
  let p = at + 2
  if (len & 0x80) {
    const n = len & 0x7f
    if (n === 0 || n > 4) throw new Error('bad length')
    len = 0
    for (let i = 0; i < n; i++) len = len * 256 + b[p++]
  }
  if (!(p + len <= b.length)) throw new Error('truncated')
  const body = b.subarray(p, p + len)
  return [{ tag: b[at], body, kids: () => all(body) }, p + len]
}
function all(b: Uint8Array): Node[] {
  const out: Node[] = []
  let at = 0
  while (at < b.length) {
    const [n, next] = read(b, at)
    out.push(n)
    at = next
  }
  return out
}

function oid(b: Uint8Array): string {
  const n: number[] = []
  let v = 0
  for (const x of b) {
    v = v * 128 + (x & 0x7f)
    if (!(x & 0x80)) {
      if (!n.length) {
        const a = Math.min(2, Math.floor(v / 40))
        n.push(a, v - a * 40)
      } else n.push(v)
      v = 0
    }
  }
  return n.join('.')
}

const DN: Record<string, string> = {
  '2.5.4.3': 'Common name', '2.5.4.6': 'Country', '2.5.4.7': 'City', '2.5.4.8': 'State', '2.5.4.10': 'Organisation', '2.5.4.11': 'Unit', '2.5.4.5': 'Serial number', '2.5.4.9': 'Street', '2.5.4.17': 'Postcode',
  '1.2.840.113549.1.9.1': 'Email', '0.9.2342.19200300.100.1.25': 'Domain component', '2.5.4.15': 'Business category',
}
const SIG: Record<string, string> = {
  '1.2.840.113549.1.1.5': 'SHA-1 with RSA (weak)', '1.2.840.113549.1.1.4': 'MD5 with RSA (broken)', '1.2.840.113549.1.1.11': 'SHA-256 with RSA', '1.2.840.113549.1.1.12': 'SHA-384 with RSA', '1.2.840.113549.1.1.13': 'SHA-512 with RSA', '1.2.840.113549.1.1.10': 'RSA-PSS',
  '1.2.840.10045.4.3.2': 'ECDSA with SHA-256', '1.2.840.10045.4.3.3': 'ECDSA with SHA-384', '1.2.840.10045.4.3.4': 'ECDSA with SHA-512', '1.3.101.112': 'Ed25519', '1.3.101.113': 'Ed448',
}
const CURVE: Record<string, string> = { '1.2.840.10045.3.1.7': 'P-256', '1.3.132.0.34': 'P-384', '1.3.132.0.35': 'P-521', '1.3.132.0.10': 'secp256k1' }
const KEY_USAGE = ['Digital signature', 'Non-repudiation', 'Key encipherment', 'Data encipherment', 'Key agreement', 'Certificate signing', 'CRL signing']
const EKU: Record<string, string> = { '1.3.6.1.5.5.7.3.1': 'Server authentication (TLS)', '1.3.6.1.5.5.7.3.2': 'Client authentication', '1.3.6.1.5.5.7.3.3': 'Code signing', '1.3.6.1.5.5.7.3.4': 'Email protection', '1.3.6.1.5.5.7.3.8': 'Time stamping', '1.3.6.1.5.5.7.3.9': 'OCSP signing' }

const str = (n: Node) => (n.tag === 0x1e ? new TextDecoder('utf-16be') : new TextDecoder()).decode(n.body)
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(':')

const name = (n: Node): [string, string][] =>
  n.kids().flatMap((set) => set.kids().map((s): [string, string] => {
    const [k, v] = s.kids()
    const id = oid(k.body)
    return [DN[id] ?? id, str(v)]
  }))

/** UTCTime has a two-digit year, GeneralizedTime a four-digit one. */
function time(n: Node): Date | null {
  const m = (n.tag === 0x18 ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/ : /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?/).exec(str(n))
  if (!m) return null
  const y = n.tag === 0x18 ? +m[1] : +m[1] + (+m[1] >= 50 ? 1900 : 2000)
  return new Date(Date.UTC(y, +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)))
}

function publicKey(spki: Node): string {
  const [alg, bits] = spki.kids()
  const [id, param] = alg.kids()
  const o = oid(id.body)
  if (o === '1.2.840.113549.1.1.1') {
    const mod = read(bits.body.subarray(1), 0)[0].kids()[0].body
    const m = mod[0] === 0 ? mod.subarray(1) : mod
    return `RSA, ${m.length * 8 - (Math.clz32(m[0]) - 24)} bits`
  }
  if (o === '1.2.840.10045.2.1') return `Elliptic curve, ${CURVE[oid(param.body)] ?? oid(param.body)}`
  return SIG[o] ?? o
}

function ipText(b: Uint8Array): string {
  if (b.length === 4) return b.join('.')
  return Array.from({ length: 8 }, (_, i) => ((b[i * 2] << 8) | b[i * 2 + 1]).toString(16)).join(':')
}

function extensions(list: Node[], info: CertInfo) {
  for (const e of list) {
    const parts = e.kids()
    const id = oid(parts[0].body)
    const value = read(parts.at(-1)!.body, 0)[0]
    if (id === '2.5.29.17') {
      for (const n of value.kids()) {
        const t = n.tag & 0x1f
        if (t === 1 || t === 2 || t === 6) info.names.push(str(n))
        else if (t === 7) info.names.push(ipText(n.body))
      }
    } else if (id === '2.5.29.19') info.isCa = value.kids().some((k) => k.tag === 1 && k.body[0] !== 0)
    else if (id === '2.5.29.15') KEY_USAGE.forEach((u, i) => value.body[1] & (0x80 >> i) && info.usages.push(u))
    else if (id === '2.5.29.37') for (const k of value.kids()) info.usages.push(EKU[oid(k.body)] ?? oid(k.body))
  }
}

export function decodeDer(der: Uint8Array<ArrayBuffer>, request: boolean): CertInfo {
  const [tbs, sig] = read(der, 0)[0].kids()
  const f = tbs.kids()
  const info: CertInfo = { type: request ? 'Certificate request' : 'Certificate', subject: [], issuer: [], serial: null, notBefore: null, notAfter: null, names: [], key: '', signature: '', isCa: false, selfIssued: false, usages: [], der }
  const sigId = oid(sig.kids()[0].body)
  info.signature = SIG[sigId] ?? sigId
  if (request) {
    info.subject = name(f[1])
    info.key = publicKey(f[2])
    for (const a of f[3]?.kids() ?? []) {
      const [id, set] = a.kids()
      if (oid(id.body) === '1.2.840.113549.1.9.14') extensions(set.kids()[0].kids(), info)
    }
    return info
  }
  if (f[0].tag === 0xa0) f.shift()
  info.serial = hex(f[0].body)
  info.issuer = name(f[2])
  const [from, to] = f[3].kids()
  info.notBefore = time(from)
  info.notAfter = time(to)
  info.subject = name(f[4])
  info.key = publicKey(f[5])
  info.selfIssued = JSON.stringify(info.subject) === JSON.stringify(info.issuer)
  const ext = f.find((n) => n.tag === 0xa3)
  if (ext) extensions(ext.kids()[0].kids(), info)
  return info
}

export function decodePem(text: string): CertInfo[] {
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text) && !/-----BEGIN (NEW )?CERTIFICATE/.test(text)) throw new Error('This is a private key, not a certificate. Keep it secret and paste the certificate file instead.')
  const blocks = [...text.matchAll(/-----BEGIN (?:NEW |TRUSTED )?(CERTIFICATE(?: REQUEST)?)-----([\s\S]*?)-----END/g)].map((m) => ({ request: m[1].endsWith('REQUEST'), b64: m[2] }))
  if (!blocks.length) {
    const bare = text.replace(/\s+/g, '')
    if (!/^MII[\w+/]+={0,2}$/.test(bare)) throw new Error('Paste a certificate that starts with -----BEGIN CERTIFICATE-----.')
    blocks.push({ request: false, b64: bare })
  }
  return blocks.map(({ request, b64 }, i) => {
    try {
      return decodeDer(Uint8Array.from(atob(b64.replace(/\s+/g, '')), (c) => c.charCodeAt(0)), request)
    } catch (e) {
      throw new Error(`${blocks.length > 1 ? `Certificate ${i + 1}` : 'This certificate'} is damaged or incomplete. Copy the whole block, including the BEGIN and END lines.`, { cause: e })
    }
  })
}

export async function fingerprint(der: Uint8Array<ArrayBuffer>, algo: 'SHA-1' | 'SHA-256'): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest(algo, der)))
}
