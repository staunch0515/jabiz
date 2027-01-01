import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { addressCounts, formOf, inputOf, toPublication } from './api'
import { AudienceConditions } from './AudienceConditions'
import { useDraftSummaries, type SummaryFacts } from './draftSummaries'

/** IP-REGION: 「严格限制」 under 「居住的国家或地区」: where it shows, what it says, and what a save sends. */

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
})

function Regions({ initial }: { initial: string[] }) {
  const [value, setValue] = useState(initial)
  const [strict, setStrict] = useState(false)
  return (
    <AudienceConditions value={[]} onChange={() => {}} disabled={false}
      regions={{ value, options: ['GLOBAL', 'US', 'JP'], label: (region) => region, onChange: setValue,
        byAddress: addressCounts('PUBLIC', value) ? { value: strict, onChange: setStrict } : undefined }} />
  )
}
const page = (initial: string[]) => render(
  <QueryClientProvider client={new QueryClient()}><Regions initial={initial} /></QueryClientProvider>)

describe('the strict regions (IP-REGION)', () => {
  it('is a tick under the regions, off at first, with what it does and what it cannot do', async () => {
    const { container } = page(['US'])
    const box = screen.getByRole('checkbox', { name: '严格限制：同时检查上网地址（IP）' })
    expect(box).not.toBeChecked()
    expect(box).toHaveAccessibleDescription(/开始答题和打开电子奖品时.*VPN/)
    await expectAccessible(container)
    await userEvent.setup().click(box)
    expect(box).toBeChecked()
  })

  it('is not there for everyone', () => {
    page(['GLOBAL'])
    expect(screen.queryByTestId('publication-regions-by-address')).toBeNull()
  })

  it('is sent only when ticked and where the regions leave somebody out', () => {
    const form = { ...formOf(null), name: 'x', quizId: 'q1', versionId: 'v1', regions: ['US'], regionsByAddress: true }
    const sent = (over: Partial<typeof form>) => inputOf({ ...form, ...over }, 'p1', 1).input
    expect(sent({})).toMatchObject({ regionsByAddress: true })
    for (const over of [{ regionsByAddress: false }, { regions: ['GLOBAL'] }, { audience: 'INVITED' as const }]) {
      expect(sent(over)).toBeDefined()
      expect(sent(over)).not.toHaveProperty('regionsByAddress')
    }
    expect(toPublication({ regionsByAddress: true }).regionsByAddress).toBe(true)
    expect(toPublication({}).regionsByAddress).toBe(false)
  })

  it.each([
    ['zh', '所有学者 · 居住的国家或地区：US · IP 地址也须在当地'],
    ['ja', 'すべての学者 · 住んでいる国・地域：US · IP アドレスも現地に限る'],
    ['en', 'All Learners · Country or region of residence: US · IP address must be there too'],
  ])('is said in the closed section in %s', async (language, line) => {
    await i18next.changeLanguage(language)
    const { result } = renderHook(() => useDraftSummaries())
    const facts: SummaryFacts = {
      form: { ...formOf(null), audience: 'PUBLIC', regions: ['US'], regionsByAddress: true }, rewardMethod: 'PLATFORM',
      quizTitle: null, versionLabel: null, questionCount: null, points: null, fullScore: null, missing: [], node: null,
      waiting: null, conditions: [], conditionLine: () => '', regions: 'US', regionNames: ['US'], sharedVideo: false,
      billable: [], charged: false,
    }
    expect(result.current(facts).audience).toBe(line)
  })
})
