import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AskedItem } from './customItems'

// The three languages (2026-12-16): a text missing in the interface language is shown in its author's original.
const runQuery = vi.fn()
vi.mock('@jabiz/client', async (original) => ({ ...(await original<object>()),
  runQuery: (...args: unknown[]) => runQuery(...args) }))

const { bindableOriginal, readBindableNodes } = await import('./tree/api')
const { CustomItemQuestion } = await import('./CustomItemQuestion')
const audience = await import('./audience')

afterEach(() => {
  cleanup()
  runQuery.mockReset()
})

describe("a bindable node's original", () => {
  it("is the platform's for an operator's copy, as for the platform's map, and the Sponsor's for their own", async () => {
    const row = (treeId: string, ownerKind: string) => ({ treeId, ownerKind, subjectKind: 'TAKER',
      treeName: '{"en":"Tea","zh":"茶"}', nodeId: 'n', name: '{"en":"Leaf","zh":"叶"}' })
    runQuery.mockResolvedValue({ items: [row('p', 'PLATFORM'), row('o', 'OPERATOR'), row('s', 'SPONSOR')] })
    const nodes = await readBindableNodes()
    expect(nodes.map((node) => node.ownerKind)).toEqual(['PLATFORM', 'OPERATOR', 'SPONSOR'])
    expect(nodes.map((node) => bindableOriginal(node, 'ja'))).toEqual(['zh', 'zh', 'ja'])
    expect(bindableOriginal({ ownerKind: 'SPONSOR' }, null)).toBeNull()
  })
})

describe('a custom item as a Learner answers it', () => {
  const item: AskedItem = { key: 'k', kind: 'NUMBER', question: { en: 'How many cups?', ja: '何杯？' },
    unit: { en: 'cups', ja: '杯' }, options: [], min: 0, max: 10, active: true, myOptions: [], myNumber: null }

  it('shows the reader their language when written', () => {
    render(<CustomItemQuestion item={item} value={{ key: 'k', options: null, number: 1 }} onChange={() => {}}
      language="en" original="ja" />)
    expect(screen.getByTestId('custom-question-text')).toHaveTextContent('How many cups?')
  })

  it("shows a language not written in the Sponsor's original, not the first by code", () => {
    render(<CustomItemQuestion item={item} value={{ key: 'k', options: null, number: 1 }} onChange={() => {}}
      language="zh" original="ja" />)
    expect(screen.getByTestId('custom-question-text')).toHaveTextContent('何杯？')
  })
})

describe('the audience reads', () => {
  it('no longer read the platform achievements here (the conditions read them with their original)', () => {
    expect(Object.keys(audience)).not.toContain('readPlatformAchievements')
  })
})
