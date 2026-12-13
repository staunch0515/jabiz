import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureSession, session } from '../api/session'
import { setMailLanguage } from '../auth/mail'
import { json, urlOf } from '../test/locks'
import i18n, { changeLanguage, languageSource, syncAccountLanguage } from './index'
import { storeLanguage } from './choice'

type Call = { method: string; path: string; body: unknown; language: string | null }

/** The account's language as the server holds it; posts change it. */
function server(account: { locale: string | null }) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : null
    const method = request?.method ?? init?.method ?? 'GET'
    const path = new URL(urlOf(input), 'http://localhost').pathname
    const text = request ? await request.text() : ''
    const body = text ? JSON.parse(text) : undefined
    calls.push({ method, path, body, language: new Headers(request?.headers ?? init?.headers).get('Accept-Language') })
    if (path !== '/api/auth/account/locale') return json(404, {})
    if (method === 'POST') {
      account.locale = (body as { locale: string }).locale || null
      return json(200, { userId: 'u' })
    }
    return json(200, { locale: account.locale, effective: account.locale ?? 'en', languages: ['zh', 'ja', 'en'] })
  }))
  return calls
}

const posts = (calls: Call[]) => calls.filter((c) => c.method === 'POST').map((c) => c.body)

describe('interface and account language are one setting (decision D99)', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    configureSession('portal')
    await i18n.changeLanguage('en')
  })
  afterEach(async () => {
    session.clear()
    configureSession('admin')
    vi.unstubAllGlobals()
    window.localStorage.clear()
    await i18n.changeLanguage('en')
  })

  it('a choice made while signed out is remembered and asks nothing', async () => {
    const calls = server({ locale: 'en' })
    await changeLanguage('ja')
    expect(i18n.language).toBe('ja')
    expect(document.documentElement.lang).toBe('ja')
    expect(languageSource()).toBe('choice')
    expect(calls).toHaveLength(0)
  })

  it('the next sign-in saves that choice to the account rather than showing the account’s', async () => {
    const account = { locale: 'en' }
    const calls = server(account)
    await changeLanguage('ja')
    session.store('access', 'refresh')
    await syncAccountLanguage()
    expect(posts(calls)).toEqual([{ locale: 'ja' }])
    expect(account.locale).toBe('ja')
    expect(i18n.language).toBe('ja')
    expect(languageSource()).toBe('saved')
    // Saved once: the next restore only reads it.
    await syncAccountLanguage()
    expect(posts(calls)).toHaveLength(1)
  })

  it('otherwise the account’s language is shown, over a guess or what this browser showed before', async () => {
    const calls = server({ locale: 'ja' })
    storeLanguage({ lang: 'en', source: 'guess' })
    session.store('access', 'refresh')
    await syncAccountLanguage()
    expect(i18n.language).toBe('ja')
    expect(languageSource()).toBe('saved')
    expect(posts(calls)).toEqual([])
    // Asked in the account's language from then on.
    await changeLanguage('zh')
    await syncAccountLanguage()
    expect(calls.filter((c) => c.method === 'POST')).toEqual([
      expect.objectContaining({ body: { locale: 'zh' }, language: 'zh' })])
  })

  it('an account without a language gets the one shown', async () => {
    const account = { locale: null as string | null }
    const calls = server(account)
    storeLanguage({ lang: 'en', source: 'guess' })
    session.store('access', 'refresh')
    await syncAccountLanguage()
    expect(posts(calls)).toEqual([{ locale: 'en' }])
    expect(account.locale).toBe('en')
  })

  it('a choice made while signed in is saved to the account at once', async () => {
    const account = { locale: 'en' }
    server(account)
    session.store('access', 'refresh')
    await changeLanguage('ja')
    await syncAccountLanguage()
    expect(account.locale).toBe('ja')
    expect(languageSource()).toBe('saved')
  })

  it('a refused or failed save leaves the choice to be saved at the next sign-in', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(403, { status: 403, violations: [] })))
    session.store('access', 'refresh')
    await changeLanguage('ja')
    await syncAccountLanguage()
    expect(i18n.language).toBe('ja')
    expect(languageSource()).toBe('choice')
  })

  it('does nothing without a session', async () => {
    const calls = server({ locale: 'ja' })
    await syncAccountLanguage()
    expect(calls).toHaveLength(0)
    expect(i18n.language).toBe('en')
  })

  it('the account’s language set by other means is shown too', async () => {
    server({ locale: 'en' })
    session.store('access', 'refresh')
    await setMailLanguage('ja')
    await vi.waitFor(() => expect(i18n.language).toBe('ja'))
    expect(languageSource()).toBe('saved')
    await setMailLanguage(null)
    expect(i18n.language).toBe('ja')
  })
})
