import { expectAccessible } from '@jabiz/ui/testing'
import { changeLanguage, configureClient, session } from '@jabiz/client'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { passShowPath } from '../frame/areas'
import '../messages'

/*
 * Q123b: boards ⑳ (share), ⑳b (a share reward to collect in store) and ⑳c (platform-paid Kudos), in their words.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }
const USER = '01a0f4fe-4660-7000-8000-0000000000cc'
const LEAF = '01a0f4fe-4660-7000-8000-0000000000a1'
const SNOW = '01a0f4fe-4660-7000-8000-0000000000a2'
const KEY = '0123456789abcdef0123456789abcdef'

const policy = (method: string, amount: number, description: string | null) =>
  JSON.stringify({ quota: 20, method, amount, description, referrerRequires: 'PASSED', refereeRules: [], days: 7 })

/** Board ⑳'s two rows: a prize to collect (two friends passed), Kudos the platform pays (one passed). */
const LINKS = [
  { linkId: 'l1', linkKey: KEY, publicationId: LEAF, publicationName: '一片叶子背后的山',
    referral: policy('OFFLINE_REDEEM', 100, '试饮装 1 份'), status: 'LIVE', endAt: '2026-12-31T00:00:00Z',
    createdAt: '2026-11-20T00:00:00Z', placesLeft: 10, broughtByMe: 3, passedByMe: 2, rewardWorth: 200, cover: null,
    sponsorName: '云岭茶舍（样板）' },
  { linkId: 'l2', linkKey: 'f'.repeat(32), publicationId: SNOW, publicationName: '雪乡的一天怎么玩',
    referral: policy('PLATFORM', 20, null), status: 'ENDED', endAt: '2026-11-30T00:00:00Z',
    createdAt: '2026-11-10T00:00:00Z', placesLeft: 0, broughtByMe: 2, passedByMe: 1, rewardWorth: 20, cover: null,
    sponsorName: '雪乡文旅（样板）' },
  { linkId: 'l3', linkKey: 'e'.repeat(32), publicationId: 'p3', publicationName: '还没人来',
    referral: policy('PLATFORM', 20, null), status: 'LIVE', endAt: '2026-12-31T00:00:00Z',
    createdAt: '2026-11-01T00:00:00Z', placesLeft: 5, broughtByMe: 0, passedByMe: 0, rewardWorth: 0, cover: null,
    sponsorName: null },
]

const VIEW = { referralId: 'r1', publicationId: LEAF, publicationName: '一片叶子背后的山', status: 'REWARDED',
  referredAt: '2026-11-30T05:00:00Z', expiresAt: '2026-12-07T05:00:00Z', rewardMethod: 'OFFLINE_REDEEM', amount: 100,
  rewardedAt: '2026-12-01T05:00:00Z', endedAt: null, cash: null, digital: null, sponsorName: '云岭茶舍（样板）', cover: null,
  redeem: { redemptionId: 'rd1', status: 'DUE', code: 'R-1', amount: 100, description: '古树普洱试饮装 1 份',
    expiresAt: '2026-12-31T05:00:00Z', sponsorCompany: '云岭茶舍（样板）', confirmBy: null, redeemedAt: null } }
const PAID = { ...VIEW, referralId: 'r2', publicationId: SNOW, publicationName: '雪乡的一天怎么玩', rewardMethod: 'PLATFORM',
  amount: 20, rewardedAt: '2026-11-25T05:00:00Z', redeem: null, sponsorName: '雪乡文旅（样板）' }

function server(options: { links?: unknown[]; view?: Record<string, unknown> } = {}) {
  const queries: URL[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: USER, displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.referral-links':
        queries.push(url)
        return json(200, { items: options.links ?? LINKS, offset: 0, limit: 100 })
      case '/api/processes/QB_REFERRAL_VIEW/latest':
        return json(200, { output: options.view ?? VIEW })
      default:
        return json(404, {})
    }
  })
  return { queries }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  configureClient({ entry: 'app' })
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
  await changeLanguage('en')
})

