import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { SPONSOR } from '../../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../../qb/messageKeys'
import { dayIn, quotaZone, sendsPerDay } from './quota'
import { invitationsMessages } from './messages'
import { eventually, tipText } from '../../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

/** The boards' "today": 2 December 2026, 14:00 (the device's time). */
const NOW = new Date(2026, 11, 2, 14, 0)
const at = (month: number, day: number, hour = 10) => new Date(2026, month - 1, day, hour, 0).toISOString()

/** Board S19b's two publications: the live one first, then a draft. */
const PREMIUM = { publicationId: 'p1', name: '高级茶客品鉴', status: 'LIVE', startAt: at(11, 20), endAt: at(12, 11, 20),
  rewardMethod: 'OFFLINE_REDEEM', prizeName: '礼盒', prize: '凭邀请邮件到店领取一份礼盒。', winners: 4, maxWinners: 20, listed: 24, answered: 6, passed: 4, rank: 1 }
const DIANHONG = { publicationId: 'p2', name: '茶会招待：滇红品饮', status: 'DRAFT', startAt: null, endAt: null,
  rewardMethod: 'OFFLINE_REDEEM', winners: 0, maxWinners: null, listed: 12, answered: 0, passed: 0, rank: 3 }

const row = (invitationId: string, email: string, status: string, more: Record<string, unknown> = {}) => ({
  invitationId, email, status, addedAt: at(11, 20), sentCount: 0, lastSentAt: null, startedAt: null, answeredAt: null,
  score: null, reward: null, passed: null, prizeTaken: false, bouncedAt: null, bounceReason: null, ...more })

/** Board S19b's rows (the board's dates; "今天" is NOW's day). */
const ROWS = [
  row('i1', 'kimura@example.jp', 'ADDED', { addedAt: at(12, 2, 9) }),
  row('i2', 'hana.t@example.com', 'ADDED', { addedAt: at(12, 2, 9) }),
  row('i3', 'ryo.s@example.jp', 'ADDED', { addedAt: at(11, 30) }),
  row('i4', 'sato.k@example.jp', 'ANSWERED', { sentCount: 1, lastSentAt: at(11, 20), startedAt: at(11, 21),
    answeredAt: at(11, 21), score: 5, passed: true, prizeTaken: true }),
  row('i5', 'mei.l@example.com', 'STARTED', { sentCount: 1, lastSentAt: at(11, 20), startedAt: at(11, 28) }),
  row('i6', 't.ono@example.jp', 'SENT', { sentCount: 1, lastSentAt: at(11, 20) }),
  row('i7', 'old.addr@example.jp', 'BOUNCED', { sentCount: 1, lastSentAt: at(11, 20), bouncedAt: at(11, 20),
    bounceReason: 'MAILBOX_UNKNOWN' }),
]

const SUMMARY = { publicationId: 'p1', total: 24, added: 3, queued: 0, sent: 13, started: 2, answered: 6, passed: 4,
  bounced: 1 }

const SERVER = { host: 'smtp.example.jp', port: 587, tls: 'STARTTLS', username: 'info', fromAddress: 'info@yunling-tea.jp',
  fromName: '云岭茶舍', verifiedAt: at(11, 1), testedAt: at(11, 1), lastError: null }

interface Options {
  publications?: Record<string, unknown>[]
  rows?: Record<string, unknown>[]
  mailServer?: Record<string, unknown> | null
  sentToday?: number
  processes?: Record<string, { status: number; body: unknown }>
}

