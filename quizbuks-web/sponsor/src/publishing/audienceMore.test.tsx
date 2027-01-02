import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Condition } from '../qb/audience'
import { CATALOG_PATH, catalogRows } from '../test/audienceCatalog'
import { AudienceConditions, useConditionLine } from './AudienceConditions'

// Q119r (board S11 「加条件」): the conditions as the server describes them: 城市, 使用的语言, 在好好学习吧's, and
// those headquarters add. Their values are not drawn: built like the other popovers.

const FRIEND = '0193a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b'

// Two headquarters added: a number, and a code learners type.
const ADDED = { group: 'profile', source: 'ANSWER', question: null, options: [], order: 900 }
const CHILDREN = { ...ADDED, key: 'q-children', kind: 'NUMBER', name: { zh: '孩子人数' }, unit: { zh: '个' }, min: 0, max: 15 }
const MEMBER = { ...ADDED, key: 'q-member', kind: 'CODE', name: { zh: '会员号' }, unit: null, min: 4, max: 6,
  codeChars: 'DIGITS' }

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serve() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input
      : new Request(new URL(String(input), window.location.origin), { method: init?.method, body: init?.body })
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    if (path === CATALOG_PATH) return json(200, { items: catalogRows([CHILDREN, MEMBER]), offset: 0, limit: 500 })
    if (path === '/api/queries/qb.sponsor.audience-topics') {
      return json(200, { items: [{ kind: 'TOPIC', valueId: 'tea', name: JSON.stringify({ zh: '茶', en: 'Tea' }) },
        { kind: 'TOPIC', valueId: 'ramen', name: JSON.stringify({ zh: '拉面', en: 'Ramen' }) }], offset: 0, limit: 1000 })
    }
    if (path === '/api/queries/qb.sponsor.platform-achievements') {
      return json(200, { items: [{ kind: 'PLATFORM_ACHIEVEMENT', valueId: FRIEND, name: JSON.stringify({ zh: '平台之友', en: 'Platform friend' }) }],
        offset: 0, limit: 1000 })
    }
    return json(200, { items: [], offset: 0, limit: 100 })
  })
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

