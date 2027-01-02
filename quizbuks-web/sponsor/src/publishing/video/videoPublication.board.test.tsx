import { CATALOG_PATH, catalogRows } from '../../test/audienceCatalog'
import { noteVideoShape } from '../../qb/videoShape'
import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import '../../messages'

/**
 * Q127 (E): the exposure video's pages as the boards V1–V5 draw them (sponsor canvas MoDRs, version 1798293132-7950),
 * in Chinese: 「发布什么」, the draft's five sections with what they say in each state, the list's row and kinds, the
 * running publication with 「追加人数」 and 「给这条视频加上题目」, and the states. The numbers are the fake server's; the
 * page adds none up but the tax (the total less the items before tax).
 */
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const translations = JSON.stringify({
  ja: { name: { text: '茶摘みの朝' }, lead: { text: '朝五時に山へ。茶摘みの人と一芯二葉を摘みます。' } },
  en: { name: { text: 'A morning of tea picking' }, lead: { text: 'Up the hill at five, picking a bud and two leaves.' } },
})
const VIDEO = { publicationId: 'v1', form: 'VIDEO', name: '采茶的一个早晨', lead: '清晨五点上山，跟着采茶人摘一芽两叶。',
  languages: 'zh,ja,en', translations, video: 'https://www.youtube.com/shorts/abcdefghijk', videoDurationSec: 48,
  videoVertical: true, videoAssetId: 'a1', viewsPlanned: 5000, regions: 'JP,CN', audience: 'PUBLIC', placement: 'FEED',
  status: 'DRAFT', revision: 3, editedAt: '2026-12-02T03:00:00Z', startAt: null, endAt: '2099-12-31T11:00:00Z',
  rewardMethod: 'PLATFORM', rejectReason: null, rejectCode: null, quizId: null, versionId: null }
const problem = (field: string, code: string, message: string) => ({ field, code, message, params: null })
const saveOutput = (row: Record<string, unknown>, problems: unknown[] = []) => ({ publicationId: row.publicationId,
  status: row.status, revision: row.revision, editedAt: row.editedAt, exposureSeconds: 10,
  video: row.video ? { url: row.video, durationSec: row.videoDurationSec, vertical: row.videoVertical, assetId: row.videoAssetId }
    : null, languages: ['zh', 'ja', 'en'], problems })
const FUNDS = { items: [
  { purpose: 'EXPOSURE', amount: 27500, chargeAmount: 0, unit: 5, atFloor: true, purchased: 5000, least: null },
  { purpose: 'AUDIENCE', amount: 1914, chargeAmount: 1740 },
], total: 29414, available: 42300, shortfall: 0, billingMode: 'PREPAID', enough: true }
const SHORT = { items: [{ purpose: 'EXPOSURE', amount: 110000, chargeAmount: 0, unit: 5, atFloor: true, purchased: 20000, least: null }],
  total: 110000, available: 42300, shortfall: 67700, billingMode: 'PREPAID', enough: false }
const ASSETS = [
  { assetId: 'a1', kind: 'VIDEO_LINK', name: '采茶的一个早晨', url: 'https://www.youtube.com/shorts/abcdefghijk',
    durationSec: 48, language: 'zh', revision: 1, editedAt: '2026-12-01T00:00:00Z' },
  { assetId: 'a2', kind: 'VIDEO_LINK', name: '一片叶子背后的山', url: 'https://www.youtube.com/watch?v=abcdefghijk',
    durationSec: 380, language: 'zh', revision: 1, editedAt: '2026-11-30T00:00:00Z' },
  { assetId: 'a3', kind: 'IMAGE', name: '茶山', image: 'f1', language: 'zh', revision: 1, editedAt: '2026-11-29T00:00:00Z' },
]
const FIGURES = { viewsPlanned: 5000, views: 1240, billable: 1240, remaining: 3760, endAt: '2099-12-31T11:00:00Z',
  openEnded: false, status: 'LIVE', endReason: null, endedAt: null, unit: 5, atFloor: true, frozen: 29942, charged: 6820,
  released: 0, releasedAt: null, questionsQuizId: null }
const DAILY = [{ day: '2026-12-02', views: 86, today: true }, { day: '2026-12-01', views: 214 },
  { day: '2026-11-30', views: 198 }]

interface Over {
  publication?: Record<string, unknown> | null
  problems?: unknown[]
  funds?: unknown
  fundsRefused?: unknown
  conditions?: Record<string, unknown>[]
  figures?: Record<string, unknown>
  rows?: Record<string, unknown>[]
  invitations?: Record<string, unknown>
  /** The draft was made before: `created` false. */
  questionsExist?: boolean
  /** What the session may do (a Sponsor's own by default; a staff member may lack the money's). */
  permissions?: string[]
  daily?: Record<string, unknown>[]
}

