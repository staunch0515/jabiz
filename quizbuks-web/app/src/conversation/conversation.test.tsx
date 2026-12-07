import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { targetOf } from '../inbox/api'
import { conversationOf, conversationPath } from './api'
import { ContactSponsor } from './ConversationPages'
import { dayLabel } from './ThreadPage'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }
const USER = '01a0f4fe-4660-7000-8000-0000000000dd'
const PUBLICATION = '01a0f4fe-4660-7000-8000-0000000000p1'
const ID = '01a0f4fe-4660-7000-8000-0000000000c1'
const ID2 = '01a0f4fe-4660-7000-8000-0000000000c2'
const PUBLICATION2 = '01a0f4fe-4660-7000-8000-0000000000p2'

const CONVERSATION = { conversationId: ID, publicationId: PUBLICATION, publicationName: 'Capitals',
  sponsorCompany: 'Acme Tea', sponsorAvatar: null, sponsorHandle: 'acme', status: 'OPEN', closedBy: null, openedAt: '2026-11-01T00:00:00Z',
  lastMessageAt: '2026-11-02T00:00:00Z', lastSender: 'SPONSOR', lastBody: 'At the counter', unread: true }

/** ㉒'s thread (T4c): the same Sponsor about two quizzes, newest first as the template gives it. */
const OLDER = { ...CONVERSATION, conversationId: ID2, publicationId: PUBLICATION2, publicationName: 'Leaves',
  lastMessageAt: '2026-11-20T10:00:00', unread: true }
const ABOUT = (id: string, publicationId: string, publicationName: string) =>
  ({ conversationId: id, publicationId, publicationName, cover: null })
const THREAD = [
  { messageId: 'm5', ...ABOUT(ID, PUBLICATION, 'Capitals'), sender: 'SPONSOR', body: 'Fewer people after noon.',
    createdAt: '2026-12-01T18:42:00' },
  { messageId: 'm4', ...ABOUT(ID, PUBLICATION, 'Capitals'), sender: 'SPONSOR', body: 'At the counter',
    createdAt: '2026-12-01T18:41:00' },
  { messageId: 'm3', ...ABOUT(ID, PUBLICATION, 'Capitals'), sender: 'TAKER', body: 'Where is my prize?',
    createdAt: '2026-12-01T18:30:00' },
  { messageId: 'm2', ...ABOUT(ID2, PUBLICATION2, 'Leaves'), sender: 'SPONSOR', body: 'About 90 degrees.',
    createdAt: '2026-11-20T10:00:00' },
  { messageId: 'm1', ...ABOUT(ID2, PUBLICATION2, 'Leaves'), sender: 'TAKER', body: 'Which water?',
    createdAt: '2026-11-20T09:00:00' },
]

interface Server {
  conversations?: Record<string, unknown>[]
  blocks?: Record<string, unknown>[]
  refusal?: Record<string, unknown>
}

