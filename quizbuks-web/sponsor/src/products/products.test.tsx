import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { formatPrice, priceScale } from '../qb/products'
import { productsEn, productsJa, productsZh } from './messages'
import { placementMessages } from './placementMessages'
import { currencySign, groupedPrice, moved, quizzesOf, shownParts } from './ProductsPage'
import { QuizProductsPanel } from './QuizProductsPanel'
import { readMyProducts } from './api'
import { tipText } from '../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const RYE = { productId: 'p1', userId: 's1', name: 'Rye loaf', description: 'Baked daily', image: null, price: '1200',
  currency: 'JPY', shopUrl: 'https://shop.example/rye', status: 'LISTED', seq: 0, takedownReason: null, revision: 2 }
const CAKE = { ...RYE, productId: 'p2', name: 'Cake', price: '9.50', currency: 'USD', shopUrl: 'https://shop.example/cake',
  status: 'TAKEN_DOWN', seq: 1, takedownReason: 'Misleading', revision: 4 }

/** The server as the products pages see it, for an approved sponsor. Records what was posted. */
function server(options: { products?: Record<string, unknown>[]; links?: Record<string, unknown>[];
  answers?: Record<string, () => Response>; limit?: number | null | 'fail'; paged?: boolean
  /** F-S6d: the quiz's questions as `qb.sponsor.quiz-questions` numbers them. */
  questions?: Record<string, unknown>[] } = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const name = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)?.[1]
    if (name && options.answers?.[name]) return options.answers[name]()
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.me'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorProduct/query': {
        const all = (options.products ?? [RYE, CAKE]).map((row) => ({ id: row.productId, version: 1, attributes: row }))
        if (!options.paged) return json(200, { items: all, offset: 0, limit: 200 })
        // As the server answers: a page from the offset, and the total.
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? 20)
        return json(200, { items: all.slice(offset, offset + limit), total: all.length, offset, limit })
      }
      // F-C11: the products' limit (qb.products.max).
      case '/api/queries/qb.sponsor.product-limit':
        if (options.limit === 'fail') return json(404, {})
        return json(200, { items: [{ max: options.limit === undefined ? 50 : options.limit }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbQuizProduct/query':
        return json(200, { items: (options.links ?? []).map((row, i) => ({ id: `l${i}`, version: 1, attributes: row })),
          offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.quiz-questions': {
        const all = options.questions ?? []
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? 50)
        return json(200, { items: all.slice(offset, offset + limit), offset, limit, total: all.length })
      }
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/processes/QB_PRODUCT_SAVE/latest':
        return json(200, { output: { productId: body?.productId ?? 'new1', status: 'LISTED', revision: 1 } })
      case '/api/processes/QB_PRODUCT_DELETE/latest':
        return json(200, { output: { productId: body?.productId, status: null, revision: 1 } })
      case '/api/processes/QB_PRODUCT_PLACEMENT_SET/latest':
        return json(200, { output: { productId: body?.product?.productId ?? 'new1',
          status: body?.onPage || body?.quizIds?.length ? 'LISTED' : 'UNLISTED', revision: 3, quizzes: 1 } })
      case '/api/queries/qb.sponsor.quizzes':
        return json(200, { items: [{ quizId: 'qa', title: 'Bread' }, { quizId: 'qb', title: 'Cake' }],
          offset: 0, limit: 50, total: 2 })
      case '/api/processes/QB_QUIZ_PRODUCTS_SET/latest':
        return json(200, { output: { quizId: body?.quizId, links: 1 } })
      default:
        return json(404, {})
    }
  })
  const calls = (process: string) => posted.filter((p) => p.path === `/api/processes/${process}/latest`)
    .map((p) => p.body)
  return { calls, posted }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe("the Sponsor's products (Q60b, Q119i board S29b)", () => {
  it('have every text in every language, and format prices with their currency’s decimals', () => {
    for (const [name, en, others] of [['products', productsEn, [['zh', productsZh], ['ja', productsJa]]],
      ['placement', placementMessages.en, [['zh', placementMessages.zh], ['ja', placementMessages.ja]]]] as const) {
      const english = keyPaths(en)
      for (const [lng, texts] of others) expect(keyPaths(texts), `${name} ${lng}`).toEqual(english)
      for (const lng of LANGUAGES) {
        expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      }
    }
    for (const lng of LANGUAGES) expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    expect(priceScale('JPY')).toBe(0)
    expect(priceScale('USD')).toBe(2)
    expect(formatPrice('1200', 'JPY', 'en')).toBe('¥1,200')
    // T4 (㉑e): the yen is "¥" in every language, never "JP¥".
    expect(formatPrice('168', 'JPY', 'zh')).toBe('¥168')
    expect(formatPrice('168', 'JPY', 'ja')).toBe('¥168')
    expect(formatPrice('9.5', 'USD', 'en')).toBe('$9.50')
  })

  it('say where a product shows and move one in a list', () => {
    const links = [{ quizId: 'qa', questionNo: 0, productId: 'p1', seq: 0 },
      { quizId: 'qa', questionNo: 2, productId: 'p1', seq: 0 }, { quizId: 'qb', questionNo: 0, productId: 'p1', seq: 1 },
      { quizId: 'qb', questionNo: 0, productId: 'p2', seq: 0 }]
    expect(quizzesOf('p1', links)).toEqual(['qa', 'qb'])
    expect(shownParts({ status: 'LISTED', onPage: true }, 2)).toEqual({ page: true, quizzes: 2 })
    expect(shownParts({ status: 'LISTED', onPage: false }, 0)).toBeNull()
    expect(shownParts({ status: 'UNLISTED', onPage: true }, 1)).toBeNull()
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moved(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    // Board S29b: "¥2,800", the sign alone beside the price field.
    expect(formatPrice('2800', 'JPY', 'zh', true)).toBe('¥2,800')
    expect(currencySign('JPY')).toBe('¥')
    expect(currencySign('USD')).toBe('$')
    expect(groupedPrice('2800')).toBe('2,800')
    expect(groupedPrice('1234567.50')).toBe('1,234,567.50')
    expect(groupedPrice('12a')).toBe('12a')
  })

  it('lists them with their state, where they show, and the reason of a takedown in the panel', async () => {
    server({ links: [{ quizId: 'qa', questionNo: 0, productId: 'p1', seq: 0 }] })
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    const rows = await screen.findAllByTestId('product')
    expect(rows.map((row) => row.dataset.status)).toEqual(['LISTED', 'TAKEN_DOWN'])
    expect(within(rows[1]).getByTestId('product-state')).toHaveTextContent('Taken down by the platform')
    // S29b-2 (walk B): the row counts the quizzes it shows with ("主页 · 1 个知识问答"), from the links read.
    expect(within(rows[0]).getByTestId('product-shown')).toHaveTextContent('1 quiz')
    // S29b-4: the handle is the board's "⋮⋮" (two columns of dots) at its size, not a faint 16 px mark.
    expect(within(rows[0]).getByTestId('product-drag').querySelector('svg')).toHaveClass('size-5')
    expect(screen.getByTestId('products-count')).toHaveTextContent('2 · at most 50')
    // 4277: the count's ⓘ is named by the count, not by the page.
    // (The count's box also holds its widest form, unseen, so it keeps its width: the name is the shown count.)
    expect(screen.getByTestId('products-drag-note')).toHaveAccessibleName('About: 2 · at most 50')
    // Q119v (S29b): no row of the Sponsor's own pages above the products (approved Q119v plan, A25).
    expect(screen.queryByRole('navigation', { name: 'Your Sponsor pages' })).toBeNull()
    expect(screen.queryByTestId('page-tab-page')).toBeNull()
    // The first is open at the start.
    expect(await screen.findByTestId('product-panel-name')).toHaveTextContent('Rye loaf')
    // S29b-5: no "图片" label in the panel, the file box is named for assistive tech only.
    const panel = screen.getByTestId('product-panel')
    expect(within(panel).queryByText('Image')).toBeNull()
    expect(within(panel).getByTestId('product-image')).toHaveAccessibleName('Image')
    // It starts from the links read: Rye shows with Bread.
    const quizzes = await screen.findAllByTestId('product-quiz')
    expect(within(quizzes[0]).getByTestId('product-quiz-check')).toBeChecked()
    expect(within(quizzes[1]).getByTestId('product-quiz-check')).not.toBeChecked()
    await userEvent.click(within(rows[1]).getByTestId('product-open'))
    expect(await screen.findByTestId('product-takedown')).toHaveTextContent('Misleading')
    await expectAccessible()
  })

  it('keeps 添加商品 in the head at 390, not a floating button (board S29b)', async () => {
    server()
    const width = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    try {
      window.history.replaceState(null, '', '/company/products')
      render(<App />)
      const add = await screen.findByTestId('product-add')
      expect(add).toHaveTextContent('Add a product')
      expect(add.closest('[data-slot="fab"]')).toBeNull()
      expect(document.querySelector('[data-slot="fab"]')).toBeNull()
      // At 390 each row still says its state (上架 green), and the panel puts the image left of 名称, 价格 beside 商品编号.
      const states = (await screen.findAllByTestId('product-state-narrow')).map((state) => state.textContent)
      expect(states.length).toBeGreaterThan(0)
      expect(states.every((state) => /^ · \S/.test(state ?? ''))).toBe(true)
      await userEvent.click(screen.getAllByTestId('product-open')[0])
      const panel = await screen.findByTestId('product-panel')
      expect(within(within(panel).getByTestId('product-image-row')).getByTestId('product-name')).toBeInTheDocument()
      const pair = within(panel).getByTestId('product-price-code')
      expect(pair).toHaveClass('grid-cols-2')
      // Board S29b: the pair sits under 名称, beside the image; 简介's ⓘ points at the switch above (4277).
      expect(within(panel).getByTestId('product-image-row')).toContainElement(pair)
      expect(tipText('product-description-hint', panel)).toContain('with the language switch above')
      expect(within(pair).getByTestId('product-price')).toBeInTheDocument()
      expect(within(pair).getByTestId('product-code')).toBeInTheDocument()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    }
  })

  it('groups the price while it is not being edited and saves the digits (S29b: 「2,800」)', async () => {
    const { calls } = server()
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    await screen.findAllByTestId('product')
    await userEvent.click(screen.getByTestId('product-add'))
    const panel = await screen.findByTestId('product-panel')
    await userEvent.type(within(panel).getByTestId('product-name'), 'Baguette')
    const price = within(panel).getByTestId('product-price')
    await userEvent.type(price, '2800')
    expect(price).toHaveValue('2800')
    await userEvent.type(within(panel).getByTestId('product-shop'), 'https://shop.example/baguette')
    expect(price).toHaveValue('2,800')
    await userEvent.click(within(panel).getByTestId('product-save'))
    await waitFor(() => expect(calls('QB_PRODUCT_PLACEMENT_SET')).toHaveLength(1))
    expect(calls('QB_PRODUCT_PLACEMENT_SET')[0]).toMatchObject({ product: { price: '2800' } })
  })

  it('adds one in the panel, last, with where it shows', async () => {
    const { calls } = server()
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    await screen.findAllByTestId('product')
    await userEvent.click(screen.getByTestId('product-add'))
    const panel = await screen.findByTestId('product-panel')
    await userEvent.type(within(panel).getByTestId('product-name'), 'Baguette')
    await userEvent.type(within(panel).getByTestId('product-price'), '350')
    await userEvent.type(within(panel).getByTestId('product-shop'), 'https://shop.example/baguette')
    // Q100e: the sponsor's own code, trimmed.
    await userEvent.type(within(panel).getByTestId('product-code'), ' BREAD-1 ')
    const quizzes = await within(panel).findAllByTestId('product-quiz')
    expect(quizzes.map((quiz) => quiz.textContent)).toEqual(['Quiz “Bread”', 'Quiz “Cake”'])
    await userEvent.click(within(quizzes[1]).getByTestId('product-quiz-check'))
    await userEvent.click(within(panel).getByTestId('product-save'))
    await waitFor(() => expect(calls('QB_PRODUCT_PLACEMENT_SET')).toHaveLength(1))
    expect(calls('QB_PRODUCT_PLACEMENT_SET')[0]).toMatchObject({ onPage: true, quizIds: ['qb'],
      product: { productId: null, name: 'Baguette', price: '350', currency: 'JPY',
        shopUrl: 'https://shop.example/baguette', listed: true, seq: 2, baseRevision: null, code: 'BREAD-1' } })
  })

  it('cannot tick a quiz already showing three other products', async () => {
    server({ links: ['x1', 'x2', 'x3'].map((productId, seq) => ({ quizId: 'qa', questionNo: 0, productId, seq })) })
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    const quizzes = await within(await screen.findByTestId('product-panel')).findAllByTestId('product-quiz')
    expect(within(quizzes[0]).getByTestId('product-quiz-check')).toBeDisabled()
    expect(within(quizzes[1]).getByTestId('product-quiz-check')).toBeEnabled()
  })

  // F-C1c: the hub's address and the one before it lead to the products under the Sponsor's name.
  it.each(['/profile/products', '/products'])('leads %s to the products under the Sponsor’s name', async (from) => {
    server()
    window.history.replaceState(null, '', from)
    render(<App />)
    await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/company/products'))
    expect(await screen.findByTestId('products')).toBeInTheDocument()
    expect(screen.getByTestId('avatar-menu-open')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('page-tab-products-section')).toBeNull()
  })

  it("shows the server's refusal of a price at the field", async () => {
    server({ answers: { QB_PRODUCT_PLACEMENT_SET: () => json(422, { title: 'Unprocessable', status: 422, violations: [
      { field: 'product.price', ruleCode: 'QB_PRODUCT_PRICE', message: 'No decimals in yen.' }] }) } })
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    const panel = await screen.findByTestId('product-panel')
    await userEvent.click(within(panel).getByTestId('product-save'))
    expect(await within(panel).findByText('No decimals in yen.')).toBeInTheDocument()
    expect(within(panel).getByTestId('product-price')).toHaveAttribute('aria-invalid', 'true')
  })

  // F-C11: the limit is the parameter qb.products.max, as the server reads it.
  it('take the limit from the server', async () => {
    const { calls } = server({ limit: 2 })
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('products-count')).toHaveTextContent('2 · at most 2'))
    expect(screen.getByTestId('product-add')).toHaveAttribute('aria-disabled', 'true')
    // Said beside the disabled button, directly (a blocking hint, not an ⓘ).
    expect(screen.getByTestId('products-full')).toHaveTextContent('Up to 2 · full')
    expect(screen.getByTestId('product-add')).toHaveAccessibleDescription('Up to 2 · full')
    await expectAccessible()
    expect(calls('QB_PRODUCT_PLACEMENT_SET')).toEqual([])
  })

  it('with the limit unknown, leave it to the save', async () => {
    server({ limit: 'fail' })
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    expect(await screen.findAllByTestId('product')).toHaveLength(2)
    await waitFor(() => expect(screen.getByTestId('products-count')).toHaveTextContent('2 products'))
    expect(screen.getByTestId('product-add')).not.toHaveAttribute('aria-disabled')
    expect(screen.queryByTestId('products-full')).not.toBeInTheDocument()
  })

  it('are read a page at a time, all of them', async () => {
    const many = Array.from({ length: 450 }, (_, i) => ({ ...RYE, productId: `p${i}`, name: `Item ${i}`, seq: i }))
    server({ products: many, paged: true })
    const products = await readMyProducts()
    expect(products).toHaveLength(450)
    expect(products.at(-1)?.productId).toBe('p449')
  })

  it('moves one with the arrow keys on its handle', async () => {
    const { calls } = server()
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    const handle = await screen.findByRole('button', { name: 'Move Rye loaf (arrow keys)' })
    handle.focus()
    await userEvent.keyboard('{ArrowDown}')
    await waitFor(() => expect(calls('QB_PRODUCT_SAVE')).toHaveLength(2))
    expect(calls('QB_PRODUCT_SAVE').map((c) => [c.productId, c.seq])).toEqual([['p2', 0], ['p1', 1]])
  })

  it('unlists one, and deletes one on confirmation, from its ··· menu', async () => {
    const { calls } = server({ products: [RYE, CAKE, { ...RYE, productId: 'p3', name: 'Bun', status: 'UNLISTED', seq: 2 }] })
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'More for Rye loaf' }))
    await userEvent.click(await screen.findByTestId('product-unlist'))
    await waitFor(() => expect(calls('QB_PRODUCT_PLACEMENT_SET')).toHaveLength(1))
    expect(calls('QB_PRODUCT_PLACEMENT_SET')[0]).toMatchObject({ onPage: false, quizIds: [],
      product: { productId: 'p1', baseRevision: 2 } })
    // Taken down, or not listed, it has nothing to unlist.
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'More for Bun' }))
    expect(await screen.findByTestId('product-delete')).toBeInTheDocument()
    expect(screen.queryByTestId('product-unlist')).toBeNull()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'More for Cake' }))
    expect(screen.queryByTestId('product-unlist')).toBeNull()
    await userEvent.click(await screen.findByTestId('product-delete'))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(calls('QB_PRODUCT_DELETE')).toEqual([{ productId: 'p2' }]))
  })

  it('shows the language switch with the page’s one language alone (S29b: "跟着上面的语言切换")', async () => {
    server()
    window.history.replaceState(null, '', '/company/products')
    render(<App />)
    const panel = await screen.findByTestId('product-panel')
    const languages = within(panel).getByTestId('editor-language')
    expect(within(languages).getAllByRole('button')).toHaveLength(1)
    expect(within(languages).getByRole('button')).toHaveTextContent('· main')
    expect(within(languages).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByTestId('product-translations')).toBeNull()
  })
})