function server(over: Over = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  const unknown: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const row = over.publication === undefined ? VIDEO : over.publication
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)?.[1]
    const template = /^\/api\/queries\/([a-z.-]+)$/.exec(path)?.[1]
    if (path === '/api/auth/entries/sponsor') {
      return json(200, { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
        sessionPersistence: 'tab' })
    }
    if (path === CATALOG_PATH) return json(200, { items: catalogRows(), offset: 0, limit: 500 })
    if (path === '/api/auth/oidc/providers') return json(200, [])
    if (path === '/api/auth/me') {
      return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
        permissions: over.permissions ?? ['qb.publication.write', 'qb.sponsor.finance.read'], emailVerified: true, idleTimeoutSeconds: 1800 })
    }
    if (path === '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query') {
      return json(200, { items: [{ id: 's', version: 1, attributes: { contactName: 'Sara', company: '云岭茶舍',
        reviewStatus: 'APPROVED', revision: 1, language: 'zh' } }], offset: 0, limit: 100 })
    }
    if (/^\/api\/datasets\/[^/]*QbPublication\/entities\//.test(path)) {
      return row ? json(200, { id: row.publicationId, version: 1, attributes: row }) : json(404, {})
    }
    if (/^\/api\/datasets\/[^/]*QbAsset\/query$/.test(path)) {
      return json(200, { items: ASSETS.map((asset) => ({ id: asset.assetId, version: 1, attributes: asset })),
        offset: 0, limit: 100 })
    }
    if (/^\/api\/datasets\/[^/]*Criterion[^/]*\/query$/.test(path) && over.conditions) {
      return json(200, { items: over.conditions.map((attributes, i) => ({ id: `c${i}`, version: 1, attributes })),
        offset: 0, limit: 100 })
    }
    if (path === '/api/auth/account/locale') return json(200, {})
    if (path.startsWith('/api/datasets/')) return json(200, { items: [], offset: 0, limit: 100 })
    if (path.startsWith('/api/dictionaries/')) return json(200, [{ code: 'JP', label: '日本' }, { code: 'CN', label: '中国' }])
    switch (process) {
      case 'QB_PUBLICATION_CHECK':
        return json(200, { output: saveOutput(row ?? VIDEO, over.problems) })
      case 'QB_VIDEO_PUBLICATION_SAVE':
        return json(200, { output: saveOutput({ ...(row ?? VIDEO), publicationId: body.publicationId ?? 'v-new',
          revision: Number(body.baseRevision ?? 0) + 1 }, over.problems) })
      case 'QB_PUBLICATION_FUNDS_CHECK':
        return over.fundsRefused ? json(422, over.fundsRefused) : json(200, { output: over.funds ?? FUNDS })
      case 'QB_AUDIENCE_COUNT':
        return json(200, { output: { count: 5400, fewerThan: null, steps: [] } })
      case 'QB_AUDIENCE_FEE_QUOTE':
        return json(200, { output: { quote: { enabled: false, owner: null, days: 0, items: [], subtotal: 0, minimumFee: 0,
          fee: 0 }, rules: [] } })
      case 'QB_VIDEO_VIEWS_TOP_UP_QUOTE':
        return json(200, { output: { unit: 5, additional: body.additional, amount: Number(body.additional) * 5,
          tax: Number(body.additional) / 2, total: Number(body.additional) * 5.5, available: 25800,
          shortfall: Math.max(0, Number(body.additional) * 5.5 - 25800) } })
      case 'QB_VIDEO_VIEWS_TOP_UP':
        return json(200, { output: { publicationId: 'v1', viewsPlanned: 7000, added: body.additional, revision: 9 } })
      case 'QB_VIDEO_PUBLICATION_ADD_QUESTIONS':
        return json(200, { output: { quizId: 'q-new', created: !over.questionsExist } })
      case 'QB_PUBLICATION_END': case 'QB_PUBLICATION_PAUSE': case 'QB_PUBLICATION_RESUME':
      case 'QB_PUBLICATION_WITHDRAW': case 'QB_PUBLICATION_SUBMIT':
        return json(200, { output: { publicationId: 'v1', status: 'ENDED', revision: 9 } })
      case 'QB_PUBLICATION_COPY':
        return json(200, { output: saveOutput({ ...VIDEO, publicationId: 'v-copy' }) })
      case 'QB_ASSET_SAVE':
        return json(200, { output: { assetId: 'a1', revision: 1 } })
      default:
    }
    switch (template) {
      case 'qb.sponsor.video-publication':
        return json(200, { items: [over.figures ?? FIGURES], offset: 0, limit: 1 })
      case 'qb.sponsor.video-views-daily':
        return json(200, { items: over.daily ?? DAILY, offset: 0, limit: 7 })
      case 'qb.sponsor.publications': {
        const states = ((body as { filters?: { op: string; values?: string[] }[] } | null)?.filters ?? [])
          .find((filter) => filter.op === 'in')?.values
        const kind = ((body as { filters?: { field: string; value?: string }[] } | null)?.filters ?? [])
          .find((filter) => filter.field === 'kind')?.value
        const items = (over.rows ?? []).filter((item) => (!states || states.includes(String(item.status)))
          && (!kind || item.kind === kind))
        return json(200, { items, offset: 0, limit: 50, total: items.length })
      }
      case 'qb.sponsor.invitation-summary':
        return json(200, { items: [over.invitations ?? {}], offset: 0, limit: 1 })
      default:
    }
    if (process) return json(200, { output: {} })
    if (template) return json(200, { items: [], offset: 0, limit: 20, total: 0 })
    unknown.push(path)
    return json(404, {})
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  const asked = (templateId: string) => posted.filter((p) => p.path === `/api/queries/${templateId}`).map((p) => p.body)
  return { calls, asked, unknown }
}

beforeAll(async () => {
  configureClient({ entry: 'sponsor' })
  await changeLanguage('zh')
})
afterAll(async () => { await changeLanguage('en') })
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

async function open(path: string) {
  window.history.replaceState(null, '', path)
  await act(async () => { render(<App />) })
}