beforeEach(async () => {
  await i18next.changeLanguage('zh')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the criteria S11 adds (Q119r)', () => {
  it('shows each new condition\'s row and line, and edits them in their popovers', async () => {
    serve()
    const changes = vi.fn()
    const { container } = renderBuilder([
      { key: 'interest', options: ['TEA', 'TRAVEL'] },
      { key: 'city', options: ['CN:上海', 'JP:东京'] },
      { key: 'language', options: ['zh'] },
      { key: 'tenure', min: 6, max: 120 },
      { key: 'passes', min: 3, max: 1000 },
      { key: 'platformAchievement', options: [FRIEND] },
    ], changes)
    const row = (key: string) => screen.getByTestId(`audience-${key}`)
    await screen.findByTestId('audience-interest')
    expect(row('interest')).toHaveTextContent('兴趣学者资料包含任一茶旅行')
    expect(row('city')).toHaveTextContent('城市学者资料是其中之一上海东京')
    expect(row('language')).toHaveTextContent('使用的语言学者资料是其中之一中文')
    expect(row('tenure')).toHaveTextContent('成为学者多久在好好学习吧至少6 个月')
    expect(row('passes')).toHaveTextContent('一共合格几次在好好学习吧至少3 次')
    await waitFor(() => expect(row('platformAchievement')).toHaveTextContent('有平台的某个成就在好好学习吧包含任一平台之友'))
    expect([...screen.getByTestId('lines').children].map((li) => li.textContent)).toEqual([
      '兴趣：茶、旅行', '城市：上海、东京', '使用的语言：中文', '成为学者多久：6 个月', '一共合格几次：3 次',
      '有平台的某个成就：平台之友'])
    await expectAccessible(container)

    // 城市: a search over the list by any name; a city is named by its country and Chinese name.
    await userEvent.click(screen.getByTestId('audience-city-values'))
    const cities = await screen.findByTestId('audience-city-editor')
    await userEvent.type(within(cities).getByTestId('audience-city-find'), 'Osaka')
    await userEvent.click(within(cities).getByTestId('audience-city-JP:大阪'))
    expect(changes).toHaveBeenLastCalledWith(expect.arrayContaining([{ key: 'city', options: ['CN:上海', 'JP:东京', 'JP:大阪'] }]))
    // Found, but all chosen: listed with the chosen ones, no empty country heading under them.
    await userEvent.clear(within(cities).getByTestId('audience-city-find'))
    await userEvent.type(within(cities).getByTestId('audience-city-find'), '上海')
    expect(within(cities).queryByRole('group', { name: '中国' })).toBeNull()
    expect(cities).not.toHaveTextContent('没有找到城市')
    await userEvent.clear(within(cities).getByTestId('audience-city-find'))
    await userEvent.type(within(cities).getByTestId('audience-city-find'), '没有这个城市')
    expect(cities).toHaveTextContent('没有找到城市')
    await userEvent.keyboard('{Escape}')

    // 至少 N: one number, up to the criterion's bound.
    await userEvent.click(screen.getByTestId('audience-tenure-values'))
    const tenure = await screen.findByTestId('audience-tenure-editor')
    expect(tenure).toHaveTextContent('0 至 120 个月')
    expect(within(tenure).queryByTestId('audience-tenure-max')).toBeNull()
    await userEvent.clear(within(tenure).getByTestId('audience-tenure-min'))
    await userEvent.type(within(tenure).getByTestId('audience-tenure-min'), '12')
    expect(changes).toHaveBeenLastCalledWith(expect.arrayContaining([{ key: 'tenure', min: 12, max: 120 }]))
    await userEvent.keyboard('{Escape}')

    // The platform's achievements, by name.
    await userEvent.click(screen.getByTestId('audience-platformAchievement-values'))
    const editor = await screen.findByTestId('audience-platformAchievement-editor')
    expect(within(editor).getByRole('checkbox', { name: '平台之友' })).toBeChecked()
  })

  it('adds 在好好学习吧\'s items as 「至少」', async () => {
    serve()
    const changes = vi.fn()
    renderBuilder([], changes)
    await screen.findByTestId('audience-passes-on')
    const platform = within(screen.getByTestId('audience-add')).getByRole('group', { name: '在好好学习吧' })
    expect(within(platform).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['成为学者多久', '一共合格几次', '有平台的某个成就', '某个主题的近期水平'])
    await userEvent.click(screen.getByTestId('audience-passes-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'passes', min: 1, max: 1000 }])
    expect(screen.getByTestId('audience-passes-cmp')).toHaveTextContent('至少')
    await userEvent.click(screen.getByTestId('audience-platformAchievement-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'passes', min: 1, max: 1000 },
      { key: 'platformAchievement', options: [] }])
  })

  it('draws a computed condition\'s boxes from its description, and reads it in a line', async () => {
    serve()
    const changes = vi.fn()
    const { container } = renderBuilder([], changes)
    await userEvent.click(await screen.findByTestId('audience-topicLevel-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'topicLevel', params: { topic: null, days: 90, passed: 3, average: 80 } }])
    const boxes = screen.getByTestId('audience-topicLevel-values')
    expect(boxes).toHaveTextContent('看最近多少天天7–365至少合格次1–50')
    await expectAccessible(container)
    await userEvent.click(within(boxes).getByTestId('audience-topicLevel-topic'))
    await userEvent.type(await screen.findByTestId('audience-topicLevel-topic-find'), '茶')
    await userEvent.click(screen.getByTestId('audience-topicLevel-topic-option'))
    await userEvent.clear(within(boxes).getByTestId('audience-topicLevel-days'))
    await userEvent.type(within(boxes).getByTestId('audience-topicLevel-days'), '30')
    expect(changes).toHaveBeenLastCalledWith([{ key: 'topicLevel',
      params: { topic: 'tea', days: 30, passed: 3, average: 80 } }])
    expect(screen.getByTestId('lines')).toHaveTextContent('某个主题的近期水平：茶：最近 30 天至少合格 3 次，平均 80 分以上')
  })

  it('offers what headquarters added: a number compared any way, and a code typed in its form', async () => {
    serve()
    const changes = vi.fn()
    renderBuilder([], changes)
    await userEvent.click(await screen.findByTestId('audience-q-children-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'q-children', min: 0, max: 15 }])
    await userEvent.click(screen.getByTestId('audience-q-children-cmp'))
    await userEvent.click(await screen.findByRole('option', { name: '在之间' }))
    await userEvent.click(screen.getByTestId('audience-q-children-values'))
    const editor = await screen.findByTestId('audience-q-children-editor')
    // Both ends, though they still stand at the condition's own bounds.
    await userEvent.clear(within(editor).getByTestId('audience-q-children-max'))
    await userEvent.type(within(editor).getByTestId('audience-q-children-max'), '3')
    expect(changes).toHaveBeenLastCalledWith([{ key: 'q-children', min: 0, max: 3 }])
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByTestId('audience-q-member-on'))
    await userEvent.click(screen.getByTestId('audience-q-member-values'))
    const codes = await screen.findByTestId('audience-q-member-editor')
    await userEvent.type(within(codes).getByTestId('audience-q-member-code'), '12')
    expect(within(codes).getByTestId('audience-q-member-add')).toBeDisabled()
    await userEvent.type(within(codes).getByTestId('audience-q-member-code'), '34{Enter}')
    expect(changes).toHaveBeenLastCalledWith([{ key: 'q-children', min: 0, max: 3 }, { key: 'q-member', options: ['1234'] }])
  })
})
