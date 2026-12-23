/** Human-readable byte size, e.g. 1.3 MB. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')} ${units[unit]}`
}

/** 1234567 → "1,234,567" */
export const formatNumber = (n: number) => new Intl.NumberFormat('en-US').format(n)

/** File name without its last extension. */
export function baseName(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

/** Lower-case extension without the dot ("" when none). */
export function extName(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toLowerCase() : ''
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/** Make a name safe on Windows, macOS and Linux. Keeps the extension. */
export function sanitizeFileName(name: string, fallback = 'file'): string {
  let clean = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '')
  const stem = baseName(clean)
  if (!stem || RESERVED.test(stem)) clean = fallback + (clean.includes('.') ? clean.slice(clean.lastIndexOf('.')) : '')
  if (clean.length > 150) {
    const ext = clean.includes('.') ? clean.slice(clean.lastIndexOf('.')) : ''
    clean = clean.slice(0, 150 - ext.length) + ext
  }
  return clean || fallback
}

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`
}

/** Short, human error message from anything thrown. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  try {
    return JSON.stringify(err)
  } catch {
    return 'Unknown error'
  }
}
