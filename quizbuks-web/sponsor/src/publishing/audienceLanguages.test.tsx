// 需求方 2026-12-15 (boards S11, S11c, S12 of version 1797262083-2dc2): who a publication is for carries the languages it
// offers, since the home lists only publications in the Taker's own language.
//  - no condition: 「所有用中文的学者」, 「所有用中文或日文的学者」; all three: 「所有学者」 as before;
//  - countries after it as before: 「所有用中文的学者 · 居住的国家或地区：日本、中国」;
//  - conditions: 「按条件 N 条：… · 用中文的学者」 (nothing added with all three);
//  - a grey line for the languages missing: while editing (S11, S11c) and once submitted (S12).
import { renderHook } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, describe, expect, it } from 'vitest'
import '../messages'
import type { ContentLanguage } from '../qb/api'
import { formOf } from './api'
import { seenInLanguages, useAudienceLanguages, useDraftSummaries, type SummaryFacts } from './draftSummaries'
import type { MissingItem } from './missing'

const AGE = { key: 'age', min: 20, max: 45 }
const LINES: Record<string, string> = { age: '20–45 岁' }

function audienceOf(languages: ContentLanguage[], regions: string[], regionNames: string[],
  conditions: SummaryFacts['conditions'], ui = 'zh', missing: MissingItem[] = []) {
  void i18next.changeLanguage(ui)
  const { result } = renderHook(() => useDraftSummaries())
  return result.current({
    form: { ...formOf(null), audience: 'PUBLIC', regions, languages }, rewardMethod: 'PLATFORM', quizTitle: null,
    versionLabel: null, questionCount: null, points: null, fullScore: null, missing, node: null, waiting: null,
    conditions, conditionLine: (condition) => LINES[condition.key], regions: regionNames.join('、'), regionNames,
    sharedVideo: false, billable: [], charged: false,
  }).audience
}

function words(ui = 'zh') {
  void i18next.changeLanguage(ui)
  return renderHook(() => useAudienceLanguages()).result.current
}

describe('the audience line carries the languages offered (需求方 2026-12-15)', () => {
  afterEach(() => { void i18next.changeLanguage('en') })

  it('names one or two languages and stays 「所有学者」 with all three', () => {
    expect(audienceOf(['zh'], ['GLOBAL'], [], [])).toBe('所有用中文的学者')
    expect(audienceOf(['zh', 'ja'], ['GLOBAL'], [], [])).toBe('所有用中文或日文的学者')
    expect(audienceOf(['zh', 'ja', 'en'], ['GLOBAL'], [], [])).toBe('所有学者')
  })

  it('takes the version\'s language when the publication lists none', () => {
    void i18next.changeLanguage('zh')
    const { result } = renderHook(() => useDraftSummaries())
    expect(result.current({
      form: { ...formOf(null), audience: 'PUBLIC', regions: [], languages: [] }, rewardMethod: 'PLATFORM', quizTitle: null,
      versionLabel: null, questionCount: null, points: null, fullScore: null, missing: [], node: null, waiting: null,
      conditions: [], conditionLine: () => '', regions: '', regionNames: [], sharedVideo: false, billable: [],
      charged: false, baseLanguage: 'ja',
    }).audience).toBe('所有用日文的学者')
  })

  it('keeps the countries after it (S12\'s 另一种)', () => {
    expect(audienceOf(['zh'], ['JP', 'CN'], ['日本', '中国'], [])).toBe('所有用中文的学者 · 居住的国家或地区：日本、中国')
    expect(audienceOf(['zh', 'ja', 'en'], ['JP', 'CN'], ['日本', '中国'], [])).toBe('所有学者 · 居住的国家或地区：日本、中国')
  })

  it('ends the conditions with the Learners\' languages, not counted among them (S11c\'s 另一种)', () => {
    expect(audienceOf(['zh'], ['JP', 'CN'], ['日本', '中国'], [AGE]))
      .toBe('按条件 2 条：居住在日本或中国 · 20–45 岁 · 用中文的学者')
    expect(audienceOf(['zh', 'ja'], ['GLOBAL'], [], [AGE])).toBe('按条件 1 条：20–45 岁 · 用中文或日文的学者')
    expect(audienceOf(['zh', 'ja', 'en'], ['GLOBAL'], [], [AGE])).toBe('按条件 1 条：20–45 岁')
  })

  it('counts a language whose name is not written yet as not offered (S11: English 差 1 处)', () => {
    const noEnglishName: MissingItem[] = [{ kind: 'translation', language: 'en', field: 'name' }]
    expect(audienceOf(['zh', 'ja', 'en'], ['GLOBAL'], [], [], 'zh', noEnglishName)).toBe('所有用中文或日文的学者')
    expect(seenInLanguages({ languages: ['zh', 'ja', 'en'] }, noEnglishName, null)).toEqual(['zh', 'ja'])
  })

  it.each([
    ['ja', '中国語を使うすべての学者', '中国語または日本語を使うすべての学者', 'すべての学者',
      '条件 1 件：20–45 岁 · 中国語を使う学者'],
    ['en', 'All Learners who use Chinese', 'All Learners who use Chinese or Japanese', 'All Learners',
      'By 1 condition: 20–45 岁 · Learners who use Chinese'],
  ])('says the same in %s', (ui, one, two, three, conditioned) => {
    expect(audienceOf(['zh'], ['GLOBAL'], [], [], ui)).toBe(one)
    expect(audienceOf(['zh', 'ja'], ['GLOBAL'], [], [], ui)).toBe(two)
    expect(audienceOf(['zh', 'ja', 'en'], ['GLOBAL'], [], [], ui)).toBe(three)
    expect(audienceOf(['zh'], ['GLOBAL'], [], [AGE], ui)).toBe(conditioned)
  })
})

