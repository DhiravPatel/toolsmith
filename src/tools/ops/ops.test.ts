import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { decodePem, fingerprint } from './cert'
import { SAMPLE_CERT as RSA } from './certSample'
import { contains, formatIp, parseIp, parseSubnet, splitSubnet } from './cidr'
import { CONFIG_FORMATS, convertConfig, parseConfig } from './config'
import { guessFormat } from './guessFormat'
import { dockerRunToCompose } from './docker'
import { compareEnv, envExample, parseEnv } from './env'
import { filterLogs, LEVELS, parseLogs } from './logs'
import { checkRange, explainRange, nextVersions } from './semver'

const CSR = `-----BEGIN CERTIFICATE REQUEST-----
MIIBAjCBqQIBADAaMRgwFgYDVQQDDA9hcGkuZXhhbXBsZS5jb20wWTATBgcqhkjO
PQIBBggqhkjOPQMBBwNCAARsBUlViBWG621X8yWFgKYDUDG53YDxMs4hDmCKbZCw
xshHA4H9mzItoRStSnXwUdqTtTUcfytWqfT/bYlJaAADoC0wKwYJKoZIhvcNAQkO
MR4wHDAaBgNVHREEEzARgg9hcGkuZXhhbXBsZS5jb20wCgYIKoZIzj0EAwIDSAAw
RQIgE/ZVVzsNmiplHpOISIkYZM7cQzT+9SMVQiAgimYNVbQCIQDvW2xQtCFB9VMs
/bf9G1RLbM878kXc6d6/3cZ5ybwGGw==
-----END CERTIFICATE REQUEST-----`
const RSA_SHA256 = 'E9:D4:EF:6B:93:C4:42:01:40:DE:09:51:53:6B:94:40:5F:B2:7D:64:D0:A3:78:BE:08:35:96:B7:9D:63:65:4E'
const RSA_SERIAL = '23B3CDF68FF85F64F371D7E352B6913E57AFE740'

describe('certificates', () => {
  it('reads what openssl wrote', async () => {
    const [c] = decodePem(RSA)
    expect(c.subject).toEqual([['Country', 'GB'], ['Organisation', 'Example Ltd'], ['Common name', 'example.com']])
    expect(c.names).toEqual(['example.com', '*.example.com', '10.0.0.1'])
    expect(c.key).toBe('RSA, 2048 bits')
    expect(c.signature).toBe('SHA-256 with RSA')
    expect(c.serial?.replace(/:/g, '')).toBe(RSA_SERIAL)
    expect(c.usages).toContain('Server authentication (TLS)')
    expect(c.selfIssued).toBe(true)
    // Beyond 2050, so this covers the four-digit-year format too.
    expect(c.notAfter!.getTime() - c.notBefore!.getTime()).toBe(36500 * 86400_000)
    expect(await fingerprint(c.der, 'SHA-256')).toBe(RSA_SHA256)
  })
  it('reads chains and requests', () => {
    expect(decodePem(`${RSA}\n${RSA}`)).toHaveLength(2)
    const [r] = decodePem(CSR)
    expect(r).toMatchObject({ type: 'Certificate request', key: 'Elliptic curve, P-256', names: ['api.example.com'] })
  })
  it('explains bad input', () => {
    expect(() => decodePem('hello')).toThrow(/BEGIN CERTIFICATE/)
    expect(() => decodePem('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----')).toThrow(/private key/)
    expect(() => decodePem('-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----')).toThrow(/damaged/)
  })
})

