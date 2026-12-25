/** cURL command → request → client code. Pure. */
import { shellWords } from '@/lib/shell'

export interface CurlRequest {
  method: string
  url: string
  headers: [string, string][]
  body: string | null
  form: { name: string; value: string; file: boolean }[]
  user: string | null
  insecure: boolean
  follow: boolean
  warnings: string[]
}

const WITH_VALUE: Record<string, string> = {
  '-X': 'request', '-H': 'header', '-d': 'data', '-F': 'form', '-u': 'user', '-A': 'user-agent', '-e': 'referer', '-b': 'cookie',
  '-o': 'output', '-m': 'max-time', '-x': 'proxy', '-c': 'cookie-jar', '-w': 'write-out', '-T': 'upload-file', '-E': 'cert', '-r': 'range',
}
const FLAGS: Record<string, string> = { '-G': 'get', '-I': 'head', '-k': 'insecure', '-L': 'location', '-s': '', '-S': '', '-v': '', '-i': '', '-f': '', '-g': '', '-N': '', '-O': '', '-#': '', '-4': '', '-6': '' }
const LONG_VALUE = new Set([...Object.values(WITH_VALUE), 'url', 'data-raw', 'data-binary', 'data-ascii', 'data-urlencode', 'json', 'form-string', 'connect-timeout', 'retry', 'retry-delay', 'cacert', 'key', 'resolve', 'oauth2-bearer', 'limit-rate', 'http2-prior-knowledge-host'])
const IGNORED = new Set(['output', 'write-out', 'cookie-jar', 'retry', 'retry-delay', 'limit-rate', 'connect-timeout', 'max-time'])
const UNSUPPORTED = new Set(['proxy', 'cert', 'cacert', 'key', 'resolve', 'upload-file'])

const has = (headers: [string, string][], name: string) => headers.some(([k]) => k.toLowerCase() === name)

export function parseCurl(input: string): CurlRequest {
  const words = shellWords(input.trim().replace(/^\$\s+/, ''))
  if (!/^curl(\.exe)?$/i.test(words[0] ?? '')) throw new Error('The command should start with "curl".')
  const headers: [string, string][] = []
  const data: string[] = []
  const form: CurlRequest['form'] = []
  const warnings: string[] = []
  let method = ''
  let url = ''
  let user: string | null = null
  let get = false
  let head = false
  let json = false
  let insecure = false
  let follow = false

  const apply = (name: string, v: string) => {
    switch (name) {
      case 'request': method = v.toUpperCase(); break
      case 'url': url = v; break
      case 'header': {
        const i = v.indexOf(':')
        if (i > 0) headers.push([v.slice(0, i).trim(), v.slice(i + 1).trim()])
        else if (v.endsWith(';')) headers.push([v.slice(0, -1).trim(), ''])
        break
      }
      case 'data': case 'data-ascii': case 'data-binary':
        if (v.startsWith('@')) warnings.push(`The body comes from the file "${v.slice(1)}". Load it yourself in the generated code.`)
        data.push(v)
        break
      case 'data-raw': data.push(v); break
      case 'json': json = true; data.push(v); break
      case 'data-urlencode': {
        const i = v.indexOf('=')
        data.push(i < 0 ? encodeURIComponent(v) : i === 0 ? encodeURIComponent(v.slice(1)) : `${v.slice(0, i)}=${encodeURIComponent(v.slice(i + 1))}`)
        break
      }
      case 'form': case 'form-string': {
        const i = v.indexOf('=')
        const raw = v.slice(i + 1)
        const file = name === 'form' && /^[@<]/.test(raw)
        form.push({ name: v.slice(0, i), value: file ? raw.slice(1).replace(/;.*$/, '') : raw, file })
        break
      }
      case 'user': user = v; break
      case 'oauth2-bearer': headers.push(['Authorization', `Bearer ${v}`]); break
      case 'user-agent': headers.push(['User-Agent', v]); break
      case 'referer': headers.push(['Referer', v]); break
      case 'range': headers.push(['Range', `bytes=${v}`]); break
      case 'cookie':
        if (v.includes('=')) headers.push(['Cookie', v])
        else warnings.push(`Cookies are read from the file "${v}", which is not included.`)
        break
      case 'get': get = true; break
      case 'head': head = true; break
      case 'insecure': insecure = true; break
      case 'location': follow = true; break
      default:
        if (UNSUPPORTED.has(name)) warnings.push(`--${name} is not carried over.`)
        else if (!IGNORED.has(name) && name && !/^(silent|show-error|verbose|include|fail|compressed|globoff|http\d.*|no-buffer|progress-bar|remote-name|tlsv.*|fail-with-body)$/.test(name)) warnings.push(`--${name} was ignored.`)
    }
  }

  for (let i = 1; i < words.length; i++) {
    const w = words[i]
    const next = (flag: string) => {
      if (i + 1 >= words.length) throw new Error(`${flag} needs a value after it.`)
      return words[++i]
    }
    if (w.startsWith('--')) {
      const name = w.slice(2)
      apply(name, LONG_VALUE.has(name) ? next(w) : '')
    } else if (/^-./.test(w)) {
      // Short flags can be joined: -sSL, -XPOST, -kH 'a: b'
      for (let j = 1; j < w.length; j++) {
        const f = `-${w[j]}`
        if (WITH_VALUE[f]) {
          apply(WITH_VALUE[f], j + 1 < w.length ? w.slice(j + 1) : next(f))
          break
        }
        if (f in FLAGS) apply(FLAGS[f], '')
        else warnings.push(`${f} was ignored.`)
      }
    } else if (!url) url = w
    else warnings.push(`Only the first URL is converted. "${w}" was skipped.`)
  }

  if (!url) throw new Error('There is no URL in this command.')
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(url)) url = `http://${url}`
  let body = data.length ? data.join('&') : null
  if (get && body !== null) {
    url += (url.includes('?') ? '&' : '?') + body
    body = null
  }
  if (json) {
    if (!has(headers, 'content-type')) headers.push(['Content-Type', 'application/json'])
    if (!has(headers, 'accept')) headers.push(['Accept', 'application/json'])
  } else if (body !== null && !has(headers, 'content-type')) headers.push(['Content-Type', 'application/x-www-form-urlencoded'])
  if (!method) method = head ? 'HEAD' : body !== null || form.length ? 'POST' : 'GET'
  return { method, url, headers, body, form, user, insecure, follow, warnings }
}

