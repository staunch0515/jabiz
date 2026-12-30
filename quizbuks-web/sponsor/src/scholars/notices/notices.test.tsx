import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { TFunction } from 'i18next'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { i18n } from '@jabiz/client'
import { SPONSOR } from '../../messages'
import { instantOf, localOf, rate, type NoticeRow } from '../../notices/api'
import { noticesMessages } from '../../notices/messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../../qb/messageKeys'
import { noticeNumbers, noticeState } from './format'
import { scholarNoticesMessages } from './messages'
import { tipText } from '../../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

/** The prototype's "today": 2 December 2026, 14:00 (the device's time). */
const NOW = new Date(2026, 11, 2, 14, 0)
const at = (month: number, day: number, hour: number, minute = 0) => new Date(2026, month - 1, day, hour, minute)
  .toISOString()

const BASE = {
  body: {}, regions: 'JP', scheduledAt: null, sentAt: null, expiresAt: null, audienceCount: null, snapshotAt: null,
  reads: null, clicks: null, conversions: null, cancelReason: null, withdrawnAt: null, withdrawnByAdmin: false,
  withdrawReason: null, revision: 1, editedAt: at(12, 1, 9),
}

/** Board S19's four notices. */
const DRAFT = { ...BASE, broadcastId: 'b1', status: 'DRAFT', title: { zh: '滇红这一期，周四上午开始', ja: '滇紅の回、木曜の朝から' },
  body: { zh: '讲临沧的古树滇红：为什么同一棵树，春茶和秋茶颜色不一样。合格的前 100 位各得 30 学分。', ja: '臨滄の古樹滇紅の話。' },
  publicationId: 'p1', publicationName: '滇红的颜色从哪里来', scheduledAt: at(12, 5, 10), revision: 4 }
const TODAY = { ...BASE, broadcastId: 'b2', status: 'SENT', title: { zh: '今晚 8 点截止，试饮装还有 38 份' },
  publicationId: 'p2', publicationName: '一片叶子背后的山', series: '一叶一山', issueNo: 3, sentAt: at(12, 2, 9), revision: 2 }
const COUNTED = { ...BASE, broadcastId: 'b3', status: 'SENT', title: { zh: '台地茶的答案解析已经补上' },
  body: { zh: '补上了。' }, publicationId: 'p3', publicationName: '台地茶和古树茶，喝得出来吗', sentAt: at(11, 25, 10),
  audienceCount: 500, snapshotAt: at(12, 2, 4), reads: 180, clicks: 40, conversions: 22, revision: 3 }
const INVITED = { ...BASE, broadcastId: 'b4', status: 'SENT', title: { zh: '品鉴会改到周六下午' }, publicationId: 'p4',
  publicationName: '高级茶客品鉴', sentAt: at(11, 20, 10), audienceCount: 20, snapshotAt: at(12, 2, 4) }

const PUBLICATIONS = [
  { publicationId: 'p1', name: '滇红的颜色从哪里来', status: 'SCHEDULED', regions: 'JP,ASIA', audience: 'PUBLIC',
    startAt: at(12, 5, 10), endAt: at(12, 20, 20), notices: 0 },
  { publicationId: 'p4', name: '高级茶客品鉴', status: 'LIVE', regions: 'GLOBAL', audience: 'INVITED',
    startAt: at(11, 1, 10), endAt: at(12, 20, 20), notices: 1 },
]

interface Server {
  notices?: Record<string, unknown>[]
  /** The problems the saves answer with, in turn (the last repeats); 'changed' refuses as changed elsewhere. */
  saves?: (Record<string, unknown>[] | 'changed')[]
  /** The language the Sponsor writes in (`QbSponsor.language`): the notices' original. */
  language?: string
}