/** The server of an approved Sponsor with board S19b's lists; what is not named answers with nothing. */
function server({ publications = [PREMIUM, DIANHONG], rows = ROWS, mailServer = SERVER, sentToday = 20,
  processes = {} }: Options = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const params = (body?.params ?? {}) as Record<string, unknown>
    const page = (items: unknown[]) => json(200, { items, offset: 0, limit: items.length, total: items.length })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: '王小禾', email: 'xiaohe@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write', 'qb.sponsor.me'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED', company: '云岭茶舍' } }] })
      case '/api/queries/qb.sponsor.invited-publications':
        return page(publications)
      case '/api/queries/qb.sponsor.invitation-summary':
        return page([SUMMARY])
      case '/api/queries/qb.sponsor.invitation-quota':
        return page([{ day: params.day, sent: sentToday }])
      case '/api/queries/qb.sponsor.mail-server':
        return page(mailServer ? [mailServer] : [])
      case '/api/queries/qb.sponsor.invitations': {
        const group = params.group as string | undefined
        const inGroup = (status: string) => !group || (group === 'UNSENT' ? ['ADDED', 'QUEUED'].includes(status)
          : group === 'STARTED' ? ['STARTED', 'ANSWERED'].includes(status) : status === group)
        const matching = rows.filter((r) => inGroup(String(r.status))
          && (!params.q || String(r.email).includes(String(params.q))))
        // As the server pages: the page's rows, and the total of the rows the filter and the search match.
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? matching.length)
        return json(200, { items: matching.slice(offset, offset + limit), offset, limit, total: matching.length })
      }
      default: {
        const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)?.[1]
        if (process && processes[process]) return json(processes[process].status, processes[process].body)
        if (path.startsWith('/api/datasets/')) return json(200, { items: [] })
        if (path.startsWith('/api/queries/')) return page([])
        return json(404, {})
      }
    }
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  const queries = (id: string) => posted.filter((p) => p.path === `/api/queries/${id}`)
    .map((p) => (p.body?.params ?? {}) as Record<string, unknown>)
  return { calls, queries }
}

function setMeta(name: string, content: string) {
  const meta = document.createElement('meta')
  meta.name = name
  meta.content = content
  document.head.append(meta)
}

/** The text as read, with the formatter's no-break spaces as plain ones. */
const text = (element: Element) => element.textContent?.replace(/[\u00a0\u202f]/g, ' ')

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  session.clear()
  session.store('access', 'refresh')
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  cleanup()
  document.head.querySelectorAll('meta[name="invitation-sends-per-day"], meta[name="fiscal-zone"]').forEach((meta) => meta.remove())
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  window.history.replaceState(null, '', '/')
  await changeLanguage('en')
})

async function open(path = '/scholars/invitations') {
  window.history.replaceState(null, '', path)
  render(<App />)
  return screen.findByTestId('invitations-page')
}

