import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { CheckSection, type CheckReserve, type CheckSectionProps } from './CheckSection'
import { checkMessages } from './checkMessages'
import type { DraftSection } from './sections'
import { tipText } from '../test/infoTips'

// P29b (board S11c, PubEditCheck, owner-confirmed 12-11): the draft's 「检查并提交」 expanded. Ready: every section in
// words with 「改」, a reminder that does not stop submitting, 「提交时从你的账户留出」, 「提交以后」, 「提交审核」 with the
// autosave line. Not ready: 「还差 N 项才能提交」, one row per problem with 「去设」. Loading: grey rows, never 「还没设」.

const SECTIONS: { key: DraftSection; title: string }[] = [
  { key: 'quiz', title: '知识问答' }, { key: 'name', title: '名称与封面' }, { key: 'time', title: '时间' },
  { key: 'reward', title: '奖励' }, { key: 'gain', title: '合格后得到' }, { key: 'audience', title: '谁能看、谁能答' },
  { key: 'share', title: '分享与推广' }, { key: 'fees', title: '费用' },
]

const RECAP: Partial<Record<DraftSection, string>> = {
  quiz: '「一片叶子背后的山」第 3 版 · 10 题、每题 5 分 · 40 分合格（满分 50）· 限时 5 分钟',
  name: '中文、日文、英文都有',
  time: '12月12日 10:00 开始 · 12月19日 20:00 截止',
  reward: '到店兑换 · 40–50 分得古树普洱试饮装 1 份（值 100 学分）· 共 30 份',
  gain: '点亮「茶山」的「遮阴树与生物多样性」（23 人在等）',
  audience: '按条件 2 条：居住在日本或中国；20–45 岁',
  share: '不开分享奖励',
  fees: '按条件计费的项目 3 个（年龄、兴趣、每周喝几次茶）；平台还没开始收',
}

const STORE: CheckReserve = { method: 'OFFLINE_REDEEM', maxSpend: null, maxReward: null, maxWinners: 30,
  feesLine: RECAP.fees!, billable: true, publicationId: 'p1', revision: 3 }

/** The funds check answers with these items (the platform's fees), as `QB_PUBLICATION_FUNDS_CHECK` would. */
function serve(items: { purpose: string; amount: number }[] = []) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ output: {
    items, total: items.reduce((sum, item) => sum + item.amount, 0), available: 0, shortfall: 0, billingMode: 'PREPAID',
    enough: true } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function show(props: Partial<CheckSectionProps> = {}, items: { purpose: string; amount: number }[] = []) {
  serve(items)
  const onOpen = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}>
    <CheckSection loading={false} problems={[]} sections={SECTIONS} recap={RECAP} onOpen={onOpen} mainland
      quizHref="/quizzes/q1?section=materials" reserve={STORE} startAt="2026-12-12T10:00:00"
      submit={<button type="button" data-testid="publication-check-submit">提交审核</button>} {...props} />
  </QueryClientProvider>)
  return onOpen
}

const texts = (testId: string) => screen.getAllByTestId(testId).map((el) => el.textContent?.replace(/[\u00a0\u202f]/g, ' '))

afterEach(async () => {
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
})

