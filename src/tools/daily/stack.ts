/** Turn a minified stack trace back into source positions with source maps. */
import { originalPositionFor, sourceContentFor, TraceMap } from '@jridgewell/trace-mapping'

export interface Frame {
  raw: string
  name: string | null
  file: string
  line: number
  column: number
}
export interface Decoded {
  raw: string
  frame: Frame | null
  source: string | null
  line: number
  column: number
  name: string | null
  /** A few lines around the position, when the map includes the source. */
  code: { line: number; text: string }[]
  problem: string | null
}

export const baseName = (path: string) => path.replace(/[?#].*$/, '').split(/[\\/]/).pop()!

export function parseFrame(raw: string): Frame | null {
  const text = raw.trim()
  // Chrome, Node:  at fn (url:1:2)   |   Firefox, Safari:  fn@url:1:2   |   bare url:1:2
  const m = /^at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/.exec(text) ?? /^(.*?)@(.+?):(\d+):(\d+)$/.exec(text) ?? /^()((?:https?|file|webpack|app):\/\/\S+?|\S+\.(?:m|c)?js(?:\?\S*)?):(\d+):(\d+)$/.exec(text)
  if (!m) return null
  return { raw, name: m[1]?.replace(/^(async|new)\s+/, '') || null, file: m[2], line: Number(m[3]), column: Number(m[4]) }
}

export interface LoadedMap {
  name: string
  file: string
  map: TraceMap
}

export function loadMap(name: string, text: string): LoadedMap {
  let json: { version?: number; mappings?: unknown; sections?: unknown; file?: string }
  try {
    json = JSON.parse(text.replace(/^\)\]\}'[^\n]*\n/, '')) as typeof json
  } catch {
    throw new Error(`${name} is not a source map. Choose the .map file that belongs to the script.`)
  }
  if (json.version !== 3 || (json.mappings === undefined && json.sections === undefined)) throw new Error(`${name} is not a source map. Choose the .map file that belongs to the script.`)
  return { name, file: baseName(json.file || name.replace(/\.map$/, '')), map: new TraceMap(text.replace(/^\)\]\}'[^\n]*\n/, '')) }
}

export function decodeStack(text: string, maps: LoadedMap[]): Decoded[] {
  const rows = text.split(/\r?\n/).filter((l) => l.trim()).map((raw): Decoded => {
    const frame = parseFrame(raw)
    const none = { raw, frame, source: null, line: 0, column: 0, name: null, code: [], problem: null }
    if (!frame || /^(node|native):|^<anonymous>/.test(frame.file)) return none
    const file = baseName(frame.file)
    const hit = maps.find((m) => m.name === `${file}.map` || m.file === file)
    if (!hit) return { ...none, problem: `Add ${file}.map to decode this line` }
    // Stack traces count columns from 1 and source maps from 0.
    const p = originalPositionFor(hit.map, { line: frame.line, column: Math.max(0, frame.column - 1) })
    if (p.source === null) return { ...none, problem: 'This position is not in the map. It may be from a different build.' }
    const content = sourceContentFor(hit.map, p.source)
    const lines = content?.split(/\r?\n/) ?? []
    const from = Math.max(1, p.line - 2)
    return { raw, frame, source: p.source.replace(/^webpack:\/\/[^/]*\//, '').replace(/^(\.\.?\/)+/, ''), line: p.line, column: p.column + 1, name: null, code: lines.slice(from - 1, p.line + 2).map((t, i) => ({ line: from + i, text: t })), problem: null }
  })
  // A map stores the name of the thing at a position, not of the function around it.
  // The line below in the trace is the caller, and its source says what it called.
  rows.forEach((r, i) => {
    const caller = rows[i + 1]
    const at = caller?.code.find((c) => c.line === caller.line)?.text.slice(caller.column - 1)
    const called = at && /^(?:new\s+)?(?:[\w$]+\??\.)*([\w$]+)\s*\(/.exec(at)?.[1]
    if (r.source && called) r.name = called
  })
  return rows
}

/** One or two letters is a shortened name, which would only mislead. */
export const functionName = (r: Decoded): string | null => r.name ?? (r.frame?.name && r.frame.name.length > 2 ? r.frame.name : null)

export function decodedText(rows: Decoded[]): string {
  return rows.map((r) => (r.source ? `    at ${functionName(r) ?? '<anonymous>'} (${r.source}:${r.line}:${r.column})` : r.raw)).join('\n')
}
