import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { CertificateCards, monthDay } from './CertificateCards'
import { certificateVerifyLink } from './paths'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }
const KEY = '0123456789abcdef0123456789abcdef'
const NODE = { source: 'NODE', certificateId: 'c1', verifyKey: KEY, names: { en: 'Fair dealing' },
  issuerName: 'Beans Platform', litAt: '2026-10-01T00:00:00Z', revokedAt: null, shared: true, runId: null,
  heldUntil: null, certification: null }

/** The server as the Sponsor app sees it: an approved Sponsor and their certificates. */
function server(initial: Record<string, unknown>[] = [NODE]) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let certificates = initial
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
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
      case '/api/processes/QB_SPONSOR_MY_CERTIFICATES/latest':
        return json(200, { output: { certificates } })
      case '/api/processes/QB_SPONSOR_CERTIFICATE_ISSUE/latest':
        certificates = certificates.map((c) => ({ ...c, runId: 'run1' }))
        return json(200, { output: { certificateId: 'c1', verifyKey: KEY, runId: 'run1', issued: true } })
      case '/api/processes/QB_SPONSOR_CERTIFICATE_SHARE_SET/latest':
        certificates = certificates.map((c) => ({ ...c, shared: body?.shared }))
        return json(200, { output: { certificateId: 'c1', shared: body?.shared } })
      case '/api/documents/runs/run1/pdf':
        return new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.conversations-unread':
        return json(200, { items: [{ unread: 0 }], offset: 0, limit: 1 })
      default:
        return json(404, {})
    }
  })
  return { calls: (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body) }
}

const clicked: HTMLAnchorElement[] = []

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>)
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  clicked.length = 0
  URL.createObjectURL = vi.fn(() => 'blob:certificate')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this)
  })
})
afterEach(async () => {
  document.documentElement.classList.remove('dark')
  await changeLanguage('en')
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('the Sponsor\'s certificates (F-S5b; Q119g board S37)', () => {
  it('addresses the verify page of the app, below this site\'s /taker/', () => {
    expect(certificateVerifyLink(KEY, 'https://quiz.example')).toBe(`https://quiz.example/taker/verify/${KEY}`)
  })

  it('shows the certificates as the yellow cards of board S37, and issues the PDF on the first download', async () => {
    await changeLanguage('zh')
    const { calls } = server([{ ...NODE, nodeNames: { zh: '成为发起方' } }, { ...NODE, certificateId: 'c2',
      names: { zh: '到店兑换' }, issuerName: null, shared: false }])
    const { container } = wrap(<CertificateCards />)
    const cards = await screen.findAllByTestId('certificate-item')
    const section = screen.getByTestId('s37-certificates')
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent('成就与证书')
    expect(screen.getByTestId('s37-certificates-hint')).toHaveTextContent('可以下载 PDF，或给一个链接让别人查验；随时停止分享')
    expect(cards.map((c) => within(c).getByTestId('certificate-name').textContent)).toEqual(['Fair dealing', '到店兑换'])
    // The board's subtitle names the node lit; without its name (undrawn) the day it was lit.
    expect(within(cards[0]).getByTestId('certificate-from')).toHaveTextContent('Beans Platform · 点亮「成为发起方」')
    expect(within(cards[1]).getByTestId('certificate-from')).toHaveTextContent(`· ${monthDay(NODE.litAt, 'zh')}点亮`)
    expect(within(cards[0]).getByTestId('certificate-share-state')).toHaveTextContent('分享中')
    expect(within(cards[0]).getByTestId('certificate-share-state')).not.toHaveTextContent('主页上显示')
    expect(within(cards[1]).getByTestId('certificate-share-state')).toHaveTextContent('没有分享')
    expect(within(cards[0]).getByTestId('certificate-download')).toHaveTextContent('下载 PDF')
    expect(within(cards[0]).getByTestId('certificate-share')).toHaveTextContent('停止分享')
    expect(within(cards[1]).getByTestId('certificate-share')).toHaveTextContent('分享')
    // Board S36: 下载 PDF and 分享 / 停止分享 only; no separate 复制链接, and the link is not shown.
    expect(within(cards[0]).queryByTestId('certificate-copy')).toBeNull()
    expect(within(cards[1]).queryByTestId('certificate-copy')).toBeNull()
    expect(within(cards[0]).queryByTestId('certificate-link')).toBeNull()
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
    await userEvent.click(within(cards[0]).getByTestId('certificate-download'))
    await waitFor(() => expect(clicked).toHaveLength(1))
    expect(calls('QB_SPONSOR_CERTIFICATE_ISSUE')).toEqual([{ certificateId: 'c1', language: 'zh' }])
  })

  it('stops sharing a certificate and shares it again', async () => {
    const { calls } = server()
    wrap(<CertificateCards />)
    await userEvent.click(await screen.findByTestId('certificate-share'))
    await waitFor(() => expect(calls('QB_SPONSOR_CERTIFICATE_SHARE_SET')).toEqual([{ certificateId: 'c1', shared: false }]))
    await waitFor(() => expect(screen.getByTestId('certificate-share-state')).toHaveTextContent('Not shared'))
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await userEvent.click(screen.getByTestId('certificate-share'))
    await waitFor(() => expect(calls('QB_SPONSOR_CERTIFICATE_SHARE_SET'))
      .toContainEqual({ certificateId: 'c1', shared: true }))
    // Sharing again copies the verification link (Q119v: in place of the 复制链接 button).
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/verify')))
  })

  it('marks a revoked certificate and says when there is none', async () => {
    server([{ ...NODE, revokedAt: '2026-11-01T00:00:00Z' }])
    const { unmount } = wrap(<CertificateCards />)
    expect(await screen.findByTestId('certificate-revoked')).toHaveTextContent('Revoked')
    expect(screen.queryByTestId('certificate-share')).toBeNull()
    unmount()
    vi.restoreAllMocks()
    server([])
    wrap(<CertificateCards />)
    expect(await screen.findByTestId('certificates-none')).toBeInTheDocument()
  })
})
