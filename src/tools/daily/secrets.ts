/** Find and hide secrets and personal data in text. Pure. */
import { luhnValid } from '../generate/mockLib'

export type SecretGroup = 'secrets' | 'personal' | 'network'
interface Kind {
  id: string
  label: string
  group: SecretGroup
  re: RegExp
  /** Which capture group to hide. 0 hides the whole match. */
  part?: number
  ok?: (s: string) => boolean
}
const placeholder = (s: string) => /^(x+|\*+|\.+|<.*>|\$\{?.*|\{\{.*|%.*%|your[_-].*|changeme|example|null|none|true|false|undefined|process\.env.*|os\.environ.*|\[.*\])$/i.test(s)

/** Specific shapes first: the first kind to claim some text keeps it. */
const KINDS: Kind[] = [
  { id: 'PRIVATE_KEY', label: 'Private key', group: 'secrets', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g },
  { id: 'JWT', label: 'JSON Web Token', group: 'secrets', re: /\beyJ[\w-]{8,}\.eyJ[\w-]{4,}\.[\w-]*/g },
  { id: 'AWS_KEY_ID', label: 'AWS access key', group: 'secrets', re: /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/g },
  { id: 'GITHUB_TOKEN', label: 'GitHub token', group: 'secrets', re: /\b(?:gh[pousr]_[A-Za-z\d]{30,}|github_pat_\w{40,})\b/g },
  { id: 'GITLAB_TOKEN', label: 'GitLab token', group: 'secrets', re: /\bglpat-[\w-]{20,}/g },
  { id: 'SLACK_TOKEN', label: 'Slack token', group: 'secrets', re: /\bxox[abeoprs]-[\w-]{10,}/g },
  { id: 'SLACK_WEBHOOK', label: 'Slack webhook', group: 'secrets', re: /https:\/\/hooks\.slack\.com\/(?:services|workflows)\/[\w/]+/g },
  { id: 'STRIPE_KEY', label: 'Stripe key', group: 'secrets', re: /\b(?:[sr]k_(?:live|test)|whsec)_[A-Za-z\d]{16,}/g },
  { id: 'AI_KEY', label: 'AI service key', group: 'secrets', re: /\bsk-(?:ant-|proj-|svcacct-)?[\w-]{20,}/g },
  { id: 'GOOGLE_KEY', label: 'Google API key', group: 'secrets', re: /\bAIza[\w-]{35}/g },
  { id: 'NPM_TOKEN', label: 'npm token', group: 'secrets', re: /\bnpm_[A-Za-z\d]{36}\b/g },
  { id: 'SENDGRID_KEY', label: 'SendGrid key', group: 'secrets', re: /\bSG\.[\w-]{20,}\.[\w-]{20,}/g },
  { id: 'PASSWORD', label: 'Password in a URL', group: 'secrets', re: /\b[a-z][a-z\d+.-]{0,20}:\/\/[^\s:/@"']*:([^\s"'<>]+)@(?=[\w.[-])/gi, part: 1 },
  { id: 'AUTH', label: 'Authorization header', group: 'secrets', re: /\b(?:authorization|proxy-authorization)["']?\s*[:=]\s*["']?(?:(?:bearer|basic|token|digest)\s+)?([^\s"',;]{6,})/gi, part: 1 },
  { id: 'AUTH', label: 'Bearer token', group: 'secrets', re: /\bbearer\s+([\w.~+/=-]{12,})/gi, part: 1 },
  { id: 'COOKIE', label: 'Cookie', group: 'secrets', re: /\b(?:set-)?cookie["']?\s*:\s*["']?([^\r\n"']+)/gi, part: 1 },
  { id: 'SECRET', label: 'Password or secret', group: 'secrets', re: /(?:^|[\s"'{,;&?(-])[\w.-]*(?:password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|encryption[_-]?key|token)["']?\s*(?:=>|[:=])\s*(?:"([^"\r\n]{3,})"|'([^'\r\n]{3,})'|([^\s"',;&}]{4,}))/gim, part: -1 },
  { id: 'EMAIL', label: 'Email address', group: 'personal', re: /(?<![\w.+-])[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi },
  { id: 'CARD', label: 'Card number', group: 'personal', re: /\b(?:\d[ -]?){12,18}\d\b/g, ok: (s) => /^[3-6]/.test(s) && luhnValid(s) },
  { id: 'PHONE', label: 'Phone number', group: 'personal', re: /(?<![\w.])\+\d{1,3}[ .-]?\(?\d{1,4}\)?(?:[ .-]?\d{2,4}){2,4}(?![\w.])/g },
  { id: 'IP', label: 'IP address', group: 'network', re: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g, ok: (s) => !/^(127\.|0\.0\.0\.0|255\.)/.test(s) },
  { id: 'HOME', label: 'User name in a path', group: 'network', re: /(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)([^\s/\\:"']+)/g, part: 1, ok: (s) => !/^(shared|public|runner|ubuntu|node|app)$/i.test(s) },
]
export const SECRET_GROUPS: { value: SecretGroup; label: string }[] = [
  { value: 'secrets', label: 'Passwords, keys and tokens' },
  { value: 'personal', label: 'Emails, phones and cards' },
  { value: 'network', label: 'IP addresses and user names in paths' },
]

export interface Found {
  label: string
  tag: string
  start: number
  end: number
  line: number
  /** First characters only, so the list is safe to show. */
  hint: string
}

export function hideSecrets(text: string, groups: SecretGroup[]): { text: string; found: Found[] } {
  const hits: { kind: Kind; start: number; end: number }[] = []
  // Claimed spans, so a token inside a header is counted once.
  const taken = new Uint8Array(text.length)
  for (const kind of KINDS) {
    if (!groups.includes(kind.group)) continue
    for (const m of text.matchAll(kind.re)) {
      const value = kind.part === -1 ? (m[1] ?? m[2] ?? m[3]) : m[kind.part ?? 0]
      if (!value || placeholder(value) || (kind.ok && !kind.ok(value))) continue
      const tail = /["']$/.test(m[0]) && kind.part === -1 ? 1 : 0
      const start = kind.part ? (kind.part === -1 ? m.index + m[0].length - tail - value.length : m.index + m[0].lastIndexOf(value)) : m.index
      const end = start + value.length
      if (taken.subarray(start, end).includes(1)) continue
      taken.fill(1, start, end)
      hits.push({ kind, start, end })
    }
  }
  hits.sort((a, b) => a.start - b.start)
  // The same value always gets the same tag, so the text still makes sense.
  const tags = new Map<string, string>()
  const counts = new Map<string, number>()
  const found: Found[] = []
  let out = ''
  let at = 0
  let line = 1
  for (const h of hits) {
    const value = text.slice(h.start, h.end)
    let tag = tags.get(value)
    if (!tag) {
      const n = (counts.get(h.kind.id) ?? 0) + 1
      counts.set(h.kind.id, n)
      tag = `[${h.kind.id}_${n}]`
      tags.set(value, tag)
    }
    const gap = text.slice(at, h.start)
    line += gap.split('\n').length - 1
    found.push({ label: h.kind.label, tag, start: h.start, end: h.end, line, hint: h.kind.id === 'PRIVATE_KEY' ? 'key block' : `${value.slice(0, value.length > 12 ? 4 : 1)}…` })
    out += gap + tag
    line += value.split('\n').length - 1
    at = h.end
  }
  return { text: out + text.slice(at), found }
}
