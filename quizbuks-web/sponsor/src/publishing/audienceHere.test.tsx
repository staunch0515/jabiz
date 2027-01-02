import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Condition } from '../qb/audience'
import { CATALOG_PATH, catalogRows } from '../test/audienceCatalog'
import { AudienceConditions, AudienceCountLine, useConditionLine } from './AudienceConditions'

// P30 (board S11 「＋ 加条件」): the group 「在我这里」 and its five items, the 学者资料 items in the board's order (S11-2),
// and a count that failed (S11-3, ⑦d).

const LEAF = '0193a5b2-0000-7000-8000-000000000001'
const COLD = '0193a5b2-0000-7000-8000-000000000002'
const SENIOR = '0193a5b2-0000-7000-8000-000000000003'
const MIDDLE = '0193a5b2-0000-7000-8000-000000000004'
const GUEST = '0193a5b2-0000-7000-8000-000000000005'
const TEA_FRIEND = '0193a5b2-0000-7000-8000-000000000006'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const names = (zh: string, en: string) => JSON.stringify({ zh, en })
const TIERS = names('茶客层级', 'Tea levels')
const OWN = [
  { kind: 'QUIZ', valueId: LEAF, name: '一片叶子背后的山', treeId: null, treeName: null, seq: 1 },
  { kind: 'QUIZ', valueId: COLD, name: '冷泡入门', treeId: null, treeName: null, seq: 2 },
  { kind: 'TIER', valueId: GUEST, name: names('茶客', 'Guest'), treeId: 't1', treeName: TIERS, seq: 1 },
  { kind: 'TIER', valueId: MIDDLE, name: names('中级茶客', 'Regular'), treeId: 't1', treeName: TIERS, seq: 2 },
  { kind: 'TIER', valueId: SENIOR, name: names('高级茶客', 'Senior'), treeId: 't1', treeName: TIERS, seq: 3 },
  { kind: 'ACHIEVEMENT', valueId: TEA_FRIEND, name: names('茶友', 'Tea friend'), treeId: null, treeName: null, seq: 1 },
]

function serve(own: unknown[] | 'fail' = OWN) {
  const asked: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input
      : new Request(new URL(String(input), window.location.origin), { method: init?.method, body: init?.body })
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    asked.push(path)
    if (path === CATALOG_PATH) return json(200, { items: catalogRows(), offset: 0, limit: 500 })
    if (path === '/api/queries/qb.sponsor.audience-here-values') {
      return own === 'fail' ? json(500, { detail: 'down' }) : json(200, { items: own, offset: 0, limit: 1000 })
    }
    return json(200, { items: [], offset: 0, limit: 100 })
  })
  return asked
}

function Builder({ initial, onChange }: { initial: Condition[]; onChange?: (value: Condition[]) => void }) {
  const [value, setValue] = useState(initial)
  const line = useConditionLine([])
  return (
    <>
      <AudienceConditions value={value} disabled={false} items={[]}
        onChange={(next) => { setValue(next); onChange?.(next) }} />
      <ul data-testid="lines">{value.map((condition) => <li key={condition.key}>{line(condition)}</li>)}</ul>
    </>
  )
}

function renderBuilder(initial: Condition[], onChange?: (value: Condition[]) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><Builder initial={initial} onChange={onChange} /></QueryClientProvider>)
}

const buttons = (group: string) => within(within(screen.getByTestId('audience-add')).getByRole('group', { name: group }))
  .getAllByRole('button').map((button) => button.textContent)

