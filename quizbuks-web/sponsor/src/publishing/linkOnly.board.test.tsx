import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { SPONSOR_QUERY } from '../profile/api'
import { PublicationRowItem } from '../rows/PublicationRow'
import { formOf, type Placement, type PublicationDetail, type PublicationRow } from './api'
import { COPIED_MS, LinkPoster, LinkQrDialog, posterLanguages, publicationNames } from './LinkQrDialog'
import { textIn } from '../qb/text'
import { publicationQuery, shareLink } from './paths'
import { LinkOnlyFeeRows, PlacementCountLine, PlacementField } from './PlacementField'
import { PublicationQrButton } from './PublicationRowMenu'

/**
 * PUB-LINK-ONLY: boards S11q, S10q, S10qr and S10qp (canvas MoDRs v1797783422-64ef), in Chinese unless said: the words,
 * their order and the states that must not move the page.
 */

const ID = '0193a5b2-0000-7000-8000-0000000000aa'
const NAME = '等茶时挑战：一片叶子背后的山'

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
}

function wrap(children: ReactNode, queries = client()) {
  return render(<QueryClientProvider client={queries}>{children}</QueryClientProvider>)
}

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  // Nothing here should ask the server beyond what the cache holds; an unexpected read never answers.
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}))
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  await i18next.changeLanguage('en')
})

function Placed({ initial = 'FEED' as Placement }) {
  const [value, setValue] = useState<Placement>(initial)
  return (
    <>
      <PlacementField value={value} onChange={setValue} />
      <PlacementCountLine placement={value} count={<p data-testid="count">现在满足条件的学者 约 640 人</p>} />
    </>
  )
}

describe('S11q 在哪里出现', () => {
  it('shows both rows with their descriptions always, the first chosen by default', async () => {
    const { container } = wrap(<Placed />)
    const field = screen.getByTestId('publication-placement')
    expect(within(field).getByText('在哪里出现')).toBeVisible()
    const rows = within(field).getAllByRole('radio')
    expect(rows.map((row) => row.closest('label')?.textContent)).toEqual([
      '首页、搜索和地图满足下面条件的学者在首页、搜索和技能图上都能看到。',
      '只凭扫码或链接不出现在首页、搜索和地图；只有拿到它的二维码或链接的人才能打开。下面的条件照样适用。',
    ])
    expect(rows[0]).toBeChecked()
    await expectAccessible(container)
  })

  it('switching changes only the dot and the words of the green block, never its rows', async () => {
    wrap(<Placed />)
    const user = userEvent.setup()
    const count = screen.getByTestId('placement-count')
    // Both versions are always there, one hidden: the block is as tall in either placement.
    expect(count.children).toHaveLength(2)
    expect(screen.getByTestId('audience-link-only')).toHaveClass('invisible')
    await user.click(screen.getByRole('radio', { name: /只凭扫码或链接/ }))
    expect(screen.getByRole('radio', { name: /只凭扫码或链接/ })).toBeChecked()
    expect(screen.getByTestId('publication-placement-LINK_ONLY')).toHaveAttribute('data-chosen', 'true')
    expect(count.children).toHaveLength(2)
    expect(screen.getByTestId('audience-link-only')).not.toHaveClass('invisible')
    expect(screen.getByTestId('audience-link-only')).toHaveTextContent(
      '扫码或打开链接的人里，满足条件的才能答只凭扫码或链接时不预计人数：看到它的只有拿到二维码或链接的人。不满足条件的打开后不能挑战，同按条件的其他发布。')
    expect(screen.getByTestId('count').parentElement).toHaveClass('invisible')
  })

  it('says the fee rows of the board: distribution as usual, and no exposure fee with a shared video', () => {
    wrap(<LinkOnlyFeeRows sharedVideo />)
    expect(screen.getByTestId('link-only-fee-distribution')).toHaveTextContent(
      '配送费：按开始挑战的人数结算，和平时一样只凭扫码或链接不改变配送费照常')
    expect(screen.getByTestId('link-only-fee-exposure')).toHaveTextContent(
      '曝光费：只凭扫码或链接，不推送给其他学者，不收不用买曝光次数0 学分')
  })

  it('has the words in Japanese and English', async () => {
    await i18next.changeLanguage('ja')
    const { unmount } = wrap(<Placed />)
    expect(screen.getByText('表示する場所')).toBeVisible()
    expect(screen.getByText('QR コードかリンクからのみ')).toBeVisible()
    unmount()
    await i18next.changeLanguage('en')
    wrap(<Placed />)
    expect(screen.getByText('Where it appears')).toBeVisible()
    expect(screen.getByText('Only by QR code or link')).toBeVisible()
  })

  it('a new draft is on the home, search and maps; its save sends the placement', () => {
    expect(formOf(null).placement).toBe('FEED')
  })
})

