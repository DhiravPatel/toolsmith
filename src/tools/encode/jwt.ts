/** JWT decoding, claim explanation and Web Crypto signature verification/signing. */
import { base64ToBytes, bytesToBase64, utf8DecodeStrict, utf8Encode } from './base64Lib'

export type JsonObject = Record<string, unknown>

export interface PartResult {
  raw: string
  value: JsonObject | null
  error: string | null
}

export interface DecodedJwt {
  token: string
  header: PartResult
  payload: PartResult
  signature: string
  /** Bytes of "header.payload" (what is signed). */
  signingInput: string
}

export type DecodeJwtResult = { ok: true; jwt: DecodedJwt } | { ok: false; error: string }

export const b64urlEncode = (bytes: Uint8Array) => bytesToBase64(bytes, { urlSafe: true })
export const b64urlEncodeText = (text: string) => b64urlEncode(utf8Encode(text))

function decodePart(raw: string, name: string): PartResult {
  if (!raw) return { raw, value: null, error: `The ${name} is empty.` }
  const r = base64ToBytes(raw)
  if (!r.ok) return { raw, value: null, error: `The ${name} is not valid base64url: ${r.error}` }
  const text = utf8DecodeStrict(r.bytes)
  if (text === null) return { raw, value: null, error: `The ${name} is not UTF-8 text.` }
  try {
    const value: unknown = JSON.parse(text)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { raw, value: null, error: `The ${name} is JSON but not an object.` }
    return { raw, value: value as JsonObject, error: null }
  } catch (e) {
    return { raw, value: null, error: `The ${name} is not valid JSON: ${e instanceof Error ? e.message : String(e)}` }
  }
}

/** Parse a compact JWS. Accepts surrounding whitespace and a "Bearer " prefix. */
export function decodeJwt(input: string): DecodeJwtResult {
  const token = input.trim().replace(/^bearer\s+/i, '').replace(/\s+/g, '')
  if (!token) return { ok: false, error: 'Paste a JWT to decode it.' }
  const parts = token.split('.')
  if (parts.length === 5) return { ok: false, error: 'This looks like an encrypted token (JWE, 5 parts). Its payload can only be read with the decryption key.' }
  if (parts.length !== 3) return { ok: false, error: `A JWT has 3 parts separated by dots (header.payload.signature); this has ${parts.length}.` }
  const [h, p, s] = parts
  return { ok: true, jwt: { token, header: decodePart(h, 'header'), payload: decodePart(p, 'payload'), signature: s, signingInput: `${h}.${p}` } }
}

// ------------------------------------------------------------------ claims

export const CLAIM_INFO: Record<string, string> = {
  iss: 'Issuer — who created and signed this token.',
  sub: 'Subject — whom the token refers to (usually a user id).',
  aud: 'Audience — the recipient(s) the token is intended for.',
  exp: 'Expiration time — the token must not be accepted after this.',
  nbf: 'Not before — the token must not be accepted before this.',
  iat: 'Issued at — when the token was created.',
  jti: 'JWT ID — a unique identifier, used to prevent replay.',
  auth_time: 'Time the user authenticated.',
  azp: 'Authorized party — the client the token was issued to.',
  scope: 'Scopes granted to the token.',
  nonce: 'Value binding the token to a client session (OpenID Connect).',
  sid: 'Session id.',
  name: 'Full name of the user.',
  email: "User's email address.",
  email_verified: 'Whether the email address has been verified.',
  roles: 'Roles assigned to the subject.',
  updated_at: 'Time the user profile was last updated.',
}

export const HEADER_INFO: Record<string, string> = {
  alg: 'Algorithm used to sign the token.',
  typ: 'Media type of the token (usually JWT).',
  kid: 'Key id — which key was used to sign.',
  cty: 'Content type of the payload.',
  jku: 'URL of the JWK set holding the signing key.',
  x5t: 'SHA-1 thumbprint of the signing certificate.',
}