/** The server as the notices page sees it, for an approved Sponsor. Records what the page sent. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  const saves = options.saves ?? [[]]
  let saved = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const page = (items: unknown[]) => json(200, { items, offset: 0, limit: 100 })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: '王小禾', email: 'xiaohe@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.broadcast.write', 'qb.sponsor.me', 'qb.help.use'], emailVerified: true,
          idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED', company: '云岭茶舍',
          language: options.language ?? null } }] })
      case '/api/queries/qb.sponsor.broadcasts':
        return page(options.notices ?? [DRAFT, TODAY, COUNTED, INVITED])
      case '/api/queries/qb.sponsor.broadcast-publications':
        return page(PUBLICATIONS)
      case '/api/queries/qb.sponsor.inbox':
        return page([{ itemKind: 'BROADCAST', itemId: 'a1', type: 'SYSTEM', kind: null,
          title: { en: 'New fees' }, body: { en: 'Fees **change**.' }, markdown: true, action: null, actionId: null,
          at: '2026-10-16T00:00:00Z', expiresAt: null, readAt: null, unread: true },
        // Q22b: the Sponsor's own message, plain text, leading to the prizes page.
        { itemKind: 'MESSAGE', itemId: 'm1', type: 'SYSTEM', kind: 'REDEEM_CLAIMED',
          title: { en: 'A Learner scanned your printed code' }, body: { en: 'Someone **claims** the prize.' },
          markdown: false, action: 'REDEEM', actionId: 'r1', at: '2026-10-15T00:00:00Z', expiresAt: null,
          readAt: null, unread: true },
        // F-C2: the storage went above the free amount: to the asset library.
        { itemKind: 'MESSAGE', itemId: 'm2', type: 'SYSTEM', kind: 'USAGE_OVER_FREE',
          title: { en: 'Your storage is above the free amount' }, body: { en: 'Your files use 600.0 MB.' },
          markdown: false, action: 'ASSETS', actionId: null, at: '2026-10-14T00:00:00Z', expiresAt: null,
          readAt: null, unread: true },
        // F-C10c: a person's reply in the AI help: to its conversation, in the help's panel.
        { itemKind: 'MESSAGE', itemId: 'm3', type: 'SYSTEM', kind: 'HELP_REPLY',
          title: { en: 'Help desk reply' }, body: { en: 'The support team replied.' },
          markdown: false, action: 'HELP', actionId: 'h1', at: '2026-10-13T00:00:00Z', expiresAt: null,
          readAt: null, unread: true }])
      case '/api/processes/QB_BROADCAST_SAVE/latest': {
        const answer = saves[Math.min(saved, saves.length - 1)]
        saved += 1
        if (answer === 'changed') {
          return json(409, { title: 'Changed', status: 409, code: 'QB_BROADCAST_CHANGED',
            violations: [{ field: null, ruleCode: 'QB_BROADCAST_CHANGED', message: 'Changed elsewhere.' }] })
        }
        return json(200, { output: { broadcastId: body?.broadcastId ?? 'new1', status: 'DRAFT', revision: 10 + saved,
          sendsAt: at(12, 5, 10), expiresAt: null, problems: answer } })
      }
      case '/api/processes/QB_BROADCAST_SEND/latest':
        return json(200, { output: { broadcastId: body?.broadcastId, status: 'SCHEDULED', revision: 99,
          sentAt: null, audienceCount: null } })
      case '/api/processes/QB_BROADCAST_WITHDRAW/latest':
      case '/api/processes/QB_BROADCAST_CANCEL/latest':
        return json(200, { output: { broadcastId: body?.broadcastId, status: 'WITHDRAWN', revision: 9 } })
      case '/api/processes/QB_MESSAGE_MARK/latest':
        return json(200, { output: { changed: true } })
      default:
        if (path.startsWith('/api/datasets/')) return json(200, { items: [] })
        if (path.startsWith('/api/queries/')) return page([])
        return json(404, {})
    }
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { calls }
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
  window.localStorage.clear()
  await changeLanguage('en')
})

function open(address: string) {
  window.history.replaceState(null, '', address)
  render(<App />)
  return screen.findByTestId('notices-page')
}

/** The text as read, with the formatter's no-break spaces as plain ones. */
const text = (element: Element) => element.textContent?.replace(/[\u00a0\u202f]/g, ' ') ?? ''

