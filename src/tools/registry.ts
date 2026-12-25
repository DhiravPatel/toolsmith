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
  Container,
  FileBadge,
  FileCheck2,
  FileCog,
  GitCompare,
  Image,
  KeySquare,
  Network,
  Paintbrush,
  ScanEye,
  ScrollText,
  ServerCog,
  Shapes,
  Tag,
  Terminal,
  CodeXml,
  ListChecks,
  ClipboardCheck,
  FileOutput,
  GitCompareArrows,
  Rows3,
  Timer,
  VenetianMask,
  Waypoints,
  ListTree,
  ArrowRightLeft,
  Cable,
  CopyCheck,
  HardDrive,
  Rotate3d,
  SearchCheck,
  Sprout,
  TableCellsSplit,
  Archive,
  BookOpenText,
  Boxes,
  Bug,
  EyeOff,
  GitBranch,
  NotebookText,
  PencilRuler,
  Radio,
  ArrowUpDown,
  ChartNoAxesColumnDecreasing,
  ChartScatter,
  Filter,
  Grid3x3,
  Radar,
  Scale,
  ShoppingBasket,
  TrendingUp,
  Users,
} from 'lucide-react'

export type CategoryId = 'json' | 'encode' | 'generate' | 'text' | 'web' | 'ops' | 'time' | 'sheet' | 'analysis' | 'database'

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
  { id: 'web', label: 'API & front end', short: 'API & front end', description: 'OpenAPI, network captures, cURL, JSX and images.', icon: Globe },
  { id: 'ops', label: 'Config & servers', short: 'Config & servers', description: 'Git, config files, Docker, Kubernetes, certificates and logs.', icon: ServerCog },
  { id: 'time', label: 'Time & colour', short: 'Time & colour', description: 'Timestamps, cron, time zones and colours.', icon: Clock },
  { id: 'sheet', label: 'Spreadsheet studio', short: 'Spreadsheets', description: 'Open, clean, merge, compare and check CSV and Excel.', icon: FileSpreadsheet },
  { id: 'analysis', label: 'SQL & analysis', short: 'SQL & analysis', description: 'Query files with SQL, chart them, and find trends, causes and patterns.', icon: Sigma },
  { id: 'database', label: 'Databases', short: 'Databases', description: 'Schemas, migrations, queries, test data and backups.', icon: Database },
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
  /** Hide "Copy link": the tool has no shareable text, or works with secrets. */
  noShare?: boolean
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
  t({ id: 'json-schema', name: 'JSON Schema validator', description: 'Check JSON against a schema, or write a schema from your data.', category: 'json', icon: FileCheck2, keywords: ['validate', 'ajv', 'openapi', 'contract', 'draft 2020-12', 'draft-07'], load: () => import('./json/JsonSchema') }),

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
  t({ id: 'password', noShare: true, name: 'Password generator', description: 'Strong random passwords and passphrases with a strength meter.', category: 'generate', icon: Lock, keywords: ['random', 'secure', 'passphrase', 'secret', 'entropy'], load: () => import('./generate/PasswordGenerator') }),
  t({ id: 'qr-code', name: 'QR code generator', description: 'Make QR codes for links, text, Wi-Fi and contacts. Download as PNG or SVG.', category: 'generate', icon: QrCode, keywords: ['qr', 'barcode', 'wifi', 'vcard'], load: () => import('./generate/QrCode') }),
  t({ id: 'lorem-ipsum', name: 'Lorem ipsum', description: 'Placeholder paragraphs, sentences, words or list items.', category: 'generate', icon: AlignLeft, keywords: ['placeholder', 'dummy text', 'filler'], load: () => import('./generate/LoremIpsum') }),
  t({ id: 'mock-data', name: 'Mock data generator', description: 'Generate realistic fake records as JSON, CSV or SQL inserts.', category: 'generate', icon: Shuffle, keywords: ['fake', 'faker', 'seed', 'test data', 'fixtures'], isNew: true, load: () => import('./generate/MockData') }),
  t({ id: 'chmod', name: 'Chmod calculator', description: 'Convert Unix permissions between checkboxes, octal and symbolic notation.', category: 'generate', icon: ShieldCheck, keywords: ['permissions', 'unix', 'linux', 'rwx', '755', '644'], load: () => import('./generate/ChmodCalculator') }),
  t({ id: 'key-pair', name: 'Key pair generator', description: 'Make Ed25519, ECDSA and RSA keys as PEM, JWK or SSH.', category: 'generate', icon: KeySquare, keywords: ['rsa', 'ssh', 'ssh-keygen', 'ed25519', 'ecdsa', 'public key', 'private key', 'pem', 'jwk', 'rs256'], noShare: true, load: () => import('./generate/KeyGenerator') }),

  // Text & code
  t({ id: 'regex', name: 'Regex tester', description: 'Test regular expressions with live highlighting, groups and replace.', category: 'text', icon: Regex, keywords: ['regexp', 'pattern', 'match', 'replace', 'capture groups'], popular: true, load: () => import('./text/RegexTester') }),
  t({ id: 'text-diff', name: 'Text diff', description: 'Compare two texts side by side or inline, by line, word or character.', category: 'text', icon: Diff, keywords: ['compare', 'difference', 'changes', 'merge'], popular: true, load: () => import('./text/TextDiff') }),
  t({ id: 'sql-formatter', name: 'SQL formatter', description: 'Format SQL for PostgreSQL, MySQL, SQLite, BigQuery and more.', category: 'text', icon: Database, keywords: ['beautify', 'pretty', 'query', 'postgres', 'mysql'], load: () => import('./text/SqlFormatter') }),
  t({ id: 'markdown', name: 'Markdown preview', description: 'Write Markdown with a live preview and export it to HTML.', category: 'text', icon: FileText, keywords: ['md', 'readme', 'gfm', 'html', 'render'], load: () => import('./text/MarkdownPreview') }),
  t({ id: 'case-converter', name: 'Case converter', description: 'camelCase, snake_case, kebab-case, Title Case and more.', category: 'text', icon: CaseSensitive, keywords: ['camel', 'snake', 'kebab', 'pascal', 'upper', 'lower', 'title', 'slug'], load: () => import('./text/CaseConverter') }),
  t({ id: 'text-stats', name: 'Word & character counter', description: 'Count characters, words, lines and bytes, and estimate reading time.', category: 'text', icon: Sigma, keywords: ['count', 'words', 'characters', 'length', 'reading time'], load: () => import('./text/TextStats') }),
  t({ id: 'line-tools', name: 'Line tools', description: 'Sort, deduplicate, trim, reverse, shuffle, number and filter lines.', category: 'text', icon: ListOrdered, keywords: ['sort', 'unique', 'dedupe', 'trim', 'reverse', 'shuffle', 'lines'], load: () => import('./text/LineTools') }),
  t({ id: 'code-format', name: 'Code formatter', description: 'Tidy JavaScript, TypeScript, HTML, CSS, GraphQL and more with Prettier.', category: 'text', icon: Paintbrush, keywords: ['prettier', 'beautify', 'pretty', 'javascript', 'typescript', 'css', 'html', 'scss', 'vue', 'graphql', 'indent'], popular: true, load: () => import('./text/CodeFormatter') }),
  t({ id: 'hidden-characters', name: 'Hidden character finder', description: 'Find and remove invisible, look-alike and odd characters in text or code.', category: 'text', icon: ScanEye, keywords: ['unicode', 'zero width', 'invisible', 'nbsp', 'bom', 'homoglyph', 'smart quotes', 'whitespace'], load: () => import('./text/HiddenCharacters') }),

  // API & front end
  t({ id: 'curl', name: 'cURL converter', description: 'Turn a curl command into fetch, Axios, Python, Go or PHP code.', category: 'web', icon: Terminal, keywords: ['curl', 'fetch', 'axios', 'requests', 'http', 'api', 'postman', 'request', 'go', 'php', 'python'], popular: true, load: () => import('./web/CurlConverter') }),
  t({ id: 'http-status', name: 'HTTP codes & MIME types', description: 'Look up what a status code means and which MIME type to send.', category: 'web', icon: ListChecks, keywords: ['status', '404', '500', '401', '403', '429', '502', 'rest', 'content-type', 'media type', 'error code'], load: () => import('./web/HttpStatus') }),
  t({ id: 'html-jsx', name: 'HTML to JSX', description: 'Convert HTML into JSX, with styles, attributes and self-closing tags fixed.', category: 'web', icon: CodeXml, keywords: ['react', 'component', 'classname', 'tsx', 'convert'], load: () => import('./web/HtmlToJsx') }),
  t({ id: 'svg', name: 'SVG optimiser', description: 'Shrink an SVG and get it as a React component, data URI or CSS.', category: 'web', icon: Shapes, keywords: ['svgo', 'icon', 'optimize', 'compress', 'minify', 'react', 'data uri', 'jsx'], load: () => import('./web/SvgTools') }),
  t({ id: 'image', name: 'Image converter', description: 'Convert, resize and compress images to WebP, JPEG or PNG.', category: 'web', icon: Image, keywords: ['compress', 'resize', 'webp', 'png', 'jpg', 'jpeg', 'exif', 'photo', 'optimize'], noShare: true, load: () => import('./web/ImageConverter') }),
  t({ id: 'openapi', name: 'OpenAPI viewer', description: 'Read an OpenAPI or Swagger file: endpoints, fields, example bodies and cURL.', category: 'web', icon: BookOpenText, keywords: ['swagger', 'rest', 'api docs', 'endpoints', 'yaml', 'spec'], load: () => import('./daily/OpenApiViewer') }),
  t({ id: 'har', name: 'Network capture viewer', description: 'Open a HAR file to find slow and failed requests, or clean it before sharing.', category: 'web', icon: Radio, keywords: ['har', 'devtools', 'waterfall', 'http archive', 'requests', 'performance', 'sanitize'], noShare: true, load: () => import('./daily/HarViewer') }),
  t({ id: 'stack-trace', name: 'Stack trace decoder', description: 'Use source maps to turn a minified error into real file names and lines.', category: 'web', icon: Bug, keywords: ['source map', 'sourcemap', 'minified', 'error', 'exception', 'debug', 'production'], noShare: true, load: () => import('./daily/StackTrace') }),

  // Config & servers
  t({ id: 'config', name: 'Config converter', description: 'Convert between JSON, YAML, TOML, .env and .properties.', category: 'ops', icon: FileCog, keywords: ['toml', 'yaml', 'dotenv', 'env', 'properties', 'cargo', 'pyproject', 'spring', 'settings'], load: () => import('./ops/ConfigConverter') }),
  t({ id: 'env-compare', name: '.env compare', description: 'See which keys are missing or different between two .env files.', category: 'ops', icon: GitCompare, keywords: ['dotenv', 'environment variables', 'diff', 'missing', 'env.example', 'secrets'], noShare: true, load: () => import('./ops/EnvCompare') }),
  t({ id: 'docker-compose', name: 'Docker run to Compose', description: 'Turn a docker run command into a compose.yaml file.', category: 'ops', icon: Container, keywords: ['docker', 'container', 'compose', 'yaml', 'podman', 'composerize'], load: () => import('./ops/DockerCompose') }),
  t({ id: 'subnet', name: 'Subnet calculator', description: 'Work out IP ranges, masks and splits for IPv4 and IPv6 networks.', category: 'ops', icon: Network, keywords: ['cidr', 'ip', 'ipv4', 'ipv6', 'network', 'mask', 'vpc', 'netmask', 'range'], load: () => import('./ops/SubnetCalculator') }),
  t({ id: 'certificate', name: 'Certificate decoder', description: 'See the expiry, domains and issuer inside a TLS certificate or CSR.', category: 'ops', icon: FileBadge, keywords: ['ssl', 'tls', 'x509', 'pem', 'csr', 'https', 'expiry', 'openssl', 'crt'], load: () => import('./ops/CertificateDecoder') }),
  t({ id: 'semver', name: 'Semver checker', description: 'Check which versions match a range such as ^1.4.0.', category: 'ops', icon: Tag, keywords: ['version', 'npm', 'range', 'package.json', 'caret', 'tilde', 'dependency'], load: () => import('./ops/SemverChecker') }),
  t({ id: 'logs', name: 'Log viewer', description: 'Read JSON and text logs with levels, search and expandable fields.', category: 'ops', icon: ScrollText, keywords: ['jsonl', 'ndjson', 'logfmt', 'pino', 'winston', 'kubectl', 'docker logs', 'errors', 'stack trace'], noShare: true, wide: true, load: () => import('./ops/LogViewer') }),
  t({ id: 'git-help', name: 'Git command finder', description: 'Say what you want to do, such as undo a commit, and copy the right command.', category: 'ops', icon: GitBranch, keywords: ['git', 'undo', 'rebase', 'revert', 'reset', 'stash', 'cheat sheet', 'squash'], load: () => import('./daily/GitCommands') }),
  t({ id: 'hide-secrets', name: 'Secret remover', description: 'Hide passwords, API keys, tokens and emails before you share logs or code.', category: 'ops', icon: EyeOff, keywords: ['redact', 'sanitize', 'api key', 'token', 'password', 'leak', 'scrub', 'ai prompt'], noShare: true, load: () => import('./daily/SecretRemover') }),
  t({ id: 'kubernetes-secret', name: 'Kubernetes Secrets', description: 'Read the Base64 values in a Secret, or make one from a .env file.', category: 'ops', icon: Boxes, keywords: ['k8s', 'kubectl', 'base64', 'env', 'yaml', 'secret'], noShare: true, load: () => import('./daily/KubeSecrets') }),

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
  t({ id: 'data-compare', name: 'Compare two files', description: 'Match rows by a key and see what was added, removed or changed.', category: 'sheet', icon: Rows3, keywords: ['diff', 'csv diff', 'excel compare', 'reconcile', 'changes'], wide: true, load: () => import('./analysis/DataCompare') }),
  t({ id: 'data-checks', name: 'Data quality checks', description: 'Set rules, such as no duplicates or valid emails, and list the rows that break them.', category: 'sheet', icon: ClipboardCheck, keywords: ['validate', 'quality', 'rules', 'duplicates', 'missing', 'lint csv'], wide: true, load: () => import('./analysis/DataChecks') }),
  t({ id: 'mask-data', name: 'Hide personal data', description: 'Replace names, emails and other personal data so a file is safer to share.', category: 'sheet', icon: VenetianMask, keywords: ['mask', 'anonymise', 'anonymize', 'pseudonymise', 'gdpr', 'pii', 'redact', 'test data'], wide: true, load: () => import('./analysis/MaskData') }),
  t({ id: 'fuzzy-duplicates', name: 'Near-duplicate finder', description: 'Find entries that are almost the same, such as Jon Smith and John Smith.', category: 'sheet', icon: CopyCheck, keywords: ['fuzzy', 'dedupe', 'duplicates', 'typo', 'similar', 'record linkage', 'clean'], wide: true, load: () => import('./sheet/FuzzyDuplicates') }),
  t({ id: 'reshape', name: 'Reshape a table', description: 'Turn columns into rows, rows into columns, or flip a table on its side.', category: 'sheet', icon: Rotate3d, keywords: ['unpivot', 'pivot', 'transpose', 'melt', 'wide to long', 'tidy'], wide: true, load: () => import('./sheet/Reshape') }),
  t({ id: 'json-tables', name: 'JSON to tables', description: 'Split nested JSON into linked tables you can query, chart or open in Excel.', category: 'sheet', icon: TableCellsSplit, keywords: ['flatten', 'nested json', 'normalise', 'normalize', 'relational', 'json to excel'], load: () => import('./database/JsonTables') }),

  // SQL & analysis
  t({ id: 'sql', name: 'SQL on files', description: 'Run real SQL on CSV, Excel, JSON and Parquet with an in-browser DuckDB.', category: 'analysis', icon: Database, keywords: ['duckdb', 'query', 'select', 'analytics', 'parquet', 'join'], popular: true, wide: true, load: () => import('./analysis/SqlWorkbench') }),
  t({ id: 'pivot', name: 'Pivot table', description: 'Summarise data by rows and columns with sum, count, average and more.', category: 'analysis', icon: SplitSquareHorizontal, keywords: ['pivot', 'group by', 'aggregate', 'summary', 'crosstab'], wide: true, load: () => import('./analysis/PivotTable') }),
  t({ id: 'charts', name: 'Chart builder', description: 'Turn data into bar, line, area, scatter and pie charts. Export PNG or SVG.', category: 'analysis', icon: BarChart3, keywords: ['graph', 'plot', 'visualize', 'bar', 'line', 'pie'], wide: true, load: () => import('./analysis/ChartBuilder') }),
  t({ id: 'profile', name: 'Data profiler', description: 'See types, nulls, distinct values and distributions for every column.', category: 'analysis', icon: Search, keywords: ['stats', 'summary', 'describe', 'quality', 'nulls', 'eda'], wide: true, load: () => import('./analysis/DataProfiler') }),
  t({ id: 'trends', name: 'Trends & forecast', description: 'See totals by day, week or month, compare with last year and look ahead.', category: 'analysis', icon: TrendingUp, keywords: ['time series', 'forecast', 'growth', 'moving average', 'seasonality', 'predict', 'over time'], wide: true, load: () => import('./insights/Trends') }),
  t({ id: 'what-changed', name: 'What changed?', description: 'Find which products, countries or channels caused a rise or fall.', category: 'analysis', icon: ArrowUpDown, keywords: ['root cause', 'drivers', 'variance', 'contribution', 'why', 'drop', 'increase'], wide: true, load: () => import('./insights/WhatChanged') }),
  t({ id: 'relationships', name: 'Relationships', description: 'Check which numbers move together, with a chart and a plain answer.', category: 'analysis', icon: ChartScatter, keywords: ['correlation', 'pearson', 'spearman', 'regression', 'scatter'], wide: true, load: () => import('./insights/Relationships') }),
  t({ id: 'unusual-values', name: 'Unusual values', description: 'Find numbers far outside the usual range, in the whole file or within groups.', category: 'analysis', icon: Radar, keywords: ['outlier', 'anomaly', 'iqr', 'fraud', 'mistakes', 'extreme'], wide: true, load: () => import('./insights/Outliers') }),
  t({ id: 'compare-groups', name: 'A/B test & group comparison', description: 'Check whether a difference between groups is real or just chance.', category: 'analysis', icon: Scale, keywords: ['ab test', 'significance', 'p value', 't test', 'conversion', 'sample size', 'experiment'], wide: true, load: () => import('./insights/CompareGroups') }),
  t({ id: 'retention', name: 'Customer retention', description: 'See how many people come back after their first week or month.', category: 'analysis', icon: Grid3x3, keywords: ['cohort', 'churn', 'repeat customers', 'loyalty', 'heatmap'], wide: true, load: () => import('./insights/Cohorts') }),
  t({ id: 'funnel', name: 'Funnel', description: 'See how many people get through each step, and where they stop.', category: 'analysis', icon: Filter, keywords: ['conversion', 'drop off', 'steps', 'events', 'checkout'], wide: true, load: () => import('./insights/Funnel') }),
  t({ id: 'customer-groups', name: 'Customer groups', description: 'Sort customers into best, new, slipping away and more, from their orders.', category: 'analysis', icon: Users, keywords: ['rfm', 'segmentation', 'segments', 'recency', 'frequency', 'best customers'], wide: true, load: () => import('./insights/CustomerGroups') }),
  t({ id: 'pareto', name: '80/20 analysis', description: 'Find the few items that make up most of the total.', category: 'analysis', icon: ChartNoAxesColumnDecreasing, keywords: ['pareto', 'abc analysis', 'ranking', 'top products', 'concentration'], wide: true, load: () => import('./insights/Pareto') }),
  t({ id: 'bought-together', name: 'Bought together', description: 'Find products that sell together more often than chance.', category: 'analysis', icon: ShoppingBasket, keywords: ['market basket', 'association', 'cross sell', 'lift', 'recommendation', 'pairs'], wide: true, load: () => import('./insights/BoughtTogether') }),

  // Databases
  t({ id: 'data-to-sql', name: 'Data to SQL', description: 'Turn CSV, Excel or JSON into CREATE TABLE, INSERT, upsert or UPDATE statements.', category: 'database', icon: FileOutput, keywords: ['csv to sql', 'excel to sql', 'json to sql', 'insert', 'upsert', 'create table', 'seed', 'import'], wide: true, load: () => import('./database/DataToSql') }),
  t({ id: 'sql-schema', name: 'Schema diagram & types', description: 'Paste CREATE TABLE to get a table diagram, TypeScript, Zod, Prisma or docs.', category: 'database', icon: Waypoints, keywords: ['erd', 'er diagram', 'entity relationship', 'ddl', 'prisma', 'zod', 'mermaid', 'database'], load: () => import('./database/SchemaViewer') }),
  t({ id: 'schema-diff', name: 'Schema compare & migration', description: 'Compare two database schemas and get the ALTER TABLE statements between them.', category: 'database', icon: GitCompareArrows, keywords: ['migration', 'alter table', 'ddl diff', 'schema diff', 'postgres', 'mysql'], load: () => import('./database/SchemaDiff') }),
  t({ id: 'explain-plan', name: 'Query plan viewer', description: 'Paste PostgreSQL EXPLAIN output to see which steps are slow and what to try.', category: 'database', icon: Timer, keywords: ['explain analyze', 'slow query', 'performance', 'index', 'postgres', 'optimise', 'optimize'], load: () => import('./database/ExplainPlan') }),
  t({ id: 'sql-list', name: 'List to SQL IN', description: 'Turn a pasted list of values into IN (…), VALUES or an array.', category: 'database', icon: ListTree, keywords: ['in clause', 'where in', 'values', 'quote list', 'ids'], load: () => import('./database/SqlList') }),
  t({ id: 'sqlite', name: 'SQLite viewer', description: 'Open a .sqlite or .db file, browse and query it, or make one from your files.', category: 'database', icon: HardDrive, keywords: ['sqlite', 'db', 'database file', 'sqlite3', 'browser', 'django', 'mobile'], wide: true, load: () => import('./database/SqliteViewer') }),
  t({ id: 'sql-check', name: 'SQL checker', description: 'Find mistakes, risky statements and slow patterns in a query before you run it.', category: 'database', icon: SearchCheck, keywords: ['lint', 'sql review', 'missing where', 'slow query', 'anti pattern'], load: () => import('./database/SqlCheck') }),
  t({ id: 'schema-convert', name: 'Schema converter', description: 'Move CREATE TABLE between PostgreSQL, MySQL, SQLite and SQL Server.', category: 'database', icon: ArrowRightLeft, keywords: ['mysql to postgres', 'postgres to mysql', 'migrate', 'ddl', 'dialect', 'convert'], load: () => import('./database/SchemaConverter') }),
  t({ id: 'seed-data', name: 'Test data for a schema', description: 'Fill your tables with realistic rows whose foreign keys really match.', category: 'database', icon: Sprout, keywords: ['seed', 'fake data', 'mock', 'fixtures', 'insert', 'foreign key'], load: () => import('./database/SeedData') }),
  t({ id: 'connection-string', name: 'Connection string builder', description: 'Read or write database URLs for psql, JDBC, .env, Node.js, Python and .NET.', category: 'database', icon: Cable, keywords: ['database url', 'jdbc', 'dsn', 'postgres url', 'mongodb', 'redis', 'connection'], noShare: true, load: () => import('./database/ConnectionString') }),
  t({ id: 'sql-recipes', name: 'SQL recipes', description: 'Ready-made queries for duplicates, locks, table sizes, running totals and more.', category: 'database', icon: NotebookText, keywords: ['snippets', 'cheat sheet', 'duplicates', 'locks', 'table size', 'running queries', 'dba', 'window function'], load: () => import('./database/SqlRecipes') }),
  t({ id: 'crud-queries', name: 'Queries for a table', description: 'Get list, get, create, update and delete queries from your CREATE TABLE.', category: 'database', icon: PencilRuler, keywords: ['crud', 'prepared statement', 'parameters', 'insert', 'update', 'repository', 'placeholders'], load: () => import('./database/CrudQueries') }),
  t({ id: 'db-backup', name: 'Backup & restore commands', description: 'Build pg_dump, mysqldump, mongodump and SQLite commands, with or without Docker.', category: 'database', icon: Archive, keywords: ['pg_dump', 'pg_restore', 'mysqldump', 'mongodump', 'dump', 'restore', 'copy database'], load: () => import('./database/BackupCommands') }),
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
