import { changeLanguage } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { FeedCard } from '../play'
import { FeedCardView, paysSomething, RewardText, rewardParts } from './FeedCard'
import './messages'
import { prizeName } from './timeLeft'

afterEach(cleanup)

const AT = '2026-12-02T14:00:00Z'
const HOUR = 3_600_000
const after = (ms: number) => new Date(Date.parse(AT) + ms).toISOString()

/** The two cards of board ① (prototype v209), as the feed's template gives them. */
const PLATFORM = {
  publicationId: 'p1', name: '体验豪华大力吹风机', quizTitle: 'q', introLead: '"3层"丝柔科技', cover: null, video: null,
  kind: 'QUIZ', maxReward: 300, rewardMethod: 'PLATFORM', digitalDelivery: null, digitalDescription: null,
  redeemDescription: null, gainNodes: null, gainAchievement: null, completions: 13, passes: 8, sponsorName: 'cactify0515',
  sponsorCompany: null, sponsorAvatar: null, sponsorCountry: 'CN', startAt: '2026-11-30T00:00:00Z',
  endAt: after(2 * 24 * HOUR + 5 * HOUR + 10 * 60_000), timeLimitSec: 600, questionCount: 5, pickCount: null,
  entryFee: 0, fullScore: 5, sponsorHandle: null,
} as unknown as FeedCard
const PRIZE = {
  ...PLATFORM, publicationId: 'p2', name: '一片叶子背后的山', introLead: '西双版纳的气候、古树茶与台地茶、遮阴树与生物多样性。',
  maxReward: 100, rewardMethod: 'OFFLINE_REDEEM', redeemDescription: '试饮装。到柜台出示领取。\n每人一份。',
  gainNodes: 3, gainAchievement: '古树茶寻访者', completions: 60, passes: 41, sponsorName: '云岭茶舍（样板）',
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
    expect(within(first).getByTestId('feed-card-head')).toHaveTextContent(/^cactify0515·\s?还剩 2 天 5 小时$/)
    expect(within(first).getByTestId('feed-card-left')).not.toHaveAttribute('data-soon')
    expect(within(first).queryByTestId('feed-card-age')).toBeNull()
    const second = card(PRIZE)
    expect(within(second).getByTestId('feed-card-left')).toHaveTextContent('还剩 6 小时')
    expect(within(second).getByTestId('feed-card-left')).toHaveAttribute('data-soon', 'true')
    expect(within(second).getByTestId('feed-card-left')).toHaveClass('text-warning', 'font-semibold')
  })

  it('heads every post with its Sponsor\'s round picture, the official Sponsor\'s too, never the mark (2026-12-15)', () => {
    const official = card({ ...PLATFORM, sponsorCompany: '好好学习吧' } as FeedCard)
    expect(within(official).getByTestId('sponsor-initial')).toHaveTextContent('好')
    expect(within(official).queryByTestId('brand-mark')).toBeNull()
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

  it('puts the reward, who passed and sharing in one row, in that order; no time limit (⑦e, v289)', () => {
    const first = card(PLATFORM, { share: <button type="button">分享</button> })
    const row = within(first).getByTestId('feed-card-facts')
    expect(row).toHaveClass('h-11')
    expect([...row.children].map((e) => e.getAttribute('data-testid'))).toEqual(['feed-card-reward',
      'feed-card-passed', 'feed-card-share'])
    expect(within(first).getByTestId('feed-card-reward')).toHaveTextContent('最高 300 学分')
    expect(within(first).queryByTestId('feed-card-prize-value')).toBeNull()
    expect(within(first).getByTestId('feed-card-passed')).toHaveTextContent('8')
    expect(within(first).getByTestId('feed-card-passed')).toHaveAccessibleName('8 人合格')
    // The time limit is on the start page only (12-19).
    expect(within(first).queryByTestId('feed-card-time-limit')).toBeNull()
    expect(first).not.toHaveTextContent('10 分')
  })

  it('names a prize by the first sentence of what the sponsor wrote, and what it is worth', () => {
    const second = card(PRIZE)
    expect(within(second).getByTestId('feed-card-method')).toHaveAttribute('data-method', 'OFFLINE_REDEEM')
    expect(within(second).getByTestId('feed-card-reward-text')).toHaveTextContent(/^试饮装$/)
    expect(within(second).getByTestId('feed-card-prize-value')).toHaveTextContent('· 值 100 学分')
    expect(within(second).getByTestId('feed-card-passed')).toHaveAccessibleName('41 人合格')
    // A digital prize the same way; an entry fee after what it pays (Q88b).
    const digital = card({ ...PRIZE, publicationId: 'p3', rewardMethod: 'DIGITAL_PRIZE', redeemDescription: null,
      digitalDescription: 'Coffee voucher! Use it online.', entryFee: 20 } as FeedCard)
    expect(within(digital).getByTestId('feed-card-reward-text')).toHaveTextContent(/^Coffee voucher$/)
    expect(within(digital).getByTestId('feed-card-prize-value')).toHaveTextContent('· 值 100 学分 · 报名费 20 学分')
    // A survey says what answering earns.
    const survey = card({ ...PLATFORM, publicationId: 'p4', kind: 'SURVEY', maxReward: 10 } as FeedCard)
    expect(within(survey).getByTestId('feed-card-reward-text')).toHaveTextContent('作答得 10 学分')
  })

  it('says 新 for a quiz nobody has passed yet, never 👥0 (①, v290)', () => {
    const fresh = card({ ...PLATFORM, publicationId: 'pn', passes: 0, completions: 0 } as unknown as FeedCard)
    expect(within(fresh).queryByTestId('feed-card-passed')).toBeNull()
    const tag = within(fresh).getByTestId('feed-card-new')
    expect(tag).toHaveTextContent(/^新$/)
    expect(tag).toHaveAccessibleName('新的知识问答，还没有人合格')
    expect(tag).toHaveClass('bg-primary/10', 'text-primary', 'h-5', 'text-[12px]', 'font-bold')
    expect(within(card(PLATFORM)).queryByTestId('feed-card-new')).toBeNull()
  })

  it('says the open time in the three forms of ⑦e, as the start page does', () => {
    expect(within(card({ ...PLATFORM, publicationId: 'pa', endAt: null } as unknown as FeedCard))
      .getByTestId('feed-card-left')).toHaveTextContent(/^长期开放$/)
    expect(within(card({ ...PLATFORM, publicationId: 'pu', endAt: '2026-12-14T03:00:00Z' } as unknown as FeedCard))
      .getByTestId('feed-card-left')).toHaveTextContent(/^截止 12月14日$/)
  })

  it('says no amount for a quiz that pays nothing (⑦c: never "最高 0 学分")', () => {
    // ①e: lights a node: no reward item at all, the row begins with who answered, the node's line as ever.
    const free = { ...PLATFORM, publicationId: 'p0', maxReward: 0, gainNodes: 1 } as unknown as FeedCard
    const view = card(free)
    expect(within(view).queryByTestId('feed-card-reward')).toBeNull()
    expect(within(view).queryByTestId('feed-card-no-reward')).toBeNull()
    expect(view).not.toHaveTextContent('最高 0')
    expect(within(view).getByTestId('feed-card-facts').firstElementChild).toHaveAttribute('data-testid', 'feed-card-passed')
    expect(view).toHaveTextContent('点亮 1 个技能点')
    // Nothing paid, nothing lit: "没有奖励" in grey in the reward's place.
    const nothing = card({ ...free, publicationId: 'p00', gainNodes: null } as unknown as FeedCard)
    expect(within(nothing).getByTestId('feed-card-no-reward')).toHaveTextContent('没有奖励')
    expect(within(nothing).getByTestId('feed-card-no-reward')).toHaveClass('text-muted-foreground')
    expect(nothing).not.toHaveTextContent('最高 0')
    expect(within(view).getByTestId('feed-card-passed')).toBeInTheDocument()
    expect(within(view).queryByTestId('feed-card-time-limit')).toBeNull()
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

/** Board ①v (taker canvas v304): a video publication's card, as the feed's template gives it (Q127 §3.2). */
const VIDEO = {
  ...PLATFORM, publicationId: 'v1', kind: 'VIDEO', name: '怎样把好好学习吧放到手机桌面', quizTitle: '怎样把好好学习吧放到手机桌面',
  introLead: '在浏览器里打开，点「分享」，再点「添加到主屏幕」。', video: 'https://www.youtube.com/embed/abc', videoDurationSec: 48,
  videoVertical: false, maxReward: 0, rewardMethod: 'NONE', completions: 0, passes: 0, sponsorName: null,
  sponsorCompany: '好好学习吧平台官方', startAt: '2026-12-20T03:00:00Z', endAt: '2027-12-21T03:00:00Z', timeLimitSec: 0,
  questionCount: 0, fullScore: 0, quizId: null, gainNodes: null, gainAchievement: null,
} as unknown as FeedCard

describe('a video publication\'s card (Q127, board ①v)', () => {
  beforeAll(() => changeLanguage('zh'))
  afterAll(() => changeLanguage('en'))

  it('says the sponsor and the day it was published, not how long it is open', () => {
    const post = card(VIDEO, { at: '2026-12-22T05:00:00Z' })
    expect(post).toHaveAttribute('data-kind', 'VIDEO')
    expect(within(post).getByTestId('feed-card-head')).toHaveTextContent(/^好好学习吧平台官方·\s?12月20日$/)
    expect(within(post).queryByTestId('feed-card-left')).toBeNull()
  })

  it('has the title, the one line, the video with its length, then a row with sharing alone', () => {
    const post = card(VIDEO, { videoHref: '/?v=v1', share: <button type="button">分享</button> })
    expect(within(post).getByTestId('feed-card-name')).toHaveTextContent('怎样把好好学习吧放到手机桌面')
    expect(within(post).getByTestId('feed-card-intro')).toHaveTextContent('在浏览器里打开，点「分享」，再点「添加到主屏幕」。')
    expect(within(post).getByTestId('feed-card-length')).toHaveTextContent('0:48')
    const facts = within(post).getByTestId('feed-card-facts')
    expect(facts).toHaveClass('h-11')
    expect(facts).toHaveTextContent(/^分享$/)
    for (const id of ['feed-card-reward', 'feed-card-no-reward', 'feed-card-new', 'feed-card-passed', 'feed-card-gains',
      'feed-card-method', 'feed-card-survey']) {
      expect(within(post).queryByTestId(id), id).toBeNull()
    }
  })

  it('is as tall as a quiz\'s card without the line of what passing lights', () => {
    // The same rows: head, words, picture, the 44 px row; the padding under it as a card with nothing lit.
    const video = card(VIDEO)
    const quiz = card({ ...PLATFORM, video: VIDEO.video, videoDurationSec: 48 } as FeedCard)
    const rows = (post: HTMLElement) => [...post.lastElementChild!.children].map((row) => row.getAttribute('data-testid'))
    expect(rows(video)).toEqual(rows(quiz))
    expect(video.lastElementChild).toHaveClass('pb-1')
  })

  it('opens the video mode from its words and its picture alike: it has no start page', () => {
    const post = card(VIDEO, { videoHref: '/?v=v1' })
    expect(within(post).getByTestId('feed-card-link')).toHaveAttribute('href', '/?v=v1')
    expect(within(post).getByTestId('feed-card-picture')).toHaveAttribute('href', '/?v=v1')
  })

  it('says the day in the other two languages', async () => {
    await changeLanguage('ja')
    expect(within(card(VIDEO, { at: '2026-12-22T05:00:00Z' })).getByTestId('feed-card-date')).toHaveTextContent('12月20日')
    await changeLanguage('en')
    expect(within(card(VIDEO, { at: '2026-12-22T05:00:00Z' })).getByTestId('feed-card-date')).toHaveTextContent('Dec 20')
    expect(within(card(VIDEO, { at: '2027-01-03T05:00:00Z' })).getByTestId('feed-card-date')).toHaveTextContent('Dec 20, 2026')
    await changeLanguage('zh')
  })

  it('is accessible in both appearances', async () => {
    card(VIDEO, { videoHref: '/?v=v1' })
    await expectAccessible()
  })
})

describe('prizeName (Q121a)', () => {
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