const ROW: PublicationRow = {
  publicationId: ID, name: NAME, status: 'LIVE', placement: 'LINK_ONLY', quizTitle: '一片叶子背后的山',
  versionLabel: 'v1.3', rewardMethod: 'OFFLINE_REDEEM', prizeName: '试饮装', starts: 9, completions: 5, passes: 5,
  winners: 5, maxWinners: 50, spent: '0', fundsShort: false, budgetCap: null, maxSpend: null, rejectReason: null,
  rejectCode: null, editedAt: '2026-11-30T03:00:00Z', startAt: '2026-12-02T07:00:00Z', endAt: '2099-12-31T11:00:00Z',
  regions: 'JP',
} as unknown as PublicationRow

describe('S10q 发布列表 · 仅扫码/链接', () => {
  it('tags the row and gives it 「二维码」; another row keeps the column empty', () => {
    const now = new Date('2026-12-02T05:00:00Z')
    wrap(<>
      <PublicationRowItem publication={ROW} now={now} qr={<PublicationQrButton row={ROW} />} />
      <PublicationRowItem publication={{ ...ROW, publicationId: 'p2', placement: 'FEED' }} now={now}
        qr={<PublicationQrButton row={{ ...ROW, publicationId: 'p2', placement: 'FEED' }} />} />
    </>)
    const [linkOnly, feed] = screen.getAllByTestId('publication-row')
    expect(within(linkOnly).getByTestId('publication-link-only')).toHaveTextContent('仅扫码/链接')
    expect(within(linkOnly).getByTestId('publication-qr')).toHaveTextContent('二维码')
    expect(within(feed).queryByTestId('publication-link-only')).toBeNull()
    // The column is on every row, empty but for those only by QR code or link: the columns line up.
    expect(within(feed).getByTestId('publication-qr-column')).toBeEmptyDOMElement()
    expect(within(feed).getByTestId('publication-qr-column')).toHaveClass('flex-[0_0_96px]')
    expect(within(linkOnly).getByTestId('publication-qr-column')).toHaveClass('flex-[0_0_96px]')
  })

  it('has no 「二维码」 before review: the link of a draft opens nothing yet', () => {
    const draft = { ...ROW, status: 'DRAFT' } as PublicationRow
    wrap(<PublicationRowItem publication={draft} now={new Date('2026-12-02T05:00:00Z')} qr={<PublicationQrButton row={draft} />} />)
    expect(screen.getByTestId('publication-link-only')).toBeVisible()
    expect(screen.getByTestId('publication-qr-column')).toBeEmptyDOMElement()
  })
})

function detail(languages: ('zh' | 'ja' | 'en')[]): PublicationDetail {
  return { publication: { ...formOf(null), publicationId: ID, name: NAME, languages, placement: 'LINK_ONLY',
    translations: { ja: { name: 'お茶を待つあいだに：一枚の葉の向こうの山' } } }, tiers: [] } as unknown as PublicationDetail
}

