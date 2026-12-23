import { exportTable, toCsv, toNdjson, toObjects, toXlsx, type ExportFormat } from '@/lib/data/export'
import { MIME } from '@/lib/download'
import { sanitizeFileName } from '@/lib/format'
import type { Table } from '@/lib/data/types'

export interface ConvertOptions {
  /** CSV delimiter (CSV only; TSV always uses tabs). */
  delimiter: string
  /** Prefix CSV/TSV with a UTF-8 byte-order mark (helps Excel open UTF-8). */
  bom: boolean
  /** Pretty-print JSON. */
  pretty: boolean
  /** JSON as an array of arrays (header row first) instead of objects. */
  arrays: boolean
}

export const DEFAULT_CONVERT: ConvertOptions = { delimiter: ',', bom: true, pretty: true, arrays: false }

export const EXT: Record<ExportFormat, string> = { csv: 'csv', tsv: 'tsv', xlsx: 'xlsx', json: 'json', ndjson: 'jsonl', md: 'md', html: 'html', sql: 'sql' }

/** Text formats whose output depends on our options; other formats use the shared exporter. */
export function serializeText(t: Table, format: 'csv' | 'tsv' | 'json' | 'ndjson', opts: ConvertOptions): string {
  switch (format) {
    case 'csv':
      return (opts.bom ? '\ufeff' : '') + toCsv(t, opts.delimiter || ',')
    case 'tsv':
      return (opts.bom ? '\ufeff' : '') + toCsv(t, '\t')
    case 'json': {
      const data = opts.arrays ? [t.columns, ...t.rows] : toObjects(t)
      return JSON.stringify(data, null, opts.pretty ? 2 : 0)
    }
    case 'ndjson':
      return opts.arrays ? [t.columns, ...t.rows].map((r) => JSON.stringify(r)).join('\n') : toNdjson(t)
  }
}

/** Serialise one table to a file in any export format, honouring options. */
export async function convertTable(t: Table, format: ExportFormat, opts: ConvertOptions, baseName = t.name): Promise<{ blob: Blob; name: string }> {
  const name = `${sanitizeFileName(baseName || 'data')}.${EXT[format]}`
  if (format === 'csv' || format === 'tsv' || format === 'json' || format === 'ndjson') {
    const mime = format === 'ndjson' ? 'application/x-ndjson' : MIME[format]
    return { blob: new Blob([serializeText(t, format, opts)], { type: mime }), name }
  }
  if (format === 'xlsx') return { blob: await toXlsx([t]), name }
  const out = await exportTable({ ...t, name: baseName }, format)
  return { blob: out.blob, name }
}

/** Several tables into one workbook, one sheet each. */
export async function workbook(tables: Table[], baseName: string): Promise<{ blob: Blob; name: string }> {
  return { blob: await toXlsx(tables), name: `${sanitizeFileName(baseName || 'workbook')}.xlsx` }
}
