import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { sourceHash } from '../content/languages'
import { SPONSOR } from '../messages'
import { newQbQueryClient } from '../qb/ConsentGate'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { nameState, namesToSave, parseStoredNames, rowsOf } from './companyNames'
import { companyNamesEn, companyNamesJa, companyNamesZh } from './companyNamesMessages'
import { SponsorPagePage } from './SponsorPageEditor'

/*
 * Three languages, package 2: board S33i (canvas 1797259492-2904), 「名字、标志与简介」's 「公司或品牌」 in three rows.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const PAGE = { userId: 's1', handle: 'yunling-tea', language: 'zh', headline: '从一片叶子认识一座山', cover: null,
  website: null, status: 'PUBLISHED', rejectReason: null, takedownReason: null, takenDownAt: null,
  publishedAt: '2026-11-30T00:00:00Z', reviewRequired: false, revision: 4 }

async function storedNames(original: string, rows: Record<string, { text: string; origin: string;
  confirmed?: boolean; of?: string }>) {
  const out: Record<string, unknown> = {}
  for (const [language, row] of Object.entries(rows)) {
    out[language] = { company: { text: row.text, hash: await sourceHash(row.of ?? original), origin: row.origin,
      ...(row.confirmed ? { confirmed: true } : {}) } }
  }
  return JSON.stringify(out)
}

function server(sponsor: Record<string, unknown>) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: sponsor }] })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return json(200, { items: [{ id: 's1', version: 1, attributes: PAGE }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorProduct/query':
        return json(200, { items: [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.page-stats':
      case '/api/queries/qb.sponsor.publications':
      case '/api/queries/qb.sponsor.verification':
        return json(200, { items: [], offset: 0, limit: 50, total: 0 })
      case '/api/processes/QB_SPONSOR_PROFILE_SAVE/latest':
        return json(200, { output: { userId: 's1', onboardingId: 'o1', reviewStatus: 'APPROVED', revision: 3,
          approval: 'PENDING', approvalRequestId: 'r1' } })
      default:
        return json(404, {})
    }
  })
  return (process: string) => posted.filter((p) => p.path === `/api/processes/${process}/latest`).map((p) => p.body)
}

const APPROVED = { contactName: '陈静', company: '云岭茶舍', intro: '我们在云南临沧的山上和茶农一起做茶。', avatar: null,
  reviewStatus: 'APPROVED', approvedAt: '2026-11-14T00:00:00Z', revision: 2, language: 'zh' }

function renderPage() {
  return render(<QueryClientProvider client={newQbQueryClient()}><SponsorPagePage /></QueryClientProvider>)
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

describe('the company in three languages (board S33i)', () => {
  it('has every text in every language', () => {
    const keys = keyPaths(companyNamesEn)
    for (const texts of [companyNamesZh, companyNamesJa]) expect(keyPaths(texts)).toEqual(keys)
    for (const lng of LANGUAGES) expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(keys))
    for (const lng of LANGUAGES) expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
  })

  it('marks each row as the board does: 你填的, AI with 已确认, 你改过, 原文改过', async () => {
    const stored = parseStoredNames(await storedNames('云岭茶舍', {
      ja: { text: '雲嶺茶舎', origin: 'AI' },
      en: { text: 'Yunling Teahouse', origin: 'SPONSOR' },
    }))
    const hash = await sourceHash('云岭茶舍')
    const rows = rowsOf(stored, 'zh')
    expect(nameState(rows.ja, stored.ja, hash)).toBe('ai')
    expect(nameState({ text: '雲嶺茶舎', confirmed: true }, stored.ja, hash)).toBe('confirmed')
    expect(nameState({ text: '雲嶺茶房', confirmed: false }, stored.ja, hash)).toBe('edited')
    expect(nameState(rows.en, stored.en, hash)).toBe('edited')
    // The original changed since: the Sponsor's row and a ticked AI row say so; an unticked AI row stays 「AI」.
    const other = await sourceHash('云岭茶舍 东京')
    expect(nameState(rows.en, stored.en, other)).toBe('stale')
    expect(nameState({ text: '雲嶺茶舎', confirmed: true }, stored.ja, other)).toBe('stale')
    expect(nameState(rows.ja, stored.ja, other)).toBe('ai')
    expect(nameState({ text: '', confirmed: false }, undefined, hash)).toBe('empty')
    // The save sends every other language, an empty one for the AI.
    expect(namesToSave({ ja: { text: ' 雲嶺茶舎 ', confirmed: true } }, 'zh'))
      .toEqual({ ja: { text: '雲嶺茶舎', confirmed: true }, en: { text: null, confirmed: false } })
  })

  it('shows the three rows and the untick texts as drawn', async () => {
    await changeLanguage('zh')
    server({ ...APPROVED, companyLanguage: 'zh', companyTranslations: await storedNames('云岭茶舍', {
      ja: { text: '雲嶺茶舎', origin: 'AI' },
      en: { text: 'Yunling Teahouse', origin: 'SPONSOR' },
    }) })
    const { container } = renderPage()
    const field = await screen.findByTestId('s33-company-names')
    expect(within(field).getByText('公司或品牌')).toBeInTheDocument()
    // 中文 · 日本語 · English, the written one first.
    expect(within(field).getAllByRole('textbox').map((input) => input.getAttribute('lang'))).toEqual(['zh', 'ja', 'en'])
    expect(screen.getByTestId('s33-company')).toHaveValue('云岭茶舍')
    expect(screen.getByTestId('s33-company-yours')).toHaveTextContent('你填的')
    expect(screen.getByTestId('s33-company-ja')).toHaveValue('雲嶺茶舎')
    await waitFor(() => expect(screen.getByTestId('s33-company-ai-ja')).toHaveTextContent('AI'))
    expect(screen.getByTestId('s33-company-confirmed-ja')).not.toBeChecked()
    expect(within(screen.getByTestId('s33-company-row-ja')).getByText('已确认')).toBeInTheDocument()
    expect(screen.getByTestId('s33-company-en')).toHaveValue('Yunling Teahouse')
    expect(screen.getByTestId('s33-company-edited-en')).toHaveTextContent('你改过')
    expect(screen.getByTestId('s33-company-untranslated')).not.toBeChecked()
    expect(screen.getByText('名字不翻译，各语言都用这个（品牌名常是这样）')).toBeInTheDocument()
    expect(screen.getByTestId('s33-company-hint')).toHaveTextContent('你用哪种语言填都行，另外两种由 AI 补上。你改了或勾了'
      + '「已确认」，「AI」就去掉。以后改了你填的那个，AI 重新补还标着「AI」的；你改过、确认过的标「原文改过」，不替你动。')
    expect(screen.getByTestId('s33-company-hint')).toHaveTextContent('显示在每个知识问答上。标着「AI」的也和其他名字一起提交'
      + '审核，通过后学者才看到。改了你填的那个，要重新做企业实名认证。')
    await expectAccessible(container)

    // Ticking 「已确认」 takes 「AI」 away.
    await userEvent.click(screen.getByTestId('s33-company-confirmed-ja'))
    expect(screen.queryByTestId('s33-company-ai-ja')).toBeNull()
    expect(screen.getByTestId('s33-company-confirmed-ja')).toBeChecked()
  })

  it('leaves one row when the name is not translated (the brand-name board)', async () => {
    await changeLanguage('zh')
    server({ ...APPROVED, companyLanguage: 'zh', companyUntranslated: true })
    renderPage()
    await screen.findByTestId('s33-company-names')
    expect(screen.queryByTestId('s33-company-ja')).toBeNull()
    expect(screen.queryByTestId('s33-company-en')).toBeNull()
    expect(screen.getByTestId('s33-company-untranslated')).toBeChecked()
    expect(screen.getByTestId('s33-company-also')).toHaveTextContent('日本語、English 也显示「云岭茶舍」。')
    expect(screen.getByTestId('s33-company-hint')).toHaveTextContent('学者用哪种语言看，都是「云岭茶舍」。取消勾选，AI 就补上另外两种。')
    expect(screen.getByTestId('s33-company-hint')).toHaveTextContent('显示在每个知识问答上。改名要经运营商审核，也要重新做企业实名认证。')
  })

  it('sends the rows and the box with the change', async () => {
    await changeLanguage('zh')
    const calls = server({ ...APPROVED, companyLanguage: 'zh', companyTranslations: await storedNames('云岭茶舍', {
      ja: { text: '雲嶺茶舎', origin: 'AI' },
    }) })
    renderPage()
    await screen.findByTestId('s33-company-names')
    await userEvent.click(screen.getByTestId('s33-company-confirmed-ja'))
    await userEvent.type(screen.getByTestId('s33-company-en'), 'Yunling Teahouse')
    await userEvent.click(within(screen.getByTestId('editor-section-basics')).getByRole('button', { name: '提交审核' }))
    await waitFor(() => expect(calls('QB_SPONSOR_PROFILE_SAVE')).toHaveLength(1))
    expect(calls('QB_SPONSOR_PROFILE_SAVE')[0]).toMatchObject({
      company: '云岭茶舍',
      companyNames: { ja: { text: '雲嶺茶舎', confirmed: true }, en: { text: 'Yunling Teahouse', confirmed: false } },
      companyUntranslated: false,
    })
  })
})