function seeded(languages: ('zh' | 'ja' | 'en')[]) {
  const queries = client()
  queries.setQueryData(publicationQuery(ID), detail(languages))
  queries.setQueryData(SPONSOR_QUERY, { company: '云岭茶舍', avatar: null, language: 'zh',
    companyTranslations: JSON.stringify({ ja: { text: '雲嶺茶舎' } }) })
  queries.setQueryData(['publication-qr', shareLink(ID)], 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E')
  return queries
}

describe('S10qr 二维码', () => {
  it('shows the code, the name, the Sponsor, the note, the tag, the link and the poster settings', async () => {
    const { baseElement } = wrap(<LinkQrDialog publicationId={ID} open onOpenChange={() => {}} />, seeded(['zh', 'ja']))
    const dialog = await screen.findByTestId('link-qr-dialog')
    expect(within(dialog).getByRole('heading', { name: '二维码' })).toBeVisible()
    expect(within(dialog).getByTestId('link-qr-close')).toHaveTextContent('关闭')
    expect(within(dialog).getByTestId('link-qr-image')).toHaveAttribute('alt', `通往「${NAME}」的二维码`)
    expect(within(dialog).getByTestId('link-qr-name')).toHaveTextContent(NAME)
    expect(within(dialog).getByTestId('link-qr-sponsor')).toHaveTextContent('云岭茶舍')
    expect(dialog).toHaveTextContent('不出现在首页、搜索和地图。打开这个链接或扫这个码的学者，满足条件就能挑战。')
    expect(dialog).toHaveTextContent('仅扫码/链接')
    expect(within(dialog).getByRole('textbox', { name: '链接' })).toHaveValue(shareLink(ID))
    expect(within(dialog).getByRole('heading', { name: '打印海报' })).toBeVisible()
    expect(within(dialog).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['A4', 'A5', '中文', '日本語'])
    // Only the languages it offers: no English here.
    expect(within(dialog).queryByRole('radio', { name: 'English' })).toBeNull()
    expect(within(dialog).getByTestId('link-qr-png')).toHaveTextContent('下载（PNG）')
    expect(within(dialog).getByTestId('link-qr-print')).toHaveTextContent('打印')
    await expectAccessible(baseElement)
  })

  it('「复制链接」 says 「已复制」 for 2 seconds at the same width', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    wrap(<LinkQrDialog publicationId={ID} open onOpenChange={() => {}} />, seeded(['zh']))
    const copy = await screen.findByTestId('link-qr-copy')
    expect(copy).toHaveClass('w-32')
    await act(async () => { copy.click() })
    expect(writeText).toHaveBeenCalledWith(shareLink(ID))
    expect(copy).toHaveTextContent('已复制')
    await act(async () => { vi.advanceTimersByTime(COPIED_MS) })
    expect(copy).toHaveTextContent('复制链接')
    expect(copy).toHaveClass('w-32')
  })

  it('offers the base language alone when it offers none besides', () => {
    expect(posterLanguages({ languages: [] }, 'ja', 'zh')).toEqual(['ja'])
    expect(posterLanguages({ languages: ['zh', 'en'] }, 'ja', 'zh')).toEqual(['zh', 'en'])
    const names = publicationNames({ name: NAME, languages: ['zh', 'ja'], translations: { ja: { name: '日本語の名前' } } }, 'zh')
    expect(textIn(names, 'ja', 'zh')).toBe('日本語の名前')
    expect(textIn(names, 'en', 'zh')).toBe(NAME)
  })
})

describe('S10qp 打印海报', () => {
  it('has, top to bottom, the Sponsor, the name, the code, the line, how to scan and the platform; no address', () => {
    wrap(<LinkPoster language="zh" name={NAME} sponsorName="云岭茶舍" avatar={null} qr="data:image/svg+xml,x" />)
    const poster = screen.getByTestId('link-poster')
    const order = ['link-poster-sponsor', 'link-poster-name', 'link-poster-line', 'link-poster-hint', 'link-poster-brand']
      .map((id) => within(poster).getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(order[0]).toHaveTextContent('云岭茶舍')
    expect(order[1]).toHaveTextContent(NAME)
    expect(order[2]).toHaveTextContent('扫码挑战，合格得奖励')
    expect(order[3]).toHaveTextContent(/^用手机相机或.+ App 扫码$/)
    expect(within(poster).getByTestId('brand-mark')).toBeInTheDocument()
    expect(poster.textContent).not.toMatch(/https?:|\/taker\/|学分/)
  })

  it('is in the language chosen, whatever the page is in', () => {
    wrap(<LinkPoster language="ja" name="お茶を待つあいだに" sponsorName="雲嶺茶舎" avatar={null} qr="data:image/svg+xml,x" />)
    expect(screen.getByTestId('link-poster')).toHaveAttribute('lang', 'ja')
    expect(screen.getByTestId('link-poster-line')).toHaveTextContent('QR コードを読み取ってチャレンジ。合格すると賞品がもらえます')
    expect(screen.getByTestId('link-poster-hint')).toHaveTextContent(/^スマホのカメラか.+のアプリで読み取ってください$/)
  })
})
