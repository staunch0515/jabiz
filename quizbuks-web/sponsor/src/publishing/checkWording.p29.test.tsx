import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { LabelledProblems, PublicationSummary, timeLimitText, type SummaryValues } from './shared'

// P29 (S11-5): the 检查并提交 table keeps its layout but says nothing false: no 「再保存一次」, no 「字段: 提交前须填写此项」,
// who may answer as S11's switch names it, no 「地区 未设置」 under 按条件, no method before a reward is set, 分享奖励, and the
// time limit in minutes. The S11c layout waits for the owner (board S11c, proposal).

const DRAFT: SummaryValues = {
  name: '遮阴树与生物多样性 · 第 4 期', quizTitle: '一片叶子背后的山', versionLabel: 'v1.0', regions: [],
  conditions: [], audience: 'PUBLIC', startAt: null, endAt: null, timeLimitSec: 300, passScore: null, fullScore: 50,
  budgetCap: null, maxWinners: null, maxReward: null, maxSpend: null, tiers: [], rewardMethod: 'PLATFORM', referral: null,
}

function show(values: SummaryValues, problems = [] as { field: string | null; code: string; message: string }[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify([]), { status: 200,
    headers: { 'Content-Type': 'application/json' } }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}>
    <LabelledProblems problems={problems} testId="problems" />
    <PublicationSummary values={values} />
  </QueryClientProvider>)
  return screen.getByTestId('publication-summary')
}

const term = (summary: HTMLElement, label: string) => {
  const dt = within(summary).getByText(label, { selector: 'dt' })
  return dt.nextElementSibling?.textContent
}

afterEach(async () => {
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
})

describe('the check section\'s words (P29, S11-5)', () => {
  it.each([
    ['zh', '还没填开始时间。', '按条件', '谁可以回答', '时限', '5 分钟', '奖励支付方式', '未设置', '分享奖励', '不开分享奖励',
      '所有学者'],
    ['ja', '開始がまだ入力されていません。', '条件で選ぶ', null, '制限時間', '5 分', null, '未設定', 'シェア報酬',
      'シェア報酬なし', 'すべてのテイカー'],
    ['en', 'Starts is not filled in yet.', 'By conditions', null, 'Time limit', '5 minutes', null, 'Not set', 'Share rewards',
      'No share rewards', 'All Takers'],
  ])('says it in words (%s)', async (language, required, audience, audienceLabel, timeLabel, time, methodLabel, notSet,
    shareLabel, shareOff, noConditions) => {
    await i18next.changeLanguage(language)
    const summary = show(DRAFT, [{ field: 'startAt', code: 'QB_PUBLICATION_FIELD_REQUIRED', message: '提交前须填写此项。' }])
    expect(within(screen.getByTestId('problems')).getByTestId('problem').textContent).toBe(required)
    expect(screen.getByTestId('problems')).not.toHaveTextContent(/[:：]/)
    expect(within(summary).getByTestId('summary-audience')).toHaveTextContent(audience)
    if (audienceLabel) expect(term(summary, audienceLabel)).toBe('按条件')
    // No regions chosen under 按条件: no 「地区 未设置」 row.
    expect(within(summary).queryByText(/^(地区|地域|Regions)$/, { selector: 'dt' })).toBeNull()
    expect(term(summary, timeLabel)).toBe(time)
    if (methodLabel) expect(term(summary, methodLabel)).toBe(notSet)
    expect(within(summary).getByTestId('summary-reward-method')).toHaveTextContent(notSet)
    expect(term(summary, shareLabel)).toBe(shareOff)
    // 按条件 with no condition means everyone: 「所有学者」, never 「所选地区的所有人」 or 「还没加条件」.
    expect(within(summary).getByTestId('summary-conditions')).toHaveTextContent(noConditions)
    expect(summary).not.toHaveTextContent(/欢迎推荐|地区内的所有人|所选地区的所有人|还没加条件|Everybody in the regions|300 秒|300 seconds/)
  })

  it('shows a problem the server words as a sentence without a field name (QB_TIER_NO_REWARD)', async () => {
    await i18next.changeLanguage('zh')
    show(DRAFT, [{ field: 'tiers', code: 'QB_TIER_NO_REWARD', message: '还没有给奖励的档位：至少一档要给奖励。' }])
    expect(within(screen.getByTestId('problems')).getByTestId('problem').textContent)
      .toBe('还没有给奖励的档位：至少一档要给奖励。')
    expect(screen.getByTestId('problems')).not.toHaveTextContent(/奖励档位|须大于/)
  })

  it('names who may answer for an invited publication, and the method once a tier is set', async () => {
    await i18next.changeLanguage('zh')
    const summary = show({ ...DRAFT, audience: 'INVITED', tiers: [{ fromScore: 40, toScore: 50, reward: '40' }] })
    expect(within(summary).getByTestId('summary-audience')).toHaveTextContent('只给我邀请的人')
    expect(within(summary).getByTestId('summary-reward-method')).toHaveTextContent('平台支付学分')
  })

  it('writes a time limit as people say it', () => {
    const t = (key: string, options?: Record<string, unknown>) => i18next.t(key, { ns: 'sponsor', lng: 'zh', ...options })
    expect([300, 330, 45, 60].map((seconds) => timeLimitText(seconds, t)))
      .toEqual(['5 分钟', '5 分 30 秒', '45 秒', '1 分钟'])
  })
})
