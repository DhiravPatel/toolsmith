import { describe, expect, it } from 'vitest'
import { detect } from './detect'
import { TOOLS } from '@/tools/registry'

const cases: [string, string, string][] = [
  ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'JSON Web Token', 'jwt'],
  ['018f3c1e-7b2a-7c44-9d1e-2f6a8b0c4d5e', 'UUID', 'uuid'],
  ['01ARZ3NDEKTSV4RRFFQ69G5FAV', 'ULID', 'uuid'],
  ['https://example.com/a?b=1', 'URL', 'url-parser'],
  ['#1f3d99', 'Colour', 'color'],
  ['oklch(0.6 0.1 250)', 'Colour', 'color'],
  ['*/15 9-17 * * MON-FRI', 'Cron expression', 'cron'],
  ['1773480413', 'Unix timestamp', 'timestamp'],
  ['1773480413000', 'Unix timestamp', 'timestamp'],
  ['2026-03-14T09:26:53Z', 'Date', 'timestamp'],
  ['0xff', 'Number', 'number-base'],
  ['{"a":1}', 'JSON', 'json-formatter'],
  ["{a: 'x',}", 'JSON with a syntax error', 'json-formatter'],
  ['<note><to>Ada</to></note>', 'XML', 'json-xml'],
  ['<div class="a">x</div>', 'HTML', 'html-jsx'],
  ['select id, name from users where id = 1', 'SQL', 'sql-formatter'],
  ['postgres://a:b@h:5432/d', 'Database connection', 'connection-string'],
  ['DATABASE_URL="mysql://a:b@h/d"', 'Database connection', 'connection-string'],
  ['CREATE TABLE a (id int);', 'Database schema', 'sql-schema'],
  ['Seq Scan on a  (cost=0.00..1.00 rows=1 width=4)', 'Query plan', 'explain-plan'],
  ['[{"Plan": {"Node Type": "Seq Scan"}}]', 'Query plan', 'explain-plan'],
  ['{"log": {"version": "1.2", "entries": []}}', 'Network capture (HAR)', 'har'],
  ['openapi: 3.0.3\ninfo:\n  title: Shop', 'OpenAPI file', 'openapi'],
  ['{\n  "swagger": "2.0"\n}', 'OpenAPI file', 'openapi'],
  ['apiVersion: v1\nkind: Secret\ndata:\n  A: Yg==', 'Kubernetes Secret', 'kubernetes-secret'],
  ['TypeError: x is undefined\n    at t (https://a.com/app.min.js:1:200)', 'Stack trace', 'stack-trace'],
  ['id,name\n1,Ada\n2,Alan', 'Delimited data', 'spreadsheet'],
  ['a;b\n1;"x;y"', 'Delimited data', 'spreadsheet'],
  ['# Title\n\nSome text', 'Markdown', 'markdown'],
  ['name: api\nreplicas: 3\nports:\n  - 80', 'YAML', 'json-yaml'],
  ['hello%20world', 'Percent-encoded text', 'url-encode'],
  ['SGVsbG8sIHdvcmxkIQ==', 'Base64', 'base64'],
  ["curl -X POST 'https://x.io' -d a=1", 'cURL command', 'curl'],
  ['docker run -p 80:80 nginx', 'Docker command', 'docker-compose'],
  ['-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----', 'Certificate', 'certificate'],
  ['10.0.0.0/16', 'IP address or network', 'subnet'],
  ['2001:db8::/32', 'IP address or network', 'subnet'],
  ['^1.4.0', 'Version range', 'semver'],
  ['{"level":"info","msg":"a"}\n{"level":"error","msg":"b"}', 'Logs', 'logs'],
  ['2026-03-14 09:26:54 ERROR boom, again\n2026-03-14 09:26:55 INFO ok, fine', 'Logs', 'logs'],
  ['<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', 'SVG image', 'svg'],
  ['API_KEY=abc\nDEBUG=1', '.env file', 'env-compare'],
  ['[server]\nport = 8080', 'TOML', 'config'],
  ['const a = 1, b = 2;\nlet c = [a, b];', 'Code', 'code-format'],
  ['.btn { color: red; margin: 0 }', 'Code', 'code-format'],
  ['12:30', 'Text', 'text-stats'],
  ['Just a plain sentence', 'Text', 'text-stats'],
]

describe('detect', () => {
  it.each(cases)('%s → %s', (input, kind, tool) => {
    const d = detect(input)
    expect(d?.kind).toBe(kind)
    expect(d?.suggestions[0].toolId).toBe(tool)
  })
  it('returns null for blank input', () => expect(detect('  \n')).toBeNull())
  it('offers a table for arrays of objects', () => {
    expect(detect('[{"a":1}]')?.suggestions.map((x) => x.toolId)).toContain('spreadsheet')
  })
  it('only suggests tools that exist', () => {
    const ids = new Set(TOOLS.map((t) => t.id))
    for (const [input] of cases) for (const x of detect(input)!.suggestions) expect(ids.has(x.toolId), x.toolId).toBe(true)
  })
})
