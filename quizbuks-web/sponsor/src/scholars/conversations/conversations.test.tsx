import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import '../../messages'
import { conversationOf, conversationPath } from '../../conversations/api'
import { SPONSOR } from '../../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../../qb/messageKeys'
import { CONV_IDS } from './ids'
import { conversationsMessages } from './messages'
import { tipText } from '../../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The prototype's "today": 2 December, 14:00 (local). */
const NOW = new Date(2026, 11, 2, 14, 0)
const at = (month: number, day: number, hour: number, minute: number) =>
  new Date(2026, month - 1, day, hour, minute).toISOString()

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }
const LEAF = '一片叶子背后的山'
const BASE = { publicationId: 'p1', publicationName: LEAF, status: 'OPEN', closedBy: null, openedAt: at(11, 1, 9, 0),
  score: null, passed: null, tierName: null, series: '一叶一山', issueNo: 3 }
/** Board S18's four open conversations, in its order. */
const LIN = { ...BASE, conversationId: 'lin', takerName: '林小满', lastMessageAt: at(12, 2, 13, 55), lastSender: 'TAKER',
  lastBody: '试饮装可以留到周末再来拿吗？', unread: true, waitingReply: true, score: 45, passed: true,
  tierName: JSON.stringify({ zh: '中级茶客', en: 'Mid-level' }) }
const ZHANG = { ...BASE, conversationId: 'zhang', takerName: '张远', lastMessageAt: at(12, 2, 11, 20),
  lastSender: 'TAKER', lastBody: '第 7 题的答案我不太明白', unread: true, waitingReply: true, score: 30, passed: false }
const SATO = { ...BASE, conversationId: 'sato', takerName: '佐藤', publicationName: '高级茶客品鉴', series: null,
  issueNo: null,
  lastMessageAt: at(12, 1, 17, 0), lastSender: 'SPONSOR', lastBody: '礼盒今天下午可以来拿。', unread: false,
  waitingReply: false }
const MEI = { ...BASE, conversationId: 'mei', takerName: 'Mei', publicationName: '台地茶和古树茶，喝得出来吗', series: null,
  issueNo: null,
  lastMessageAt: at(11, 29, 10, 0), lastSender: 'SPONSOR', lastBody: '谢谢，下一期会加英文的资料。', unread: false,
  waitingReply: false }
const OLD = { ...BASE, conversationId: 'old', takerName: '王', status: 'CLOSED', closedBy: 'SYSTEM',
  lastMessageAt: at(8, 1, 10, 0), lastSender: 'TAKER', lastBody: '好的', unread: false, waitingReply: false }

function server(conversations: Record<string, unknown>[] = [LIN, ZHANG, SATO, MEI, OLD]) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let rows = conversations
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const params = (body?.params ?? {}) as Record<string, unknown>
    const filters = (body?.filters ?? []) as { field: string; value: unknown }[]
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write', 'qb.conversation.use'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.conversations': {
        const status = filters.find((f) => f.field === 'status')?.value
        const items = rows.filter((c) => (!params.conversationId || c.conversationId === params.conversationId)
          && (!status || c.status === status))
        return json(200, { items, offset: 0, limit: 200, total: items.length })
      }
      case '/api/queries/qb.sponsor.conversations-unread':
        return json(200, { items: [{ unread: rows.filter((c) => c.unread).length }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.conversation-messages':
        return json(200, { items: [
          { messageId: 'm1', sender: 'TAKER', body: '你好！我今天答「一片叶子背后的山」合格了。', createdAt: at(12, 2, 13, 50) },
          { messageId: 'm2', sender: 'SPONSOR', body: '恭喜！', createdAt: at(12, 1, 20, 5) },
        ], offset: 0, limit: 500 })
      case '/api/processes/QB_CONVERSATION_READ/latest':
        rows = rows.map((c) => (c.conversationId === body?.conversationId ? { ...c, unread: false } : c))
        return json(200, { output: { conversationId: body?.conversationId, status: 'OPEN' } })
      case '/api/processes/QB_CONVERSATION_SEND/latest':
        return json(200, { output: { conversationId: body?.conversationId, messageId: 'm3', created: false } })
      case '/api/processes/QB_CONVERSATION_CLOSE/latest':
        rows = rows.map((c) => (c.conversationId === body?.conversationId ? { ...c, status: 'CLOSED',
          closedBy: 'SPONSOR' } : c))
        return json(200, { output: { conversationId: body?.conversationId, status: 'CLOSED' } })
      default:
        return json(404, {})
    }
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { calls }
}

function open(path: string) {
  window.history.replaceState(null, '', path)
  render(<App />)
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  await changeLanguage('en')
})