describe('the grey line for the languages missing (需求方 2026-12-15)', () => {
  afterEach(() => { void i18next.changeLanguage('en') })

  it('says nothing with all three, or while the languages are not known', () => {
    expect(words().unseen(['zh', 'ja', 'en'], 'draft')).toBeNull()
    expect(words().unseen([], 'live')).toBeNull()
  })

  it('while editing, sends to the language switch at the top (S11, S11c)', () => {
    expect(words().unseen(['zh', 'ja'], 'draft')).toBe('用英文的学者看不到：加上英文的版本就能看到（在顶上切到 English 写）。')
    expect(words().unseen(['zh'], 'draft'))
      .toBe('用日文、英文的学者看不到：加上这两种语言的版本就能看到（在顶上切到日本語、English 写）。')
  })

  it('once submitted, sends to copying it from 「···」 (S12)', () => {
    expect(words().unseen(['zh'], 'live'))
      .toBe('用日文、英文的学者看不到：在「···」里复制成新发布，加上这两种语言的版本就能看到。')
    expect(words().unseen(['zh', 'ja'], 'live')).toBe('用英文的学者看不到：在「···」里复制成新发布，加上英文的版本就能看到。')
  })

  it('says it in Japanese', () => {
    expect(words('ja').unseen(['zh'], 'draft')).toBe('日本語、英語を使う学者には表示されません。この 2 つの言語の版を加えると表示されます（上で日本語・English に切り替えて書きます）。')
    expect(words('ja').unseen(['zh', 'ja'], 'draft')).toBe('英語を使う学者には表示されません。英語の版を加えると表示されます（上で English に切り替えて書きます）。')
    expect(words('ja').unseen(['zh'], 'live')).toBe('日本語、英語を使う学者には表示されません。「···」から新しい公開に複製し、この 2 つの言語の版を加えると表示されます。')
  })

  it('says it in English', () => {
    expect(words('en').unseen(['zh'], 'draft')).toBe('Learners who use Japanese or English don\'t see it. Add versions in these two languages and they will (switch to 日本語 or English at the top to write them).')
    expect(words('en').unseen(['zh'], 'live')).toBe('Learners who use Japanese or English don\'t see it. Copy it to a new publication from 「···」 and add versions in these two languages, and they will.')
    expect(words('en').unseen(['zh', 'ja'], 'draft')).toBe('Learners who use English don\'t see it. Add a version in English and they will (switch to English at the top to write it).')
  })
})

