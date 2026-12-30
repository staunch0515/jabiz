// The three languages (the owner, 2026-12-16): every text the Sponsor console shows is in the interface language,
// else in the language its author wrote it in - the Sponsor's own for their items, maps, levels and shares, the
// platform's (Chinese) for the platform's maps, the providing Sponsor's for another's shared video, the official
// Sponsor's for the platform's achievements - never the first language by code. Most texts below are written in
// English and Japanese only, the author writing Japanese: read in Chinese they are the Japanese, where the old order by
// code gave the English.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook, screen } from '@testing-library/react'
import type { TFunction } from 'i18next'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const runQuery = vi.hoisted(() => vi.fn())
vi.mock('@jabiz/client', async (importOriginal) => ({ ...(await importOriginal<object>()), runQuery }))

import './messages'
import { SPONSOR } from './messages'
import type { ConversationRow } from './conversations/api'
import { bucketsOf, CUSTOM_ITEMS_QUERY, itemName, optionName, textIn, type CustomItem } from './criteria/api'
import { publicationsOf } from './content/api'
import { usedLine } from './content/library'
import { SPONSOR_QUERY } from './profile/api'
import { useConditionLine } from './publishing/AudienceConditions'
import { formOf, searchPublications, type Publication } from './publishing/api'
import { PUBLICATIONS_QUERY } from './publishing/paths'
import { HERE_VALUES_QUERY, hereName, PLATFORM_ACHIEVEMENTS_QUERY, readPlatformAchievements, useBuiltInValues,
  type HereValue, type PlatformAchievement } from './publishing/conditionValues'
import { useDraftSummaries, type SummaryFacts } from './publishing/draftSummaries'
import { useConditionsText } from './publishing/shared'
import { useGain, useViewSummaries, type Gain, type ViewFacts } from './publishing/viewSummaries'
import { PublicationRowItem } from './rows/PublicationRow'
import { aboutLine, tierText } from './scholars/conversations/format'
import { readCatalog } from './sharedvideos/api'
import { readVideoUse } from './videouses/api'

/** Written in English and Japanese; the author's language Japanese. */
const WRITTEN = { en: 'Tea lover', ja: '茶好き' }
/** The platform's: written in English and Chinese, the platform writing Chinese. */
const PLATFORM = { en: 'Fair dealing', zh: '公平交易' }

const page = (items: Record<string, unknown>[]) => ({ items, offset: 0, limit: items.length })

