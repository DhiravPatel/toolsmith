import { describe, expect, it } from 'vitest'
import { b64urlEncode, b64urlEncodeText, decodeJwt, describeClaims, relativeTime, signHmac, tokenTimeStatus, verifyJwt, type DecodedJwt } from './jwt'
import { bytesToBase64, utf8Encode } from './base64Lib'

// The canonical jwt.io HS256 example (secret "your-256-bit-secret").
const JWT_IO =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'

const decoded = (t: string): DecodedJwt => {
  const r = decodeJwt(t)
  if (!r.ok) throw new Error(r.error)
  return r.jwt
}

describe('decodeJwt', () => {
  it('decodes header and payload', () => {
    const j = decoded(JWT_IO)
    expect(j.header.value).toEqual({ alg: 'HS256', typ: 'JWT' })
    expect(j.payload.value).toEqual({ sub: '1234567890', name: 'John Doe', iat: 1516239022 })
  })
  it('strips Bearer prefix and whitespace', () => {
    expect(decoded(`Bearer ${JWT_IO.slice(0, 20)}\n${JWT_IO.slice(20)}  `).token).toBe(JWT_IO)
  })
  it('rejects wrong part counts and JWE', () => {
    expect(decodeJwt('a.b').ok).toBe(false)
    const jwe = decodeJwt('a.b.c.d.e')
    expect(!jwe.ok && jwe.error).toMatch(/JWE/)
  })
  it('reports bad parts individually', () => {
    const j = decoded(`${b64urlEncodeText('{"alg":"HS256"}')}.${b64urlEncodeText('not json')}.sig`)
    expect(j.header.error).toBeNull()
    expect(j.payload.error).toMatch(/not valid JSON/)
    expect(decoded(`${b64urlEncodeText('[1]')}.e30.x`).header.error).toMatch(/not an object/)
  })
  it('decodes UTF-8 claims', () => {
    const j = decoded(`${b64urlEncodeText('{"alg":"none"}')}.${b64urlEncodeText('{"name":"Zoë 😀"}')}.`)
    expect(j.payload.value?.name).toBe('Zoë 😀')
  })
})

describe('claims & time', () => {
  const now = Date.UTC(2026, 0, 1, 12)
  const s = (ms: number) => Math.floor(ms / 1000)
  it('relativeTime', () => {
    expect(relativeTime(now + 3 * 3_600_000, now)).toBe('in 3 hours')
    expect(relativeTime(now - 2 * 86_400_000, now)).toBe('2 days ago')
    expect(relativeTime(now + 10_000, now)).toBe('just now')
    expect(relativeTime(now - 60_000, now)).toBe('1 minute ago')
  })
  it('status: valid / expired / not yet valid / no expiry', () => {
    expect(tokenTimeStatus({ exp: s(now + 3_600_000) }, now)).toEqual({ status: 'valid', message: 'Expires in 1 hour' })
    expect(tokenTimeStatus({ exp: s(now - 2 * 86_400_000) }, now).status).toBe('expired')
    expect(tokenTimeStatus({ nbf: s(now + 86_400_000), exp: s(now + 2 * 86_400_000) }, now).status).toBe('not-yet-valid')
    expect(tokenTimeStatus({}, now).status).toBe('no-expiry')
  })
  it('describes registered claims with dates', () => {
    const rows = describeClaims({ iss: 'me', exp: s(now - 7_200_000), nbf: s(now - 10_000_000), iat: 1516239022, custom: { a: 1 } }, now)
    const exp = rows.find((r) => r.key === 'exp')!
    expect(exp.info).toMatch(/Expiration/)
    expect(exp.relative).toBe('expired 2 hours ago')
    expect(exp.badge).toBe('Expired')
    expect(rows.find((r) => r.key === 'iat')!.date).toBe('2018-01-18T01:30:22Z')
    expect(rows.find((r) => r.key === 'nbf')!.badge).toBe('Active')
    expect(rows.find((r) => r.key === 'custom')!.display).toBe('{"a":1}')
  })
})