describe('the check section as board S11c draws it (P29b)', () => {
  it('has every text in three languages', () => {
    const keys = (value: object, prefix = ''): string[] => Object.entries(value).flatMap(([key, inner]) =>
      typeof inner === 'object' ? keys(inner as object, `${prefix}${key}.`) : [`${prefix}${key}`])
    const english = keys(checkMessages.en).sort()
    expect(keys(checkMessages.zh).sort()).toEqual(english)
    expect(keys(checkMessages.ja).sort()).toEqual(english)
    for (const language of [checkMessages.en, checkMessages.zh, checkMessages.ja]) {
      for (const value of Object.values(language.pubCheck)) expect(value.trim()).not.toBe('')
    }
  })

  it('recaps every section in words with 「改」, in the page\'s order, and opens the one pressed (zh)', async () => {
    await i18next.changeLanguage('zh')
    const onOpen = show()
    // S0i (PubEditCheck): the intro is the ⓘ after 「检查并提交」 (the wizard's section), not a line here.
    expect(screen.getByTestId('publication-ready')).not.toHaveTextContent('提交前最后看一遍')
    expect(texts('check-recap-row-name')).toEqual(SECTIONS.map((section) => section.title))
    expect(texts('check-recap-row-text')).toEqual(SECTIONS.map((section) => RECAP[section.key]))
    const changes = screen.getAllByTestId('check-change')
    expect(changes.map((button) => button.textContent)).toEqual(SECTIONS.map(() => '改'))
    expect(changes[3]).toHaveAccessibleName('改奖励')
    await userEvent.click(changes[3])
    expect(onOpen).toHaveBeenCalledWith('reward')
    // No field names, no old table.
    expect(screen.queryByTestId('publication-summary')).toBeNull()
    expect(screen.getByTestId('publication-check')).not.toHaveTextContent(/budgetCap|maxWinners|未设置/)
  })

  it('leaves out a section with no words (a challenge has no sharing or fees)', async () => {
    await i18next.changeLanguage('zh')
    show({ sections: SECTIONS.filter((section) => section.key !== 'share' && section.key !== 'fees') })
    expect(texts('check-recap-row-name')).toEqual(['知识问答', '名称与封面', '时间', '奖励', '合格后得到', '谁能看、谁能答'])
  })

  it.each([
    ['zh', '提醒 1 条 · 不挡提交', '在中国大陆的学者看不到', '到知识问答里换视频'],
    ['ja', 'お知らせ 1 件 · 提出はできます', '中国本土の学者', 'クイズで動画を替える'],
    ['en', '1 reminder · does not stop submitting', 'Learners in mainland China cannot', 'Change the video in the quiz'],
  ])('reminds of the video mainland China cannot play, without stopping the submission (%s)', async (language, title,
    words, link) => {
    await i18next.changeLanguage(language)
    show()
    const reminders = screen.getByTestId('check-reminders')
    expect(reminders).toHaveTextContent(title)
    expect(screen.getByTestId('check-reminder')).toHaveTextContent(words)
    expect(screen.getByTestId('check-reminder-link')).toHaveTextContent(link)
    expect(screen.getByTestId('check-reminder-link')).toHaveAttribute('href', expect.stringContaining('/quizzes/q1?section=materials'))
    expect(screen.getByTestId('publication-check-submit')).toBeEnabled()
  })

  it('has no reminder when nothing needs one', async () => {
    show({ mainland: false })
    expect(screen.queryByTestId('check-reminders')).toBeNull()
  })

  it('sets aside the conditions\' fee and says a prize at the shop comes from no account (zh)', async () => {
    await i18next.changeLanguage('zh')
    show({}, [{ purpose: 'AUDIENCE', amount: 0 }])
    const reserve = screen.getByTestId('check-reserve')
    expect(reserve).toHaveTextContent('提交时从你的账户留出')
    await waitFor(() => expect(screen.getAllByTestId('check-reserve-row')).toHaveLength(2))
    expect(texts('check-reserve-row')).toEqual([`${RECAP.fees}0 学分`, '奖品是你在店里给的，不从账户里出—'])
  })

  it.each([
    ['zh', '奖励最多 40 学分 × 30 份', '1,200 学分'],
    ['ja', '報酬は最大 40 クドス × 30 件', '1,200 クドス'],
    ['en', 'Rewards, at most 40 Kudos × 30', '1,200 Kudos'],
  ])('sets aside the reward in Kudos from the save: at most N × copies (%s)', async (language, text, amount) => {
    await i18next.changeLanguage(language)
    show({ reserve: { ...STORE, method: 'PLATFORM', maxSpend: '1200', maxReward: '40', maxWinners: 30, billable: false } })
    await waitFor(() => expect(screen.getAllByTestId('check-reserve-row')).toHaveLength(1))
    expect(texts('check-reserve-row')).toEqual([`${text}${amount}`])
  })

  it('says 「提交时不留出钱」 when nothing is set aside, and a digital prize the Sponsor sends (zh)', async () => {
    await i18next.changeLanguage('zh')
    show({ reserve: { ...STORE, method: 'PLATFORM', maxSpend: null, billable: false } })
    expect(await screen.findByTestId('check-reserve-none')).toHaveTextContent('提交时不留出钱')
  })

  it('says a digital prize comes from no account (zh)', async () => {
    await i18next.changeLanguage('zh')
    show({ reserve: { ...STORE, method: 'DIGITAL_PRIZE', billable: false } })
    await waitFor(() => expect(texts('check-reserve-row')).toEqual(['奖品由你发给学者，不从账户里出—']))
  })

  it.each([
    ['zh', ['平台审核；通过了，到 12月12日 10:00 自动开始。', '内容不再改。要改，在「···」里复制成新发布；审核中也可以撤回成草稿再改。',
      '审核时如果过了截止时间，会退回给你改时间。'], '提交以后', '草稿一直在自动保存，不用另外保存。'],
    ['en', ['The platform reviews it; once approved, it starts by itself at Dec 12, 10:00.',
      'The content can no longer be changed. To change it, copy it into a new publication from “···”; while in review you can also withdraw it to a draft and change it.',
      'If the end time passes during review, it comes back to you to change the time.'], 'After you submit',
    'The draft saves itself all the time; there is nothing else to save.'],
  ])('says what happens after submitting, then 「提交审核」 with the autosave line (%s)', async (language, lines, title,
    autosaved) => {
    await i18next.changeLanguage(language)
    show()
    expect(within(screen.getByTestId('check-after')).getByRole('heading')).toHaveTextContent(title)
    expect(texts('check-after-line')).toEqual(lines)
    expect(screen.getByTestId('publication-check-submit')).toBeInTheDocument()
    expect(tipText('publication-autosaved')).toContain(autosaved)
  })

  it.each([
    ['zh', '还差 3 项才能提交', ['知识问答', '时间', '英文的名称'],
      ['还没填合格分。', '还没设开始和截止', '还没写英文。'], '去设'],
    ['ja', '提出まであと 3 項目', null, [null, '開始と終了をまだ設定していません', null], '設定する'],
    ['en', '3 more items before you can submit', null, [null, 'No start or end yet', null], 'Set it'],
  ])('lists what is missing, one row per item of the outline with 「去设」, and nothing else (%s)', async (language, count,
    names, rows, goSet) => {
    await i18next.changeLanguage(language)
    const onOpen = show({ problems: [
      { field: 'startAt', code: 'QB_PUBLICATION_FIELD_REQUIRED', message: '提交前须填写此项。' },
      { field: 'endAt', code: 'QB_PUBLICATION_FIELD_REQUIRED', message: '提交前须填写此项。' },
      { field: 'passScore', code: 'QB_PUBLICATION_FIELD_REQUIRED', message: '提交前须填写此项。' },
      { field: 'translations.en.name', message: '还没写英文。' },
    ] })
    // Board S11c: N is the outline's (「还差 3 项才能提交：合格分、时间、英文的名称」); the time is one row,
    // 「还没设开始和截止」, never two.
    expect(screen.getByTestId('check-todo-count')).toHaveTextContent(count)
    expect(screen.getAllByTestId('check-todo-row')).toHaveLength(3)
    if (names) expect(texts('check-todo-row-name')).toEqual(names)
    texts('check-todo-row-text').forEach((text, i) => { if (rows[i] !== null) expect(text).toBe(rows[i]) })
    const buttons = screen.getAllByTestId('check-go-set')
    expect(buttons.map((button) => button.textContent)).toEqual([goSet, goSet, goSet])
    await userEvent.click(buttons[0])
    expect(onOpen).toHaveBeenLastCalledWith('quiz')
    await userEvent.click(buttons[1])
    expect(onOpen).toHaveBeenLastCalledWith('time')
    await userEvent.click(buttons[2])
    expect(onOpen).toHaveBeenLastCalledWith('name')
    for (const gone of ['check-recap', 'check-reminders', 'check-reserve', 'check-after', 'publication-check-submit',
      'publication-autosaved']) {
      expect(screen.queryByTestId(gone)).toBeNull()
    }
  })

  it.each([
    ['startAt', '还没设开始'],
    ['endAt', '还没设截止'],
  ])('says which end of the time is missing when only one is (%s)', async (field, text) => {
    await i18next.changeLanguage('zh')
    show({ problems: [{ field, code: 'QB_PUBLICATION_FIELD_REQUIRED', message: '提交前须填写此项。' }] })
    expect(screen.getByTestId('check-todo-count')).toHaveTextContent('还差 1 项才能提交')
    expect(texts('check-todo-row-text')).toEqual([text])
  })

  it('writes a problem the server words as a sentence as it is (QB_TIER_NO_REWARD)', async () => {
    await i18next.changeLanguage('zh')
    show({ problems: [{ field: 'tiers', code: 'QB_TIER_NO_REWARD', message: '还没有给奖励的档位：至少一档要给奖励。' }] })
    expect(texts('check-todo-row-name')).toEqual(['奖励'])
    expect(texts('check-todo-row-text')).toEqual(['还没有给奖励的档位：至少一档要给奖励。'])
  })

  it('draws a grey bar for a section whose words are not known yet (P28, ⑦c)', async () => {
    await i18next.changeLanguage('zh')
    show({ pending: { audience: true }, recap: { ...RECAP, audience: null as unknown as string } })
    const row = document.querySelector<HTMLElement>('[data-testid="check-recap-row"][data-section="audience"]')!
    expect(within(row).getByTestId('check-recap-row-placeholder')).toBeInTheDocument()
    expect(within(row).queryByTestId('check-recap-row-text')).toBeNull()
  })

  it('ends a row with its figure, a grey bar while it is read, nothing when it could not be (P29c)', async () => {
    await i18next.changeLanguage('zh')
    const audience = () => document.querySelector<HTMLElement>('[data-testid="check-recap-row"][data-section="audience"]')!
    show({ figures: { audience: { pending: false, text: '现在约 640 人' } } })
    expect(within(audience()).getByTestId('check-recap-row-figure')).toHaveTextContent('· 现在约 640 人')
    cleanup()
    show({ figures: { audience: { pending: true, text: null } } })
    expect(within(audience()).getByTestId('check-recap-row-figure-placeholder')).toBeInTheDocument()
    expect(within(audience()).getByTestId('check-recap-row-text')).toHaveTextContent(RECAP.audience!)
    cleanup()
    show({ figures: { audience: { pending: false, text: null } } })
    expect(within(audience()).queryByTestId('check-recap-row-figure')).toBeNull()
    expect(within(audience()).queryByTestId('check-recap-row-figure-placeholder')).toBeNull()
  })

  it('writes the grey line for the languages missing under who can answer, after its figure (需求方 2026-12-15, S11c)', async () => {
    await i18next.changeLanguage('zh')
    const audience = () => document.querySelector<HTMLElement>('[data-testid="check-recap-row"][data-section="audience"]')!
    // S11c's 另一种: only Chinese offered.
    show({ recap: { ...RECAP, audience: '按条件 4 条：居住在日本或中国 · 20–45 岁 · 兴趣有茶或旅行 · 每周喝茶至少 3 次 · 用中文的学者' },
      figures: { audience: { pending: false, text: '现在约 640 人' } },
      notes: { audience: '用日文、英文的学者看不到：加上这两种语言的版本就能看到（在顶上切到日本語、English 写）。' } })
    expect(within(audience()).getByTestId('check-recap-row-text').parentElement).toHaveTextContent(
      '按条件 4 条：居住在日本或中国 · 20–45 岁 · 兴趣有茶或旅行 · 每周喝茶至少 3 次 · 用中文的学者 · 现在约 640 人')
    const note = within(audience()).getByTestId('check-recap-row-note')
    expect(note).toHaveTextContent(/^用日文、英文的学者看不到：加上这两种语言的版本就能看到（在顶上切到日本語、English 写）。$/)
    expect(note).toHaveClass('text-muted-foreground')
    expect(note.querySelector('a, button')).toBeNull()
    cleanup()
    // All three offered: no grey line.
    show({ notes: { audience: null } })
    expect(within(audience()).queryByTestId('check-recap-row-note')).toBeNull()
  })

  it('draws grey rows while the check has not answered, never 「还没设」', async () => {
    await i18next.changeLanguage('zh')
    show({ loading: true })
    expect(screen.queryByTestId('publication-check')).toBeNull()
    expect(document.body).not.toHaveTextContent(/还没设|还没填|未设置/)
  })

  it.each(['light', 'dark'])('passes axe in both states (%s)', async (appearance) => {
    document.documentElement.classList.toggle('dark', appearance === 'dark')
    show()
    await waitFor(() => expect(screen.getAllByTestId('check-reserve-row').length).toBeGreaterThan(0))
    await expectAccessible()
    document.documentElement.classList.remove('dark')
  })

  it('passes axe when not ready', async () => {
    show({ problems: [{ field: 'startAt', code: 'QB_PUBLICATION_FIELD_REQUIRED', message: 'Required.' }] })
    await expectAccessible()
  })
})
