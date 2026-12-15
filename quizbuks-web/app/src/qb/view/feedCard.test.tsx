import { changeLanguage } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { FeedCard } from '../play'
import { FeedCardView, paysSomething, RewardText, rewardParts } from './FeedCard'
import './messages'
import { prizeName, timeLeft } from './timeLeft'

afterEach(cleanup)

const AT = '2026-12-02T14:00:00Z'
const HOUR = 3_600_000
const after = (ms: number) => new Date(Date.parse(AT) + ms).toISOString()

/** The two cards of board ① (prototype v209), as the feed's template gives them. */
const PLATFORM = {
  publicationId: 'p1', name: '体验豪华大力吹风机', quizTitle: 'q', introLead: '"3层"丝柔科技', cover: null, video: null,
  kind: 'QUIZ', maxReward: 300, rewardMethod: 'PLATFORM', digitalDelivery: null, digitalDescription: null,
  redeemDescription: null, gainNodes: null, gainAchievement: null, completions: 8, sponsorName: 'cactify0515',
  sponsorCompany: null, sponsorAvatar: null, sponsorCountry: 'CN', startAt: '2026-11-30T00:00:00Z',
  endAt: after(2 * 24 * HOUR + 5 * HOUR + 10 * 60_000), timeLimitSec: 600, questionCount: 5, pickCount: null,
  entryFee: 0, fullScore: 5, sponsorHandle: null,
} as unknown as FeedCard
const PRIZE = {
  ...PLATFORM, publicationId: 'p2', name: '一片叶子背后的山', introLead: '西双版纳的气候、古树茶与台地茶、遮阴树与生物多样性。',
  maxReward: 100, rewardMethod: 'OFFLINE_REDEEM', redeemDescription: '试饮装。到柜台出示领取。\n每人一份。',
  gainNodes: 3, gainAchievement: '古树茶寻访者', completions: 41, sponsorName: '云岭茶舍（样板）',
  endAt: after(6 * HOUR + 30 * 60_000), timeLimitSec: 300,
} as unknown as FeedCard

function card(view: FeedCard, props: Partial<Parameters<typeof FeedCardView>[0]> = {}) {
  render(<ul><FeedCardView card={view} href={`/p/${view.publicationId}`} at={AT} {...props} /></ul>)
  return screen.getAllByTestId('feed-card').at(-1)!
}

