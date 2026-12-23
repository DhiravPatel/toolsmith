/** Seeded mock-data generation and serialisation (JSON, NDJSON, CSV, SQL). Pure + unit tested. */

// ---------- Seeded PRNG (not for security — reproducible test data only) ----------

/** Hash any string into a 32-bit seed (FNV-1a). */
export function seedFrom(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** sfc32: small, fast, well-distributed PRNG. Returns floats in [0, 1). */
export function createRng(seed: number): () => number {
  let a = 0x9e3779b9
  let b = 0x243f6a88
  let c = 0xb7e15162
  let d = seed >>> 0
  const next = () => {
    a >>>= 0
    b >>>= 0
    c >>>= 0
    d >>>= 0
    const t = (((a + b) | 0) + d) | 0
    d = (d + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
  for (let i = 0; i < 15; i++) next()
  return next
}

// ---------- Data ----------

const FIRST = 'James Mary Olivia Liam Emma Noah Ava Elijah Sophia Lucas Mia Mateo Amelia Levi Harper Ethan Evelyn Aiden Luna Leo Chloe Arjun Priya Yuki Hiro Sofia Diego Fatima Omar Aisha Chen Wei Mei Ingrid Lars Freya Nina Marco Giulia Pierre Camille Hannah Felix Zara Kwame Amara Tariq Layla Mateus Ana Ivan Elena Sven Astrid Rohan Ananya Grace Daniel Ruby Oscar Isla Theo Maya Samuel Nora Henry Iris'.split(' ')
const LAST = 'Smith Johnson Williams Brown Jones Garcia Miller Davis Rodriguez Martinez Lopez Gonzalez Wilson Anderson Thomas Taylor Moore Jackson Martin Lee Perez Thompson White Harris Clark Lewis Robinson Walker Young Allen King Wright Scott Green Baker Adams Nelson Hill Campbell Mitchell Patel Kim Nguyen Chen Singh Kumar Tanaka Sato Müller Schmidt Rossi Bianchi Dubois Laurent Silva Santos Novak Kowalski Andersen Larsen Okafor Mensah Haddad Cohen Murphy Kelly'.split(' ')
const COMPANY_A = 'Acme Globex Initech Umbrella Stark Wayne Wonka Hooli Vandelay Soylent Cyberdyne Tyrell Aperture Monarch Northwind Contoso Fabrikam Pied Piper Blue Sky Bright Silver Oak Summit Pioneer Quantum Vertex Nimbus Atlas Horizon Evergreen'.split(' ')
const COMPANY_B = 'Labs Systems Industries Technologies Solutions Group Holdings Networks Dynamics Partners Ventures Analytics Logistics Media Studios Works Robotics Foods Energy Health'.split(' ')
const COMPANY_SUFFIX = ['Inc.', 'LLC', 'Ltd.', 'GmbH', 'Co.', 'Corp.', '']
const JOBS = 'Software Engineer|Product Manager|Data Analyst|UX Designer|DevOps Engineer|Account Executive|Marketing Manager|Customer Success Manager|QA Engineer|Data Scientist|Engineering Manager|Technical Writer|Sales Representative|HR Business Partner|Financial Analyst|Operations Manager|Security Engineer|Solutions Architect|Support Specialist|Chief Technology Officer|Office Manager|Recruiter|Frontend Developer|Backend Developer|Mobile Developer'.split('|')
const STREET_NAMES = 'Oak Maple Pine Cedar Elm Washington Lake Hill Park Main River Sunset Highland Church Mill Spring Forest Meadow Willow Chestnut Victoria King Queen Station Harbor Bridge'.split(' ')
const STREET_TYPES = 'Street Avenue Road Lane Drive Boulevard Way Court Place Terrace'.split(' ')
const CITIES = 'New York|London|Paris|Berlin|Tokyo|Toronto|Sydney|Madrid|Rome|Amsterdam|Lisbon|Dublin|Stockholm|Oslo|Copenhagen|Vienna|Zurich|Singapore|Seoul|Mumbai|Bangalore|São Paulo|Mexico City|Buenos Aires|Cape Town|Nairobi|Lagos|Cairo|Istanbul|Dubai|Austin|Chicago|San Francisco|Seattle|Boston|Denver|Vancouver|Melbourne|Auckland|Prague|Warsaw|Helsinki|Barcelona|Munich|Osaka'.split('|')
const COUNTRIES: [string, string, string][] = [
  ['United States', 'US', 'USD'], ['United Kingdom', 'GB', 'GBP'], ['Canada', 'CA', 'CAD'], ['Germany', 'DE', 'EUR'], ['France', 'FR', 'EUR'],
  ['Spain', 'ES', 'EUR'], ['Italy', 'IT', 'EUR'], ['Netherlands', 'NL', 'EUR'], ['Ireland', 'IE', 'EUR'], ['Portugal', 'PT', 'EUR'],
  ['Sweden', 'SE', 'SEK'], ['Norway', 'NO', 'NOK'], ['Denmark', 'DK', 'DKK'], ['Switzerland', 'CH', 'CHF'], ['Poland', 'PL', 'PLN'],
  ['Japan', 'JP', 'JPY'], ['South Korea', 'KR', 'KRW'], ['India', 'IN', 'INR'], ['Singapore', 'SG', 'SGD'], ['Australia', 'AU', 'AUD'],
  ['New Zealand', 'NZ', 'NZD'], ['Brazil', 'BR', 'BRL'], ['Mexico', 'MX', 'MXN'], ['Argentina', 'AR', 'ARS'], ['South Africa', 'ZA', 'ZAR'],
  ['Nigeria', 'NG', 'NGN'], ['Kenya', 'KE', 'KES'], ['Egypt', 'EG', 'EGP'], ['Turkey', 'TR', 'TRY'], ['United Arab Emirates', 'AE', 'AED'],
]
const DOMAINS = ['example.com', 'example.org', 'example.net', 'test.dev', 'mail.test']
const TLDS = ['com', 'io', 'dev', 'org', 'net', 'app', 'co']
const STATUSES = ['active', 'inactive', 'pending', 'suspended', 'archived']
const PRODUCT_ADJ = 'Ergonomic Wireless Compact Premium Smart Portable Recycled Handmade Rustic Sleek Durable Lightweight Organic Vintage Modern'.split(' ')
const PRODUCT_MAT = 'Steel Wooden Cotton Leather Bamboo Ceramic Glass Aluminium Wool Granite Linen Rubber'.split(' ')
const PRODUCT_NOUN = 'Keyboard Chair Lamp Backpack Mug Headphones Notebook Desk Bottle Speaker Jacket Watch Wallet Blanket Monitor Kettle Shoes Sunglasses Pillow Charger'.split(' ')
const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ')
const BROWSERS = [
  (v: number) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36`,
  (v: number) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${(v % 8) + 15}.0 Safari/605.1.15`,
  (v: number) => `Mozilla/5.0 (X11; Linux x86_64; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`,
  (v: number) => `Mozilla/5.0 (iPhone; CPU iPhone OS 17_${v % 6} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1`,
  (v: number) => `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Mobile Safari/537.36`,
]
/** Well-known test BINs so generated numbers are obviously not real cards. */
const TEST_CARD_PREFIXES: [string, number][] = [
  ['400000', 16], ['424242', 16], ['555555', 16], ['222300', 16], ['378282', 15], ['601111', 16],
]

// ---------- Schema ----------

export type FieldType =
  | 'uuid' | 'sequence' | 'firstName' | 'lastName' | 'fullName' | 'email' | 'username' | 'phone' | 'company' | 'jobTitle'
  | 'street' | 'city' | 'country' | 'countryCode' | 'zip' | 'latitude' | 'longitude' | 'url' | 'ipv4' | 'ipv6' | 'mac' | 'userAgent'
  | 'date' | 'datetime' | 'time' | 'integer' | 'float' | 'price' | 'boolean' | 'enum' | 'words' | 'sentence' | 'hexColor'
  | 'creditCard' | 'status' | 'productName' | 'currencyCode'

export interface FieldOptions {
  min?: number
  max?: number
  decimals?: number
  from?: string
  to?: string
  probability?: number
  values?: string
  start?: number
  words?: number
}

export interface Field {
  id: string
  name: string
  type: FieldType
  /** 0–100: chance this value is null. */
  nullPct: number
  options: FieldOptions
}

export type FieldGroup = 'Identity' | 'Person' | 'Location' | 'Internet' | 'Date & time' | 'Numbers' | 'Text' | 'Commerce'

export const FIELD_TYPES: { type: FieldType; label: string; group: FieldGroup; defaults?: FieldOptions }[] = [
  { type: 'uuid', label: 'UUID', group: 'Identity' },
  { type: 'sequence', label: 'Sequence', group: 'Identity', defaults: { start: 1 } },
  { type: 'firstName', label: 'First name', group: 'Person' },
  { type: 'lastName', label: 'Last name', group: 'Person' },
  { type: 'fullName', label: 'Full name', group: 'Person' },
  { type: 'email', label: 'Email', group: 'Person' },
  { type: 'username', label: 'Username', group: 'Person' },
  { type: 'phone', label: 'Phone', group: 'Person' },
  { type: 'jobTitle', label: 'Job title', group: 'Person' },
  { type: 'company', label: 'Company', group: 'Person' },
  { type: 'street', label: 'Street address', group: 'Location' },
  { type: 'city', label: 'City', group: 'Location' },
  { type: 'country', label: 'Country', group: 'Location' },
  { type: 'countryCode', label: 'Country code', group: 'Location' },
  { type: 'zip', label: 'ZIP / postcode', group: 'Location' },
  { type: 'latitude', label: 'Latitude', group: 'Location' },
  { type: 'longitude', label: 'Longitude', group: 'Location' },
  { type: 'url', label: 'URL', group: 'Internet' },
  { type: 'ipv4', label: 'IPv4', group: 'Internet' },
  { type: 'ipv6', label: 'IPv6', group: 'Internet' },
  { type: 'mac', label: 'MAC address', group: 'Internet' },
  { type: 'userAgent', label: 'User agent', group: 'Internet' },
  { type: 'hexColor', label: 'Hex colour', group: 'Internet' },
  { type: 'date', label: 'Date', group: 'Date & time', defaults: { from: '2020-01-01', to: '2026-12-31' } },
  { type: 'datetime', label: 'Date-time (ISO)', group: 'Date & time', defaults: { from: '2020-01-01', to: '2026-12-31' } },
  { type: 'time', label: 'Time', group: 'Date & time' },
  { type: 'integer', label: 'Integer', group: 'Numbers', defaults: { min: 0, max: 1000 } },
  { type: 'float', label: 'Decimal', group: 'Numbers', defaults: { min: 0, max: 100, decimals: 2 } },
  { type: 'boolean', label: 'Boolean', group: 'Numbers', defaults: { probability: 50 } },
  { type: 'enum', label: 'One of (enum)', group: 'Text', defaults: { values: 'red, green, blue' } },
  { type: 'status', label: 'Status', group: 'Text' },
  { type: 'words', label: 'Lorem words', group: 'Text', defaults: { words: 3 } },
  { type: 'sentence', label: 'Lorem sentence', group: 'Text' },
  { type: 'productName', label: 'Product name', group: 'Commerce' },
  { type: 'price', label: 'Price', group: 'Commerce', defaults: { min: 1, max: 500 } },
  { type: 'currencyCode', label: 'Currency code', group: 'Commerce' },
  { type: 'creditCard', label: 'Test card number (Luhn)', group: 'Commerce' },
]

export const fieldMeta = (t: FieldType) => FIELD_TYPES.find((f) => f.type === t)!

export type Value = string | number | boolean | null
export type Row = Value[]

// ---------- Luhn ----------

export function luhnCheckDigit(partial: string): number {
  let sum = 0
  for (let i = 0; i < partial.length; i++) {
    let d = Number(partial[partial.length - 1 - i])
    if (i % 2 === 0) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return (10 - (sum % 10)) % 10
}

export function luhnValid(num: string): boolean {
  const digits = num.replace(/[\s-]/g, '')
  if (!/^\d{2,}$/.test(digits)) return false
  return luhnCheckDigit(digits.slice(0, -1)) === Number(digits.at(-1))
}

// ---------- Generation ----------

interface RowCtx {
  first?: string
  last?: string
  country?: [string, string, string]
}

function parseDate(s: string | undefined, fallback: number): number {
  if (!s) return fallback
  const t = Date.parse(s)
  return Number.isNaN(t) ? fallback : t
}

/** Build a generator for one field. `rand()` is a float in [0, 1). */
function makeGenerator(field: Field, rand: () => number): (rowIndex: number, ctx: RowCtx) => Value {
  const int = (n: number) => Math.floor(rand() * n)
  const pick = <T,>(a: readonly T[]) => a[int(a.length)]
  const between = (min: number, max: number) => min + int(max - min + 1)
  const hex = (n: number) => {
    let s = ''
    for (let i = 0; i < n; i++) s += '0123456789abcdef'[int(16)]
    return s
  }
  const first = (c: RowCtx) => (c.first ??= pick(FIRST))
  const last = (c: RowCtx) => (c.last ??= pick(LAST))
  const country = (c: RowCtx) => (c.country ??= pick(COUNTRIES))
  const slug = (s: string) => s.normalize('NFD').replace(/[^\w]/g, '').toLowerCase()
  const o = field.options
  const lo = Math.min(o.min ?? 0, o.max ?? 0)
  const hi = Math.max(o.min ?? 0, o.max ?? 0)

  switch (field.type) {
    case 'uuid':
      return () => {
        const h = hex(32)
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[int(4)]}${h.slice(17, 20)}-${h.slice(20)}`
      }
    case 'sequence': {
      const start = Math.floor(o.start ?? 1)
      return (i) => start + i
    }
    case 'firstName':
      return (_, c) => first(c)
    case 'lastName':
      return (_, c) => last(c)
    case 'fullName':
      return (_, c) => `${first(c)} ${last(c)}`
    case 'email':
      return (_, c) => `${slug(first(c))}.${slug(last(c))}${int(3) === 0 ? int(100) : ''}@${pick(DOMAINS)}`
    case 'username':
      return (_, c) => `${slug(first(c))}${pick(['', '_', '.'])}${slug(last(c)).slice(0, between(1, 6))}${int(1000)}`
    case 'phone':
      return () => `+1-${between(200, 989)}-555-${String(int(10000)).padStart(4, '0')}`
    case 'company':
      return () => [pick(COMPANY_A), pick(COMPANY_B), pick(COMPANY_SUFFIX)].filter(Boolean).join(' ')
    case 'jobTitle':
      return () => pick(JOBS)
    case 'street':
      return () => `${between(1, 9999)} ${pick(STREET_NAMES)} ${pick(STREET_TYPES)}`
    case 'city':
      return () => pick(CITIES)
    case 'country':
      return (_, c) => country(c)[0]
    case 'countryCode':
      return (_, c) => country(c)[1]
    case 'currencyCode':
      return (_, c) => country(c)[2]
    case 'zip':
      return () => String(between(10000, 99999))
    case 'latitude':
      return () => Math.round((rand() * 180 - 90) * 1e6) / 1e6
    case 'longitude':
      return () => Math.round((rand() * 360 - 180) * 1e6) / 1e6
    case 'url':
      return () => `https://${slug(pick(COMPANY_A))}.${pick(TLDS)}/${pick(['', 'about', 'products', 'blog', 'docs', 'pricing'])}`
    case 'ipv4':
      return () => `${between(1, 223)}.${int(256)}.${int(256)}.${between(1, 254)}`
    case 'ipv6':
      return () => `2001:db8:${Array.from({ length: 6 }, () => hex(4).replace(/^0+(?=.)/, '')).join(':')}`
    case 'mac':
      return () => Array.from({ length: 6 }, (_, i) => (i === 0 ? ((int(256) & 0xfe) | 0x02).toString(16).padStart(2, '0') : hex(2))).join(':')
    case 'userAgent':
      return () => pick(BROWSERS)(between(110, 131))
    case 'hexColor':
      return () => `#${hex(6)}`
    case 'date':
    case 'datetime': {
      const from = parseDate(o.from, Date.UTC(2020, 0, 1))
      const to = Math.max(from, parseDate(o.to, Date.UTC(2026, 11, 31)) + (field.type === 'date' ? 0 : 86_399_999))
      return () => {
        const iso = new Date(from + Math.floor(rand() * (to - from + 1))).toISOString()
        return field.type === 'date' ? iso.slice(0, 10) : `${iso.slice(0, 19)}Z`
      }
    }
    case 'time':
      return () => [int(24), int(60), int(60)].map((n) => String(n).padStart(2, '0')).join(':')
    case 'integer':
      return () => between(Math.ceil(lo), Math.floor(hi))
    case 'float': {
      const d = Math.max(0, Math.min(10, Math.floor(o.decimals ?? 2)))
      const f = 10 ** d
      return () => Math.round((lo + rand() * (hi - lo)) * f) / f
    }
    case 'price':
      return () => Math.round((lo + rand() * (hi - lo)) * 100) / 100
    case 'boolean': {
      const p = Math.max(0, Math.min(100, o.probability ?? 50)) / 100
      return () => rand() < p
    }
    case 'enum': {
      const values = (o.values ?? '').split(',').map((s) => s.trim()).filter(Boolean)
      return () => (values.length ? pick(values) : null)
    }
    case 'status':
      return () => pick(STATUSES)
    case 'words': {
      const n = Math.max(1, Math.min(50, Math.floor(o.words ?? 3)))
      return () => Array.from({ length: n }, () => pick(LOREM)).join(' ')
    }
    case 'sentence':
      return () => {
        const s = Array.from({ length: between(6, 14) }, () => pick(LOREM)).join(' ')
        return `${s[0].toUpperCase()}${s.slice(1)}.`
      }
    case 'productName':
      return () => `${pick(PRODUCT_ADJ)} ${pick(PRODUCT_MAT)} ${pick(PRODUCT_NOUN)}`
    case 'creditCard':
      return () => {
        const [prefix, len] = pick(TEST_CARD_PREFIXES)
        let n = prefix
        while (n.length < len - 1) n += String(int(10))
        return n + luhnCheckDigit(n)
      }
  }
}

export const MAX_ROWS = 100_000

/** Generate rows deterministically from `seed`. */
export function generateRows(fields: Field[], count: number, seed: number): Row[] {
  const rand = createRng(seed)
  const gens = fields.map((f) => makeGenerator(f, rand))
  const nulls = fields.map((f) => Math.max(0, Math.min(100, f.nullPct)) / 100)
  const n = Math.max(0, Math.min(MAX_ROWS, Math.floor(count)))
  const rows: Row[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const ctx: RowCtx = {}
    const row: Row = new Array(fields.length)
    for (let j = 0; j < fields.length; j++) {
      // Always advance the generator so null % does not shift other columns.
      const v = gens[j](i, ctx)
      row[j] = nulls[j] > 0 && rand() < nulls[j] ? null : v
    }
    rows[i] = row
  }
  return rows
}

// ---------- Serialisation ----------

export type MockFormat = 'json' | 'ndjson' | 'csv' | 'sql'

const toObject = (names: string[], row: Row) => {
  const o: Record<string, Value> = {}
  for (let j = 0; j < names.length; j++) o[names[j]] = row[j]
  return o
}

export function csvCell(v: Value): string {
  if (v === null) return ''
  const s = String(v)
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export const sqlIdent = (name: string) => `"${name.replace(/"/g, '""')}"`

export function sqlValue(v: Value): string {
  if (v === null) return 'NULL'
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL'
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  return `'${v.replace(/'/g, "''")}'`
}

/** Field names, de-duplicated and defaulted so every column has a unique key. */
export function columnNames(fields: Field[]): string[] {
  const seen = new Map<string, number>()
  return fields.map((f, i) => {
    const base = f.name.trim() || `field_${i + 1}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return n ? `${base}_${n + 1}` : base
  })
}

export function serialize(fields: Field[], rows: Row[], format: MockFormat, table = 'mock_data'): string {
  const names = columnNames(fields)
  switch (format) {
    case 'json':
      return JSON.stringify(rows.map((r) => toObject(names, r)), null, 2)
    case 'ndjson':
      return rows.map((r) => JSON.stringify(toObject(names, r))).join('\n')
    case 'csv': {
      const lines = [names.map(csvCell).join(',')]
      for (const r of rows) lines.push(r.map(csvCell).join(','))
      return lines.join('\r\n')
    }
    case 'sql': {
      if (!rows.length) return ''
      const head = `INSERT INTO ${sqlIdent(table.trim() || 'mock_data')} (${names.map(sqlIdent).join(', ')}) VALUES`
      // Batch 500 rows per statement: fast to import and within common statement limits.
      const out: string[] = []
      for (let i = 0; i < rows.length; i += 500) {
        const values = rows.slice(i, i + 500).map((r) => `  (${r.map(sqlValue).join(', ')})`)
        out.push(`${head}\n${values.join(',\n')};`)
      }
      return out.join('\n\n')
    }
  }
}

export const MOCK_EXT: Record<MockFormat, string> = { json: 'json', ndjson: 'ndjson', csv: 'csv', sql: 'sql' }