export type CurlTarget = 'fetch' | 'axios' | 'python' | 'go' | 'php'
export const CURL_TARGETS: { value: CurlTarget; label: string; file: string }[] = [
  { value: 'fetch', label: 'fetch', file: 'request.js' },
  { value: 'axios', label: 'Axios', file: 'request.js' },
  { value: 'python', label: 'Python', file: 'request.py' },
  { value: 'go', label: 'Go', file: 'main.go' },
  { value: 'php', label: 'PHP', file: 'request.php' },
]

const js = (s: string) => `'${JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`
const dq = (s: string) => JSON.stringify(s)
const phpQ = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

function jsonBody(r: CurlRequest): unknown {
  if (!r.body || !r.headers.some(([k, v]) => k.toLowerCase() === 'content-type' && /json/i.test(v))) return undefined
  try {
    const value: unknown = JSON.parse(r.body)
    // Big integers would change value when re-serialised, so keep the raw text.
    return /\d{16,}/.test(r.body) ? undefined : value
  } catch {
    return undefined
  }
}

/** A JS object literal: unquoted keys where possible. */
function jsLiteral(v: unknown, pad: string): string {
  const inner = `${pad}  `
  if (typeof v === 'string') return js(v)
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + jsLiteral(x, inner)).join(',\n')},\n${pad}]` : '[]'
  if (v && typeof v === 'object') {
    const e = Object.entries(v)
    return e.length ? `{\n${e.map(([k, x]) => `${inner}${/^[A-Za-z_$][\w$]*$/.test(k) && k !== '__proto__' ? k : js(k)}: ${jsLiteral(x, inner)}`).join(',\n')},\n${pad}}` : '{}'
  }
  return String(v)
}

function pyLiteral(v: unknown, pad: string): string {
  const inner = `${pad}    `
  if (v === null) return 'None'
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  if (typeof v === 'string') return dq(v)
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + pyLiteral(x, inner)).join(',\n')},\n${pad}]` : '[]'
  if (typeof v === 'object') {
    const e = Object.entries(v as object)
    return e.length ? `{\n${e.map(([k, x]) => `${inner}${dq(k)}: ${pyLiteral(x, inner)}`).join(',\n')},\n${pad}}` : '{}'
  }
  return String(v)
}