const row = (values: Partial<NoticeRow>): NoticeRow => ({ ...(BASE as unknown as NoticeRow), broadcastId: 'x',
  status: 'SENT', title: {}, publicationId: null, publicationName: null, regions: [], ...values })

describe('the notices\' helpers', () => {
  it('write the numbers in the board\'s six ways', async () => {
    const t = i18n.getFixedT('zh', SPONSOR) as TFunction
    expect(noticeNumbers(row({ status: 'DRAFT' }), t, 'zh')).toEqual({ reach: '—', reads: '—', starts: '—' })
    expect(noticeNumbers(row({ snapshotAt: null }), t, 'zh'))
      .toEqual({ reach: '明天算', reads: '明天算', starts: '明天算' })
    expect(noticeNumbers(row({ snapshotAt: NOW.toISOString(), audienceCount: 500, reads: 180, conversions: 22 }), t,
      'zh')).toEqual({ reach: '500+', reads: '180（36%）', starts: '22' })
    expect(noticeNumbers(row({ snapshotAt: NOW.toISOString(), audienceCount: 20, reads: null, conversions: null }), t,
      'zh')).toEqual({ reach: '20+', reads: '少于 5', starts: '—' })
    expect(noticeNumbers(row({ snapshotAt: NOW.toISOString(), audienceCount: 60, reads: 8, conversions: null }), t,
      'zh')).toEqual({ reach: '60+', reads: '8（13%）', starts: '少于 5' })
    expect(noticeNumbers(row({ snapshotAt: NOW.toISOString(), audienceCount: null }), t, 'zh').reach).toBe('少于 10')
    expect(noticeState(row({ sentAt: at(12, 1, 18, 30) }), t, 'zh', NOW, false)).toBe('昨天 18:30 发出')
    expect(noticeState(row({ status: 'WITHDRAWN', sentAt: at(11, 3, 9) }), t, 'zh', NOW, false))
      .toBe('11月3日发出 · 已撤回')
    expect(noticeState(row({ status: 'SCHEDULED', scheduledAt: at(12, 5, 10) }), t, 'zh', NOW, false))
      .toBe('定时 12月5日\u00a010:00') // P22: a date and its time never break apart
    expect(rate(50, 200)).toBe(25)
    expect(localOf(instantOf('2026-10-20T09:30'))).toBe('2026-10-20T09:30')
  })

  it('have every text in every language', () => {
    for (const messages of [scholarNoticesMessages, noticesMessages]) {
      const english = keyPaths(messages.en)
      for (const lng of LANGUAGES) {
        expect(keyPaths(messages[lng]), lng).toEqual(english)
        expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
        expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
      }
    }
  })
})

