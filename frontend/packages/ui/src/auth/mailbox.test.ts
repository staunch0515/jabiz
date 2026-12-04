import { describe, expect, it } from 'vitest'
import { mailboxUrl } from './mailbox'

describe('mailboxUrl (phase 17zz35)', () => {
  it('gives the inbox of a known mail service by the domain, whatever its case', () => {
    expect(mailboxUrl('ann@gmail.com')).toBe('https://mail.google.com/mail/')
    expect(mailboxUrl('Ann@QQ.com ')).toBe('https://mail.qq.com/')
    expect(mailboxUrl('ann@yahoo.co.jp')).toBe('https://mail.yahoo.co.jp/')
  })

  it('gives nothing for another domain, or what is no address', () => {
    expect(mailboxUrl('ann@example.com')).toBeNull()
    expect(mailboxUrl('ann@mail.gmail.com')).toBeNull()
    expect(mailboxUrl('ann')).toBeNull()
    expect(mailboxUrl('ann@constructor')).toBeNull()
  })

  it('never puts the address into the inbox address', () => {
    expect(mailboxUrl('ann@outlook.com')).not.toContain('ann')
  })
})
