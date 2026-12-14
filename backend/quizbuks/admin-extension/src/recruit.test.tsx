import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppearanceProvider, EXTENSION_NAMESPACE, Toaster } from '@jabiz/admin'
import { expectAccessible } from '@jabiz/admin/testing'
import OperatorRecruitPage from './OperatorRecruitPage'
import { OPERATOR_PROCESS, PATH, TEMPLATE } from './ids'
import { messages } from './messages'
import { recruitLink } from './recruit-api'

type Row = Record<string, unknown>

/** The server as the page sees it through `@jabiz/admin`. */
const server = vi.hoisted(() => ({
  recruit: [] as Record<string, unknown>[],
  recruits: {} as Record<string, unknown>,
  runQuery: vi.fn(),
  runProcess: vi.fn(),
}))

vi.mock('@jabiz/admin', async (original) => {
  const actual = await original<typeof import('@jabiz/admin')>()
  return {
    ...actual,
    runQuery: server.runQuery,
    runProcess: server.runProcess,
    // The code's image is the platform's (tested there); here it only shows what it holds.
    QrCode: ({ value, label }: { value: string; label: string }) => (
      <img data-testid="recruit-qr" data-value={value} alt={label} />
    ),
  }
})

const SPONSOR = '0192f0a0-0000-7000-8000-00000000c001'

/** Board O1's figures and rows (the board's Dec 2 at 14:00 is the prototype's "today"). */
const BOARD: Row[] = [
  { name: '陈静', company: '云岭茶舍', passedAt: '2026-12-02T05:05:00Z', appliedAt: '2026-12-02T05:20:00Z',
    reviewStatus: 'PENDING', sponsorId: SPONSOR },
  { name: '森野 翔', company: '森野咖啡', passedAt: '2026-12-01T10:40:00Z', appliedAt: '2026-12-01T12:02:00Z',
    reviewStatus: 'APPROVED', sponsorId: 'approved-one' },
  { name: '王小雨', company: null, passedAt: '2026-12-01T02:18:00Z', appliedAt: null, reviewStatus: null,
    sponsorId: null },
  { name: '高桥 美和', company: '茶器 高桥', passedAt: '2026-11-30T07:30:00Z', appliedAt: '2026-11-30T08:45:00Z',
    reviewStatus: 'REJECTED', sponsorId: 'rejected-one' },
]

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'zh', resources: {
    en: { [EXTENSION_NAMESPACE]: messages.en }, zh: { [EXTENSION_NAMESPACE]: messages.zh },
    ja: { [EXTENSION_NAMESPACE]: messages.ja } } })
})

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  server.recruit = [{ code: 'tokyo-tea-8K3Q', createdAt: '2026-12-01T01:00:00Z', opens: 128, passes: 23, applied: 9,
    approved: 6 }]
  server.recruits = { days: 30, since: '2026-11-02T05:00:00Z', recruits: BOARD, more: false }
  server.runQuery.mockReset().mockImplementation(async (id: string) => ({
    items: id === TEMPLATE.operatorRecruit ? server.recruit : [], offset: 0, limit: 1 }))
  server.runProcess.mockReset().mockImplementation(async (name: string, input: Row) => {
    if (name === OPERATOR_PROCESS.recruits) return server.recruits
    if (name === OPERATOR_PROCESS.team) return { operatorId: 'o', name: '东京茶文化运营中心', members: [] }
    if (name === OPERATOR_PROCESS.pushCodeIssue) {
      const code = input.replace ? 'tokyo-tea-NEW1' : 'tokyo-tea-8K3Q'
      server.recruit = [{ ...server.recruit[0], code, createdAt: '2026-12-02T05:00:00Z' }]
      return { code }
    }
    throw new Error(`unexpected ${name}`)
  })
})

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppearanceProvider>
        <MemoryRouter initialEntries={[PATH.operatorRecruit]}>
          <Routes>
            <Route path={PATH.operatorRecruit} element={<OperatorRecruitPage />} />
            <Route path="/qb/reviews/sponsors/:id" element={<p data-testid="sponsor-review">review</p>} />
          </Routes>
        </MemoryRouter>
        <Toaster />
      </AppearanceProvider>
    </QueryClientProvider>,
  )
}

