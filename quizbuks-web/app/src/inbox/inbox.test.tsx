import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { APP } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { badgeText, dayEnd, dayStart, inboxItemOf, itemPath, targetOf, UNREAD_INTERVAL } from './api'
import { inboxMessages } from './messages'
import { BRAND } from '../qb/brand'
import { FIXED_DAY, fixDay } from '../test/fixedDay'

// The dates these rows show hold on one day, not on the day the tests run (Q123d).
fixDay()

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }

const texts = (en: string) => ({ en, ja: `${en}（日本語）`, zh: `${en}（中文）` })

const MESSAGE = {
  itemKind: 'MESSAGE', itemId: 'm1', type: 'REWARD', category: 'REWARD', kind: 'REWARD_PAID', sender: null,
  sponsorName: null, title: texts('You received 100 Kudos'),
  body: texts('Your reward for "Capitals [Claim](https://evil.example/x)" is in your wallet.'),
  markdown: false, publicationId: 'p1', action: 'RESULT', actionId: 'a1', at: '2026-10-18T01:00:00Z', expiresAt: null,
  readAt: null, clickedAt: null, unread: true,
}
const NOTICE = {
  itemKind: 'BROADCAST', itemId: 'b1', type: 'PROMO', category: 'PROMO', kind: null, sender: 'SPONSOR',
  sponsorName: 'Capitals Inc', title: { ja: '新しいクイズ' }, body: { ja: '**太字** <script>alert(1)</script>\n二行目' },
  markdown: false, publicationId: 'p2', action: null, actionId: null, at: '2026-10-17T01:00:00Z',
  expiresAt: '2026-10-25T00:00:00Z', readAt: null, clickedAt: null, unread: true,
}
const ANNOUNCEMENT = {
  itemKind: 'BROADCAST', itemId: 'b2', type: 'SYSTEM', category: 'SYSTEM', kind: null, sender: 'PLATFORM',
  sponsorName: null, title: texts('Maintenance'), body: { en: 'We **update** on Sunday.' }, markdown: true,
  publicationId: null, action: null, actionId: null, at: '2026-10-16T01:00:00Z', expiresAt: '2026-11-16T01:00:00Z',
  readAt: '2026-10-16T02:00:00Z', clickedAt: null, unread: false,
}

interface Server {
  unread?: { messages: number; broadcasts: number }
  /** F-F4: conversations with a sponsor's message not read yet (counted into the Messages badge). */
  conversationsUnread?: number
  items?: Record<string, unknown>[]
  /** Q59b: the languages of the quizzes switched on (comma-separated), none when absent. */
  contentLanguages?: string
  /** The mark of an item is written only when this resolves (the taker may be quicker than the request). */
  markGate?: Promise<unknown>
}