describe('the invitation lists (Q119e, board S19b)', () => {
  it('have every text in every language', () => {
    const english = keyPaths(invitationsMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(invitationsMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })

  it('read the quota\'s allowance and zone from the index page, nothing from its placeholders', () => {
    expect(sendsPerDay()).toBeNull()
    expect(quotaZone()).toBeNull()
    setMeta('invitation-sends-per-day', '{{jabiz:invitation-sends-per-day}}')
    setMeta('fiscal-zone', '{{jabiz:fiscal-zone}}')
    expect(sendsPerDay()).toBeNull()
    expect(quotaZone()).toBeNull()
    document.head.querySelectorAll('meta[name="invitation-sends-per-day"], meta[name="fiscal-zone"]').forEach((meta) => meta.remove())
    setMeta('invitation-sends-per-day', '200')
    setMeta('fiscal-zone', 'Asia/Tokyo')
    expect(sendsPerDay()).toBe(200)
    expect(quotaZone()).toBe('Asia/Tokyo')
    // 23:30 UTC on 1 December is already 2 December in Tokyo.
    expect(dayIn(new Date(Date.UTC(2026, 11, 1, 23, 30)), 'Asia/Tokyo')).toBe('2026-12-02')
    expect(dayIn(new Date(Date.UTC(2026, 11, 1, 23, 30)), 'UTC')).toBe('2026-12-01')
  })

  it('show the board\'s texts in its order: the publications, the head, the totals, adding, the list', async () => {
    await changeLanguage('zh')
    setMeta('invitation-sends-per-day', '200')
    setMeta('fiscal-zone', 'Asia/Tokyo')
    const { queries } = server()
    const page = await open()
    // The head of the area, its tabs from the frame.
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('学者')
    expect(tipText('page-intro-tip')).toBe('答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。')

    const left = within(page).getByRole('navigation', { name: '只给受邀的人的发布' })
    // S0i (Invites): the page's sentence is behind the ⓘ after the current tab, not above the list.
    expect(left).not.toHaveTextContent('就在这里管它的名单')
    expect(tipText('page-tab-tip')).toBe('发布的「谁能看、谁能答」选了「只给我邀请的人」，就在这里管它的名单。')
    const pubs = await within(left).findAllByTestId('invited-pub')
    expect(pubs.map(text)).toEqual(['高级茶客品鉴进行中 · 名单 24 人 · 4 人合格', '茶会招待：滇红品饮草稿 · 名单 12 人 · 开始后才能发'])
    // Without a choice the first one shows (a wide screen).
    expect(pubs[0]).toHaveAttribute('aria-current', 'page')
    expect(pubs[1]).toHaveAttribute('href', '/scholars/invitations?publication=p2')

    expect(within(page).getByRole('heading', { level: 2 })).toHaveTextContent('高级茶客品鉴')
    expect(text(within(page).getByTestId('invite-head-line'))).toBe('进行中 · 到 12月11日 · 礼盒还剩 16 份')
    expect(within(page).getByTestId('invite-open')).toHaveTextContent('打开发布')
    expect(within(page).getByTestId('invite-open')).toHaveAttribute('href', '/publications/p1')

    await waitFor(() => expect(text(within(page).getByTestId('invite-sum-answered'))).toBe('答完6 · 合格 4'))
    expect(['listed', 'unsent', 'sent', 'started'].map((key) => text(within(page).getByTestId(`invite-sum-${key}`))))
      .toEqual(['名单里24', '还没发3', '已发出21', '开始挑战8'])

    const add = within(page).getByTestId('invite-add')
    expect(within(add).getByRole('heading', { level: 3 })).toHaveTextContent('加人')
    expect(within(add).getByRole('textbox', { name: '邮箱，一行一个' }))
      .toHaveAttribute('placeholder', '邮箱，一行一个；也可以从 Excel 整列粘贴')
    // aced: 「今天还能发 N 封」 stays on the right of the heading's row; only the explanation is behind the ⓘ.
    await waitFor(() => expect(within(add).getByTestId('invite-add-left')).toHaveTextContent(/^今天还能发 180 封$/))
    expect(tipText('invite-add-note', add)).toBe(
      '加进来的先不发。点「发送邀请」时，从 info@yunling-tea.jp 给还没发过的每个人寄一封带自己链接的邮件。')
    expect(queries('qb.sponsor.invitation-quota')).toEqual([{ day: '2026-12-02' }])
    await userEvent.type(within(add).getByTestId('invite-add-addresses'), 'kimura@example.jp\nhana.t@example.com')
    expect(within(add).getByTestId('invite-add-submit')).toHaveTextContent('加入名单 · 2')
    expect(within(add).getByTestId('invite-send')).toHaveTextContent('发送邀请 · 3 封')
    expect(within(add).getByTestId('invite-send')).toBeEnabled()

    const list = within(page).getByRole('region', { name: '名单' })
    expect(['all', 'unsent', 'sent', 'started', 'bounced'].map((key) => text(within(list).getByTestId(`invite-filter-${key}`))))
      .toEqual(['全部 24', '还没发 3', '发了没动 13', '开始了 8', '退回 1'])
    expect(within(list).getByTestId('invite-filter-all')).toHaveAttribute('aria-pressed', 'true')
    expect(within(list).getByRole('searchbox', { name: '找邮箱' })).toBeInTheDocument()
    const rows = await within(list).findAllByTestId('invite-row')
    expect(rows.map((r) => [r.getAttribute('data-status'), text(r)])).toEqual([
      ['ADDED', 'kimura@example.jp还没发今天加的删掉'],
      ['ADDED', 'hana.t@example.com还没发今天加的删掉'],
      ['ADDED', 'ryo.s@example.jp还没发11月30日加的删掉'],
      ['ANSWERED', 'sato.k@example.jp答完 · 合格11月21日 · 礼盒已领'],
      ['STARTED', 'mei.l@example.com开始了11月28日开始'],
      ['SENT', 't.ono@example.jp发了，还没开始11月20日发出再发'],
      ['BOUNCED', 'old.addr@example.jp邮件退回11月20日 · 地址不存在删掉'],
    ])
    // S0i (Invites): the list's note is behind the ⓘ after the filters.
    expect(list).not.toHaveTextContent('还没开始挑战的可以删掉')
    expect(tipText('invite-list-note', list)).toBe('还没开始挑战的可以删掉；开始了的留着，好对上答题记录。邮件退回的写在这里，换个地址再加。')
    await expectAccessible()
    document.documentElement.classList.add('dark')
    try {
      await expectAccessible()
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })

  it('add addresses, send, remove and resend, showing the server\'s refusals', async () => {
    const { calls } = server({ processes: {
      QB_INVITATION_ADD: { status: 200, body: { output: { publicationId: 'p1', added: 2, skipped: 0, total: 26 } } },
      QB_INVITATION_SEND: { status: 200, body: { output: { publicationId: 'p1', queued: 3, remainingToday: 177 } } },
      QB_INVITATION_REMOVE: { status: 200, body: { output: { invitationId: 'i1' } } },
      QB_INVITATION_RESEND: { status: 422, body: { title: 'Rejected', detail: 'Wait until 21 Nov 10:00.', violations: [
        { field: 'invitationId', ruleCode: 'QB_INVITATION_RESEND_TOO_SOON', message: 'Wait until 21 Nov 10:00.' }] } },
    } })
    const page = await open('/scholars/invitations?publication=p1')
    const add = await within(page).findByTestId('invite-add')
    await userEvent.type(within(add).getByTestId('invite-add-addresses'), 'Dan@example.com, eve@example.com')
    await userEvent.click(within(add).getByTestId('invite-add-submit'))
    await waitFor(() => expect(calls('QB_INVITATION_ADD')).toEqual([{ publicationId: 'p1',
      emails: ['Dan@example.com', 'eve@example.com'] }]))
    await waitFor(() => expect(within(add).getByTestId('invite-add-addresses')).toHaveValue(''))
    await waitFor(() => expect(within(add).getByTestId('invite-send')).toBeEnabled())
    await userEvent.click(within(add).getByTestId('invite-send'))
    await waitFor(() => expect(calls('QB_INVITATION_SEND')).toEqual([{ publicationId: 'p1' }]))

    const rows = await within(page).findAllByTestId('invite-row')
    await userEvent.click(within(rows[0]).getByTestId('invite-remove'))
    await waitFor(() => expect(calls('QB_INVITATION_REMOVE')).toEqual([{ invitationId: 'i1' }]))
    // Started and answered rows stay; a sent one is resent; a bounced one can go.
    expect(rows.map((r) => [within(r).queryByTestId('invite-remove') !== null, within(r).queryByTestId('invite-resend') !== null]))
      .toEqual([[true, false], [true, false], [true, false], [false, false], [false, false], [false, true], [true, false]])
    const resend = within(rows[5]).getByTestId('invite-resend')
    expect(resend).toBeEnabled()
    await userEvent.click(resend)
    await waitFor(() => expect(calls('QB_INVITATION_RESEND')).toEqual([{ invitationId: 'i6' }]))
    expect(await screen.findByText('Wait until 21 Nov 10:00.')).toBeInTheDocument()
  })

  it('show a refused address where it was typed', async () => {
    server({ processes: { QB_INVITATION_ADD: { status: 400, body: { title: 'Invalid', detail: 'not-an-address is not an e-mail address',
      violations: [{ field: 'emails', ruleCode: 'QB_INVITATION_EMAIL', message: 'not-an-address is not an e-mail address' }] } } } })
    const page = await open('/scholars/invitations?publication=p1')
    await userEvent.type(await within(page).findByTestId('invite-add-addresses'), 'not-an-address')
    await userEvent.click(within(page).getByTestId('invite-add-submit'))
    expect(await within(page).findByRole('alert')).toHaveTextContent('not-an-address')
  })

  it('wait to resend 24 hours after the last mail and stop after three', async () => {
    server({ rows: [
      row('a', 'soon@example.jp', 'SENT', { sentCount: 1, lastSentAt: at(12, 2, 9) }),
      row('b', 'thrice@example.jp', 'SENT', { sentCount: 3, lastSentAt: at(11, 20) }),
      row('c', 'ok@example.jp', 'SENT', { sentCount: 2, lastSentAt: at(11, 30) }),
    ] })
    const page = await open('/scholars/invitations?publication=p1')
    const rows = await within(page).findAllByTestId('invite-row')
    expect(rows.map((r) => within(r).getByTestId('invite-resend').hasAttribute('disabled'))).toEqual([true, true, false])
    expect(within(rows[0]).getByTestId('invite-resend')).toHaveAttribute('title', 'Less than 24 hours since the last mail')
    expect(within(rows[1]).getByTestId('invite-resend')).toHaveAttribute('title', 'Already sent 3 times')
  })

  it('say why a mail bounced, from the platform\'s reason, in each language (Q119e-2)', async () => {
    const bounced = (id: string, reason: string) => row(id, `${id}@example.jp`, 'BOUNCED', { sentCount: 1,
      lastSentAt: at(11, 20), bouncedAt: at(11, 20), bounceReason: reason })
    const rows = [bounced('b1', 'MAILBOX_UNKNOWN'), bounced('b2', 'MAILBOX_UNAVAILABLE'), bounced('b3', 'DOMAIN_UNKNOWN'),
      bounced('b4', 'POLICY'), bounced('b5', 'OTHER'), bounced('b6', 'SOMETHING_NEW')]
    const expected: Record<string, string[]> = {
      zh: ['地址不存在', '邮箱收不了信', '域名不存在', '对方拒收', '无法投递', '无法投递'],
      en: ['The address does not exist', "The mailbox can't take mail", 'The domain does not exist',
        'Refused by the receiving server', 'Could not be delivered', 'Could not be delivered'],
      ja: ['アドレスが存在しません', 'メールボックスが受信できません', 'ドメインが存在しません', '受信側が拒否', '配信できません',
        '配信できません'],
    }
    for (const language of ['zh', 'en', 'ja'] as const) {
      await changeLanguage(language)
      server({ rows })
      const page = await open('/scholars/invitations?publication=p1')
      const shown = await within(page).findAllByTestId('invite-row')
      expect(shown.map((r) => expected[language].some((words) => r.textContent?.includes(` · ${words}`))))
        .toEqual(rows.map(() => true))
      shown.forEach((r, i) => expect(r).toHaveTextContent(` · ${expected[language][i]}`))
      expect(within(page).queryByText(/MAILBOX_|SOMETHING_NEW/)).toBeNull()
      // As the board draws a bounced row: no 再发, only 删掉.
      expect(within(shown[0]).queryByTestId('invite-resend')).toBeNull()
      cleanup()
    }
  })

  it('count 再显示 within the filter and the search, and leave it out when nothing is left', async () => {
    const many = (prefix: string, status: string, count: number, more: Record<string, unknown> = {}) =>
      Array.from({ length: count }, (_, i) => row(`${prefix}${i}`, `${prefix}${i}@example.jp`, status, more))
    // Board S19b's list (24): 3 not sent, 12 sent, 8 started or answered, 1 bounced.
    const board = [...many('a', 'ADDED', 3), ...many('s', 'SENT', 12, { sentCount: 1, lastSentAt: at(11, 20) }),
      ...many('t', 'STARTED', 2, { sentCount: 1, lastSentAt: at(11, 20), startedAt: at(11, 21) }),
      ...many('n', 'ANSWERED', 6, { sentCount: 1, lastSentAt: at(11, 20), startedAt: at(11, 21), answeredAt: at(11, 21),
        score: 5, passed: true }),
      ...many('b', 'BOUNCED', 1, { sentCount: 1, lastSentAt: at(11, 20), bouncedAt: at(11, 20),
        bounceReason: 'MAILBOX_UNKNOWN' })]
    server({ rows: board })
    const page = await open('/scholars/invitations?publication=p1')
    await waitFor(() => expect(within(page).getAllByTestId('invite-row')).toHaveLength(24))
    for (const [key, shown] of [['unsent', 3], ['sent', 12], ['started', 8], ['bounced', 1], ['all', 24]] as const) {
      await userEvent.click(within(page).getByTestId(`invite-filter-${key}`))
      await waitFor(() => expect(within(page).getAllByTestId('invite-row')).toHaveLength(shown))
      expect(within(page).queryByRole('button', { name: /^Show \d+ more$/ })).toBeNull()
    }
    await userEvent.type(within(page).getByTestId('invite-search'), 's1')
    await waitFor(() => expect(within(page).getAllByTestId('invite-row')).toHaveLength(3))
    expect(within(page).queryByRole('button', { name: /^Show \d+ more$/ })).toBeNull()
    cleanup()

    // A long list: a page of 100, then only what the filter has left.
    server({ rows: [...many('s', 'SENT', 130, { sentCount: 1, lastSentAt: at(11, 20) }), ...board.slice(0, 3)] })
    const long = await open('/scholars/invitations?publication=p1')
    await waitFor(() => expect(within(long).getAllByTestId('invite-row')).toHaveLength(100))
    expect(within(long).getByRole('button', { name: 'Show 33 more' })).toBeInTheDocument()
    await userEvent.click(within(long).getByTestId('invite-filter-sent'))
    await waitFor(() => expect(within(long).getByRole('button', { name: 'Show 30 more' })).toBeInTheDocument())
    await userEvent.click(within(long).getByRole('button', { name: 'Show 30 more' }))
    await waitFor(() => expect(within(long).getAllByTestId('invite-row')).toHaveLength(130))
    expect(within(long).queryByRole('button', { name: /^Show \d+ more$/ })).toBeNull()
    await userEvent.click(within(long).getByTestId('invite-filter-unsent'))
    await waitFor(() => expect(within(long).getAllByTestId('invite-row')).toHaveLength(3))
    expect(within(long).queryByRole('button', { name: /^Show \d+ more$/ })).toBeNull()
  })

  it('filter by group and find an address', async () => {
    const { queries } = server()
    const page = await open('/scholars/invitations?publication=p1')
    await within(page).findAllByTestId('invite-row')
    await userEvent.click(within(page).getByTestId('invite-filter-bounced'))
    await waitFor(() => expect(within(page).getAllByTestId('invite-row').map((r) => r.getAttribute('data-status')))
      .toEqual(['BOUNCED']))
    expect(within(page).getByTestId('invite-filter-bounced')).toHaveAttribute('aria-pressed', 'true')
    expect(queries('qb.sponsor.invitations').at(-1)).toEqual({ publicationId: 'p1', group: 'BOUNCED' })
    await userEvent.click(within(page).getByTestId('invite-filter-all'))
    await userEvent.type(within(page).getByTestId('invite-search'), 'mei')
    await waitFor(() => expect(queries('qb.sponsor.invitations').at(-1)).toEqual({ publicationId: 'p1', q: 'mei' }))
    await waitFor(() => expect(within(page).getAllByTestId('invite-row')).toHaveLength(1))
  })

  it('leave the quota out without the index values, and hold sending without a verified mail server', async () => {
    const { queries } = server({ mailServer: null })
    const page = await open('/scholars/invitations?publication=p1')
    await eventually(() => expect(tipText('invite-add-note')).toContain(
      'Once your mail server is set up, "Send invitations" mails everyone not written to before'))
    expect(within(page).getByTestId('invite-send')).toBeDisabled()
    expect(queries('qb.sponsor.invitation-quota')).toEqual([])
    cleanup()
    vi.restoreAllMocks()
    server()
    const again = await open('/scholars/invitations?publication=p1')
    await eventually(() => expect(tipText('invite-add-note', again)).toContain(
      '"Send invitations" mails everyone not written to before, from info@yunling-tea.jp, each with their own link.'))
    expect(tipText('invite-add-note', again)).not.toContain('today')
  })

  it('cannot send a draft\'s list', async () => {
    server()
    const page = await open('/scholars/invitations?publication=p2')
    expect(await within(page).findByRole('heading', { level: 2 })).toHaveTextContent('茶会招待：滇红品饮')
    await waitFor(() => expect(within(page).getByTestId('invite-send')).toHaveTextContent('Send invitations · 3'))
    expect(within(page).getByTestId('invite-send')).toBeDisabled()
  })

  it('without an invited-only publication, say why and lead to one', async () => {
    await changeLanguage('zh')
    server({ publications: [] })
    const page = await open()
    const empty = await within(page).findByTestId('invited-pubs-empty')
    expect(within(empty).getByTestId('invited-pubs-new')).toHaveTextContent('去发布里选「只给我邀请的人」')
    expect(within(empty).getByTestId('invited-pubs-new')).toHaveAttribute('href', '/publications/new')
    expect(within(page).queryByTestId('invite-add')).toBeNull()
    await expectAccessible()
  })

  it('on a phone, show the publications or one publication, each in one column', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 })
    server()
    const page = await open()
    expect(await within(page).findAllByTestId('invited-pub')).toHaveLength(2)
    expect(within(page).queryByTestId('invite-add')).toBeNull()
    cleanup()
    const one = await open('/scholars/invitations?publication=p1')
    expect(await within(one).findByTestId('invite-add')).toBeInTheDocument()
    expect(within(one).queryByTestId('invited-pub')).toBeNull()
  })
})

