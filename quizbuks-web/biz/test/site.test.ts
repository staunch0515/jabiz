import { describe, expect, it, vi } from 'vitest'
import { ADSENSE_SRC, APP_INSTALLED, cameFromThisSite, loadAds, isModifiedClick, isPhone, openSignUp, opensInApp, parsePath, pathFor, redirectTarget,
  languageOfRegion, readStored, needsGuess, fetchRegion, rememberChoice, rememberGuess, rememberSignUpLanguage, STORAGE_KEY,
  SOURCE_KEY, guessByCountry, REGION_TIMEOUT_MS, REGION_GIVE_UP_MS,
  phoneWindow, PHONE_HEIGHT, PHONE_WIDTH } from '../src/assets/site.js'
import { readTryQuizzes } from '../scripts/build.mjs'

describe('paths under the base', () => {
  it('parses the language and the page', () => {
    expect(parsePath('/biz/', '/biz/')).toEqual({ language: 'en', page: '' })
    expect(parsePath('/biz/pricing/', '/biz/')).toEqual({ language: 'en', page: 'pricing/' })
    expect(parsePath('/biz/zh/', '/biz/')).toEqual({ language: 'zh', page: '' })
    expect(parsePath('/biz/ja/pricing/', '/biz/')).toEqual({ language: 'ja', page: 'pricing/' })
    expect(parsePath('/taker/', '/biz/')).toBeNull()
  })

  it('builds the same page in another language', () => {
    expect(pathFor('zh', 'pricing/', '/biz/')).toBe('/biz/zh/pricing/')
    expect(pathFor('en', 'pricing/', '/biz/')).toBe('/biz/pricing/')
    expect(pathFor('ja', '', '/biz/')).toBe('/biz/ja/')
  })
})

describe('the first visit', () => {
  const base = '/biz/'
  it('goes by country: China Chinese, Japan Japanese, any other country English', () => {
    expect(languageOfRegion({ country: 'CN', known: true, mainlandChina: true })).toBe('zh')
    expect(languageOfRegion({ country: 'JP', known: true, mainlandChina: false })).toBe('ja')
    expect(languageOfRegion({ country: 'US', known: true, mainlandChina: false })).toBe('en')
    expect(languageOfRegion({ country: 'TW', known: true, mainlandChina: false })).toBe('en')
    // An unknown country (or no answer) is English, as the platform's first guess (D99 item 1); the browser's
    // languages do not count.
    expect(languageOfRegion({ known: false, mainlandChina: false })).toBe('en')
    expect(languageOfRegion(null)).toBe('en')
  })

  it('sends the English root to the wanted language, keeping the page', () => {
    expect(redirectTarget({ pathname: '/biz/', base, wanted: 'zh' })).toBe('/biz/zh/')
    expect(redirectTarget({ pathname: '/biz/pricing/', base, wanted: 'ja' })).toBe('/biz/ja/pricing/')
  })

  it('leaves English for English and never moves a visitor off a language page', () => {
    expect(redirectTarget({ pathname: '/biz/', base, wanted: 'en' })).toBeNull()
    // A shared Japanese link stays Japanese, whatever the choice or the country: the visitor opened that link.
    expect(redirectTarget({ pathname: '/biz/ja/', base, wanted: 'zh' })).toBeNull()
    expect(needsGuess('/biz/ja/', base)).toBe(false)
    expect(needsGuess('/biz/pricing/', base)).toBe(true)
  })

  it('ignores paths outside the base and nonsense in storage', () => {
    expect(redirectTarget({ pathname: '/taker/', base, wanted: 'zh' })).toBeNull()
    expect(redirectTarget({ pathname: '/biz/', base, wanted: 'xx' })).toBeNull()
  })
})

