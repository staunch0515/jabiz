import { describe, expect, it } from 'vitest'
import { signInOrder } from '../signin'
import { signInWays, waysPhrase } from './signInWays'

const ALL = { unified: true, emailLink: true, providers: ['Google', 'Facebook', 'LINE'], passkey: true }
const names = (ways: ReturnType<typeof signInWays>) =>
  ways.map((way) => way.kind === 'provider' ? way.name : way.kind)

describe('the ways of signing in named under ②c\'s button', () => {
  it('follows the sign-in page\'s order: the address first in Chinese, the providers first in Japanese and English', () => {
    expect(names(signInWays(signInOrder('zh', true), ALL))).toEqual(['email', 'Google', 'Facebook', 'LINE', 'passkey'])
    expect(names(signInWays(signInOrder('ja', true), ALL))).toEqual(['Google', 'Facebook', 'LINE', 'passkey', 'email'])
    expect(names(signInWays(signInOrder('en', false), ALL))).toEqual(['Google', 'Facebook', 'LINE', 'email', 'passkey'])
  })

  it('names only what is on', () => {
    expect(names(signInWays(signInOrder('zh', true), { ...ALL, providers: [], passkey: false }))).toEqual(['email'])
    expect(names(signInWays(signInOrder('en', true), { ...ALL, emailLink: false, passkey: false })))
      .toEqual(['Google', 'Facebook', 'LINE'])
    // Without the one "continue", the password is a form of its own, not a way named here.
    expect(names(signInWays(signInOrder('zh', false), { ...ALL, emailLink: false, providers: [], passkey: false })))
      .toEqual([])
  })

  it('joins them as alternatives in the language', () => {
    expect(waysPhrase(['your e-mail address'], 'en')).toBe('your e-mail address')
    expect(waysPhrase(['Google', 'a passkey', 'your e-mail address'], 'en')).toBe('Google, a passkey, or your e-mail address')
    // A Latin name and 或 a space apart, as the board writes it; none between 或 and Chinese.
    expect(waysPhrase(['邮箱', 'Google', 'Facebook', 'LINE', '通行密钥'], 'zh')).toBe('邮箱、Google、Facebook、LINE 或通行密钥')
    expect(waysPhrase(['邮箱', 'Google'], 'zh')).toBe('邮箱或 Google')
  })
})
