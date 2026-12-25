/** Parse JSON-lines, logfmt and plain-text logs into one shape. Pure. */
export type Level = 'error' | 'warn' | 'info' | 'debug' | 'other'
export const LEVELS: Level[] = ['error', 'warn', 'info', 'debug', 'other']

export interface LogEntry {
  line: number
  level: Level
  time: string | null
  message: string
  fields: Record<string, unknown> | null
  raw: string
}

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return { key: k, value: o[k] }
  return null
}

export function levelOf(v: unknown): Level {
  // pino / bunyan use numbers.
  const n = typeof v === 'number' ? v : /^\d+$/.test(String(v)) ? Number(v) : null
  if (n !== null) return n >= 50 ? 'error' : n >= 40 ? 'warn' : n >= 30 ? 'info' : n >= 10 ? 'debug' : 'other'
  const s = String(v).toLowerCase()
  if (/^(err|fatal|crit|panic|alert|emerg|severe)/.test(s)) return 'error'
  if (/^warn/.test(s)) return 'warn'
  if (/^(info|notice|log)/.test(s)) return 'info'
  if (/^(debug|trace|verbose|silly)/.test(s)) return 'debug'
  return 'other'
}

function timeOf(v: unknown): string {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{10}(\.\d+)?$|^\d{13}$/.test(v) ? Number(v) : null
  if (n === null) return String(v)
  const d = new Date(n < 1e11 ? n * 1000 : n)
  return isNaN(d.getTime()) ? String(v) : d.toISOString()
}

const LOGFMT = /([A-Za-z_][\w.-]*)=("(?:\\.|[^"\\])*"|\S*)/g
const TIME = /^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\]?\s*/

function fromFields(fields: Record<string, unknown>, raw: string, line: number): LogEntry {
  const level = pick(fields, ['level', 'severity', 'lvl', 'log.level', 'loglevel', 'levelname'])
  const time = pick(fields, ['time', 'timestamp', '@timestamp', 'ts', 'datetime', 'date'])
  const msg = pick(fields, ['msg', 'message', 'event', 'text', 'error', 'err'])
  const used = new Set([level?.key, time?.key, msg?.key])
  const rest = Object.fromEntries(Object.entries(fields).filter(([k]) => !used.has(k)))
  const m = msg?.value
  return {
    line, raw, level: level ? levelOf(level.value) : 'other', time: time ? timeOf(time.value) : null,
    message: m === undefined ? raw : typeof m === 'string' ? m : typeof (m as { message?: unknown }).message === 'string' ? (m as { message: string }).message : JSON.stringify(m),
    fields: Object.keys(rest).length ? rest : null,
  }
}

export function parseLogs(text: string): LogEntry[] {
  const out: LogEntry[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return
    // docker compose logs prefix each line with "service-1  | ".
    const body = raw.replace(/^[\w.-]+\s+\| /, '').trim()
    if (body.startsWith('{')) {
      try {
        const v: unknown = JSON.parse(body)
        if (v && typeof v === 'object') return void out.push(fromFields(v as Record<string, unknown>, raw, i + 1))
      } catch {
        // Not JSON after all: fall through.
      }
    }
    const pairs = [...body.matchAll(LOGFMT)]
    if (pairs.length >= 2 && /^[A-Za-z_][\w.-]*=/.test(body))
      return void out.push(fromFields(Object.fromEntries(pairs.map(([, k, v]) => [k, v.startsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c)) : v])), raw, i + 1))
    // Stack traces and wrapped lines belong to the entry above.
    const prev = out.at(-1)
    if (prev && /^(\s+|Caused by:|Traceback )/.test(raw) && !TIME.test(body)) {
      prev.message += `\n${raw}`
      prev.raw += `\n${raw}`
      return
    }
    const t = TIME.exec(body)
    const rest = t ? body.slice(t[0].length) : body
    const lv = /\b(FATAL|CRITICAL|ERROR|ERR|WARNING|WARN|INFO|NOTICE|DEBUG|TRACE)\b/i.exec(rest.slice(0, 80))
    out.push({ line: i + 1, raw, level: lv ? levelOf(lv[1]) : 'other', time: t?.[1] ?? null, message: rest || body, fields: null })
  })
  return out
}

export function filterLogs(entries: LogEntry[], levels: Level[], query: string): LogEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter((e) => {
    if (!levels.includes(e.level)) return false
    const hay = words.length ? e.raw.toLowerCase() : ''
    return words.every((w) => (w.length > 1 && w.startsWith('-') ? !hay.includes(w.slice(1)) : hay.includes(w)))
  })
}