/** Repeated headers are joined, as HTTP allows. Multipart sets its own type. */
function headerMap(r: CurlRequest): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of r.headers) {
    if (r.form.length && k.toLowerCase() === 'content-type') continue
    const existing = Object.keys(out).find((x) => x.toLowerCase() === k.toLowerCase())
    if (existing) out[existing] += `${k.toLowerCase() === 'cookie' ? '; ' : ', '}${v}`
    else out[k] = v
  }
  return out
}

const basic = (user: string) => btoa(String.fromCharCode(...new TextEncoder().encode(user.includes(':') ? user : `${user}:`)))

export function generateCode(r: CurlRequest, target: CurlTarget): string {
  const headers = headerMap(r)
  const parsed = jsonBody(r)
  if (target === 'python') return python(r, headers, parsed)
  if (r.user !== null && !(target === 'axios' || target === 'php') && !Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) headers.Authorization = `Basic ${basic(r.user)}`
  if (target === 'go') return go(r, headers)
  if (target === 'php') return php(r, headers)

  const pre: string[] = []
  if (r.form.length) {
    pre.push('const form = new FormData()')
    for (const f of r.form) pre.push(f.file ? `form.append(${js(f.name)}, file) // a File or Blob for ${JSON.stringify(f.value)}` : `form.append(${js(f.name)}, ${js(f.value)})`)
    pre.push('')
  }
  const opts: string[] = []
  const hasHeaders = Object.keys(headers).length > 0
  if (target === 'fetch') {
    if (r.method !== 'GET') opts.push(`method: ${js(r.method)}`)
    if (hasHeaders) opts.push(`headers: ${jsLiteral(headers, '  ')}`)
    if (r.form.length) opts.push('body: form')
    else if (r.body !== null) opts.push(parsed !== undefined ? `body: JSON.stringify(${jsLiteral(parsed, '  ')})` : `body: ${js(r.body)}`)
    const call = opts.length ? `fetch(${js(r.url)}, {\n${opts.map((o) => `  ${o},`).join('\n')}\n})` : `fetch(${js(r.url)})`
    return [...pre, `const response = await ${call}`, '', "if (!response.ok) throw new Error(`Request failed: ${response.status}`)", r.method === 'HEAD' ? 'console.log(Object.fromEntries(response.headers))' : 'const data = await response.text()', ''].join('\n')
  }
  opts.push(`method: ${js(r.method.toLowerCase())}`, `url: ${js(r.url)}`)
  if (hasHeaders) opts.push(`headers: ${jsLiteral(headers, '  ')}`)
  if (r.user !== null) {
    const [u, ...p] = r.user.split(':')
    opts.push(`auth: { username: ${js(u)}, password: ${js(p.join(':'))} }`)
  }
  if (r.form.length) opts.push('data: form')
  else if (r.body !== null) opts.push(`data: ${parsed !== undefined ? jsLiteral(parsed, '  ') : js(r.body)}`)
  return ["import axios from 'axios'", '', ...pre, `const { data } = await axios({\n${opts.map((o) => `  ${o},`).join('\n')}\n})`, ''].join('\n')
}

function python(r: CurlRequest, headers: Record<string, string>, parsed: unknown): string {
  const args = [dq(r.url)]
  const pre: string[] = []
  if (Object.keys(headers).length) {
    pre.push(`headers = ${pyLiteral(headers, '')}`)
    args.push('headers=headers')
  }
  if (r.form.length) {
    const files = r.form.filter((f) => f.file)
    const fields = r.form.filter((f) => !f.file)
    // (None, value) makes requests send plain fields as multipart too.
    pre.push(`files = [\n${[...files.map((f) => `    (${dq(f.name)}, open(${dq(f.value)}, "rb")),`), ...fields.map((f) => `    (${dq(f.name)}, (None, ${dq(f.value)})),`)].join('\n')}\n]`)
    args.push('files=files')
  } else if (parsed !== undefined) {
    pre.push(`payload = ${pyLiteral(parsed, '')}`)
    args.push('json=payload')
  } else if (r.body !== null) {
    pre.push(`payload = ${dq(r.body)}`)
    args.push('data=payload.encode("utf-8")')
  }
  if (r.user !== null) {
    const [u, ...p] = r.user.split(':')
    args.push(`auth=(${dq(u)}, ${dq(p.join(':'))})`)
  }
  if (r.insecure) args.push('verify=False')
  const std = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(r.method)
  const call = std ? `requests.${r.method.toLowerCase()}(` : `requests.request(\n    ${dq(r.method)},`
  return ['import requests', '', ...pre, ...(pre.length ? [''] : []), `response = ${call}\n${args.map((a) => `    ${a},`).join('\n')}\n)`, 'response.raise_for_status()', 'print(response.text)', ''].join('\n')
}

