import { forgetEnvironment, i18n, setEnvironment } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { MailUnsubscribe } from './index'

const ANSWER = { displayName: 'News', address: 'y***@example.com' }

/** The server's answer of `status`: the link's answer when it worked, a problem else. */
function answer(status: number) {
  return new Response(status === 200 ? JSON.stringify(ANSWER) : '{}', {
    status,
    headers: { 'Content-Type': status === 200 ? 'application/json' : 'application/problem+json' },
  })
}

/** Answers every request with `status`; a pending promise while `hold` is true. */
function respond(status: number, hold = false) {
  const fetchMock = vi.fn(() => hold ? new Promise<Response>(() => {}) : Promise.resolve(answer(status)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Answers the requests in turn, with these statuses; a pending promise for `null`. */
function respondInTurn(...statuses: (number | null)[]) {
  const fetchMock = vi.fn()
  for (const status of statuses) {
    fetchMock.mockImplementationOnce(() => status == null ? new Promise<Response>(() => {})
      : Promise.resolve(answer(status)))
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function pathOf(fetchMock: ReturnType<typeof vi.fn>, call: number) {
  const request = (fetchMock.mock.calls[call] as unknown[])[0] as Request
  return { path: new URL(request.url).pathname, body: await request.json() as unknown }
}

function state() {
  return screen.getByTestId('unsubscribe-state').dataset.state
}

beforeEach(async () => {
  await act(() => i18n.changeLanguage('en'))
  // The frame's environment badge (16zd, 17zz27) would otherwise ask the server: the counted calls are the page's alone.
  setEnvironment('test')
})

afterEach(() => {
  vi.unstubAllGlobals()
  forgetEnvironment()
})

describe('MailUnsubscribe', () => {
  it('posts the token of the link once and confirms', async () => {
    const fetchMock = respond(200)
    render(<MailUnsubscribe search="?token=abc.def.ghi" brand="Shop" />)
    await waitFor(() => expect(state()).toBe('done'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shop')
    // The notification by its name and the address masked, as the server answered.
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('You will no longer receive “News” at y***@example.com.')
    expect(fetchMock).toHaveBeenCalledOnce()
    const request = (fetchMock.mock.calls[0] as unknown[])[0] as Request
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/api/auth/mail/unsubscribe')
    expect(await request.json()).toEqual({ token: 'abc.def.ghi' })
    await expectAccessible()
  })

  it('says it is working while the answer is pending', async () => {
    respond(200, true)
    render(<MailUnsubscribe search="?token=t" />)
    expect(state()).toBe('working')
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('Turning these notifications off')
    // One live region whose content changes; no node with a role of its own is inserted.
    expect(screen.getByTestId('unsubscribe-state')).toHaveAttribute('aria-live', 'polite')
    expect(screen.queryByRole('alert')).toBeNull()
    await expectAccessible()
  })

  it('says when the link is invalid', async () => {
    respond(422)
    render(<MailUnsubscribe search="?token=forged" />)
    await waitFor(() => expect(state()).toBe('invalid'))
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('This unsubscribe link is invalid.')
    expect(screen.queryByRole('alert')).toBeNull()
    await expectAccessible()
  })

  it('needs a token and sends nothing without one', () => {
    const fetchMock = respond(200)
    render(<MailUnsubscribe search="" />)
    expect(state()).toBe('invalid')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says when something else went wrong, in the language of the interface', async () => {
    respond(500)
    await act(() => i18n.changeLanguage('ja'))
    render(<MailUnsubscribe search="?token=t" />)
    await waitFor(() => expect(state()).toBe('failed'))
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('問題が発生しました')
    await expectAccessible()
  })

  it('reads the address bar when given no search, and takes the token out of it', async () => {
    const fetchMock = respond(200)
    window.history.replaceState(null, '', '/portal/mail/unsubscribe?lang=en&token=from-bar#top')
    render(<MailUnsubscribe />)
    expect(window.location.pathname + window.location.search + window.location.hash)
      .toBe('/portal/mail/unsubscribe?lang=en#top')
    await waitFor(() => expect(state()).toBe('done'))
    const request = (fetchMock.mock.calls[0] as unknown[])[0] as Request
    expect(await request.json()).toEqual({ token: 'from-bar' })
    window.history.replaceState(null, '', '/')
  })

  it('turns them on again with the same link, once', async () => {
    const fetchMock = respondInTurn(200, null)
    render(<MailUnsubscribe search="?token=undo.me" />)
    await waitFor(() => expect(state()).toBe('done'))
    await expectAccessible()
    const button = screen.getByRole('button', { name: 'Keep receiving them' })
    act(() => button.click())
    expect(state()).toBe('restoring')
    expect(button).toBeDisabled()
    act(() => button.click())
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(await pathOf(fetchMock, 1)).toEqual({ path: '/api/auth/mail/resubscribe', body: { token: 'undo.me' } })
  })

  it('says the notification is on again, and offers no second undo', async () => {
    respondInTurn(200, 200)
    render(<MailUnsubscribe search="?token=t" />)
    await waitFor(() => expect(state()).toBe('done'))
    act(() => screen.getByTestId('unsubscribe-undo').click())
    await waitFor(() => expect(state()).toBe('restored'))
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('“News” is on again.')
    expect(screen.queryByTestId('unsubscribe-undo')).toBeNull()
    await expectAccessible()
  })

  it('says when the link can no longer undo, or the undo failed', async () => {
    respondInTurn(200, 422)
    const { unmount } = render(<MailUnsubscribe search="?token=t" />)
    await waitFor(() => expect(state()).toBe('done'))
    act(() => screen.getByTestId('unsubscribe-undo').click())
    await waitFor(() => expect(state()).toBe('restoreExpired'))
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('account settings')
    await expectAccessible()
    unmount()

    respondInTurn(200, 500)
    render(<MailUnsubscribe search="?token=t" />)
    await waitFor(() => expect(state()).toBe('done'))
    act(() => screen.getByTestId('unsubscribe-undo').click())
    await waitFor(() => expect(state()).toBe('restoreFailed'))
    expect(screen.getByTestId('unsubscribe-state')).toHaveTextContent('still off')
  })

  it('offers no undo when the application turns it off, and shows its own content', async () => {
    respond(200)
    render(<MailUnsubscribe search="?token=t" undo={false}><a href="/settings">All settings</a></MailUnsubscribe>)
    await waitFor(() => expect(state()).toBe('done'))
    expect(screen.queryByTestId('unsubscribe-undo')).toBeNull()
    expect(screen.getByRole('link', { name: 'All settings' })).toBeInTheDocument()
  })

  it('lets the application draw the page from what it knows', async () => {
    const fetchMock = respondInTurn(200, 200)
    render(<MailUnsubscribe search="?token=drawn" render={(result) => (
      <main>
        <h1>{result.displayName ?? '…'}</h1>
        <p data-testid="drawn" data-state={result.state}>{result.address}</p>
        <button type="button" onClick={result.undo}>Undo</button>
      </main>
    )} />)
    await waitFor(() => expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'done'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(screen.getByTestId('drawn')).toHaveTextContent('y***@example.com')
    act(() => screen.getByRole('button', { name: 'Undo' }).click())
    await waitFor(() => expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'restored'))
    expect(await pathOf(fetchMock, 1)).toEqual({ path: '/api/auth/mail/resubscribe', body: { token: 'drawn' } })
  })

  it('posts once in StrictMode, which runs effects twice', async () => {
    const fetchMock = respond(200)
    render(<StrictMode><MailUnsubscribe search="?token=strict" /></StrictMode>)
    await waitFor(() => expect(state()).toBe('done'))
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
