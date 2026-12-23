/** Pure text statistics for the Word & character counter. */

export const STOP_WORDS = new Set(
  (
    'a about above after again against all am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves ' +
    "i'm it's don't doesn't didn't isn't aren't wasn't weren't can't won't i've you're we're they're that's there's let's also"
  ).split(/\s+/),
)

export interface TextStats {
  characters: number
  charactersNoSpaces: number
  graphemes: number
  words: number
  sentences: number
  paragraphs: number
  lines: number
  bytesUtf8: number
  utf16Units: number
  avgWordLength: number
  readingSeconds: number
  speakingSeconds: number
}

export const READING_WPM = 238
export const SPEAKING_WPM = 150

const hasSegmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl

/** UTF-8 byte length without allocating an encoded copy. */
export function utf8Length(text: string): number {
  let bytes = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x80) bytes += 1
    else if (c < 0x800) bytes += 2
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const d = text.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) {
        bytes += 4
        i++
      } else bytes += 3
    } else bytes += 3
  }
  return bytes
}

/** Words as strings (Intl.Segmenter when available, regex fallback). */
export function extractWords(text: string): string[] {
  if (hasSegmenter) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'word' })
    const out: string[] = []
    for (const s of seg.segment(text)) if (s.isWordLike) out.push(s.segment)
    return out
  }
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? []
}

export function countGraphemes(text: string): number {
  if (!hasSegmenter) return [...text].length
  let n = 0
  for (const _ of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) n++
  return n
}

export function countSentences(text: string): number {
  if (!text.trim()) return 0
  if (hasSegmenter) {
    let n = 0
    for (const s of new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)) if (/[\p{L}\p{N}]/u.test(s.segment)) n++
    return n
  }
  return text.split(/[.!?]+(?:\s+|$)/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length
}

export function computeStats(text: string): TextStats {
  const words = extractWords(text)
  let codePoints = 0
  let spaces = 0
  for (const ch of text) {
    codePoints++
    if (/\s/.test(ch)) spaces++
  }
  const letters = words.reduce((sum, w) => sum + [...w].length, 0)
  return {
    characters: codePoints,
    charactersNoSpaces: codePoints - spaces,
    graphemes: countGraphemes(text),
    words: words.length,
    sentences: countSentences(text),
    paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim()).length,
    lines: text === '' ? 0 : text.split(/\r\n|\r|\n/).length,
    bytesUtf8: utf8Length(text),
    utf16Units: text.length,
    avgWordLength: words.length ? letters / words.length : 0,
    readingSeconds: (words.length / READING_WPM) * 60,
    speakingSeconds: (words.length / SPEAKING_WPM) * 60,
  }
}

/** Most frequent words (lower-cased), optionally excluding stop words and pure numbers. */
export function topWords(text: string, limit = 10, excludeStopWords = true): { word: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const raw of extractWords(text)) {
    const w = raw.toLowerCase().replace(/’/g, "'")
    if (/^\p{N}+$/u.test(w)) continue
    if (excludeStopWords && (STOP_WORDS.has(w) || w.length < 2)) continue
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }))
}

/** "0 sec", "45 sec", "3 min", "1 h 5 min" */
export function formatDuration(seconds: number): string {
  if (seconds < 1) return '0 sec'
  if (seconds < 60) return `${Math.round(seconds)} sec`
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins} min`
  return `${Math.floor(mins / 60)} h ${mins % 60} min`
}

export interface CharLimit {
  id: string
  label: string
  limit: number
  /** What is counted against the limit. */
  unit: 'chars' | 'graphemes' | 'words'
}

export const CHAR_LIMITS: CharLimit[] = [
  { id: 'tweet', label: 'X / Twitter post', limit: 280, unit: 'graphemes' },
  { id: 'meta-desc', label: 'Meta description', limit: 160, unit: 'chars' },
  { id: 'title', label: 'SEO title tag', limit: 60, unit: 'chars' },
  { id: 'sms', label: 'SMS (single)', limit: 160, unit: 'chars' },
  { id: 'linkedin', label: 'LinkedIn post', limit: 3000, unit: 'chars' },
  { id: 'instagram', label: 'Instagram caption', limit: 2200, unit: 'chars' },
  { id: 'threads', label: 'Threads post', limit: 500, unit: 'chars' },
  { id: 'abstract', label: 'Abstract (250 words)', limit: 250, unit: 'words' },
]

export function limitUsage(stats: TextStats, l: CharLimit): number {
  return l.unit === 'words' ? stats.words : l.unit === 'graphemes' ? stats.graphemes : stats.characters
}
