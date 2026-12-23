/** Payload builders for QR codes (Wi-Fi, vCard, mailto, SMS, tel) and colour contrast. Pure + unit tested. */

export type WifiAuth = 'WPA' | 'WEP' | 'nopass'

export interface WifiData {
  ssid: string
  password: string
  auth: WifiAuth
  hidden: boolean
}

/** Escape \ ; , : and " with a backslash, per the ZXing WIFI: format. */
export const escapeWifi = (s: string) => s.replace(/([\\;,:"])/g, '\\$1')

export function wifiPayload(w: WifiData): string {
  let s = `WIFI:T:${w.auth};S:${escapeWifi(w.ssid)};`
  if (w.auth !== 'nopass') s += `P:${escapeWifi(w.password)};`
  if (w.hidden) s += 'H:true;'
  return `${s};`
}

export interface VCardData {
  firstName: string
  lastName: string
  phone: string
  email: string
  org: string
  title: string
  url: string
}

/** Escape a vCard 3.0 text value (RFC 2426 §4): backslash, comma, semicolon, newline. */
export const escapeVCard = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\r?\n/g, '\\n')

export function vcardPayload(v: VCardData): string {
  const first = v.firstName.trim()
  const last = v.lastName.trim()
  const full = [first, last].filter(Boolean).join(' ')
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeVCard(last)};${escapeVCard(first)};;;`, `FN:${escapeVCard(full || v.org.trim())}`]
  if (v.org.trim()) lines.push(`ORG:${escapeVCard(v.org.trim())}`)
  if (v.title.trim()) lines.push(`TITLE:${escapeVCard(v.title.trim())}`)
  if (v.phone.trim()) lines.push(`TEL;TYPE=CELL:${escapeVCard(v.phone.trim())}`)
  if (v.email.trim()) lines.push(`EMAIL:${escapeVCard(v.email.trim())}`)
  if (v.url.trim()) lines.push(`URL:${escapeVCard(v.url.trim())}`)
  lines.push('END:VCARD')
  return lines.join('\r\n')
}

export function mailtoPayload(to: string, subject: string, body: string): string {
  const params = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`].filter(Boolean)
  return `mailto:${to.trim()}${params.length ? `?${params.join('&')}` : ''}`
}

/** Keep a leading + and digits only (plus * and # for service codes). */
export const cleanPhone = (s: string) => s.trim().replace(/(?!^\+)[^\d*#]/g, '')

export function smsPayload(phone: string, message: string): string {
  return `SMSTO:${cleanPhone(phone)}:${message}`
}

export const telPayload = (phone: string) => `tel:${cleanPhone(phone)}`

// ---------- Colour contrast ----------

export function parseHex(hex: string): [number, number, number] | null {
  let h = hex.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG contrast ratio between two hex colours (1–21), or null if either is invalid. */
export function contrastRatio(a: string, b: string): number | null {
  const ca = parseHex(a)
  const cb = parseHex(b)
  if (!ca || !cb) return null
  const la = relativeLuminance(ca)
  const lb = relativeLuminance(cb)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export type ContrastIssue = { tone: 'danger' | 'warning'; message: string } | null

export function contrastIssue(fg: string, bg: string): ContrastIssue {
  const ratio = contrastRatio(fg, bg)
  if (ratio === null) return { tone: 'danger', message: 'Enter colours as hex, e.g. #000000.' }
  const fl = relativeLuminance(parseHex(fg)!)
  const bl = relativeLuminance(parseHex(bg)!)
  if (ratio < 3) return { tone: 'danger', message: `Contrast is only ${ratio.toFixed(1)}:1 — most scanners will fail. Aim for at least 4:1.` }
  if (fl > bl) return { tone: 'warning', message: 'Light modules on a dark background (inverted) are not supported by some scanners.' }
  if (ratio < 4) return { tone: 'warning', message: `Contrast is ${ratio.toFixed(1)}:1 — it may not scan reliably in poor light.` }
  return null
}