describe('share (Q123b, ⑳ ⑳b ⑳c)', () => {
  it('⑳: 分享, the totals in numbers only, a row a quiz with what it earned, the note', async () => {
    server()
    window.history.replaceState(null, '', '/referrals')
    render(<App />)
    const page = await screen.findByTestId('referrals-page')
    expect(within(page).getByTestId('page-lead')).toHaveTextContent('分享')
    const total = await screen.findByTestId('referrals-total')
    expect(total).toHaveTextContent('5 位朋友经你的链接来')
    expect(total).toHaveTextContent('其中 3 位合格了。只显示人数，不显示名字。')
    const [leaf, snow, none] = screen.getAllByTestId('referral-link-row')
    expect(leaf).toHaveTextContent('一片叶子背后的山')
    expect(within(leaf).getByTestId('referral-link-stats')).toHaveTextContent('3 位朋友来过 · 2 位合格')
    expect(within(leaf).getByTestId('referral-link-bonus')).toHaveTextContent('你得到试饮装 1 份 × 2 · 值 200 学分')
    expect(within(snow).getByTestId('referral-link-bonus')).toHaveTextContent('你得到 20 学分')
    // ⑦c rule 2: no 0 in a sentence; nobody come yet says so, and nothing about passing.
    expect(within(snow).getByTestId('referral-link-stats')).toHaveTextContent('2 位朋友来过 · 1 位合格')
    expect(within(none).getByTestId('referral-link-stats')).toHaveTextContent(/^还没有朋友来过$/)
    // Nothing earned yet: no gold line.
    expect(within(none).queryByTestId('referral-link-bonus')).toBeNull()
    expect(within(leaf).getByTestId('referral-share')).toHaveAccessibleName('分享 一片叶子背后的山 的链接')
    // The rows lead nowhere, and there is no loose text link (decision 7).
    expect(within(leaf).queryByRole('link')).toBeNull()
    expect(screen.queryByTestId('referral-row')).toBeNull()
    expect(screen.getByTestId('referrals-note')).toHaveTextContent(
      '首页、视频流、开始答题页、答完页上的「分享」都一样：你点亮了「分享给朋友」、也满足这个知识问答的条件（比如自己合格），分享出去的链接就带上你。朋友 7 天内答题合格，你得到发起方设的分享奖励；不满足时照常能分享，只是链接不带上你。')
    await expectAccessible()
  })

  it('⑳: shares the link that carries the caller while it can bring a friend, else the plain one', async () => {
    server()
    const share = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    window.history.replaceState(null, '', '/referrals')
    render(<App />)
    const [leaf, snow] = await screen.findAllByTestId('referral-link-row')
    await userEvent.click(within(leaf).getByTestId('referral-share'))
    expect(share).toHaveBeenLastCalledWith({ title: '一片叶子背后的山', url: `${window.location.origin}/p/${LEAF}?ref=${KEY}` })
    await userEvent.click(within(snow).getByTestId('referral-share'))
    expect(share).toHaveBeenLastCalledWith({ title: '雪乡的一天怎么玩', url: `${window.location.origin}/p/${SNOW}` })
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  })

  it('⑦c ⑳: links shared but nobody came yet: 还没有朋友经你的链接来, no 0, and the links still to share', async () => {
    server({ links: [LINKS[2]] })
    window.history.replaceState(null, '', '/referrals')
    render(<App />)
    const total = await screen.findByTestId('referrals-total')
    expect(total).toHaveTextContent(/^还没有朋友经你的链接来$/)
    expect(total).not.toHaveTextContent(/0/)
    const [row] = screen.getAllByTestId('referral-link-row')
    expect(within(row).getByTestId('referral-link-stats')).toHaveTextContent(/^还没有朋友来过$/)
    expect(within(row).getByTestId('referral-share')).toBeEnabled()
    expect(screen.queryByTestId('referrals-empty')).toBeNull()
    await expectAccessible()
  })

  it('⑳ with no link yet: 还没有分享过 and 去首页找知识问答', async () => {
    server({ links: [] })
    window.history.replaceState(null, '', '/referrals')
    render(<App />)
    const empty = await screen.findByTestId('referrals-empty')
    expect(empty).toHaveTextContent('还没有分享过')
    expect(within(empty).getByTestId('referrals-empty-action')).toHaveTextContent('去首页找知识问答')
    // The empty states' outline pill: no fill in the dark appearance either.
    expect(within(empty).getByTestId('referrals-empty-action')).toHaveClass('dark:bg-transparent')
    expect(within(empty).getByTestId('referrals-empty-action')).toHaveAttribute('href', '/')
    expect(screen.queryByTestId('referrals-total')).toBeNull()
    await expectAccessible()
  })

  it('⑳b: a deadline in another year has its year, as ⑪ writes it (#955 check)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T05:00:00Z') })
    server({ view: { ...VIEW, redeem: { ...VIEW.redeem, expiresAt: '2027-01-06T05:00:00Z' } } })
    window.history.replaceState(null, '', '/referral/r1')
    render(<App />)
    expect(await screen.findByTestId('referral-reward-status')).toHaveTextContent('还剩 29 天 · 2027年1月6日截止')
  })

  it('⑳b: the quiz, the prize to collect, how long is left, 出示领奖码 and where', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-02T05:00:00Z') })
    server()
    window.history.replaceState(null, '', '/referral/r1')
    render(<App />)
    const page = await screen.findByTestId('referral-page')
    expect(within(page).getByTestId('page-lead')).toHaveTextContent('分享奖励')
    expect(page).toHaveTextContent('朋友经你的链接答题合格，发起方给你的奖励。')
    // No bar with a way back.
    expect(screen.queryByTestId('area-header')).toBeNull()
    const publication = await screen.findByTestId('referral-publication')
    expect(publication).toHaveTextContent('一片叶子背后的山')
    expect(publication).toHaveTextContent('云岭茶舍（样板） · 朋友 12月1日合格')
    expect(publication).toHaveAttribute('href', `/p/${LEAF}`)
    const reward = screen.getByTestId('referral-reward')
    // Walk 12-08: the Sponsor's words as they are, never "1 份 1 份".
    expect(within(reward).getByTestId('referral-reward-name').textContent).toBe('古树普洱试饮装 1 份')
    expect(within(reward).getByTestId('referral-reward-line')).toHaveTextContent('值 100 学分 · 到店兑换')
    expect(within(reward).getByTestId('referral-reward-status')).toHaveTextContent('还剩 29 天 · 12月31日截止')
    expect(screen.getByTestId('referral-show-pass')).toHaveTextContent('出示领奖码')
    expect(screen.getByTestId('referral-show-pass')).toHaveAttribute('href', passShowPath('rd1'))
    expect(screen.getByTestId('referral-pass-hint')).toHaveTextContent('到云岭茶舍（样板）的店里，给店员看领奖码。')
    vi.useRealTimers()
    await expectAccessible()
  })

  it('⑳b once collected: the day, and no pass to show', async () => {
    server({ view: { ...VIEW, redeem: { ...VIEW.redeem, status: 'REDEEMED', redeemedAt: '2026-12-03T05:00:00Z' } } })
    window.history.replaceState(null, '', '/referral/r1')
    render(<App />)
    expect(await screen.findByTestId('referral-reward-status')).toHaveTextContent('12月3日已领')
    expect(screen.queryByTestId('referral-show-pass')).toBeNull()
  })

  it('⑳c: platform-paid Kudos, the day they arrived, and 去看平台支付学分', async () => {
    server({ view: PAID })
    window.history.replaceState(null, '', '/referral/r2')
    render(<App />)
    const reward = await screen.findByTestId('referral-reward')
    expect(screen.getByTestId('referral-publication')).toHaveTextContent('雪乡文旅（样板） · 朋友 11月25日合格')
    expect(within(reward).getByTestId('referral-reward-name')).toHaveTextContent('20 学分')
    expect(within(reward).getByTestId('referral-reward-line')).toHaveTextContent('平台支付学分')
    expect(within(reward).getByTestId('referral-reward-status')).toHaveTextContent('11月25日已到账')
    expect(screen.getByTestId('referral-see-kudos')).toHaveTextContent('去看平台支付学分')
    expect(screen.getByTestId('referral-see-kudos')).toHaveAttribute('href', '/wallet')
    await expectAccessible()
  })

  it('a referral not rewarded says where it stands in a grey line', async () => {
    server({ view: { ...VIEW, status: 'EXPIRED', rewardedAt: null, redeem: null } })
    window.history.replaceState(null, '', '/referral/r1')
    render(<App />)
    expect(await screen.findByTestId('referral-status')).toHaveTextContent('未合格，已结束')
    expect(screen.queryByTestId('referral-reward')).toBeNull()
    await waitFor(() => expect(screen.queryByTestId('referral-show-pass')).toBeNull())
  })
})
