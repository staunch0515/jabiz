import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { MailServerPage } from './MailServerPage'
import { s34s35Messages } from './s34s35Messages'
import { initialOf, StaffPage } from './StaffPage'
import { tipItems, tipText } from '../test/infoTips'

// Boards S34 (店员) and S35 (邮件服务器), Q119g: the texts, their order and states as drawn.

type Answer = { status: number; body: unknown }
interface Server {
  staff?: Record<string, unknown>[] | Answer
  mailServer?: Record<string, unknown> | null
  company?: string
  processes?: Record<string, Answer[]>
  /** The Sponsor's publications, edited last first (S35's preview takes the first invite-only one). */
  publications?: Record<string, unknown>[]
}

/** 2026-12-02 14:00 in Tokyo, the prototype's "today". */
const NOW = new Date('2026-12-02T05:00:00Z')

const TANAKA = { userId: 'u-tanaka', displayName: '田中', addedAt: '2026-11-14T12:00:00Z', monthCount: 1,
  lastRedeemedAt: new Date(NOW.getTime() - 60 * 60_000).toISOString(), month: 12 }
const SATO = { userId: 'u-sato', displayName: '佐藤', addedAt: '2026-11-20T12:00:00Z', monthCount: 0,
  lastRedeemedAt: null, month: 12 }
const VERIFIED = { host: 'smtp.example.com', port: 587, tls: 'STARTTLS', username: 'shop',
  fromAddress: 'shop@example.com', fromName: 'The Shop', verifiedAt: '2026-11-14T12:00:00Z',
  testedAt: '2026-11-14T12:00:00Z', lastError: null }

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serve(options: Server) {
  const calls: { name: string; input: unknown }[] = []
  const queried: { path: string; body: unknown }[] = []
  const queues = Object.fromEntries(Object.entries(options.processes ?? {}).map(([k, v]) => [k, [...v]]))
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input
      : new Request(new URL(String(input), window.location.origin), { method: init?.method, body: init?.body })
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = await request.clone().json().catch(() => null)
    const process = /^\/api\/processes\/([A-Z_]+)\//.exec(path)?.[1]
    if (process) {
      calls.push({ name: process, input: (body as { input?: unknown } | null)?.input ?? body })
      const answer = queues[process]?.shift() ?? { status: 200, body: { output: {} } }
      return json(answer.status, answer.body)
    }
    queried.push({ path, body })
    if (path === '/api/queries/qb.sponsor.staff') {
      const staff = options.staff ?? []
      if (!Array.isArray(staff)) return json(staff.status, staff.body)
      return json(200, { items: staff, offset: 0, limit: 100 })
    }
    if (path === '/api/queries/qb.sponsor.publications') {
      return json(200, { items: options.publications ?? [], offset: 0, limit: 50, total: 0 })
    }
    const entity = /^\/api\/datasets\/[^/]+\/entities\/(.+)$/.exec(path)?.[1]
    if (entity) {
      const row = (options.publications ?? []).find((p) => p.publicationId === entity)
      return row ? json(200, { id: entity, version: 1, attributes: row }) : json(404, {})
    }
    if (path === '/api/queries/qb.sponsor.mail-server') {
      return json(200, { items: options.mailServer ? [options.mailServer] : [], offset: 0, limit: 1 })
    }
    if (path.startsWith('/api/datasets/') && path.endsWith('/query')) {
      return json(200, { items: options.company ? [{ attributes: { company: options.company,
        reviewStatus: 'APPROVED' } }] : [] })
    }
    return json(404, {})
  })
  return { calls, queried }
}

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>)
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  await i18next.changeLanguage('zh')
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.documentElement.classList.remove('dark')
})