describe('subnets', () => {
  it('works out an IPv4 network', () => {
    expect(parseSubnet('192.168.1.130/26')).toMatchObject({ network: '192.168.1.128', broadcast: '192.168.1.191', mask: '255.255.255.192', wildcard: '0.0.0.63', firstHost: '192.168.1.129', lastHost: '192.168.1.190', usable: 62n, kind: 'Private' })
  })
  it('handles the edges', () => {
    expect(parseSubnet('10.0.0.0/31')).toMatchObject({ usable: 2n, broadcast: null, firstHost: '10.0.0.0' })
    expect(parseSubnet('10.0.0.1')).toMatchObject({ prefix: 32, usable: 1n })
    expect(parseSubnet('0.0.0.0/0')).toMatchObject({ mask: '0.0.0.0', total: 2n ** 32n, kind: 'Public' })
    expect(parseSubnet('10.0.0.5 255.255.255.0').prefix).toBe(24)
  })
  it('handles IPv6', () => {
    expect(parseSubnet('2001:db8::1/64')).toMatchObject({ network: '2001:db8::', last: '2001:db8::ffff:ffff:ffff:ffff', total: 2n ** 64n, kind: 'Documentation' })
    for (const ip of ['::', '::1', 'fe80::1', '1:0:0:2::3', '2001:db8:1:1:1:1:1:1']) expect(formatIp(parseIp(ip).value, 6)).toBe(ip)
    expect(formatIp(parseIp('::ffff:1.2.3.4').value, 6)).toBe('::ffff:102:304')
  })
  it('splits and tests membership', () => {
    const s = parseSubnet('10.0.0.0/24')
    expect(splitSubnet(s, 26).subnets.map((x) => x.network)).toEqual(['10.0.0.0', '10.0.0.64', '10.0.0.128', '10.0.0.192'])
    expect(splitSubnet(parseSubnet('10.0.0.0/8'), 32)).toMatchObject({ total: 2n ** 24n })
    expect([contains(s, '10.0.0.255'), contains(s, '10.0.1.0'), contains(s, '::1')]).toEqual([true, false, false])
  })
  it.each(['10.0.0.256', '10.0.0.1/33', '1::2::3', 'abc', '10.0.0.1 255.0.255.0', '10.01.0.1'])('rejects %s', (s) => expect(() => parseSubnet(s)).toThrow())
})

describe('config conversion', () => {
  const value = { name: 'api', port: 8080, debug: false, db: { host: 'localhost', tags: ['a', 'b'] } }
  it('round-trips the structured formats', () => {
    for (const f of ['yaml', 'toml'] as const) expect(parseConfig(convertConfig(JSON.stringify(value), 'json', f).text, f)).toEqual(value)
  })
  it('flattens for .env and .properties', () => {
    expect(convertConfig('{"db":{"hostName":"x y"},"n":1}', 'json', 'env').text).toBe('DB_HOST_NAME="x y"\nN=1\n')
    expect(convertConfig(JSON.stringify(value), 'json', 'properties').text).toBe('name=api\nport=8080\ndebug=false\ndb.host=localhost\ndb.tags=a,b\n')
    expect(parseConfig('db.host=x\n# c\ndb.port : 1', 'properties')).toMatchObject({ db: { host: 'x' } })
    expect(parseConfig('a=1\na.b=2', 'properties')).toEqual({ a: '1', 'a.b': '2' })
  })
  it('tells you about lost data', () => {
    expect(convertConfig('{"a":null,"b":1}', 'json', 'toml')).toMatchObject({ text: 'b = 1\n', notes: [expect.stringMatching(/no null/)] })
    expect(() => convertConfig('[1]', 'json', 'toml')).toThrow(/named keys/)
    expect(() => parseConfig('a = ', 'toml')).toThrow(/line 1/)
  })
  it('guesses the format', () => {
    const samples = { json: '{"a":1}', yaml: 'a: 1\nb:\n  - 2', toml: '[server]\nport = 1', env: 'API_KEY=x\nexport B=2', properties: 'app.name=x' }
    for (const { value: f } of CONFIG_FORMATS) expect(guessFormat(samples[f])).toBe(f)
  })
})

describe('.env', () => {
  it('reads quotes, comments and multi-line values', () => {
    const r = parseEnv('A=1 # note\nexport B="x # y\\n"\nC=\'$raw\'\nD="one\ntwo"\nE=\n# F=1\nA=2\nbad line')
    expect(Object.fromEntries(r.entries.map((e) => [e.key, e.value]))).toEqual({ A: '2', B: 'x # y\n', C: '$raw', D: 'one\ntwo', E: '' })
    expect(r.duplicates).toEqual(['A'])
    expect(r.problems).toEqual(['Line 9 is not KEY=value.'])
  })
  it('compares two files, missing keys first', () => {
    const rows = compareEnv(parseEnv('A=1\nB=2\nC=3').entries, parseEnv('A=1\nB=9\nD=4').entries)
    expect(rows.map((r) => [r.key, r.status])).toEqual([['C', 'missing-right'], ['D', 'missing-left'], ['B', 'changed'], ['A', 'same']])
    expect(envExample('SECRET=abc')).toBe('SECRET=\n')
  })
})

