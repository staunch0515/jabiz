import { changeLanguage } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { PublicationView } from '../play'
import type { Tier } from '../play'
import { PublicationContent } from './PublicationContent'
import { scoreBands } from './startPage'
import { prizeNamed } from './prize'
import './messages'

afterEach(cleanup)
beforeAll(async () => {
  await changeLanguage('zh')
})
afterAll(async () => {
  await changeLanguage('en')
})

/** The prototype's "now" (2026-12-02 14:00 in Tokyo), and the leaf ending at 20:00 the same day. */
const NOW = Date.parse('2026-12-02T05:00:00Z')

/** Board ② (Q121b): the tea-house's quiz on its leaf, close to the board's data. */
const VIEW = {
  publicationId: 'p1', name: '认识普洱茶：从一片叶子开始', quizTitle: '普洱茶入门', cover: null, watchRequired: false,
  videoDurationSec: null, kind: 'QUIZ', intro: '看完两分钟的视频，答 5 道题。', materials: [
    { no: 1, kind: 'VIDEO_LINK', title: '一片叶子的旅程', description: null, url: 'https://www.youtube.com/watch?v=abcdefghijk',
      body: null, image: null },
    { no: 2, kind: 'PDF', title: '普洱茶小手册', description: '8 页', url: null, body: null, image: null, file: 'f1' },
    { no: 3, kind: 'ARTICLE', title: '冲泡的水温', description: null, url: null, body: '九十五度', image: null },
    { no: 4, kind: 'LINK', title: '茶园地图', description: null, url: 'https://example.com/map', body: null, image: null },
  ], status: 'LIVE', startAt: '2026-11-25T00:00:00Z', endAt: '2026-12-02T11:00:00Z', timeLimitSec: 300,
  questionCount: 5, pickCount: null, fullScore: 100, passScore: 60, maxReward: '300', rewardMethod: 'OFFLINE_REDEEM',
  redeemDescription: '店内任选一杯茶饮。限本店使用', digitalDelivery: null, digitalDescription: null,
  sponsorName: '李', sponsorCompany: '云岭茶舍（样板）', sponsorHeadline: '每天现泡的云南茶', sponsorAvatar: null,
  sponsorCountry: null, completions: 60, passes: 41, audience: 'PUBLIC',
  treeId: 'tr1', treeName: { zh: '茶叶知识' }, treeNodeId: 'n1', nodeName: { zh: '普洱茶' }, nodeLit: false,
  nodesInTree: 12, litInTree: 3, achievementId: 'a1', achievementName: { zh: '普洱入门' }, achievementIssuer: '云岭茶舍（样板）',
  winners: 9, maxWinners: 50, pointsEach: 20, shuffleQuestions: true, entryFee: 0,
} as unknown as PublicationView

const TIERS = [
  { seq: 1, fromScore: 60, toScore: 80, reward: '100' },
  { seq: 2, fromScore: 100, toScore: 100, reward: '300' },
] as unknown as Tier[]

function page(view: PublicationView = VIEW, props: Partial<Parameters<typeof PublicationContent>[0]> = {}) {
  return render(<PublicationContent publication={view} tiers={TIERS} now={NOW} video={() => <div data-testid="video" />}
    achievementHolders={23} links={{ skills: '/maps/tr1', achievement: '/maps/tr1' }} {...props} />)
}