describe('board O1: recruit Sponsors', () => {
  it('shows the title, the code as a QR code and a link, and the four figures in the board\'s order', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: '招募发起方' })).toBeInTheDocument()
    expect(screen.getByText(/把你的码印出去或把链接发出去。/)).toBeInTheDocument()
    const card = await screen.findByTestId('recruit-code')
    expect(within(card).getByRole('heading', { name: '你的推荐码' })).toBeInTheDocument()
    expect(within(card).getByTestId('recruit-code-since')).toHaveTextContent(/生成 · 一直有效$/)
    const link = recruitLink('tokyo-tea-8K3Q')
    expect(within(card).getByTestId('recruit-qr')).toHaveAttribute('data-value', link)
    await waitFor(() => expect(within(card).getByTestId('recruit-qr'))
      .toHaveAttribute('alt', '二维码：东京茶文化运营中心的推荐页'))
    expect(within(card).getByTestId('recruit-link')).toHaveValue(link)
    expect(link).toMatch(/\/r\/tokyo-tea-8K3Q$/)
    expect(within(card).getByRole('button', { name: '下载二维码图片' })).toBeInTheDocument()
    expect(within(card).getByText('PNG，适合印在海报、名片、店里的立牌上。')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: '复制链接' })).toBeInTheDocument()
    expect(within(card).getByText('码被别人拿去乱用了？停用它，换一个新的。')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: '停用并重新生成…' })).toBeInTheDocument()

    const figures = screen.getByTestId('recruit-figures')
    expect(within(figures).getByRole('heading', { name: '你的推荐码带来的（全部）' })).toBeInTheDocument()
    expect(within(figures).getAllByRole('term').map((term) => term.textContent))
      .toEqual(['扫码打开', '答合格', '已申请', '已通过'])
    expect(screen.getByTestId('recruit-opens')).toHaveTextContent('128用手机打开了推荐页')
    expect(screen.getByTestId('recruit-passes')).toHaveTextContent('23答合格「成为发起方」')
    expect(screen.getByTestId('recruit-applied')).toHaveTextContent('9在电脑上提交了申请')
    expect(screen.getByTestId('recruit-approved')).toHaveTextContent('6你审核通过的')
    // All of it: no period is sent.
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.operatorRecruit,
      expect.objectContaining({ params: { zone: expect.any(String) } }))
  })

  it('lists who passed lately: the name only before applying, the review and "Review" for the waiting', async () => {
    renderPage()
    const list = await screen.findByTestId('recruit-list')
    expect(within(list).getByRole('heading', { name: '最近答合格的人' })).toBeInTheDocument()
    expect(await within(list).findByTestId('recruit-list-summary')).toHaveTextContent('最近 30 天 · 4 人')
    expect(within(list).getAllByRole('columnheader').map((th) => th.textContent).slice(0, 4))
      .toEqual(['谁', '答合格', '申请', '审核'])
    const rows = within(list).getAllByTestId('recruit-row')
    expect(rows.map((row) => within(row).getByTestId('recruit-name').textContent))
      .toEqual(['陈静', '森野 翔', '王小雨', '高桥 美和'])
    expect(rows.map((row) => within(row).getByTestId('recruit-review').textContent))
      .toEqual(['等你审核', '已通过', '—', '已退回'])
    // The board's dates: the day and the minute, no year or seconds.
    expect(rows[0]).toHaveTextContent(/12月2日 \d\d:05/)
    expect(screen.getByTestId('recruit-code-since')).toHaveTextContent(/^12月1日生成 · 一直有效$/)
    // Not applied: no company, "not applied", no review, nothing to open.
    expect(within(rows[2]).getByTestId('recruit-company')).toHaveTextContent('还没填公司资料')
    expect(rows[2]).toHaveTextContent('还没申请')
    expect(within(rows[2]).queryByTestId('recruit-open')).not.toBeInTheDocument()
    expect(within(rows[0]).getByTestId('recruit-company')).toHaveTextContent('云岭茶舍')
    // Only the waiting one is reviewed from here.
    expect(within(list).getAllByTestId('recruit-open')).toHaveLength(1)
    await userEvent.click(within(rows[0]).getByRole('link', { name: /去审核/ }))
    expect(await screen.findByTestId('sponsor-review')).toBeInTheDocument()
  })

  it('stops the code after the board\'s confirmation and shows the new one', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '停用并重新生成…' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: '停用这个码，换一个新的？' })).toBeInTheDocument()
    expect(dialog).toHaveTextContent('旧的二维码和链接马上失效。已经印出去、发出去的（海报、名片、立牌、消息）都不能再用，要换成新的。')
    expect(dialog).toHaveTextContent('已经扫过旧码、答合格的人照样归你，不受影响。')
    expect(within(dialog).getByRole('button', { name: '取消' })).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: '停用并生成新码' }))
    expect(server.runProcess).toHaveBeenCalledWith(OPERATOR_PROCESS.pushCodeIssue, { replace: true })
    await waitFor(() => expect(screen.getByTestId('recruit-link')).toHaveValue(recruitLink('tokyo-tea-NEW1')))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('cancels without stopping anything', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '停用并重新生成…' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '取消' }))
    expect(server.runProcess).not.toHaveBeenCalledWith(OPERATOR_PROCESS.pushCodeIssue, expect.anything())
  })

  it('makes the first code when there is none', async () => {
    server.recruit = [{ code: null, createdAt: null, opens: 0, passes: 0, applied: 0, approved: 0 }]
    server.recruits = { days: 30, recruits: [], more: false }
    renderPage()
    expect(await screen.findByTestId('recruit-code-none')).toHaveTextContent('你还没有推荐码。')
    expect(screen.queryByTestId('recruit-qr')).not.toBeInTheDocument()
    expect(await screen.findByTestId('recruit-list-empty')).toHaveTextContent('最近 30 天还没有人扫你的码答合格。')
    await userEvent.click(screen.getByRole('button', { name: '生成推荐码' }))
    expect(server.runProcess).toHaveBeenCalledWith(OPERATOR_PROCESS.pushCodeIssue, { replace: false })
    expect(await screen.findByTestId('recruit-qr')).toHaveAttribute('data-value', recruitLink('tokyo-tea-8K3Q'))
  })

  it('copies the link', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: '复制链接' }))
    expect(await navigator.clipboard.readText()).toBe(recruitLink('tokyo-tea-8K3Q'))
    expect(await screen.findByText('链接已复制')).toBeInTheDocument()
  })

  it('is accessible, with the dialog open too', async () => {
    const { container } = renderPage()
    await screen.findAllByTestId('recruit-row')
    await screen.findByTestId('recruit-qr')
    await expectAccessible(container)
    await userEvent.click(screen.getByRole('button', { name: '停用并重新生成…' }))
    await expectAccessible(await screen.findByRole('dialog'))
  })

  it.each(['en', 'ja'] as const)('is written in %s, with no key left over', async (language) => {
    await i18next.changeLanguage(language)
    renderPage()
    await screen.findAllByTestId('recruit-row')
    const text = screen.getByTestId('operator-recruit').textContent ?? ''
    expect(text).not.toMatch(/recruit\.(code|figures|list|replace)\./)
  })
})
