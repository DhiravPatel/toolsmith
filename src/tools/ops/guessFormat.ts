/** Kept apart from the converters: the home page uses it and should stay light. */
import { parseJson } from '../json/lib'

export type ConfigFormat = 'json' | 'yaml' | 'toml' | 'env' | 'properties'

/** Best guess of a pasted config's format, or null when unsure. */
export function guessFormat(text: string): ConfigFormat | null {
  const t = text.trim()
  if (!t) return null
  if (/^[{[]/.test(t) && parseJson(t).ok) return 'json'
  const lines = t.split(/\r?\n/).filter((l) => l.trim() && !/^\s*[#;]/.test(l))
  if (lines.length && lines.every((l) => /^\s*(export\s+)?[A-Z_][A-Z\d_]*=/.test(l))) return 'env'
  if (lines.some((l) => /^\s*\[\[?[\w."' -]+\]\]?\s*(#.*)?$/.test(l)) || lines.some((l) => /^\s*[\w."-]+\s+=\s*("|'|\d|\[|\{|true|false)/.test(l))) return 'toml'
  if (lines.length && lines.every((l) => /^[\w.-]+\s*=/.test(l))) return 'properties'
  if (lines.some((l) => /^\s*(- |[\w."'-]+:(\s|$))/.test(l))) return 'yaml'
  return null
}