function go(r: CurlRequest, headers: Record<string, string>): string {
  const imports = new Set(['fmt', 'io', 'net/http'])
  const lines: string[] = []
  let body = 'nil'
  if (r.form.length) {
    imports.add('bytes').add('mime/multipart')
    lines.push('\tvar buf bytes.Buffer', '\tform := multipart.NewWriter(&buf)')
    r.form.forEach((f, i) => {
      if (f.file) {
        imports.add('os')
        lines.push(`\tfile${i}, err := os.Open(${dq(f.value)})`, '\tif err != nil {', '\t\tpanic(err)', '\t}', `\tdefer file${i}.Close()`, `\tpart${i}, err := form.CreateFormFile(${dq(f.name)}, ${dq(f.value.split('/').pop()!)})`, '\tif err != nil {', '\t\tpanic(err)', '\t}', `\tio.Copy(part${i}, file${i})`)
      } else lines.push(`\tform.WriteField(${dq(f.name)}, ${dq(f.value)})`)
    })
    lines.push('\tform.Close()', '')
    body = '&buf'
  } else if (r.body !== null) {
    imports.add('strings')
    lines.push(`\tbody := strings.NewReader(${r.body.includes('`') ? dq(r.body) : `\`${r.body}\``})`)
    body = 'body'
  }
  lines.push(`\treq, err := http.NewRequest(${dq(r.method)}, ${dq(r.url)}, ${body})`, '\tif err != nil {', '\t\tpanic(err)', '\t}')
  for (const [k, v] of Object.entries(headers)) lines.push(`\treq.Header.Set(${dq(k)}, ${dq(v)})`)
  if (r.form.length) lines.push('\treq.Header.Set("Content-Type", form.FormDataContentType())')
  let client = 'http.DefaultClient'
  if (r.insecure) {
    imports.add('crypto/tls')
    lines.push('', '\tclient := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}}')
    client = 'client'
  }
  lines.push('', `\tres, err := ${client}.Do(req)`, '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tdefer res.Body.Close()', '', '\tout, err := io.ReadAll(res.Body)', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tfmt.Println(res.Status, string(out))')
  return `package main\n\nimport (\n${[...imports].sort().map((x) => `\t${dq(x)}`).join('\n')}\n)\n\nfunc main() {\n${lines.join('\n')}\n}\n`
}

function php(r: CurlRequest, headers: Record<string, string>): string {
  const o: string[] = [`    CURLOPT_URL => ${phpQ(r.url)},`, '    CURLOPT_RETURNTRANSFER => true,', `    CURLOPT_CUSTOMREQUEST => ${phpQ(r.method)},`]
  if (r.method === 'HEAD') o.push('    CURLOPT_NOBODY => true,')
  const h = Object.entries(headers)
  if (h.length) o.push(`    CURLOPT_HTTPHEADER => [\n${h.map(([k, v]) => `        ${phpQ(`${k}: ${v}`)},`).join('\n')}\n    ],`)
  if (r.user !== null) o.push(`    CURLOPT_USERPWD => ${phpQ(r.user)},`)
  if (r.form.length) o.push(`    CURLOPT_POSTFIELDS => [\n${r.form.map((f) => `        ${phpQ(f.name)} => ${f.file ? `new CURLFile(${phpQ(f.value)})` : phpQ(f.value)},`).join('\n')}\n    ],`)
  else if (r.body !== null) o.push(`    CURLOPT_POSTFIELDS => ${phpQ(r.body)},`)
  if (r.follow) o.push('    CURLOPT_FOLLOWLOCATION => true,')
  if (r.insecure) o.push('    CURLOPT_SSL_VERIFYPEER => false,')
  return `<?php\n\n$ch = curl_init();\ncurl_setopt_array($ch, [\n${o.join('\n')}\n]);\n\n$response = curl_exec($ch);\nif ($response === false) {\n    throw new RuntimeException(curl_error($ch));\n}\ncurl_close($ch);\n\necho $response;\n`
}