describe('the notices, board S19', () => {
  it('lists the notices with the board\'s numbers and opens the draft beside them', async () => {
    server()
    const page = await open('/scholars/notices?notice=b1')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('学者')
    expect(tipText('page-intro-tip')).toBe('答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。')
    expect(screen.getByTestId('messages-tab-mine')).toHaveAttribute('aria-selected', 'true')
    expect(text(screen.getByTestId('messages-tab-mine'))).toBe('我发的通知')
    await waitFor(() => expect(text(screen.getByTestId('messages-tab-inbox'))).toBe('平台公告 4 条新'))
    expect(screen.getByTestId('notice-new')).toHaveTextContent('写通知')

    const table = screen.getByTestId('notices-table')
    expect(text(within(table).getAllByText(/^(通知|收到|打开|开始挑战)$/)[0])).toBe('通知')
    const rows = await within(table).findAllByTestId('notice-row')
    const lines = rows.map((r) => [
      text(r.querySelector('span > span')!), text(within(r).getByTestId('notice-state')),
      ...['notice-reached', 'notice-reads', 'notice-starts'].map((id) => text(within(r).getByTestId(id))
        .replace(/^(收到|打开|开始挑战) /, '')),
    ])
    await waitFor(() => expect(text(within(rows[3]).getByTestId('notice-state')))
      .toBe('11月20日发出 · 只发给受邀的学者'))
    expect(lines.map((line) => line.slice(2))).toEqual([['—', '—', '—'], ['明天算', '明天算', '明天算'],
      ['500+', '180（36%）', '22'], ['20+', '少于 5', '—']])
    expect(rows.map((r) => text(within(r).getByTestId('notice-state')))).toEqual(['草稿 · 定时 12月5日 10:00',
      '今天 09:00 发出', '11月25日发出', '11月20日发出 · 只发给受邀的学者'])
    expect(rows[0]).toHaveTextContent('滇红这一期，周四上午开始')
    expect(rows[0]).toHaveTextContent('滇红的颜色从哪里来')
    expect(rows[0]).toHaveAttribute('aria-current', 'true')
    // S0i (Notices): how the figures are counted is behind the ⓘ after the 「通知」 column's head.
    expect(tipText('notices-stats-hint')).toBe(
      '数字每天算一次（今天发的明天才有）。为了认不出是哪一位学者：收到的人数往下取整，少于 5 不显示，收到满 50 人才显示开始挑战。')

    const composer = screen.getByTestId('notice-composer')
    expect(within(composer).getByRole('heading', { level: 2 })).toHaveTextContent('写通知')
    expect(screen.getByTestId('notice-save-state')).toHaveTextContent('草稿 · 已自动保存')
    await waitFor(() => expect(screen.getByTestId('notice-publication'))
      .toHaveTextContent('滇红的颜色从哪里来（12月5日 10:00 开始）'))
    // S0i (Notices): the fields' hints are behind the ⓘ after their names.
    expect(tipText('notice-publication-hint', composer)).toBe('发给能看到这个发布的学者。只能选排期中和进行中的；发布结束，通知也从学者那里消失。')
    expect(within(screen.getByTestId('notice-language')).getAllByRole('radio').map(text))
      .toEqual(['中文', '日本語', 'English · 没写'])
    expect(screen.getByTestId('notice-title')).toHaveValue('滇红这一期，周四上午开始')
    expect(tipText('notice-body-hint', composer)).toBe('纯文字，至多 1000 字；不能写网址和邮箱。学者点通知下面的「看知识问答」进到这个发布。没写的语言，那些学者看到你自己的语言写的。')
    expect(within(screen.getByTestId('notice-when')).getAllByRole('radio').map(text)).toEqual(['现在发', '定时'])
    expect(within(screen.getByTestId('notice-when')).getByRole('radio', { name: '定时' }))
      .toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('notice-at')).toHaveTextContent('12月5日 10:00')
    expect(screen.getByTestId('notice-at')).toHaveAttribute('data-value', '2026-12-05T10:00')
    const preview = screen.getByTestId('notice-preview')
    expect(text(preview)).toBe('云岭茶舍 · 通知滇红这一期，周四上午开始讲临沧的古树滇红：为什么同一棵树，春茶和秋茶颜色不一样。'
      + '合格的前 100 位各得 30 学分。看知识问答学者在 App 的通知里看到的样子。到 12月5日 10:00 发出；发出后不能改，只能撤回。')
    expect(screen.getByTestId('notice-discard')).toHaveTextContent('放弃')
    expect(screen.getByTestId('notice-send')).toHaveTextContent('定时发送')
    await userEvent.click(within(screen.getByTestId('notice-when')).getByRole('radio', { name: '现在发' }))
    expect(screen.getByTestId('notice-send')).toHaveTextContent('现在发送')
    await expectAccessible()
  })

  it('saves 1.5 s after typing stops, shows the server\'s problems on sending, then sends', async () => {
    const { calls } = server({ notices: [], saves: [[{ field: 'body', code: 'QB_BROADCAST_LINK',
      message: '通知是纯文字：不能写网址和邮箱。' }], []] })
    const user = userEvent.setup()
    await open('/scholars/notices?new=1')
    expect(await screen.findByTestId('notices-empty')).toHaveTextContent('你还没有发过通知。')
    expect(screen.getByTestId('notice-save-state')).toHaveTextContent('草稿')
    await user.click(screen.getByTestId('notice-publication'))
    await user.click(await screen.findByRole('option', { name: '高级茶客品鉴（进行中） · 只发给受邀的学者' }))
    expect(screen.getByTestId('notice-invited')).toHaveTextContent('只发给受邀的学者')
    await user.type(screen.getByTestId('notice-title'), '周六见')
    await user.type(screen.getByTestId('notice-body'), '看 www.example.com')
    expect(calls('QB_BROADCAST_SAVE')).toHaveLength(0)
    await waitFor(() => expect(calls('QB_BROADCAST_SAVE')).toHaveLength(1), { timeout: 3000 })
    // The invited publication's card regions go along; no region is chosen on the page.
    expect(calls('QB_BROADCAST_SAVE')[0]).toEqual({ broadcastId: null, baseRevision: null, title: { zh: '周六见' },
      body: { zh: '看 www.example.com' }, publicationId: 'p4', regions: ['GLOBAL'], scheduledAt: null })
    await waitFor(() => expect(screen.getByTestId('notice-save-state')).toHaveTextContent('草稿 · 已自动保存'))
    expect(screen.getByTestId('notice-preview')).toHaveTextContent('看 www.example.com')
    // 日本語 and English are still unwritten.
    expect(within(screen.getByTestId('notice-language')).getAllByRole('radio').map(text))
      .toEqual(['中文', '日本語 · 没写', 'English · 没写'])

    await user.click(screen.getByTestId('notice-send'))
    expect(await screen.findByTestId('notice-problems')).toHaveTextContent('不能写网址和邮箱')
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await user.clear(screen.getByTestId('notice-body'))
    await user.type(screen.getByTestId('notice-body'), '周六下午')
    await user.click(screen.getByTestId('notice-send'))
    await waitFor(() => expect(calls('QB_BROADCAST_SAVE')).toHaveLength(2))
    expect(calls('QB_BROADCAST_SAVE')[1]).toMatchObject({ broadcastId: 'new1', baseRevision: 11 })
    await user.click(await screen.findByRole('button', { name: '确认' }))
    await waitFor(() => expect(calls('QB_BROADCAST_SEND')).toEqual([{ broadcastId: 'new1', baseRevision: 12 }]))
  })

  it('stops saving when the notice was changed elsewhere', async () => {
    const { calls } = server({ saves: ['changed'] })
    const user = userEvent.setup()
    await open('/scholars/notices?notice=b1')
    await user.type(await screen.findByTestId('notice-title'), '！')
    expect(await screen.findByTestId('notice-error', {}, { timeout: 3000 }))
      .toHaveTextContent('它在别处改过了。重新载入后再继续。')
    expect(calls('QB_BROADCAST_SAVE')[0]).toMatchObject({ broadcastId: 'b1', baseRevision: 4,
      title: { zh: '滇红这一期，周四上午开始！', ja: '滇紅の回、木曜の朝から' }, scheduledAt: at(12, 5, 10) })
    expect(screen.getByTestId('notice-save-state')).toHaveTextContent('草稿 · 没保存上')
    expect(screen.getByTestId('notice-send')).toBeDisabled()
  })

  it('opens a sent notice read only and withdraws it after asking', async () => {
    const { calls } = server()
    const user = userEvent.setup()
    await open('/scholars/notices?notice=b3')
    const composer = await screen.findByTestId('notice-composer')
    expect(within(composer).getByRole('heading', { level: 2 })).toHaveTextContent('通知')
    expect(screen.getByTestId('notice-save-state')).toHaveTextContent('11月25日发出')
    expect(screen.queryByTestId('notice-title')).toBeNull()
    expect(screen.getByTestId('notice-preview')).toHaveTextContent('台地茶的答案解析已经补上补上了。')
    await user.click(screen.getByTestId('notice-withdraw'))
    await user.click(await screen.findByRole('button', { name: '确认' }))
    await waitFor(() => expect(calls('QB_BROADCAST_WITHDRAW')).toEqual([{ broadcastId: 'b3', baseRevision: 3 }]))
  })

  it('previews an unwritten language in the Sponsor\'s own, as Learners see it (2026-12-16)', async () => {
    const written = { ...COUNTED, broadcastId: 'b5', title: { en: 'Answers added', ja: '解説を追加しました' },
      body: { en: 'Done.', ja: '追加しました。' } }
    server({ notices: [written], language: 'ja' })
    const user = userEvent.setup()
    await open('/scholars/notices?notice=b5')
    await screen.findByTestId('notice-composer')
    await user.click(within(screen.getByTestId('notice-language')).getByText(/^中文/))
    // Not the first written by code (English): the author's original.
    await waitFor(() => expect(screen.getByTestId('notice-preview')).toHaveTextContent('解説を追加しました追加しました。'))
  })

  it('opens the row clicked', async () => {
    server()
    const user = userEvent.setup()
    await open('/scholars/notices')
    const rows = await screen.findAllByTestId('notice-row')
    await user.click(rows[1])
    expect(window.location.search).toBe('?notice=b2')
    await waitFor(() => expect(screen.getByTestId('notice-save-state')).toHaveTextContent('今天 09:00 发出'))
  })
})

