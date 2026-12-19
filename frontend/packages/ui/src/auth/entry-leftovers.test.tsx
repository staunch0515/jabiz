import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EntryLayoutProvider, SignInForm, mailAppUrl, mailboxOrMailApp } from './index'

/*
 * Phase 17zz51 (12 §14.2; QuizBuks boards ㉞ and ㉟): the passkey among the providers' pills with "or" between them
 * and the address, and the page saying the link was sent with the title alone at the top, ✉ in its line and "open
 * your mailbox" for any address on a phone. Each is off by default: the blocks of before are unchanged.
 */

let entryNo = 0

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The entry has one "continue", a mailed link and passkeys; `google` is its provider unless `providers` is false. */
function server(providers = true, unifiedSignIn = true) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path.startsWith('/api/auth/entries/')) {
      return json(200, { name: path.split('/').pop(), appPath: '/', selfRegistration: true, passkeys: true,
        emailLink: true, unifiedSignIn, emailLinkTtlSeconds: 900 })
    }
    if (path === '/api/auth/oidc/providers') {
      return json(200, providers ? [{ id: 'google', label: 'Google', kind: 'google' }] : [])
    }
    if (path === '/api/auth/email-link') return new Response(null, { status: 202, headers: { 'Content-Length': '0' } })
    return json(500, {})
  }))
}

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `leftovers${entryNo}` })
  server()
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: {} })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  localStorage.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'credentials')
})

const auth = () => ({ signIn: vi.fn(), verify: vi.fn(), signInWithPasskey: vi.fn() })

function Open({ children }: { children: React.ReactNode }) {
  return <EntryLayoutProvider look="open" brand="Shop" mark={<svg data-testid="mark" />} fieldLabels="above">
    {children}
  </EntryLayoutProvider>
}

/** The test ids of the ways and lines in the order they stand. */
function ways(): string[] {
  const ids = ['oidc-buttons', 'login-passkey', 'login-or-password', 'login-or-after', 'continue-form']
  return [...document.querySelectorAll<HTMLElement>(ids.map((id) => `[data-testid="${id}"]`).join(','))]
    .map((element) => element.dataset.testid!)
}

describe('the "or" line at the form (`orDivider="form"`, board ㉞)', () => {
  it('stands between the address and the providers and passkey after it (Chinese order)', async () => {
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" emailLink passkey auth={auth()}
      order={['password', 'providers', 'passkey']} orDivider="form" oidcLayout="buttons" /></Open>)
    await screen.findByTestId('login-passkey')
    await screen.findByTestId('oidc-buttons')
    expect(ways()).toEqual(['continue-form', 'login-or-after', 'oidc-buttons', 'login-passkey'])
    expect(screen.getByTestId('login-or-after')).toHaveTextContent(/^or$/)
    // One line only: the providers draw none of their own ("or sign in with"); they and the passkey are one group.
    expect(screen.queryByText(/or sign in with/i)).toBeNull()
    const pills = document.querySelector('[data-slot="sign-in-pills"]')!
    expect(pills).toContainElement(screen.getByTestId('oidc-buttons'))
    expect(pills).toContainElement(screen.getByTestId('login-passkey'))
    await expectAccessible()
  })

  it('stands between the providers and passkey and the address after them (Japanese and English order)', async () => {
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" emailLink passkey auth={auth()}
      order={['providers', 'passkey', 'password']} orDivider="form" oidcLayout="buttons" /></Open>)
    await screen.findByTestId('login-passkey')
    await screen.findByTestId('oidc-buttons')
    expect(ways()).toEqual(['oidc-buttons', 'login-passkey', 'login-or-password', 'continue-form'])
    expect(document.querySelectorAll('[data-slot="sign-in-pills"]')).toHaveLength(1)
  })

  it('also with the passkey alone next to the address', async () => {
    server(false)
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" emailLink passkey auth={auth()}
      order={['password', 'providers', 'passkey']} orDivider="form" /></Open>)
    await screen.findByTestId('login-passkey')
    expect(ways()).toEqual(['continue-form', 'login-or-after', 'login-passkey'])
  })

  it('stands on both sides of a form in the middle, each line with its own test id, the pills in two groups', async () => {
    const errors = vi.spyOn(console, 'error')
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" emailLink passkey auth={auth()}
      order={['providers', 'password', 'passkey']} orDivider="form" oidcLayout="buttons" /></Open>)
    await screen.findByTestId('login-passkey')
    await screen.findByTestId('oidc-buttons')
    expect(screen.getByTestId('login-or-password')).toBeInTheDocument()
    expect(screen.getByTestId('login-or-after')).toBeInTheDocument()
    expect(document.querySelectorAll('[data-slot="sign-in-pills"]')).toHaveLength(2)
    // No duplicate keys.
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/same key/)
  })

  it('leaves the providers their own line after the mailed link\'s form (no "continue" at the entry)', async () => {
    server(true, false)
    render(<Open><SignInForm brand="Shop" returnTo="/" emailLink passkey auth={auth()}
      order={['emailLink', 'providers', 'passkey', 'password']} orDivider="form" oidcLayout="buttons" /></Open>)
    await screen.findByTestId('oidc-buttons')
    expect(screen.getByText('or sign in with')).toBeInTheDocument()
  })

  it('is not drawn next to a passkey by default, as before', async () => {
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" emailLink passkey auth={auth()}
      order={['password', 'providers', 'passkey']} oidcLayout="buttons" /></Open>)
    await screen.findByTestId('login-passkey')
    await screen.findByTestId('oidc-buttons')
    expect(ways()).toEqual(['continue-form', 'oidc-buttons', 'login-passkey'])
    expect(document.querySelector('[data-slot="sign-in-pills"]')).toBeNull()
  })
})