/** The server as the inbox sees it, for a verified taker in Japan. Records what was posted. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  const items = options.items ?? [MESSAGE, NOTICE, ANNOUNCEMENT]
  let promoOff = false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u1', displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: options.contentLanguages ? [{ id: 'u1', version: 0, attributes: { userId: 'u1',
          soundOff: false, contentLanguages: options.contentLanguages } }] : [], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbInboxState/query':
        return json(200, { items: [{ id: 'u1', version: 1, attributes: { promoOff, readAllBefore: null } }],
          offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [options.unread ?? { messages: 1, broadcasts: 2 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.conversations-unread':
        return json(200, { items: [{ unread: options.conversationsUnread ?? 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox': {
        const params = (body?.params ?? {}) as Record<string, unknown>
        const found = params.itemId ? items.filter((item) => item.itemId === params.itemId) : items
        return json(200, { items: found, offset: 0, limit: 20 })
      }
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/processes/QB_MESSAGE_MARK/latest': {
        await options.markGate
        if (body?.action === 'READ') {
          const at = items.findIndex((item) => item.itemId === body.id)
          if (at >= 0) items[at] = { ...items[at], unread: false, readAt: '2026-10-18T03:00:00Z' }
        }
        return json(200, { output: { changed: true } })
      }
      case '/api/processes/QB_INBOX_READ_ALL/latest':
        return json(200, { output: { promoOff, readAllBefore: '2026-10-18T02:00:00Z' } })
      case '/api/processes/QB_INBOX_SETTINGS_SAVE/latest':
        promoOff = body?.promoOff === true
        return json(200, { output: { promoOff, readAllBefore: null } })
      default:
        return json(404, {})
    }
  })
  const processCalls = (name?: string) => posted.filter((p) => p.path.startsWith('/api/processes/')
    && (!name || p.path === `/api/processes/${name}/latest`))
  const queryBodies = (id: string) => posted.filter((p) => p.path === `/api/queries/${id}`).map((p) => p.body)
  return { processCalls, queryBodies }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the inbox helpers', () => {
  it('name the pages, where an item leads and the badge', () => {
    expect(itemPath('BROADCAST', 'b1')).toBe('/inbox/broadcast/b1')
    expect(inboxItemOf('/inbox/message/m1')).toEqual({ kind: 'MESSAGE', id: 'm1' })
    expect(inboxItemOf('/inbox/other/m1')).toBeNull()
    expect(inboxItemOf('/inbox/message/%E0%A4%A')).toBeNull()
    expect(targetOf({ itemKind: 'MESSAGE', action: 'RESULT', actionId: 'a1', publicationId: 'p1' })).toBe('/result/a1')
    expect(targetOf({ itemKind: 'MESSAGE', action: 'PAYOUT', actionId: null, publicationId: null }))
      .toBe('/wallet/payout')
    expect(targetOf({ itemKind: 'BROADCAST', action: null, actionId: null, publicationId: 'p2' })).toBe('/p/p2')
    expect(targetOf({ itemKind: 'BROADCAST', action: null, actionId: null, publicationId: null })).toBeNull()
    expect(badgeText(7)).toBe('7')
    expect(badgeText(150)).toBe('99+')
    // A day of the device's calendar: from its start to the next day's.
    expect(new Date(dayEnd('2026-10-18')).getTime() - new Date(dayStart('2026-10-18')).getTime())
      .toBeGreaterThanOrEqual(23 * 3600_000)
  })

  it('have every text in every language', () => {
    const english = keyPaths(inboxMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(inboxMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(APP, lng), lng).toEqual([])
    }
  })
})

describe('the buttons of messages (walk 12-08: a referral message read "inbox.action.REFERRALS")', () => {
  // Every place a message can lead, as the server names them (QbInbox.ACTIONS), read from the Java source so a new
  // one without its button's words fails here.
  const java = readFileSync(join(__dirname, '../../../../backend/quizbuks/src/main/java/com/jabiz/quizbuks/messaging/QbInbox.java'), 'utf8')
  const actions = [...java.matchAll(/String ACTION_[A-Z_]+ = "([A-Z_]+)"/g)].map((m) => m[1])

  it('name every action in every language, never by its key', () => {
    expect(actions).toEqual(expect.arrayContaining(['RESULT', 'WALLET', 'REFERRALS', 'CONVERSATION', 'HELP']))
    for (const language of ['en', 'zh', 'ja'] as const) {
      const labels = inboxMessages[language].inbox.action as Record<string, string>
      for (const action of actions) {
        expect(labels[action], `${language} inbox.action.${action}`).toBeTruthy()
        expect(labels[action]).not.toMatch(/^inbox\.action\./)
      }
    }
  })

  it('a share reward\'s message leads to it, said as the board names it', () => {
    expect(inboxMessages.zh.inbox.action.REFERRALS).toBe('查看分享奖励')
    // ⑪e: Kudos that arrived lead to them as "去学分".
    expect(inboxMessages.zh.inbox.action.WALLET).toBe('去学分')
  })
})

describe('the languages (Q59b)', () => {
  it('ask for the Sponsors\' notices of the interface language only, in the list and its count (2026-12-15)', async () => {
    // An older choice stored on the account is no longer read.
    const { queryBodies } = server({ contentLanguages: 'zh,ja' })
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    await waitFor(() => expect(queryBodies('qb.app.inbox')).toContainEqual(
      expect.objectContaining({ params: expect.objectContaining({ languages: 'en' }) })))
    await waitFor(() => expect(queryBodies('qb.app.inbox-unread')).toContainEqual(
      expect.objectContaining({ params: { languages: 'en' } })))
    expect(queryBodies('qb.app.inbox-unread')).not.toContainEqual(
      expect.objectContaining({ params: { languages: 'ja,zh' } }))
  })
})

describe('the badge', () => {
  it('shows the unread count on the Messages entry, its name saying it too, and "99+" past 99', async () => {
    server({ unread: { messages: 1, broadcasts: 2 } })
    window.history.replaceState(null, '', '/')
    render(<App />)
    const nav = await screen.findByRole('navigation', { name: 'App' })
    expect(within(nav).getAllByRole('link')).toHaveLength(4)
    await waitFor(() => expect(screen.getByTestId('bottom-bar-messages')).toHaveAccessibleName('Notifications, 3 unread'))
    expect(screen.getByTestId('bottom-bar-messages')).toHaveTextContent('3')
    // The wide screen's column says it too.
    expect(screen.getByTestId('side-rail-messages')).toHaveAccessibleName('Notifications, 3 unread')
  })

  it('counts the conversations with something unread into the same badge (F-F4)', async () => {
    server({ unread: { messages: 1, broadcasts: 0 }, conversationsUnread: 2 })
    window.history.replaceState(null, '', '/')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('bottom-bar-messages')).toHaveAccessibleName('Notifications, 3 unread'))
  })

  it('says 99+ when there are more', async () => {
    server({ unread: { messages: 99, broadcasts: 60 } })
    window.history.replaceState(null, '', '/')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('bottom-bar-messages')).toHaveAccessibleName('Notifications, 99+ unread'))
    expect(screen.getByTestId('bottom-bar-messages')).toHaveTextContent('99+')
  })

  it('shows nothing when nothing is unread', async () => {
    const { queryBodies } = server({ unread: { messages: 0, broadcasts: 0 } })
    window.history.replaceState(null, '', '/')
    render(<App />)
    await waitFor(() => expect(queryBodies('qb.app.inbox-unread')).toHaveLength(1))
    expect(screen.getByTestId('bottom-bar-messages')).toHaveAccessibleName('Notifications')
    expect(screen.getByTestId('bottom-bar-messages')).not.toHaveTextContent(/\d/)
  })

  it('puts the conversations in a tab beside the inbox, with the unread ones counted on it (F-F4)', async () => {
    server({ conversationsUnread: 2 })
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    const tabs = await screen.findByRole('navigation', { name: 'Notifications' })
    expect(within(tabs).getByTestId('page-tab-inbox')).toHaveAttribute('aria-current', 'page')
    expect(within(tabs).getByTestId('page-tab-conversations')).toHaveAttribute('href', '/conversations')
    await waitFor(() => expect(within(tabs).getByTestId('page-tab-conversations')).toHaveTextContent('2'))
    // The inbox's card to the conversations is gone: the tab replaces it.
    expect(screen.queryByTestId('inbox-conversations')).toBeNull()
  })

  it('asks on entering, on coming back to the front and every five minutes, not more often', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(FIXED_DAY)
    const { queryBodies } = server()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await waitFor(() => expect(queryBodies('qb.app.inbox-unread')).toHaveLength(1))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60_000)
    })
    expect(queryBodies('qb.app.inbox-unread')).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNREAD_INTERVAL - 4 * 60_000 + 1_000)
    })
    await waitFor(() => expect(queryBodies('qb.app.inbox-unread')).toHaveLength(2))
    // Back to the front.
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(queryBodies('qb.app.inbox-unread')).toHaveLength(3))
    // Once, not again for the window's focus (review L4).
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(queryBodies('qb.app.inbox-unread')).toHaveLength(3)
  })
})

describe('the inbox', () => {
  it('lists the items, filters them on the server and marks them all read', async () => {
    const { processCalls, queryBodies } = server()
    window.history.replaceState(null, '', '/inbox')
    const user = userEvent.setup()
    render(<App />)
    const rows = await screen.findAllByTestId('inbox-row')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('You received 100 Kudos')
    // Q121d (⑪): the sender's picture (P14: the product's own is its name's first letter, as ⑪ ⑪c draw 「好」), no
    // column of icons; the body as the row's text; a dot for unread.
    expect(within(rows[0]).getByTestId('inbox-sender')).toHaveTextContent('QuizBuks')
    expect(within(rows[0]).getByTestId('inbox-brand')).toHaveTextContent(/^Q$/)
    expect(within(rows[0]).queryByTestId('brand-mark')).toBeNull()
    expect(within(rows[0]).getByTestId('inbox-text')).toHaveTextContent('Your reward for "Capitals')
    expect(within(rows[0]).getByTestId('inbox-unread')).toHaveAccessibleName('Unread')
    // A notice written in Japanese only is shown so, marked as Japanese.
    expect(rows[1]).toHaveTextContent('新しいクイズ')
    expect(rows[1]).toHaveTextContent('Capitals Inc')
    expect(rows[1].querySelector('[lang="ja"]')).not.toBeNull()
    // Q121d (Q2): the date it holds until is the note under the text.
    expect(within(rows[1]).getByTestId('inbox-note')).toHaveTextContent('Valid until Oct 25')
    expect(within(rows[0]).queryByTestId('inbox-note')).toBeNull()
    expect(within(rows[2]).queryByTestId('inbox-unread')).toBeNull()
    expect(screen.getByTestId('bottom-bar-messages')).toHaveAttribute('aria-current', 'page')
    expect(queryBodies('qb.app.inbox').at(-1)).toMatchObject({ params: { lang: 'en' } })
    // The device's clock is no parameter (review L1).
    expect(queryBodies('qb.app.inbox').at(-1)?.params).not.toHaveProperty('at')

    // Board ⑦e (v289): the filters are in a panel that "···" → 搜索通知 opens.
    expect(screen.queryByTestId('inbox-search')).toBeNull()
    expect(screen.getByTestId('inbox-more')).toHaveAccessibleName('More: notification settings, search notifications')
    await user.click(screen.getByTestId('inbox-more'))
    await user.click(await screen.findByTestId('inbox-filter-open'))
    await user.type(await screen.findByTestId('inbox-search'), 'Kudos{Enter}')
    await waitFor(() => expect(queryBodies('qb.app.inbox').at(-1)).toMatchObject({ params: { q: 'Kudos' } }))
    await user.click(screen.getByTestId('inbox-unread-only'))
    await waitFor(() => expect(queryBodies('qb.app.inbox').at(-1)).toMatchObject({ params: { unread: true } }))
    await user.click(screen.getByTestId('inbox-category'))
    await user.click(await screen.findByRole('option', { name: 'Promotions' }))
    await waitFor(() => expect(queryBodies('qb.app.inbox').at(-1)).toMatchObject({ params: { category: 'PROMO' } }))
    await user.type(screen.getByTestId('inbox-from'), '2026-10-01')
    await waitFor(() => expect(queryBodies('qb.app.inbox').at(-1)).toMatchObject({
      params: { from: dayStart('2026-10-01') } }))
    expect(screen.getByTestId('inbox-dates')).toHaveAttribute('data-active', 'true')
    await user.click(screen.getByTestId('inbox-dates-clear'))
    await waitFor(() => expect(queryBodies('qb.app.inbox').at(-1)?.params).not.toHaveProperty('from'))
    await user.click(screen.getByTestId('inbox-filters-done'))
    await waitFor(() => expect(screen.queryByTestId('inbox-filters')).toBeNull())
    // A filter chosen: "···" says so.
    expect(screen.getByTestId('inbox-more')).toHaveAttribute('data-active', 'true')

    await user.click(screen.getByTestId('inbox-read-all'))
    await waitFor(() => expect(processCalls('QB_INBOX_READ_ALL')).toHaveLength(1))
    expect(await screen.findByTestId('inbox-read-all-done')).toHaveTextContent('Everything is marked as read.')
  })

  it('turns promotions off, and only promotions', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/inbox')
    const user = userEvent.setup()
    render(<App />)
    // Q113d-1: in the settings' panel, beside the way to the mail's settings.
    await user.click(await screen.findByTestId('inbox-more'))
    await user.click(await screen.findByTestId('inbox-settings-open'))
    expect(await screen.findByTestId('inbox-mail-settings')).toHaveAttribute('href', expect.stringContaining('/account/mail'))
    const toggle = await screen.findByTestId('inbox-promotions')
    await waitFor(() => expect(toggle).toBeEnabled())
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('inbox-settings')).toHaveTextContent('System messages, rewards and reminders always come.')
    await user.click(toggle)
    await waitFor(() => expect(processCalls('QB_INBOX_SETTINGS_SAVE')).toHaveLength(1))
    expect(processCalls('QB_INBOX_SETTINGS_SAVE')[0].body).toEqual({ promoOff: true })
    await waitFor(() => expect(screen.getByTestId('inbox-promotions')).toHaveAttribute('aria-checked', 'false'))
  })

  it('has the rewards as a tab of their own, the kind REWARD whatever was chosen (Q113d-1)', async () => {
    const { queryBodies } = server()
    window.history.replaceState(null, '', '/inbox/rewards')
    const user = userEvent.setup()
    render(<App />)
    await screen.findAllByTestId('inbox-row')
    expect(screen.getByTestId('page-tab-rewards')).toHaveAttribute('aria-current', 'page')
    expect(queryBodies('qb.app.inbox').at(-1)).toMatchObject({ params: { category: 'REWARD' } })
    // No kind to choose there; the button is not "on" for the tab's own kind.
    expect(screen.getByTestId('inbox-more')).not.toHaveAttribute('data-active')
    await user.click(screen.getByTestId('inbox-more'))
    await user.click(await screen.findByTestId('inbox-filter-open'))
    await screen.findByTestId('inbox-search')
    expect(screen.queryByTestId('inbox-category')).toBeNull()
    await expectAccessible()
  })

  it('says so when there is nothing', async () => {
    server({ items: [] })
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    expect(await screen.findByTestId('inbox-empty')).toHaveTextContent('Rewards, transfers and Sponsors\' messages appear here.')
  })
})

describe('an item', () => {
  it('shows as read in the list even when the taker is back before the mark was written', async () => {
    let written!: () => void
    const { processCalls } = server({ markGate: new Promise((resolve) => { written = () => resolve(null) }) })
    window.history.replaceState(null, '', '/inbox')
    const user = userEvent.setup()
    render(<App />)
    const row = () => screen.getAllByTestId('inbox-row').find((r) => r.getAttribute('data-id') === 'm1')!
    await screen.findAllByTestId('inbox-row')
    expect(row()).toHaveAttribute('data-unread', 'true')
    await user.click(within(row()).getByRole('link'))
    await waitFor(() => expect(processCalls('QB_MESSAGE_MARK')).toHaveLength(1))
    // ⑪e (Q121d): no bar; back is the system's gesture.
    await screen.findByTestId('inbox-item')
    act(() => { window.history.back() })
    // The list asked for before the mark was written still has it unread ...
    await screen.findAllByTestId('inbox-row')
    expect(row()).toHaveAttribute('data-unread', 'true')
    // ... and is asked again when the mark is written.
    written()
    await waitFor(() => expect(row()).toHaveAttribute('data-unread', 'false'))
  })

  it('⑪e (v277): the platform\'s announcement comes from the official Sponsor as any Sponsor: round, company, mini site', async () => {
    const official = { ...ANNOUNCEMENT, sponsorName: '好好学习吧平台官方', sponsorAvatar: null, sponsorHandle: 'official' }
    server({ items: [official] })
    window.history.replaceState(null, '', '/inbox/broadcast/b2')
    render(<App />)
    const head = await screen.findByTestId('page-lead')
    expect(head).toHaveTextContent('好好学习吧平台官方')
    expect(within(head).queryByTestId('brand-mark')).toBeNull()
    expect(within(head).getByTestId('sponsor-initial')).toHaveClass('rounded-full')
    expect(within(head).getByRole('link')).toHaveAttribute('href', '/s/official')
  })

  it('is read when opened and leads to its result', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/inbox/message/m1')
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'You received 100 Kudos' })).toBeInTheDocument()
    // Review H2: a message is plain text; a publication's name with link syntax stays text, never a link.
    expect(screen.getByTestId('inbox-item-plain')).toHaveTextContent(
      'Your reward for "Capitals [Claim](https://evil.example/x)" is in your wallet.')
    expect(screen.queryByTestId('markdown-view')).toBeNull()
    expect(screen.queryAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('http'))).toEqual([])
    await waitFor(() => expect(processCalls('QB_MESSAGE_MARK')).toHaveLength(1))
    expect(processCalls('QB_MESSAGE_MARK')[0].body).toEqual({ kind: 'MESSAGE', id: 'm1', action: 'READ' })
    expect(screen.getByTestId('bottom-bar-messages')).toHaveAttribute('aria-current', 'page')
    await user.click(screen.getByTestId('inbox-item-go'))
    await waitFor(() => expect(window.location.pathname).toBe('/result/a1'))
    expect(processCalls('QB_MESSAGE_MARK').at(-1)?.body).toEqual({ kind: 'MESSAGE', id: 'm1', action: 'CLICK' })
  })

  it('shows a Sponsor\'s notice as plain text and records the click before the quiz', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/inbox/broadcast/b1')
    const user = userEvent.setup()
    render(<App />)
    const plain = await screen.findByTestId('inbox-item-plain')
    // Exactly as written: no Markdown, no HTML, no script.
    expect(plain.textContent).toBe('**太字** <script>alert(1)</script>\n二行目')
    expect(plain.querySelector('script, strong')).toBeNull()
    expect(screen.queryByTestId('markdown-view')).toBeNull()
    // ⑪f: the first row is the Sponsor; the way on is "Challenge".
    expect(screen.getByRole('heading', { level: 1, name: 'Capitals Inc' })).toBeInTheDocument()
    expect(screen.getByTestId('inbox-item-go')).toHaveTextContent('Challenge')
    expect(screen.queryAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('http'))).toEqual([])
    await user.click(screen.getByTestId('inbox-item-go'))
    await waitFor(() => expect(window.location.pathname).toBe('/p/p2'))
    expect(processCalls('QB_MESSAGE_MARK').map((call) => call.body.action)).toEqual(['READ', 'CLICK'])
  })

  it('renders the platform\'s Markdown and is not marked again once read', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/inbox/broadcast/b2')
    render(<App />)
    expect(await screen.findByTestId('markdown-view')).toContainHTML('<strong>update</strong>')
    expect(screen.queryByTestId('inbox-item-go')).toBeNull()
    expect(processCalls('QB_MESSAGE_MARK')).toHaveLength(0)
  })

  it('is gone when it left the inbox', async () => {
    server()
    window.history.replaceState(null, '', '/inbox/broadcast/withdrawn')
    render(<App />)
    // ⑪g: said in the middle, with the way back to the notifications.
    const gone = await screen.findByTestId('inbox-item-gone')
    expect(within(gone).getByRole('heading', { level: 1, name: 'This notification is gone' })).toBeInTheDocument()
    expect(gone).toHaveTextContent('The Sponsor took it down, or it has expired.')
    expect(within(gone).getByTestId('inbox-item-back')).toHaveAttribute('href', '/inbox')
  })
})

describe('通知 ⑪ ⑪b ⑪c (Q121d), in the board\'s words', () => {
  beforeEach(async () => {
    const { changeLanguage } = await import('@jabiz/client')
    await changeLanguage('zh')
  })
  afterEach(async () => {
    const { changeLanguage } = await import('@jabiz/client')
    await changeLanguage('en')
  })
  const now = Date.now()
  const REDEEM = { ...MESSAGE, itemId: 'm2', kind: 'REDEEM_DUE', sponsorName: '云岭茶舍（样板）',
    body: { zh: '你在「一片叶子背后的山」合格了，奖品古树普洱试饮装 1 份待领取。' }, title: { zh: '你赢得了奖品' },
    at: new Date(now - 60_000).toISOString(), prizeKind: 'REDEEM', prizeStatus: 'DUE',
    prizeExpiresAt: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 28, 12).toISOString() })() }
  const CASH = { ...MESSAGE, itemId: 'm3', kind: 'CASH_DUE', sponsorName: '老街面馆（样板）', unread: false,
    readAt: '2026-11-29T02:00:00Z', body: { zh: '「一碗面的讲究」合格：发起方将付你现金 ¥500（值 500 学分），编码 7K2F，收到后请确认。' },
    title: { zh: '现金奖励' }, at: '2026-11-29T01:00:00Z', prizeKind: 'CASH', prizeStatus: 'DUE' }
  const PAID = { ...MESSAGE, itemId: 'm4', unread: false, readAt: '2026-11-28T02:00:00Z',
    body: { zh: '50 学分已到账，来自「辣度、分量、浇头，你怎么选？」。' }, title: { zh: '你收到了 50 学分' },
    at: '2026-11-28T01:00:00Z' }

  it('draws the rows: who from and when, the dot while unread, the text, and the note in colour', async () => {
    server({ items: [REDEEM, CASH, PAID] })
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    const rows = await screen.findAllByTestId('inbox-row', {}, { timeout: 10_000 })
    const text = (id: string) => rows.map((row) => within(row).queryByTestId(id)?.textContent?.replace(/\s/g, ' ') ?? null)
    expect(text('inbox-sender')).toEqual(['云岭茶舍（样板）', '老街面馆（样板）', BRAND.names.zh])
    expect(text('inbox-age').slice(1)).toEqual(['· 11月29日', '· 11月28日'])
    expect(text('inbox-text')).toEqual([REDEEM.body.zh, CASH.body.zh, PAID.body.zh])
    expect(text('inbox-note')[0]).toMatch(/^还剩 28 天 · (\d+年)?\d+月\d+日截止$/)
    expect(text('inbox-note').slice(1)).toEqual(['待收', null])
    expect(rows.map((row) => within(row).queryByTestId('inbox-note')?.dataset.tone ?? null))
      .toEqual(['reward', 'warning', null])
    expect(within(rows[0]).getByTestId('inbox-unread')).toHaveAccessibleName('未读')
    expect(within(rows[1]).queryByTestId('inbox-unread')).toBeNull()
    await expectAccessible()
  })

  it('says there is nothing (⑪b), and the rewards\' tab says so in a sentence (⑪c, 画板未画)', async () => {
    server({ items: [] })
    window.history.replaceState(null, '', '/inbox')
    const { unmount } = render(<App />)
    const empty = await screen.findByTestId('inbox-empty', {}, { timeout: 10_000 })
    expect(within(empty).getByRole('heading', { name: '还没有消息' })).toBeInTheDocument()
    expect(empty).toHaveTextContent('奖励、转账和发起方的消息会显示在这里。')
    expect(within(empty).queryByRole('link')).toBeNull()
    unmount()
    window.history.replaceState(null, '', '/inbox/rewards')
    render(<App />)
    expect(await screen.findByRole('heading', { name: '还没有奖励' }, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByTestId('inbox-empty')).toHaveTextContent('合格、到账和现金待收的消息会显示在这里。')
  })
})
