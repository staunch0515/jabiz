import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import '../messages'
import { formOf, inputOf, type PublicationForm } from './api'
import { groupTotal, QuestionDraw } from './QuestionDraw'

/**
 * Board QB5 (PubEditDrawGroups, canvas MoDRs 1797821444-da09), in Chinese: 「每人答哪些题」 with four options, only
 * one chosen; 「每人全部都考」 not possible for 1,000 questions, said under it; by group one row a group 「这组有 N 题」
 * 「每人 [n] 题」, not grouped last; the total 「每人 20 题 · 满分 100 分」 and what Takers see.
 */
const GROUPS = [
  { groupId: 'g1', name: '茶山与产区', seq: 1, questionCount: 240 },
  { groupId: 'g2', name: '品种与树龄', seq: 2, questionCount: 210 },
  { groupId: 'g3', name: '制茶工艺', seq: 3, questionCount: 230 },
  { groupId: 'g4', name: '冲泡与品鉴', seq: 4, questionCount: 180 },
  { groupId: 'g5', name: '茶史与茶俗', seq: 5, questionCount: 120 },
  { groupId: 'UNGROUPED', name: '', seq: 99, questionCount: 20 },
]

function serve() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ items: GROUPS,
    offset: 0, limit: 200 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function Harness({ initial, problems = {}, onForm }: { initial: Partial<PublicationForm>
  problems?: Record<string, string>; onForm?: (form: PublicationForm) => void }) {
  const [form, setForm] = useState<PublicationForm>({ ...formOf(null), versionId: 'v2', ...initial })
  const set = (next: PublicationForm) => {
    setForm(next)
    onForm?.(next)
  }
  const total = form.draw === 'group' ? groupTotal(form.groupQuotas) || null : null
  return (
    <QuestionDraw form={form} versionId="v2" questionCount={1000} maxPerAttempt={100} difficultyCounts={null}
      fullScore={total === null ? null : total * 5} total={total} disabled={false} problemOf={(field) => problems[field]}
      onMode={(draw) => set({ ...form, draw })} onPickCount={(pickCount) => set({ ...form, pickCount })}
      onQuota={(level, value) => set({ ...form, quotas: { ...form.quotas, [level]: value } })}
      onGroupQuotas={(groupQuotas) => set({ ...form, groupQuotas })} />
  )
}

function show(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim()

beforeAll(() => i18next.changeLanguage('zh'))
afterAll(() => i18next.changeLanguage('en'))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('board QB5: which questions each Learner answers', () => {
  it('offers four ways, one chosen, and says why all cannot be asked of 1,000 questions', async () => {
    serve()
    show(<Harness initial={{ draw: 'random' }} />)
    const options = ['all', 'random', 'difficulty', 'group'].map((mode) => screen.getByTestId(`publication-draw-${mode}`))
    expect(options.map((o) => text(within(o).getByRole('radio').parentElement!.querySelector('label')))).toEqual(
      ['每人全部都考', '从全部里随机抽', '按难度抽', '按分组抽'])
    expect(text(screen.getByTestId('publication-draw-all-hint')))
      .toBe('这个知识问答有 1,000 题，超过每次至多 100 题，不能全考。')
    expect(within(options[0]).getByRole('radio')).toBeDisabled()
    expect(text(screen.getByTestId('publication-draw-group-hint'))).toBe('每人从每组抽几题；不看难度。')
  })

  it('by group: one row a group with its count, not grouped last, the total and what Learners see', async () => {
    serve()
    let latest: PublicationForm | null = null
    const { container } = show(<Harness initial={{ draw: 'random' }} onForm={(f) => { latest = f }} />)
    await userEvent.click(within(screen.getByTestId('publication-draw-group')).getByRole('radio'))
    await waitFor(() => expect(screen.getByTestId('publication-group-quota-g1')).toBeInTheDocument())
    const rows = screen.getAllByTestId(/^publication-group-quota-[^-]+$/)
    expect(rows.map((row) => text(row.querySelector('label')))).toEqual(
      ['茶山与产区', '品种与树龄', '制茶工艺', '冲泡与品鉴', '茶史与茶俗', '未分组'])
    expect(text(within(rows[0]).getByText(/这组有/))).toBe('这组有 240 题')
    const counts = { g1: '5', g2: '4', g3: '5', g4: '4', g5: '2', UNGROUPED: '0' }
    for (const [group, value] of Object.entries(counts)) {
      await userEvent.type(screen.getByTestId(`publication-group-quota-${group}-input`), value)
    }
    expect(text(screen.getByTestId('publication-group-total'))).toBe('每人 20 题 · 满分 100 分学者看到「从 1,000 题中随机 20 题」')
    // Sent as each group's count, 0 included; no count at random, no draw by difficulty.
    const { input } = inputOf(latest!, 'p1', 3)
    expect(input).toMatchObject({ pickCount: null, pickByGroup: { g1: 5, g2: 4, g3: 5, g4: 4, g5: 2, UNGROUPED: 0 } })
    expect(input).not.toHaveProperty('pickByDifficulty')
    await expectAccessible(container)
  })

  it('says to fill in again when the chosen version does not have a group of the counts', async () => {
    serve()
    show(<Harness initial={{ draw: 'group', groupQuotas: { gone: '3' } }}
      problems={{ 'pickByGroup.gone': '要重新填' }} />)
    expect(await screen.findByTestId('publication-group-refill')).toHaveTextContent('所选版本的分组变了，要重新填。')
  })
})
