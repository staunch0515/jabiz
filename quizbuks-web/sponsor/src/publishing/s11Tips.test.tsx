import { i18n } from '@jabiz/client'
import { render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'
import '../messages'
import { tipText } from '../test/infoTips'
import { AddTopics } from '../topics/TopicParts'
import { TiersEditor } from './TiersEditor'

// Prototype check of PR #1133 (canvas 4277, S11): the rule under 「奖励档位」 and the limit of 「自定义词」 are behind
// the ⓘ after their names, and the groups keep their names alone.
describe('S11 hints behind an ⓘ (4277)', () => {
  beforeAll(async () => { await i18n.changeLanguage('zh') })

  it('奖励档位: the rule is in its ⓘ, not under it', () => {
    render(<TiersEditor tiers={[]} onChange={() => {}} fullScore={10} problemOf={() => undefined} />)
    const tiers = screen.getByTestId('tiers')
    expect(tiers).toHaveAccessibleName('奖励档位')
    expect(tiers).not.toHaveTextContent('从 0 到满分')
    expect(tipText('tiers-hint')).toBe('从 0 到满分（10）的每个分数都恰好属于一个档位，且至少一档奖励大于 0。最多 20 档。')
  })

  it('自定义词: 「最多 30 个字；只用于搜索。」 is in its ⓘ', () => {
    render(<AddTopics id="t" choices={[]} words={new Map()} language="zh" full={false} disabled={false}
      onWord={() => {}} onCustom={() => {}} testId="topics" />)
    expect(screen.queryByText(/只用于搜索/)).toBeNull()
    expect(tipText('topics-custom-hint')).toBe('最多 30 个字；只用于搜索。')
  })
})
