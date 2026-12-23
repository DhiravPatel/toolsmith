import { sanitizeFileName } from './format'

export const MIME = {
  json: 'application/json',
  csv: 'text/csv;charset=utf-8',
  tsv: 'text/tab-separated-values;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
  yaml: 'application/yaml',
  xml: 'application/xml',
  sql: 'application/sql',
  md: 'text/markdown;charset=utf-8',
  html: 'text/html;charset=utf-8',
  ts: 'text/plain;charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  parquet: 'application/vnd.apache.parquet',
  zip: 'application/zip',
} as const

export type MimeKey = keyof typeof MIME

/**
 * Trigger a browser download. Returns false if the browser refused, so callers
 * never claim a success that did not happen.
 */
export function downloadBlob(blob: Blob, name: string): boolean {
  try {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = sanitizeFileName(name)
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
    // Safari needs the URL alive while the download starts.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return true
  } catch {
    return false
  }
}

/** Download text with a MIME type inferred from the extension. */
export function downloadText(text: string, name: string): boolean {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase() as MimeKey
  return downloadBlob(new Blob([text], { type: MIME[ext] ?? MIME.txt }), name)
}

/** Read a File as text (UTF-8, BOM stripped). */
export async function readText(file: File | Blob): Promise<string> {
  const text = await file.text()
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}