describe('board V1 发布什么', () => {
  it('offers the three kinds side by side, a quiz chosen, each with its sentence', async () => {
    server()
    await open('/publications/new')
    const quiz = await screen.findByTestId('publication-kind-QUIZ')
    expect(screen.getByTestId('publication-kind')).toHaveTextContent('发布什么')
    expect(quiz).toHaveAttribute('data-chosen', 'true')
    expect(quiz).toHaveTextContent('知识问答可以有资料与学习视频。题目有正确选项，按得分发奖励。按开始挑战的人数付配送费。')
    expect(screen.getByTestId('publication-kind-SURVEY'))
      .toHaveTextContent('调查问卷可以有资料与学习视频。题目没有对错，没有成绩，回答全部题目即得同一笔奖励。配送费同知识问答。')
    expect(screen.getByTestId('publication-kind-VIDEO'))
      .toHaveTextContent('曝光视频只放一段视频：没有题目，没有成绩，也没有奖品。曝光费按看过的人数收，每人的金额等于配送费的下限。')
    // A quiz or a survey: the sections below are the ones there were.
    expect(screen.getByTestId('tab-quiz')).toBeInTheDocument()
    expect(screen.queryByTestId('video-publication-editor')).toBeNull()
  })

  it('lists only surveys once 调查问卷 is chosen, and only quizzes for 知识问答', async () => {
    const api = server()
    await open('/publications/new')
    await userEvent.click(await screen.findByTestId('publication-kind-SURVEY'))
    const kindOf = (body: Record<string, unknown>) => (body.filters as { field: string; value?: string }[] | undefined)
      ?.find((filter) => filter.field === 'kind')?.value
    await waitFor(() => expect(api.asked('qb.sponsor.quizzes').map(kindOf)).toContain('SURVEY'))
    await userEvent.click(screen.getByTestId('publication-kind-QUIZ'))
    await waitFor(() => expect(api.asked('qb.sponsor.quizzes').map(kindOf).at(-1)).toBe('QUIZ'))
  })

  it('changes the sections to the exposure video\'s when 曝光视频 is chosen', async () => {
    server()
    await open('/publications/new')
    await userEvent.click(await screen.findByTestId('publication-kind-VIDEO'))
    const editor = await screen.findByTestId('video-publication-editor')
    expect(within(editor).getByTestId('publication-kind')).toHaveAttribute('data-kind', 'VIDEO')
    expect(['video', 'titles', 'audience', 'time', 'views'].map((key) => screen.getByTestId(`tab-${key}`).textContent))
      .toEqual(['视频', '标题与说明', '谁能看', '时间', '人数与费用'])
    expect(screen.queryByTestId('tab-quiz')).toBeNull()
    expect(screen.getByTestId('video-chosen-name')).toHaveTextContent('还没选视频')
    expect(screen.getByTestId('publication-submit')).toBeDisabled()
  })
})