describe('the passkey button\'s sign (`passkeyIcon`)', () => {
  it('is a fingerprint by default and a person with a key with `person`', async () => {
    const view = render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" passkey auth={auth()} /></Open>)
    expect((await screen.findByTestId('login-passkey')).querySelector('svg')).toHaveClass('lucide-fingerprint')
    view.unmount()
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" passkey passkeyIcon="person" auth={auth()} /></Open>)
    const sign = (await screen.findByTestId('login-passkey')).querySelector('svg')
    expect(sign).toHaveClass('lucide-user-round-key')
    expect(sign).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('the page saying the link was sent (`sentStep`, board ㉟)', () => {
  const sendTo = async (address: string) => {
    await userEvent.setup().type(await screen.findByTestId('continue-email'), `${address}{Enter}`)
    await screen.findByTestId('continue-link-sent')
  }

  it('has the title alone at the top on a phone, ✉ in its line and "open your mailbox" in words only', async () => {
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" passkey={false} auth={auth()}
      sentStep={{ brand: false, sign: true, mailboxIcon: false }} /></Open>)
    await sendTo('ann@gmail.com')
    const row = document.querySelector('[data-slot="entry-brand-row"]')!
    expect(row).toHaveAttribute('data-on-phone', 'no')
    // Hidden, the row keeps its place (17zz63): the column does not jump from the first step to this one.
    expect(row).toHaveClass('max-lg:invisible')
    expect(row).not.toHaveClass('max-lg:sr-only')
    // Still the page's heading for screen readers: a copy of the name, there below the wide layout only.
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings[0]).toHaveTextContent('Shop')
    expect(headings[0]).toHaveClass('sr-only', 'lg:hidden')
    const title = screen.getByRole('heading', { level: 2 })
    expect(title).toHaveTextContent('Check your mail')
    expect(title.querySelector('[data-icon="mail"]')).not.toBeNull()
    expect(document.querySelectorAll('[data-slot="entry-title-icon"]')).toHaveLength(1)
    const mailbox = screen.getByTestId('continue-open-mailbox')
    expect(mailbox.querySelector('svg')).toBeNull()
    expect(mailbox).toHaveAttribute('target', '_blank')
    await expectAccessible()
  })

  it('puts the spam folder\'s line at the foot of the page with `spamAtFoot`, the column filling the page on a phone', async () => {
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" passkey={false} auth={auth()}
      sentStep={{ brand: false, sign: true, mailboxIcon: false, spamAtFoot: true }} /></Open>)
    await sendTo('ann@gmail.com')
    const spam = screen.getByTestId('continue-check-spam')
    expect(spam).toHaveAttribute('data-slot', 'entry-foot')
    expect(spam).toHaveClass('mt-auto')
    // Last in the column, after the buttons, and a direct child of it (so `mt-auto` pushes it down).
    const column = document.querySelector('[data-slot="entry-form"]')!
    expect(spam.parentElement).toBe(column)
    expect(column).toHaveClass('max-lg:has-[[data-slot=entry-foot]]:flex-1')
    expect(screen.getByTestId('continue-open-mailbox').compareDocumentPosition(spam) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()
  })

  it('is as before by default: the brand row, no sign, the icon on "open your mailbox"', async () => {
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" passkey={false} auth={auth()} /></Open>)
    await sendTo('ann@gmail.com')
    const row = document.querySelector('[data-slot="entry-brand-row"]')!
    expect(row).not.toHaveAttribute('data-on-phone')
    expect(row).not.toHaveClass('max-lg:sr-only')
    expect(document.querySelector('[data-slot="entry-title-icon"]')).toBeNull()
    expect(screen.getByTestId('continue-open-mailbox').querySelector('svg')).not.toBeNull()
    expect(screen.getByTestId('continue-check-spam')).not.toHaveAttribute('data-slot')
    expect(screen.getByTestId('continue-check-spam')).not.toHaveClass('mt-auto')
  })

  it('opens a phone\'s mail app in place for an address of no known service (`mailboxOrMailApp`)', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')
    render(<Open><SignInForm brand="Shop" returnTo="/" flow="continue" passkey={false} auth={auth()}
      mailbox={mailboxOrMailApp} /></Open>)
    await sendTo('ann@example.com')
    const mailbox = screen.getByTestId('continue-open-mailbox')
    expect(mailbox.getAttribute('href')).toMatch(/^intent:.*APP_EMAIL/)
    expect(mailbox).not.toHaveAttribute('target')
  })
})

describe('mailAppUrl and mailboxOrMailApp', () => {
  it('give Apple\'s Mail on iPhone, the mail app on Android and nothing on a computer', () => {
    expect(mailAppUrl('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15')).toBe('message://')
    expect(mailAppUrl('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile'))
      .toBe('intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.APP_EMAIL;end')
    expect(mailAppUrl('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15', 0)).toBeNull()
    // iPadOS Safari says Macintosh; its touch screen tells it apart.
    expect(mailAppUrl('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15', 5)).toBe('message://')
    expect(mailAppUrl('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', 0)).toBeNull()
  })

  it('keeps a known service\'s web inbox first, everywhere', () => {
    expect(mailboxOrMailApp('ann@qq.com')).toBe('https://mail.qq.com/')
  })
})