describe('the staff page (S34)', () => {
  it('lists the staff with this month and the last handover, as drawn', async () => {
    const { queried } = serve({ staff: [TANAKA, SATO] })
    const { container } = wrap(<StaffPage />)
    expect(await screen.findByTestId('staff-count')).toHaveTextContent('2 位店员')
    expect(tipText('staff-can')).toContain('在柜台用自己的手机替你交付奖品')
    const rows = screen.getAllByTestId('staff-row')
    expect(rows.map((row) => within(row).getByTestId('staff-name').textContent)).toEqual(['田中', '佐藤'])
    expect(within(rows[0]).getByTestId('staff-added')).toHaveTextContent('11月14日添加')
    expect(within(rows[0]).getByTestId('staff-month')).toHaveTextContent('12 月交付 1 件')
    expect(within(rows[0]).getByTestId('staff-last').textContent).toMatch(/^最近：今天 \d{2}:\d{2}$/)
    expect(within(rows[1]).getByTestId('staff-month')).toHaveTextContent('12 月还没有')
    // B-5 S34-1: one who has not handed anything over still has the second line.
    expect(within(rows[1]).getByTestId('staff-last')).toHaveTextContent('最近：还没交付过')
    expect(within(rows[0]).getByTestId('staff-history')).toHaveTextContent('看交付记录')
    expect(within(rows[0]).getByTestId('staff-history').getAttribute('href')).toBe('/scholars/prizes/done?handledBy=u-tanaka')
    // Decision 2 (aced): the 「店员能做的」 card is gone; its words are behind the ⓘ after the count.
    expect(screen.queryByText('店员能做的')).toBeNull()
    expect(tipText('staff-can')).toContain('店员能做的')
    expect(tipText('staff-can')).toContain('在 App 里扫学者的领奖码、确认交付。')
    // The month is the server's now.
    expect(queried.find((q) => q.path === '/api/queries/qb.sponsor.staff')?.body)
      .toMatchObject({ params: { at: '2026-12-02T05:00:00.000Z' } })
    // The right column: the three steps, the ID, the note.
    const add = screen.getByTestId('staff-add')
    expect(within(add).getByRole('heading', { level: 2 })).toHaveTextContent('添加店员')
    // Decision 2 (aced): the three steps are behind the ⓘ after 「添加店员」.
    expect(within(add).queryAllByRole('listitem')).toHaveLength(0)
    const steps = tipItems('staff-steps')
    expect(steps).toHaveLength(3)
    expect(steps[1]).toBe('对方打开 App 的「账户」，把那里的 ID 发给你。')
    expect(steps[2]).toBe('把 ID 贴到下面，确认名字后添加。')
    expect(within(add).getByLabelText('对方的 ID')).toBeInTheDocument()
    expect(screen.getByTestId('staff-find')).toHaveTextContent('查找')
    expect(tipText('staff-note')).toContain('ID 不是邮箱：你不会看到对方的邮箱和手机号。')
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('puts the name after a nickname\'s prefix in the avatar, as drawn (小周 → 周, 阿梅 → 梅)', () => {
    expect(['小周', '阿梅', '老王', '田中', 'Aki T.', '小', ' mei'].map(initialOf))
      .toEqual(['周', '梅', '王', '田', 'A', '小', 'M'])
  })

  it('says yesterday and an older day as drawn', async () => {
    serve({ staff: [
      { ...TANAKA, lastRedeemedAt: new Date(NOW.getTime() - 24 * 3600_000).toISOString() },
      { ...SATO, monthCount: 3, lastRedeemedAt: '2026-11-10T12:00:00Z', month: 12 },
    ] })
    wrap(<StaffPage />)
    const rows = await screen.findAllByTestId('staff-row')
    expect(within(rows[0]).getByTestId('staff-last').textContent).toMatch(/^最近：昨天 \d{2}:\d{2}$/)
    expect(within(rows[1]).getByTestId('staff-last')).toHaveTextContent('最近：11月10日')
    expect(within(rows[1]).getByTestId('staff-month')).toHaveTextContent('12 月交付 3 件')
  })

  it('shows grey placeholders while loading, then the empty line', async () => {
    serve({ staff: [] })
    wrap(<StaffPage />)
    expect(screen.getByTestId('staff-loading')).toBeInTheDocument()
    expect(await screen.findByTestId('staff-none')).toHaveTextContent('还没有店员。在右边添加。')
    expect(screen.getByTestId('staff-count')).toHaveTextContent('0 位店员')
    expect(screen.queryByTestId('staff-loading')).toBeNull()
  })

  it('says when the staff could not be read, with a retry', async () => {
    serve({ staff: { status: 500, body: { detail: 'Boom' } } })
    wrap(<StaffPage />)
    expect(await screen.findByTestId('staff-failed')).toHaveTextContent('店员没能读出来。')
    expect(within(screen.getByTestId('staff-failed')).getByRole('button')).toBeInTheDocument()
  })

  it('finds an ID, shows whose it is, and adds them', async () => {
    const { calls } = serve({ staff: [], processes: {
      QB_SPONSOR_STAFF_FIND: [{ status: 200, body: { output: { userId: 'u-tanaka', displayName: '田中',
        onStaff: false } } }],
      QB_SPONSOR_STAFF_ADD: [{ status: 200, body: { output: { userId: 'u-tanaka', changed: true } } }],
    } })
    const user = userEvent.setup()
    const { container } = wrap(<StaffPage />)
    await screen.findByTestId('staff-none')
    expect(screen.getByTestId('staff-find')).toBeDisabled()
    await user.type(screen.getByTestId('staff-id'), '  ST-7K2M-9X ')
    await user.click(screen.getByTestId('staff-find'))
    const candidate = await screen.findByTestId('staff-candidate')
    expect(candidate).toHaveTextContent('这个 ID 是 田中')
    expect(within(candidate).getByText('田中').tagName).toBe('STRONG')
    expect(calls[0]).toEqual({ name: 'QB_SPONSOR_STAFF_FIND', input: { userId: 'ST-7K2M-9X' } })
    await expectAccessible(container)
    expect(screen.getByTestId('staff-add-confirm')).toHaveTextContent('添加田中')
    await user.click(screen.getByTestId('staff-add-confirm'))
    await waitFor(() => expect(calls.map((c) => c.name)).toContain('QB_SPONSOR_STAFF_ADD'))
    expect(calls.find((c) => c.name === 'QB_SPONSOR_STAFF_ADD')?.input).toEqual({ userId: 'u-tanaka' })
    await waitFor(() => expect(screen.queryByTestId('staff-candidate')).toBeNull())
    expect(screen.getByTestId('staff-id')).toHaveValue('')
  })

  it('says when the ID is already on the staff, with no add button', async () => {
    serve({ staff: [TANAKA], processes: {
      QB_SPONSOR_STAFF_FIND: [{ status: 200, body: { output: { userId: 'u-tanaka', displayName: '田中',
        onStaff: true } } }],
    } })
    const user = userEvent.setup()
    wrap(<StaffPage />)
    await screen.findAllByTestId('staff-row')
    await user.type(screen.getByTestId('staff-id'), 'ST-7K2M-9X')
    await user.click(screen.getByTestId('staff-find'))
    expect(await screen.findByTestId('staff-candidate')).toHaveTextContent('田中 已经是你的店员')
    expect(screen.queryByTestId('staff-add-confirm')).toBeNull()
  })

  it('shows the server\'s refusal of an ID', async () => {
    serve({ staff: [], processes: {
      QB_SPONSOR_STAFF_FIND: [{ status: 422, body: { detail: '这个 ID 不是学者的。', code: 'QB_STAFF_NOT_TAKER' } }],
    } })
    const user = userEvent.setup()
    wrap(<StaffPage />)
    await screen.findByTestId('staff-none')
    await user.type(screen.getByTestId('staff-id'), 'nobody')
    await user.click(screen.getByTestId('staff-find'))
    expect(await screen.findByTestId('staff-find-failed')).toBeInTheDocument()
    expect(screen.queryByTestId('staff-candidate')).toBeNull()
  })

  it('removes a staff member from the ··· menu after confirming', async () => {
    const { calls } = serve({ staff: [TANAKA], processes: {
      QB_SPONSOR_STAFF_REMOVE: [{ status: 200, body: { output: { userId: 'u-tanaka', changed: true } } }],
    } })
    const user = userEvent.setup()
    wrap(<StaffPage />)
    await screen.findAllByTestId('staff-row')
    await user.click(screen.getByTestId('staff-more'))
    await user.click(await screen.findByTestId('staff-remove'))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('把田中移出店员？')
    await user.click(within(dialog).getByRole('button', { name: '移除' }))
    await waitFor(() => expect(calls.find((c) => c.name === 'QB_SPONSOR_STAFF_REMOVE')?.input)
      .toEqual({ userId: 'u-tanaka' }))
  })
})

describe('the mail server page (S35)', () => {
  it('shows a verified server with its fields and the invitation preview, as drawn', async () => {
    serve({ mailServer: VERIFIED })
    const { container } = wrap(<MailServerPage />)
    const form = await screen.findByTestId('mail-server-form')
    expect(within(form).getByRole('heading', { level: 2 })).toHaveTextContent('从你自己的地址发邀请')
    const status = screen.getByTestId('mail-server-status')
    expect(status).toHaveAttribute('data-status', 'VERIFIED')
    expect(status).toHaveTextContent('✓ 已验证 · 测试邮件 11月14日发出')
    expect(tipText('mail-server-intro')).toContain('不用邀请就不必设置')
    act(() => screen.getByTestId('mail-server-intro').focus())
    expect(screen.getByTestId('mail-server-intro-bubble').querySelector('strong')).toHaveTextContent('不用邀请就不必设置')
    act(() => screen.getByTestId('mail-server-intro').blur())
    // The fields in the board's order.
    const labels = Array.from(form.querySelectorAll('label')).map((label) => label.textContent)
    expect(labels).toEqual(['发件人名字', '发件地址', '服务器（SMTP 主机）', '端口', '加密方式', '用户名', '密码'])
    expect(screen.getByTestId('mail-server-from-name')).toHaveValue('The Shop')
    expect(screen.getByTestId('mail-server-from')).toHaveValue('shop@example.com')
    expect(tipText('mail-server-fromAddress-hint')).toBe('测试邮件也寄到这个地址。')
    expect(screen.getByTestId('mail-server-host')).toHaveValue('smtp.example.com')
    expect(screen.getByTestId('mail-server-port')).toHaveValue('587')
    expect(screen.getByTestId('mail-server-tls')).toHaveTextContent('STARTTLS（通常是 587）')
    // S35 at 390: the port and the encryption stack, each on a whole line, so the choice's text is never cut.
    expect(screen.getByTestId('mail-server-port-tls')).toHaveClass('grid-cols-1', 'sm:grid-cols-[6.5rem_minmax(0,1fr)]')
    // S35 at 390: 移除 and 保存并发测试邮件 in one row that does not wrap.
    const actions = screen.getByTestId('mail-server-actions')
    expect(actions).toHaveClass('flex-nowrap')
    expect(within(actions).getByTestId('mail-server-remove')).toBeInTheDocument()
    expect(within(actions).getByTestId('mail-server-save')).toBeInTheDocument()
    expect(screen.getByTestId('mail-server-username')).toHaveValue('shop')
    const password = screen.getByTestId('mail-server-password')
    expect(password).toHaveValue('')
    expect(password).not.toBeRequired()
    expect(password).toHaveAttribute('placeholder', '已保存 · 不改就留空')
    expect(tipText('mail-server-password-hint')).toBe('加密保存，之后不再显示；资料包也不含它。')
    expect(tipText('mail-server-foot')).toContain('发不出去时什么也不改，会写明服务器回了什么。')
    expect(screen.getByTestId('mail-server-remove')).toHaveTextContent('移除')
    expect(screen.getByTestId('mail-server-save')).toHaveTextContent('保存并发测试邮件')
    // The right column.
    const preview = screen.getByTestId('mail-server-preview')
    expect(within(preview).getByRole('heading')).toHaveTextContent('学者收到的邀请')
    expect(screen.getByTestId('mail-preview-from')).toHaveTextContent('The Shop <shop@example.com>')
    expect(screen.getByTestId('mail-preview-subject')).toHaveTextContent('The Shop邀请你挑战「你的知识问答」')
    expect(preview).toHaveTextContent('只有受邀的学者能挑战。合格可以领取你设的奖品。')
    expect(preview).toHaveTextContent('开始挑战')
    expect(preview).toHaveTextContent('退订链接由平台加上。')
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('previews the latest invite-only publication and its prize', async () => {
    serve({ mailServer: VERIFIED, company: '云岭茶舍', publications: [
      { publicationId: 'p-open', name: '春茶公开课', audience: 'PUBLIC', rewardMethod: 'PLATFORM', status: 'RUNNING' },
      { publicationId: 'p-inv', name: '高级茶客品鉴', audience: 'INVITED', rewardMethod: 'OFFLINE_REDEEM',
        redeemDescription: '一份品鉴礼盒', status: 'RUNNING' },
    ] })
    wrap(<MailServerPage />)
    await waitFor(() => expect(screen.getByTestId('mail-preview-subject'))
      .toHaveTextContent('The Shop邀请你挑战「高级茶客品鉴」'))
    await waitFor(() => expect(screen.getByTestId('mail-preview-body'))
      .toHaveTextContent('只有受邀的学者能挑战。合格可以到店领一份品鉴礼盒。'))
  })

  it('names the prize as the Learners see it, before its description (B-5 S35-2)', async () => {
    serve({ mailServer: VERIFIED, company: '云岭茶舍', publications: [
      { publicationId: 'p-inv', name: '高级茶客品鉴', audience: 'INVITED', rewardMethod: 'OFFLINE_REDEEM',
        prizeName: '一份品鉴礼盒', redeemDescription: '到柜台出示领取。', status: 'RUNNING' },
    ] })
    wrap(<MailServerPage />)
    await waitFor(() => expect(screen.getByTestId('mail-preview-body'))
      .toHaveTextContent('只有受邀的学者能挑战。合格可以到店领一份品鉴礼盒。'))
    expect(screen.getByTestId('mail-preview-body')).not.toHaveTextContent('到柜台')
  })

  it('starts empty: not set up, the password required, no remove, the company in the preview', async () => {
    serve({ mailServer: null, company: '山田咖啡' })
    const { container } = wrap(<MailServerPage />)
    expect(screen.getByTestId('mail-server-loading')).toBeInTheDocument()
    const status = await screen.findByTestId('mail-server-status')
    expect(status).toHaveAttribute('data-status', 'NONE')
    expect(status).toHaveTextContent('还没设置')
    expect(screen.getByTestId('mail-server-password')).toBeRequired()
    expect(screen.getByTestId('mail-server-port')).toHaveValue('587')
    expect(screen.queryByTestId('mail-server-remove')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('mail-preview-from')).toHaveTextContent('山田咖啡'))
    await expectAccessible(container)
  })

  it('says what the server answered when the last test mail did not leave', async () => {
    serve({ mailServer: { ...VERIFIED, verifiedAt: null, lastError: '535 Authentication failed' } })
    wrap(<MailServerPage />)
    const status = await screen.findByTestId('mail-server-status')
    expect(status).toHaveAttribute('data-status', 'FAILED')
    expect(status).toHaveTextContent('测试邮件没发出去')
    expect(screen.getByTestId('mail-server-last-error')).toHaveTextContent('服务器回的是：535 Authentication failed')
  })

  it('saves the settings with a test mail and clears the typed password', async () => {
    const { calls } = serve({ mailServer: null, processes: {
      QB_MAIL_SERVER_SET: [{ status: 200, body: { output: { sponsorId: 'u2', verified: true, error: null,
        testedAt: NOW.toISOString(), sentTo: 'me@shop.example' } } }],
    } })
    const user = userEvent.setup()
    wrap(<MailServerPage />)
    await screen.findByTestId('mail-server-form')
    await user.type(screen.getByTestId('mail-server-from-name'), ' 山田咖啡 ')
    await user.type(screen.getByTestId('mail-server-from'), 'me@shop.example')
    expect(screen.getByTestId('mail-preview-from')).toHaveTextContent('山田咖啡 <me@shop.example>')
    await user.type(screen.getByTestId('mail-server-host'), ' smtp.shop.example ')
    await user.type(screen.getByTestId('mail-server-username'), 'me')
    await user.type(screen.getByTestId('mail-server-password'), 'secret')
    await user.click(screen.getByTestId('mail-server-save'))
    const result = await screen.findByTestId('mail-server-result')
    expect(result).toHaveAttribute('data-verified', 'true')
    expect(result).toHaveTextContent('已保存。测试邮件发到了 me@shop.example。')
    expect(calls.find((c) => c.name === 'QB_MAIL_SERVER_SET')?.input).toEqual({ host: 'smtp.shop.example',
      port: 587, tls: 'STARTTLS', username: 'me', password: 'secret', fromAddress: 'me@shop.example',
      fromName: '山田咖啡' })
  })

  it('keeps the stored password when the field is left blank, and says when the mail did not leave', async () => {
    const { calls } = serve({ mailServer: VERIFIED, processes: {
      QB_MAIL_SERVER_SET: [{ status: 200, body: { output: { sponsorId: 'u2', verified: false,
        error: 'Connection refused', testedAt: NOW.toISOString(), sentTo: null } } }],
    } })
    const user = userEvent.setup()
    wrap(<MailServerPage />)
    await screen.findByTestId('mail-server-form')
    await user.click(screen.getByTestId('mail-server-save'))
    const result = await screen.findByTestId('mail-server-result')
    expect(result).toHaveAttribute('data-verified', 'false')
    expect(result).toHaveTextContent('测试邮件没发出去，什么也没改。')
    expect(result).toHaveTextContent('Connection refused')
    expect(calls.find((c) => c.name === 'QB_MAIL_SERVER_SET')?.input).toMatchObject({ password: null,
      fromName: 'The Shop' })
  })

  it('marks the field the server refused', async () => {
    serve({ mailServer: VERIFIED, processes: {
      QB_MAIL_SERVER_SET: [{ status: 400, body: { detail: 'Refused', violations: [
        { field: 'host', code: 'QB_MAIL_SERVER_HOST', message: '主机名不对。' }] } }],
    } })
    const user = userEvent.setup()
    wrap(<MailServerPage />)
    await screen.findByTestId('mail-server-form')
    await user.click(screen.getByTestId('mail-server-save'))
    await waitFor(() => expect(screen.getByTestId('mail-server-host')).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByText('主机名不对。')).toBeInTheDocument()
  })

  it('puts the port\'s error under both the port and the encryption (S35)', async () => {
    serve({ mailServer: VERIFIED, processes: {
      QB_MAIL_SERVER_SET: [{ status: 400, body: { detail: 'Refused', violations: [
        { field: 'port', code: 'QB_MAIL_SERVER_PORT', message: '这个端口连不上。' }] } }],
    } })
    const user = userEvent.setup()
    wrap(<MailServerPage />)
    await screen.findByTestId('mail-server-form')
    await user.click(screen.getByTestId('mail-server-save'))
    const error = await screen.findByTestId('mail-server-port-error')
    expect(error).toHaveTextContent('这个端口连不上。')
    expect(error).toHaveClass('sm:col-span-2')
    expect(error.parentElement).toBe(screen.getByTestId('mail-server-port-tls'))
    expect(screen.getByTestId('mail-server-port')).toHaveAttribute('aria-describedby', error.id)
  })

  it('does not save an impossible port', async () => {
    serve({ mailServer: VERIFIED })
    const user = userEvent.setup()
    wrap(<MailServerPage />)
    await screen.findByTestId('mail-server-form')
    await user.clear(screen.getByTestId('mail-server-port'))
    await user.type(screen.getByTestId('mail-server-port'), '99999')
    expect(screen.getByTestId('mail-server-save')).toBeDisabled()
    expect(screen.getByTestId('mail-server-port')).toHaveAttribute('aria-invalid', 'true')
  })

  it('removes the server after confirming', async () => {
    const { calls } = serve({ mailServer: VERIFIED, processes: {
      QB_MAIL_SERVER_REMOVE: [{ status: 200, body: { output: { sponsorId: 'u2' } } }],
    } })
    const user = userEvent.setup()
    wrap(<MailServerPage />)
    await screen.findByTestId('mail-server-form')
    await user.click(screen.getByTestId('mail-server-remove'))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('移除邮件服务器？')
    expect(dialog).toHaveTextContent('在你重新设好之前，邀请会一直等着。')
    await user.click(within(dialog).getByRole('button', { name: '移除' }))
    await waitFor(() => expect(calls.find((c) => c.name === 'QB_MAIL_SERVER_REMOVE')?.input).toEqual({}))
  })
})

describe('the S34 and S35 texts', () => {
  it('have the same keys in every language, none empty', () => {
    const keys = keyPaths(s34s35Messages.en)
    for (const language of LANGUAGES) {
      expect(keyPaths(s34s35Messages[language])).toEqual(keys)
      const registered = keyPaths(bundle(SPONSOR, language))
      expect(keys.every((key) => registered.includes(key))).toBe(true)
      expect(emptyTexts(SPONSOR, language).filter((key) => key.startsWith('s34.') || key.startsWith('s35.')))
        .toEqual([])
    }
  })
})