describe('board V2 编辑曝光视频', () => {
  it('shows the video, the three languages, the time and what submitting sets aside', async () => {
    const api = server()
    await open('/publications/v1')
    const editor = await screen.findByTestId('video-publication-editor')
    expect(screen.getByTestId('publication-title')).toHaveTextContent('采茶的一个早晨')
    expect(within(editor).getByTestId('video-chosen-sub')).toHaveTextContent('竖视频 · 0:48 · 素材库里的')
    expect(screen.getByTestId('video-pick')).toHaveTextContent('换一个')
    expect(screen.getByTestId('video-title-zh')).toHaveValue('采茶的一个早晨')
    expect(screen.getByTestId('video-title-ja')).toHaveValue('茶摘みの朝')
    expect(screen.getByTestId('video-title-en')).toHaveValue('A morning of tea picking')
    expect(screen.getByTestId('video-lead-zh')).toHaveValue('清晨五点上山，跟着采茶人摘一芽两叶。')
    expect(screen.getByTestId('editor-section-titles'))
      .toHaveTextContent('学者按界面语言看；哪种语言没写，那种语言的学者就看不到这个发布。')
    expect(screen.getByTestId('editor-section-titles'))
      .toHaveTextContent('学者在标题下面看到，至多显示两行。不写也能提交；写了一种语言，另外两种也要写。')
    expect(screen.getByTestId('video-start')).toHaveTextContent('审核通过后立即')
    expect(screen.getByTestId('video-end-label')).toHaveTextContent('结束日期（选填）')
    expect(screen.getByTestId('video-end-hint')).toHaveTextContent('到这一天自动结束；不填，预定的人数都看过时结束。')
    // 人数与费用: the server's figures, the tax the total less the items before tax.
    await waitFor(() => expect(screen.getByTestId('video-fee-total-amount')).toHaveTextContent('29,414 学分'))
    expect(screen.getByTestId('video-views-intro')).toHaveTextContent(
      '给多少人看就收多少人的曝光费：每位学者看够 10 秒（短于 10 秒的看完）算看过，看过的学者在首页和视频里不会再看到它，再看也不收。')
    expect(screen.getByTestId('video-views')).toHaveValue('5000')
    expect(screen.getByTestId('video-fee-distribution')).toHaveTextContent('曝光费：5,000 人（每人 5 学分，等于配送费的下限）')
    expect(screen.getByTestId('video-fee-distribution')).toHaveTextContent('配送费的下限取你的运营商价目；提交时定下')
    expect(screen.getByTestId('video-fee-distribution-amount')).toHaveTextContent('25,000 学分')
    expect(screen.getByTestId('video-fee-audience-amount')).toHaveTextContent('1,740 学分')
    expect(screen.getByTestId('video-fee-tax-amount')).toHaveTextContent('2,674 学分')
    expect(screen.getByTestId('video-fee-total')).toHaveTextContent('提交时冻结')
    expect(screen.getByTestId('video-funds')).toHaveTextContent('平台费账户可用：42,300 学分')
    expect(screen.getByTestId('video-funds')).toHaveAttribute('data-short', 'false')
    await waitFor(() => expect(screen.getByTestId('video-reach')).toHaveTextContent('现在满足条件的约 5,400 人，预定 5,000 人。'))
    expect(screen.getByTestId('editor-section-views')).toHaveTextContent('没看到的人数的曝光费在结束后一天内退回。你自己和你的店员看不算。')
    // The phone at the right: the publisher, the title and the line; no challenge, no reward.
    const preview = screen.getByTestId('video-preview')
    expect(preview).toHaveTextContent('学者在视频里看到的（中文）')
    expect(within(preview).getByTestId('video-preview-sponsor')).toHaveTextContent('云岭茶舍')
    expect(within(preview).getByTestId('video-preview-title')).toHaveTextContent('采茶的一个早晨')
    expect(preview).toHaveTextContent('没有「开始挑战」，也没有奖励。')
    // Nothing is missing: the check says so and 「提交审核」 submits after asking.
    expect(screen.getByTestId('video-check-ready')).toHaveTextContent('都写好了，可以提交审核。')
    await userEvent.click(screen.getByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: '提交审核' }))
    await waitFor(() => expect(api.calls('QB_PUBLICATION_SUBMIT')).toHaveLength(1))
    expect(api.unknown).toEqual([])
  })

  it('saves the whole draft a moment after a change, with the revision it saw', async () => {
    const api = server()
    await open('/publications/v1')
    const views = await screen.findByTestId('video-views')
    await userEvent.clear(views)
    await userEvent.type(views, '6000')
    await waitFor(() => expect(api.calls('QB_VIDEO_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 4000 })
    expect(api.calls('QB_VIDEO_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: 'v1', baseRevision: 3,
      assetId: null, titles: { zh: '采茶的一个早晨', ja: '茶摘みの朝', en: 'A morning of tea picking' },
      audience: 'PUBLIC', placement: 'FEED', viewsPlanned: 6000 })
  })

  it('is accessible', async () => {
    server()
    await open('/publications/v1')
    await screen.findByTestId('video-publication-editor')
    await waitFor(() => expect(screen.getByTestId('video-fee-total-amount')).toHaveTextContent('29,414 学分'))
    await expectAccessible()
  })
})

describe('board V2b 账户不够与没填结束日期', () => {
  it('says how much is missing with 「去充值」, marks the sections and keeps every row in its place', async () => {
    server({ publication: { ...VIDEO, viewsPlanned: 20000, endAt: null }, funds: SHORT,
      problems: [problem('endAt', 'QB_PUBLICATION_END_REQUIRED', '用了按条件计费的项目，要填结束日期。')] })
    await open('/publications/v1')
    await screen.findByTestId('video-publication-editor')
    await waitFor(() => expect(screen.getByTestId('video-funds')).toHaveAttribute('data-short', 'true'))
    expect(screen.getByTestId('video-funds'))
      .toHaveTextContent('平台费账户可用：42,300 学分。还差 67,700 学分。充值后再提交，或少给一些人看。')
    expect(screen.getByTestId('video-funds-topup')).toHaveTextContent('去充值')
    expect(screen.getByTestId('video-funds-topup')).toHaveAttribute('href', expect.stringMatching(/\/money\/account$/))
    // The same box, the same rows: the amounts' rows are all there, the account's line in the same element.
    expect(screen.getByTestId('video-fee-tax')).toBeInTheDocument()
    expect(screen.getByTestId('video-funds')).toHaveClass('min-h-[4.0625rem]')
    expect(screen.getByTestId('video-end-label')).toHaveTextContent('结束日期（必填）')
    expect(screen.getByTestId('video-end-hint')).toHaveTextContent('用了按条件计费的项目，要填结束日期：按天数 × 日价在提交时冻结。')
    expect(screen.getByTestId('video-end-hint')).toHaveClass('text-warning')
    await waitFor(() => expect(screen.getByTestId('video-reach'))
      .toHaveTextContent('预定的人数多于现在满足条件的约 5,400 人：可能到结束也看不满，没看到的人数的曝光费结束后退回。'))
    expect(screen.getByTestId('video-reach')).toHaveAttribute('data-over', 'true')
    // The outline marks 时间 and 人数与费用; 「提交审核」 is greyed.
    expect(screen.getByTestId('outline-time').querySelector('[data-mark]')).toHaveAttribute('data-mark', 'todo')
    expect(screen.getByTestId('outline-views').querySelector('[data-mark]')).toHaveAttribute('data-mark', 'todo')
    expect(screen.getByTestId('outline-video').querySelector('[data-mark]')).toHaveAttribute('data-mark', 'done')
    expect(screen.getByTestId('publication-submit')).toBeDisabled()
    expect(screen.getByTestId('video-check-todo')).toHaveTextContent('时间')
  })
})

describe('board V2 without a price', () => {
  it('says in the check that the operator has no price yet, in the server\'s words', async () => {
    // The funds check refuses it (422), as the submission would.
    server({ fundsRefused: { status: 422, code: 'BUSINESS_RULE_VIOLATION', violations: [{ field: null,
      code: 'QB_PUBLICATION_VIDEO_PRICE_MISSING', message: '曝光视频的曝光费还没有定价，暂时不能提交。请联系你的运营商。' }] } })
    await open('/publications/v1')
    await screen.findByTestId('video-publication-editor')
    await waitFor(() => expect(screen.getByTestId('video-check-views'))
      .toHaveTextContent('人数与费用曝光视频的曝光费还没有定价，暂时不能提交。请联系你的运营商。'))
    expect(screen.getByTestId('publication-check-submit')).toBeDisabled()
  })
})

describe('board V2i 只给我邀请的人', () => {
  it('greys the two places without removing them, and shows the list in the conditions\' place', async () => {
    server({ publication: { ...VIDEO, audience: 'INVITED', endAt: null } })
    await open('/publications/v1')
    await screen.findByTestId('video-publication-editor')
    expect(screen.getByTestId('publication-audience-INVITED')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('video-placement-note')).toHaveTextContent('只给我邀请的人时，两种都不适用：发布不列出，只有收到邀请的人能打开。')
    const invited = screen.getByTestId('video-invited')
    expect(invited).toHaveTextContent('邀请名单')
    expect(within(invited).getByTestId('video-invited-manage')).toHaveTextContent('管理名单')
    expect(screen.queryByTestId('publication-conditions')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('video-reach')).toHaveTextContent(/预定的人数不能多于邀请名单的人数/))
  })
})

