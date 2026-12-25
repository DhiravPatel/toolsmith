import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { generateKeys, KEY_KINDS } from './keys'

describe('generateKeys', () => {
  it.each(KEY_KINDS.filter((k) => k.value !== 'rsa4096').map((k) => k.value))('%s works in another library', async (kind) => {
    const k = await generateKeys(kind)
    const data = Buffer.from('hi')
    const algo = kind === 'ed25519' ? null : 'sha256'
    expect(verify(algo, data, createPublicKey(k.publicPem), sign(algo, data, createPrivateKey(k.privatePem)))).toBe(true)
    expect(JSON.parse(k.publicJwk)).not.toHaveProperty('d')
    expect(JSON.parse(k.privateJwk)).toHaveProperty('d')
    expect(k.ssh).toMatch(/^(ssh-|ecdsa-sha2-)/)
    const { writeFileSync, mkdtempSync } = await import('node:fs')
    const { execFileSync } = await import('node:child_process')
    const { tmpdir } = await import('node:os')
    const file = `${mkdtempSync(`${tmpdir()}/ts-key-`)}/k.pub`
    writeFileSync(file, k.ssh)
    try {
      expect(execFileSync('ssh-keygen', ['-l', '-f', file]).toString()).toMatch(/SHA256:/)
      // ssh-keygen derives the same public key from the private file.
      const priv = file.replace('k.pub', 'private')
      writeFileSync(priv, k.sshPrivate, { mode: 0o600 })
      expect(execFileSync('ssh-keygen', ['-y', '-f', priv]).toString().split(' ')[1].trim()).toBe(k.ssh.split(' ')[1])
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e // ssh-keygen is not installed here
    }
  })
})