describe('HMAC verification', () => {
  it('verifies the jwt.io example', async () => {
    expect(await verifyJwt(decoded(JWT_IO), { secret: 'your-256-bit-secret' })).toEqual({ status: 'verified', alg: 'HS256' })
    expect((await verifyJwt(decoded(JWT_IO), { secret: 'wrong' })).status).toBe('invalid')
  })
  it('supports base64-encoded secrets', async () => {
    const b64 = bytesToBase64(utf8Encode('your-256-bit-secret'))
    expect((await verifyJwt(decoded(JWT_IO), { secret: b64, secretBase64: true })).status).toBe('verified')
    expect((await verifyJwt(decoded(JWT_IO), { secret: '***', secretBase64: true })).status).toBe('key-error')
  })
  it.each(['HS256', 'HS384', 'HS512'] as const)('signs and verifies %s', async (alg) => {
    const token = await signHmac({ typ: 'JWT' }, { sub: 'x', n: 1 }, alg, 's3cret')
    const j = decoded(token)
    expect(j.header.value).toEqual({ typ: 'JWT', alg })
    expect((await verifyJwt(j, { secret: 's3cret' })).status).toBe('verified')
    const tampered = decoded(token.replace(/\.([^.]+)\./, `.${b64urlEncodeText('{"sub":"y","n":1}')}.`))
    expect((await verifyJwt(tampered, { secret: 's3cret' })).status).toBe('invalid')
  })
  it('flags alg none and unsupported algs', async () => {
    expect((await verifyJwt(decoded(`${b64urlEncodeText('{"alg":"none"}')}.e30.`), {})).status).toBe('none')
    expect(await verifyJwt(decoded(`${b64urlEncodeText('{"alg":"EdDSA"}')}.e30.AA`), {})).toEqual({ status: 'unsupported', alg: 'EdDSA' })
  })
  it('refuses an empty signing secret', async () => {
    await expect(signHmac({}, {}, 'HS256', '')).rejects.toThrow(/secret/)
  })
})

// ---------------------------------------------------- asymmetric algorithms

const pem = (der: ArrayBuffer) => `-----BEGIN PUBLIC KEY-----\n${bytesToBase64(new Uint8Array(der), { wrap: true })}\n-----END PUBLIC KEY-----`

async function signWith(alg: string, privateKey: CryptoKey, params: AlgorithmIdentifier | RsaPssParams | EcdsaParams) {
  const input = `${b64urlEncodeText(JSON.stringify({ alg, typ: 'JWT', kid: 'k1' }))}.${b64urlEncodeText('{"sub":"42"}')}`
  const sig = new Uint8Array(await crypto.subtle.sign(params, privateKey, utf8Encode(input)))
  return `${input}.${b64urlEncode(sig)}`
}

describe('asymmetric verification', () => {
  it('RS256 with PEM and JWK (incl. JWKS and private JWK)', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
    const token = await signWith('RS256', kp.privateKey, 'RSASSA-PKCS1-v1_5')
    const spki = pem(await crypto.subtle.exportKey('spki', kp.publicKey))
    expect((await verifyJwt(decoded(token), { publicKey: spki })).status).toBe('verified')
    const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey)
    expect((await verifyJwt(decoded(token), { publicKey: JSON.stringify(jwk) })).status).toBe('verified')
    expect((await verifyJwt(decoded(token), { publicKey: JSON.stringify({ keys: [{ ...jwk, kid: 'k1' }] }) })).status).toBe('verified')
    const priv = await crypto.subtle.exportKey('jwk', kp.privateKey)
    expect((await verifyJwt(decoded(token), { publicKey: JSON.stringify(priv) })).status).toBe('verified')
    const tampered = token.slice(0, -4) + (token.endsWith('AAAA') ? 'BBBB' : 'AAAA')
    expect((await verifyJwt(decoded(tampered), { publicKey: spki })).status).toBe('invalid')
  })

  it('PS384', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-384' }, true, ['sign', 'verify'])
    const token = await signWith('PS384', kp.privateKey, { name: 'RSA-PSS', saltLength: 48 })
    const spki = pem(await crypto.subtle.exportKey('spki', kp.publicKey))
    expect((await verifyJwt(decoded(token), { publicKey: spki })).status).toBe('verified')
  })

  it.each([
    ['ES256', 'P-256', 'SHA-256'],
    ['ES384', 'P-384', 'SHA-384'],
    ['ES512', 'P-521', 'SHA-512'],
  ])('%s', async (alg, curve, hash) => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: curve }, true, ['sign', 'verify'])
    const token = await signWith(alg, kp.privateKey, { name: 'ECDSA', hash })
    const spki = pem(await crypto.subtle.exportKey('spki', kp.publicKey))
    expect((await verifyJwt(decoded(token), { publicKey: spki })).status).toBe('verified')
  })

  it('explains unusable keys', async () => {
    const token = `${b64urlEncodeText('{"alg":"RS256"}')}.e30.AAAA`
    const check = async (publicKey: string) => {
      const r = await verifyJwt(decoded(token), { publicKey })
      return r.status === 'key-error' ? r.message : r.status
    }
    expect(await check('')).toMatch(/Paste the public key/)
    expect(await check('-----BEGIN RSA PUBLIC KEY-----\nAAAA\n-----END RSA PUBLIC KEY-----')).toMatch(/PKCS#1/)
    expect(await check('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----')).toMatch(/private key/)
    expect(await check('-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----')).toMatch(/certificate/)
    expect(await check('{"kty":"EC"}')).toMatch(/needs an RSA key/)
    expect(await check('{oops')).toMatch(/not valid JSON/)
  })
})
