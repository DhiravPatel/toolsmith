/** Arbitrary-precision base conversion with BigInt. */

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'
export const MAX_DIGITS = 20_000

export type ParseBigResult = { ok: true; value: bigint } | { ok: false; error: string }

const PREFIX_BASE: Record<string, number> = { '0b': 2, '0o': 8, '0x': 16 }

/**
 * Parse an integer written in `base`. Accepts a sign, spaces/underscores as
 * separators, and the 0b/0o/0x prefix that matches the base. In base 10 any
 * of those prefixes switches to that base (they can't be decimal digits).
 */
export function parseBigInt(input: string, base: number): ParseBigResult {
  if (base < 2 || base > 36 || !Number.isInteger(base)) return { ok: false, error: `Base must be between 2 and 36.` }
  let s = input.trim().replace(/[\s_]/g, '')
  if (!s) return { ok: false, error: 'Enter a number.' }
  let negative = false
  if (s[0] === '-' || s[0] === '+') {
    negative = s[0] === '-'
    s = s.slice(1)
  }
  let effective = base
  const prefix = s.slice(0, 2).toLowerCase()
  const pBase = PREFIX_BASE[prefix]
  if (pBase && (pBase === base || base === 10)) {
    effective = pBase
    s = s.slice(2)
  }
  if (!s) return { ok: false, error: 'Missing digits after the prefix.' }
  if (s.length > MAX_DIGITS) return { ok: false, error: `That's ${s.length.toLocaleString()} digits — the limit is ${MAX_DIGITS.toLocaleString()}.` }
  const lower = s.toLowerCase()
  for (let i = 0; i < lower.length; i++) {
    const d = DIGITS.indexOf(lower[i])
    if (d < 0 || d >= effective) {
      const valid = effective <= 10 ? `0–${effective - 1}` : `0–9, a–${DIGITS[effective - 1]}`
      return { ok: false, error: `Invalid digit "${s[i]}" for base ${effective} (allowed: ${valid}).` }
    }
  }
  let value: bigint
  if (effective === 10) value = BigInt(lower)
  else if (effective === 16) value = BigInt('0x' + lower)
  else if (effective === 8) value = BigInt('0o' + lower)
  else if (effective === 2) value = BigInt('0b' + lower)
  else value = parseChunked(lower, effective)
  return { ok: true, value: negative ? -value : value }
}

// Convert in chunks so most multiplications use small numbers.
function parseChunked(s: string, base: number): bigint {
  const big = BigInt(base)
  const chunk = 8
  let value = 0n
  for (let i = 0; i < s.length; i += chunk) {
    const part = s.slice(i, i + chunk)
    value = value * big ** BigInt(part.length) + BigInt(parseInt(part, base))
  }
  return value
}

export const formatBigInt = (value: bigint, base: number) => (value < 0n ? '-' + (-value).toString(base) : value.toString(base))

export function bitLength(value: bigint): number {
  const v = value < 0n ? -value : value
  return v === 0n ? 0 : v.toString(2).length
}

/** Group digits from the right, e.g. nibbles for binary or bytes for hex. Pads the first group. */
export function groupDigits(digits: string, size: number, pad = true): string {
  const neg = digits.startsWith('-')
  let d = neg ? digits.slice(1) : digits
  if (pad && d.length % size) d = d.padStart(d.length + size - (d.length % size), '0')
  const groups: string[] = []
  for (let end = d.length; end > 0; end -= size) groups.unshift(d.slice(Math.max(0, end - size), end))
  return (neg ? '-' : '') + groups.join(' ')
}

export type Width = 8 | 16 | 32 | 64

export interface TwosComplement {
  width: Width
  fits: boolean
  unsigned?: bigint
  signed?: bigint
  binary?: string
  hex?: string
}

/** Two's complement view at a fixed width; values from -2^(w-1) to 2^w-1 fit. */
export function twosComplement(value: bigint, width: Width): TwosComplement {
  const w = BigInt(width)
  const min = -(1n << (w - 1n))
  const max = (1n << w) - 1n
  if (value < min || value > max) return { width, fits: false }
  const unsigned = BigInt.asUintN(width, value)
  return {
    width,
    fits: true,
    unsigned,
    signed: BigInt.asIntN(width, value),
    binary: groupDigits(unsigned.toString(2).padStart(width, '0'), 4),
    hex: groupDigits(unsigned.toString(16).toUpperCase().padStart(width / 4, '0'), 2),
  }
}

/** Big-endian bytes of a non-negative value. */
export function toBytes(value: bigint): Uint8Array<ArrayBuffer> {
  if (value < 0n) throw new RangeError('negative')
  let hex = value.toString(16)
  if (hex.length % 2) hex = '0' + hex
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export interface CharView {
  /** Value as a single Unicode code point, when ≤ U+10FFFF. */
  codePoint?: { label: string; char: string }
  /** Bytes decoded as UTF-8, when valid and printable. */
  utf8?: string
}

const visible = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u001f\u007f]/g, (c) => (c === '\n' ? '\\n' : c === '\t' ? '\\t' : c === '\r' ? '\\r' : `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`))

export function charView(value: bigint): CharView {
  if (value < 0n) return {}
  const view: CharView = {}
  if (value <= 0x10ffffn) {
    const cp = Number(value)
    const surrogate = cp >= 0xd800 && cp <= 0xdfff
    view.codePoint = { label: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`, char: surrogate ? '(surrogate)' : visible(String.fromCodePoint(cp)) }
  }
  const bytes = toBytes(value)
  if (bytes.length >= 1 && bytes.length <= 64) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      // eslint-disable-next-line no-control-regex
      if (text && !/[\u0000-\u0008\u000e-\u001f]/.test(text)) view.utf8 = visible(text)
    } catch {
      // not UTF-8
    }
  }
  return view
}
