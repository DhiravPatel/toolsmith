import { generateRows, serialize, type Field, type MockFormat } from './mockLib'

export interface MockRequest {
  id: number
  fields: Field[]
  rows: number
  seed: number
  format: MockFormat
  table: string
}

export type MockResponse = { id: number; ok: true; text: string; rows: number; ms: number } | { id: number; ok: false; error: string }

// Generates and serialises rows off the main thread so 100k-row outputs never freeze the UI.
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<MockRequest>) => void) | null
  postMessage: (msg: MockResponse) => void
}

ctx.onmessage = (e) => {
  const { id, fields, rows, seed, format, table } = e.data
  try {
    const t = performance.now()
    const data = generateRows(fields, rows, seed)
    const text = serialize(fields, data, format, table)
    ctx.postMessage({ id, ok: true, text, rows: data.length, ms: performance.now() - t })
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
