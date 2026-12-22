import { configureClient, session } from '@jabiz/client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import './messages'
import { currentPath, hrefOf, navigate } from './router'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** What the portal asks before anybody signs in: its entry and its identity providers. */
function server() {
  const asked: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(String(input), { method: 'GET' })
    const url = new URL(request.url, window.location.origin)
    asked.push(url.pathname + url.search)
    if (url.pathname === '/api/auth/entries/portal') {
      return json(200, { name: 'portal', selfRegistration: true, requireVerifiedEmail: true, appPath: '/portal/',
        sessionPersistence: 'device' })
    }
    if (url.pathname === '/api/auth/oidc/providers') return json(200, [])
    return json(404, {})
  })
  return asked
}

beforeAll(() => configureClient({ entry: 'portal' }))
beforeEach(() => {
  session.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => vi.restoreAllMocks())

describe('the portal', () => {
  it('sends a visitor to its sign-in, with sign-up and the identity providers of its own entry', async () => {
    const asked = server()
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    await waitFor(() => expect(document.querySelector('a[href="/signup"]')).not.toBeNull())
    expect(document.querySelector('a[href="/password-reset"]')).not.toBeNull()
    await waitFor(() => expect(asked).toContain('/api/auth/oidc/providers?entry=portal'))
  })

  it('opens the pages of mailed links without signing in, and drops the token from the address', async () => {
    server()
    window.history.replaceState(null, '', '/auth/password-reset?entry=portal&token=abc')
    render(<App />)
    expect(await screen.findByTestId('password-reset')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2))
    expect(window.location.search).not.toContain('token')
  })

  it("opens an administrator's invitation without signing in", async () => {
    server()
    window.history.replaceState(null, '', '/auth/invitation?entry=portal&token=inv')
    render(<App />)
    expect(await screen.findByTestId('invitation')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2))
    expect(window.location.search).not.toContain('token')
  })

  it('opens the account deletion link without signing in, asking for a link when it has no token', async () => {
    server()
    window.history.replaceState(null, '', '/auth/account-deletion?entry=portal&token=abc')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('account-deletion-confirm')).toBeInTheDocument()
    expect(window.location.search).not.toContain('token')
    unmount()
    window.history.replaceState(null, '', '/auth/account-deletion?entry=portal')
    render(<App />)
    expect(await screen.findByTestId('account-deletion-request')).toBeInTheDocument()
  })

  it('opens its unsubscribe page without signing in and posts the token of the link once', async () => {
    const posted: unknown[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const url = new URL(request.url, window.location.origin)
      if (url.pathname === '/api/auth/mail/unsubscribe' || url.pathname === '/api/auth/mail/resubscribe') {
        posted.push({ path: url.pathname, ...(await request.json() as object) })
        return json(200, { displayName: 'Offers', address: 'c***@example.com' })
      }
      if (url.pathname === '/api/auth/entries/portal') {
        return json(200, { name: 'portal', selfRegistration: true, requireVerifiedEmail: true, appPath: '/portal/',
          sessionPersistence: 'device' })
      }
      return json(404, {})
    })
    window.history.replaceState(null, '', '/mail/unsubscribe?token=t1')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('done'))
    expect(posted).toEqual([{ path: '/api/auth/mail/unsubscribe', token: 't1' }])
    expect(window.location.pathname).toBe('/mail/unsubscribe')
    expect(window.location.search).not.toContain('token')
    // It names what is off and where, and the same link turns it on again (decision D92).
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('c***@example.com')
    expect(screen.getByTestId('unsubscribe-settings')).toBeInTheDocument()
    act(() => screen.getByTestId('unsubscribe-undo').click())
    await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('restored'))
    expect(posted[1]).toEqual({ path: '/api/auth/mail/resubscribe', token: 't1' })
  })

  it('keeps its pages to itself: a signed-out visitor of a page goes to the sign-in', async () => {
    server()
    window.history.replaceState(null, '', '/orders')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })

  it('signs in and up on one page of the entry template: the column about the portal, two tabs (17zk)', async () => {
    server()
    window.history.replaceState(null, '', '/login')
    const { unmount } = render(<App />)
    expect(await screen.findByText('Order from us and follow your orders, any time.')).toBeInTheDocument()
    const tabs = await screen.findByRole('navigation', { name: 'Sign in or sign up' })
    await userEvent.click(within(tabs).getByRole('link', { name: 'Sign up' }))
    await waitFor(() => expect(window.location.pathname).toBe('/signup'))
    expect(await screen.findByTestId('sign-up')).toBeInTheDocument()
    // The sign-up page says what signing up accepts (gap 9).
    expect(screen.getByTestId('sign-up-note')).toHaveTextContent('terms of sale')
    expect(within(screen.getByRole('navigation', { name: 'Sign in or sign up' })).getByRole('link', { name: 'Sign in' }))
      .toHaveAttribute('href', '/login')
    unmount()
  })

  it('shows a phone\'s sign-in on one screen with ?look=fit: the language in the brand row (17zz67)', async () => {
    server()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    window.history.replaceState(null, '', '/login?look=fit')
    try {
      const { unmount } = render(<App />)
      const row = await waitFor(() => {
        const found = document.querySelector('[data-slot="entry-brand-row"][data-controls]')
        expect(found).not.toBeNull()
        return found as HTMLElement
      })
      expect(within(row).getByTestId('entry-language')).toBeInTheDocument()
      expect(document.querySelector('[data-slot="entry-top"]')).toBeNull()
      expect(document.querySelector('[data-slot="entry-form"]')).toHaveAttribute('data-compact', '')
      unmount()
    } finally {
      window.sessionStorage.removeItem('portal.look')
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    }
  })

  it('hands the second step after an identity provider to the sign-in page in memory, storage blocked or not (17zk)',
    async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
        const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
        const url = new URL(request.url, window.location.origin)
        if (url.pathname === '/api/auth/oidc/callback') return json(200, { status: 'MFA_REQUIRED', challenge: 'ch' })
        if (url.pathname === '/api/auth/entries/portal') {
          return json(200, { name: 'portal', selfRegistration: true, appPath: '/portal/', sessionPersistence: 'device' })
        }
        return json(200, [])
      })
      // A browser that keeps nothing in this tab's storage: the hand-off still works, as before.
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      window.history.replaceState(null, '', '/login/oidc?state=s1&code=c1')
      render(<App />)
      await waitFor(() => expect(window.location.pathname).toBe('/login'))
      expect(await screen.findByRole('textbox', { name: 'Code' })).toBeInTheDocument()
      setItem.mockRestore()
    })

  it('leads a signed-in customer from signing up and asking for a new password to the orders (gap 9)', async () => {
    session.store('access', 'refresh')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const url = new URL(request.url, window.location.origin)
      if (url.pathname === '/api/auth/me') {
        return json(200, { userId: 'c1', displayName: 'Cara', email: 'cara@example.com', roles: ['CUSTOMER'],
          permissions: ['portal.use'], emailVerified: true, idleTimeoutSeconds: 1800 })
      }
      if (url.pathname === '/api/queries/commerce.portal_orders') return json(200, { items: [], offset: 0, limit: 50 })
      if (url.pathname === '/api/auth/entries/portal') {
        return json(200, { name: 'portal', selfRegistration: true, appPath: '/portal/', sessionPersistence: 'device' })
      }
      return json(200, [])
    })
    for (const path of ['/signup', '/password-reset']) {
      window.history.replaceState(null, '', path)
      const { unmount } = render(<App />)
      await waitFor(() => expect(window.location.pathname).toBe('/orders'))
      unmount()
    }
  })
})