// Main session's check of 2026-12-15: while editing, the grey line sends each missing language where it can be added —
//  (a) the quiz version has no such language (no switch at the top then): add it to the quiz, then pick the new version;
//  (b) the quiz has it but the publication does not offer it: tick it in 「名称与封面」;
//  (c) offered but its texts are not all written: the switch at the top (as above).
// Several at once: one sentence per kind, each with its own languages. S12 is unchanged.
describe('the grey line says where to add each missing language while editing', () => {
  afterEach(() => { void i18next.changeLanguage('en') })

  it('(a) the quiz version has neither: add them to the quiz, then choose the new version', () => {
    expect(words().unseen(['zh'], 'draft', { quiz: ['zh'], listed: ['zh'] })).toBe('用日文、英文的学者看不到：所用的知识问答还没有这两种语言。先在知识问答里加上（知识问答编辑器顶上切到日本語、English），再在「知识问答」一节换成新的版本，就能看到。')
    expect(words().unseen(['zh', 'ja'], 'draft', { quiz: ['zh', 'ja'], listed: ['zh', 'ja'] })).toBe('用英文的学者看不到：所用的知识问答还没有英文。先在知识问答里加上（知识问答编辑器顶上切到 English），再在「知识问答」一节换成新的版本，就能看到。')
    expect(words('ja').unseen(['zh'], 'draft', { quiz: ['zh'], listed: ['zh'] })).toBe('日本語、英語を使う学者には表示されません。使っているクイズにこの 2 つの言語がまだありません。クイズに加えてから（クイズ編集の上で日本語・English に切り替え）、「クイズ」の節で新しい版に替えると表示されます。')
    expect(words('ja').unseen(['zh', 'ja'], 'draft', { quiz: ['zh', 'ja'], listed: ['zh', 'ja'] })).toBe('英語を使う学者には表示されません。使っているクイズに英語がまだありません。クイズに加えてから（クイズ編集の上で English に切り替え）、「クイズ」の節で新しい版に替えると表示されます。')
    expect(words('en').unseen(['zh'], 'draft', { quiz: ['zh'], listed: ['zh'] })).toBe('Learners who use Japanese or English don\'t see it: the quiz it uses has no Japanese or English yet. Add them to the quiz (switch to 日本語 or English at the top of the quiz editor), then choose the new version in 「Quiz」, and they will.')
    expect(words('en').unseen(['zh', 'ja'], 'draft', { quiz: ['zh', 'ja'], listed: ['zh', 'ja'] })).toBe('Learners who use English don\'t see it: the quiz it uses has no English yet. Add it to the quiz (switch to English at the top of the quiz editor), then choose the new version in 「Quiz」, and they will.')
  })

  it('(b) the quiz has it, the publication does not offer it: tick it in 「名称与封面」', () => {
    const quiz = ['zh', 'ja', 'en']
    expect(words().unseen(['zh', 'ja'], 'draft', { quiz, listed: ['zh', 'ja'] })).toBe('用英文的学者看不到：在「名称与封面」里勾上英文就能看到。')
    expect(words().unseen(['zh'], 'draft', { quiz, listed: ['zh'] })).toBe('用日文、英文的学者看不到：在「名称与封面」里勾上日文、英文就能看到。')
    expect(words('ja').unseen(['zh', 'ja'], 'draft', { quiz, listed: ['zh', 'ja'] })).toBe('英語を使う学者には表示されません。「名前とカバー」で英語にチェックを入れると表示されます。')
    expect(words('en').unseen(['zh', 'ja'], 'draft', { quiz, listed: ['zh', 'ja'] })).toBe('Learners who use English don\'t see it. Tick English in 「Name and cover」 and they will.')
    expect(words('en').unseen(['zh'], 'draft', { quiz, listed: ['zh'] })).toBe('Learners who use Japanese or English don\'t see it. Tick Japanese and English in 「Name and cover」 and they will.')
  })

  it('(c) offered but not all written: the switch at the top, as before', () => {
    expect(words().unseen(['zh', 'ja'], 'draft', { quiz: ['zh', 'ja', 'en'], listed: ['zh', 'ja', 'en'] }))
      .toBe('用英文的学者看不到：加上英文的版本就能看到（在顶上切到 English 写）。')
  })

  it('mixed: one sentence per kind, each naming its own languages', () => {
    // Japanese is not in the quiz (a), English is in it but not ticked (b).
    expect(words().unseen(['zh'], 'draft', { quiz: ['zh', 'en'], listed: ['zh'] })).toBe('用日文的学者看不到：所用的知识问答还没有日文。先在知识问答里加上（知识问答编辑器顶上切到日本語），再在「知识问答」一节换成新的版本，就能看到。用英文的学者看不到：在「名称与封面」里勾上英文就能看到。')
    // Japanese ticked but not written (c), English not in the quiz (a).
    expect(words().unseen(['zh'], 'draft', { quiz: ['zh', 'ja'], listed: ['zh', 'ja'] })).toBe('用英文的学者看不到：所用的知识问答还没有英文。先在知识问答里加上（知识问答编辑器顶上切到 English），再在「知识问答」一节换成新的版本，就能看到。用日文的学者看不到：加上日文的版本就能看到（在顶上切到日本語写）。')
    expect(words('en').unseen(['zh'], 'draft', { quiz: ['zh', 'en'], listed: ['zh'] })).toBe('Learners who use Japanese don\'t see it: the quiz it uses has no Japanese yet. Add it to the quiz (switch to 日本語 at the top of the quiz editor), then choose the new version in 「Quiz」, and they will. Learners who use English don\'t see it. Tick English in 「Name and cover」 and they will.')
    expect(words('ja').unseen(['zh'], 'draft', { quiz: ['zh', 'en'], listed: ['zh'] })).toBe('日本語を使う学者には表示されません。使っているクイズに日本語がまだありません。クイズに加えてから（クイズ編集の上で日本語に切り替え）、「クイズ」の節で新しい版に替えると表示されます。英語を使う学者には表示されません。「名前とカバー」で英語にチェックを入れると表示されます。')
  })

  it('once submitted, still sends to copying it from 「···」 whatever the cause (S12)', () => {
    expect(words().unseen(['zh'], 'live', { quiz: ['zh'], listed: ['zh'] }))
      .toBe('用日文、英文的学者看不到：在「···」里复制成新发布，加上这两种语言的版本就能看到。')
  })
})

describe('the green panel\'s count names the languages (S11)', () => {
  afterEach(() => { void i18next.changeLanguage('en') })

  it('「现在满足条件、用中文或日文的学者」, plain with all three', () => {
    expect(words().countNow(['zh', 'ja'])).toBe('现在满足条件、用中文或日文的学者')
    expect(words().countNow(['zh', 'ja', 'en'])).toBe('现在满足条件的学者')
    expect(words('ja').countNow(['zh'])).toBe('いま条件を満たし、中国語を使う学者')
    expect(words('en').countNow(['zh', 'ja'])).toBe('Learners meeting the conditions now who use Chinese or Japanese')
  })
})