describe('a card of the home (Q121a, board ①)', () => {
  beforeAll(() => changeLanguage('zh'))
  afterAll(() => changeLanguage('en'))

  it('says the sponsor and how long is left; under a day in the warning colour', () => {
    const first = card(PLATFORM)
    expect(within(first).getByTestId('feed-card-head')).toHaveTextContent(/^cactify0515·\s?还剩 2天5小时$/)
    expect(within(first).getByTestId('feed-card-left')).not.toHaveAttribute('data-soon')
    expect(within(first).queryByTestId('feed-card-age')).toBeNull()
    const second = card(PRIZE)
    expect(within(second).getByTestId('feed-card-left')).toHaveTextContent('还剩 6小时')
    expect(within(second).getByTestId('feed-card-left')).toHaveAttribute('data-soon', 'true')
    expect(within(second).getByTestId('feed-card-left')).toHaveClass('text-warning', 'font-semibold')
  })

  it('heads the official Sponsor\'s post with the platform\'s mark, as its page (Q126); others by their initial', () => {
    const official = card({ ...PLATFORM, sponsorCompany: '好好学习吧', officialPublisher: true } as FeedCard)
    expect(within(official).getByTestId('brand-mark')).toBeInTheDocument()
    expect(within(official).queryByTestId('sponsor-initial')).toBeNull()
    const other = card(PRIZE)
    expect(within(other).getByTestId('sponsor-initial')).toHaveTextContent('云')
    expect(within(other).queryByTestId('brand-mark')).toBeNull()
  })

  it('never draws an empty circle: a blank company is the quiz\'s initial', () => {
    const blank = card({ ...PRIZE, sponsorCompany: ' ', sponsorName: null } as FeedCard)
    expect(within(blank).getByTestId('sponsor-initial')).toHaveTextContent('一')
  })

  it('has the name whole with the progress tag after it, then two lines of the introduction', () => {
    const view = card(PLATFORM, { badge: '答题中' })
    expect(within(view).getByTestId('feed-card-name')).toHaveTextContent('体验豪华大力吹风机 答题中')
    expect(within(view).getByTestId('feed-card-name')).not.toHaveClass('truncate', 'line-clamp-2')
    expect(within(view).getByTestId('feed-card-badge')).toHaveTextContent('答题中')
    expect(within(view).getByTestId('feed-card-intro')).toHaveTextContent('"3层"丝柔科技')
    expect(within(view).getByTestId('feed-card-intro')).toHaveClass('line-clamp-2')
    expect(within(card(PRIZE)).queryByTestId('feed-card-badge')).toBeNull()
  })

  it('puts the reward, who answered, the time limit and sharing in one row, in that order', () => {
    const first = card(PLATFORM, { share: <button type="button">分享</button> })
    const row = within(first).getByTestId('feed-card-facts')
    expect(row).toHaveClass('h-11')
    expect([...row.children].map((e) => e.getAttribute('data-testid'))).toEqual(['feed-card-reward',
      'feed-card-completions', 'feed-card-time-limit', 'feed-card-share'])
    expect(within(first).getByTestId('feed-card-reward')).toHaveTextContent('最高 300 学分')
    expect(within(first).queryByTestId('feed-card-prize-value')).toBeNull()
    expect(within(first).getByTestId('feed-card-completions')).toHaveTextContent('8')
    expect(within(first).getByTestId('feed-card-completions')).toHaveAccessibleName('8 人答过')
    expect(within(first).getByTestId('feed-card-time-limit')).toHaveTextContent('10 分')
    expect(within(first).getByTestId('feed-card-time-limit')).toHaveAccessibleName('答题时限 10 分钟')
  })

  it('names a prize by the first sentence of what the sponsor wrote, and what it is worth', () => {
    const second = card(PRIZE)
    expect(within(second).getByTestId('feed-card-method')).toHaveAttribute('data-method', 'OFFLINE_REDEEM')
    expect(within(second).getByTestId('feed-card-reward-text')).toHaveTextContent(/^试饮装$/)
    expect(within(second).getByTestId('feed-card-prize-value')).toHaveTextContent('· 值 100 学分')
    expect(within(second).getByTestId('feed-card-completions')).toHaveAccessibleName('41 人答过')
    expect(within(second).getByTestId('feed-card-time-limit')).toHaveTextContent('5 分')
    // A digital prize the same way; an entry fee after what it pays (Q88b).
    const digital = card({ ...PRIZE, publicationId: 'p3', rewardMethod: 'DIGITAL_PRIZE', redeemDescription: null,
      digitalDescription: 'Coffee voucher! Use it online.', entryFee: 20 } as FeedCard)
    expect(within(digital).getByTestId('feed-card-reward-text')).toHaveTextContent(/^Coffee voucher$/)
    expect(within(digital).getByTestId('feed-card-prize-value')).toHaveTextContent('· 值 100 学分 · 报名费 20 学分')
    // A survey says what answering earns.
    const survey = card({ ...PLATFORM, publicationId: 'p4', kind: 'SURVEY', maxReward: 10 } as FeedCard)
    expect(within(survey).getByTestId('feed-card-reward-text')).toHaveTextContent('作答得 10 学分')
  })

  it('says no amount for a quiz that pays nothing (⑦c: never "最高 0 学分")', () => {
    // ①e: lights a node: no reward item at all, the row begins with who answered, the node's line as ever.
    const free = { ...PLATFORM, publicationId: 'p0', maxReward: 0, gainNodes: 1 } as unknown as FeedCard
    const view = card(free)
    expect(within(view).queryByTestId('feed-card-reward')).toBeNull()
    expect(within(view).queryByTestId('feed-card-no-reward')).toBeNull()
    expect(view).not.toHaveTextContent('最高 0')
    expect(within(view).getByTestId('feed-card-facts').firstElementChild).toHaveAttribute('data-testid', 'feed-card-completions')
    expect(view).toHaveTextContent('点亮 1 个技能点')
    // Nothing paid, nothing lit: "没有奖励" in grey in the reward's place.
    const nothing = card({ ...free, publicationId: 'p00', gainNodes: null } as unknown as FeedCard)
    expect(within(nothing).getByTestId('feed-card-no-reward')).toHaveTextContent('没有奖励')
    expect(within(nothing).getByTestId('feed-card-no-reward')).toHaveClass('text-muted-foreground')
    expect(nothing).not.toHaveTextContent('最高 0')
    expect(within(view).getByTestId('feed-card-completions')).toBeInTheDocument()
    expect(within(view).getByTestId('feed-card-time-limit')).toBeInTheDocument()
    const t = (key: string) => key
    expect(rewardParts(free, t)).toEqual({ reward: '', after: [] })
    expect(rewardParts({ ...free, kind: 'SURVEY' } as unknown as FeedCard, t).reward).toBe('')
    // A prize is still named when it is worth nothing in Kudos.
    expect(rewardParts({ ...PRIZE, maxReward: 0 } as unknown as FeedCard, t).reward).toBe('试饮装')
    render(<RewardText card={free} />)
    expect(screen.queryByTestId('feed-card-reward-text')).toBeNull()
    expect([paysSomething(0), paysSomething('0'), paysSomething(null), paysSomething(1)]).toEqual([false, false, false, true])
  })

  it('says "No reward" and "報酬なし" in the other two languages (①e)', async () => {
    const nothing = { ...PLATFORM, publicationId: 'p01', maxReward: 0 } as unknown as FeedCard
    for (const [language, words] of [['en', 'No reward'], ['ja', '報酬なし']] as const) {
      await changeLanguage(language)
      const view = card({ ...nothing, publicationId: `p01-${language}` } as unknown as FeedCard)
      expect(within(view).getByTestId('feed-card-no-reward')).toHaveTextContent(words)
      expect(within(view).queryByText(/Up to 0|最大 0|0 Kudos/)).toBeNull()
    }
    await changeLanguage('zh')
  })

  it('says what passing lights in the brand colour, and nothing once it is lit', () => {
    const second = card(PRIZE)
    expect(within(second).getByTestId('feed-card-gains')).toHaveTextContent('点亮 3 个技能点 · 成就「古树茶寻访者」')
    expect(within(second).getByTestId('feed-card-gains')).toHaveClass('text-primary', 'font-semibold')
    const nodeOnly = card({ ...PRIZE, publicationId: 'p5', gainNodes: 1, gainAchievement: null } as FeedCard)
    expect(within(nodeOnly).getByTestId('feed-card-gains')).toHaveTextContent(/^点亮 1 个技能点$/)
    expect(within(card(PLATFORM)).queryByTestId('feed-card-gains')).toBeNull()
  })

  it('shows no time left in a preview (no now), nor once the quiz has ended', async () => {
    expect(within(card(PLATFORM, { at: undefined, href: null })).queryByTestId('feed-card-left')).toBeNull()
    expect(within(card({ ...PLATFORM, publicationId: 'p6', endAt: after(-60_000) } as FeedCard)).queryByTestId('feed-card-left'))
      .toBeNull()
    cleanup()
    card(PRIZE, { badge: '答题中', share: <button type="button">分享</button> })
    await expectAccessible()
  })
})

