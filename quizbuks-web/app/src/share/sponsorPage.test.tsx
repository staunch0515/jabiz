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
  /** Q73c: the page as asked in the languages given (`p.languages`). */
  pageIn?: (languages: string) => Record<string, unknown> } = {}) {
  const asked: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    asked.push(path + url.search)
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/public/queries/qb.public.sponsor-page':
        if (options.pageIn) {
          return json(200, { items: [options.pageIn(url.searchParams.get('p.languages') ?? '')], offset: 0, limit: 1 })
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
        return json(404, {})
    }
  })
  return { asked }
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

describe("a Sponsor's page (Q60a)", () => {
  it('shows a page of several languages in the one chosen on it (Q73c)', async () => {
    const { asked } = server({ pageIn: (languages) => languages.startsWith('zh')
      ? { ...PAGE, headline: '新鲜面包', languages: 'en,zh', displayLanguage: 'zh' }
      : { ...PAGE, languages: 'en,zh', displayLanguage: 'en' } })
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    const choice = await screen.findByTestId('sponsor-page-languages')
    // The cover comes first and meets the top bar; Q114 M10: the language menu floats over its top right, round, and
    // the row of the logo and the company has the name to itself.
    const frame = screen.getByTestId('sponsor-page-cover-frame')
    expect(screen.getByTestId('sponsor-page').querySelector('[data-testid]')).toBe(frame)
    expect(frame).toHaveClass('-mt-4')
    expect(frame).toContainElement(choice)
    expect(choice).toHaveClass('absolute', 'top-3', 'right-3', 'rounded-full')
    const row = screen.getByTestId('sponsor-page-company').closest('.flex.items-start')
    expect(row).not.toContainElement(choice)
    expect(choice).toHaveTextContent('English')
    await userEvent.click(choice)
    await userEvent.click(await screen.findByRole('option', { name: '中文' }))
    await waitFor(() => expect(screen.getByTestId('sponsor-page-headline')).toHaveTextContent('新鲜面包'))
    expect(screen.getByTestId('sponsor-page-headline')).toHaveAttribute('lang', 'zh')
    expect(asked.some((a) => a.includes('p.languages=zh'))).toBe(true)
  })

  it('knows its path', () => {
    expect(sponsorPageOf('/s/Acme-Bakery')).toBe('acme-bakery')
    expect(sponsorPageOf('/s/acme/more')).toBeNull()
    expect(sponsorPageOf('/p/acme')).toBeNull()
    expect(sponsorPageOf('/s/%E0%A4%A')).toBeNull()
  })

  it('shows a quiz\'s cover at the right of its row where the page has one (2026-11-29)', async () => {
    const { asked } = server({ live: [{ ...LIVE, cover: 'cover-1' }] })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=quizzes')
    render(<App />)
    const quiz = await screen.findByTestId('sponsor-page-publication')
    const cover = within(quiz).getByTestId('sponsor-page-publication-cover')
    expect(cover).toHaveClass('aspect-video', 'w-16', 'rounded-[8px]')
    // Q115: the public file, without the session, signed in or not; the covers asked in the page's language.
    await waitFor(() => expect(cover.querySelector('img')).not.toBeNull())
    expect(asked).toContain('/api/public/files/cover-1/w320')
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.sponsor-page-publications?')
      && a.includes('p.language=en'))).toBe(true)
    expect(asked.some((a) => a.startsWith('/api/files/'))).toBe(false)
    await expectAccessible()
  })

  it('shows the page and its live quizzes to anybody, each leading to its own page', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/s/Acme-Bakery')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Acme' })).toBeInTheDocument()
    expect(screen.getByTestId('sponsor-page-headline')).toHaveTextContent('Fresh bread daily')
    expect(screen.getByTestId('sponsor-page-story')).toHaveAttribute('lang', 'en')
    // Signing in returns here.
    expect(screen.getByTestId('public-back')).toHaveAttribute('href', '/login?next=%2Fs%2FAcme-Bakery')
    // Markdown, rendered.
    expect(within(screen.getByTestId('sponsor-page')).getByText('1990').tagName).toBe('STRONG')
    expect(screen.getByTestId('sponsor-page-website')).toHaveAttribute('href', 'https://example.com/shop')
    // The quizzes open now are a tab of their own (2026-11-28).
    // 2026-11-29 (the requester): the tab is "Quizzes", not "Quizzes open now".
    expect(screen.getByTestId('page-tab-quizzes')).toHaveTextContent(/^Quizzes$/)
    await userEvent.click(screen.getByTestId('page-tab-quizzes'))
    expect(window.location.search).toBe('?tab=quizzes')
    const quiz = await screen.findByTestId('sponsor-page-publication')
    expect(quiz).toHaveTextContent('Bread quiz')
    expect(quiz).toHaveAttribute('href', '/p/pub1')
    // 2026-11-29 (the requester): a row across the column with what the home says: the reward, the questions, the time.
    expect(within(quiz).getByTestId('sponsor-page-publication-reward')).toHaveTextContent('Up to 500 Kudos')
    expect(within(quiz).getByTestId('sponsor-page-publication-questions')).toHaveTextContent('5 questions')
    expect(within(quiz).getByTestId('sponsor-page-publication-facts')).toHaveTextContent('5 min')
    expect(quiz).not.toHaveClass('border')
    // No cover from the public template yet: no picture (Q114 C11).
    expect(within(quiz).queryByTestId('sponsor-page-publication-cover')).toBeNull()
    // The handle is looked up in lowercase, whatever was typed.
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.sponsor-page?p.handle=acme-bakery&')))
      .toBe(true)
    expect(asked).not.toContain('/api/auth/me')
    await expectAccessible()
  })

  it("gives the whole top of the page to the Sponsor's site: no app bar, the way back floats", async () => {
    server()
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    expect(await screen.findByTestId('sponsor-page-headline')).toBeInTheDocument()
    // No app header above the Sponsor's own: no banner landmark, no app wordmark, the cover is the first thing shown.
    expect(screen.queryByTestId('public-header')).toBeNull()
    const main = screen.getByRole('main')
    // The only header is the Sponsor's own, in the page.
    for (const header of document.querySelectorAll('header')) expect(main.contains(header)).toBe(true)
    const article = screen.getByTestId('sponsor-page')
    expect(main.querySelector('[data-testid]:not([data-testid="offline-banner"])')).toBe(article)
    expect(article.querySelector('[data-testid]')).toBe(screen.getByTestId('sponsor-page-cover-frame'))
    // The way back (here: to sign in, and back to this page) floats over the top left of the cover as a round
    // see-through button named for screen readers; it stays while scrolling and takes no room from the page. The
    // appearance switch is not on this page (the requester, 2026-11-21).
    const controls = screen.getByTestId('sponsor-site-controls')
    expect(controls).toHaveClass('sticky', 'h-0')
    expect(controls.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const back = within(controls).getByTestId('public-back')
    expect(back).toHaveAccessibleName('Sign in')
    expect(back).toHaveAttribute('href', '/login?next=%2Fs%2Facme-bakery')
    expect(back).toHaveClass('rounded-full')
    expect(screen.queryByTestId('appearance-switch')).toBeNull()
    expect(back.closest('header')).toBeNull()
    await expectAccessible()
  })

  it('has the introduction, the products and the quizzes as tabs (x.com\'s profile), none of them empty, and the website a round button by the name (2026-11-28)', async () => {
    server({ products: [{ productId: 'p1', name: 'Rye loaf', description: null, image: null, price: '1200',
      currency: 'JPY', shopUrl: 'https://shop.example/rye', seq: 0 }] })
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    expect(await screen.findByTestId('sponsor-page-story')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByTestId(/^page-tab-/).map((tab) => tab.dataset.testid))
      .toEqual(['page-tab-about', 'page-tab-products', 'page-tab-quizzes']))
    expect(screen.getByTestId('page-tab-about')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('sponsor-page-products')).toBeNull()
    await userEvent.click(screen.getByTestId('page-tab-products'))
    expect(await screen.findByTestId('sponsor-page-products')).toBeInTheDocument()
    expect(screen.queryByTestId('sponsor-page-story')).toBeNull()
    // The website: a round button in the name's row, named for the company, not a line of its own.
    const website = screen.getByTestId('sponsor-page-website')
    expect(website).toHaveAccessibleName("Acme's website")
    expect(website).toHaveClass('rounded-full')
    expect(website.closest('div')).toContainElement(screen.getByTestId('sponsor-page-company'))
    await expectAccessible()
    cleanup()
    vi.restoreAllMocks()
    // No introduction and no products: the quizzes alone.
    server({ page: { ...PAGE, story: null }, products: [] })
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    expect(await screen.findByTestId('sponsor-page-publication')).toBeInTheDocument()
    expect(screen.getAllByTestId(/^page-tab-/).map((tab) => tab.dataset.testid)).toEqual(['page-tab-quizzes'])
  })

  it('makes no link of a website that is not https', async () => {
    server({ page: { ...PAGE, website: 'javascript:alert(1)' } })
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    expect(await screen.findByTestId('sponsor-page-headline')).toBeInTheDocument()
    expect(screen.queryByTestId('sponsor-page-website')).toBeNull()
  })

  it('says when no quiz is open, and when there is no such page', async () => {
    server({ live: [] })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=quizzes')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('sponsor-page-none')).toBeInTheDocument()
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
    expect(await screen.findByTestId('share-sponsor-page')).toHaveAttribute('href', '/s/acme-bakery')
  })

  it("shows a share link's cover as a public file, and no picture without one (Q115)", async () => {
    const shared = { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
      startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
      fullScore: 5, passScore: 3, maxReward: '500', sponsorCompany: 'Acme', sponsorHandle: 'acme-bakery' }
    const { asked } = server({ shared: { ...shared, cover: 'cover-1' } })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    const cover = await screen.findByTestId('share-cover')
    await waitFor(() => expect(cover.querySelector('img')).not.toBeNull())
    expect(asked).toContain('/api/public/files/cover-1/w640')
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.publication?') && a.includes('p.language=en')))
      .toBe(true)
    await expectAccessible()
    cleanup()
    vi.restoreAllMocks()
    server({ shared })
    render(<App />)
    expect(await screen.findByTestId('share-sponsor-page')).toBeInTheDocument()
    expect(screen.queryByTestId('share-cover')).toBeNull()
  })

  it('shows the listed products with their price in its currency and a link to the shop (Q60b)', async () => {
    server({ products: [
      { productId: 'p1', name: 'Rye loaf', description: 'Baked daily', image: null, price: '1200', currency: 'JPY',
        shopUrl: 'https://shop.example/rye', seq: 0 },
      { productId: 'p2', name: 'Odd', description: null, image: null, price: '9.50', currency: 'USD',
        shopUrl: 'javascript:alert(1)', seq: 1 },
    ] })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=products')
    render(<App />)
    const items = await screen.findAllByTestId('sponsor-page-products-item')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByTestId('sponsor-page-products-price').textContent).toMatch(/1,200/)
    expect(within(items[0]).getByTestId('sponsor-page-products-shop')).toHaveAttribute('href', 'https://shop.example/rye')
    expect(within(items[1]).getByTestId('sponsor-page-products-price').textContent).toMatch(/9\.50/)
    // A link that is not https is never made one.
    expect(within(items[1]).queryByTestId('sponsor-page-products-shop')).toBeNull()
    expect(within(items[1]).queryByTestId('sponsor-page-products-shop-mark')).toBeNull()
    // 2026-11-29 (the requester), as on the start page: the whole row is the link, marked by the arrow at its end; no
    // line "View in the shop" of its own.
    const row = within(items[0]).getByTestId('sponsor-page-products-shop')
    expect(row).toHaveTextContent('Rye loaf')
    expect(row).toHaveTextContent('Baked daily')
    expect(row).toHaveAttribute('target', '_blank')
    expect(within(items[0]).getByTestId('sponsor-page-products-shop-mark')).toBeInTheDocument()
    expect(items[0]).not.toHaveTextContent('View in the shop')
    // 2026-11-29 (the requester): the row in two, the price at the right edge of the right fifth.
    expect(within(items[0]).getByTestId('sponsor-page-products-side')).toHaveClass('w-1/5', 'text-right', 'items-end')
    expect(within(within(items[0]).getByTestId('sponsor-page-products-side')).getByTestId('sponsor-page-products-price'))
      .toBeInTheDocument()
    // No line over the first product, under the tab bar.
    expect(screen.getByTestId('sponsor-page-products-list')).not.toHaveClass('border-y')
    expect(screen.getByTestId('sponsor-page-products-list')).toHaveClass('border-b')
    await expectAccessible()
    // 2026-11-29: the tab names them; no heading "From the Sponsor" over them, the list named for assistive technology.
    expect(screen.queryByRole('heading', { name: 'From the Sponsor' })).toBeNull()
    expect(screen.getByTestId('sponsor-page-products')).toHaveAccessibleName('From the Sponsor')
  })

  it("counts a view of the page and an opening of a product's shop, not of a page that is not there (Q60c)",
    async () => {
      const { asked } = server({ products: [
        { productId: 'p1', name: 'Rye loaf', description: null, image: null, price: '1200', currency: 'JPY',
          shopUrl: 'https://shop.example/rye', seq: 0 },
      ] })
      window.history.replaceState(null, '', '/s/Acme-Bakery?tab=products')
      render(<App />)
      const shop = await screen.findByTestId('sponsor-page-products-shop')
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
      await screen.findByTestId('sponsor-page-home')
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
  it('shows the verified domain beside the company name, and passes axe', async () => {
    server({ page: { ...PAGE, verifiedDomain: 'acme.example' } })
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    const mark = await screen.findByTestId('sponsor-verified')
    expect(mark).toHaveTextContent('Verified company · acme.example')
    expect(mark).toHaveAttribute('aria-label', 'Verified company · acme.example')
    await expectAccessible()
  })

  it('shows nothing when the company is not verified', async () => {
    server({ page: { ...PAGE, verifiedDomain: null } })
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    await screen.findByTestId('sponsor-page-company')
    expect(screen.queryByTestId('sponsor-verified')).toBeNull()
  })
})

describe('the mini site in Chinese (2026-11-29)', () => {
  it('names the tab of the quizzes 知识问答, never "Quiz"', async () => {
    await i18n.changeLanguage('zh')
    try {
      expect(i18n.t('sponsorPage.tab.quizzes', { ns: APP })).toBe('知识问答')
    } finally {
      await i18n.changeLanguage('en')
    }
  })
})