describe('docker run → compose', () => {
  it('converts a typical command', () => {
    const { yaml } = dockerRunToCompose(`docker run -d --name db \\
      -p 5432:5432 -e POSTGRES_PASSWORD='p w' -v pgdata:/var/lib/postgresql/data -v ./init:/init:ro --restart=unless-stopped --health-cmd "pg_isready" postgres:16 -c shared_buffers=256MB`)
    expect(parse(yaml)).toEqual({
      services: { db: { image: 'postgres:16', container_name: 'db', restart: 'unless-stopped', ports: ['5432:5432'], environment: ['POSTGRES_PASSWORD=p w'], volumes: ['pgdata:/var/lib/postgresql/data', './init:/init:ro'], command: ['-c', 'shared_buffers=256MB'], healthcheck: { test: ['CMD-SHELL', 'pg_isready'] } } },
      volumes: { pgdata: { external: true, name: 'pgdata' } },
    })
  })
  it('keeps port pairs as text in YAML 1.1 too', () => expect(dockerRunToCompose('docker run -p 22:22 x').yaml).toMatch(/"22:22"|'22:22'/))
  it('handles joined flags and networks', () => {
    const { yaml, warnings } = dockerRunToCompose('sudo docker run -it --rm --network web --network-alias a -w/app node:22 npm test')
    expect(parse(yaml)).toMatchObject({ services: { node: { stdin_open: true, tty: true, working_dir: '/app', networks: { web: { aliases: ['a'] } }, command: ['npm', 'test'] } }, networks: { web: { external: true } } })
    expect(warnings.join()).toMatch(/--rm/)
  })
  it.each([['docker build .', /docker run/], ['docker run -d', /image/], ['docker run --wat x y', /--wat/]])('explains %s', (s, e) => expect(() => dockerRunToCompose(s)).toThrow(e))
})

describe('semver', () => {
  it('checks a list against a range', () => {
    const r = checkRange('^1.2.0', '1.1.0 1.2.0, v1.9.3\n2.0.0 1.5.0-beta.1 nope', false)
    expect(r.rows.filter((x) => x.matches).map((x) => x.version)).toEqual(['1.9.3', '1.2.0'])
    expect(r.best).toBe('1.9.3')
    expect(r.rows.at(-1)).toMatchObject({ input: 'nope', version: null })
    expect(() => checkRange('abc', '', false)).toThrow(/not a version range/)
  })
  it.each([['^1.2.3', '2.0.0'], ['~1.2.3', '1.3.0'], ['^0.2.3', '0.3.0'], ['^0.0.3', 'only 0.0.3'], ['~1', '2.0.0'], ['^0', '1.0.0']])('explains %s', (r, s) => expect(explainRange(r)).toContain(s))
  it('lists the next versions', () => expect(nextVersions('1.2.3').map((x) => x.version)).toEqual(['1.2.4', '1.3.0', '2.0.0', '1.2.4-0']))
})

describe('logs', () => {
  const text = [
    '{"level":50,"time":1773480413000,"msg":"db down","code":"E1"}',
    'web-1  | {"severity":"INFO","message":"started"}',
    'ts=2026-03-14T09:26:53Z level=warn msg="slow \\"query\\"" ms=812',
    '2026-03-14 09:26:54 ERROR Unhandled exception',
    '    at main (app.js:1:1)',
    'plain line',
  ].join('\n')
  const logs = parseLogs(text)
  it('understands several formats', () => {
    expect(logs.map((l) => [l.level, l.message.split('\n')[0]])).toEqual([['error', 'db down'], ['info', 'started'], ['warn', 'slow "query"'], ['error', 'ERROR Unhandled exception'], ['other', 'plain line']])
    expect(logs[0]).toMatchObject({ time: '2026-03-14T09:26:53.000Z', fields: { code: 'E1' } })
    expect(logs[3].message).toContain('at main')
  })
  it('filters by level, word and -word', () => {
    expect(filterLogs(logs, ['error'], '')).toHaveLength(2)
    expect(filterLogs(logs, LEVELS, 'error -main')).toHaveLength(0)
    expect(filterLogs(logs, LEVELS, '812')).toHaveLength(1)
  })
})
