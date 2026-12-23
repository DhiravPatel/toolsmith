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
  ['<div class="a">x</div>', 'HTML', 'html-entities'],
  ['select id, name from users where id = 1', 'SQL', 'sql-formatter'],
  ['id,name\n1,Ada\n2,Alan', 'Delimited data', 'spreadsheet'],
  ['a;b\n1;"x;y"', 'Delimited data', 'spreadsheet'],
  ['# Title\n\nSome text', 'Markdown', 'markdown'],
  ['name: api\nreplicas: 3\nports:\n  - 80', 'YAML', 'json-yaml'],
  ['hello%20world', 'Percent-encoded text', 'url-encode'],
  ['SGVsbG8sIHdvcmxkIQ==', 'Base64', 'base64'],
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