export const TIME_CLAIMS = new Set(['exp', 'nbf', 'iat', 'auth_time', 'updated_at'])

/** "in 3 hours" / "2 days ago" / "just now". */
export function relativeTime(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs
  const abs = Math.abs(diff)
  if (abs < 45_000) return 'just now'
  const units: [number, string][] = [
    [365 * 86_400_000, 'year'],
    [30 * 86_400_000, 'month'],
    [7 * 86_400_000, 'week'],
    [86_400_000, 'day'],
    [3_600_000, 'hour'],
    [60_000, 'minute'],
  ]
  for (const [ms, name] of units) {
    if (abs >= ms * 0.95 || name === 'minute') {
      const n = Math.max(1, Math.round(abs / ms))
      const label = `${n} ${name}${n === 1 ? '' : 's'}`
      return diff > 0 ? `in ${label}` : `${label} ago`
    }
  }
  return 'just now'
}

export type TokenStatus = 'valid' | 'expired' | 'not-yet-valid' | 'no-expiry'

export interface TimeStatus {
  status: TokenStatus
  message: string
}

const asSeconds = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function tokenTimeStatus(payload: JsonObject, nowMs: number): TimeStatus {
  const exp = asSeconds(payload.exp)
  const nbf = asSeconds(payload.nbf)
  if (nbf !== null && nbf * 1000 > nowMs) return { status: 'not-yet-valid', message: `Not valid yet — becomes valid ${relativeTime(nbf * 1000, nowMs)}` }
  if (exp !== null && exp * 1000 <= nowMs) return { status: 'expired', message: `Expired ${relativeTime(exp * 1000, nowMs)}` }
  if (exp !== null) return { status: 'valid', message: `Expires ${relativeTime(exp * 1000, nowMs)}` }
  return { status: 'no-expiry', message: 'No expiry (exp) claim — the token never expires' }
}

export interface ClaimRow {
  key: string
  value: unknown
  display: string
  info?: string
  date?: string
  relative?: string
  tone?: 'success' | 'danger' | 'warning'
  badge?: string
}

export function describeClaims(payload: JsonObject, nowMs: number): ClaimRow[] {
  return Object.entries(payload).map(([key, value]) => {
    const row: ClaimRow = { key, value, display: typeof value === 'string' ? value : JSON.stringify(value), info: CLAIM_INFO[key] }
    const secs = TIME_CLAIMS.has(key) ? asSeconds(value) : null
    if (secs !== null) {
      const ms = secs * 1000
      const d = new Date(ms)
      if (!Number.isNaN(d.getTime())) {
        row.date = d.toISOString().replace('.000Z', 'Z')
        const rel = relativeTime(ms, nowMs)
        if (key === 'exp') {
          const expired = ms <= nowMs
          row.relative = expired ? `expired ${rel}` : `expires ${rel}`
          row.tone = expired ? 'danger' : 'success'
          row.badge = expired ? 'Expired' : 'Valid'
        } else if (key === 'nbf') {
          const pending = ms > nowMs
          row.relative = pending ? `valid ${rel}` : `valid since ${rel}`
          row.tone = pending ? 'warning' : 'success'
          row.badge = pending ? 'Not yet valid' : 'Active'
        } else {
          row.relative = rel
          if (key === 'iat' && ms > nowMs + 60_000) {
            row.tone = 'warning'
            row.badge = 'In the future'
          }
        }
      }
    }
    return row
  })
}

// ------------------------------------------------------------- algorithms

type Family = 'HS' | 'RS' | 'PS' | 'ES'
export interface AlgSpec {
  family: Family
  hash: 'SHA-256' | 'SHA-384' | 'SHA-512'
  bits: 256 | 384 | 512
}

