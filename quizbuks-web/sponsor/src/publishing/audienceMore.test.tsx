import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWERED_CRITERIA, CRITERIA, criterionOf, type Condition } from '../qb/audience'
import { AudienceConditions, useConditionLine } from './AudienceConditions'

// Q119r (board S11 「加条件」): the criteria the board draws that were not there: 城市, 使用的语言 and 在好好学习吧's three,
// and 茶. Their values are not drawn: built like the other popovers.

const FRIEND = '0193a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serve() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input
      : new Request(new URL(String(input), window.location.origin), { method: init?.method, body: init?.body })
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    if (path === '/api/queries/qb.sponsor.platform-achievements') {
      return json(200, { items: [{ achievementId: FRIEND, name: JSON.stringify({ zh: '平台之友', en: 'Platform friend' }) }],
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
  it('mirrors AudienceCriteria: 茶 after 美食, the new keys, and only the answered ones on the answers\' page', () => {
    expect(criterionOf('interest')?.options.slice(0, 3)).toEqual(['FOOD', 'TEA', 'TRAVEL'])
    expect(CRITERIA.map((criterion) => criterion.key)).toEqual(['gender', 'age', 'occupation', 'interest', 'city',
      'postal', 'language', 'tenure', 'passes', 'platformAchievement', 'hereAnswered', 'herePassed', 'hereAnswers', 'hereTier',
      'hereAchievement'])
    expect(ANSWERED_CRITERIA.map((criterion) => criterion.key)).toEqual(['gender', 'age', 'occupation', 'interest'])
  })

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
    const platform = within(screen.getByTestId('audience-add')).getByRole('group', { name: '在好好学习吧' })
    expect(within(platform).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['成为学者多久', '一共合格几次', '有平台的某个成就'])
    await userEvent.click(screen.getByTestId('audience-passes-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'passes', min: 1, max: 1000 }])
    expect(screen.getByTestId('audience-passes-cmp')).toHaveTextContent('至少')
    await userEvent.click(screen.getByTestId('audience-platformAchievement-on'))
    expect(changes).toHaveBeenLastCalledWith([{ key: 'passes', min: 1, max: 1000 },
      { key: 'platformAchievement', options: [] }])
  })
})
