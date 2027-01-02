import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { SPONSOR } from '../messages'
import { newQbQueryClient } from '../qb/ConsentGate'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { pageEn, pageJa, pageZh } from './messages'
import { s33En, s33Ja, s33Q119k, s33Zh } from './s33Messages'
import { SPONSOR_PAGE_PATH, SponsorPagePage } from './SponsorPageEditor'
import { tipText } from '../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const DRAFT = { userId: 's1', handle: 'acme-bakery', language: 'en', headline: 'Fresh bread', cover: null,
  website: null, status: 'DRAFT', rejectReason: null, takedownReason: null, takenDownAt: null, publishedAt: null,
  reviewRequired: false, revision: 1 }
const PUBLISHED = { ...DRAFT, status: 'PUBLISHED', publishedAt: '2026-10-30T00:00:00Z', website: 'https://acme.example',
  revision: 4 }

/** The approved onboarding: the name, logo and introduction the page shows (Q65b). */
const APPROVED = { contactName: 'Sara', company: 'Acme Bakery', intro: 'Since 1990.', avatar: null,
  reviewStatus: 'APPROVED', approvedAt: '2026-10-14T00:00:00Z', revision: 2 }
const PRODUCT = { productId: 'pr1', name: 'Rye', description: null, image: null, price: null, currency: null,
  shopUrl: null, seq: 0, status: 'LISTED', revision: 1 }
const VERIFIED = { verificationId: 'v1', companyName: 'Acme Bakery K.K.', domain: 'acme.example', status: 'APPROVED',
  verifiedAt: '2026-10-12T00:00:00Z', verified: true }

/** The Sponsor's live publications, as S10 lists them under 进行中. */
const live = (publicationId: string, name: string, endAt: string, audience = 'PUBLIC') => ({ publicationId, name,
  status: 'LIVE', audience, endAt, startAt: '2026-11-01T00:00:00Z', regions: 'JP', languages: 'en' })
const LIVE = [live('pub1', 'Bread basics', '2026-12-02T11:00:00Z')]

interface Options {
  page?: Record<string, unknown> | null
  sponsor?: Record<string, unknown>
  products?: Record<string, unknown>[]
  views?: number[]
  answers?: Record<string, () => Response>
  live?: Record<string, unknown>[]
}