beforeEach(async () => {
  await i18next.changeLanguage('zh')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('「在我这里」 (P30, board S11)', () => {
  it('is a group of its own between 学者资料 and 在好好学习吧, and 学者资料 is in the board\'s order', async () => {
    serve()
    renderBuilder([])
    await screen.findByTestId('audience-city-on')
    const groups = within(screen.getByTestId('audience-add')).getAllByRole('group')
      .map((group) => group.getAttribute('aria-label') ?? group.textContent)
    expect(groups.indexOf('学者资料')).toBeLessThan(groups.indexOf('在我这里'))
    expect(groups.indexOf('在我这里')).toBeLessThan(groups.indexOf('在好好学习吧'))
    // S11-2: 居住的国家或地区 · 城市 · 年龄 · 性别 · 使用的语言 · 职业 · 兴趣 (while the rules are not read).
    expect(buttons('学者资料').filter((name) => name !== '居住的国家或地区'))
      .toEqual(['城市', '邮编', '年龄', '性别', '使用的语言', '职业', '兴趣'])
    // 是我的哪一层 names the Sponsor's tier graph: 「（茶客层级）」.
    await waitFor(() => expect(buttons('在我这里')).toEqual(['答过某个知识问答', '合格过某个知识问答', '在这里答完几次',
      '是我的哪一层（茶客层级）', '有我的某个成就']))
  })

  it('adds each item: the sets empty to choose, 在这里答完几次 as 「至少 1 次」', async () => {
    serve()
    const changes = vi.fn()
    renderBuilder([], changes)
    await userEvent.click(await screen.findByTestId('audience-hereAnswers-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'hereAnswers', min: 1, max: 1000 }])
    expect(screen.getByTestId('audience-hereAnswers-cmp')).toHaveTextContent('至少')
    await userEvent.click(screen.getByTestId('audience-hereTier-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'hereAnswers', min: 1, max: 1000 }, { key: 'hereTier', options: [] }])
  })

  it('shows each row from 「在我这里」 with the Sponsor\'s own names, and edits them', async () => {
    serve()
    const changes = vi.fn()
    const { container } = renderBuilder([
      { key: 'hereAnswered', options: [LEAF] },
      { key: 'herePassed', options: [COLD] },
      { key: 'hereAnswers', min: 3, max: 1000 },
      { key: 'hereTier', options: [SENIOR] },
      { key: 'hereAchievement', options: [TEA_FRIEND] },
    ], changes)
    const row = (key: string) => screen.getByTestId(`audience-${key}`)
    await screen.findByTestId('audience-hereAnswered')
    await waitFor(() => expect(row('hereAnswered')).toHaveTextContent('答过某个知识问答在我这里包含任一一片叶子背后的山'))
    expect(row('herePassed')).toHaveTextContent('合格过某个知识问答在我这里包含任一冷泡入门')
    expect(row('hereAnswers')).toHaveTextContent('在这里答完几次在我这里至少3 次')
    expect(row('hereTier')).toHaveTextContent('是我的哪一层（茶客层级）在我这里是其中之一高级茶客')
    expect(row('hereAchievement')).toHaveTextContent('有我的某个成就在我这里包含任一茶友')
    expect([...screen.getByTestId('lines').children].map((li) => li.textContent)).toEqual([
      '答过某个知识问答：一片叶子背后的山', '合格过某个知识问答：冷泡入门', '在这里答完几次：3 次',
      '是我的哪一层：高级茶客', '有我的某个成就：茶友'])
    await expectAccessible(container)

    // The levels of the Sponsor's tier graph, in its order; one more is any of them (kept in the graph's order).
    await userEvent.click(await screen.findByTestId('audience-hereTier-values'))
    const tiers = await screen.findByTestId('audience-hereTier-editor')
    expect(within(tiers).getAllByRole('checkbox').map((box) => box.getAttribute('aria-label')
      ?? box.closest('label')?.textContent ?? box.parentElement?.textContent)).toEqual(['茶客', '中级茶客', '高级茶客'])
    await userEvent.click(within(tiers).getByTestId(`audience-hereTier-${MIDDLE}`))
    expect(changes).toHaveBeenLastCalledWith(expect.arrayContaining([{ key: 'hereTier', options: [MIDDLE, SENIOR] }]))
    await userEvent.keyboard('{Escape}')

    // The Sponsor's quizzes.
    await userEvent.click(screen.getByTestId('audience-hereAnswered-values'))
    const quizzes = await screen.findByTestId('audience-hereAnswered-editor')
    expect(within(quizzes).getByRole('checkbox', { name: '一片叶子背后的山' })).toBeChecked()
    expect(within(quizzes).getByRole('checkbox', { name: '冷泡入门' })).not.toBeChecked()
  })

  it('shows each value once when the names arrive after the row (two 「…」 do not leave a stale chip)', async () => {
    serve()
    renderBuilder([{ key: 'hereTier', options: [MIDDLE, SENIOR] }])
    await screen.findByTestId('audience-hereTier')
    const chips = () => [...screen.getByTestId('audience-hereTier-values').querySelectorAll('span')].map((c) => c.textContent)
    await waitFor(() => expect(chips()).toEqual(['中级茶客', '高级茶客']))
  })

  it('lists the levels low to high, as the tier graph has them, whatever order they were stored in (review of #1020)', async () => {
    serve()
    renderBuilder([{ key: 'hereTier', options: [SENIOR, MIDDLE] }, { key: 'hereAnswered', options: [COLD, LEAF] }])
    await screen.findByTestId('audience-hereTier')
    const chips = (key: string) => [...screen.getByTestId(`audience-${key}-values`).querySelectorAll('span')]
      .map((c) => c.textContent)
    await waitFor(() => expect(chips('hereTier')).toEqual(['中级茶客', '高级茶客']))
    expect(chips('hereAnswered')).toEqual(['一片叶子背后的山', '冷泡入门'])
    expect(screen.getByTestId('lines').children[0]).toHaveTextContent('是我的哪一层：中级茶客、高级茶客')
  })

  it('says what is missing: no tier graph yet (with the way to 技能与成就), no quiz, no achievement', async () => {
    serve([])
    renderBuilder([{ key: 'hereTier', options: [] }, { key: 'hereAnswered', options: [] },
      { key: 'hereAchievement', options: [] }])
    await userEvent.click(await screen.findByTestId('audience-hereTier-values'))
    const none = await screen.findByTestId('audience-hereTier-none')
    expect(none).toHaveTextContent('还没有层级树')
    expect(within(none).getByRole('link')).toHaveAttribute('href', '/skills')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByTestId('audience-hereAnswered-values'))
    expect(await screen.findByTestId('audience-hereAnswered-none')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByTestId('audience-hereAchievement-values'))
    expect(await screen.findByTestId('audience-hereAchievement-none')).toBeInTheDocument()
  })

  it('says when the values could not be read', async () => {
    serve('fail')
    renderBuilder([{ key: 'hereTier', options: [SENIOR] }])
    await userEvent.click(await screen.findByTestId('audience-hereTier-values'))
    const editor = await screen.findByTestId('audience-hereTier-editor')
    expect(await within(editor).findByRole('alert')).toHaveTextContent('没能读出')
  })
})

describe('the count line (P30, S11-3, ⑦d)', () => {
  it('says the count failed and offers 「重试」 instead of 「正在统计…」', async () => {
    const retry = vi.fn()
    const { rerender, container } = render(<AudienceCountLine count={null} pending={false} failed onRetry={retry} />)
    expect(screen.getByTestId('audience-count-failed')).toHaveTextContent('没能统计出人数')
    expect(screen.queryByText('正在统计…')).toBeNull()
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('audience-count-retry'))
    expect(retry).toHaveBeenCalledOnce()
    // Counting again: 「正在统计…」 while it runs.
    rerender(<AudienceCountLine count={null} pending failed onRetry={retry} />)
    expect(screen.queryByTestId('audience-count-failed')).toBeNull()
    expect(screen.getByTestId('audience-count-result')).toHaveTextContent('正在统计')
    rerender(<AudienceCountLine count={{ count: 640, fewerThan: null } as never} pending={false} />)
    expect(screen.getByTestId('audience-count-result')).toHaveTextContent('640')
  })
})