describe('the orders (17zc)', () => {
  function signedIn(orders: Record<string, unknown>[]) {
    session.store('access', 'refresh')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const url = new URL(request.url, window.location.origin)
      switch (url.pathname) {
        case '/api/auth/entries/portal':
          return json(200, { name: 'portal', selfRegistration: true, requireVerifiedEmail: true, appPath: '/portal/',
            sessionPersistence: 'device' })
        case '/api/auth/oidc/providers':
          return json(200, [])
        case '/api/auth/me':
          return json(200, { userId: 'c1', displayName: 'Cara', email: 'cara@example.com', roles: ['CUSTOMER'],
            permissions: ['portal.use'], emailVerified: true, idleTimeoutSeconds: 1800 })
        case '/api/queries/commerce.portal_orders':
          return json(200, { items: orders, offset: 0, limit: 50 })
        default:
          return json(404, {})
      }
    })
  }
  const ORDERS = [
    { orderNo: 'SO-1', status: 'SHIPPED', orderedTime: '2026-10-01T00:00:00Z', totalAmount: '1200', lineCount: 2 },
    { orderNo: 'SO-2', status: 'OPEN', orderedTime: '2026-10-02T00:00:00Z', totalAmount: '300', lineCount: 1 },
  ]

  it('lists the orders as a table, and as cards when the customer switches: the number as the title', async () => {
    signedIn(ORDERS)
    window.history.replaceState(null, '', '/orders')
    render(<App />)
    const table = await screen.findByTestId('orders-table')
    expect(within(table).getAllByTestId('order-row')).toHaveLength(2)
    expect(within(table).getByRole('table')).toBeInTheDocument()
    await userEvent.click(within(screen.getByTestId('data-table-view')).getByRole('radio', { name: 'Cards' }))
    const cards = within(table).getAllByTestId('order-row')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAttribute('data-slot', 'data-table-card')
    expect(cards[0].querySelector('[data-slot="data-table-card-title"]')).toHaveTextContent('SO-1')
    expect(cards[0]).toHaveTextContent('SHIPPED')
    window.localStorage.clear()
  })

  it('searches and picks a status in the list template, with placing an order beside the title', async () => {
    signedIn(ORDERS)
    window.history.replaceState(null, '', '/orders')
    render(<App />)
    const table = await screen.findByTestId('orders-table')
    expect(screen.getByRole('heading', { level: 1, name: 'My orders' }).nextElementSibling)
      .toHaveAccessibleName('Place an order')
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'Status' })).getByRole('radio', { name: 'OPEN' }))
    expect(within(table).getAllByTestId('order-row')).toHaveLength(1)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Order number' }), 'SO-9')
    expect(within(table).queryAllByTestId('order-row')).toHaveLength(0)
    window.localStorage.clear()
  })

  it('on a phone: the bottom menu, the floating button, and the account beside its settings', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 })
    try {
      signedIn(ORDERS)
      window.history.replaceState(null, '', '/orders')
      render(<App />)
      await screen.findByTestId('orders-table')
      const bar = screen.getByRole('navigation', { name: 'Quick menu' })
      expect(within(bar).getByRole('link', { name: 'My orders' })).toHaveAttribute('aria-current', 'page')
      expect(screen.getByTestId('page-fab')).toHaveAccessibleName('Place an order')
      await userEvent.click(within(bar).getByRole('link', { name: 'Account' }))
      expect(window.location.pathname).toBe('/account')
      const summary = await screen.findByRole('complementary', { name: 'Your account' })
      expect(summary).toHaveTextContent('cara@example.com')
      expect(within(summary).getByTestId('account-email-state')).toHaveTextContent('Verified')
      // The new page's title has the focus (the shell moves it when the route changes).
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Account' })).toHaveFocus())
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    }
  })
})