/** The server as the public page sees it. Records what the page sent. */
function server(options: Options = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let page = options.page === undefined ? DRAFT : options.page
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const name = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)?.[1]
    if (name && options.answers?.[name]) return options.answers[name]()
    // Q119k: a file's own record (the cover's size).
    if (/^\/api\/files\/[^/]+$/.test(path)) return json(200, { fileId: path.slice(11), width: 1600, height: 600, variants: [] })
    switch (path) {
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: options.sponsor ?? APPROVED }] })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return json(200, { items: page ? [{ id: 's1', version: 1, attributes: page }] : [], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorProduct/query':
        return json(200, { items: (options.products ?? []).map((p, i) => ({ id: `p${i}`, version: 1, attributes: p })),
          offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.verification':
        return json(200, { items: [VERIFIED], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.page-stats':
        return json(200, { items: (options.views ?? [3, 4]).map((views, i) => ({ day: `2026-12-0${i + 1}`, views,
          clicks: 0 })), offset: 0, limit: 400 })
      // S-5: the preview lists the Sponsor's own live publications (S10's 进行中), not the public page's read, so it
      // shows them before the page is published; one only for invited people is left out, as the public page does.
      case '/api/queries/qb.sponsor.publications':
        return json(200, { items: (options.live ?? LIVE), offset: 0, limit: 50, total: (options.live ?? LIVE).length })
      case '/api/processes/QB_SPONSOR_PROFILE_SAVE/latest':
        return json(200, { output: { userId: 's1', onboardingId: 'o1', reviewStatus: 'APPROVED', revision: 3,
          approval: null, approvalRequestId: null } })
      case '/api/processes/QB_SPONSOR_PAGE_SAVE/latest': {
        const was = page?.status
        const saved: Record<string, unknown> = { ...DRAFT, ...page, ...body,
          status: was === 'PENDING' || !was ? 'DRAFT' : was, revision: Number(page?.revision ?? 0) + 1 }
        // Stored as the column holds them (Q119k).
        if (Array.isArray(saved.socials)) saved.socials = JSON.stringify(saved.socials)
        page = saved
        return json(200, { output: { userId: 's1', handle: saved.handle, status: saved.status,
          revision: saved.revision, approval: null, approvalRequestId: null } })
      }
      case '/api/processes/QB_SPONSOR_PAGE_SUBMIT/latest':
        page = { ...page, status: 'PENDING', revision: Number(page?.revision) + 1 }
        return json(200, { output: { userId: 's1', handle: page.handle, status: 'PENDING', revision: page.revision,
          approval: 'PENDING', approvalRequestId: 'r1' } })
      case '/api/processes/QB_SPONSOR_PAGE_UNPUBLISH/latest':
        page = { ...page, status: 'DRAFT', revision: Number(page?.revision) + 1 }
        return json(200, { output: { userId: 's1', handle: page.handle, status: 'DRAFT', revision: page.revision,
          approval: null, approvalRequestId: null } })
      default:
        return json(404, {})
    }
  })
  const calls = (process: string) => posted.filter((p) => p.path === `/api/processes/${process}/latest`)
    .map((p) => p.body)
  return { calls, posted }
}

function renderPage() {
  return render(<QueryClientProvider client={newQbQueryClient()}><SponsorPagePage /></QueryClientProvider>)
}

const marks = () => within(screen.getByTestId('editor-outline')).getAllByRole('link').map((link) =>
  within(link).queryByRole('img')?.getAttribute('aria-label') ?? '')

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

describe('the public page (Q119g, board S33)', () => {
  it('has every text in every language', () => {
    for (const [english, others] of [[pageEn, [pageZh, pageJa]], [s33En, [s33Zh, s33Ja]],
      [s33Q119k.en, [s33Q119k.zh, s33Q119k.ja]]] as const) {
      const keys = keyPaths(english)
      for (const texts of others) expect(keyPaths(texts)).toEqual(keys)
      for (const lng of LANGUAGES) expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(keys))
    }
    for (const lng of LANGUAGES) expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
  })

  it('lives under the name menu', () => {
    expect(SPONSOR_PAGE_PATH).toBe('/company/page')
  })

  // The requester, 2027-01-02: the prompt for an AI was looked for here, on the page it writes.
  it('has the profile package at the top: export, import and the prompt for an AI', async () => {
    await changeLanguage('zh')
    server({ page: PUBLISHED })
    renderPage()
    const pack = await screen.findByTestId('company-pack')
    expect(within(pack).getAllByRole('button').filter((button) => button.dataset.slot !== 'info-tip')
      .map((button) => button.textContent)).toEqual(['导出', '导入', '给 AI 的提示词'])
    expect(pack.compareDocumentPosition(screen.getByTestId('sponsor-page-form')))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByTestId('profile-import-file')).toBeInTheDocument()
    await userEvent.click(within(pack).getByTestId('profile-prompt'))
    const dialog = await screen.findByTestId('profile-prompt-dialog')
    expect((within(dialog).getByTestId('profile-prompt-text') as HTMLTextAreaElement).value).toContain('- 官网地址：')
  })

  it('shows the line, the outline, the five sections, this month\'s views and the preview as drawn', async () => {
    await changeLanguage('zh')
    server({ page: PUBLISHED, products: [PRODUCT], views: [3, 4, 5] })
    renderPage()
    // The line: where the page stands, then the link and its QR code.
    const status = await screen.findByTestId('sponsor-page-status')
    expect(status).toHaveAttribute('data-status', 'PUBLISHED')
    // 8199: a 「已发布」 tag; what changes do is in the title's ⓘ (company.test).
    expect(status).toHaveTextContent(/^已发布$/)
    expect(within(status).getByTestId('sponsor-page-state')).toHaveTextContent('已发布')
    expect(within(status).getByTestId('sponsor-page-state')).toHaveClass('bg-qb-desk-ok', 'text-qb-desk-ok-foreground')
    expect(screen.getByTestId('sponsor-page-copy')).toHaveTextContent('复制主页链接')
    expect(screen.getByTestId('sponsor-page-qr')).toHaveTextContent('二维码')
    expect(screen.queryByTestId('sponsor-page-submit')).toBeNull()

    // The five sections in the board's order, the first open.
    expect(within(screen.getByTestId('editor-outline')).getAllByRole('link').map((a) => a.textContent))
      .toEqual(['名字、标志与简介', '封面', '主页地址与语言', '网站与社交账号', '主页上的商品'])
    expect(screen.getByTestId('editor-section-basics')).toHaveAttribute('data-open', 'true')
    for (const key of ['cover', 'address', 'website', 'products']) {
      expect(screen.getByTestId(`editor-section-${key}`)).toHaveAttribute('data-open', 'false')
      expect(screen.getByTestId(`tab-${key}`)).toHaveTextContent('改')
    }
    expect(screen.getByTestId('s33-summary-website')).toHaveTextContent('acme.example')
    await waitFor(() => expect(screen.getByTestId('s33-summary-products'))
      .toHaveTextContent('显示 1 件：Rye。商品本身在「Acme Bakery › 商品」里改'))
    // The basics: the name, the tagline, the introduction. Their footer waits for a change, and never says it takes
    // effect at once (Q119k: they are reviewed); the other sections' footer does.
    expect(screen.getByTestId('s33-company')).toHaveValue('Acme Bakery')
    expect(screen.getByTestId('s33-headline')).toHaveValue('Fresh bread')
    expect(screen.getByTestId('s33-intro')).toHaveValue('Since 1990.')
    expect(screen.queryByTestId('s33-footer')).toBeNull()
    expect(within(screen.getByTestId('editor-section-basics')).getByText('上传')).toBeInTheDocument()
    expect(screen.queryByTestId('s33-basics-apply')).toBeNull()

    // This month's views, summed, and the statistics.
    expect(await screen.findByTestId('s33-month-views-count')).toHaveTextContent('12 次')
    expect(screen.getByTestId('s33-month-views')).toHaveTextContent('本月主页打开')
    expect(screen.getByTestId('s33-stats-link')).toHaveTextContent('看统计')

    // The preview follows what is typed and lists the open challenges.
    const preview = screen.getByTestId('s33-preview')
    expect(within(preview).getByTestId('s33-preview-company')).toHaveTextContent('Acme Bakery')
    expect(await within(preview).findByTestId('s33-preview-verified')).toHaveTextContent('已实名认证 · acme.example')
    expect(await within(preview).findByTestId('s33-preview-challenge')).toHaveTextContent('Bread basics')
    await userEvent.type(screen.getByTestId('s33-headline'), '!')
    expect(within(preview).getByTestId('s33-preview-headline')).toHaveTextContent('Fresh bread!')
    await expectAccessible()
  })

  it('lists in the preview the publications S10 counts as live, before the page is published (S-5)', async () => {
    const { posted } = server({ live: [live('a', 'Rye week', '2026-12-03T00:00:00Z'),
      live('b', 'Invited tasting', '2026-12-04T00:00:00Z', 'INVITED'), live('c', 'Sourdough', '2026-12-05T00:00:00Z'),
      live('d', 'Croissants', '2026-12-06T00:00:00Z'), live('e', 'Baguettes', '2026-12-07T00:00:00Z')] })
    renderPage()
    const preview = await screen.findByTestId('s33-preview')
    await waitFor(() => expect(within(preview).getAllByTestId('s33-preview-challenge')).toHaveLength(3))
    expect(within(preview).getAllByTestId('s33-preview-challenge').map((row) => row.textContent))
      .toEqual([expect.stringContaining('Rye week'), expect.stringContaining('Sourdough'),
        expect.stringContaining('Croissants')])
    // Board S33 「今天 20:00 截止」: to the minute, never the seconds.
    for (const row of within(preview).getAllByTestId('s33-preview-challenge')) {
      expect(row).toHaveTextContent(/Ends \w+ \d+, \d\d:\d\d$/)
    }
    // The same read as S10's 进行中: the Sponsor's own list, status LIVE, soonest end first; not the public template.
    const read = posted.find((p) => p.path === '/api/queries/qb.sponsor.publications')!.body as {
      filters: { field: string; values?: string[] }[]; sorts: { field: string; asc: boolean }[] }
    expect(read.filters).toContainEqual(expect.objectContaining({ field: 'status', values: ['LIVE'] }))
    expect(read.sorts).toEqual([{ field: 'endAt', asc: true }])
    expect(posted.some((p) => p.path.startsWith('/api/public/'))).toBe(false)
  })

  it('writes each live line as board S33 does: today\'s end time, else the days left, then the reward (P15)', async () => {
    const now = Date.now()
    const today = new Date(now)
    today.setHours(23, 59, 0, 0)
    const soon = today.getTime() - now > 60_000 ? today : new Date(now + 60_000)
    server({ live: [
      { ...live('a', 'Rye week', soon.toISOString()), rewardMethod: 'OFFLINE_REDEEM', prizeName: 'Tasting pack' },
      { ...live('b', 'Sourdough', new Date(now + 20 * 86_400_000 + 3_600_000).toISOString()), rewardMethod: 'PLATFORM',
        rewardValue: '60' }] })
    renderPage()
    const preview = await screen.findByTestId('s33-preview')
    await waitFor(() => expect(within(preview).getAllByTestId('s33-preview-challenge-when')).toHaveLength(2))
    const [first, second] = within(preview).getAllByTestId('s33-preview-challenge-when')
    if (soon.toDateString() === new Date(now).toDateString()) {
      expect(first).toHaveTextContent(/^Ends today \d\d:\d\d · Tasting pack$/)
      expect(first).toHaveClass('text-warning')
    }
    expect(second).toHaveTextContent(/^20 days left · 60 Kudos$/)
    expect(second).not.toHaveClass('text-warning')
  })

  it('marks what is missing in the outline', async () => {
    server({ page: { ...DRAFT, headline: '' } })
    renderPage()
    await screen.findByTestId('editor-outline')
    // Basics lack a tagline (!), no cover, the address is set, no website, no products.
    await waitFor(() => expect(marks()).toEqual(['Needs you', '', 'Complete', '', '']))
    // S33-2 (walk B; P32a, boards S9 S11 S33): solid 20 px discs, ✓ on the green, ! on the alert colour, the outline's pale one.
    const discs = within(screen.getByTestId('editor-outline')).getAllByRole('link')
      .map((link) => link.querySelector('[data-mark]'))
    expect(discs.map((disc) => disc?.getAttribute('data-mark'))).toEqual(['todo', 'none', 'done', 'none', 'none'])
    expect(discs[0]).toHaveClass('bg-qb-desk-alert', 'text-qb-desk-alert-foreground', 'rounded-full', 'size-5')
    expect(discs[2]).toHaveClass('bg-primary', 'text-primary-foreground', 'rounded-full', 'size-5')
    expect(discs[1]).toHaveClass('bg-qb-outline', 'rounded-full')
    await userEvent.type(screen.getByTestId('s33-headline'), 'Fresh')
    expect(marks()[0]).toBe('Complete')
  })

  it('opens one section at a time', async () => {
    server()
    renderPage()
    await userEvent.click(await screen.findByTestId('tab-website'))
    expect(screen.getByTestId('editor-section-website')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('editor-section-basics')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('s33-website')).toBeInTheDocument()
  })

  it('saves the tagline with the page and the name, logo and introduction with the profile', async () => {
    const { calls } = server()
    renderPage()
    const intro = await screen.findByTestId('s33-intro')
    await userEvent.clear(intro)
    await userEvent.type(intro, 'Bread since 1990.')
    await userEvent.type(screen.getByTestId('s33-headline'), '!')
    await userEvent.click(screen.getByTestId('s33-save'))
    await waitFor(() => expect(calls('QB_SPONSOR_PROFILE_SAVE')).toHaveLength(1))
    expect(calls('QB_SPONSOR_PAGE_SAVE')).toHaveLength(1)
    expect(calls('QB_SPONSOR_PAGE_SAVE')[0]).toMatchObject({ handle: 'acme-bakery', headline: 'Fresh bread!',
      baseRevision: 1 })
    expect(calls('QB_SPONSOR_PROFILE_SAVE')[0]).toMatchObject({ company: 'Acme Bakery', intro: 'Bread since 1990.',
      baseRevision: 2, displayName: 'Sara' })
    expect(await screen.findByTestId('sponsor-page-done')).toHaveTextContent('Saved. Learners see it now.')
  })

  it('saves only the page when only the tagline changed, and says it shows at once', async () => {
    await changeLanguage('zh')
    const { calls } = server()
    renderPage()
    await userEvent.type(await screen.findByTestId('s33-headline'), '!')
    // The tagline is saved at once, beside fields that are reviewed: it says so, like the other sections.
    expect(tipText('s33-basics-footer')).toContain('保存后立即生效。')
    // 4277: 放弃改动 · 保存 ⓘ: the ⓘ follows the main button.
    expect(screen.getByTestId('s33-discard').nextElementSibling).toBe(screen.getByTestId('s33-save'))
    expect(screen.getByTestId('s33-save').nextElementSibling).toBe(screen.getByTestId('s33-basics-footer'))
    expect(screen.getByTestId('s33-discard')).toHaveTextContent('放弃改动')
    expect(screen.getByTestId('s33-save')).toHaveTextContent('保存')
    expect(screen.getByTestId('s33-save')).not.toHaveTextContent('提交审核')
    await userEvent.click(screen.getByTestId('s33-save'))
    await waitFor(() => expect(calls('QB_SPONSOR_PAGE_SAVE')).toHaveLength(1))
    expect(calls('QB_SPONSOR_PROFILE_SAVE')).toEqual([])
  })

  it('tells the review when the tagline and a reviewed field both changed', async () => {
    await changeLanguage('zh')
    server()
    renderPage()
    await userEvent.type(await screen.findByTestId('s33-headline'), '!')
    await userEvent.type(screen.getByTestId('s33-company'), ' Co')
    expect(tipText('s33-basics-footer'))
      .toContain('提交后，学者照旧看到现在的版本，审核通过才换上新的（一般一个工作日）。')
    expect(tipText('s33-basics-footer')).not.toContain('保存后立即生效')
    expect(screen.getByTestId('s33-discard')).toHaveTextContent('放弃改动')
    expect(screen.getByTestId('s33-save')).toHaveTextContent('提交审核')
  })

  it('keeps what the Sponsor typed when the AI\'s names come in meanwhile, and shows them', async () => {
    // The AI's names of the company come in without a new revision: the page reads them again and keeps the typing.
    const options: Options = { page: PUBLISHED }
    server(options)
    const client = newQbQueryClient()
    render(<QueryClientProvider client={client}><SponsorPagePage /></QueryClientProvider>)
    await userEvent.type(await screen.findByTestId('s33-company'), ' Co')
    options.sponsor = { ...APPROVED, companyLanguage: 'en', changeStatus: 'PENDING', changeCompany: 'Acme Bakery',
      changeIntro: 'Since 1990.', changeAvatar: null, changeIntroTranslations: null, changeRequestId: 'r9',
      changeCompanyLanguage: 'en', changeCompanyUntranslated: false,
      changeCompanyTranslations: JSON.stringify({ ja: { company: { text: 'アクメ・ベーカリー', hash: 'h',
        origin: 'AI', confirmed: false } } }) }
    await client.invalidateQueries()
    await waitFor(() => expect(screen.getByTestId('s33-company-ja')).toHaveValue('アクメ・ベーカリー'))
    expect(screen.getByTestId('s33-company')).toHaveValue('Acme Bakery Co')
  })

  it('discards the basics\' changes', async () => {
    server()
    renderPage()
    const company = await screen.findByTestId('s33-company')
    await userEvent.type(company, ' Co')
    await userEvent.click(screen.getByTestId('s33-discard'))
    expect(company).toHaveValue('Acme Bakery')
  })

  it('leads a Sponsor not approved yet to the application for the basics', async () => {
    server({ sponsor: { ...APPROVED, reviewStatus: 'PENDING', approvedAt: null } })
    renderPage()
    expect(await screen.findByTestId('s33-basics-apply')).toHaveTextContent('being reviewed')
    expect(screen.getByTestId('s33-basics-open-apply')).toHaveAttribute('href', '/company/basics')
    expect(screen.queryByTestId('s33-company')).toBeNull()
    expect(screen.queryByTestId('s33-basics-footer')).toBeNull()
    expect(screen.getByTestId('sponsor-page-status')).not.toHaveTextContent('reviewed by your operator first')
    await expectAccessible()
  })

  it('offers the page in more languages and takes the tagline in each through the one switch (Q73c, Q119b)',
    async () => {
      const { calls } = server()
      renderPage()
      await userEvent.click(await screen.findByTestId('tab-address'))
      // S33-1 (walk B): the switch is on top with the one language alone too.
      expect(within(screen.getByTestId('editor-language')).getAllByRole('button')).toHaveLength(1)
      await userEvent.click(screen.getByTestId('sponsor-page-offer-zh'))
      // The switch says what is left in Chinese; the address is to do until then.
      expect(screen.getByTestId('editor-language-zh')).toHaveAttribute('data-left', '1')
      expect(marks()[2]).toBe('Needs you')
      await userEvent.click(screen.getByTestId('sponsor-page-main-zh'))
      await userEvent.click(screen.getByTestId('tab-basics'))
      await userEvent.click(screen.getByTestId('editor-language-zh'))
      const headline = within(screen.getByTestId('s33-headline-translations-zh'))
        .getByTestId('s33-headline-translations-input')
      await userEvent.type(headline, '新鲜面包')
      expect(screen.getByTestId('editor-language-zh')).toHaveAttribute('data-left', '0')
      await userEvent.click(screen.getByTestId('s33-save'))
      await waitFor(() => expect(calls('QB_SPONSOR_PAGE_SAVE')).toHaveLength(1))
      expect(calls('QB_SPONSOR_PAGE_SAVE')[0]).toMatchObject({ languages: ['zh', 'en'],
        translations: { zh: { headline: '新鲜面包' } } })
      await expectAccessible()
    })

  it('creates the page, then sends it for review once saved', async () => {
    const { calls } = server({ page: null })
    renderPage()
    expect(await screen.findByTestId('sponsor-page-status')).toHaveAttribute('data-status', 'NONE')
    expect(screen.queryByTestId('sponsor-page-submit')).toBeNull()
    await userEvent.type(screen.getByTestId('s33-headline'), 'Fresh bread daily')
    await userEvent.click(screen.getByTestId('tab-address'))
    await userEvent.type(screen.getByTestId('sponsor-page-handle'), 'Acme-Bakery')
    await userEvent.click(screen.getByTestId('s33-save'))
    await waitFor(() => expect(screen.getByTestId('sponsor-page-status')).toHaveAttribute('data-status', 'DRAFT'))
    expect(calls('QB_SPONSOR_PAGE_SAVE')[0]).toMatchObject({ handle: 'acme-bakery', headline: 'Fresh bread daily',
      baseRevision: null })

    await userEvent.click(await screen.findByTestId('sponsor-page-submit'))
    await waitFor(() => expect(screen.getByTestId('sponsor-page-status')).toHaveAttribute('data-status', 'PENDING'))
    expect(calls('QB_SPONSOR_PAGE_SUBMIT')).toEqual([{ baseRevision: 1 }])
    expect(await screen.findByTestId('sponsor-page-done')).toHaveTextContent('Submitted for review.')
  })

  it('asks to save before sending changes for review', async () => {
    server()
    renderPage()
    const submit = await screen.findByTestId('sponsor-page-submit')
    expect(submit).toBeEnabled()
    await userEvent.type(screen.getByTestId('s33-headline'), '!')
    expect(submit).toBeDisabled()
  })

  it('says a pasted address is not a link name and applies the suggested name and website (F-F9)', async () => {
    const { calls } = server({ page: null })
    renderPage()
    await userEvent.click(await screen.findByTestId('tab-address'))
    const handle = screen.getByTestId('sponsor-page-handle')
    await userEvent.click(handle)
    await userEvent.paste('https://www.aini-helmet-official.com/shop')
    expect(handle).toHaveValue('https://www.aini-helmet-official.com/shop')
    expect(screen.getByTestId('sponsor-page-handle-address')).toHaveTextContent('looks like a website')
    await userEvent.click(screen.getByTestId('sponsor-page-handle-suggest'))
    expect(handle).toHaveValue('aini-helmet-official')
    expect(calls('QB_SPONSOR_PAGE_SAVE')).toEqual([])
    await userEvent.click(screen.getByTestId('tab-website'))
    expect(screen.getByTestId('s33-website')).toHaveValue('https://www.aini-helmet-official.com/shop')
  })

  it('offers to replace a logo there is, and to upload one only when there is none (board S33)', async () => {
    await changeLanguage('zh')
    server({ page: PUBLISHED, sponsor: { ...APPROVED, avatar: 'file-logo' } })
    renderPage()
    await screen.findByTestId('s33-logo-upload')
    expect(within(screen.getByTestId('editor-section-basics')).getByText('换一张')).toBeInTheDocument()
    expect(within(screen.getByTestId('editor-section-basics')).queryByText('上传')).toBeNull()
  })

  describe('a change of the name, logo and introduction goes to the operator (Q119k, board S33)', () => {
    const CHANGE = { changeStatus: 'PENDING', changeCompany: 'Acme Bread', changeIntro: 'Bread since 1990.',
      changeAvatar: null, changeIntroTranslations: null, changeRequestId: 'r9',
      changeSubmittedAt: '2026-12-02T05:05:00Z', changeRejectReason: null }

    it('says so by the section, and submits a change of them for review as the board draws', async () => {
      await changeLanguage('zh')
      const { calls } = server({ page: PUBLISHED, answers: { QB_SPONSOR_PROFILE_SAVE: () => json(200, { output: {
        userId: 's1', onboardingId: 'o1', reviewStatus: 'APPROVED', revision: 3, approval: 'PENDING',
        approvalRequestId: 'r9' } }) } })
      renderPage()
      expect(await screen.findByTestId('s33-basics-reviewed')).toHaveTextContent('改动要经运营商审核')
      expect(screen.queryByTestId('s33-footer')).toBeNull()
      await userEvent.type(screen.getByTestId('s33-company'), ' Co')
      expect(screen.getByTestId('s33-discard')).toHaveTextContent('放弃改动')
      expect(tipText('s33-basics-footer'))
      .toContain('提交后，学者照旧看到现在的版本，审核通过才换上新的（一般一个工作日）。')
      expect(screen.getByTestId('s33-save')).toHaveTextContent('提交审核')
      // Takers keep the approved name meanwhile, and so does the preview.
      expect(within(screen.getByTestId('s33-preview')).getByTestId('s33-preview-company')).toHaveTextContent('Acme Bakery')
      await userEvent.click(screen.getByTestId('s33-save'))
      await waitFor(() => expect(calls('QB_SPONSOR_PROFILE_SAVE')).toHaveLength(1))
      expect(calls('QB_SPONSOR_PROFILE_SAVE')[0]).toMatchObject({ company: 'Acme Bakery Co' })
      expect(calls('QB_SPONSOR_PAGE_SAVE')).toEqual([])
      expect(await screen.findByTestId('sponsor-page-done')).toHaveTextContent('已提交审核')
    })

    it('edits a change in review, while the preview keeps what Learners see', async () => {
      server({ page: PUBLISHED, sponsor: { ...APPROVED, ...CHANGE } })
      renderPage()
      expect(await screen.findByTestId('s33-company')).toHaveValue('Acme Bread')
      expect(screen.getByTestId('s33-intro')).toHaveValue('Bread since 1990.')
      expect(screen.getByTestId('s33-change-pending')).toHaveTextContent('In review')
      expect(within(screen.getByTestId('s33-preview')).getByTestId('s33-preview-company')).toHaveTextContent('Acme Bakery')
      // Nothing typed: the change stays as it is, and the section has no footer.
      expect(screen.queryByTestId('s33-footer')).toBeNull()
      await expectAccessible()
    })

    it('shows the reason of a change sent back', async () => {
      server({ page: PUBLISHED, sponsor: { ...APPROVED, ...CHANGE, changeStatus: 'REJECTED',
        changeRejectReason: 'Use the registered name.' } })
      renderPage()
      expect(await screen.findByTestId('s33-change-rejected')).toHaveTextContent('Use the registered name.')
      expect(screen.queryByTestId('s33-change-pending')).toBeNull()
    })
  })

  it('takes the social accounts and the cover\'s description, and sums them up as the board does (Q119k)', async () => {
    await changeLanguage('zh')
    const { calls } = server({ page: { ...PUBLISHED, cover: 'file-cover', coverAlt: '茶山的照片' } })
    renderPage()
    await waitFor(() => expect(screen.getByTestId('s33-summary-cover'))
      .toHaveTextContent('茶山的照片 · 1600×600，学者在主页顶上看到'))
    await userEvent.click(screen.getByTestId('tab-website'))
    // The other sections take effect at once, and say so.
    expect(tipText('s33-basics-footer')).toContain('保存后立即生效。')
    expect(screen.getByTestId('s33-social-add')).toHaveTextContent('＋ 加一个账号')
    await userEvent.click(screen.getByTestId('s33-social-add'))
    await userEvent.type(screen.getByTestId('s33-social-handle'), '@acme_bakery')
    await userEvent.click(screen.getByTestId('s33-save'))
    await waitFor(() => expect(calls('QB_SPONSOR_PAGE_SAVE')).toHaveLength(1))
    expect(calls('QB_SPONSOR_PAGE_SAVE')[0]).toMatchObject({ socials: [{ kind: 'INSTAGRAM', handle: 'acme_bakery' }],
      coverAlt: '茶山的照片' })
    await userEvent.click(screen.getByTestId('tab-basics'))
    await waitFor(() => expect(screen.getByTestId('s33-summary-website'))
      .toHaveTextContent('acme.example · Instagram @acme_bakery'))
  })

  it('shows the reasons of a takedown and of a review that sent it back', async () => {
    server({ page: { ...DRAFT, status: 'TAKEN_DOWN', takedownReason: 'QB_ACCOUNT_SUSPENDED', reviewRequired: true } })
    const { unmount } = renderPage()
    expect(await screen.findByTestId('sponsor-page-takedown-reason')).toHaveTextContent('Your account was suspended.')
    unmount()
    vi.restoreAllMocks()
    server({ page: { ...DRAFT, status: 'REJECTED', rejectReason: 'Tone it down' } })
    renderPage()
    expect(await screen.findByTestId('sponsor-page-reject-reason')).toHaveTextContent('Tone it down')
  })

  it('opens the QR code and unpublishes a published page on confirmation', async () => {
    const { calls } = server({ page: PUBLISHED })
    renderPage()
    await userEvent.click(await screen.findByTestId('sponsor-page-qr'))
    expect(await screen.findByTestId('s33-qr-dialog')).toHaveTextContent(`${window.location.origin}/taker/s/acme-bakery`)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByTestId('tab-address'))
    await userEvent.click(screen.getByTestId('sponsor-page-unpublish'))
    await userEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(calls('QB_SPONSOR_PAGE_UNPUBLISH')).toEqual([{ baseRevision: 4 }]))
  })

  it('saves the whole page with the one 保存 and says which section a refusal stopped at', async () => {
    const { calls } = server({ answers: {
      QB_SPONSOR_PROFILE_SAVE: () => json(422, { title: 'Unprocessable', status: 422, violations: [{ field: 'intro',
        ruleCode: 'QB_SPONSOR_INTRO', message: 'No web addresses.' }] }),
    } })
    renderPage()
    await userEvent.type(await screen.findByTestId('s33-intro'), ' www.x.example')
    await userEvent.click(screen.getByTestId('tab-website'))
    await userEvent.clear(screen.getByTestId('s33-website'))
    await userEvent.type(screen.getByTestId('s33-website'), 'https://acme.example/shop')
    expect(screen.getAllByTestId('s33-save')).toHaveLength(1)
    await userEvent.click(screen.getByTestId('s33-save'))
    await waitFor(() => expect(calls('QB_SPONSOR_PROFILE_SAVE')).toHaveLength(1))
    expect(calls('QB_SPONSOR_PAGE_SAVE')[0]).toMatchObject({ website: 'https://acme.example/shop' })
    expect(await screen.findByTestId('s33-save-failed')).toHaveTextContent('Name, logo')
  })

  it("shows the server's refusal at the field", async () => {
    server({ answers: {
      QB_SPONSOR_PAGE_SAVE: () => json(422, { title: 'Unprocessable', status: 422, violations: [{ field: 'website',
        ruleCode: 'QB_SPONSOR_PAGE_WEBSITE', message: 'Use an https address.' }] }),
    } })
    renderPage()
    await userEvent.click(await screen.findByTestId('tab-website'))
    await userEvent.type(screen.getByTestId('s33-website'), 'http://x')
    await userEvent.click(screen.getByTestId('s33-save'))
    expect(await screen.findByText('Use an https address.')).toBeInTheDocument()
    expect(screen.getByTestId('s33-website')).toHaveAttribute('aria-invalid', 'true')
    await expectAccessible()
  })

  it('passes axe in the dark too', async () => {
    document.documentElement.classList.add('dark')
    try {
      server({ page: PUBLISHED, products: [PRODUCT] })
      renderPage()
      await screen.findByTestId('s33-company')
      await expectAccessible()
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })
})
