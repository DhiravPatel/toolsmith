/** Recognise pasted text and suggest the tools that can work with it. Pure. */
import { guessFormat } from '@/tools/ops/guessFormat'

export interface Suggestion {
  toolId: string
  /** What opening the tool will do with this text. */
  action: string
}

export interface Detection {
  /** Human name of the format, e.g. "JSON". */
  kind: string
  suggestions: Suggestion[]
}

const s = (toolId: string, action: string): Suggestion => ({ toolId, action })

const JWT = /^(Bearer\s+)?eyJ[\w-]+\.[\w-]+\.[\w-]*$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i
const URL_RE = /^[a-z][a-z\d+.-]*:\/\/\S+$/i
const IP = /^(\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?|(?=.*:.*:)[\da-f:]+(\/\d{1,3})?)$/i
const LOG_LEVEL = /\b(error|warn(ing)?|info|debug|fatal|trace)\b/i
const COLOR = /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]*\))$/i
const CRON_FIELD = /^([\d*?LW#,/-]|MON|TUE|WED|THU|FRI|SAT|SUN|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)+$/i
const SQL = /^(select|insert\s+into|update|delete\s+from|with|create\s+(table|view|index)|alter\s+table)\s[\s\S]*\b(from|values|set|as|table|on|add|drop|view)\b/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$/
const MARKDOWN = /^(#{1,6} |[-*] \[[ x]\] |```)|\[[^\]]+\]\([^)]+\)/m

/** Above this size, skip full parsing and go by shape. */
const PARSE_LIMIT = 2_000_000

function isCron(t: string): boolean {
  if (/^@(hourly|daily|midnight|weekly|monthly|yearly|annually|reboot)$/i.test(t)) return true
  const f = t.split(/\s+/)
  return f.length >= 5 && f.length <= 7 && f.every((x) => CRON_FIELD.test(x)) && /[*?/]/.test(t)
}

/** Same separator count on each of the first lines, and at least two columns. */
function delimiterOf(t: string): string | null {
  const lines = t.split(/\r?\n/, 6).filter((l) => l.trim())
  if (lines.length < 2) return null
  for (const d of ['\t', ',', ';', '|']) {
    const counts = lines.map((l) => l.replace(/"[^"]*"/g, '').split(d).length - 1)
    if (counts[0] > 0 && counts.every((c) => c === counts[0])) return d
  }
  return null
}

export function detect(input: string): Detection | null {
  const t = input.trim()
  if (!t) return null

  if (/^(\$\s+)?curl(\.exe)?\s/i.test(t)) return { kind: 'cURL command', suggestions: [s('curl', 'Turn it into fetch, Python or Go code')] }
  if (/^(\$\s+)?(sudo\s+)?(docker|podman)\s+(container\s+)?(run|create)\s/.test(t)) return { kind: 'Docker command', suggestions: [s('docker-compose', 'Turn it into a Compose file')] }
  if (/-----BEGIN (NEW |TRUSTED )?CERTIFICATE/.test(t)) return { kind: 'Certificate', suggestions: [s('certificate', 'Check its expiry, domains and issuer')] }
  if (IP.test(t)) return { kind: 'IP address or network', suggestions: [s('subnet', 'Work out its range and mask')] }
  if (/^([~^]|[<>]=?)\s*v?\d+(\.\d+){0,2}/.test(t) && !t.includes('\n')) return { kind: 'Version range', suggestions: [s('semver', 'Check which versions match')] }
  if (JWT.test(t)) return { kind: 'JSON Web Token', suggestions: [s('jwt', 'Decode the claims and verify the signature')] }
  if (UUID.test(t) || ULID.test(t)) return { kind: UUID.test(t) ? 'UUID' : 'ULID', suggestions: [s('uuid', 'Read its version and timestamp')] }
  if (/^([A-Z_][A-Z\d_]*=)?["']?(jdbc:\w+:|(postgres(ql)?|mysql|mariadb|sqlserver|mongodb(\+srv)?|rediss?):\/\/)\S+$/i.test(t)) return { kind: 'Database connection', suggestions: [s('connection-string', 'Read it and convert it for other tools')] }
  if (URL_RE.test(t)) return { kind: 'URL', suggestions: [s('url-parser', 'Split it into parts and edit the query'), s('url-encode', 'Percent-encode it'), s('qr-code', 'Make a QR code')] }
  if (COLOR.test(t)) return { kind: 'Colour', suggestions: [s('color', 'Convert it and build a palette'), s('contrast', 'Check its contrast')] }
  if (isCron(t)) return { kind: 'Cron expression', suggestions: [s('cron', 'Explain it and list the next runs')] }
  if (/^\d{10}(\d{3}|\d{6}|\d{9})?$/.test(t)) return { kind: 'Unix timestamp', suggestions: [s('timestamp', 'Convert it to a date'), s('number-base', 'Convert its number base')] }
  if (ISO_DATE.test(t)) return { kind: 'Date', suggestions: [s('timestamp', 'Convert it to other formats')] }
  if (/^(0x[\da-f]+|0b[01]+|0o[0-7]+|-?\d+)$/i.test(t)) return { kind: 'Number', suggestions: [s('number-base', 'Convert its number base')] }

  if (/\(cost=[\d.]+\.\.[\d.]+ rows=\d+ width=\d+\)/.test(t) || (/^[[{]/.test(t) && /"Node Type":/.test(t))) return { kind: 'Query plan', suggestions: [s('explain-plan', 'Find the slow steps')] }

  if (/^\{\s*"log"\s*:\s*\{/.test(t) && /"entries"\s*:/.test(t)) return { kind: 'Network capture (HAR)', suggestions: [s('har', 'Find slow and failed requests')] }
  if (/^\s*["']?(openapi|swagger)["']?\s*:\s*["']?[23]\./m.test(t.slice(0, 5000))) return { kind: 'OpenAPI file', suggestions: [s('openapi', 'Read its endpoints'), s('json-yaml', 'Convert it between JSON and YAML')] }
  if (/^kind:\s*["']?Secret\b/m.test(t) && /^apiVersion:/m.test(t)) return { kind: 'Kubernetes Secret', suggestions: [s('kubernetes-secret', 'Read its values')] }
  if (/^\s*at .*\.[cm]?js[^\s)]*:\d+:\d+\)?\s*$/m.test(t) || /^\S*@\S+\.js\S*:\d+:\d+$/m.test(t)) return { kind: 'Stack trace', suggestions: [s('stack-trace', 'Find the original file and line'), s('hide-secrets', 'Remove secrets from it')] }
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t)) return { kind: 'Text with a private key', suggestions: [s('hide-secrets', 'Remove it before sharing')] }

  const lines = t.split(/\r?\n/, 20).filter((l) => l.trim())
  const jsonLines = lines.length > 1 && lines.every((l) => /^\{.*\}$/.test(l.trim()))
  if (lines.length > 1 && (jsonLines || lines.filter((l) => /^\[?\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(l) || /\blevel=\w+/.test(l)).length >= lines.length / 2) && lines.some((l) => LOG_LEVEL.test(l)))
    return { kind: 'Logs', suggestions: [s('logs', 'Search them and filter by level'), s('hide-secrets', 'Remove passwords and tokens'), s('line-tools', 'Sort, dedupe or filter the lines')] }

  if (/^[[{]/.test(t) && !/^\[\[?[\w.-]+\]\]?\s*\n[\s\S]*=/.test(t)) {
    let valid = true
    if (t.length <= PARSE_LIMIT) {
      try {
        JSON.parse(t)
      } catch {
        valid = false
      }
    }
    if (!valid) return { kind: 'JSON with a syntax error', suggestions: [s('json-formatter', 'Find the error and repair it')] }
    const list = [s('json-formatter', 'Format and explore it'), s('json-query', 'Pick values out with JSONPath'), s('json-to-types', 'Generate types from it'), s('json-schema', 'Check it against a schema'), s('json-yaml', 'Convert it to YAML')]
    if (/^\[\s*\{/.test(t)) list.splice(1, 0, s('spreadsheet', 'Open it as a table'))
    if (/\[\s*\{/.test(t.slice(1))) list.splice(2, 0, s('json-tables', 'Split it into tables'))
    return { kind: 'JSON', suggestions: list }
  }

  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(t)) return { kind: 'SVG image', suggestions: [s('svg', 'Shrink it or make a React component')] }
  if (/^<(!doctype html|html|head|body|div|p|span|a|ul|table)\b/i.test(t)) return { kind: 'HTML', suggestions: [s('html-jsx', 'Convert it to JSX'), s('code-format', 'Format it'), s('html-entities', 'Escape it')] }
  if (/^<[?!a-z]/i.test(t) && t.endsWith('>')) return { kind: 'XML', suggestions: [s('json-xml', 'Convert it to JSON'), s('html-entities', 'Escape it')] }
  if (/^create\s+(temp\w*\s+|unlogged\s+)?table\b/im.test(t) && /^(--|\/\*|create|set|drop|alter|begin|use|insert)/i.test(t))
    return { kind: 'Database schema', suggestions: [s('sql-schema', 'Draw a diagram or generate types'), s('crud-queries', 'Write queries for its tables'), s('seed-data', 'Fill it with test data'), s('schema-convert', 'Convert it to another database'), s('schema-diff', 'Compare it with another version'), s('sql-formatter', 'Format it')] }
  if (SQL.test(t)) return { kind: 'SQL', suggestions: [s('sql-formatter', 'Format it'), s('sql-check', 'Check it for mistakes'), s('sql', 'Run it on your files')] }

  const config = /^[\w+/-]+={1,2}$/.test(t) ? null : guessFormat(t) // a lone "abc==" is Base64
  if (config === 'env') return { kind: '.env file', suggestions: [s('env-compare', 'Compare it with another .env file'), s('kubernetes-secret', 'Make a Kubernetes Secret'), s('config', 'Convert it to JSON, YAML or TOML')] }
  if (/^\s*(import\s.+from\s|export\s+(default|const|function|class|async)|(const|let|var)\s+[\w${[]+.*=|(async\s+)?function\s+\w+\s*\(|class\s+\w+.*\{|interface\s+\w+.*\{)/.test(t) || /^[.#@a-z][^{};\n]*\{\s*[\w-]+\s*:[^{}]*;[^{}]*\}/i.test(t)) return { kind: 'Code', suggestions: [s('code-format', 'Format it'), s('hidden-characters', 'Look for hidden characters'), s('text-diff', 'Compare it with another version')] }
  if (config === 'toml' || config === 'properties') return { kind: config === 'toml' ? 'TOML' : 'Properties file', suggestions: [s('config', 'Convert it to JSON or YAML')] }

  if (delimiterOf(t)) return { kind: 'Delimited data', suggestions: [s('spreadsheet', 'Open it as a table'), s('charts', 'Chart it'), s('profile', 'Profile every column'), s('json-csv', 'Convert it to JSON')] }
  if (MARKDOWN.test(t)) return { kind: 'Markdown', suggestions: [s('markdown', 'Preview it'), s('text-stats', 'Count words')] }
  if (/^(---\s*\n)?[\w.-]+:(\s.*)?\n(\s*(-\s|[\w.-]+:).*\n?)+$/.test(t + '\n')) return { kind: 'YAML', suggestions: [s('json-yaml', 'Convert it to JSON'), s('config', 'Convert it to TOML or .env')] }
  if (/%[\da-f]{2}/i.test(t) && !/\s/.test(t)) return { kind: 'Percent-encoded text', suggestions: [s('url-encode', 'Decode it')] }
  if (/^[\w+/-]{16,}={0,2}$/.test(t) && t.length % 4 === 0 && /[A-Z]/.test(t) && /[a-z]/.test(t) && /[\d+/=]/.test(t)) return { kind: 'Base64', suggestions: [s('base64', 'Decode it')] }

  const multi = t.includes('\n')
  return {
    kind: 'Text',
    suggestions: [s('text-stats', 'Count words and characters'), multi ? s('line-tools', 'Sort, dedupe or filter the lines') : s('case-converter', 'Change its case'), s('hash', 'Hash it'), s('hidden-characters', 'Look for hidden characters'), s('text-diff', 'Compare it with another text')],
  }
}
