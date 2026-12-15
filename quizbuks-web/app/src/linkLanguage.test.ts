import { changeLanguage, i18n } from '@jabiz/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dropLinkLanguage } from './linkLanguage'

describe('an old link\'s ?lang= (Q59b, replaced by the rule of 2026-12-14)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(async () => {
    await changeLanguage('en')
    localStorage.clear()
  })

  it('chooses nothing and leaves the address, the rest of it kept', () => {
    window.history.replaceState(null, '', '/p/pub-1?lang=zh&ref=poster#top')
    dropLinkLanguage()
    expect(i18n.language).toBe('en')
    expect(localStorage.getItem('jabiz.language')).toBeNull()
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/p/pub-1?ref=poster#top')
  })

  it('never changes a language chosen before', () => {
    localStorage.setItem('jabiz.language', 'en')
    window.history.replaceState(null, '', '/p/pub-1?lang=ja')
    dropLinkLanguage()
    expect(i18n.language).toBe('en')
    expect(window.location.search).toBe('')
  })

  it('leaves an address without one as it is', () => {
    window.history.replaceState(null, '', '/p/pub-1?ref=poster')
    dropLinkLanguage()
    expect(window.location.search).toBe('?ref=poster')
  })
})