export function algSpec(alg: string): AlgSpec | null {
  const m = /^(HS|RS|PS|ES)(256|384|512)$/.exec(alg)
  if (!m) return null
  const bits = Number(m[2]) as 256 | 384 | 512
  return { family: m[1] as Family, hash: `SHA-${bits}` as AlgSpec['hash'], bits }
}

const CURVES: Record<number, string> = { 256: 'P-256', 384: 'P-384', 512: 'P-521' }

function importParams(spec: AlgSpec): RsaHashedImportParams | EcKeyImportParams | HmacImportParams {
  switch (spec.family) {
    case 'HS':
      return { name: 'HMAC', hash: spec.hash }
    case 'RS':
      return { name: 'RSASSA-PKCS1-v1_5', hash: spec.hash }
    case 'PS':
      return { name: 'RSA-PSS', hash: spec.hash }
    case 'ES':
      return { name: 'ECDSA', namedCurve: CURVES[spec.bits] }
  }
}

function signParams(spec: AlgSpec): AlgorithmIdentifier | RsaPssParams | EcdsaParams {
  switch (spec.family) {
    case 'HS':
      return 'HMAC'
    case 'RS':
      return 'RSASSA-PKCS1-v1_5'
    case 'PS':
      return { name: 'RSA-PSS', saltLength: spec.bits / 8 }
    case 'ES':
      return { name: 'ECDSA', hash: spec.hash }
  }
}

export class KeyError extends Error {}

export function secretBytes(secret: string, base64: boolean): Uint8Array<ArrayBuffer> {
  if (!base64) return utf8Encode(secret)
  const r = base64ToBytes(secret)
  if (!r.ok) throw new KeyError(`The secret is not valid Base64: ${r.error}`)
  return r.bytes
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const m = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/.exec(pem)
  if (!m) throw new KeyError('Malformed PEM: expected "-----BEGIN PUBLIC KEY-----" … "-----END PUBLIC KEY-----".')
  const label = m[1]
  if (label === 'RSA PUBLIC KEY') throw new KeyError('PKCS#1 "RSA PUBLIC KEY" isn\'t supported by Web Crypto. Convert it to SPKI ("BEGIN PUBLIC KEY"), e.g. `openssl rsa -RSAPublicKey_in -in key.pem -pubout`.')
  if (label === 'CERTIFICATE') throw new KeyError('This is an X.509 certificate. Extract its public key first, e.g. `openssl x509 -in cert.pem -pubkey -noout`.')
  if (label.includes('PRIVATE')) throw new KeyError('This is a private key. Paste the matching public key (BEGIN PUBLIC KEY) to verify.')
  if (label !== 'PUBLIC KEY') throw new KeyError(`Unsupported PEM type "${label}". Use an SPKI public key (BEGIN PUBLIC KEY).`)
  const r = base64ToBytes(m[2])
  if (!r.ok) throw new KeyError(`The PEM body is not valid Base64: ${r.error}`)
  return r.bytes
}

const PRIVATE_JWK_FIELDS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k']

function pickJwk(json: unknown, header: JsonObject, spec: AlgSpec): JsonWebKey {
  if (!json || typeof json !== 'object') throw new KeyError('The JWK must be a JSON object.')
  let jwk = json as JsonObject
  if (Array.isArray(jwk.keys)) {
    const keys = jwk.keys as JsonObject[]
    const kty = spec.family === 'ES' ? 'EC' : 'RSA'
    const found = (typeof header.kid === 'string' && keys.find((k) => k.kid === header.kid)) || keys.find((k) => k.kty === kty)
    if (!found) throw new KeyError(`No suitable key in the JWK set${typeof header.kid === 'string' ? ` (looked for kid "${header.kid}")` : ''}.`)
    jwk = found
  }
  const expectedKty = spec.family === 'ES' ? 'EC' : 'RSA'
  if (jwk.kty !== expectedKty) throw new KeyError(`The JWK has kty "${String(jwk.kty)}" but ${spec.family}${spec.bits} needs an ${expectedKty} key.`)
  const clean: JsonObject = { ...jwk }
  for (const f of PRIVATE_JWK_FIELDS) delete clean[f]
  delete clean.key_ops
  delete clean.use
  delete clean.alg
  clean.ext = true
  return clean as JsonWebKey
}

