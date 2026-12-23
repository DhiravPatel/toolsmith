import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import {
  AlignLeft,
  ArrowLeftRight,
  BarChart3,
  Binary,
  Braces,
  CalendarClock,
  CaseSensitive,
  Clock,
  Code2,
  Contrast,
  Database,
  Diff,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  Globe,
  Hash,
  KeyRound,
  Link2,
  ListOrdered,
  type LucideIcon,
  Merge,
  Palette,
  QrCode,
  Quote,
  Regex,
  ScanSearch,
  Scissors,
  ShieldCheck,
  Sigma,
  SplitSquareHorizontal,
  Table2,
  TableProperties,
  Type,
  WandSparkles,
  Workflow,
  FileType,
  Lock,
  Shuffle,
  Search,
} from 'lucide-react'

export type CategoryId = 'json' | 'encode' | 'generate' | 'text' | 'time' | 'sheet' | 'analysis'

export interface Category {
  id: CategoryId
  label: string
  short: string
  description: string
  icon: LucideIcon
}

export const CATEGORIES: Category[] = [
  { id: 'json', label: 'JSON & data formats', short: 'JSON & formats', description: 'Format, validate, diff and convert structured data.', icon: Braces },
  { id: 'encode', label: 'Encode & decode', short: 'Encode & decode', description: 'Base64, URLs, JWTs, entities and number bases.', icon: Binary },
  { id: 'generate', label: 'Generators', short: 'Generators', description: 'IDs, hashes, passwords, QR codes and mock data.', icon: WandSparkles },
  { id: 'text', label: 'Text & code', short: 'Text & code', description: 'Regex, diffs, SQL, Markdown and text utilities.', icon: Type },
  { id: 'time', label: 'Time & colour', short: 'Time & colour', description: 'Timestamps, cron, time zones and colours.', icon: Clock },
  { id: 'sheet', label: 'Spreadsheet studio', short: 'Spreadsheets', description: 'Open, clean, merge, split and convert CSV and Excel.', icon: FileSpreadsheet },
  { id: 'analysis', label: 'SQL & analysis', short: 'SQL & analysis', description: 'Query files with SQL, pivot, chart and profile data.', icon: Database },
]

export const categoryById = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!

export interface ToolDef {
  id: string
  name: string
  /** One-line description for cards and the palette. */
  description: string
  category: CategoryId
  icon: LucideIcon
  keywords: string[]
  component: LazyExoticComponent<ComponentType>
  popular?: boolean
  isNew?: boolean
  /** Uses the full width and height of the workspace (data tools). */
  wide?: boolean
}

type Loader = () => Promise<{ default: ComponentType }>
const t = (def: Omit<ToolDef, 'component'> & { load: Loader }): ToolDef => {
  const { load, ...rest } = def
  return { ...rest, component: lazy(load) }
}