/** The server as the app sees it: a verified taker, their conversations and the conversation processes. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let conversations = options.conversations ?? [CONVERSATION]
  let blocks = options.blocks ?? []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const params = (body?.params ?? {}) as Record<string, unknown>
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: USER, displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.conversation.use'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.conversations': {
        const items = conversations.filter((c) => (!params.conversationId || c.conversationId === params.conversationId)
          && (!params.publicationId || c.publicationId === params.publicationId))
        return json(200, { items, offset: 0, limit: 100 })
      }
      case '/api/queries/qb.app.sponsor-thread':
        return json(200, { items: params.before ? [] : THREAD, offset: 0, limit: 30 })
      case '/api/public/queries/qb.public.sponsor-page':
        return json(200, { items: [{ handle: 'acme', headline: 'Tea from the hills, to your door.',
          company: 'Acme Tea' }] })
      case '/api/queries/qb.app.conversation-blocks':
        return json(200, { items: blocks, offset: 0, limit: 100 })
      case '/api/queries/qb.app.conversations-unread':
        return json(200, { items: [{ unread: conversations.filter((c) => c.unread).length }], offset: 0, limit: 1 })
      case '/api/processes/QB_CONVERSATION_READ/latest':
        conversations = conversations.map((c) => (c.conversationId === body?.conversationId ? { ...c, unread: false }
          : c))
        return json(200, { output: { conversationId: body?.conversationId, status: 'OPEN' } })
      case '/api/processes/QB_CONVERSATION_SEND/latest':
        if (options.refusal) return json(422, options.refusal)
        return json(200, { output: { conversationId: ID, messageId: 'm3', created: false } })
      case '/api/processes/QB_CONVERSATION_OPEN/latest':
        conversations = [{ ...CONVERSATION, unread: false }]
        return json(200, { output: { conversationId: ID, messageId: 'm1', created: true } })
      case '/api/processes/QB_CONVERSATION_BLOCK/latest':
        conversations = conversations.map((c) => ({ ...c, status: 'CLOSED', closedBy: 'TAKER' }))
        blocks = [{ blockId: 'b1', sponsorCompany: 'Acme Tea', createdAt: '2026-11-02T00:00:00Z' }]
        return json(200, { output: { blockId: 'b1', closed: 1 } })
      case '/api/processes/QB_INBOX_READ_ALL/latest':
        return json(200, { output: { promoOff: false, readAllBefore: '2026-12-02T05:00:00Z' } })
      case '/api/processes/QB_CONVERSATION_UNBLOCK/latest':
        blocks = []
        return json(200, { output: { blockId: null, closed: 0 } })
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { processCalls }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  configureClient({ entry: 'app' })
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('conversations (Q82)', () => {
  it('reads the paths and leads a reply message to its conversation', () => {
    expect(conversationOf(conversationPath(ID))).toBe(ID)
    expect(conversationOf('/conversations')).toBeNull()
    expect(conversationOf('/conversations/a/b')).toBeNull()
    expect(conversationOf('/conversations/%E0%A4%A')).toBeNull()
    expect(targetOf({ itemKind: 'MESSAGE', action: 'CONVERSATION', actionId: ID, publicationId: PUBLICATION }))
      .toBe(`/conversations/${ID}`)
  })

  it('lists the conversations, new replies first marked', async () => {
    server()
    window.history.replaceState(null, '', '/conversations')
    render(<App />)
    const row = await screen.findByTestId('conversation-row')
    expect(row).toHaveTextContent('Acme Tea')
    // ⑪d (Q121d): what it is about, under the Sponsor; a green dot for a new reply.
    expect(row).toHaveTextContent('About "Capitals')
    expect(row).toHaveAttribute('data-unread', 'true')
    expect(within(row).getByTestId('conversation-unread')).toHaveAccessibleName('New reply')
    expect(screen.getByTestId('conversations-intro')).toHaveTextContent('You can ask Sponsors about quizzes you answered')
    await expectAccessible()
  })

  it('has the board\'s two head buttons, as the notifications\' and with no filter (⑪d)', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/conversations')
    render(<App />)
    await screen.findByTestId('conversation-row')
    expect(screen.getByTestId('inbox-read-all')).toHaveAccessibleName('Mark all as read')
    expect(screen.getByTestId('inbox-settings-open')).toHaveAccessibleName('Notification settings')
    expect(screen.queryByTestId('inbox-filter-open')).toBeNull()
    fireEvent.click(screen.getByTestId('inbox-read-all'))
    await waitFor(() => expect(screen.getByTestId('inbox-read-all-done')).toHaveTextContent('Everything is marked as read.'))
    expect(processCalls('QB_INBOX_READ_ALL')).toHaveLength(1)
  })

  it('says there is none yet in a sentence ending with a full stop, with no button (⑪d, 画板未画)', async () => {
    server({ conversations: [] })
    window.history.replaceState(null, '', '/conversations')
    render(<App />)
    const empty = await screen.findByTestId('conversations-empty')
    expect(within(empty).getByRole('heading', { name: 'No conversations yet' })).toBeInTheDocument()
    expect(empty).toHaveTextContent('You can ask Sponsors about quizzes you answered.')
    expect(within(empty).queryByRole('link')).toBeNull()
  })

  it('shows every conversation with the Sponsor as one thread (㉒), reads them all and writes to the latest', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-02T14:00:00'))
    const { processCalls } = server({ conversations: [CONVERSATION, OLDER] })
    window.history.replaceState(null, '', conversationPath(ID2))
    const { container } = render(<App />)
    const list = await screen.findByTestId('conversation-messages')
    // The head is the Sponsor, to their page: name and headline; no bar, no ‹, no bottom menu.
    expect(screen.getByTestId('conversation-sponsor')).toHaveTextContent('Acme Tea')
    expect(await screen.findByTestId('conversation-headline')).toHaveTextContent('Tea from the hills, to your door.')
    expect(screen.getByTestId('conversation-head')).toHaveAttribute('href', '/s/acme')
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
    // Oldest first: a date between days, "about" where the talk turns to another quiz, the time under the last.
    expect([...list.children].map((li) => li.getAttribute('data-testid') ?? li.firstElementChild?.getAttribute('data-testid')))
      .toEqual(['conversation-day', 'conversation-about', 'conversation-message', 'conversation-message',
        'conversation-day', 'conversation-about', 'conversation-message', 'conversation-message',
        'conversation-message', 'conversation-time'])
    expect(screen.getAllByTestId('conversation-day').map((d) => d.textContent)).toEqual(['Nov 20', 'Yesterday'])
    const about = screen.getAllByTestId('conversation-about')
    expect(about.map((a) => a.textContent)).toEqual(['About "Leaves"', 'About "Capitals"'])
    expect(about[0]).toHaveAttribute('href', `/p/${PUBLICATION2}`)
    const bubbles = screen.getAllByTestId('conversation-message')
    expect(bubbles.map((m) => m.getAttribute('data-sender'))).toEqual(['TAKER', 'SPONSOR', 'TAKER', 'SPONSOR', 'SPONSOR'])
    // The taker's are the brand's dark green on the right, the Sponsor's grey on the left.
    expect(bubbles[0]).toHaveClass('bg-primary', 'self-end')
    expect(bubbles[1]).toHaveClass('bg-muted', 'self-start')
    expect(screen.getByTestId('conversation-time')).toHaveTextContent('18:42')
    // Reading the page reads every conversation of the thread.
    await waitFor(() => expect(processCalls('QB_CONVERSATION_READ').map((b) => b.conversationId).sort())
      .toEqual([ID, ID2]))
    // "发消息" and a round send, pinned; the message goes to the latest conversation (Capitals), though opened on Leaves.
    expect(screen.getByTestId('conversation-body')).toHaveAttribute('placeholder', 'Message')
    expect(screen.getByTestId('conversation-send')).toHaveAccessibleName('Send')
    await userEvent.type(screen.getByTestId('conversation-body'), 'Thank you!')
    await userEvent.click(screen.getByTestId('conversation-send'))
    await waitFor(() => expect(processCalls('QB_CONVERSATION_SEND')).toEqual([
      { conversationId: ID, body: 'Thank you!' }]))
    await waitFor(() => expect(screen.getByTestId('conversation-body')).toHaveValue(''))
    // ···: block, close, report (red); in a sheet from the bottom, with no 取消 (㉓'s menu has none).
    await userEvent.click(screen.getByTestId('conversation-more'))
    const menu = await screen.findByTestId('conversation-menu')
    expect(within(menu).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Block Acme Tea', 'Close conversation', 'Report'])
    expect(within(menu).getByTestId('conversation-report-open')).toHaveClass('text-destructive')
    await expectAccessible(container.ownerDocument.body)
    await userEvent.click(within(menu).getByTestId('conversation-report-open'))
    await userEvent.type(await screen.findByTestId('conversation-report-note'), 'Rude')
    expect(screen.getByTestId('conversation-report-dialog')).toHaveTextContent('Report Acme Tea')
    vi.useRealTimers()
  })

  it('writes again into a closed latest conversation by opening it again', async () => {
    const { processCalls } = server({ conversations: [{ ...CONVERSATION, status: 'CLOSED', closedBy: 'SYSTEM',
      unread: false }] })
    window.history.replaceState(null, '', conversationPath(ID))
    render(<App />)
    expect(await screen.findByTestId('conversation-closed')).toHaveTextContent('closed after a long time')
    await userEvent.type(screen.getByTestId('conversation-body'), 'Still there?')
    await userEvent.click(screen.getByTestId('conversation-send'))
    await waitFor(() => expect(processCalls('QB_CONVERSATION_OPEN')).toEqual([
      { publicationId: PUBLICATION, body: 'Still there?' }]))
  })

  it('names a day as 今天, 昨天, a date this year or one with its year', () => {
    const at = '2026-12-02T14:00:00'
    expect(dayLabel('2026-12-02T09:00:00', at, 'zh', '今天', '昨天')).toBe('今天')
    expect(dayLabel('2026-12-01T23:00:00', at, 'zh', '今天', '昨天')).toBe('昨天')
    expect(dayLabel('2026-11-20T10:00:00', at, 'zh', '今天', '昨天')).toBe('11月20日')
    expect(dayLabel('2026-11-20T10:00:00', at, 'ja', '今日', '昨日')).toBe('11月20日')
    expect(dayLabel('2025-03-04T10:00:00', at, 'zh', '今天', '昨天')).toBe('2025年3月4日')
  })

  it('shows the server\'s reason when a message is refused', async () => {
    server({ refusal: { status: 422, title: 'Unprocessable', detail: 'Rejected', violations: [{ field: 'body',
      code: 'QB_CONVERSATION_ADDRESS', message: 'Messages are plain text: please leave out web or e-mail addresses.' }] } })
    window.history.replaceState(null, '', conversationPath(ID))
    render(<App />)
    await userEvent.type(await screen.findByTestId('conversation-body'), 'me@example.com')
    await userEvent.click(screen.getByTestId('conversation-send'))
    expect(await screen.findByTestId('conversation-error')).toHaveTextContent('plain text')
  })

  it('blocks the Sponsor, then unblocks them from the list', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', conversationPath(ID))
    render(<App />)
    await userEvent.click(await screen.findByTestId('conversation-more'))
    await userEvent.click(await screen.findByTestId('conversation-block-open'))
    await userEvent.click(await screen.findByTestId('conversation-block-confirm'))
    await waitFor(() => expect(processCalls('QB_CONVERSATION_BLOCK')).toEqual([{ conversationId: ID }]))
    expect(await screen.findByTestId('conversation-closed')).toHaveTextContent('You closed')
    cleanup()

    window.history.replaceState(null, '', '/conversations')
    render(<App />)
    const block = await screen.findByTestId('conversation-block')
    expect(block).toHaveTextContent('Acme Tea')
    await userEvent.click(within(block).getByTestId('conversation-unblock'))
    await waitFor(() => expect(processCalls('QB_CONVERSATION_UNBLOCK')).toEqual([{ blockId: 'b1' }]))
  })

  it('contacts the Sponsor from a result, then offers the conversation', async () => {
    const { processCalls } = server({ conversations: [] })
    render(<QueryClientProvider client={new QueryClient()}>
      <ContactSponsor publicationId={PUBLICATION} company="Acme Tea" />
    </QueryClientProvider>)
    await userEvent.click(await screen.findByTestId('result-contact-sponsor'))
    const dialog = await screen.findByTestId('contact-sponsor-dialog')
    expect(dialog).toHaveTextContent('Write to Acme Tea')
    await expectAccessible()
    await userEvent.type(within(dialog).getByTestId('contact-sponsor-body'), 'Where is my prize?')
    await userEvent.click(within(dialog).getByTestId('contact-sponsor-send'))
    await waitFor(() => expect(processCalls('QB_CONVERSATION_OPEN')).toEqual([
      { publicationId: PUBLICATION, body: 'Where is my prize?' }]))
    await waitFor(() => expect(window.location.pathname).toBe(conversationPath(ID)))
    expect(await screen.findByTestId('result-contact-sponsor')).toHaveAttribute('data-existing', 'true')
  })
})