describe('timeLeft and prizeName (Q121a)', () => {
  it('counts down in days and hours, hours, then minutes; never rounds up', () => {
    expect(timeLeft(after(2 * 24 * HOUR + 5 * HOUR + 59 * 60_000), AT)).toEqual({ unit: 'daysHours', days: 2, hours: 5, soon: false })
    expect(timeLeft(after(3 * 24 * HOUR + 30 * 60_000), AT)).toEqual({ unit: 'days', count: 3, soon: false })
    expect(timeLeft(after(24 * HOUR), AT)).toEqual({ unit: 'days', count: 1, soon: false })
    expect(timeLeft(after(24 * HOUR - 1), AT)).toEqual({ unit: 'hours', count: 23, soon: true })
    expect(timeLeft(after(59 * 60_000 + 59_000), AT)).toEqual({ unit: 'minutes', count: 59, soon: true })
    expect(timeLeft(after(10_000), AT)).toEqual({ unit: 'minutes', count: 1, soon: true })
    expect(timeLeft(after(0), AT)).toBeNull()
    expect(timeLeft(null, AT)).toBeNull()
    expect(timeLeft(after(HOUR), undefined)).toBeNull()
    expect(timeLeft('soon', AT)).toBeNull()
  })

  it('takes the first line, up to its first full stop', () => {
    expect(prizeName('试饮装。到柜台出示领取。')).toBe('试饮装')
    expect(prizeName('一杯咖啡\n在柜台领取')).toBe('一杯咖啡')
    expect(prizeName('A 1.5 kg bag of beans. At the counter.')).toBe('A 1.5 kg bag of beans')
    expect(prizeName('Free espresso!')).toBe('Free espresso')
    expect(prizeName('お試しセット！店頭で')).toBe('お試しセット')
    expect(prizeName('  ')).toBeNull()
    expect(prizeName('。')).toBeNull()
    expect(prizeName(null)).toBeNull()
  })
})