describe('the platform\'s announcements', () => {
  beforeEach(async () => {
    await changeLanguage('en')
  })

  it('shows QuizBuks\'s announcements to Sponsors, read when opened', async () => {
    const { calls } = server()
    const user = userEvent.setup()
    await open('/scholars/notices')
    await user.click(screen.getByTestId('messages-tab-inbox'))
    expect(screen.getByTestId('messages-tab-inbox')).toHaveAttribute('aria-selected', 'true')
    const items = await screen.findAllByTestId('announcement')
    const item = items[0]
    expect(item).toHaveAttribute('data-unread', 'true')
    await user.click(within(item).getByTestId('announcement-open'))
    expect(within(item).getByTestId('markdown-view')).toContainHTML('<strong>change</strong>')
    await waitFor(() => expect(calls('QB_MESSAGE_MARK')).toEqual([{ kind: 'BROADCAST', id: 'a1', action: 'READ' }]))
    // The Sponsor's own message (Q22b): plain text (no Markdown), a link to the page it concerns, read as a message.
    const message = items[1]
    expect(message).toHaveAttribute('data-kind', 'MESSAGE')
    await user.click(within(message).getByTestId('announcement-open'))
    expect(within(message).queryByTestId('markdown-view')).toBeNull()
    expect(message).toHaveTextContent('Someone **claims** the prize.')
    expect(within(message).getByTestId('announcement-action')).toHaveAttribute('href', '/scholars/prizes')
    await waitFor(() => expect(calls('QB_MESSAGE_MARK')).toContainEqual({ kind: 'MESSAGE', id: 'm1', action: 'READ' }))
    // F-C2: the usage notice leads to the asset library.
    const usage = items[2]
    await user.click(within(usage).getByTestId('announcement-open'))
    expect(within(usage).getByTestId('announcement-action')).toHaveAttribute('href', '/company/library')
    expect(within(usage).getByTestId('announcement-action')).toHaveTextContent('Open the asset library')
    // F-C10c: a person's reply in the AI help opens the help's panel on its conversation.
    const reply = items[3]
    await user.click(within(reply).getByTestId('announcement-open'))
    expect(within(reply).queryByTestId('announcement-action')).toBeNull()
    await user.click(within(reply).getByTestId('announcement-help'))
    const panel = await screen.findByTestId('help-panel')
    expect(within(panel).getByTestId('help-ai')).toHaveAttribute('data-thread', 'h1')
  })

  it('are the page "Platform messages" too', async () => {
    server()
    window.history.replaceState(null, '', '/company/inbox')
    render(<App />)
    expect(await screen.findByTestId('inbox-page')).toBeInTheDocument()
    expect(await screen.findAllByTestId('announcement')).toHaveLength(4)
  })
})