describe('the remembered language', () => {
  function area(initial: Record<string, string> = {}) {
    const values = new Map(Object.entries(initial))
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
      values,
    }
  }

  it('is the platform\'s pair of keys, which the taker app and the sponsor pages read too (D99)', () => {
    expect([STORAGE_KEY, SOURCE_KEY]).toEqual(['jabiz.language', 'jabiz.language.source'])
    const s = area()
    rememberChoice(s, 'ja')
    expect(Object.fromEntries(s.values)).toEqual({ 'jabiz.language': 'ja', 'jabiz.language.source': 'choice' })
    rememberChoice(s, 'xx')
    expect(s.values.get('jabiz.language')).toBe('ja')
    expect(readStored(s)).toEqual({ language: 'ja', source: 'choice' })
    // Remembered before D99, with no source: the platform takes it as the account's.
    expect(readStored(area({ 'jabiz.language': 'zh' }))).toEqual({ language: 'zh', source: 'saved' })
    expect(readStored(area({ 'jabiz.language': 'xx' }))).toBeNull()
    expect(readStored(null)).toBeNull()
  })

  it('keeps a guess only where nothing is remembered', () => {
    const fresh = area()
    rememberGuess(fresh, 'ja')
    expect(readStored(fresh)).toEqual({ language: 'ja', source: 'guess' })
    const chosen = area({ 'jabiz.language': 'en', 'jabiz.language.source': 'choice' })
    rememberGuess(chosen, 'ja')
    expect(readStored(chosen)).toEqual({ language: 'en', source: 'choice' })
  })

  it('takes the page\'s language when the visitor goes on to sign up without having chosen, and keeps a choice', () => {
    const fresh = area()
    rememberSignUpLanguage(fresh, 'zh')
    expect(readStored(fresh)).toEqual({ language: 'zh', source: 'choice' })
    const guessed = area({ 'jabiz.language': 'ja', 'jabiz.language.source': 'guess' })
    rememberSignUpLanguage(guessed, 'zh')
    expect(readStored(guessed)).toEqual({ language: 'zh', source: 'choice' })
    const chosen = area({ 'jabiz.language': 'en', 'jabiz.language.source': 'choice' })
    rememberSignUpLanguage(chosen, 'zh')
    expect(readStored(chosen)).toEqual({ language: 'en', source: 'choice' })
    const saved = area({ 'jabiz.language': 'ja', 'jabiz.language.source': 'saved' })
    rememberSignUpLanguage(saved, 'zh')
    expect(readStored(saved)).toEqual({ language: 'ja', source: 'saved' })
  })
})

describe('the country', () => {
  function win(answer: () => Promise<Response>) {
    return { fetch: vi.fn(answer), AbortController, setTimeout, clearTimeout }
  }

  it('is asked of the server without credentials', async () => {
    const w = win(async () => new Response(JSON.stringify({ country: 'JP', known: true, mainlandChina: false })))
    expect(await fetchRegion(w)).toEqual({ country: 'JP', known: true, mainlandChina: false })
    expect(w.fetch).toHaveBeenCalledWith('/api/client/region', expect.objectContaining({ credentials: 'omit', cache: 'no-store' }))
  })

  it('is unknown when the server fails, refuses or takes too long', async () => {
    expect(await fetchRegion(win(async () => { throw new Error('offline') }))).toBeNull()
    expect(await fetchRegion(win(async () => new Response('', { status: 500 })))).toBeNull()
    const slow = { fetch: (_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    }), AbortController, setTimeout, clearTimeout }
    expect(await fetchRegion(slow, 10)).toBeNull()
  })
})

