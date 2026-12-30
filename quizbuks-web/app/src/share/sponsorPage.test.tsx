import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { sponsorPageOf } from './SponsorPage'
import { APP } from '../messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }

const PAGE = { handle: 'acme-bakery', language: 'en', headline: 'Fresh bread daily', story: 'Since **1990**.',
  logo: null, cover: null, website: 'https://example.com/shop', company: 'Acme' }

const LIVE = { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
  startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
  maxReward: '500', rewardMethod: 'PLATFORM' }

/** The public templates of a sponsor's page and of a share link; nobody is signed in. */
function server(options: { page?: Record<string, unknown> | null; live?: Record<string, unknown>[];
  shared?: Record<string, unknown>; products?: Record<string, unknown>[];
  publicationProducts?: Record<string, unknown>[];
  /** The page as asked in the reader's interface language (the request's Accept-Language; the one rule). */
  pageIn?: (language: string) => Record<string, unknown> } = {}) {
  const asked: string[] = []
  const languages: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    asked.push(path + url.search)
    if (path.startsWith('/api/public/queries/')) languages.push(request.headers.get('Accept-Language') ?? '')
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/public/queries/qb.public.sponsor-page':
        if (options.pageIn) {
          return json(200, { items: [options.pageIn(request.headers.get('Accept-Language') ?? '')], offset: 0, limit: 1 })
        }
        return json(200, { items: options.page === null ? [] : [options.page ?? PAGE], offset: 0, limit: 1 })
      case '/api/public/queries/qb.public.sponsor-page-publications':
        return json(200, { items: options.live ?? [LIVE], offset: 0, limit: 50 })
      case '/api/public/queries/qb.public.sponsor-page-products':
        return json(200, { items: options.products ?? [], offset: 0, limit: 50 })
      case '/api/public/queries/qb.public.publication-products':
        return json(200, { items: options.publicationProducts ?? [], offset: 0, limit: 200 })
      case '/api/public/queries/qb.public.publication':
        return json(200, { items: [options.shared], offset: 0, limit: 1 })
      case '/api/auth/me':
        return json(401, {})
      case '/api/public/files/cover-1/w320':
      case '/api/public/files/cover-1/w640':
        // Q115: a live public quiz's cover, read without the session.
        return new Response('img', { status: 200, headers: { 'Content-Type': 'image/png' } })
      default:
        // A published page's logo, cover and products' images: public files, read without the session.
        if (path.startsWith('/api/public/files/page-')) {
          return new Response('img', { status: 200, headers: { 'Content-Type': 'image/png' } })
        }
        return json(404, {})
    }
  })
  return { asked, languages }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  configureClient({ entry: 'app' })
  // jsdom has no object URLs: the images of the covers (FileImage) show through one.
  URL.createObjectURL = vi.fn(() => 'blob:cover')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe("a Sponsor's page (Q60a; T4's frame, signed out)", () => {
  it('shows the page in the interface language, else its original; Learners choose no language (2026-12-01)', async () => {
    const { asked, languages } = server({ pageIn: (language) => language.startsWith('zh')
      ? { ...PAGE, headline: '新鲜面包', languages: 'en,zh', displayLanguage: 'zh' }
      : { ...PAGE, languages: 'en,zh', displayLanguage: 'en' } })
    await i18n.changeLanguage('zh')
    try {
      window.history.replaceState(null, '', '/s/acme-bakery')
      render(<App />)
      await waitFor(() => expect(screen.getByTestId('sponsor-page-headline')).toHaveTextContent('新鲜面包'))
      expect(screen.getByTestId('sponsor-page-headline')).toHaveAttribute('lang', 'zh')
      // The interface language as the request's language, never a parameter of its own (the one rule).
      expect(languages.length > 0 && languages.every((l) => l.startsWith('zh'))).toBe(true)
      expect(asked.some((a) => a.includes('p.languages'))).toBe(false)
      // No menu of the page's languages over the banner (removed 2026-12-15).
      expect(screen.queryByTestId('sponsor-page-languages')).toBeNull()
      expect(screen.queryByRole('combobox')).toBeNull()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('falls back to the original where the page has no text in the interface language', async () => {
    server({ pageIn: () => ({ ...PAGE, languages: 'en', displayLanguage: 'en' }) })
    await i18n.changeLanguage('ja')
    try {
      window.history.replaceState(null, '', '/s/acme-bakery')
      render(<App />)
      await waitFor(() => expect(screen.getByTestId('sponsor-page-headline')).toHaveAttribute('lang', 'en'))
      expect(screen.queryByTestId('sponsor-page-languages')).toBeNull()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('knows its path', () => {
    expect(sponsorPageOf('/s/Acme-Bakery')).toBe('acme-bakery')
    expect(sponsorPageOf('/s/acme/more')).toBeNull()
    expect(sponsorPageOf('/p/acme')).toBeNull()
    expect(sponsorPageOf('/s/%E0%A4%A')).toBeNull()
  })

  it('draws the head of the boards: the picture, the name, the headline, the 120 px banner, then the tabs', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/s/Acme-Bakery')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Acme' })).toBeInTheDocument()
    expect(screen.getByTestId('sponsor-page-headline')).toHaveTextContent('Fresh bread daily')
    // No logo: the company's first letter in the circle of 52 px.
    expect(screen.getByTestId('lead-avatar')).toHaveTextContent('A')
    expect(screen.getByTestId('sponsor-page-cover-frame')).toHaveClass('h-[120px]', 'rounded-[12px]', 'border')
    // Signed out: no 学历 (a record is one's own) and, until T4b, no 贡献; the first tab is 发布.
    expect(screen.getAllByTestId(/^site-tab-/).map((tab) => tab.dataset.testid))
      .toEqual(['site-tab-publications', 'site-tab-system', 'site-tab-shop', 'site-tab-about'])
    expect(screen.getByTestId('site-tab-publications')).toHaveAttribute('aria-current', 'page')
    // Signing in returns here: a small outlined pill saying it at the end of the first row (㉑h, v265), nothing
    // floating over the picture.
    const signIn = screen.getByTestId('public-back')
    expect(signIn).toHaveAttribute('href', '/login?next=%2Fs%2FAcme-Bakery')
    expect(signIn).toHaveTextContent('Sign in')
    expect(signIn).toHaveAttribute('data-variant', 'outline')
    expect(signIn).toHaveClass('rounded-full', 'h-[34px]')
    expect(screen.getByTestId('page-lead')).toContainElement(signIn)
    // After the list, the help and the texts as three rows (㉑h).
    expect(Array.from(screen.getByTestId('footer-rows').querySelectorAll('a')).map((a) => a.textContent))
      .toEqual(['Help', 'Terms of use', 'Privacy policy'])
    expect(screen.queryByTestId('sponsor-site-controls')).toBeNull()
    // The live quizzes as ㉑b's rows, each leading to its own page.
    const quiz = await screen.findByTestId('site-publication')
    expect(quiz).toHaveTextContent('Bread quiz')
    expect(quiz).toHaveTextContent('Up to 500 Kudos')
    expect(quiz).toHaveAttribute('href', '/p/pub1')
    expect(within(quiz).getByTestId('site-publication-state')).toHaveTextContent(/^Going · /)
    // The handle is looked up in lowercase, whatever was typed.
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.sponsor-page?p.handle=acme-bakery&')))
      .toBe(true)
    expect(asked).not.toContain('/api/auth/me')
    await expectAccessible()
  })

  it("reads an old tab's address as the tab that took its place (quizzes → 发布, products → 商品)", async () => {
    server()
    window.history.replaceState(null, '', '/s/acme-bakery?tab=products')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('sponsor-page-tab-shop')).toBeInTheDocument()
    unmount()
    window.history.replaceState(null, '', '/s/acme-bakery?tab=quizzes')
    render(<App />)
    expect(await screen.findByTestId('sponsor-page-tab-publications')).toBeInTheDocument()
  })

  it('shows the story in the page\'s language, and the website as the 网店 row (㉑f)', async () => {
    server()
    window.history.replaceState(null, '', '/s/acme-bakery?tab=about')
    render(<App />)
    const story = await screen.findByTestId('site-about-story')
    expect(story).toHaveAttribute('lang', 'en')
    // Markdown, rendered.
    expect(within(story).getByText('1990').tagName).toBe('STRONG')
    const website = screen.getByTestId('site-about-website')
    expect(website).toHaveAttribute('href', 'https://example.com/shop')
    expect(website).toHaveTextContent('Online shop')
    expect(website).toHaveTextContent('example.com')
    // Signed out there is no conversation to open.
    expect(screen.queryByTestId('site-about-message')).toBeNull()
    expect(screen.queryByTestId('site-about-message-none')).toBeNull()
    await expectAccessible()
  })

  it('makes no link of a website that is not https', async () => {
    server({ page: { ...PAGE, website: 'javascript:alert(1)' } })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=about')
    render(<App />)
    expect(await screen.findByTestId('site-about-story')).toBeInTheDocument()
    expect(screen.queryByTestId('site-about-website')).toBeNull()
  })

  it('says when no quiz is open, and when there is no such page', async () => {
    server({ live: [] })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=publications')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('site-publications-empty')).toHaveTextContent('No post here yet')
    unmount()
    vi.restoreAllMocks()
    server({ page: null })
    window.history.replaceState(null, '', '/s/gone')
    render(<App />)
    expect(await screen.findByText('This page is not available')).toBeInTheDocument()
  })

  it("links the Sponsor of a share link's page to their page", async () => {
    server({ shared: { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
      startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
      fullScore: 5, passScore: 3, maxReward: '500', sponsorCompany: 'Acme', sponsorHandle: 'acme-bakery' } })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    expect(await screen.findByTestId('share-sponsor')).toHaveAttribute('href', '/s/acme-bakery')
  })

  it("shows the Sponsor's own avatar on a share link's page as a public file, else their initial (2026-12-16)",
    async () => {
      const shared = { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
        startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
        fullScore: 5, passScore: 3, maxReward: '500', sponsorCompany: 'Acme', sponsorHandle: 'acme-bakery' }
      const { asked } = server({ shared: { ...shared, sponsorAvatar: 'page-share-avatar' } })
      window.history.replaceState(null, '', '/p/pub1')
      render(<App />)
      const row = await screen.findByTestId('share-sponsor')
      await waitFor(() => expect(row.querySelector('img')).not.toBeNull())
      expect(asked).toContain('/api/public/files/page-share-avatar/w128')
      expect(within(row).queryByTestId('sponsor-initial')).toBeNull()
      cleanup()
      vi.restoreAllMocks()
      server({ shared })
      render(<App />)
      const plain = await screen.findByTestId('share-sponsor')
      expect(within(plain).getByTestId('sponsor-initial')).toBeInTheDocument()
      expect(plain.querySelector('img')).toBeNull()
    })

  it("shows a share link's cover as a public file, and no picture without one (Q115)", async () => {
    const shared = { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
      startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
      fullScore: 5, passScore: 3, maxReward: '500', sponsorCompany: 'Acme', sponsorHandle: 'acme-bakery' }
    const { asked, languages } = server({ shared: { ...shared, cover: 'cover-1' } })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    const cover = await screen.findByTestId('share-cover')
    await waitFor(() => expect(cover.querySelector('img')).not.toBeNull())
    expect(asked).toContain('/api/public/files/cover-1/w640')
    // The cover of the interface language: the request's language, not a parameter (the one rule).
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.publication?') && !a.includes('p.language')))
      .toBe(true)
    expect(languages).toContain('en')
    await expectAccessible()
    cleanup()
    vi.restoreAllMocks()
    server({ shared })
    render(<App />)
    expect(await screen.findByTestId('share-sponsor')).toBeInTheDocument()
    expect(screen.queryByTestId('share-cover')).toBeNull()
  })

  it('shows the listed products two to a row, with their price in its currency and a link to the shop (㉑e)', async () => {
    server({ products: [
      { productId: 'p1', name: 'Rye loaf', description: 'Baked daily', image: null, price: '1200', currency: 'JPY',
        shopUrl: 'https://shop.example/rye', seq: 0 },
      { productId: 'p2', name: 'Odd', description: null, image: null, price: '9.50', currency: 'USD',
        shopUrl: 'javascript:alert(1)', seq: 1 },
    ] })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=shop')
    render(<App />)
    const items = await screen.findAllByTestId('site-product')
    expect(items).toHaveLength(2)
    expect(screen.getByTestId('site-shop-count')).toHaveTextContent("2 items · tap to buy at Acme's shop")
    expect(items[0].parentElement).toHaveClass('grid-cols-2')
    expect(items[0].textContent).toMatch(/Rye loaf.*1,200/)
    expect(within(items[0]).getByTestId('site-product-shop')).toHaveAttribute('href', 'https://shop.example/rye')
    expect(within(items[0]).getByTestId('site-product-shop')).toHaveAttribute('target', '_blank')
    expect(items[1].textContent).toMatch(/9\.50/)
    // A link that is not https is never made one.
    expect(within(items[1]).queryByTestId('site-product-shop')).toBeNull()
    await expectAccessible()
  })

  it("reads the page's logo, cover and products' images as public files, signed out (D17: whitelisted fields)",
    async () => {
      const { asked } = server({ page: { ...PAGE, logo: 'page-logo', cover: 'page-cover' }, products: [
        { productId: 'p1', name: 'Rye loaf', description: null, image: 'page-rye', price: '1200', currency: 'JPY',
          shopUrl: 'https://shop.example/rye', seq: 0 },
      ] })
      window.history.replaceState(null, '', '/s/acme-bakery?tab=shop')
      render(<App />)
      await screen.findAllByTestId('site-product')
      await waitFor(() => expect(asked).toEqual(expect.arrayContaining(['/api/public/files/page-cover/w640',
        '/api/public/files/page-rye/w640'])))
      await waitFor(() => expect(asked.some((a) => a.startsWith('/api/public/files/page-logo'))).toBe(true))
      // Never the session's file reads, which answer 401 to nobody signed in.
      expect(asked.filter((a) => a.startsWith('/api/files/'))).toEqual([])
      await waitFor(() => expect(screen.getByTestId('sponsor-page-cover').tagName).toBe('IMG'))
    })

  it('offers 商品 with nothing listed, and says so', async () => {
    server({ products: [] })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=shop')
    render(<App />)
    expect(await screen.findByTestId('site-shop-empty')).toHaveTextContent('No products listed yet')
  })

  it("counts a view of the page and an opening of a product's shop, not of a page that is not there (Q60c)",
    async () => {
      const { asked } = server({ products: [
        { productId: 'p1', name: 'Rye loaf', description: null, image: null, price: '1200', currency: 'JPY',
          shopUrl: 'https://shop.example/rye', seq: 0 },
      ] })
      window.history.replaceState(null, '', '/s/Acme-Bakery?tab=shop')
      render(<App />)
      const shop = await screen.findByTestId('site-product-shop')
      // By the page's handle as stored (lowercase), once.
      await waitFor(() => expect(asked).toContain('/api/public/counters/qb.sponsor-page-view/acme-bakery'))
      expect(asked.filter((path) => path.startsWith('/api/public/counters/'))).toHaveLength(1)
      shop.addEventListener('click', (event) => event.preventDefault())
      await userEvent.click(shop)
      expect(asked).toContain('/api/public/counters/qb.product-click/p1')
      cleanup()

      vi.restoreAllMocks()
      const none = server({ page: null })
      window.history.replaceState(null, '', '/s/nobody')
      render(<App />)
      await screen.findByTestId('sponsor-page-not-found')
      expect(none.asked.filter((path) => path.startsWith('/api/public/counters/'))).toEqual([])
    })

  it("shows the quiz's products on a share link's page, not the questions' (Q60b)", async () => {
    server({ shared: { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
      startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
      fullScore: 5, passScore: 3, maxReward: '500', sponsorCompany: 'Acme' },
    publicationProducts: [
      { questionNo: 0, seq: 0, productId: 'p1', name: 'Rye loaf', description: null, image: null, price: '1200',
        currency: 'JPY', shopUrl: 'https://shop.example/rye' },
      { questionNo: 2, seq: 0, productId: 'p2', name: 'Butter', description: null, image: null, price: '300',
        currency: 'JPY', shopUrl: 'https://shop.example/butter' },
    ] })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    const items = await screen.findAllByTestId('share-products-item')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Rye loaf')
  })
})

describe('the verified company mark (F-M3)', () => {
  it('shows the verified domain at the foot of 介绍 (where ㉑f has the platform\'s check), and passes axe', async () => {
    server({ page: { ...PAGE, verifiedDomain: 'acme.example' } })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=about')
    render(<App />)
    const mark = await screen.findByTestId('site-about-verified')
    expect(mark).toHaveTextContent('Verified company · acme.example')
    await expectAccessible()
  })

  it('shows nothing when the company is not verified', async () => {
    server({ page: { ...PAGE, verifiedDomain: null } })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=about')
    render(<App />)
    await screen.findByTestId('site-about-story')
    expect(screen.queryByTestId('site-about-verified')).toBeNull()
  })
})

describe('the mini site in Chinese (boards ㉑)', () => {
  it('names the tabs 学历 · 发布 · 贡献 · 体系 · 商品 · 介绍', async () => {
    await i18n.changeLanguage('zh')
    try {
      expect(['record', 'publications', 'contrib', 'system', 'shop', 'about']
        .map((tab) => i18n.t(`site.tab.${tab}`, { ns: APP }))).toEqual(['学历', '发布', '贡献', '体系', '商品', '介绍'])
    } finally {
      await i18n.changeLanguage('en')
    }
  })
})