describe('the start page (Q121b, board ②)', () => {
  it('writes the series and issue as the author row\'s second line in place of the slogan (P25)', () => {
    page({ ...VIEW, series: '一叶一山', issueNo: 3 })
    expect(screen.getByTestId('detail-sponsor-slogan')).toHaveTextContent(/^一叶一山 · 第 3 期$/)
  })

  it('has, in order, the author row, the name, the whole introduction and the time line', () => {
    page(VIEW, { more: <button type="button" data-testid="more">···</button> })
    const content = screen.getByTestId('detail-content')
    const order = ['detail-author-row', 'detail-name', 'detail-intro', 'detail-time', 'detail-materials', 'detail-reward',
      'detail-rules-section'].map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(within(content).getAllByTestId('detail-divider')).toHaveLength(3)
    // The Sponsor's name and slogan (decision 1), the "···" at the row's end.
    expect(screen.getByTestId('detail-sponsor')).toHaveTextContent('云岭茶舍（样板）')
    expect(screen.getByTestId('detail-sponsor-slogan')).toHaveTextContent('每天现泡的云南茶')
    expect(within(screen.getByTestId('detail-author-row')).getByTestId('more')).toBeInTheDocument()
    expect(screen.getByTestId('detail-name')).toHaveTextContent('认识普洱茶：从一片叶子开始')
    expect(screen.getByTestId('detail-name')).toHaveClass('text-[21px]', 'font-bold')
    // The whole introduction: no "show more".
    expect(screen.getByTestId('detail-intro')).toHaveTextContent('看完两分钟的视频，答 5 道题。')
    expect(screen.queryByRole('button', { name: /展开|更多内容/ })).toBeNull()
    // ⑦e (v289): one name only; a publication of one quiz never repeats its quiz's title under its own (TextRules).
    expect(document.body).not.toHaveTextContent('普洱茶入门')
    // "还剩 6 小时 · …截止 · 41 人合格" (⑦e: a space between number and unit; the Takers who passed, not the
    // submissions), what is left in the warning colour under a day.
    const left = screen.getByTestId('detail-left')
    expect(left).toHaveTextContent(/^还剩 6 小时$/)
    expect(left).toHaveClass('text-warning')
    expect(screen.getByTestId('detail-ends')).toHaveTextContent('截止')
    expect(screen.getByTestId('detail-passed')).toHaveTextContent('41 人合格')
  })

  it('has no tabs, no language to choose and nothing about watching the video first', () => {
    page()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByTestId('detail-languages')).toBeNull()
    expect(document.body).not.toHaveTextContent(/看完视频|答题语言/)
  })

  it('leads with the video and its title, then one other material and "还有 2 个资料"', async () => {
    page()
    expect(within(screen.getByTestId('detail-hero')).getByTestId('video')).toBeInTheDocument()
    expect(screen.getByTestId('detail-hero-title')).toHaveTextContent('一片叶子的旅程')
    const materials = within(screen.getByTestId('materials'))
    expect(materials.getAllByTestId('material')).toHaveLength(1)
    expect(materials.getByTestId('material-title')).toHaveTextContent('普洱茶小手册')
    expect(materials.getByTestId('material-meta')).toHaveTextContent('PDF · 8 页')
    const more = materials.getByTestId('materials-more')
    expect(more).toHaveTextContent('还有 2 个资料')
    await userEvent.click(more)
    expect(within(screen.getByTestId('materials')).getAllByTestId('material').map((m) => m.dataset.kind))
      .toEqual(['PDF', 'ARTICLE', 'LINK'])
  })

  it('㊹: a quiz of the platform\'s map is headed with its publishing Sponsor\'s round picture, never the mark (2026-12-15)', () => {
    const { unmount } = page(VIEW, { official: { tagline: 'Official', openEnded: '', noReward: '', gates: [] } })
    const row = screen.getByTestId('detail-author-row')
    expect(within(row).queryByTestId('brand-mark')).toBeNull()
    expect(within(row).getByTestId('sponsor-initial')).toHaveClass('rounded-full')
    unmount()
    page(VIEW)
    expect(within(screen.getByTestId('detail-author-row')).queryByTestId('brand-mark')).toBeNull()
  })

  it('Q126 (②): a quiz paying nothing that lights a skill point lists that, without the "没有奖励" band row', () => {
    page({ ...VIEW, maxReward: '0', rewardMethod: 'PLATFORM', retakes: true } as PublicationView,
      { tiers: [{ fromScore: 0, toScore: 100, reward: '0' }] as unknown as Parameters<typeof PublicationContent>[0]['tiers'] })
    expect(screen.getByTestId('detail-reward')).toHaveTextContent('普洱茶')
    expect(screen.queryByTestId('detail-tiers')).toBeNull()
    expect(screen.getByTestId('detail-reward')).not.toHaveTextContent('没有奖励')
    expect(screen.getByTestId('detail-rule-tries')).toHaveTextContent('没合格可以再挑战，次数不限')
  })

  it('says what a pass earns: the prize, the skill point it lights and the node\'s achievement', () => {
    page()
    const outcome = screen.getByTestId('detail-outcome')
    expect(outcome).toHaveClass('bg-qb-reward/15')
    expect(within(outcome).getByRole('heading')).toHaveTextContent('合格后你会得到')
    expect(screen.getByTestId('detail-outcome-prize-first')).toHaveTextContent('店内任选一杯茶饮 · 值 300 学分')
    expect(screen.getByTestId('detail-outcome-prize-second')).toHaveTextContent('到店兑换 · 已有 9 人获得 · 还剩 41 份')
    expect(screen.getByTestId('detail-outcome-skills-first')).toHaveTextContent('点亮 1 个技能点')
    expect(screen.getByTestId('detail-outcome-skills-second')).toHaveTextContent('茶叶知识：普洱茶 · 你已点亮 3/12')
    expect(screen.getByTestId('detail-outcome-achievement-first')).toHaveTextContent('成就「普洱入门」')
    expect(screen.getByTestId('detail-outcome-achievement-second')).toHaveTextContent('云岭茶舍（样板）颁发 · 已有 23 人得到')
    expect(screen.getByTestId('detail-outcome-skills')).toHaveAttribute('href', '/maps/tr1')
  })

  it('names a digital prize by its name, with or without its optional how-to-use text (2026-12-16)', () => {
    const digital = { ...VIEW, rewardMethod: 'DIGITAL_PRIZE', redeemDescription: null, digitalDelivery: 'POOL',
      prizeName: '视频会员 1 个月' }
    for (const digitalDescription of [null, '', '登录后在「兑换」中输入。30 天内有效']) {
      page({ ...digital, digitalDescription } as unknown as PublicationView)
      expect(screen.getByTestId('detail-outcome-prize-first')).toHaveTextContent(/^视频会员 1 个月 · 值 300 学分$/)
      expect(screen.getByTestId('detail-outcome-prize-second')).toHaveTextContent(/^在 App 里打开 · 已有 9 人获得 · 还剩 41 份$/)
      // The card has the name and the way, never an empty block for the description.
      expect(screen.getByTestId('detail-outcome').querySelectorAll(':scope span:empty, :scope p:empty')).toHaveLength(0)
      // Board ②d: a written how-to-use is shown under the prize, a blank one leaves no block.
      if (digitalDescription) {
        expect(screen.getByTestId('detail-prize-notes')).toHaveTextContent(/^使用说明登录后在「兑换」中输入。30 天内有效$/)
      } else {
        expect(screen.queryByTestId('detail-prize-notes')).toBeNull()
      }
      cleanup()
    }
  })

  describe('the prize notes (board ②d PrizeNotes, taker canvas v283)', () => {
    const LONG = '在春季茶博会 B 馆 12 号展位出示领奖码领取，每人限 1 份。\n展会期间每天 10:00–18:00 可领；领奖码 30 天内有效。'
    const tall = (height: number) => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true,
        get(this: HTMLElement) { return this.dataset.testid === 'detail-prize-notes-text' ? height : 0 } })
      return () => descriptor ? Object.defineProperty(HTMLElement.prototype, 'scrollHeight', descriptor)
        : delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight
    }

    it('shows where to collect a prize under it, titled, the Sponsor’s text with its line breaks, all of it when short', async () => {
      page({ ...VIEW, redeemDescription: '出示领奖码领取。\n每人限 1 份。' } as PublicationView)
      const prize = screen.getByTestId('detail-outcome-prize')
      const notes = within(prize).getByTestId('detail-prize-notes')
      expect(notes.tagName).toBe('DIV')
      expect(notes).toHaveAttribute('data-kind', 'redeem')
      expect(notes).toHaveTextContent(/^领取地点与说明出示领奖码领取。\s*每人限 1 份。$/)
      expect(within(notes).getByTestId('detail-prize-notes-text').textContent).toBe('出示领奖码领取。\n每人限 1 份。')
      expect(within(notes).getByTestId('detail-prize-notes-text')).toHaveClass('whitespace-pre-line', 'line-clamp-3')
      expect(notes.querySelector('a')).toBeNull()
      expect(within(notes).queryByTestId('detail-prize-notes-toggle')).toBeNull()
      await expectAccessible()
    })

    it('shows three lines of a long text, the whole block opening it in place and closing it again', async () => {
      const restore = tall(200)
      try {
        page({ ...VIEW, redeemDescription: LONG } as PublicationView)
        const notes = screen.getByTestId('detail-prize-notes')
        expect(notes.tagName).toBe('BUTTON')
        expect(notes).toHaveAttribute('aria-expanded', 'false')
        expect(within(notes).getByTestId('detail-prize-notes-toggle')).toHaveTextContent(/^展开全文$/)
        expect(within(notes).getByTestId('detail-prize-notes-text')).toHaveClass('line-clamp-3')
        await expectAccessible()
        const before = window.location.href
        await userEvent.click(notes)
        expect(notes).toHaveAttribute('aria-expanded', 'true')
        expect(within(notes).getByTestId('detail-prize-notes-text')).not.toHaveClass('line-clamp-3')
        expect(within(notes).getByTestId('detail-prize-notes-toggle')).toHaveTextContent(/^收起$/)
        expect(window.location.href).toBe(before)
        expect(screen.queryByRole('dialog')).toBeNull()
        await expectAccessible()
        await userEvent.click(notes)
        expect(notes).toHaveAttribute('aria-expanded', 'false')
        expect(within(notes).getByTestId('detail-prize-notes-text')).toHaveClass('line-clamp-3')
      } finally {
        restore()
      }
    })

    it('titles a digital prize’s notes “使用说明” and shows none for a platform reward', () => {
      page({ ...VIEW, rewardMethod: 'DIGITAL_PRIZE', redeemDescription: null, digitalDelivery: 'POOL',
        digitalDescription: '合格后兑换码会出现在「奖品」里。' } as unknown as PublicationView)
      expect(screen.getByTestId('detail-prize-notes')).toHaveAttribute('data-kind', 'digital')
      expect(screen.getByTestId('detail-prize-notes')).toHaveTextContent(/^使用说明合格后兑换码会出现在「奖品」里。$/)
      cleanup()
      page({ ...VIEW, rewardMethod: 'PLATFORM', redeemDescription: '店内', digitalDescription: '码' } as unknown as PublicationView)
      expect(screen.queryByTestId('detail-prize-notes')).toBeNull()
    })
  })

  it('⑦c rule 2: says nobody yet in words, not 「已有 0 人获得」; none left once all are won', () => {
    page({ ...VIEW, winners: 0 }, { achievementHolders: 0 })
    expect(screen.getByTestId('detail-outcome-prize-second')).toHaveTextContent('到店兑换 · 还没有人获得 · 还剩 50 份')
    expect(screen.getByTestId('detail-outcome-achievement-second')).toHaveTextContent('云岭茶舍（样板）颁发 · 还没有人得到')
    cleanup()
    page({ ...VIEW, winners: 50 })
    expect(screen.getByTestId('detail-outcome-prize-second')).toHaveTextContent('到店兑换 · 已有 50 人获得 · 奖品已发完')
  })

  it('hides the skill point and the achievement once the node is lit, and both without a node', () => {
    page({ ...VIEW, nodeLit: true } as PublicationView)
    expect(screen.queryByTestId('detail-outcome-skills')).toBeNull()
    expect(screen.queryByTestId('detail-outcome-achievement')).toBeNull()
    expect(screen.getByTestId('detail-outcome-prize')).toBeInTheDocument()
    cleanup()
    page({ ...VIEW, treeId: null, treeNodeId: null, nodeName: null, achievementId: null, achievementName: null } as unknown as PublicationView)
    expect(screen.queryByTestId('detail-outcome-skills')).toBeNull()
    expect(screen.queryByTestId('detail-outcome-achievement')).toBeNull()
  })

  it('lists the score bands highest first, the band under the lowest earning nothing, then how to collect', () => {
    page()
    const rows = within(screen.getByTestId('detail-tiers')).getAllByRole('term').map((term) => term.parentElement!)
    expect(rows.map((row) => row.textContent)).toEqual([
      '100 分店内任选一杯茶饮（值 300\u00a0学分）',
      '60 – 80 分店内任选一杯茶饮（值 100\u00a0学分）',
      '0 – 40 分没有奖励',
      '怎么领到店扫柜台二维码，或出示领奖码',
    ])
    expect(rows[2]).toHaveAttribute('data-none', 'true')
  })

  it('says 「1 point」 in English when the pass mark is 1, 「2 points」 at 2; zh and ja are unchanged', async () => {
    const pass = async (lang: 'zh' | 'ja' | 'en', passScore: number) => {
      await changeLanguage(lang)
      cleanup()
      page({ ...VIEW, passScore, fullScore: 2 })
      return screen.getByTestId('detail-rule-pass').textContent
    }
    try {
      expect(await pass('en', 1)).toContain('1 point (out of 2)')
      expect(await pass('en', 2)).toContain('2 points (out of 2)')
      expect(await pass('zh', 1)).toContain('1 分（满分 2）')
      expect(await pass('zh', 2)).toContain('2 分（满分 2）')
      expect(await pass('ja', 1)).toContain('1 点（満点 2）')
      expect(await pass('ja', 2)).toContain('2 点（満点 2）')
    } finally {
      await changeLanguage('zh')
    }
  })

  it('has the rules: the questions, the pass mark, the time limit and one try', () => {
    page()
    expect(screen.getByTestId('detail-rule-questions')).toHaveTextContent('题目5 题，题目与选项都乱序，每题 20 分')
    expect(screen.getByTestId('detail-rule-pass')).toHaveTextContent('合格60 分（满分 100）')
    expect(screen.getByTestId('detail-rule-time')).toHaveTextContent('时限5 分钟，点开始即计时')
    expect(screen.getByTestId('detail-rule-tries')).toHaveTextContent('机会每人 1 次')
    expect(screen.queryByTestId('detail-entry-fee')).toBeNull()
  })

  it('puts what the App adds where the board has it: products after the materials, the share card in the reward', () => {
    page(VIEW, { extra: { products: <p data-testid="x-products" />, share: <p data-testid="x-share" />,
      rules: <p data-testid="x-rules" /> } })
    expect(screen.getByTestId('detail-reward')).toContainElement(screen.getByTestId('x-share'))
    expect(screen.getByTestId('detail-rules-section')).toContainElement(screen.getByTestId('x-rules'))
    expect(screen.getByTestId('detail-materials').compareDocumentPosition(screen.getByTestId('x-products'))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('sets every value at the right of its label, as the board (T5): the bands, how to collect, the rules', () => {
    page()
    for (const row of [...within(screen.getByTestId('detail-tiers')).getAllByRole('definition'),
      ...within(screen.getByTestId('detail-rules')).getAllByRole('definition')]) {
      expect(row).toHaveClass('text-right')
      expect(row.parentElement).toHaveClass('justify-between', 'py-2.5', 'text-[15px]')
    }
    // The bands' labels in the text's colour, the rules' grey; the prize semibold, "没有奖励" grey.
    const bands = within(screen.getByTestId('detail-tiers')).getAllByRole('term')
    expect(bands[0]).not.toHaveClass('text-muted-foreground')
    expect(within(screen.getByTestId('detail-rules')).getAllByRole('term')[0]).toHaveClass('text-muted-foreground')
    expect(within(screen.getByTestId('detail-tiers')).getAllByRole('definition')[0]).toHaveClass('font-semibold')
    expect(within(screen.getByTestId('detail-tiers')).getAllByRole('definition')[2]).toHaveClass('text-muted-foreground')
  })

  it('splits the box\'s rows by a line and draws the board\'s icons: the rays of a lit point, the medal (T5)', () => {
    page()
    for (const id of ['detail-outcome-prize', 'detail-outcome-skills', 'detail-outcome-achievement']) {
      expect(screen.getByTestId(id)).toHaveClass('border-t', 'py-3')
    }
    expect(screen.getByTestId('detail-outcome')).toHaveClass('px-3.5', 'pt-3.5', 'pb-0.5')
    expect(screen.getByTestId('detail-outcome-skills').querySelector('[data-icon="lit"]')).not.toBeNull()
    expect(screen.getByTestId('detail-outcome-achievement').querySelector('[data-icon="medal"]')).not.toBeNull()
    // The prize's second line in the box's brown; the others grey, each a link with ›.
    expect(screen.getByTestId('detail-outcome-prize-second')).toHaveClass('text-qb-reward-foreground')
    expect(screen.getByTestId('detail-outcome-skills-second')).toHaveClass('text-muted-foreground')
    expect(screen.getByTestId('detail-outcome-achievement-second')).toHaveClass('text-muted-foreground')
    // ② has its 1 px lines between the blocks.
    expect(screen.getAllByTestId('detail-divider').length).toBeGreaterThanOrEqual(3)
  })

  it('reads "–" for what only a publication sets in the console\'s preview, without the time left', () => {
    page({ ...VIEW, passScore: null } as unknown as PublicationView, { draft: true })
    expect(screen.queryByTestId('detail-left')).toBeNull()
    expect(screen.queryByTestId('detail-ends')).toBeNull()
    expect(screen.getByTestId('detail-rule-pass')).toHaveTextContent('– 分')
  })

  it('leaves out the materials and their divider when there are none, so no empty band shows (T5)', () => {
    page({ ...VIEW, materials: [] } as unknown as PublicationView)
    expect(screen.queryByTestId('detail-materials')).toBeNull()
    // The time line, one divider, the reward box: dividers only between blocks that are there.
    const dividers = within(screen.getByTestId('detail-content')).getAllByTestId('detail-divider')
    expect(dividers).toHaveLength(2)
    expect(dividers[0].nextElementSibling).toBe(screen.getByTestId('detail-reward'))
  })

  it('shows the pass mark a draft takes from its latest publication in the console\'s preview (A14)', () => {
    page(VIEW, { draft: true })
    expect(screen.getByTestId('detail-rule-pass')).toHaveTextContent(`${VIEW.passScore} 分`)
    expect(screen.getByTestId('detail-rule-pass')).not.toHaveTextContent('–')
  })

  it('is accessible', async () => {
    const { container } = page()
    await expectAccessible(container)
  })
})

describe('the platform\'s own quiz (Q123a, boards ㊹b ㉕b)', () => {
  /** ㊹b: 成为学者 on the platform's map, no reward, opening 正式身份. */
  const OFFICIAL = { ...VIEW, name: '成为学者', maxReward: '0', rewardMethod: 'PLATFORM', redeemDescription: null,
    completions: 40000, passes: 38520, treeName: { zh: '好好学习吧的技能图' }, nodeName: { zh: '成为学者' },
    achievementName: { zh: '好好学习吧学者' }, achievementIssuer: '好好学习吧平台官方', passScore: 40, fullScore: 50,
    pointsEach: 10, winners: null, maxWinners: null, sponsorCompany: '好好学习吧平台官方' } as unknown as PublicationView
  const WORDS = { tagline: '平台的技能图', openEnded: '长期开放 · 38,520 人合格',
    noReward: '没有奖品和学分', noRewardHint: '平台官方的知识问答只点亮技能点、颁发成就',
    gates: [{ title: '开放：正式身份', hint: '可以答发起方的知识问答、领奖、记学分' }] }

  it('㊹b has no title under its video; ㉕b (no such flag) keeps it, as a Sponsor\'s quiz (㊹e) does (P11b)', () => {
    page(OFFICIAL, { official: { ...WORDS, noVideoCaption: true }, achievementHolders: null })
    expect(within(screen.getByTestId('detail-hero')).getByTestId('video')).toBeInTheDocument()
    expect(screen.queryByTestId('detail-hero-title')).toBeNull()
    cleanup()
    page(OFFICIAL, { official: WORDS, achievementHolders: null })
    expect(screen.getByTestId('detail-hero-title')).toHaveTextContent('一片叶子的旅程')
  })

  it('names its Sponsor as any Sponsor (v277), is always open, lists the gate among the gains and has no reward', () => {
    page(OFFICIAL, { official: WORDS, achievementHolders: null })
    const author = screen.getByTestId('detail-author')
    expect(screen.getByTestId('detail-sponsor')).toHaveTextContent(/^好好学习吧平台官方$/)
    expect(screen.getByTestId('detail-platform-map')).toHaveTextContent(/^平台的技能图$/)
    expect(author).not.toHaveTextContent('官方 ·')
    expect(within(author).getByTestId('sponsor-initial')).toHaveClass('rounded-full')
    expect(within(author).queryByTestId('brand-mark')).toBeNull()
    expect(screen.queryByTestId('detail-sponsor-slogan')).toBeNull()
    expect(screen.getByTestId('detail-open-ended')).toHaveTextContent('长期开放 · 38,520 人合格')
    expect(screen.queryByTestId('detail-left')).toBeNull()
    expect(screen.queryByTestId('detail-ends')).toBeNull()
    // "合格后你会得到": the skill point, what it opens, the achievement, in the board's order.
    const outcome = screen.getByTestId('detail-outcome')
    const rows = ['detail-outcome-skills', 'detail-gains-gate', 'detail-outcome-achievement', 'detail-no-reward']
      .map((id) => within(outcome).getByTestId(id))
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1].compareDocumentPosition(rows[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(rows[1]).toHaveTextContent('开放：正式身份')
    expect(rows[1]).toHaveTextContent('可以答发起方的知识问答、领奖、记学分')
    expect(rows[2]).toHaveTextContent('成就「好好学习吧学者」')
    // v277 ㊹b: who issues it, its small round picture before "…颁发".
    const issuer = within(rows[2]).getByTestId('detail-outcome-issuer')
    expect(issuer).toHaveTextContent(/好好学习吧平台官方颁发$/)
    expect(within(issuer).getByTestId('sponsor-initial')).toHaveClass('size-4', 'rounded-full')
    expect(screen.queryByTestId('detail-outcome-prize')).toBeNull()
    // v290 ㊹b: no sentence under the box; its last row 「没有奖品和学分」 with the grey line under it, no way on.
    expect(within(outcome).getByTestId('detail-no-reward-first')).toHaveTextContent(/^没有奖品和学分$/)
    expect(within(outcome).getByTestId('detail-no-reward-second')).toHaveTextContent(/^平台官方的知识问答只点亮技能点、颁发成就$/)
    expect(within(outcome).getByTestId('detail-no-reward').tagName).toBe('DIV')
    expect(document.body).not.toHaveTextContent('这个知识问答没有奖励')
    expect(screen.queryByTestId('detail-tiers')).toBeNull()
    // The rules as the board's four rows; one try each (Q2: retakes are their own package).
    expect(screen.getByTestId('detail-rule-pass')).toHaveTextContent('40')
    expect(screen.getByTestId('detail-rule-tries')).toHaveTextContent('每人 1 次')
  })

  it('words the gains as the board: the node by name and the first point, what opens, who awards (T2, ㊹b)', () => {
    const words = { ...WORDS, gates: [{ ...WORDS.gates[0], to: '/' }] }
    page({ ...OFFICIAL, litInTree: 0, nodesInTree: 12 } as PublicationView,
      { official: words, achievementHolders: null, links: { skills: '/maps/platform', achievement: '/certificates' } })
    const outcome = screen.getByTestId('detail-outcome')
    expect(outcome).toHaveAttribute('data-official', 'true')
    expect(screen.getByTestId('detail-outcome-skills-first')).toHaveTextContent(/^点亮「成为学者」$/)
    expect(screen.getByTestId('detail-outcome-skills-second')).toHaveTextContent(/^好好学习吧的技能图 · 你的第一个技能点$/)
    expect(screen.getByTestId('detail-outcome-skills')).toHaveAttribute('href', '/maps/platform')
    expect(within(screen.getByTestId('detail-outcome-skills')).getByTestId('glyph-gold')).toBeInTheDocument()
    expect(screen.getByTestId('detail-gains-gate')).toHaveAttribute('href', '/')
    // ㊹b: the toothed key the board draws.
    expect(screen.getByTestId('detail-gains-gate').querySelector('svg.lucide-key')).not.toBeNull()
    expect(screen.getByTestId('detail-outcome-achievement-second')).toHaveTextContent(/好好学习吧平台官方颁发$/)
    expect(screen.getByTestId('detail-outcome-achievement')).toHaveAttribute('href', '/certificates')
    cleanup()
    // ㉕b: further along the map, how far the Taker is.
    page({ ...OFFICIAL, litInTree: 9, nodesInTree: 12, nodeName: { zh: '成为发起方' } } as PublicationView,
      { official: words, achievementHolders: null })
    expect(screen.getByTestId('detail-outcome-skills-second')).toHaveTextContent(/^好好学习吧的技能图 · 你已点亮 9\/12$/)
  })

  it('is drawn as ㊹b: no lines between the blocks, the intro 15 px, the open line 13, the rows 15 / 13, rules 14.5 (T5)', () => {
    page(OFFICIAL, { official: WORDS, achievementHolders: null })
    expect(screen.queryByTestId('detail-divider')).toBeNull()
    expect(screen.getByTestId('detail-intro')).toHaveClass('[&_.markdown-view]:text-[15px]')
    expect(screen.getByTestId('detail-time')).toHaveClass('text-[13px]')
    expect(screen.getByTestId('detail-no-reward-first')).toHaveClass('text-[15px]', 'font-bold')
    expect(screen.getByTestId('detail-no-reward-second')).toHaveClass('text-[13px]', 'text-muted-foreground')
    for (const value of within(screen.getByTestId('detail-rules')).getAllByRole('definition')) {
      expect(value).toHaveClass('text-right')
      expect(value.parentElement).toHaveClass('text-[14.5px]', 'justify-between')
    }
    // The achievement's pale-gold circle holds the medal.
    expect(screen.getByTestId('detail-outcome-achievement').querySelector('.lucide-qb-medal')).not.toBeNull()
  })

  it('v290: a Sponsor\'s quiz that pays nothing has no 「没有奖品和学分」 row (only the platform\'s own, ㊹b)', () => {
    page({ ...VIEW, maxReward: '0', nodeName: { zh: '古茶树' } } as unknown as PublicationView)
    expect(screen.queryByTestId('detail-no-reward')).toBeNull()
  })

  it('leaves the gate out once the node is lit', () => {
    page({ ...OFFICIAL, nodeLit: true } as PublicationView, { official: WORDS })
    expect(screen.queryByTestId('detail-gains-gate')).toBeNull()
  })

  it('is accessible', async () => {
    const { container } = page(OFFICIAL, { official: WORDS })
    await expectAccessible(container)
  })
})

describe('the start page\'s rules (startPage.ts)', () => {
  it('names the prize by the first sentence of its description when it has no name of its own (Q123e)', () => {
    expect(prizeNamed(null, '店内任选一杯茶饮。限本店使用')).toBe('店内任选一杯茶饮')
    expect(prizeNamed(undefined, 'A free espresso. Any day.')).toBe('A free espresso')
    expect(prizeNamed(null, 'First line\nsecond line')).toBe('First line')
    expect(prizeNamed('古树普洱试饮装 1 份', '店内任选一杯茶饮。')).toBe('古树普洱试饮装 1 份')
    expect(prizeNamed('  ', '  ')).toBeNull()
    expect(prizeNamed(null, null)).toBeNull()
  })

  it('orders the bands highest first and adds the one under the lowest', () => {
    expect(scoreBands([{ fromScore: 60, toScore: 80, reward: 1 }, { fromScore: 100, toScore: 100, reward: 3 }], 20))
      .toEqual([{ fromScore: 100, toScore: 100, reward: 3 }, { fromScore: 60, toScore: 80, reward: 1 },
        { fromScore: 0, toScore: 40, reward: null }])
    expect(scoreBands([{ fromScore: 0, toScore: 5, reward: 1 }], null)).toEqual([{ fromScore: 0, toScore: 5, reward: 1 }])
    expect(scoreBands([{ fromScore: 3, toScore: 5, reward: 1 }], null).at(-1)).toEqual({ fromScore: 0, toScore: 2, reward: null })
    expect(scoreBands([], 10)).toEqual([])
  })
})
