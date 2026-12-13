import { beforeEach, describe, expect, it } from 'vitest'
import {
  accountLanguageStep, LANGUAGE_KEY, linkLanguage, readStoredLanguage, regionLanguage, SOURCE_KEY, storeLanguage,
  withoutLinkLanguage,
} from './choice'
import type { Language } from './languages'

const ALL: Language[] = ['zh', 'ja', 'en']

describe('the language of a first visit (decision D99 item 1)', () => {
  it('is Chinese in China, Japanese in Japan and English everywhere else or when unknown', () => {
    expect(regionLanguage('CN', ALL)).toBe('zh')
    expect(regionLanguage('JP', ALL)).toBe('ja')
    expect(regionLanguage('US', ALL)).toBe('en')
    expect(regionLanguage('TW', ALL)).toBe('en')
    expect(regionLanguage('HK', ALL)).toBe('en')
    expect(regionLanguage(undefined, ALL)).toBe('en')
    expect(regionLanguage(null, ALL)).toBe('en')
  })

  it('falls back to English, else the first language, when the application lacks it', () => {
    expect(regionLanguage('JP', ['zh', 'en'])).toBe('en')
    expect(regionLanguage('US', ['zh', 'ja'])).toBe('zh')
    expect(regionLanguage('CN', ['ja'])).toBe('ja')
  })
})

describe('what the browser remembers', () => {
  beforeEach(() => window.localStorage.clear())

  it('keeps the language with where it came from', () => {
    expect(readStoredLanguage(ALL)).toBeNull()
    storeLanguage({ lang: 'ja', source: 'guess' })
    expect(readStoredLanguage(ALL)).toEqual({ lang: 'ja', source: 'guess' })
    storeLanguage({ lang: 'zh', source: 'choice' })
    expect(window.localStorage.getItem(LANGUAGE_KEY)).toBe('zh')
    expect(readStoredLanguage(ALL)).toEqual({ lang: 'zh', source: 'choice' })
  })

  it('takes a language remembered before D99 as saved, so it never overwrites an account', () => {
    window.localStorage.setItem(LANGUAGE_KEY, 'en')
    expect(readStoredLanguage(ALL)).toEqual({ lang: 'en', source: 'saved' })
    window.localStorage.setItem(SOURCE_KEY, 'bogus')
    expect(readStoredLanguage(ALL)).toEqual({ lang: 'en', source: 'saved' })
  })

  it('forgets a language the application does not have', () => {
    storeLanguage({ lang: 'ja', source: 'choice' })
    expect(readStoredLanguage(['zh', 'en'])).toBeNull()
  })
})

describe('the language a mailed link names (decision D99 item 3)', () => {
  it('is the `ui` parameter on any page, only for the application’s languages', () => {
    expect(linkLanguage({ search: '?entry=portal&token=t&ui=ja' }, ALL)).toBe('ja')
    expect(linkLanguage({ search: '?ui=zh' }, ALL)).toBe('zh')
    expect(linkLanguage({ search: '?ui=fr' }, ALL)).toBeNull()
    expect(linkLanguage({ search: '?ui=ja' }, ['zh', 'en'])).toBeNull()
    expect(linkLanguage({ search: '' }, ALL)).toBeNull()
    expect(linkLanguage(undefined, ALL)).toBeNull()
  })

  it('never takes `lang`, which applications use for the language of content', () => {
    expect(linkLanguage({ search: '?lang=ja' }, ALL)).toBeNull()
  })

  it('is taken out of the address, the rest kept', () => {
    expect(withoutLinkLanguage('https://a.example/portal/auth/email-link?entry=p&token=t&ui=ja#x'))
      .toBe('/portal/auth/email-link?entry=p&token=t#x')
    expect(withoutLinkLanguage('https://a.example/p/1?lang=en&ui=ja')).toBe('/p/1?lang=en')
    expect(withoutLinkLanguage('https://a.example/p/1?lang=en')).toBeNull()
  })
})

describe('the account’s language after a sign-in (decision D99 item 2)', () => {
  it('saves a choice made on this device while signed out: the person’s latest word', () => {
    expect(accountLanguageStep({ lang: 'ja', source: 'choice' }, 'ja', 'en', ALL)).toEqual({ apply: null, save: 'ja' })
    expect(accountLanguageStep({ lang: 'ja', source: 'choice' }, 'ja', 'ja', ALL)).toEqual({ apply: null, save: null })
    expect(accountLanguageStep({ lang: 'ja', source: 'choice' }, 'ja', null, ALL)).toEqual({ apply: null, save: 'ja' })
  })

  it('shows the account’s otherwise, over a guess or a language saved before', () => {
    expect(accountLanguageStep({ lang: 'en', source: 'guess' }, 'en', 'ja', ALL)).toEqual({ apply: 'ja', save: null })
    expect(accountLanguageStep({ lang: 'zh', source: 'saved' }, 'zh', 'ja', ALL)).toEqual({ apply: 'ja', save: null })
    expect(accountLanguageStep(null, 'en', 'en', ALL)).toEqual({ apply: null, save: null })
  })

  it('gives an account without a language the one shown, and leaves one the application lacks alone', () => {
    expect(accountLanguageStep({ lang: 'en', source: 'guess' }, 'en', null, ALL)).toEqual({ apply: null, save: 'en' })
    expect(accountLanguageStep(null, 'zh', '', ALL)).toEqual({ apply: null, save: 'zh' })
    expect(accountLanguageStep({ lang: 'en', source: 'saved' }, 'en', 'ja', ['zh', 'en'])).toEqual({ apply: null, save: null })
  })
})