async function importVerifyKey(spec: AlgSpec, key: VerifyKey, header: JsonObject): Promise<CryptoKey> {
  const params = importParams(spec)
  if (spec.family === 'HS') {
    if (key.secret === undefined) throw new KeyError('Enter the shared secret.')
    const bytes = secretBytes(key.secret, Boolean(key.secretBase64))
    return crypto.subtle.importKey('raw', bytes, params, false, ['verify'])
  }
  const text = (key.publicKey ?? '').trim()
  if (!text) throw new KeyError('Paste the public key (PEM or JWK).')
  try {
    if (text.startsWith('{')) {
      let json: unknown
      try {
        json = JSON.parse(text)
      } catch (e) {
        throw new KeyError(`The JWK is not valid JSON: ${e instanceof Error ? e.message : String(e)}`)
      }
      return await crypto.subtle.importKey('jwk', pickJwk(json, header, spec), params, false, ['verify'])
    }
    return await crypto.subtle.importKey('spki', pemToDer(text), params, false, ['verify'])
  } catch (e) {
    if (e instanceof KeyError) throw e
    throw new KeyError(`The key couldn't be imported for ${spec.family}${spec.bits}: ${e instanceof Error ? e.message : String(e)}`)
  }
}

export interface VerifyKey {
  secret?: string
  secretBase64?: boolean
  publicKey?: string
}

export type VerifyStatus =
  | { status: 'verified'; alg: string }
  | { status: 'invalid'; alg: string }
  | { status: 'none' }
  | { status: 'unsupported'; alg: string }
  | { status: 'key-error'; alg: string; message: string }
  | { status: 'malformed'; message: string }

export async function verifyJwt(jwt: DecodedJwt, key: VerifyKey): Promise<VerifyStatus> {
  const header = jwt.header.value
  if (!header) return { status: 'malformed', message: 'The header could not be decoded.' }
  const alg = typeof header.alg === 'string' ? header.alg : ''
  if (alg.toLowerCase() === 'none') return { status: 'none' }
  const spec = algSpec(alg)
  if (!spec) return { status: 'unsupported', alg: alg || '(missing)' }
  const sig = base64ToBytes(jwt.signature)
  if (!sig.ok) return { status: 'malformed', message: `The signature is not valid base64url: ${sig.error}` }
  let cryptoKey: CryptoKey
  try {
    cryptoKey = await importVerifyKey(spec, key, header)
  } catch (e) {
    return { status: 'key-error', alg, message: e instanceof Error ? e.message : String(e) }
  }
  try {
    const ok = await crypto.subtle.verify(signParams(spec), cryptoKey, sig.bytes, utf8Encode(jwt.signingInput))
    return ok ? { status: 'verified', alg } : { status: 'invalid', alg }
  } catch {
    return { status: 'invalid', alg }
  }
}

export type HmacAlg = 'HS256' | 'HS384' | 'HS512'

/** Sign header + payload with an HMAC secret. The header's alg is set to `alg`. */
export async function signHmac(header: JsonObject, payload: JsonObject, alg: HmacAlg, secret: string, secretBase64 = false): Promise<string> {
  const spec = algSpec(alg)!
  const bytes = secretBytes(secret, secretBase64)
  if (bytes.length === 0) throw new KeyError('Enter a secret to sign with.')
  const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: spec.hash }, false, ['sign'])
  const input = `${b64urlEncodeText(JSON.stringify({ ...header, alg }))}.${b64urlEncodeText(JSON.stringify(payload))}`
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8Encode(input)))
  return `${input}.${b64urlEncode(sig)}`
}
