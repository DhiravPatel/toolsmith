import { describe, expect, it } from 'vitest'
import { harSample, KUBE_ENV_SAMPLE, KUBE_SAMPLE, OPENAPI_SAMPLE, SECRETS_SAMPLE } from './dailySamples'
import { GIT_RECIPES } from './gitRecipes'
import { cleanHar, parseHar, toCurl } from './har'
import { readSecrets, secretsToEnv, writeSecret } from './kube'
import { endpointCurl, readApi } from './openapi'
import { fillRecipe, searchRecipes } from './recipe'
import { hideSecrets, type SecretGroup } from './secrets'
import { decodedText, decodeStack, loadMap, parseFrame } from './stack'
import { STACK_MAP, STACK_SAMPLE } from './stackSample'

describe('recipes', () => {
  it('fills names in and quotes them for the shell', () => {
    expect(fillRecipe('git restore {file}', { file: 'a b.ts' }, true)).toBe("git restore 'a b.ts'")
    expect(fillRecipe('git commit -m "{message}"', { message: 'say "$(rm)"' }, true)).toBe('git commit -m "say \\"\\$(rm)\\""')
    expect(fillRecipe('SELECT {a} FROM {b}', { a: 'x' })).toBe('SELECT x FROM {b}')
    expect(fillRecipe('git push origin {tag}; x', { tag: 'v1; ls' }, true)).toBe("git push origin 'v1; ls'; x")
  })
  it('finds by meaning and ranks title matches first', () => {
    expect(searchRecipes(GIT_RECIPES, 'undo commit')[0].id).toMatch(/undo/)
    expect(searchRecipes(GIT_RECIPES, 'squash')[0].id).toBe('squash')
    expect(searchRecipes(GIT_RECIPES, 'zzz')).toEqual([])
    expect(new Set(GIT_RECIPES.map((r) => r.id)).size).toBe(GIT_RECIPES.length)
  })
})

const ALL: SecretGroup[] = ['secrets', 'personal', 'network']
const clean = (s: string) => hideSecrets(s, ALL).text
describe('secret remover', () => {
  it('cleans the sample and leaves the rest readable', () => {
    const r = hideSecrets(SECRETS_SAMPLE, ALL)
    for (const s of ['Tr0ub4dor', 'IOSFODNN7', '9f8e7d6c', 'ada@', 'eyJ', '4111', '203.0.113', '/Users/ada']) expect(r.text).not.toContain(s)
    for (const s of ['postgres://app:[PASSWORD_1]@db.internal:5432/shop', '"region": "eu-west-1"', '"apiKey": "[SECRET_1]"', 'src/pay.ts:42:11', '/Users/[HOME_1]/shop']) expect(r.text).toContain(s)
    expect(r.text.match(/\[EMAIL_1\]/g)).toHaveLength(2)
    expect(r.found.find((f) => f.label === 'Card number')?.line).toBe(6)
  })
  it('knows common shapes', () => {
    const cases = ['ghp_' + 'a1B2'.repeat(9), 'xoxb-' + '1234567890-abcdef', 'sk_live_' + 'abcdefgh12345678', 'sk-ant-' + 'api03-abcdefghij12345', 'AIza' + 'x'.repeat(35), 'glpat-' + 'abcdefghij1234567890', 'npm_' + 'a'.repeat(36)]
    for (const c of cases) expect(clean(`use ${c} now`)).toMatch(/^use \[\w+_1\] now$/)
    expect(clean('-----BEGIN RSA PRIVATE KEY-----\nabc\ndef\n-----END RSA PRIVATE KEY-----\nend')).toBe('[PRIVATE_KEY_1]\nend')
  })
  it('reads assignments in many styles', () => {
    expect(clean('DB_PASSWORD=hunter22')).toBe('DB_PASSWORD=[SECRET_1]')
    expect(clean("password: 'a b c'")).toBe("password: '[SECRET_1]'")
    expect(clean("'secret' => \"ab;cd\"")).toBe("'secret' => \"[SECRET_1]\"")
    expect(clean('?token=abcd1234&x=1')).toBe('?token=[SECRET_1]&x=1')
    expect(clean('Cookie: a=1; sid=xyz')).toBe('Cookie: [COOKIE_1]')
    expect(clean('Authorization: Basic YWRhOnBhc3M=')).toBe('Authorization: Basic [AUTH_1]')
    expect(clean('redis://:longpass@cache:6379')).toBe('redis://:[PASSWORD_1]@cache:6379')
    expect(clean('--password=secret99 --x')).toBe('--password=[SECRET_1] --x')
  })
  it('leaves ordinary text alone', () => {
    for (const s of ['version 1.2.3', 'const token = process.env.API_TOKEN', 'PASSWORD=${DB_PASS}', 'password: ********', 'order 1234567890123', 'at 2026-03-14 09:26:53', 'http://127.0.0.1:3000', 'the token was refreshed', 'build 10.2.300.4', '/Users/Shared/x']) expect(clean(s)).toBe(s)
  })
  it('only hides the chosen groups, and is stable when run again', () => {
    expect(hideSecrets('a@b.co 10.1.2.3', ['personal']).text).toBe('[EMAIL_1] 10.1.2.3')
    const once = clean(SECRETS_SAMPLE)
    expect(clean(once)).toBe(once)
  })
  it('stays fast on a large log', () => {
    const big = SECRETS_SAMPLE.repeat(2000)
    const t = performance.now()
    expect(hideSecrets(big, ALL).found.length).toBeGreaterThan(10_000)
    expect(performance.now() - t).toBeLessThan(5000)
    const t2 = performance.now()
    clean('a'.repeat(200_000))
    clean('1 '.repeat(100_000))
    expect(performance.now() - t2).toBeLessThan(3000)
  })
})

