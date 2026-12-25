/** IPv4 / IPv6 subnet maths on BigInt. Pure. */
export interface Subnet {
  version: 4 | 6
  address: string
  prefix: number
  network: string
  last: string
  /** IPv4 only. */
  broadcast: string | null
  mask: string | null
  wildcard: string | null
  firstHost: string
  lastHost: string
  total: bigint
  usable: bigint
  kind: string
  start: bigint
  end: bigint
}

export function parseIp(s: string): { version: 4 | 6; value: bigint } {
  const t = s.trim()
  if (/^\d+(\.\d+){3}$/.test(t)) {
    const parts = t.split('.')
    if (parts.some((p) => Number(p) > 255 || (p.length > 1 && p.startsWith('0')))) throw new Error(`"${t}" is not a valid IPv4 address. Each part must be 0 to 255, with no leading zeros.`)
    return { version: 4, value: parts.reduce((a, p) => a * 256n + BigInt(p), 0n) }
  }
  if (t.includes(':')) {
    let text = t
    const v4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(t)
    if (v4) {
      const n = parseIp(v4[2]).value
      text = `${v4[1]}${(n >> 16n).toString(16)}:${(n & 0xffffn).toString(16)}`
    }
    const halves = text.split('::')
    const groups = halves.map((h) => (h ? h.split(':') : []))
    const count = groups.reduce((a, g) => a + g.length, 0)
    const ok = halves.length <= 2 && (halves.length === 2 ? count < 8 : count === 8) && groups.flat().every((g) => /^[\da-f]{1,4}$/i.test(g))
    if (ok) {
      const all = halves.length === 2 ? [...groups[0], ...Array<string>(8 - count).fill('0'), ...groups[1]] : groups[0]
      return { version: 6, value: all.reduce((a, g) => (a << 16n) + BigInt(`0x${g}`), 0n) }
    }
  }
  throw new Error(`"${t}" is not an IP address.`)
}

export function formatIp(value: bigint, version: 4 | 6): string {
  if (version === 4) return [24n, 16n, 8n, 0n].map((s) => (value >> s) & 255n).join('.')
  const g = Array.from({ length: 8 }, (_, i) => ((value >> BigInt(112 - i * 16)) & 0xffffn).toString(16))
  // Collapse the longest run of zero groups (RFC 5952).
  let best = -1
  let len = 1
  for (let i = 0; i < 8; i++) {
    let j = i
    while (j < 8 && g[j] === '0') j++
    if (j - i > len) [best, len] = [i, j - i]
    i = Math.max(i, j - 1)
  }
  return best < 0 ? g.join(':') : `${g.slice(0, best).join(':')}::${g.slice(best + len).join(':')}`
}

const RANGES: [cidr: string, kind: string][] = [
  ['10.0.0.0/8', 'Private'], ['172.16.0.0/12', 'Private'], ['192.168.0.0/16', 'Private'], ['127.0.0.0/8', 'Loopback'], ['169.254.0.0/16', 'Link-local'], ['100.64.0.0/10', 'Carrier-grade NAT'],
  ['192.0.2.0/24', 'Documentation'], ['198.51.100.0/24', 'Documentation'], ['203.0.113.0/24', 'Documentation'], ['224.0.0.0/4', 'Multicast'], ['240.0.0.0/4', 'Reserved'], ['0.0.0.0/8', 'This network'],
  ['::1/128', 'Loopback'], ['fe80::/10', 'Link-local'], ['fc00::/7', 'Private (unique local)'], ['ff00::/8', 'Multicast'], ['2001:db8::/32', 'Documentation'],
]

function bounds(value: bigint, prefix: number, version: 4 | 6): [bigint, bigint] {
  const host = BigInt((version === 4 ? 32 : 128) - prefix)
  const start = (value >> host) << host
  return [start, start + (1n << host) - 1n]
}

function kindOf(start: bigint, end: bigint, version: 4 | 6): string {
  for (const [cidr, kind] of RANGES) {
    const [ip, p] = cidr.split('/')
    const r = parseIp(ip)
    if (r.version !== version) continue
    const [a, b] = bounds(r.value, Number(p), version)
    if (start >= a && end <= b) return kind
  }
  return 'Public'
}

/** Accepts "10.0.0.5/24", "10.0.0.5 255.255.255.0" or a lone address. */
export function parseSubnet(input: string): Subnet {
  const [ipText, suffix, extra] = input.trim().split(/\s*\/\s*|\s+/)
  if (extra) throw new Error('Enter one address, like 10.0.0.0/24.')
  const { version, value } = parseIp(ipText ?? '')
  const bits = version === 4 ? 32 : 128
  let prefix = bits
  if (suffix?.includes('.') && version === 4) {
    const m = parseIp(suffix).value
    const inv = m ^ 0xffffffffn
    if ((inv & (inv + 1n)) !== 0n) throw new Error(`${suffix} is not a valid subnet mask.`)
    prefix = 32 - (inv === 0n ? 0 : inv.toString(2).length)
  } else if (suffix !== undefined) {
    if (!/^\d+$/.test(suffix) || Number(suffix) > bits) throw new Error(`The prefix after "/" must be 0 to ${bits}.`)
    prefix = Number(suffix)
  }
  const [start, end] = bounds(value, prefix, version)
  const total = end - start + 1n
  // /31 and /32 have no separate network and broadcast addresses.
  const edges = version === 4 && prefix < 31
  const mask = 0xffffffffn ^ ((1n << BigInt(32 - Math.min(prefix, 32))) - 1n)
  const f = (v: bigint) => formatIp(v, version)
  return {
    version, address: f(value), prefix, network: f(start), last: f(end), broadcast: edges ? f(end) : null, mask: version === 4 ? f(mask) : null, wildcard: version === 4 ? f(mask ^ 0xffffffffn) : null,
    firstHost: f(edges ? start + 1n : start), lastHost: f(edges ? end - 1n : end), total, usable: edges ? total - 2n : total, kind: kindOf(start, end, version), start, end,
  }
}

export const contains = (s: Subnet, ip: string) => {
  const p = parseIp(ip)
  return p.version === s.version && p.value >= s.start && p.value <= s.end
}

export function splitSubnet(s: Subnet, prefix: number, limit = 256): { total: bigint; subnets: Subnet[] } {
  if (prefix < s.prefix || prefix > (s.version === 4 ? 32 : 128)) return { total: 0n, subnets: [] }
  const total = 1n << BigInt(prefix - s.prefix)
  const size = s.total / total
  const n = total < BigInt(limit) ? Number(total) : limit
  return { total, subnets: Array.from({ length: n }, (_, i) => parseSubnet(`${formatIp(s.start + size * BigInt(i), s.version)}/${prefix}`)) }
}