describe('linking a provider account (phase 16f)', () => {
  it('finishes the link where the provider sends the customer back and says so on the account page', async () => {
    session.store('access', 'refresh')
    window.sessionStorage.setItem('jabiz.session.portal.oidcPurpose', 'LINK')
    window.sessionStorage.setItem('jabiz.session.portal.oidcBinder', 'b1')
    window.sessionStorage.setItem('jabiz.session.portal.oidcReturnTo', '/account')
    window.history.replaceState(null, '', '/login/oidc?state=s1&code=c1')
    const posted: { path: string; body: unknown }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const url = new URL(request.url, window.location.origin)
      if (request.method === 'POST') posted.push({ path: url.pathname, body: await request.json() })
      switch (url.pathname) {
        case '/api/auth/account/identities/callback':
          return json(200, { status: 'LINKED', provider: 'google' })
        case '/api/auth/me':
          return json(200, { userId: 'u1', displayName: 'Mei', roles: ['CUSTOMER'], permissions: [], emailVerified: true,
            idleTimeoutSeconds: 0 })
        case '/api/auth/oidc/providers':
          return json(200, [{ id: 'google', label: 'Google', kind: 'google' }])
        case '/api/auth/account/identities':
          return json(200, [{ id: 'i1', provider: 'google', label: 'Google', kind: 'google', email: 'mei@gmail.com',
            linkedAt: '2026-10-13T09:00:00Z' }])
        case '/api/auth/mfa':
          return json(200, { enrolled: false, pending: false })
        case '/api/auth/account/sessions':
          return json(200, { sessions: [], truncated: false, effectiveWithinSeconds: 900 })
        case '/api/auth/mail/preferences':
          return json(200, { templates: [{ template: 'commerce.order-shipped', subscribed: true,
            displayName: 'Shipment notices' }] })
        case '/api/auth/account/locale':
          return json(200, { locale: null, effective: 'en', languages: ['zh', 'ja', 'en'] })
        case '/api/auth/account/deletion':
          return json(200, { available: true, pending: { requestId: 'r1', requestedTime: '2026-10-28T09:00:00Z',
            dueTime: '2026-11-11T09:00:00Z', channel: 'ACCOUNT' }, notices: [] })
        case '/api/auth/entries/portal':
          return json(200, { name: 'portal', selfRegistration: true, requireVerifiedEmail: true, appPath: '/portal/',
            sessionPersistence: 'device' })
        default:
          return json(404, {})
      }
    })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/account'))
    expect(await screen.findByTestId('linked-identities-linked')).toHaveTextContent('Google')
    expect(posted).toContainEqual({ path: '/api/auth/account/identities/callback',
      body: { state: 's1', code: 'c1', binder: 'b1' } })
    expect(await screen.findByTestId('linked-identity')).toHaveTextContent('mei@gmail.com')
    // The portal's notifications, by their names (phase 16s).
    expect(await screen.findByRole('switch', { name: 'Shipment notices' })).toBeChecked()
    // Asking for the account to be deleted, last (phase 17i): a pending request says when.
    expect(screen.getAllByRole('heading', { level: 2 }).at(-1)).toHaveTextContent('Delete your account')
    expect(await screen.findByTestId('account-deletion-pending')).toHaveTextContent('November 11')
  })
})