describe('network capture', () => {
  const har = parseHar(harSample())
  it('summarises the capture', () => {
    expect(har.requests).toHaveLength(9)
    expect(har.requests[0]).toMatchObject({ host: 'shop.example.com', path: '/', type: 'Page', start: 0 })
    expect(har.findings.join(' ')).toMatch(/1 request failed.*422.*1 request got no answer.*2 requests waited.*1 address was fetched more than once.*1 response is larger/)
    expect(() => parseHar('{}')).toThrow(/not a network capture/)
    expect(() => parseHar('{')).toThrow(/cut short/)
  })
  it('writes cURL', () => {
    expect(toCurl(har.requests[7])).toBe(`curl https://api.example.com/v1/orders \\\n  -H 'Accept: */*' \\\n  -H 'Authorization: Bearer sample-token' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"productId":1,"quantity":0}'`)
    expect(toCurl({ ...har.requests[0], method: 'DELETE' })).toMatch(/^curl -X DELETE /)
  })
  it('removes everything private from the shared copy', () => {
    const raw = JSON.parse(harSample())
    const e = raw.log.entries[0]
    e.request.url = 'https://a.com/x?access_token=TOPSECRET&page=2#id_token=TOPSECRET'
    e.request.queryString = [{ name: 'access_token', value: 'TOPSECRET' }]
    e.request.cookies = [{ name: 's', value: 'TOPSECRET' }]
    e.request.headers.push({ name: 'Cookie', value: 'TOPSECRET' }, { name: 'X-Api-Key', value: 'TOPSECRET' }, { name: 'Referer', value: 'https://a.com/?token=TOPSECRET' })
    e.response.headers.push({ name: 'Set-Cookie', value: 'TOPSECRET' })
    e.response.redirectURL = 'https://a.com/?code=TOPSECRET'
    e.response.content.text = 'TOPSECRET'
    e._webSocketMessages = [{ data: 'TOPSECRET' }]
    raw.log.pages = [{ title: 'https://a.com/?session=TOPSECRET' }]
    const out = cleanHar(JSON.stringify(raw))
    expect(out).not.toContain('TOPSECRET')
    expect(out).not.toContain('sample-token')
    expect(out).toContain('page=2')
    expect(parseHar(out).requests).toHaveLength(9)
  })
})