/** A query client holding what the hooks read: the Sponsor (writing `language`) and the given queries' answers. */
function clientWith(language: string | null, data: [readonly unknown[], unknown][] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(SPONSOR_QUERY, { reviewStatus: 'APPROVED', company: 'Tea House', language })
  for (const [key, value] of data) client.setQueryData(key, value)
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const LANGUAGES = [['zh', '茶好き'], ['ja', '茶好き'], ['en', 'Tea lover']] as const

beforeEach(() => {
  runQuery.mockReset()
})

afterEach(() => {
  void i18next.changeLanguage('en')
})

describe('the custom items (criteria/api.ts): the Sponsor\'s own texts', () => {
  const item = {
    itemId: 'i', criterionKey: 'c-tea', answerKind: 'MULTI', name: WRITTEN, question: WRITTEN, unit: WRITTEN,
    options: [{ code: 'o1', name: WRITTEN }], min: null, max: null, breaks: [], status: 'ACTIVE', sortOrder: 1,
    revision: 1, figures: null, countedAt: null, usedBy: [],
  } as CustomItem

  it.each(LANGUAGES)('are in %s when written, else in the Sponsor\'s language', (language, shown) => {
    expect(textIn(WRITTEN, language, 'ja')).toBe(shown)
    expect(itemName(item, language, 'ja')).toBe(shown)
    expect(optionName(item, 'o1', language, 'ja')).toBe(shown)
    expect(bucketsOf(item, language, 'ja').map((bucket) => bucket.label)).toEqual([shown])
  })
})

describe('the audience conditions\' values (publishing/conditionValues.ts)', () => {
  const tier: HereValue = { kind: 'TIER', id: 'n1', name: WRITTEN, treeId: 't', treeName: WRITTEN }

  it.each(LANGUAGES)('name the Sponsor\'s own levels in %s, else in their language', (language, shown) => {
    expect(hereName(tier, language, 'ja')).toBe(shown)
  })

  it('read the language the official Sponsor wrote the platform\'s achievements in', async () => {
    runQuery.mockResolvedValue(page([{ achievementId: 'a1', name: JSON.stringify(WRITTEN), original: 'ja' }]))
    expect(await readPlatformAchievements()).toEqual([{ achievementId: 'a1', name: WRITTEN, original: 'ja' }])
  })

  it.each(LANGUAGES)('name the platform\'s achievements and the Sponsor\'s values in %s', async (language, shown) => {
    await i18next.changeLanguage(language)
    const achievements: PlatformAchievement[] = [{ achievementId: 'a1', name: WRITTEN, original: 'ja' }]
    const own: HereValue[] = [tier, { kind: 'ACHIEVEMENT', id: 'a2', name: WRITTEN, treeId: null, treeName: null }]
    const { result } = renderHook(() => useBuiltInValues(), { wrapper: clientWith('ja',
      [[PLATFORM_ACHIEVEMENTS_QUERY, achievements], [HERE_VALUES_QUERY, own]]) })
    expect(result.current.option('platformAchievement', 'a1')).toBe(shown)
    expect(result.current.option('hereTier', 'n1')).toBe(shown)
    expect(result.current.option('hereAchievement', 'a2')).toBe(shown)
  })
})

describe('a custom item\'s condition line (AudienceConditions.tsx, shared.tsx)', () => {
  const item = {
    itemId: 'i', criterionKey: 'c-tea', answerKind: 'MULTI', name: WRITTEN, question: WRITTEN, unit: null,
    options: [{ code: 'o1', name: { en: 'Green', ja: '緑茶' } }], min: null, max: null, breaks: [], status: 'ACTIVE',
    sortOrder: 1, revision: 1, figures: null, countedAt: null, usedBy: [],
  } as CustomItem
  const condition = { key: 'c-tea', options: ['o1'] }
  const wrapper = () => clientWith('ja', [[PLATFORM_ACHIEVEMENTS_QUERY, []], [HERE_VALUES_QUERY, []],
    [CUSTOM_ITEMS_QUERY, [item]]])

  it.each([['zh', '茶好き', '緑茶'], ['ja', '茶好き', '緑茶'], ['en', 'Tea lover', 'Green']])(
    'names the item and its options in %s, else in the Sponsor\'s language', async (language, name, option) => {
      await i18next.changeLanguage(language)
      const line = renderHook(() => useConditionLine([item]), { wrapper: wrapper() }).result.current
      expect(line(condition)).toContain(name)
      expect(line(condition)).toContain(option)
      const text = renderHook(() => useConditionsText(), { wrapper: wrapper() }).result.current
      expect(text([condition])).toBe(`${name}: ${option}`)
    })
})

describe('what a pass lights (publishing/viewSummaries.ts, draftSummaries.ts)', () => {
  it('names a platform map\'s node as the platform wrote it (useGain)', () => {
    const bindable = [{ treeId: 't', ownerKind: 'PLATFORM', subjectKind: 'TAKER', treeName: PLATFORM, nodeId: 'n',
      name: PLATFORM }]
    const { result } = renderHook(() => useGain({ treeId: 't', treeNodeId: 'n' }), {
      wrapper: clientWith('ja', [[['qb', 'tree-bindable-nodes'], bindable], [['qb', 'sponsor-maps'], []]]) })
    expect(result.current).toEqual({ tree: PLATFORM, nodes: [PLATFORM], achievements: [], original: 'zh' })
  })

  it.each(LANGUAGES)('says a publication\'s gain in %s, else as its map\'s owner wrote it (S12)', async (language, shown) => {
    await i18next.changeLanguage(language)
    const gain: Gain = { tree: WRITTEN, nodes: [WRITTEN], achievements: [WRITTEN], original: 'ja' }
    const lines = renderHook(() => useViewSummaries(), { wrapper: clientWith('ja') }).result.current
    const publication = { languages: [], startAt: null, endAt: null, referral: null, series: null, issueNo: null,
      prizeName: null } as unknown as Publication
    const facts = { publication, gain, visits: undefined, prepaid: undefined } as ViewFacts
    const said = lines(facts, { name: null, time: null, fees: null } as never).gain ?? ''
    expect(said).toContain(shown)
    if (language !== 'en') expect(said).not.toContain('Tea lover')
  })

  it.each(LANGUAGES)('says a draft\'s bound node in %s, else as its map\'s owner wrote it (S11)', async (language, shown) => {
    await i18next.changeLanguage(language)
    const { result } = renderHook(() => useDraftSummaries())
    const facts: SummaryFacts = {
      form: formOf(null), rewardMethod: 'PLATFORM', quizTitle: null, versionLabel: null, questionCount: null,
      points: null, fullScore: null, missing: [], node: { tree: WRITTEN, name: WRITTEN, original: 'ja' }, waiting: null,
      conditions: [], conditionLine: () => '', regions: '', regionNames: [], sharedVideo: false, billable: [],
      charged: false,
    }
    const said = result.current(facts).gain ?? ''
    expect(said).toContain(shown)
    if (language !== 'en') expect(said).not.toContain('Tea lover')
  })
})

describe('the quiz library\'s node (content/api.ts, content/library.ts)', () => {
  it.each(LANGUAGES)('reads the language the node\'s map was written in and names the node in %s', (language, shown) => {
    const publications = publicationsOf(JSON.stringify([{ no: 1, status: 'ENDED', startAt: null, endAt: null,
      node: WRITTEN, original: 'ja' }]))
    expect(publications[0].original).toBe('ja')
    expect(usedLine(i18next.getFixedT('zh', SPONSOR) as TFunction, publications, language)).toContain(`「${shown}」`)
  })
})

describe('a Learner\'s tier in a conversation (scholars/conversations/format.ts)', () => {
  it.each(LANGUAGES)('is the Sponsor\'s level, in %s, else in their language', (language, shown) => {
    const raw = JSON.stringify(WRITTEN)
    expect(tierText(raw, language, 'ja')).toBe(shown)
    const row = { publicationName: null, score: null, passed: null, tierName: raw } as unknown as ConversationRow
    expect(aboutLine(row, language, ((key: string) => key) as unknown as TFunction, 'ja')).toBe(shown)
  })
})

describe('a publication\'s row (publishing/api.ts, rows/PublicationRow.tsx)', () => {
  const row = {
    // A draft: its row names the node it is bound to (S10).
    publicationId: 'p1', name: 'Autumn', quizTitle: 'Q', versionLabel: 'v1', status: 'DRAFT', rewardMethod: 'PLATFORM',
    audience: 'PUBLIC', regions: 'JP', starts: 0, completions: 0, passes: 0, winners: 0, spent: '0',
    treeName: JSON.stringify(PLATFORM), nodeName: JSON.stringify(PLATFORM), treeOriginal: 'zh',
    tiers: JSON.stringify([WRITTEN]), editedAt: '2026-12-01T00:00:00Z',
  }

  it('reads the language the bound map was written in', async () => {
    runQuery.mockResolvedValue(page([row]))
    expect((await searchPublications({ offset: 0, limit: 10 })).items[0].treeOriginal).toBe('zh')
  })

  it.each([['ja', '公平交易', '茶好き'], ['zh', '公平交易', '茶好き'], ['en', 'Fair dealing', 'Tea lover']])(
    'names the platform\'s node and the Sponsor\'s levels in %s, else as each was written', async (language, node,
      level) => {
      await i18next.changeLanguage(language)
      runQuery.mockResolvedValue(page([row]))
      const publication = (await searchPublications({ offset: 0, limit: 10 })).items[0]
      render(<PublicationRowItem publication={publication} now={new Date('2026-12-02T05:00:00Z')} />,
        { wrapper: clientWith('ja', [[[...PUBLICATIONS_QUERY, 'check', 'p1', row.editedAt], { problems: [] }]]) })
      const shown = screen.getByTestId('publication-row').textContent ?? ''
      expect(shown).toContain(node)
      expect(screen.getByTestId('publication-tiers')).toHaveTextContent(level)
      if (language !== 'en') expect(shown).not.toMatch(/Fair dealing|Tea lover/)
    })
})

describe('a shared video\'s title (sharedvideos/api.ts, videouses/api.ts)', () => {
  it.each(LANGUAGES)('comes with the language its provider writes in, the title shown in %s', async (language, shown) => {
    runQuery.mockResolvedValue(page([{ sharedVideoId: 'v', providerId: 'p', providerCompany: 'Tea House',
      title: JSON.stringify(WRITTEN), original: 'ja', url: 'https://youtu.be/x', durationSec: 60 }]))
    const [video] = await readCatalog({})
    expect(video.original).toBe('ja')
    expect(textIn(video.titles, language, video.original)).toBe(shown)
    runQuery.mockResolvedValue(page([{ publicationId: 'p', name: 'Autumn', videoTitle: JSON.stringify(WRITTEN),
      videoOriginal: 'ja', providerCompany: 'Tea House' }]))
    const use = await readVideoUse('p')
    expect(use?.videoOriginal).toBe('ja')
    expect(textIn(use!.videoTitles, language, use!.videoOriginal)).toBe(shown)
  })
})
