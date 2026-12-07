import { describe, expect, it } from 'vitest'
import { remindersLine } from './reminders'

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