describe('stack traces', () => {
  it('reads each browser’s format', () => {
    expect(parseFrame('    at t (https://a.com/app.js?v=2:1:20)')).toMatchObject({ name: 't', file: 'https://a.com/app.js?v=2', line: 1, column: 20 })
    expect(parseFrame('    at https://a.com/app.js:3:4')).toMatchObject({ name: null, line: 3, column: 4 })
    expect(parseFrame('t@https://a.com/app.js:1:20')).toMatchObject({ name: 't', column: 20 })
    expect(parseFrame('@https://a.com/app.js:1:20')).toMatchObject({ name: null })
    expect(parseFrame('at async x.y (C:\\a\\b.js:1:2)')).toMatchObject({ name: 'x.y', file: 'C:\\a\\b.js' })
    expect(parseFrame('TypeError: bad thing')).toBeNull()
  })
  it('decodes a real build back to its source', () => {
    const rows = decodeStack(STACK_SAMPLE, [loadMap('app.min.js.map', STACK_MAP)])
    const first = rows.find((r) => r.source)!
    expect(first).toMatchObject({ source: 'src/cart.ts', line: 8, name: 'lineTotal' })
    expect(first.code.find((c) => c.line === 8)?.text).toContain('item.price!.amount * quantity')
    expect(decodedText(rows)).toMatch(/at cartTotal \(src\/cart\.ts:12:\d+\)[\s\S]*at showTotal \(src\/checkout\.ts:4/)
  })
  it('says which map is missing', () => {
    expect(decodeStack('at t (https://a.com/x.js:1:2)', [])[0].problem).toBe('Add x.js.map to decode this line')
    expect(decodeStack('at a (node:internal/x:1:2)', [])[0].problem).toBeNull()
    expect(() => loadMap('a.map', '{}')).toThrow(/not a source map/)
  })
})

describe('OpenAPI', () => {
  const api = readApi(OPENAPI_SAMPLE)
  const get = (id: string) => api.endpoints.find((e) => e.id === id)!
  it('reads endpoints, shared parameters and combined schemas', () => {
    expect(api.endpoints.map((e) => e.id)).toEqual(['get /products', 'post /orders', 'get /orders/{orderId}', 'delete /orders/{orderId}'])
    expect(get('get /orders/{orderId}').params[0]).toMatchObject({ name: 'orderId', where: 'path', required: true })
    expect(get('post /orders').body?.example).toMatchObject({ email: 'ada@example.com', items: [{ quantity: 1 }] })
    expect(Object.keys(get('post /orders').responses[0].example as object)).toEqual(['email', 'note', 'items', 'id', 'status', 'placedAt'])
    expect(get('post /orders').body?.fields.map((f) => `${f.depth}${f.name}${f.required ? '!' : ''}`)).toEqual(['0email!', '0note', '0items!', '1productId!', '1quantity!'])
    expect(get('get /products').responses[0].fields[0].name).toBe('id')
  })
  it('writes cURL', () => {
    expect(endpointCurl(get('get /products'), api.server)).toBe("curl 'https://api.example.com/v1/products?limit=20' \\\n  -H 'Authorization: Bearer YOUR_TOKEN'")
    expect(endpointCurl(get('delete /orders/{orderId}'), api.server)).toMatch(/^curl -X DELETE https:\/\/api\.example\.com\/v1\/orders\/018f/)
  })
  it('reads Swagger 2, and schemas that contain themselves', () => {
    const s = readApi(JSON.stringify({ swagger: '2.0', host: 'a.com', basePath: '/v2', schemes: ['http'], paths: { '/t': { post: { parameters: [{ in: 'body', name: 'b', schema: { $ref: '#/definitions/Tree' } }], responses: { 200: { description: 'ok', schema: { $ref: '#/definitions/Tree' } } } }, get: { parameters: [{ in: 'query', name: 'q', type: 'string', required: true }], responses: {} } } }, definitions: { Tree: { type: 'object', properties: { id: { type: 'integer', readOnly: true }, name: { type: 'string' }, children: { type: 'array', items: { $ref: '#/definitions/Tree' } } } } } }))
    expect(s.server).toBe('http://a.com/v2')
    const post = s.endpoints.find((e) => e.method === 'POST')!
    expect(post.body?.example).toEqual({ name: 'text', children: [] })
    expect(post.responses[0].example).toEqual({ id: 1, name: 'text', children: [] })
    expect(endpointCurl(s.endpoints.find((e) => e.method === 'GET')!, s.server)).toBe("curl 'http://a.com/v2/t?q=text'")
  })
  it('explains other files', () => {
    expect(() => readApi('a: 1')).toThrow(/not an OpenAPI file/)
    expect(() => readApi('openapi: 3.0.0\npaths: {}')).toThrow(/no endpoints/)
  })
})

describe('Kubernetes Secrets', () => {
  it('reads values, and writes them back', () => {
    const s = readSecrets(KUBE_SAMPLE)
    expect(s[0]).toMatchObject({ name: 'api-secrets', namespace: 'shop' })
    expect(s[0].entries[0].value).toBe('postgres://app:pass@db:5432/shop')
    for (const plain of [true, false]) {
      const w = writeSecret(KUBE_ENV_SAMPLE + 'UNI="naïve ☕\\nline 2"\nNUM=0123\n', { name: 'x', namespace: '', plain })
      expect(w.notes).toEqual([])
      const back = readSecrets(w.text)[0].entries
      expect(back.map((e) => e.value)).toEqual(['postgres://app:pass@db:5432/shop', 'redis://cache:6379', 'Hello, world', 'naïve ☕\nline 2', '0123'])
    }
  })
  it('handles lists, binary values and mistakes', () => {
    const list = readSecrets('kind: List\nitems:\n- kind: Secret\n  metadata: {name: a}\n  data: {k: /w==}\n- kind: ConfigMap')
    expect(list[0].entries[0].value).toBeNull()
    expect(secretsToEnv(list)).toContain('# k is a binary file')
    expect(secretsToEnv(readSecrets(KUBE_SAMPLE))).toContain('REDIS_URL=redis://cache:6379')
    expect(() => readSecrets('kind: ConfigMap')).toThrow(/no Secret/)
    expect(writeSecret('A=1', { name: 'Bad_Name', namespace: '', plain: false }).notes[0]).toMatch(/lower-case/)
  })
})
