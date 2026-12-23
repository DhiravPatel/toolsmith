import { describe, expect, it } from 'vitest'
import { cleanPhone, contrastIssue, contrastRatio, escapeVCard, mailtoPayload, smsPayload, telPayload, vcardPayload, wifiPayload } from './qr'

describe('wifi', () => {
  it('escapes special characters in SSID and password', () => {
    expect(wifiPayload({ ssid: 'My;Net,"1":\\', password: 'p@ss;word', auth: 'WPA', hidden: false })).toBe('WIFI:T:WPA;S:My\\;Net\\,\\"1\\"\\:\\\\;P:p@ss\\;word;;')
  })
  it('omits the password for open networks and marks hidden ones', () => {
    expect(wifiPayload({ ssid: 'Cafe', password: 'ignored', auth: 'nopass', hidden: true })).toBe('WIFI:T:nopass;S:Cafe;H:true;;')
  })
})

describe('vcard', () => {
  it('escapes commas, semicolons, backslashes and newlines', () => {
    expect(escapeVCard('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
  })
  it('builds a vCard 3.0 with CRLF line endings', () => {
    const v = vcardPayload({ firstName: 'Ada', lastName: 'Lovelace', phone: '+44 20 7946 0000', email: 'ada@example.com', org: 'Analytical, Engines; Ltd', title: '', url: 'https://example.com' })
    expect(v.split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Lovelace;Ada;;;',
      'FN:Ada Lovelace',
      'ORG:Analytical\\, Engines\\; Ltd',
      'TEL;TYPE=CELL:+44 20 7946 0000',
      'EMAIL:ada@example.com',
      'URL:https://example.com',
      'END:VCARD',
    ])
  })
})

describe('other payloads', () => {
  it('encodes mailto params', () => {
    expect(mailtoPayload('a@b.co', 'Hi there', 'Line 1\nLine & 2')).toBe('mailto:a@b.co?subject=Hi%20there&body=Line%201%0ALine%20%26%202')
    expect(mailtoPayload('a@b.co', '', '')).toBe('mailto:a@b.co')
  })
  it('cleans phone numbers', () => {
    expect(cleanPhone(' +1 (555) 010-9999 ')).toBe('+15550109999')
    expect(telPayload('020 7946 0000')).toBe('tel:02079460000')
    expect(smsPayload('+1 555 0100', 'Hello: world')).toBe('SMSTO:+15550100:Hello: world')
  })
})

describe('contrast', () => {
  it('computes WCAG ratios', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21)
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1)
    expect(contrastRatio('nope', '#fff')).toBeNull()
  })
  it('flags low contrast and inverted codes', () => {
    expect(contrastIssue('#000000', '#ffffff')).toBeNull()
    expect(contrastIssue('#cccccc', '#ffffff')?.tone).toBe('danger')
    expect(contrastIssue('#ffffff', '#000000')?.tone).toBe('warning')
  })
})
