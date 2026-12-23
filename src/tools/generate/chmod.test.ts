import { describe, expect, it } from 'vitest'
import { bitFor, describe as describeMode, parseOctal, parseSymbolic, shellQuote, toOctal, toSymbolic, toSymbolicCommand, toggle } from './chmod'

describe('octal', () => {
  it('parses 3 and 4 digit modes', () => {
    expect(parseOctal('755')).toBe(0o755)
    expect(parseOctal('4755')).toBe(0o4755)
    expect(parseOctal('0644')).toBe(0o644)
    expect(parseOctal('0o600')).toBe(0o600)
    expect(parseOctal('789')).toBeNull()
    expect(parseOctal('75')).toBeNull()
    expect(parseOctal('77777')).toBeNull()
  })
  it('formats with 4 digits only when special bits are set', () => {
    expect(toOctal(0o644)).toBe('644')
    expect(toOctal(0o1777)).toBe('1777')
    expect(toOctal(0o7)).toBe('007')
    expect(toOctal(0o644, true)).toBe('0644')
  })
})

describe('symbolic', () => {
  it('round-trips every mode', () => {
    for (let m = 0; m <= 0o7777; m++) expect(parseSymbolic(toSymbolic(m))).toBe(m)
  })
  it('renders s/S/t/T', () => {
    expect(toSymbolic(0o755)).toBe('rwxr-xr-x')
    expect(toSymbolic(0o4755)).toBe('rwsr-xr-x')
    expect(toSymbolic(0o4644)).toBe('rwSr--r--')
    expect(toSymbolic(0o2755)).toBe('rwxr-sr-x')
    expect(toSymbolic(0o1777)).toBe('rwxrwxrwt')
    expect(toSymbolic(0o1776)).toBe('rwxrwxrwT')
  })
  it('accepts an ls -l file-type prefix and rejects garbage', () => {
    expect(parseSymbolic('drwxr-xr-x')).toBe(0o755)
    expect(parseSymbolic('-rw-r--r--')).toBe(0o644)
    expect(parseSymbolic('rwxr-xr-')).toBeNull()
    expect(parseSymbolic('rwxr-xr-s')).toBeNull() // s is not valid for others
    expect(parseSymbolic('wrxr-xr-x')).toBeNull()
  })
})

describe('commands', () => {
  it('builds symbolic chmod arguments', () => {
    expect(toSymbolicCommand(0o755)).toBe('u=rwx,g=rx,o=rx')
    expect(toSymbolicCommand(0o600)).toBe('u=rw,g=,o=')
    expect(toSymbolicCommand(0o6755)).toBe('u=rwxs,g=rxs,o=rx')
    expect(toSymbolicCommand(0o1777)).toBe('u=rwx,g=rwx,o=rwxt')
  })
  it('toggles bits and describes modes', () => {
    let m = 0
    m = toggle(m, bitFor('owner', 'read'), true)
    m = toggle(m, bitFor('group', 'execute'), true)
    expect(m).toBe(0o410)
    expect(toggle(m, bitFor('owner', 'read'), false)).toBe(0o010)
    expect(describeMode(0o750)).toBe('Owner can read, write and execute. Group can read and execute. Others has no access.')
  })
  it('shell-quotes file names', () => {
    expect(shellQuote('deploy.sh')).toBe('deploy.sh')
    expect(shellQuote("my file's.txt")).toBe(`'my file'\\''s.txt'`)
  })
})