describe('the Learners\' conversations (board S18)', () => {
  it('have every text in every language, and read their paths', () => {
    const english = keyPaths(conversationsMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(conversationsMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
    expect(conversationOf(conversationPath('lin'))).toBe('lin')
  })

  it('list the open ones as the board does and open the first on a wide screen', async () => {
    const { calls } = server()
    open('/scholars/conversations')
    expect(await screen.findByRole('heading', { level: 1, name: '学者' })).toBeInTheDocument()
    expect(tipText('page-intro-tip')).toBe('答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。')
    await waitFor(() => expect(screen.getByTestId(CONV_IDS.filterOpen)).toHaveTextContent('进行中 4'))
    expect(screen.getByTestId(CONV_IDS.filterOpen)).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId(CONV_IDS.filterClosed)).toHaveTextContent(/^已关闭$/)
    const rows = await screen.findAllByTestId(CONV_IDS.row)
    expect(rows.map((row) => row.getAttribute('data-id'))).toEqual(['lin', 'zhang', 'sato', 'mei'])
    expect(rows.map((row) => row.textContent)).toEqual([
      '林林小满13:55一片叶子背后的山 · 第 3 期试饮装可以留到周末再来拿吗？',
      '张张远11:20一片叶子背后的山 · 第 3 期第 7 题的答案我不太明白',
      '佐佐藤昨天高级茶客品鉴你：礼盒今天下午可以来拿。',
      'MMei11月29日台地茶和古树茶，喝得出来吗你：谢谢，下一期会加英文的资料。',
    ])
    // Unread in bold (the first is read once it opens, below).
    expect(rows.slice(1).map((row) => row.getAttribute('data-unread'))).toEqual(['true', 'false', 'false'])
    expect(within(rows[1]).getByText('张远')).toHaveClass('font-extrabold')
    expect(within(rows[2]).getByText('佐藤')).toHaveClass('font-semibold')
    // The first row opens on a wide screen, marked current; the conversation is marked read.
    expect(rows[0]).toHaveAttribute('aria-current', 'page')
    const thread = await screen.findByTestId(CONV_IDS.thread)
    expect(await within(thread).findByTestId(CONV_IDS.name)).toHaveTextContent('林小满')
    expect(within(thread).getByTestId(CONV_IDS.about))
      .toHaveTextContent(`答「${LEAF}」第 3 期时问的 · 合格 45 分 · 中级茶客`)
    expect(within(thread).getByTestId(CONV_IDS.close)).toHaveTextContent('关闭对话')
    const messages = within(thread).getAllByTestId(CONV_IDS.message)
    expect(messages.map((m) => [m.getAttribute('data-sender'), m.textContent])).toEqual([
      ['TAKER', '你好！我今天答「一片叶子背后的山」合格了。林小满 · 13:50'],
      ['SPONSOR', '恭喜！你 · 昨天 20:05'],
    ])
    // Board S18 (P32b2): the Sponsor's own bubble green, the Taker's on the warm tint, both 14 px corners; 发送 green.
    expect(messages[1].firstElementChild).toHaveClass('bg-primary', 'text-primary-foreground', 'rounded-[14px]')
    expect(messages[0].firstElementChild).toHaveClass('bg-accent', 'rounded-[14px]')
    expect(within(thread).getByTestId(CONV_IDS.send)).not.toHaveClass('bg-foreground')
    expect(within(thread).getByLabelText('回复林小满')).toHaveAttribute('placeholder', '纯文字，不能写网址或联系方式')
    // S0i (Conversations): the note is behind the ⓘ after the reply box's name.
    expect(within(thread).queryByText('学者会在 App 的通知里看到你的回复。90 天没有新消息会自动关闭。')).toBeNull()
    expect(tipText('conversation-note', thread)).toBe('学者会在 App 的通知里看到你的回复。90 天没有新消息会自动关闭。')
    expect(within(thread).getByTestId(CONV_IDS.send)).toHaveTextContent('发送')
    await waitFor(() => expect(calls('QB_CONVERSATION_READ')).toEqual([{ conversationId: 'lin' }]))
    await waitFor(() => expect(screen.getAllByTestId(CONV_IDS.row)[0]).toHaveAttribute('data-unread', 'false'))
    await expectAccessible()
  })

  it('write the heading without what is unknown, and "未合格" for a failed attempt', async () => {
    server()
    open(conversationPath('zhang'))
    expect(await screen.findByTestId(CONV_IDS.about)).toHaveTextContent(`答「${LEAF}」第 3 期时问的 · 未合格 30 分`)
    cleanup()
    open(conversationPath('sato'))
    expect(await screen.findByTestId(CONV_IDS.about)).toHaveTextContent(/^答「高级茶客品鉴」时问的$/)
  })

  it('go to a row\'s own address, send a reply and close the conversation', async () => {
    const { calls } = server()
    open('/scholars/conversations')
    const rows = await screen.findAllByTestId(CONV_IDS.row)
    await userEvent.click(rows[1])
    expect(window.location.pathname).toBe('/scholars/conversations/zhang')
    expect(await screen.findByTestId(CONV_IDS.name)).toHaveTextContent('张远')
    await userEvent.type(screen.getByTestId(CONV_IDS.body), '遮阴树和茶树的根扎在不同深度。')
    await userEvent.click(screen.getByTestId(CONV_IDS.send))
    await waitFor(() => expect(calls('QB_CONVERSATION_SEND')).toEqual([
      { conversationId: 'zhang', body: '遮阴树和茶树的根扎在不同深度。' }]))
    await waitFor(() => expect(screen.getByTestId(CONV_IDS.body)).toHaveValue(''))
    await userEvent.click(screen.getByTestId(CONV_IDS.close))
    await waitFor(() => expect(calls('QB_CONVERSATION_CLOSE')).toEqual([{ conversationId: 'zhang' }]))
    // Closed: read-only.
    await waitFor(() => expect(screen.getByTestId(CONV_IDS.thread)).toHaveAttribute('data-status', 'CLOSED'))
    expect(screen.queryByTestId(CONV_IDS.close)).toBeNull()
    expect(screen.queryByTestId(CONV_IDS.send)).toBeNull()
    await waitFor(() => expect(screen.getByTestId(CONV_IDS.filterOpen)).toHaveTextContent('进行中 3'))
  })

  it('show the closed ones read-only under "已关闭"', async () => {
    server()
    open('/scholars/conversations?status=closed')
    const rows = await screen.findAllByTestId(CONV_IDS.row)
    expect(rows.map((row) => row.getAttribute('data-id'))).toEqual(['old'])
    expect(screen.getByTestId(CONV_IDS.filterClosed)).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId(CONV_IDS.filterOpen)).toHaveTextContent('进行中 4')
    expect(await screen.findByTestId(CONV_IDS.name)).toHaveTextContent('王')
    expect(screen.queryByTestId(CONV_IDS.close)).toBeNull()
    expect(screen.queryByTestId(CONV_IDS.body)).toBeNull()
    await userEvent.click(rows[0])
    expect(window.location.search).toBe('?status=closed')
  })

  it('say no Learner has written yet when there is none', async () => {
    server([])
    open('/scholars/conversations')
    expect(await screen.findByTestId(CONV_IDS.empty)).toHaveTextContent('还没有学者找你')
    expect(screen.getByTestId(CONV_IDS.filterOpen)).toHaveTextContent('进行中 0')
    expect(screen.queryByTestId(CONV_IDS.thread)).toBeNull()
    await expectAccessible()
  })

  it('on a phone show the list alone, and the conversation alone at its address', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 })
    server()
    open('/scholars/conversations')
    expect(await screen.findAllByTestId(CONV_IDS.row)).toHaveLength(4)
    expect(screen.queryByTestId(CONV_IDS.thread)).toBeNull()
    cleanup()
    open(conversationPath('lin'))
    expect(await screen.findByTestId(CONV_IDS.name)).toHaveTextContent('林小满')
    expect(screen.queryByTestId(CONV_IDS.list)).toBeNull()
    expect(screen.queryByText('‹')).toBeNull()
    expect(screen.queryByText('×')).toBeNull()
    await expectAccessible()
  })
})