describe('board V2c 选视频', () => {
  it('lists the library\'s videos one to a row and uses the one chosen', async () => {
    const api = server()
    await open('/publications/v1')
    await userEvent.click(await screen.findByTestId('video-pick'))
    const dialog = await screen.findByTestId('video-picker')
    expect(within(dialog).getByRole('heading', { name: '选视频' })).toBeInTheDocument()
    expect(within(dialog).getByTestId('video-picker-tab-library')).toHaveTextContent('素材库')
    expect(within(dialog).getByTestId('video-picker-tab-paste')).toHaveTextContent('贴视频链接')
    const items = await within(dialog).findAllByTestId('video-picker-item')
    // Only video links; a Shorts link is a vertical video.
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('采茶的一个早晨竖视频 · 0:48')
    expect(items[1]).toHaveTextContent('一片叶子背后的山横视频 · 6:20')
    expect(items[0]).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(items[1])
    await userEvent.click(within(dialog).getByTestId('video-picker-use'))
    await waitFor(() => expect(screen.queryByTestId('video-picker')).toBeNull())
    expect(screen.getByTestId('video-chosen-sub')).toHaveTextContent('6:20')
    await waitFor(() => expect(api.calls('QB_VIDEO_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 4000 })
    expect(api.calls('QB_VIDEO_PUBLICATION_SAVE')[0]).toMatchObject({ assetId: 'a2' })
  })

  it('saves a pasted link to the library first, then uses it', async () => {
    const api = server()
    await open('/publications/v1')
    await userEvent.click(await screen.findByTestId('video-pick'))
    const dialog = await screen.findByTestId('video-picker')
    await userEvent.click(within(dialog).getByTestId('video-picker-tab-paste'))
    expect(within(dialog).getByTestId('video-link')).toHaveAttribute('placeholder', 'YouTube、Bilibili 或其他支持的网站的视频链接')
    await userEvent.type(within(dialog).getByTestId('video-link'), 'https://www.youtube.com/shorts/abcdefghijk')
    await userEvent.type(within(dialog).getByTestId('video-link-name'), '采茶')
    await userEvent.click(within(dialog).getByTestId('video-picker-use'))
    await waitFor(() => expect(api.calls('QB_ASSET_SAVE')).toHaveLength(1))
    expect(api.calls('QB_ASSET_SAVE')[0]).toMatchObject({ kind: 'VIDEO_LINK', name: '采茶',
      url: 'https://www.youtube.com/shorts/abcdefghijk' })
    // A site's player tells no shape: none is sent, the rule of its address stays.
    expect(api.calls('QB_ASSET_SAVE')[0]).not.toHaveProperty('vertical')
  })

  it('stores a pasted video file with the shape its own metadata says (a portrait file is not 横)', async () => {
    const file = 'https://cdn.example.com/clips/portrait.mp4'
    // What the hidden `<video>` reads from the file before the link is saved: 1080 × 1920.
    noteVideoShape(file, 1080, 1920)
    const api = server()
    await open('/publications/v1')
    await userEvent.click(await screen.findByTestId('video-pick'))
    const dialog = await screen.findByTestId('video-picker')
    await userEvent.click(within(dialog).getByTestId('video-picker-tab-paste'))
    await userEvent.type(within(dialog).getByTestId('video-link'), file)
    await userEvent.type(within(dialog).getByTestId('video-link-name'), '竖拍')
    await userEvent.click(within(dialog).getByTestId('video-picker-use'))
    await waitFor(() => expect(api.calls('QB_ASSET_SAVE')).toHaveLength(1))
    expect(api.calls('QB_ASSET_SAVE')[0]).toMatchObject({ kind: 'VIDEO_LINK', url: file, vertical: true })
  })
})

const LIST = [
  { publicationId: 'v1', kind: 'VIDEO', name: '采茶的一个早晨', status: 'LIVE', video: VIDEO.video, videoDurationSec: 48,
    videoVertical: true, viewsPlanned: 5000, views: 1240, startAt: '2026-11-25T01:00:00Z', endAt: '2099-12-31T11:00:00Z',
    editedAt: '2026-11-30T03:00:00Z', regions: 'JP', rewardMethod: 'PLATFORM', spent: '0', passes: 0, winners: 0 },
  { publicationId: 'v4', kind: 'VIDEO', name: '晒青', status: 'LIVE', video: VIDEO.video, videoDurationSec: 20,
    videoVertical: false, viewsPlanned: 100, views: 1, startAt: '2026-11-28T01:00:00Z', endAt: '2027-11-29T01:00:00Z',
    openEnded: true, editedAt: '2026-11-28T01:00:00Z', regions: 'JP', rewardMethod: 'PLATFORM', spent: '0', passes: 0,
    winners: 0 },
  { publicationId: 'v2', kind: 'VIDEO', name: '古树茶的叶底', status: 'PENDING_REVIEW', video: VIDEO.video,
    videoDurationSec: 32, videoVertical: true, viewsPlanned: 1000, views: 0, startAt: null, endAt: null,
    submittedAt: '2026-12-01T03:00:00Z', editedAt: '2026-12-01T03:00:00Z', regions: 'JP', rewardMethod: 'PLATFORM',
    spent: '0', passes: 0, winners: 0 },
  { publicationId: 'p3', kind: 'QUIZ', name: '一片叶子背后的山', quizTitle: '一片叶子背后的山', versionLabel: 'v1.2',
    status: 'LIVE', rewardMethod: 'OFFLINE_REDEEM', passes: 12, winners: 12, maxWinners: 50, spent: '0',
    startAt: '2026-11-26T01:00:00Z', endAt: '2099-12-02T11:00:00Z', editedAt: '2026-11-30T03:00:00Z', regions: 'JP' },
]

describe('board V3 发布列表', () => {
  it('draws the exposure video\'s row and filters by kind', async () => {
    const api = server({ rows: LIST })
    await open('/publications')
    const live = await screen.findByTestId('publication-group-live')
    const row = within(live).getAllByTestId('publication-row').find((item) => item.getAttribute('data-kind') === 'VIDEO')!
    expect(within(row).getByTestId('publication-sub')).toHaveTextContent(/^曝光视频 · 竖 · 0:48$/)
    expect(within(row).getByTestId('publication-answered')).toHaveTextContent(/^1,240 人看过$/)
    expect(within(row).getByTestId('publication-answered')).toHaveClass('flex-[0_0_11rem]')
    expect(within(row).getByTestId('publication-left')).toHaveTextContent(/^预定 5,000 人 · 还剩 3,760 人$/)
    expect(within(row).getByTestId('row-cover').firstElementChild).toHaveAttribute('data-shape', 'vertical')
    // It gave an end date, so the row says it; the one that gave none says what its own page says, never the end
    // the server keeps for it (a year out).
    expect(within(row).getByTestId('publication-when')).toHaveTextContent(/截止$/)
    const noEnd = within(live).getAllByTestId('publication-row')
      .find((item) => item.getAttribute('data-publication') === 'v4')!
    expect(within(noEnd).getByTestId('publication-when')).toHaveTextContent(/^人数看满时结束$/)
    const review = within(await screen.findByTestId('publication-group-scheduled')).getByTestId('publication-row')
    expect(within(review).getByTestId('publication-answered')).toHaveTextContent(/^审核中$/)
    expect(within(review).getByTestId('publication-left')).toHaveTextContent(/^预定 1,000 人$/)
    expect(within(review).getByTestId('publication-when')).toHaveTextContent(/^12月1日\s*提交$/)
    // The kinds at the right: every kind by default.
    const kinds = screen.getByTestId('publication-kind-filter')
    expect(within(kinds).getAllByRole('radio').map((radio) => radio.textContent))
      .toEqual(['所有种类', '知识问答', '调查问卷', '曝光视频'])
    expect(screen.getByTestId('publication-kind-filter-all')).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByTestId('publication-kind-filter-VIDEO'))
    await waitFor(() => expect(screen.getAllByTestId('publication-row')).toHaveLength(3))
    const filters = api.asked('qb.sponsor.publications').at(-1)!.filters as { field: string; value?: string }[]
    expect(filters.find((filter) => filter.field === 'kind')?.value).toBe('VIDEO')
    await expectAccessible()
  })
})

const LIVE = { ...VIDEO, status: 'LIVE', startAt: '2026-11-25T01:00:00Z', submittedAt: '2026-11-24T01:00:00Z' }

describe('board V4 进行中的曝光视频', () => {
  it('shows the four figures, who watched each day and what was submitted', async () => {
    server({ publication: LIVE })
    await open('/publications/v1')
    const page = await screen.findByTestId('video-publication')
    await waitFor(() => expect(screen.getByTestId('video-watched-value')).toHaveTextContent(/^1,240$/))
    expect(screen.getByTestId('video-planned')).toHaveTextContent('5,000预定的人数')
    expect(screen.getByTestId('video-watched')).toHaveTextContent('看过的学者')
    expect(screen.getByTestId('video-left')).toHaveTextContent('3,760还剩（人）')
    expect(screen.getByTestId('video-days')).toHaveTextContent(/天.*自动结束/)
    expect(page).toHaveTextContent('一位学者只算一次，所以看过的学者人数就是收曝光费的人数；看过的人在首页和视频里不会再看到这段视频。')
    const actions = screen.getByTestId('publication-head-actions')
    expect(within(actions).getAllByRole('button').map((button) => button.textContent))
      .toEqual(['追加人数', '给这条视频加上题目', '暂停', '结束'])
    const days = await screen.findAllByTestId('video-daily-row')
    expect(days.map((day) => day.textContent)).toEqual(['12月2日（今天）86 人', '12月1日214 人', '11月30日198 人'])
    expect(screen.getByTestId('video-line-video')).toHaveTextContent('视频采茶的一个早晨 · 竖 · 0:48')
    expect(screen.getByTestId('video-line-titles'))
      .toHaveTextContent('中文、日文、英文都有 · 说明：清晨五点上山，跟着采茶人摘一芽两叶。（三种语言都有）')
    expect(screen.getByTestId('video-line-audience')).toHaveTextContent('首页、搜索和地图 · 没有条件，这些语言的所有学者')
    expect(screen.getByTestId('video-line-time')).toHaveTextContent(/开始 · .*自动结束，人数先看满则先结束/)
    expect(screen.getByTestId('video-line-fees'))
      .toHaveTextContent('曝光费每人 5 学分（等于配送费的下限，提交时定下） · 已冻结 29,942 学分（含税）')
    await expectAccessible()
  })

  it('turns 还剩 to the warning colour under a tenth, and says 人数看满时结束 with no end date', async () => {
    server({ publication: { ...LIVE, endAt: null },
      figures: { ...FIGURES, views: 4600, billable: 4600, remaining: 400, endAt: null, openEnded: true } })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-left-value')).toHaveTextContent(/^400$/))
    expect(screen.getByTestId('video-left-value')).toHaveClass('text-warning')
    expect(screen.getByTestId('video-days')).toHaveTextContent('人数看满时结束')
    expect(screen.getByTestId('video-line-time')).toHaveTextContent('预定的人数看满时结束')
  })

  it('ends after asking, and pauses in the exposure video\'s words', async () => {
    const api = server({ publication: LIVE })
    await open('/publications/v1')
    await userEvent.click(await screen.findByTestId('publication-pause'))
    expect(await screen.findByText('恢复之前不再出现在学者的首页和视频里。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    await userEvent.click(screen.getByTestId('publication-end-now'))
    expect(await screen.findByText('结束后不能恢复。没看到的人数的曝光费在结束后一天内退回到平台费账户。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '结束' }))
    await waitFor(() => expect(api.calls('QB_PUBLICATION_END')).toEqual([{ publicationId: 'v1' }]))
  })
})

describe('board V4 with the server\'s own answers', () => {
  it('tells the server the page\'s time for 今天 and fills the days nobody watched with 0', async () => {
    const api = server({ publication: LIVE, daily: [{ day: '2026-12-02', views: 86, today: true },
      { day: '2026-11-29', views: 12, today: false }] })
    await open('/publications/v1')
    const days = await screen.findAllByTestId('video-daily-row')
    expect(days.map((day) => day.textContent))
      .toEqual(['12月2日（今天）86 人', '12月1日0 人', '11月30日0 人', '11月29日12 人'])
    const params = (api.asked('qb.sponsor.video-views-daily')[0] as { params: Record<string, string> }).params
    expect(params.publicationId).toBe('v1')
    expect(Number.isNaN(Date.parse(params.at))).toBe(false)
  })

  it('reads no end where the server kept the longest run for a video that gave none', async () => {
    server({ publication: { ...LIVE, endAt: '2027-12-02T03:00:00Z' },
      figures: { ...FIGURES, endAt: '2027-12-02T03:00:00Z', openEnded: true } })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-days')).toHaveTextContent('—人数看满时结束'))
    expect(screen.getByTestId('video-line-time')).toHaveTextContent('预定的人数看满时结束')
  })

  it('shows a staff member without the money\'s permission the people and no amount', async () => {
    const api = server({ publication: { ...LIVE, viewsPlanned: 5000 }, permissions: ['qb.publication.write'],
      rows: [{ publicationId: 'v1', kind: 'VIDEO', status: 'LIVE', viewsPlanned: 5000, views: 1240 }] })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-watched-value')).toHaveTextContent(/^1,240$/))
    expect(screen.getByTestId('video-planned')).toHaveTextContent('5,000预定的人数')
    expect(screen.getByTestId('video-left')).toHaveTextContent('3,760还剩（人）')
    expect(screen.queryByTestId('video-line-fees')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(await screen.findAllByTestId('video-daily-row')).toHaveLength(3)
    // Neither template of the money was asked.
    expect(api.asked('qb.sponsor.video-publication')).toEqual([])
    expect(api.asked('qb.sponsor.publication-prepayments')).toEqual([])
    await expectAccessible()
  })

  it('in review without that permission: a dash where the amount set aside would be', async () => {
    server({ publication: { ...VIDEO, status: 'PENDING_REVIEW', submittedAt: '2026-12-01T03:00:00Z' },
      permissions: ['qb.publication.write'] })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-frozen')).toHaveTextContent('—已冻结（学分，含税）'))
    expect(screen.getByTestId('video-planned')).toHaveTextContent('5,000预定的人数')
  })
})

describe('board V4b 追加人数', () => {
  it('asks the server what more Learners set aside and books them from the number the page saw', async () => {
    const api = server({ publication: LIVE })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-top-up')).toBeEnabled())
    await userEvent.click(screen.getByTestId('video-top-up'))
    const dialog = await screen.findByTestId('video-top-up-dialog')
    expect(dialog).toHaveTextContent('现在还剩 3,760 人。追加的人数立刻加上，曝光费照提交时的每人 5 学分。')
    // The rows are there before a number is typed, so typing moves nothing.
    expect(within(dialog).getByTestId('video-top-up-quote')).toHaveTextContent('税')
    expect(within(dialog).getByTestId('video-top-up-confirm')).toBeDisabled()
    await userEvent.type(within(dialog).getByTestId('video-top-up-additional'), '2000')
    await waitFor(() => expect(within(dialog).getByTestId('video-top-up-total')).toHaveTextContent('11,000 学分'))
    expect(within(dialog).getByTestId('video-top-up-quote')).toHaveTextContent('曝光费：2,000 人（每人 5 学分，等于配送费的下限）10,000 学分')
    expect(within(dialog).getByTestId('video-top-up-account'))
      .toHaveTextContent('平台费账户可用：25,800 学分。追加后共给 7,000 人看，还剩 5,760 人。')
    const confirm = within(dialog).getByTestId('video-top-up-confirm')
    expect(confirm).toHaveTextContent('追加 2,000 人')
    await userEvent.click(confirm)
    await waitFor(() => expect(api.calls('QB_VIDEO_VIEWS_TOP_UP'))
      .toEqual([{ publicationId: 'v1', viewsPlanned: 5000, additional: 2000 }]))
  })

  it('says how much is missing and greys the confirmation when the account is short', async () => {
    server({ publication: LIVE })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-top-up')).toBeEnabled())
    await userEvent.click(screen.getByTestId('video-top-up'))
    const dialog = await screen.findByTestId('video-top-up-dialog')
    await userEvent.type(within(dialog).getByTestId('video-top-up-additional'), '6000')
    await waitFor(() => expect(within(dialog).getByTestId('video-top-up-account')).toHaveAttribute('data-short', 'true'))
    expect(within(dialog).getByTestId('video-top-up-account')).toHaveTextContent('平台费账户可用：25,800 学分。还差 7,200 学分。')
    expect(within(dialog).getByTestId('video-top-up-account-link')).toHaveTextContent('去充值')
    expect(within(dialog).getByTestId('video-top-up-confirm')).toBeDisabled()
  })
})

describe('board V4q 给这条视频加上题目', () => {
  it('opens the new-quiz dialog with the title and the line about what it carries, and makes the draft', async () => {
    const api = server({ publication: LIVE })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-add-questions')).toBeEnabled())
    await userEvent.click(screen.getByTestId('video-add-questions'))
    const dialog = await screen.findByTestId('new-quiz-dialog')
    expect(within(dialog).getByTestId('new-quiz-carries')).toHaveTextContent(/^会带上这段视频和三种语言的标题与说明。$/)
    expect(within(dialog).getByTestId('new-quiz-title')).toHaveValue('采茶的一个早晨')
    expect(within(dialog).getByTestId('new-quiz-kind-QUIZ')).toBeChecked()
    // No control is added: the content language is not asked here.
    expect(within(dialog).queryByTestId('new-quiz-language')).toBeNull()
    await userEvent.click(within(dialog).getByTestId('new-quiz-kind-SURVEY'))
    await userEvent.click(within(dialog).getByTestId('new-quiz-create'))
    await waitFor(() => expect(api.calls('QB_VIDEO_PUBLICATION_ADD_QUESTIONS'))
      .toEqual([{ publicationId: 'v1', title: '采茶的一个早晨', kind: 'SURVEY' }]))
    await waitFor(() => expect(window.location.pathname).toMatch(/q-new/))
  })

  it('says so when the draft was made before: what was just entered changed nothing', async () => {
    server({ publication: LIVE, questionsExist: true })
    await open('/publications/v1')
    await waitFor(() => expect(screen.getByTestId('video-add-questions')).toBeEnabled())
    await userEvent.click(screen.getByTestId('video-add-questions'))
    const dialog = await screen.findByTestId('new-quiz-dialog')
    await userEvent.click(within(dialog).getByTestId('new-quiz-create'))
    expect(await screen.findByText('这条视频已经加过题目，打开的是那一份草稿；刚才填的标题和类型没有用上。')).toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname).toMatch(/q-new/))
  })
})

describe('board V5 各状态', () => {
  it('in review: can be withdrawn, shows what was set aside', async () => {
    const api = server({ publication: { ...VIDEO, status: 'PENDING_REVIEW', submittedAt: '2026-12-01T03:00:00Z' },
      figures: { ...FIGURES, status: 'PENDING_REVIEW', views: 0, billable: 0, remaining: 5000, frozen: 29414 } })
    await open('/publications/v1')
    await screen.findByTestId('video-publication')
    expect(screen.getByTestId('video-state-notice'))
      .toHaveTextContent('已提交给你的运营商审核，通过后立即开始。审核期间可以撤回，撤回后回到草稿、预付全额退回。')
    await waitFor(() => expect(screen.getByTestId('video-frozen')).toHaveTextContent('29,414已冻结（学分，含税）'))
    expect(screen.getByTestId('video-days')).toHaveTextContent('—审核通过后开始')
    expect(screen.queryByTestId('video-daily')).toBeNull()
    await userEvent.click(screen.getByTestId('publication-withdraw'))
    await userEvent.click(await screen.findByRole('button', { name: '撤回' }))
    await waitFor(() => expect(api.calls('QB_PUBLICATION_WITHDRAW')).toEqual([{ publicationId: 'v1' }]))
  })

  it('sent back: the operator\'s words, the prepayment back, and 「改了再提交」 opens the editor', async () => {
    server({ publication: { ...VIDEO, rejectReason: '视频开头 3 秒出现了店外的电话号码，请剪掉后再提交。' } })
    await open('/publications/v1')
    const page = await screen.findByTestId('video-sent-back')
    expect(within(page).getByTestId('publication-status')).toHaveTextContent('被退回')
    expect(within(page).getByTestId('video-sent-back-reason'))
      .toHaveTextContent('运营商退回：「视频开头 3 秒出现了店外的电话号码，请剪掉后再提交。」预付已全额退回。')
    expect(within(page).getByTestId('video-frozen')).toHaveTextContent('0冻结（已全部退回）')
    expect(within(page).getByTestId('video-days')).toHaveTextContent('—没有开始')
    await userEvent.click(within(page).getByTestId('video-resubmit'))
    expect(await screen.findByTestId('video-publication-editor')).toBeInTheDocument()
    expect(screen.getByTestId('video-title-zh')).toHaveValue('采茶的一个早晨')
  })

  it('ended when all had watched: nothing left, nothing back, and it can be copied', async () => {
    const api = server({ publication: { ...LIVE, status: 'ENDED', endReason: 'VIEWS', endedAt: '2026-12-20T06:12:00Z' },
      figures: { ...FIGURES, status: 'ENDED', views: 5000, billable: 5000, remaining: 0, endReason: 'VIEWS',
        endedAt: '2026-12-20T06:12:00Z' } })
    await open('/publications/v1')
    await screen.findByTestId('video-publication')
    await waitFor(() => expect(screen.getByTestId('video-state-notice'))
      .toHaveTextContent(/给的 5,000 人都看过了，发布结束。要继续，复制成新发布。$/))
    expect(screen.getByTestId('video-left')).toHaveTextContent('0还剩')
    expect(screen.getByTestId('video-refund')).toHaveTextContent('0退回（学分）')
    expect(screen.queryByTestId('video-top-up')).toBeNull()
    await userEvent.click(screen.getByTestId('publication-copy'))
    await waitFor(() => expect(api.calls('QB_PUBLICATION_COPY')).toHaveLength(1))
  })

  it('ended at its end date: the Learners not reached and what came back', async () => {
    server({ publication: { ...LIVE, status: 'ENDED', endReason: 'END_AT', endedAt: '2026-12-01T11:00:00Z' },
      figures: { ...FIGURES, status: 'ENDED', views: 3912, billable: 3912, remaining: 1088, endReason: 'END_AT',
        endedAt: '2026-12-01T11:00:00Z', released: 5984, releasedAt: '2026-12-02T01:00:00Z' } })
    await open('/publications/v1')
    await screen.findByTestId('video-publication')
    await waitFor(() => expect(screen.getByTestId('video-state-notice'))
      .toHaveTextContent(/到结束日期，发布结束。没看到的 1,088 人的曝光费已于 12月2日 退回到平台费账户。$/))
    expect(screen.getByTestId('video-left')).toHaveTextContent('1,088没看到（人）')
    expect(screen.getByTestId('video-refund')).toHaveTextContent('5,98412月2日退回（学分，含税）')
  })
})
