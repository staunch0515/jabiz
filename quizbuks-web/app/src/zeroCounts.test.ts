import { i18n } from '@jabiz/client'
import { describe, expect, it } from 'vitest'
import { APP } from './messages'
import { QB } from './qb/messages'
import { QBVIEW } from './qb/view/messages'
import './qb/tree/messages'
import './share/site/messages'

/**
 * Board ⑦c rule 2: no 0 in a sentence (2026-12-16, the start page's prize box read 「已有 0 人获得」 / 「0 人が獲得」).
 * Every count of people a Taker reads says "nobody yet" in words at 0, as 「还没有人合格」 does (i18next's `_zero`).
 */
const AT_ZERO: [ns: string, key: string, zh: string, ja: string, en: string][] = [
  [QBVIEW, 'passed', '还没有人合格', 'まだ合格者はいません', 'Nobody has passed yet'],
  [QBVIEW, 'start.outcome.winners', '还没有人获得', 'まだ獲得した人はいません', 'Nobody has won it yet'],
  [QBVIEW, 'start.outcome.holders', '还没有人得到', 'まだ獲得した人はいません', 'Nobody holds it yet'],
  // ⑦c ②: none left is 「奖品已发完」 (the quiz can still be answered; a line above the start says so).
  [QBVIEW, 'start.outcome.placesLeft', '奖品已发完', '賞品の配布は終了しました', 'All prizes are gone'],
  [QB, 'tree.skill.detail.litCount', '还没有人点亮', 'まだ点灯した人はいません', 'Nobody has lit it yet'],
  [APP, 'site.system.holders', '还没有人得到', 'まだ取得した人はいません', 'Nobody has it yet'],
  [APP, 'referral.page.totalPassed', '还没有人合格。只显示人数，不显示名字。',
    'まだ合格者はいません。人数だけを表示し、名前は表示しません。',
    'None of them has passed yet. Only how many is shown, never names.'],
  [APP, 'referral.page.statsCame', '还没有朋友来过', 'まだ誰も来ていません', 'No friend has come yet'],
  [APP, 'referral.page.statsPassed', '还没有人合格', 'まだ合格者はいません', 'nobody has passed yet'],
]

describe('counts of people at zero (⑦c rule 2)', () => {
  for (const [ns, key, ...words] of AT_ZERO) {
    it(`${key} says nobody yet in words, in each language`, () => {
      for (const [i, language] of (['zh', 'ja', 'en'] as const).entries()) {
        const said = i18n.getFixedT(language, ns)(key, { count: 0 })
        expect(said, `${language} ${key}`).toBe(words[i])
        expect(said).not.toMatch(/0/)
      }
    })
  }

  it('a skill needing some of its points says none lit yet in words (⑱)', () => {
    const zh = i18n.getFixedT('zh', QB)
    expect(zh('tree.skill.detail.atLeast', { n: 2, count: 0 })).toBe('至少点亮 2 个（你还没有点亮）')
    expect(zh('tree.skill.detail.any', { count: 0 })).toBe('点亮其中一个（你还没有点亮）')
    expect(zh('tree.skill.detail.atLeast', { n: 2, count: 3 })).toBe('至少点亮 2 个（你已点亮 3 个）')
    expect(i18n.getFixedT('ja', QB)('tree.skill.detail.atLeast', { n: 2, count: 0 })).toBe('2 個以上を点灯（まだ点灯していません）')
    expect(i18n.getFixedT('ja', QB)('tree.skill.detail.any', { count: 0 })).toBe('いずれかを点灯（まだ点灯していません）')
    expect(i18n.getFixedT('en', QB)('tree.skill.detail.atLeast', { n: 2, count: 0 })).toBe('Light at least 2 (none lit yet)')
    expect(i18n.getFixedT('en', QB)('tree.skill.detail.any', { count: 0 })).toBe('Light one of them (none lit yet)')
  })

  it('the share page with nobody come yet, and the line above the start once the prizes are gone (⑦c ⑳ ②)', () => {
    const said = (language: string, key: string) => i18n.getFixedT(language, APP)(key)
    expect(said('zh', 'referral.page.noneCame')).toBe('还没有朋友经你的链接来')
    expect(said('ja', 'referral.page.noneCame')).toBe('まだあなたのリンクから来た友だちはいません')
    expect(said('en', 'referral.page.noneCame')).toBe('No friend has come through your links yet')
    expect(said('zh', 'detail.prizesGone')).toBe('奖品已发完，仍可挑战，只是没有这份奖励。')
    expect(said('ja', 'detail.prizesGone')).toBe('賞品の配布は終了しました。挑戦はできますが、この賞品はもらえません。')
    expect(said('en', 'detail.prizesGone')).toBe('All prizes are gone. You can still take the challenge, only without this reward.')
  })

  it('still says the number above zero', () => {
    expect(i18n.getFixedT('zh', QBVIEW)('start.outcome.winners', { count: 3 })).toBe('已有 3 人获得')
    expect(i18n.getFixedT('ja', QBVIEW)('start.outcome.winners', { count: 3 })).toBe('3 人が獲得')
    expect(i18n.getFixedT('zh', APP)('site.system.holders', { count: 21 })).toBe('21 人得到')
  })
})