describe('a first visit from where the country answers slowly (2026-12-17, Xi\'an)', () => {
  function area(): Storage {
    const items = new Map<string, string>()
    return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v) },
      removeItem: (k: string) => { items.delete(k) }, clear: () => items.clear(), key: () => null, get length() { return items.size } }
  }
  function slowWin(afterMs: number, answer: object | null) {
    const listeners = new Map<string, () => void>()
    return {
      fetch: (_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(JSON.stringify(answer))), afterMs)
        init.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('aborted')) })
      }),
      AbortController, setTimeout, clearTimeout,
      addEventListener: (type: string, fn: () => void) => { listeners.set(type, fn) },
      removeEventListener: (type: string) => { listeners.delete(type) },
      fire: (type: string) => listeners.get(type)?.(),
    }
  }
  const china = { country: 'CN', known: true, mainlandChina: true }

  it('waits longer for the country than it keeps the page hidden', () => {
    expect(REGION_GIVE_UP_MS).toBeGreaterThan(REGION_TIMEOUT_MS * 4)
  })

  it('shows the page after the wait, then still turns it to Chinese and remembers it when the answer comes late', async () => {
    vi.useFakeTimers()
    try {
      const store = area()
      const w = slowWin(4000, china)
      const show = vi.fn()
      const go = vi.fn((wanted: string) => wanted !== 'en')
      const done = guessByCountry(w, { store, go, show })
      await vi.advanceTimersByTimeAsync(REGION_TIMEOUT_MS + 100)
      expect(show).toHaveBeenCalledTimes(1)
      expect(go).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(4000)
      await done
      expect(go).toHaveBeenCalledWith('zh')
      expect(readStored(store)).toEqual({ language: 'zh', source: 'guess' })
      expect(show).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves the page to a visitor who already touched it, but remembers the country for next time', async () => {
    vi.useFakeTimers()
    try {
      const store = area()
      const w = slowWin(4000, china)
      const go = vi.fn(() => true)
      const done = guessByCountry(w, { store, go, show: vi.fn() })
      await vi.advanceTimersByTimeAsync(REGION_TIMEOUT_MS + 500)
      w.fire('pointerdown')
      await vi.advanceTimersByTimeAsync(4000)
      await done
      expect(go).not.toHaveBeenCalled()
      expect(readStored(store)).toEqual({ language: 'zh', source: 'guess' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('turns at once, with the page never shown, when the country answers within the wait', async () => {
    vi.useFakeTimers()
    try {
      const show = vi.fn()
      const go = vi.fn(() => true)
      const done = guessByCountry(slowWin(300, china), { store: area(), go, show })
      await vi.advanceTimersByTimeAsync(REGION_GIVE_UP_MS)
      await done
      expect(go).toHaveBeenCalledWith('zh')
      expect(show).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays in English, unremembered, when no answer comes at all', async () => {
    vi.useFakeTimers()
    try {
      const store = area()
      const show = vi.fn()
      const go = vi.fn(() => false)
      const done = guessByCountry(slowWin(REGION_GIVE_UP_MS * 2, china), { store, go, show })
      await vi.advanceTimersByTimeAsync(REGION_GIVE_UP_MS + 10)
      await done
      expect(show).toHaveBeenCalledTimes(1)
      expect(go).not.toHaveBeenCalledWith('zh')
      expect(readStored(store)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

function fakeWindow({ coarse = false, width = 1280, screen = { availWidth: 1920, availHeight: 1080 } as Record<string, number> } = {}) {
  return {
    matchMedia: (query: string) => ({ matches: query.includes('coarse') ? coarse : false }),
    innerWidth: width,
    screen,
    open: vi.fn(() => ({})),
    location: { assign: vi.fn() },
  }
}

describe('the installed app (Q41)', () => {
  const storing = (value: string | null, more = {}) => ({ ...fakeWindow(more),
    localStorage: { getItem: (key: string) => (key === APP_INSTALLED ? value : null) } })

  it('is opened by following the link on a desktop that ran it installed', () => {
    expect(opensInApp('taker', storing('true') as never)).toBe(true)
    expect(opensInApp('taker', storing(null) as never)).toBe(false)
  })

  it('leaves phones, merchants and blocked storage to the usual ways', () => {
    expect(opensInApp('taker', storing('true', { coarse: true }) as never)).toBe(false)
    expect(opensInApp('sponsor', storing('true') as never)).toBe(false)
    const blocked = { ...fakeWindow(), get localStorage(): never { throw new Error('denied') } }
    expect(opensInApp('taker', blocked as never)).toBe(false)
  })
})

describe('sign-up buttons', () => {
  it('open a phone-sized window for a taker on a desktop', () => {
    const win = fakeWindow()
    openSignUp('taker', '/taker/signup', win as never)
    const features = phoneWindow(win)
    expect(win.open).toHaveBeenCalledWith('/taker/signup', 'quizbuks-taker', features)
    // A phone's 390 widened by a fifth (Q34), centred on the 1920 × 1080 screen.
    expect(PHONE_WIDTH).toBe(468)
    expect(features).toContain('width=468')
    expect(features).toContain(`height=${PHONE_HEIGHT}`)
    expect(features).toContain(`left=${(1920 - 468) / 2}`)
    expect(features).toContain(`top=${Math.round((1080 - 844) / 2)}`)
    // With noopener the browser returns null for a window it did open, and the fallback would open a second tab.
    expect(features).not.toContain('noopener')
    expect(win.open).toHaveBeenCalledTimes(1)
    expect(win.location.assign).not.toHaveBeenCalled()
  })

  it('fit the window on a small screen and centre it on a second monitor', () => {
    const small = phoneWindow(fakeWindow({ screen: { availWidth: 1366, availHeight: 728 } }) as never)
    expect(small).toContain('height=688')
    expect(small).toContain('top=20')
    const second = phoneWindow(fakeWindow({ screen: { availWidth: 1920, availHeight: 1080, availLeft: 1920, availTop: 0 } }) as never)
    expect(second).toContain(`left=${1920 + (1920 - 468) / 2}`)
    const left = phoneWindow(fakeWindow({ screen: { availWidth: 1920, availHeight: 1080, availLeft: -1920, availTop: -200 } }) as never)
    expect(left).toContain(`left=${-1920 + (1920 - 468) / 2}`)
    expect(left).toContain(`top=${-200 + Math.round((1080 - 844) / 2)}`)
    // No screen known (a test or an odd browser): the window still opens at its size.
    expect(phoneWindow(fakeWindow({ screen: {} }) as never)).toContain('width=468')
  })

  it('fall back to a new tab when the browser blocks the window', () => {
    const win = fakeWindow()
    win.open = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce({})
    openSignUp('taker', '/taker/signup', win as never)
    expect(win.open).toHaveBeenLastCalledWith('/taker/signup', '_blank', 'noopener')
  })

  it('navigate directly on a phone', () => {
    const coarse = fakeWindow({ coarse: true })
    openSignUp('taker', '/taker/signup', coarse as never)
    expect(coarse.location.assign).toHaveBeenCalledWith('/taker/signup')
    expect(coarse.open).not.toHaveBeenCalled()
    const narrow = fakeWindow({ width: 390 })
    expect(isPhone(narrow as never)).toBe(true)
  })

  it('leave a modifier click to the browser', () => {
    expect(isModifiedClick({ ctrlKey: true, button: 0 })).toBe(true)
    expect(isModifiedClick({ metaKey: true })).toBe(true)
    expect(isModifiedClick({ button: 1 })).toBe(true)
    expect(isModifiedClick({ button: 0 })).toBe(false)
    expect(isModifiedClick({})).toBe(false)
  })

  it('always give a merchant a new tab', () => {
    for (const win of [fakeWindow(), fakeWindow({ coarse: true })]) {
      openSignUp('sponsor', '/sponsor/signup', win as never)
      expect(win.open).toHaveBeenCalledWith('/sponsor/signup', '_blank', 'noopener')
    }
  })
})

describe('following the site’s own links', () => {
  it('counts as a choice: only an arrival from elsewhere is redirected', () => {
    expect(cameFromThisSite('https://quizbuks.com/biz/ja/', 'https://quizbuks.com')).toBe(true)
    expect(cameFromThisSite('https://quizbuks.com/taker/', 'https://quizbuks.com')).toBe(true)
    expect(cameFromThisSite('https://www.google.com/', 'https://quizbuks.com')).toBe(false)
    expect(cameFromThisSite('', 'https://quizbuks.com')).toBe(false)
    expect(cameFromThisSite('not a url', 'https://quizbuks.com')).toBe(false)
  })
})

describe('the try-it quizzes file', () => {
  it('accepts https links and images under public/, rejects anything else', () => {
    expect(readTryQuizzes('{"en":{"url":"","qr":""},"zh":{"url":"https://quizbuks.com/taker/p/abc","qr":"qr-zh.png"},"ja":{}}').zh.qr)
      .toBe('qr-zh.png')
    expect(() => readTryQuizzes('{"en":{"url":"javascript:alert(1)","qr":""}}')).toThrow(/en.url/)
    expect(() => readTryQuizzes('{"en":{"url":"http://quizbuks.com/x","qr":""}}')).toThrow(/en.url/)
    expect(() => readTryQuizzes('{"en":{"url":"","qr":"../secret.png"}}')).toThrow(/en.qr/)
    expect(() => readTryQuizzes('{"en":{"url":"","qr":"qr.txt"}}')).toThrow(/en.qr/)
  })
})

describe('Google AdSense', () => {
  /** A page's document as far as the loader uses it: its head's scripts, found by src. */
  function page() {
    const scripts: Record<string, unknown>[] = []
    const doc = {
      head: { appendChild: (script: Record<string, unknown>) => scripts.push(script) },
      createElement: () => ({}),
      querySelector: (selector: string) => scripts.find((script) => selector === `script[src="${script.src}"]`) ?? null,
    }
    return { doc, scripts }
  }

  it('adds the loader to the head once, as AdSense gives it; not in an automated browser', () => {
    const { doc, scripts } = page()
    const win = { document: doc, navigator: { webdriver: false } } as unknown as Window
    expect(loadAds(win)).toBe(true)
    expect(scripts).toEqual([{ async: true, crossOrigin: 'anonymous',
      src: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8399814237019515' }])
    expect(scripts[0].src).toBe(ADSENSE_SRC)
    expect(loadAds(win)).toBe(false)
    expect(scripts).toHaveLength(1)
    const robot = page()
    expect(loadAds({ document: robot.doc, navigator: { webdriver: true } } as unknown as Window)).toBe(false)
    expect(robot.scripts).toHaveLength(0)
  })
})
