import Papa from 'papaparse'
import { MIME } from '../download'
import { sanitizeFileName } from '../format'
import { cellText } from './infer'
import type { Cell, Table } from './types'

export type ExportFormat = 'csv' | 'tsv' | 'xlsx' | 'json' | 'ndjson' | 'md' | 'html' | 'sql'

export const EXPORT_FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'csv', label: 'CSV' },
  { value: 'xlsx', label: 'Excel (.xlsx)' },
  { value: 'json', label: 'JSON' },
  { value: 'tsv', label: 'TSV' },
  { value: 'ndjson', label: 'JSON Lines' },
  { value: 'md', label: 'Markdown table' },
  { value: 'html', label: 'HTML table' },
  { value: 'sql', label: 'SQL INSERTs' },
]

export function toCsv(t: Table, delimiter = ','): string {
  return Papa.unparse({ fields: t.columns, data: t.rows.map((r) => r.map((v) => (v === null ? '' : v))) }, { delimiter, newline: '\r\n' })
}

export function toObjects(t: Table): Record<string, Cell>[] {
  return t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i] ?? null])))
}

export function toJson(t: Table, indent = 2): string {
  return JSON.stringify(toObjects(t), null, indent)
}

export function toNdjson(t: Table): string {
  return toObjects(t)
    .map((o) => JSON.stringify(o))
    .join('\n')
}

const mdEscape = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
export function toMarkdown(t: Table): string {
  const head = `| ${t.columns.map(mdEscape).join(' | ')} |`
  const sep = `| ${t.columns.map(() => '---').join(' | ')} |`
  const body = t.rows.map((r) => `| ${r.map((v) => mdEscape(cellText(v))).join(' | ')} |`)
  return [head, sep, ...body].join('\n')
}

const htmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export function toHtml(t: Table): string {
  const head = t.columns.map((c) => `<th>${htmlEscape(c)}</th>`).join('')
  const body = t.rows.map((r) => `    <tr>${r.map((v) => `<td>${htmlEscape(cellText(v))}</td>`).join('')}</tr>`).join('\n')
  return `<table>\n  <thead>\n    <tr>${head}</tr>\n  </thead>\n  <tbody>\n${body}\n  </tbody>\n</table>`
}

const sqlIdent = (s: string) => `"${s.replace(/"/g, '""')}"`
const sqlValue = (v: Cell) => (v === null ? 'NULL' : typeof v === 'number' ? (Number.isFinite(v) ? String(v) : 'NULL') : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : `'${String(v).replace(/'/g, "''")}'`)
export function toSqlInserts(t: Table, tableName = t.name, batch = 500): string {
  const name = sqlIdent(tableName.replace(/[^\w]+/g, '_') || 'data')
  const cols = t.columns.map(sqlIdent).join(', ')
  const out: string[] = []
  for (let i = 0; i < t.rows.length; i += batch) {
    const values = t.rows
      .slice(i, i + batch)
      .map((r) => `  (${r.map(sqlValue).join(', ')})`)
      .join(',\n')
    out.push(`INSERT INTO ${name} (${cols}) VALUES\n${values};`)
  }
  return out.join('\n\n')
}

export async function toXlsx(tables: Table[]): Promise<Blob> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const used = new Set<string>()
  for (const t of tables) {
    const ws = XLSX.utils.aoa_to_sheet([t.columns, ...t.rows], { dense: true })
    // Excel sheet names: max 31 chars, no []:*?/\ and unique.
    let name = t.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Sheet'
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${name.slice(0, 27)} (${n})`
    used.add(name.toLowerCase())
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true }) as ArrayBuffer
  return new Blob([out], { type: MIME.xlsx })
}

/** Serialise a table in any export format. */
export async function exportTable(t: Table, format: ExportFormat): Promise<{ blob: Blob; name: string }> {
  const base = sanitizeFileName(t.name || 'data')
  switch (format) {
    case 'csv':
      return { blob: new Blob(['\ufeff' + toCsv(t)], { type: MIME.csv }), name: `${base}.csv` }
    case 'tsv':
      return { blob: new Blob([toCsv(t, '\t')], { type: MIME.tsv }), name: `${base}.tsv` }
    case 'xlsx':
      return { blob: await toXlsx([t]), name: `${base}.xlsx` }
    case 'json':
      return { blob: new Blob([toJson(t)], { type: MIME.json }), name: `${base}.json` }
    case 'ndjson':
      return { blob: new Blob([toNdjson(t)], { type: 'application/x-ndjson' }), name: `${base}.jsonl` }
    case 'md':
      return { blob: new Blob([toMarkdown(t)], { type: MIME.md }), name: `${base}.md` }
    case 'html':
      return { blob: new Blob([toHtml(t)], { type: MIME.html }), name: `${base}.html` }
    case 'sql':
      return { blob: new Blob([toSqlInserts(t)], { type: MIME.sql }), name: `${base}.sql` }
  }
}
