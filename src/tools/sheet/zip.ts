/**
 * Minimal ZIP writer (STORE method, no compression). Enough for bundling
 * exported files into one download. No ZIP64: total size must stay under
 * 4 GiB and at most 65,535 entries.
 */

export interface ZipEntry {
  name: string
  data: Uint8Array | string
  date?: Date
}

type Bytes = Uint8Array<ArrayBuffer>

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

/** CRC-32 (IEEE 802.3), as used by ZIP, PNG and gzip. */
export function crc32(data: Uint8Array, seed = 0): number {
  let c = (seed ^ 0xffffffff) >>> 0
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, Math.min(2107, d.getFullYear()))
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

/** Make entry names unique ("a.csv", "a.csv" → "a.csv", "a (2).csv"). */
export function uniqueEntryNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((raw) => {
    const name = raw.replace(/\\/g, '/').replace(/^\/+/, '') || 'file'
    let out = name
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ''
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${stem} (${n})${ext}`
    used.add(out.toLowerCase())
    return out
  })
}

/** Build the archive as a list of byte chunks (avoids one giant copy). */
export function zipParts(entries: ZipEntry[]): Bytes[] {
  if (entries.length > 0xffff) throw new Error('Too many files for a ZIP archive (max 65,535).')
  const enc = new TextEncoder()
  const names = uniqueEntryNames(entries.map((e) => e.name))
  const parts: Bytes[] = []
  const central: Bytes[] = []
  let offset = 0
  entries.forEach((e, idx) => {
    const name = enc.encode(names[idx]) as Bytes
    const data = (typeof e.data === 'string' ? enc.encode(e.data) : e.data) as Bytes
    const crc = crc32(data)
    const { time, date } = dosDateTime(e.date ?? new Date())
    if (offset + 30 + name.length + data.length > 0xffffffff) throw new Error('ZIP archive would exceed 4 GB.')

    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true) // local file header signature
    lv.setUint16(4, 20, true) // version needed (2.0)
    lv.setUint16(6, 0x0800, true) // flags: UTF-8 names
    lv.setUint16(8, 0, true) // method: STORE
    lv.setUint16(10, time, true)
    lv.setUint16(12, date, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true) // compressed size
    lv.setUint32(22, data.length, true) // uncompressed size
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true) // extra length
    local.set(name, 30)
    parts.push(local, data)

    const cd = new Uint8Array(46 + name.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true) // central directory signature
    cv.setUint16(4, 20, true) // version made by
    cv.setUint16(6, 20, true) // version needed
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, time, true)
    cv.setUint16(14, date, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint16(30, 0, true) // extra
    cv.setUint16(32, 0, true) // comment
    cv.setUint16(34, 0, true) // disk number
    cv.setUint16(36, 0, true) // internal attrs
    cv.setUint32(38, 0, true) // external attrs
    cv.setUint32(42, offset, true) // local header offset
    cd.set(name, 46)
    central.push(cd)

    offset += local.length + data.length
  })
  const cdSize = central.reduce((s, c) => s + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true) // end of central directory signature
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)
  return [...parts, ...central, end]
}

/** Build the whole archive in one Uint8Array. */
export function createZip(entries: ZipEntry[]): Uint8Array {
  const parts = zipParts(entries)
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

export function zipBlob(entries: ZipEntry[]): Blob {
  return new Blob(zipParts(entries), { type: 'application/zip' })
}
