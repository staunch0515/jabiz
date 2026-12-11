import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { VersionsPanel } from './VersionsPanel'

// P29 (S9-1): the 版本 section writes versions as the boards do, 「第 3 版（11月25日）」 (S9's closed summary), the day
// without the time, and has no table/card switch.

const VERSIONS = [
  { versionId: 'v3', versionNo: 3, label: 'v1.2', title: '一片叶子背后的山', kind: 'SCORED', language: 'zh', languages: 'zh,en',
    questionCount: 10, fullScore: 50, versionedAt: '2026-11-25T08:28:32Z', contentHash: 'h3' },
  { versionId: 'v1', versionNo: 1, label: 'v1.0', title: '一片叶子背后的山', kind: 'SCORED', language: 'zh', languages: 'zh',
    questionCount: 1, fullScore: 5, versionedAt: '2026-11-02T01:00:05Z', contentHash: 'h1' },
]

function serve() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input
      : new Request(new URL(String(input), window.location.origin), { method: init?.method, body: init?.body })
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const items = path === '/api/queries/qb.sponsor.quiz-versions' ? VERSIONS : []
    return new Response(JSON.stringify({ items, offset: 0, limit: 100 }), { status: 200,
      headers: { 'Content-Type': 'application/json' } })
  })
}

async function open(language: string) {
  await i18next.changeLanguage(language)
  serve()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><VersionsPanel quizId="q1" stale={false} /></QueryClientProvider>)
  await waitFor(() => expect(screen.getAllByTestId('version-row')).toHaveLength(2))
  return screen.getAllByTestId('version-row')
}

const text = (element: HTMLElement) => element.textContent?.replace(/[\u00a0\u202f]/g, ' ')

afterEach(async () => {
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
})

describe('the 版本 section (P29, S9-1)', () => {
  it.each([
    ['zh', ['第 3 版（11月25日）', '第 1 版（11月2日）'], '一片叶子背后的山 · 中文 · English · 10 题 · 满分 50', '查看第 3 版'],
    ['ja', ['第3版（11月25日）', '第1版（11月2日）'], '一片叶子背后的山 · 中文 · English · 10 問 · 満点 50', '第3版を表示'],
    ['en', ['Version 3 (Nov 25)', 'Version 1 (Nov 2)'], '一片叶子背后的山 · 中文 · English · 10 questions · full score 50',
      'View version 3'],
  ])('writes 第 N 版 and the day, never the label or the time (%s)', async (language, names, facts, view) => {
    const rows = await open(language)
    expect(rows.map((row) => text(within(row).getByTestId('version-name')))).toEqual(names)
    expect(text(within(rows[0]).getByTestId('version-facts'))).toBe(facts)
    expect(within(rows[0]).getByTestId('version-view')).toHaveAccessibleName(view)
    const all = text(screen.getByTestId('versions-panel'))!
    expect(all).not.toMatch(/v1\.\d|:\d\d/)
  })

  it('has no table or card switch, and keeps the label for the end-to-end tests', async () => {
    const rows = await open('zh')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByText('表格')).toBeNull()
    expect(screen.queryByText('卡片')).toBeNull()
    expect(rows[0]).toHaveAttribute('data-label', 'v1.2')
    await expectAccessible()
  })
})
