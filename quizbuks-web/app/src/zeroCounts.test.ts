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
  [QBVIEW, 'start.outcome.placesLeft', '已经没有了', '残りはありません', 'None left'],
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

  it('still says the number above zero', () => {
    expect(i18n.getFixedT('zh', QBVIEW)('start.outcome.winners', { count: 3 })).toBe('已有 3 人获得')
    expect(i18n.getFixedT('ja', QBVIEW)('start.outcome.winners', { count: 3 })).toBe('3 人が獲得')
    expect(i18n.getFixedT('zh', APP)('site.system.holders', { count: 21 })).toBe('21 人得到')
  })
})
