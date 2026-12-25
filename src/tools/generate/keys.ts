/** Key pairs from the browser's own Web Crypto, exported as PEM, JWK and OpenSSH. */
export type KeyKind = 'ed25519' | 'p256' | 'p384' | 'rsa2048' | 'rsa4096'
export const KEY_KINDS: { value: KeyKind; label: string; use: string }[] = [
  { value: 'ed25519', label: 'Ed25519', use: 'A good default for SSH and new systems. Small and fast.' },
  { value: 'p256', label: 'ECDSA P-256', use: 'For signing tokens with ES256.' },
  { value: 'p384', label: 'ECDSA P-384', use: 'For signing tokens with ES384.' },
  { value: 'rsa2048', label: 'RSA 2048', use: 'For signing tokens with RS256, and for older systems.' },
  { value: 'rsa4096', label: 'RSA 4096', use: 'A larger RSA key. It can take a few seconds to make.' },
]

export interface KeyPairText {
  publicPem: string
  privatePem: string
  publicJwk: string
  privateJwk: string
  ssh: string
  /** Private key in a form ssh reads. */
  sshPrivate: string
}

const b64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''))
const pem = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${b64(new Uint8Array(der)).match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----\n`
const fromB64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

function sshString(b: Uint8Array): number[] {
  return [b.length >>> 24, (b.length >>> 16) & 255, (b.length >>> 8) & 255, b.length & 255, ...b]
}
/** SSH integers are signed, so a leading 1 bit needs a zero byte before it. */
const mpint = (b: Uint8Array) => sshString(b[0] & 0x80 ? Uint8Array.from([0, ...b]) : b)

export function sshPublicKey(jwk: JsonWebKey, comment = 'toolsmith'): string {
  const t = (s: string) => sshString(new TextEncoder().encode(s))
  let type: string
  let body: number[]
  if (jwk.kty === 'OKP') [type, body] = ['ssh-ed25519', sshString(fromB64Url(jwk.x!))]
  else if (jwk.kty === 'RSA') [type, body] = ['ssh-rsa', [...mpint(fromB64Url(jwk.e!)), ...mpint(fromB64Url(jwk.n!))]]
  else {
    const curve = jwk.crv === 'P-256' ? 'nistp256' : 'nistp384'
    type = `ecdsa-sha2-${curve}`
    body = [...t(curve), ...sshString(Uint8Array.from([4, ...fromB64Url(jwk.x!), ...fromB64Url(jwk.y!)]))]
  }
  return `${type} ${b64(Uint8Array.from([...t(type), ...body]))} ${comment}\n`
}

/** Unencrypted openssh-key-v1 container for Ed25519. RSA and ECDSA work as PEM. */
function sshPrivateEd25519(jwk: JsonWebKey, comment = 'toolsmith'): string {
  const t = (s: string) => sshString(new TextEncoder().encode(s))
  const pub = fromB64Url(jwk.x!)
  const check = [...crypto.getRandomValues(new Uint8Array(4))]
  const secret = [...check, ...check, ...t('ssh-ed25519'), ...sshString(pub), ...sshString(Uint8Array.from([...fromB64Url(jwk.d!), ...pub])), ...t(comment)]
  for (let i = 1; secret.length % 8; i++) secret.push(i)
  const publicBlob = Uint8Array.from([...t('ssh-ed25519'), ...sshString(pub)])
  const all = Uint8Array.from([...new TextEncoder().encode('openssh-key-v1\0'), ...t('none'), ...t('none'), ...t(''), 0, 0, 0, 1, ...sshString(publicBlob), ...sshString(Uint8Array.from(secret))])
  return pem('OPENSSH PRIVATE KEY', all.buffer).replace(/\n{2,}/g, '\n')
}

export async function generateKeys(kind: KeyKind): Promise<KeyPairText> {
  const algo: RsaHashedKeyGenParams | EcKeyGenParams | { name: 'Ed25519' } =
    kind === 'ed25519' ? { name: 'Ed25519' }
    : kind.startsWith('p') ? { name: 'ECDSA', namedCurve: kind === 'p256' ? 'P-256' : 'P-384' }
    : { name: 'RSASSA-PKCS1-v1_5', modulusLength: kind === 'rsa2048' ? 2048 : 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
  let pair: CryptoKeyPair
  try {
    pair = (await crypto.subtle.generateKey(algo, true, ['sign', 'verify'])) as CryptoKeyPair
  } catch (e) {
    if (kind === 'ed25519') throw new Error('This browser cannot make Ed25519 keys. Update it, or choose ECDSA P-256.', { cause: e })
    throw e
  }
  const [spki, pkcs8, pub, priv] = await Promise.all([
    crypto.subtle.exportKey('spki', pair.publicKey),
    crypto.subtle.exportKey('pkcs8', pair.privateKey),
    crypto.subtle.exportKey('jwk', pair.publicKey),
    crypto.subtle.exportKey('jwk', pair.privateKey),
  ])
  const tidy = ({ key_ops: _ops, ext: _ext, ...jwk }: JsonWebKey) => `${JSON.stringify(jwk, null, 2)}\n`
  const privatePem = pem('PRIVATE KEY', pkcs8)
  return { publicPem: pem('PUBLIC KEY', spki), privatePem, sshPrivate: kind === 'ed25519' ? sshPrivateEd25519(priv) : privatePem, publicJwk: tidy(pub), privateJwk: tidy(priv), ssh: sshPublicKey(pub) }
}
