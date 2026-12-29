import { i18n } from '@jabiz/client'
import { describe, expect, it } from 'vitest'
import { SPONSOR } from '../messages'
import { remindersLine } from './reminders'
import './s38Messages'

const t = (key: string, options?: Record<string, unknown>) => {
  const texts: Record<string, string> = {
    's38.mail.reminders.none': '没有可以关掉的提醒',
    's38.mail.reminders.on': '开',
    's38.mail.reminders.off': '关',
    's38.mail.reminders.some': '部分开',
    's38.mail.reminders.separator': '、',
  }
  return key === 's38.mail.reminders.when' ? `${String(options?.names)}时` : texts[key] ?? key
}

const kind = (template: string, displayName: string, subscribed: boolean, otherEntry = false) =>
  ({ template, displayName, subscribed, otherEntry })

describe('the S38 row 待办提醒 (Q119v, R2)', () => {
  it('names the two waiting kinds in the board\'s order, whatever the server\'s order', () => {
    expect(remindersLine([kind('qb.publication.ended', '发布结束', false),
      kind('qb.conversation.new', '有新对话', true), kind('qb.prize-claim.waiting', '有学者等你确认领奖', true)], t))
      .toBe('有学者等你确认领奖、有新对话时 · 开')
  })

  it('says off and partly on', () => {
    expect(remindersLine([kind('qb.prize-claim.waiting', '有学者等你确认领奖', false),
      kind('qb.conversation.new', '有新对话', false)], t)).toBe('有学者等你确认领奖、有新对话时 · 关')
    expect(remindersLine([kind('qb.prize-claim.waiting', '有学者等你确认领奖', true),
      kind('qb.conversation.new', '有新对话', false)], t)).toBe('有学者等你确认领奖、有新对话时 · 部分开')
  })

  it('says there is none without the two (another entry\'s do not count)', () => {
    expect(remindersLine([kind('qb.publication.ended', '发布结束', true),
      kind('qb.conversation.new', '有新对话', true, true)], t)).toBe('没有可以关掉的提醒')
  })
})

describe('the line in each language, with the app\'s own texts (P22)', () => {
  // The server's names: nouns in Japanese (「賞品の受け取り確認待ち」), so the line lists them; 「…とき」 after
  // 「新しい会話」 was not Japanese.
  const kinds = {
    zh: ['有学者等你确认领奖', '有新对话'], ja: ['賞品の受け取り確認待ち', '新しい会話'],
    en: ['A Learner waits for you to confirm a prize', 'New conversation'],
  } as const
  const expected = {
    zh: '有学者等你确认领奖、有新对话时 · 开',
    ja: '賞品の受け取り確認待ち、新しい会話 · オン',
    en: 'When: A Learner waits for you to confirm a prize; New conversation · on',
  }
  for (const lng of ['zh', 'ja', 'en'] as const) {
    it(lng, () => {
      const fixed = i18n.getFixedT(lng, SPONSOR)
      expect(remindersLine([kind('qb.prize-claim.waiting', kinds[lng][0], true),
        kind('qb.conversation.new', kinds[lng][1], true)], fixed)).toBe(expected[lng])
    })
  }
})