describe("a quiz's products (Q60b)", () => {
  const questions = [
    { questionId: 'q1', questionNo: 1, stem: 'Capital of France?', image: null, points: 2, optionCount: 0 },
    { questionId: 'q2', questionNo: 2, stem: 'Capital of Japan?', image: null, points: 3, optionCount: 0 },
  ]

  function renderPanel() {
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <QuizProductsPanel quizId="quiz1" />
      </QueryClientProvider>,
    )
  }

  it('starts from the links saved and sends the whole quiz’s again', async () => {
    const { calls } = server({ links: [{ quizId: 'quiz1', questionNo: 0, productId: 'p2', seq: 0 },
      { quizId: 'quiz1', questionNo: 2, productId: 'p1', seq: 0 },
      { quizId: 'quiz1', questionNo: 3, productId: 'p1', seq: 0 }], questions })
    renderPanel()
    expect(await screen.findByTestId('quiz-product-slot-1')).toHaveTextContent('Cake')
    expect(screen.getByTestId('quiz-product-slot-2')).toHaveTextContent('None')
    expect(await screen.findByTestId('question-product-2')).toHaveTextContent('Rye loaf')
    // A number beyond the draft's questions is shown, so it can be removed.
    expect(screen.getByTestId('question-product-3-gone')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('question-product-3'))
    await userEvent.click(await screen.findByRole('option', { name: 'None' }))
    await userEvent.click(screen.getByTestId('quiz-product-slot-2'))
    await userEvent.click(await screen.findByRole('option', { name: 'Rye loaf' }))
    await userEvent.click(screen.getByTestId('quiz-products-save'))
    await waitFor(() => expect(calls('QB_QUIZ_PRODUCTS_SET')).toEqual([{ quizId: 'quiz1',
      quizProducts: ['p2', 'p1'], questionProducts: [{ questionNo: 2, productId: 'p1' }] }]))
    expect(await screen.findByTestId('quiz-products-done')).toBeInTheDocument()
    await expectAccessible()
  })

  it('lists a large quiz\'s questions a page at a time and keeps the choices of every page (F-S6d)', async () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ questionId: `k${i + 1}`, questionNo: i + 1,
      stem: `Question ${i + 1}?`, image: null, points: 1, optionCount: 2 }))
    const { calls, posted } = server({ links: [{ quizId: 'quiz1', questionNo: 2, productId: 'p1', seq: 0 }],
      questions: many })
    renderPanel()
    expect(await screen.findByTestId('question-product-50')).toBeInTheDocument()
    expect(screen.queryByTestId('question-product-51')).toBeNull()
    expect(screen.getByTestId('question-products-page')).toHaveTextContent('Page 1 of 3')
    await userEvent.click(screen.getByTestId('question-products-next'))
    await userEvent.click(await screen.findByTestId('question-product-60'))
    await userEvent.click(await screen.findByRole('option', { name: 'Cake' }))
    expect(posted.filter((p) => p.path === '/api/queries/qb.sponsor.quiz-questions').map((p) => p.body.offset))
      .toEqual([0, 50])
    await userEvent.click(screen.getByTestId('quiz-products-save'))
    await waitFor(() => expect(calls('QB_QUIZ_PRODUCTS_SET')).toEqual([{ quizId: 'quiz1', quizProducts: [],
      questionProducts: [{ questionNo: 2, productId: 'p1' }, { questionNo: 60, productId: 'p2' }] }]))
  })

  it('points to the products page while there are none', async () => {
    server({ products: [] })
    renderPanel()
    expect(await screen.findByTestId('quiz-products-none')).toBeInTheDocument()
  })
})