describe('the order page (phase 16n)', () => {
  it('shows its notes as Markdown with MarkdownView of @jabiz/ui', async () => {
    session.store('access', 'refresh')
    window.history.replaceState(null, '', '/order')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const url = new URL(request.url, window.location.origin)
      switch (url.pathname) {
        case '/api/auth/me':
          return json(200, { userId: 'u1', displayName: 'Mei', roles: ['CUSTOMER'], permissions: [], emailVerified: true,
            idleTimeoutSeconds: 0 })
        case '/api/auth/entries/portal':
          return json(200, { name: 'portal', selfRegistration: true, requireVerifiedEmail: true, appPath: '/portal/',
            sessionPersistence: 'device' })
        case '/api/queries/commerce.portal_products':
          return json(200, { items: [{ warehouseCode: 'W1', sku: 'A-1', productName: 'Tea', unitPrice: 500 }] })
        default:
          return json(404, {})
      }
    })
    render(<App />)
    const notes = await screen.findByTestId('markdown-view')
    expect(notes.querySelector('h2')).toHaveTextContent('How ordering works')
    expect(notes.querySelectorAll('ol > li')).toHaveLength(3)
    expect(notes.querySelector('strong')).toHaveTextContent('in stock')
    expect(await screen.findByTestId('order-product')).toBeInTheDocument()
  })
})

describe('the router', () => {
  it('maps the portal\'s paths onto the build\'s base and refuses other sites', () => {
    expect(hrefOf('/orders')).toBe('/orders')
    expect(currentPath('/orders')).toBe('/orders')
    navigate('/account')
    expect(window.location.pathname).toBe('/account')
    navigate('//evil.example/x')
    expect(window.location.host).toBe(new URL(document.baseURI).host)
    expect(window.location.pathname).toBe('/')
  })
})