export const TOOLS: ToolDef[] = [
  // JSON & data formats
  t({ id: 'json-formatter', name: 'JSON formatter', description: 'Format, minify, validate and explore JSON with a tree view.', category: 'json', icon: FileJson, keywords: ['pretty', 'beautify', 'minify', 'validate', 'lint', 'tree', 'viewer'], popular: true, load: () => import('./json/JsonFormatter') }),
  t({ id: 'json-diff', name: 'JSON diff', description: 'Compare two JSON documents and see every added, removed and changed path.', category: 'json', icon: Diff, keywords: ['compare', 'difference', 'changes', 'payload'], popular: true, load: () => import('./json/JsonDiff') }),
  t({ id: 'json-yaml', name: 'JSON ↔ YAML', description: 'Convert between JSON and YAML in either direction.', category: 'json', icon: ArrowLeftRight, keywords: ['yml', 'convert', 'kubernetes', 'config'], load: () => import('./json/JsonYaml') }),
  t({ id: 'json-xml', name: 'JSON ↔ XML', description: 'Convert between JSON and XML, attributes included.', category: 'json', icon: FileCode2, keywords: ['convert', 'soap', 'markup'], load: () => import('./json/JsonXml') }),
  t({ id: 'json-csv', name: 'JSON ↔ CSV', description: 'Turn arrays of objects into CSV and back, with nested keys flattened.', category: 'json', icon: Table2, keywords: ['convert', 'spreadsheet', 'flatten', 'tsv'], load: () => import('./json/JsonCsv') }),
  t({ id: 'json-to-types', name: 'JSON to types', description: 'Generate TypeScript, Zod, JSON Schema, Go or Python types from sample JSON.', category: 'json', icon: Code2, keywords: ['typescript', 'interface', 'zod', 'schema', 'go', 'struct', 'python', 'pydantic', 'codegen'], isNew: true, load: () => import('./json/JsonToTypes') }),
  t({ id: 'json-query', name: 'JSON query', description: 'Pick values out of JSON with JSONPath expressions.', category: 'json', icon: ScanSearch, keywords: ['jsonpath', 'jq', 'filter', 'select', 'extract'], load: () => import('./json/JsonQuery') }),

  // Encode & decode
  t({ id: 'base64', name: 'Base64', description: 'Encode and decode Base64 text and files, URL-safe variant included.', category: 'encode', icon: Binary, keywords: ['encode', 'decode', 'data url', 'image', 'btoa', 'atob'], popular: true, load: () => import('./encode/Base64') }),
  t({ id: 'url-encode', name: 'URL encode', description: 'Percent-encode and decode URLs and query parameters.', category: 'encode', icon: Link2, keywords: ['percent', 'uri', 'escape', 'encodeURIComponent'], load: () => import('./encode/UrlEncode') }),
  t({ id: 'jwt', name: 'JWT decoder', description: 'Decode JWT headers and claims, check expiry and verify HMAC signatures.', category: 'encode', icon: KeyRound, keywords: ['token', 'bearer', 'auth', 'claims', 'oauth', 'verify'], popular: true, load: () => import('./encode/JwtDecoder') }),
  t({ id: 'html-entities', name: 'HTML entities', description: 'Escape and unescape HTML entities.', category: 'encode', icon: Code2, keywords: ['escape', 'unescape', 'amp', 'xss'], load: () => import('./encode/HtmlEntities') }),
  t({ id: 'url-parser', name: 'URL parser', description: 'Break a URL into parts and edit its query parameters as a table.', category: 'encode', icon: Globe, keywords: ['query string', 'params', 'host', 'path', 'utm'], load: () => import('./encode/UrlParser') }),
  t({ id: 'number-base', name: 'Number base converter', description: 'Convert between binary, octal, decimal, hex and any base up to 36.', category: 'encode', icon: Hash, keywords: ['binary', 'hex', 'octal', 'decimal', 'radix', 'bits'], load: () => import('./encode/NumberBase') }),
  t({ id: 'string-escape', name: 'String escape', description: 'Escape and unescape strings for JSON, JavaScript, SQL, CSV and regex.', category: 'encode', icon: Quote, keywords: ['escape', 'unescape', 'quote', 'backslash', 'stringify'], load: () => import('./encode/StringEscape') }),

  // Generators
  t({ id: 'uuid', name: 'UUID & ULID generator', description: 'Generate UUID v4 and v7, ULIDs and Nano IDs in bulk, and inspect existing ones.', category: 'generate', icon: Fingerprint, keywords: ['guid', 'id', 'unique', 'nanoid', 'ulid', 'v7', 'random'], popular: true, load: () => import('./generate/UuidGenerator') }),
  t({ id: 'hash', name: 'Hash generator', description: 'MD5, SHA-1, SHA-256, SHA-384, SHA-512 and HMAC for text or files.', category: 'generate', icon: Hash, keywords: ['md5', 'sha', 'sha256', 'checksum', 'hmac', 'digest'], load: () => import('./generate/HashGenerator') }),
  t({ id: 'password', name: 'Password generator', description: 'Strong random passwords and passphrases with a strength meter.', category: 'generate', icon: Lock, keywords: ['random', 'secure', 'passphrase', 'secret', 'entropy'], load: () => import('./generate/PasswordGenerator') }),
  t({ id: 'qr-code', name: 'QR code generator', description: 'Make QR codes for links, text, Wi-Fi and contacts. Download as PNG or SVG.', category: 'generate', icon: QrCode, keywords: ['qr', 'barcode', 'wifi', 'vcard'], load: () => import('./generate/QrCode') }),
  t({ id: 'lorem-ipsum', name: 'Lorem ipsum', description: 'Placeholder paragraphs, sentences, words or list items.', category: 'generate', icon: AlignLeft, keywords: ['placeholder', 'dummy text', 'filler'], load: () => import('./generate/LoremIpsum') }),
  t({ id: 'mock-data', name: 'Mock data generator', description: 'Generate realistic fake records as JSON, CSV or SQL inserts.', category: 'generate', icon: Shuffle, keywords: ['fake', 'faker', 'seed', 'test data', 'fixtures'], isNew: true, load: () => import('./generate/MockData') }),
  t({ id: 'chmod', name: 'Chmod calculator', description: 'Convert Unix permissions between checkboxes, octal and symbolic notation.', category: 'generate', icon: ShieldCheck, keywords: ['permissions', 'unix', 'linux', 'rwx', '755', '644'], load: () => import('./generate/ChmodCalculator') }),

  // Text & code
  t({ id: 'regex', name: 'Regex tester', description: 'Test regular expressions with live highlighting, groups and replace.', category: 'text', icon: Regex, keywords: ['regexp', 'pattern', 'match', 'replace', 'capture groups'], popular: true, load: () => import('./text/RegexTester') }),
  t({ id: 'text-diff', name: 'Text diff', description: 'Compare two texts side by side or inline, by line, word or character.', category: 'text', icon: Diff, keywords: ['compare', 'difference', 'changes', 'merge'], popular: true, load: () => import('./text/TextDiff') }),
  t({ id: 'sql-formatter', name: 'SQL formatter', description: 'Format SQL for PostgreSQL, MySQL, SQLite, BigQuery and more.', category: 'text', icon: Database, keywords: ['beautify', 'pretty', 'query', 'postgres', 'mysql'], load: () => import('./text/SqlFormatter') }),
  t({ id: 'markdown', name: 'Markdown preview', description: 'Write Markdown with a live preview and export it to HTML.', category: 'text', icon: FileText, keywords: ['md', 'readme', 'gfm', 'html', 'render'], load: () => import('./text/MarkdownPreview') }),
  t({ id: 'case-converter', name: 'Case converter', description: 'camelCase, snake_case, kebab-case, Title Case and more.', category: 'text', icon: CaseSensitive, keywords: ['camel', 'snake', 'kebab', 'pascal', 'upper', 'lower', 'title', 'slug'], load: () => import('./text/CaseConverter') }),
  t({ id: 'text-stats', name: 'Word & character counter', description: 'Count characters, words, lines and bytes, and estimate reading time.', category: 'text', icon: Sigma, keywords: ['count', 'words', 'characters', 'length', 'reading time'], load: () => import('./text/TextStats') }),
  t({ id: 'line-tools', name: 'Line tools', description: 'Sort, deduplicate, trim, reverse, shuffle, number and filter lines.', category: 'text', icon: ListOrdered, keywords: ['sort', 'unique', 'dedupe', 'trim', 'reverse', 'shuffle', 'lines'], load: () => import('./text/LineTools') }),

  // Time & colour
  t({ id: 'timestamp', name: 'Timestamp converter', description: 'Convert Unix timestamps and dates across formats and time zones.', category: 'time', icon: CalendarClock, keywords: ['unix', 'epoch', 'date', 'iso 8601', 'time', 'milliseconds'], popular: true, load: () => import('./time/TimestampConverter') }),
  t({ id: 'cron', name: 'Cron explainer', description: 'Explain cron expressions in plain English and preview the next runs.', category: 'time', icon: Workflow, keywords: ['crontab', 'schedule', 'job', 'quartz'], load: () => import('./time/CronExplainer') }),
  t({ id: 'timezone', name: 'Time zone converter', description: 'Compare a moment across several time zones and plan meetings.', category: 'time', icon: Globe, keywords: ['tz', 'utc', 'gmt', 'meeting', 'world clock'], load: () => import('./time/TimezoneConverter') }),
  t({ id: 'color', name: 'Colour converter', description: 'Convert HEX, RGB, HSL, OKLCH and more, with palettes and shades.', category: 'time', icon: Palette, keywords: ['color', 'hex', 'rgb', 'hsl', 'oklch', 'picker', 'tailwind'], load: () => import('./time/ColorConverter') }),
  t({ id: 'contrast', name: 'Contrast checker', description: 'Check WCAG contrast between text and background colours.', category: 'time', icon: Contrast, keywords: ['wcag', 'accessibility', 'a11y', 'color', 'apca'], load: () => import('./time/ContrastChecker') }),

  // Spreadsheet studio
  t({ id: 'spreadsheet', name: 'Spreadsheet viewer & cleaner', description: 'Open CSV and Excel files, then filter, sort, dedupe, find and replace and fix columns.', category: 'sheet', icon: TableProperties, keywords: ['csv', 'excel', 'xlsx', 'viewer', 'editor', 'clean', 'dedupe', 'filter', 'sort', 'find replace'], popular: true, wide: true, load: () => import('./sheet/SpreadsheetStudio') }),
  t({ id: 'merge-sheets', name: 'Merge files', description: 'Append files with the same columns, or join two tables on a key.', category: 'sheet', icon: Merge, keywords: ['combine', 'join', 'append', 'union', 'vlookup', 'concat'], wide: true, load: () => import('./sheet/MergeSheets') }),
  t({ id: 'split-sheet', name: 'Split file', description: 'Split a big file into chunks of N rows, or one file per column value.', category: 'sheet', icon: Scissors, keywords: ['split', 'chunk', 'divide', 'partition', 'group'], wide: true, load: () => import('./sheet/SplitSheet') }),
  t({ id: 'sheet-convert', name: 'Spreadsheet converter', description: 'Convert between CSV, TSV, Excel, JSON and more.', category: 'sheet', icon: FileType, keywords: ['csv to xlsx', 'xlsx to csv', 'excel to json', 'convert', 'tsv'], wide: true, load: () => import('./sheet/SheetConverter') }),

  // SQL & analysis
  t({ id: 'sql', name: 'SQL on files', description: 'Run real SQL on CSV, Excel, JSON and Parquet with an in-browser DuckDB.', category: 'analysis', icon: Database, keywords: ['duckdb', 'query', 'select', 'analytics', 'parquet', 'join'], popular: true, wide: true, load: () => import('./analysis/SqlWorkbench') }),
  t({ id: 'pivot', name: 'Pivot table', description: 'Summarise data by rows and columns with sum, count, average and more.', category: 'analysis', icon: SplitSquareHorizontal, keywords: ['pivot', 'group by', 'aggregate', 'summary', 'crosstab'], wide: true, load: () => import('./analysis/PivotTable') }),
  t({ id: 'charts', name: 'Chart builder', description: 'Turn data into bar, line, area, scatter and pie charts. Export PNG or SVG.', category: 'analysis', icon: BarChart3, keywords: ['graph', 'plot', 'visualize', 'bar', 'line', 'pie'], wide: true, load: () => import('./analysis/ChartBuilder') }),
  t({ id: 'profile', name: 'Data profiler', description: 'See types, nulls, distinct values and distributions for every column.', category: 'analysis', icon: Search, keywords: ['stats', 'summary', 'describe', 'quality', 'nulls', 'eda'], wide: true, load: () => import('./analysis/DataProfiler') }),
]

export const toolById = (id: string) => TOOLS.find((tool) => tool.id === id)
export const toolsIn = (category: CategoryId) => TOOLS.filter((tool) => tool.category === category)

/** Fuzzy score so small typos still match. 0 = no match. */
export function scoreTool(tool: ToolDef, query: string): number {
  const q = query.toLowerCase().trim()
  if (!q) return 1
  const name = tool.name.toLowerCase()
  const hay = [tool.name, tool.description, ...tool.keywords, tool.id].join(' ').toLowerCase()
  if (name.startsWith(q)) return 100
  if (name.includes(q)) return 80
  if (tool.keywords.some((k) => k.startsWith(q))) return 70
  if (hay.includes(q)) return 50
  const words = q.split(/\s+/)
  if (words.length > 1 && words.every((w) => hay.includes(w))) return 40
  let i = 0
  for (const ch of name) if (ch === q[i]) i++
  if (i === q.length) return 30
  const hayWords = hay.split(/[^a-z0-9]+/)
  if (q.length >= 4 && hayWords.some((w) => w.length >= 4 && editDistance(w.slice(0, q.length + 1), q) <= 1)) return 20
  return 0
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return dp[a.length][b.length]
}
