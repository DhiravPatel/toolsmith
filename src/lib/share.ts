/**
 * Share links: a tool's state, compressed into the URL fragment. Browsers never
 * send the fragment to a server, so the content only goes where the link goes.
 */
export interface SharedState {
  toolId: string
  values: Record<string, unknown>
}

/** Longer links get cut off by chat and email apps. */
export const MAX_LINK_CHARS = 16_000
const MAX_UNPACKED = 5_000_000
const PREFIX = '#s='

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new Error('too large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

export async function encodeShare(values: Record<string, unknown>): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(values)), new CompressionStream('deflate-raw'))
  return PREFIX + btoa(Array.from(packed, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const isShareHash = (hash: string) => hash.startsWith(PREFIX)

/** Returns null when the link is damaged. */
export async function decodeShare(hash: string): Promise<Record<string, unknown> | null> {
  try {
    const bytes = Uint8Array.from(atob(hash.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const v: unknown = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_UNPACKED)))
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** A shared value is used only if it has the shape the tool expects. */
export function sameShape(value: unknown, initial: unknown): boolean {
  if (initial === null) return true
  if (value === null || typeof value !== typeof initial || Array.isArray(value) !== Array.isArray(initial)) return false
  if (typeof initial !== 'object' || Array.isArray(initial)) return true
  return Object.entries(initial as object).every(([k, v]) => sameShape((value as Record<string, unknown>)[k], v))
}
