import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import i18next from 'i18next'
import App from '../App'
import '../messages'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import type { Asset } from './api'
import { LibraryActions } from './LibraryActions'
import { libraryMessages } from './libraryMessages'
import { assetsMessages } from './messages'
import { formatBytes, sizeOf, usedPercent } from './usage'
import { tipText } from '../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const LOGO = { assetId: 'a1', sponsorId: 's1', kind: 'IMAGE', name: 'Shop logo', description: 'Square', language: 'en',
  tags: '["brand","logo"]', translations: null, image: 'f1', pdf: null, audio: null, url: null, durationSec: null,
  body: null, usage: null, prizeMethod: null, prizeDescription: null, digitalDelivery: null, digitalSendDays: null,
  revision: 3, editedAt: '2026-11-01T10:00:00Z' }
const INTRO = { ...LOGO, assetId: 'a2', kind: 'TEXT', name: 'Welcome text', description: null, tags: '["intro"]',
  image: null, body: 'Welcome to our quiz', usage: 'QUIZ_INTRO', revision: 1 }
const REDEEM = { ...INTRO, assetId: 'a3', name: 'Coffee at the counter', tags: null, body: 'Show this at the counter',
  usage: 'REDEEM_DESCRIPTION' }
const PRIZE = { ...LOGO, assetId: 'a4', kind: 'PRIZE', name: 'Gift card', tags: null, image: null,
  prizeMethod: 'DIGITAL_PRIZE', prizeDescription: 'A 500 yen card', digitalDelivery: 'POOL', revision: 2 }
const COVER = { ...LOGO, assetId: 'a5', name: 'Autumn cover', tags: '["season"]', image: 'f5', revision: 1 }

const KINDS = [['IMAGE', 'Image'], ['PDF', 'PDF'], ['AUDIO', 'Audio'], ['VIDEO_LINK', 'Video link'],
  ['LINK', 'Web link'], ['ARTICLE', 'Article'], ['TEXT', 'Text'], ['PRIZE', 'Prize card']]
const TARGETS = [['QUIZ_COVER', 'Quiz cover'], ['QUIZ_INTRO', 'Quiz introduction'], ['MATERIAL', 'Material'],
  ['PUBLICATION_COVER', 'Publication cover']]

/** The server as the asset pages see it, for an approved sponsor. Records what was posted. */
export function assetServer(options: { assets?: Record<string, unknown>[]; uses?: Record<string, unknown>[];
  candidates?: Record<string, unknown>[]; answers?: Record<string, (body: Record<string, unknown>) => Response>;
  usage?: Record<string, unknown>; stats?: Record<string, unknown>[]; shared?: Record<string, unknown>[];
  catalog?: Record<string, unknown>[]; provided?: Record<string, unknown>[];
  /** The library is read again only when this resolves, once the collection has been answered (a slow refresh). */
  holdLibraryAfterCollect?: Promise<unknown> } = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let collected = false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    if (collected && path === '/api/datasets/urn:jabiz:dataset:me:QbAsset/query') await options.holdLibraryAfterCollect
    const name = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)?.[1]
    if (name && options.answers?.[name]) return options.answers[name](body)
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.me'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/datasets/urn:jabiz:dataset:me:QbAsset/query':
        return json(200, { items: (body?.offset ? [] : options.assets ?? [LOGO, INTRO, PRIZE])
          .map((row) => ({ id: row.assetId, version: 1, attributes: row })), offset: 0, limit: 200 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:asset-kind':
        return json(200, KINDS.map(([code, label]) => ({ code, label })))
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:asset-use-target':
        return json(200, TARGETS.map(([code, label]) => ({ code, label })))
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.asset-uses':
        return json(200, { items: options.uses ?? [], offset: 0, limit: 200 })
      // F-C2: no snapshot yet, and no sizes, unless the test gives them.
      case '/api/queries/qb.sponsor.usage':
        return json(200, { items: [options.usage ?? { day: null, storageBytes: null, storageFiles: null,
          assetsCount: null, freeBytes: 524288000, overFree: false }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.asset-stats':
        return json(200, { items: body?.offset ? [] : options.stats ?? [], offset: 0, limit: 500 })
      // F-C3: the Sponsor's shared videos (none unless the test gives them).
      case '/api/queries/qb.sponsor.my-shared-videos':
        return json(200, { items: options.shared ?? [], offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.shared-videos':
        return json(200, { items: options.catalog ?? [], offset: 0, limit: 50 })
      case '/api/queries/qb.sponsor.video-uses-provided':
        return json(200, { items: options.provided ?? [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.asset-candidates':
        return json(200, { items: options.candidates ?? [], offset: 0, limit: 200 })
      case '/api/processes/QB_ASSET_SAVE/latest':
        return json(200, { output: { assetId: body?.assetId ?? 'new1', revision: 1 } })
      case '/api/processes/QB_ASSET_DELETE/latest':
        return json(200, { output: { assetId: body?.assetId, uses: 0 } })
      case '/api/processes/QB_ASSET_COLLECT/latest':
        collected = true
        return json(200, { output: { created: [{ index: 0, assetId: 'c1' }], skipped: [{ index: 1, assetId: 'a1',
          sameAs: null }] } })
      default:
        return json(404, {})
    }
  })
  const calls = (process: string) => posted.filter((p) => p.path === `/api/processes/${process}/latest`)
    .map((p) => p.body)
  return { calls, posted }
}

function openLibrary(path = '') {
  // S1: the library and the products are under the Sponsor's name.
  window.history.replaceState(null, '', path === '/products' ? '/company/products' : `/company/library${path}`)
  render(<App />)
}

const shownNames = () => screen.getAllByTestId('asset-row').map((row) => within(row).getByTestId('asset-name-cell')
  .textContent)

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('the asset library (F-C1)', () => {
  it('has every text in every language', () => {
    const english = keyPaths(assetsMessages.en)
    for (const lng of ['zh', 'ja'] as const) expect(keyPaths(assetsMessages[lng]), lng).toEqual(english)
    const library = keyPaths(libraryMessages.en)
    for (const lng of ['zh', 'ja'] as const) expect(keyPaths(libraryMessages[lng]), lng).toEqual(library)
    for (const lng of LANGUAGES) expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(library))
    for (const lng of LANGUAGES) {
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
    // The naming of F-F5: the Sponsor's pages are never called the back office.
    for (const lng of LANGUAGES) expect(JSON.stringify(assetsMessages[lng])).not.toMatch(/后台|back office|管理画面/)
  })

  it('is a page under the Sponsor\'s name with the board\'s chips, searched and filtered by tag', async () => {
    assetServer({ assets: [LOGO, INTRO, REDEEM, PRIZE] })
    openLibrary()
    // P32b2 board check: on the company pages the name pill is the current area as the top row's chip, not green.
    expect(await screen.findByTestId('avatar-menu-open')).toHaveClass('bg-secondary', 'border-foreground', 'font-extrabold')
    expect(screen.getByTestId('avatar-menu-open')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('avatar-menu-open')).not.toHaveClass('text-primary')
    // Q119v: board S29 draws no row of the Sponsor's own pages above the library; it is in the name's menu.
    expect(screen.queryByTestId('page-tab-library')).toBeNull()
    expect(screen.queryByTestId('page-tab-page')).toBeNull()
    await waitFor(() => expect(screen.getAllByTestId('asset-row')).toHaveLength(4))
    // The chips of board S29, each with its count; the last one without.
    expect(screen.getByTestId('assets-view').querySelectorAll('button')).toHaveLength(5)
    expect(screen.getByTestId('assets-view-all')).toHaveTextContent('All 4')
    expect(screen.getByTestId('assets-view-all')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('assets-view-media')).toHaveTextContent('Images · videos · files 1')
    expect(screen.getByTestId('assets-view-text')).toHaveTextContent('Articles and texts 2')
    expect(screen.getByTestId('assets-view-prize')).toHaveTextContent('Prize cards 1')
    expect(screen.getByTestId('assets-view-shared')).toHaveTextContent('Videos others share')
    expect(screen.getByTestId('assets-search')).toHaveAttribute('placeholder', 'Name, description or tag')
    // Board S29: search and 全部标签 at the right end of the chip row; 收进来 before 新建 in the head.
    const chipRow = screen.getByTestId('assets-chip-row')
    expect(within(chipRow).getByTestId('assets-search')).toHaveAttribute('type', 'search')
    expect(within(chipRow).getByTestId('assets-tag')).toHaveTextContent('All tags')
    expect(screen.getByTestId('asset-collect').compareDocumentPosition(screen.getByTestId('asset-add'))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('assets-count')).toHaveTextContent('4 in all · the latest changed first')
    // The removed controls: no kind dropdown, no "only the unused", no size column.
    expect(screen.queryByTestId('assets-kind')).toBeNull()
    expect(screen.queryByTestId('assets-unused')).toBeNull()
    expect(screen.queryByTestId('asset-size')).toBeNull()
    // The texts.
    await userEvent.click(screen.getByTestId('assets-view-text'))
    await waitFor(() => expect(shownNames()).toEqual(['Welcome text', 'Coffee at the counter']))
    expect(window.location.pathname).toBe('/company/library/text')
    // The prize cards.
    await userEvent.click(screen.getByTestId('assets-view-prize'))
    await waitFor(() => expect(shownNames()).toEqual(['Gift card']))
    expect(window.location.pathname).toBe('/company/library/prizes')
    // All again: a tag found by the search, then the tag filter.
    await userEvent.click(screen.getByTestId('assets-view-all'))
    await userEvent.type(screen.getByTestId('assets-search'), 'LOGO')
    await waitFor(() => expect(shownNames()).toEqual(['Shop logo']))
    await userEvent.clear(screen.getByTestId('assets-search'))
    await userEvent.click(screen.getByTestId('assets-tag'))
    await userEvent.click(await screen.findByRole('option', { name: 'intro' }))
    await waitFor(() => expect(shownNames()).toEqual(['Welcome text']))
    await userEvent.type(screen.getByTestId('assets-search'), 'nothing like it')
    expect(await screen.findByTestId('assets-none')).toHaveTextContent('No asset matches.')
    await expectAccessible()
    // S8e: empty only by the filters, one quiet button clears them (never "not yet").
    expect(screen.getByTestId('assets-none')).not.toHaveTextContent('empty')
    await userEvent.click(screen.getByTestId('assets-clear-filters'))
    await waitFor(() => expect(shownNames().length).toBeGreaterThan(1))
    expect(screen.getByTestId('assets-search')).toHaveValue('')
  })

  it('shows grey rows while it reads, and opens on the view of its address when the library is empty', async () => {
    assetServer({ assets: [] })
    openLibrary('/prizes')
    expect(await screen.findByTestId('assets-loading')).toHaveAttribute('aria-busy', 'true')
    // While loading the chips say no count rather than 0.
    expect(screen.getByTestId('assets-view-all')).toHaveTextContent(/^All$/)
    expect(await screen.findByTestId('assets-empty')).toHaveTextContent('The library is empty.')
    // S8e: no chips, no search and no 全部标签 while empty; the head's 收进来 and 新建 stay, the card's one button.
    expect(screen.getByTestId('assets-tab-content-prize')).toBeInTheDocument()
    expect(screen.queryByTestId('assets-chip-row')).toBeNull()
    expect(screen.queryByTestId('assets-search')).toBeNull()
    expect(screen.queryByTestId('assets-tag')).toBeNull()
    expect(screen.getByTestId('asset-collect')).toBeVisible()
    expect(screen.getByTestId('asset-add')).toBeVisible()
    expect(screen.getByTestId('assets-empty-new')).toHaveTextContent('Upload assets')
    expect(screen.queryByTestId('asset-panel')).toBeNull()
    await expectAccessible()
  })

  it('says what each row is, where it is used and what needs doing, newest change first', async () => {
    const VIDEO = { ...LOGO, assetId: 'v1', kind: 'VIDEO_LINK', name: 'Tea hills', image: null, tags: '["hills","tea"]',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 380, editedAt: '2026-11-25T00:00:00Z' }
    const PDF = { ...LOGO, assetId: 'p1', kind: 'PDF', name: 'Map', image: null, pdf: 'f9', tags: null,
      editedAt: '2026-09-30T00:00:00Z' }
    const REDEEM_PRIZE = { ...PRIZE, assetId: 'z1', name: 'Tasting set', prizeMethod: 'OFFLINE_REDEEM',
      digitalDelivery: null, editedAt: '2026-11-02T00:00:00Z' }
    assetServer({ assets: [PDF, LOGO, VIDEO, REDEEM_PRIZE, REDEEM], stats: [
      { assetId: 'v1', fileBytes: 0, textBytes: 9, uses: 3, staleUses: 1, publicationUses: 1 },
      { assetId: 'p1', fileBytes: 2.1 * MB, textBytes: 3, uses: 0, staleUses: 0, publicationUses: 0 },
      { assetId: 'z1', fileBytes: 0, textBytes: 3, uses: 4, staleUses: 0, publicationUses: 3 },
      { assetId: 'a1', fileBytes: 10, textBytes: 3, uses: 1, staleUses: 0, publicationUses: 0, imageWidth: 1600,
        imageHeight: 900 },
    ] })
    openLibrary()
    await waitFor(() => expect(shownNames()).toEqual(['Tea hills', 'Tasting set', 'Shop logo', 'Coffee at the counter',
      'Map']))
    const row = (id: string) => screen.getAllByTestId('asset-row').find((each) => each.dataset.id === id)!
    await waitFor(() => expect(within(row('v1')).getByTestId('asset-uses-count')).toHaveTextContent('Used in 3 places'))
    // P29 (S29-2): the kind is 视频, not the dictionary's 视频链接.
    expect(within(row('v1')).getByTestId('asset-kind-detail')).toHaveTextContent(/^Video 6:20/)
    expect(within(row('v1')).getByTestId('asset-tags')).toHaveTextContent('hills · tea')
    expect(within(row('v1')).getByTestId('asset-note')).toHaveTextContent('1 place uses an older copy')
    // The note stacks under the count, in the same column, in the warning colour.
    expect(within(row('v1')).getByTestId('asset-uses')).toContainElement(within(row('v1')).getByTestId('asset-note'))
    expect(within(row('v1')).getByTestId('asset-note')).toHaveClass('text-warning')
    expect(within(row('z1')).getByTestId('asset-kind-detail')).toHaveTextContent('Prize card · redeemed in store')
    expect(within(row('z1')).getByTestId('asset-uses-count')).toHaveTextContent('Used in 3 publications')
    expect(within(row('a1')).getByTestId('asset-uses-count')).toHaveTextContent('Used in 1 place')
    // P29 (S29-1): an image gives its pixels, never its bytes.
    expect(within(row('a1')).getByTestId('asset-kind-detail')).toHaveTextContent(/^Image 1600×900/)
    expect(within(row('a3')).getByTestId('asset-kind-detail')).toHaveTextContent('Text · used for: REDEEM_DESCRIPTION')
    expect(within(row('a3')).getByTestId('asset-uses-count')).toHaveTextContent('Not used yet')
    expect(within(row('p1')).getByTestId('asset-kind-detail')).toHaveTextContent('PDF 2.1 MB')
    expect(within(row('p1')).queryByTestId('asset-note')).toBeNull()
    // The first row is chosen.
    expect(within(row('v1')).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('asset-panel-name')).toHaveTextContent('Tea hills')
    expect(screen.getByTestId('asset-panel-kind')).toHaveTextContent(/^Video · 6 min 20 s · YouTube$/)
    await expectAccessible()
  })

  it('deletes the chosen asset after confirming, with the revision read', async () => {
    const { calls } = assetServer()
    openLibrary()
    expect(await screen.findByTestId('asset-panel-name')).toHaveTextContent('Shop logo')
    expect(screen.getByTestId('asset-delete')).toHaveClass('text-warning')
    await userEvent.click(screen.getByTestId('asset-delete'))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(calls('QB_ASSET_DELETE')).toEqual([{ assetId: 'a1', baseRevision: 3 }]))
  })

  it('shows where the chosen asset is used in the panel, the older copies linked to replace them', async () => {
    const { posted } = assetServer({ uses: [
      { useId: 'u1', assetId: 'a1', targetKind: 'QUIZ_COVER', targetId: 'q1', quizId: 'q1', publicationId: null,
        targetName: 'Coffee quiz', stale: false, quizStatus: 'DRAFT', publicationStatus: null,
        usedAt: '2026-11-01T00:00:00Z' },
      { useId: 'u2', assetId: 'a1', targetKind: 'PUBLICATION_COVER', targetId: 'p1', quizId: 'q1',
        publicationId: 'p1', targetName: 'Autumn round', stale: false, quizStatus: null, publicationStatus: 'LIVE',
        usedAt: '2026-11-02T00:00:00Z' },
      { useId: 'u3', assetId: 'a1', targetKind: 'MATERIAL', targetId: 'm1', quizId: 'q2', publicationId: null,
        targetName: 'Tea quiz', stale: true, quizStatus: 'VERSIONED', publicationStatus: null,
        usedAt: '2026-11-03T00:00:00Z' },
    ] })
    openLibrary()
    const panel = await screen.findByTestId('asset-panel')
    expect(within(panel).getByTestId('asset-panel-languages')).toHaveTextContent('Titles in English')
    const uses = await within(panel).findAllByTestId('asset-use')
    expect(within(panel).getByRole('heading', { name: 'Used in 3 places' })).toBeInTheDocument()
    expect(uses.map((use) => use.textContent)).toEqual([
      'Quiz “Coffee quiz” (draft)Up to date', 'Publication “Autumn round” (running)Up to date',
      'Quiz “Tea quiz”Older · replace'])
    expect(within(uses[2]).getByTestId('asset-use-stale')).toHaveAttribute('href', '/quizzes/q2')
    expect(within(uses[1]).getByRole('link', { name: 'Up to date' })).toHaveAttribute('href', '/publications/p1')
    expect(tipText('asset-uses-footnote')).toContain('Using an asset copies it')
    expect(posted.find((p) => p.path === '/api/queries/qb.sponsor.asset-uses')?.body.filters)
      .toEqual([{ field: 'assetId', op: 'eq', value: 'a1' }])
    // No sharing for what is not a video link.
    expect(within(panel).queryByTestId('asset-share-box')).toBeNull()
    await expectAccessible()
  })

  it('adds a tag to the chosen asset where it is, with the revision read', async () => {
    const { calls } = assetServer()
    openLibrary()
    const panel = await screen.findByTestId('asset-panel')
    await userEvent.click(within(panel).getByTestId('asset-tag-add'))
    await userEvent.type(within(panel).getByTestId('asset-tag-input'), 'shop')
    await userEvent.click(within(panel).getByTestId('asset-tag-save'))
    await waitFor(() => expect(calls('QB_ASSET_SAVE')).toHaveLength(1))
    expect(calls('QB_ASSET_SAVE')[0]).toMatchObject({ assetId: 'a1', kind: 'IMAGE', image: 'f1', baseRevision: 3,
      tags: ['brand', 'logo', 'shop'] })
  })

  it('says above the free storage in one line', async () => {
    assetServer({ usage: { day: '2026-11-06', storageBytes: 600 * MB, storageFiles: 40, assetsCount: 3,
      freeBytes: 500 * MB, overFree: true } })
    openLibrary()
    expect(await screen.findByTestId('usage-banner'))
      .toHaveTextContent('Your files use 600.0 MB, above the free 500.0 MB. Uploads keep working')
    expect(screen.queryByTestId('usage-card')).toBeNull()
  })

  it('has no usage line below the free storage', async () => {
    assetServer()
    openLibrary()
    await waitFor(() => expect(screen.getAllByTestId('asset-row')).toHaveLength(3))
    expect(screen.queryByTestId('usage-banner')).toBeNull()
  })

  it('lists the videos other Sponsors share in its last view', async () => {
    assetServer({ catalog: [{ sharedVideoId: 'sv1', providerId: 'o1', providerCompany: 'Hill Tea',
      title: JSON.stringify({ zh: '茶山', ja: '茶山', en: 'Tea hills' }), url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      durationSec: 125, vertical: false, topics: 'tea', status: 'APPROVED', approvedAt: '2026-11-20T00:00:00Z' }] })
    openLibrary('/shared')
    const rows = await screen.findAllByTestId('shared-row')
    expect(rows[0]).toHaveTextContent('Tea hills')
    expect(rows[0]).toHaveTextContent('2:05 · www.youtube.com · By Hill Tea')
    expect(screen.queryByTestId('asset-panel')).toBeNull()
    await expectAccessible()
  })

  it('makes a text, sending only its own content and its tags', async () => {
    const { calls } = assetServer()
    openLibrary()
    await userEvent.click(await screen.findByTestId('asset-add'))
    const dialog = await screen.findByTestId('asset-dialog')
    await userEvent.click(within(dialog).getByTestId('asset-kind-TEXT'))
    await userEvent.type(within(dialog).getByTestId('asset-name'), 'Pickup rules')
    await userEvent.click(within(dialog).getByTestId('asset-usage'))
    await userEvent.click(await screen.findByRole('option', { name: 'REDEEM_DESCRIPTION' }))
    await userEvent.type(within(dialog).getByTestId('asset-body'), 'Bring your phone')
    await userEvent.type(within(dialog).getByTestId('asset-tag-input'), 'store{Enter}')
    await userEvent.type(within(dialog).getByTestId('asset-tag-input'), 'rules')
    await userEvent.click(within(dialog).getByTestId('asset-tag-add'))
    expect(within(dialog).getAllByTestId('asset-tag').map((tag) => tag.textContent)).toEqual(['store', 'rules'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove the tag store' }))
    await expectAccessible()
    await userEvent.click(within(dialog).getByTestId('asset-save'))
    await waitFor(() => expect(calls('QB_ASSET_SAVE')).toHaveLength(1))
    const sent = calls('QB_ASSET_SAVE')[0]
    expect(sent).toMatchObject({ assetId: null, kind: 'TEXT', name: 'Pickup rules', description: null,
      tags: ['rules'], body: 'Bring your phone', usage: 'REDEEM_DESCRIPTION', baseRevision: null })
    // Another kind's fields are not sent.
    expect(Object.keys(sent)).not.toContain('image')
    expect(Object.keys(sent)).not.toContain('prizeMethod')
  })

  it('edits with the revision read and shows every problem of the server at once, at its field', async () => {
    const { calls } = assetServer({ answers: { QB_ASSET_SAVE: () => json(422, { title: 'Unprocessable', status: 422,
      violations: [
        { field: 'name', ruleCode: 'QB_ASSET_NAME_BLANK', message: 'Give the asset a name.' },
        { field: 'tags[1]', ruleCode: 'QB_ASSET_TAG_TOO_LONG', message: 'A tag has at most 30 characters.' },
        { field: 'assetId', ruleCode: 'QB_ASSET_LIMIT', message: 'The library is full.' },
      ] }) } })
    openLibrary()
    expect(await screen.findByTestId('asset-panel-name')).toHaveTextContent('Shop logo')
    await userEvent.click(screen.getByTestId('asset-edit'))
    const dialog = await screen.findByTestId('asset-dialog')
    expect(within(dialog).getByTestId('asset-kind-value')).toHaveTextContent('Image')
    expect(within(dialog).getByTestId('asset-image-current')).toBeInTheDocument()
    await userEvent.clear(within(dialog).getByTestId('asset-name'))
    await userEvent.click(within(dialog).getByTestId('asset-save'))
    expect(await within(dialog).findByText('Give the asset a name.')).toBeInTheDocument()
    expect(within(dialog).getByText('A tag has at most 30 characters.')).toBeInTheDocument()
    expect(within(dialog).getByTestId('asset-error')).toHaveTextContent('The library is full.')
    expect(within(dialog).getByTestId('asset-name')).toHaveAttribute('aria-invalid', 'true')
    expect(calls('QB_ASSET_SAVE')[0]).toMatchObject({ assetId: 'a1', kind: 'IMAGE', image: 'f1', baseRevision: 3,
      tags: ['brand', 'logo'], language: 'en' })
    await expectAccessible()
  })

  it('collects the candidates ticked and tells what was added and skipped', async () => {
    const { calls } = assetServer({ candidates: [
      { candidateKey: 'f:f9', kind: 'IMAGE', usage: null, sourceKind: 'QUIZ_COVER', sourceId: 'q1', quizId: 'q1',
        publicationId: null, name: 'Coffee quiz', description: null, language: 'en', image: 'f9' },
      { candidateKey: 't:TEXT:QUIZ_INTRO:h', kind: 'TEXT', usage: 'QUIZ_INTRO', sourceKind: 'QUIZ_INTRO',
        sourceId: 'q1', quizId: 'q1', publicationId: null, name: null, description: null, language: 'ja',
        body: 'ようこそ' },
    ] })
    openLibrary()
    await userEvent.click(await screen.findByTestId('asset-collect'))
    const dialog = await screen.findByTestId('asset-collect-dialog')
    expect(await within(dialog).findAllByTestId('asset-candidate')).toHaveLength(2)
    expect(within(dialog).getByTestId('asset-collect-run')).toBeDisabled()
    await userEvent.click(within(dialog).getByTestId('asset-collect-all'))
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
    await expectAccessible()
    await userEvent.click(within(dialog).getByTestId('asset-collect-run'))
    expect(await within(dialog).findByTestId('asset-collect-done'))
      .toHaveTextContent('1 added to the asset library; 1 skipped as already there.')
    expect(calls('QB_ASSET_COLLECT')).toEqual([{ items: [
      { kind: 'IMAGE', name: 'Coffee quiz', description: null, language: 'en', tags: [], image: 'f9' },
      // Without a name of its own, the candidate is named by its place.
      { kind: 'TEXT', name: 'Quiz introduction', description: null, language: 'ja', tags: [], body: 'ようこそ',
        usage: 'QUIZ_INTRO' },
    ] }])
  })
})

describe('the collection dialog while the library is read again', () => {
  it('closes as soon as it says what was added, however slowly the library is read again', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    assetServer({ holdLibraryAfterCollect: held, candidates: [
      { candidateKey: 'f:f9', kind: 'IMAGE', usage: null, sourceKind: 'QUIZ_COVER', sourceId: 'q1', quizId: 'q1',
        publicationId: null, name: 'Coffee quiz', description: null, language: 'en', image: 'f9' },
    ] })
    openLibrary()
    await userEvent.click(await screen.findByTestId('asset-collect'))
    const dialog = await screen.findByTestId('asset-collect-dialog')
    await userEvent.click(await within(dialog).findByTestId('asset-collect-all'))
    await userEvent.click(within(dialog).getByTestId('asset-collect-run'))
    expect(await within(dialog).findByTestId('asset-collect-done')).toBeInTheDocument()
    // The library is still being read: a sponsor who is done presses Escape, and the dialog goes.
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('asset-collect-dialog')).toBeNull())
    release()
  })
})

describe('choosing from the library and saving to it (F-C1)', () => {
  function renderActions(props: Partial<Parameters<typeof LibraryActions>[0]> = {}) {
    const onPick = vi.fn<(asset: Asset) => void>()
    const onStored = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LibraryActions target="QUIZ_COVER" onPick={onPick} onStored={onStored} testId="cover-library" {...props} />
      </QueryClientProvider>,
    )
    return { onPick, onStored }
  }

  it('lists only the assets that suit the place and chooses one with the keyboard', async () => {
    assetServer({ assets: [LOGO, INTRO, PRIZE, COVER] })
    const { onPick } = renderActions()
    await userEvent.click(screen.getByTestId('cover-library-pick'))
    const picker = await screen.findByTestId('asset-picker')
    const items = await within(picker).findAllByTestId('asset-picker-item')
    expect(items.map((item) => item.dataset.id)).toEqual(['a1', 'a5'])
    await expectAccessible()
    // Typing searches (names and tags); the arrow keys move, Enter chooses.
    await userEvent.type(within(picker).getByTestId('asset-picker-search'), 'season')
    await waitFor(() => expect(within(picker).getAllByTestId('asset-picker-item').map((i) => i.dataset.id))
      .toEqual(['a5']))
    await userEvent.clear(within(picker).getByTestId('asset-picker-search'))
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1))
    expect(onPick.mock.calls[0][0]).toMatchObject({ assetId: 'a5', image: 'f5' })
    await waitFor(() => expect(screen.queryByTestId('asset-picker')).not.toBeInTheDocument())
  })

  it('lists a prize card of a method not allowed without letting it be chosen', async () => {
    assetServer({ assets: [PRIZE] })
    const { onPick } = renderActions({ target: 'PUBLICATION_PRIZE', refused: () => 'Not allowed here' })
    await userEvent.click(screen.getByTestId('cover-library-pick'))
    const item = await screen.findByTestId('asset-picker-item')
    expect(item).toHaveAttribute('aria-disabled', 'true')
    expect(item).toHaveTextContent('Not allowed here')
    await userEvent.click(item)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('says when nothing of the library fits', async () => {
    assetServer({ assets: [INTRO] })
    renderActions()
    await userEvent.click(screen.getByTestId('cover-library-pick'))
    expect(await screen.findByTestId('asset-picker-none')).toBeInTheDocument()
  })

  it('saves what the place has to the library under the name given', async () => {
    const { calls } = assetServer()
    const { onStored } = renderActions({ store: { kind: 'IMAGE', name: 'Coffee quiz', language: 'ja',
      content: { image: 'f7' } } })
    await userEvent.click(screen.getByTestId('cover-library-store'))
    const dialog = await screen.findByTestId('asset-store-dialog')
    await userEvent.clear(within(dialog).getByTestId('asset-store-name'))
    await userEvent.type(within(dialog).getByTestId('asset-store-name'), 'Coffee cover')
    await expectAccessible()
    await userEvent.click(within(dialog).getByTestId('asset-store-save'))
    await waitFor(() => expect(onStored).toHaveBeenCalledWith('new1', expect.objectContaining({ kind: 'IMAGE' })))
    expect(calls('QB_ASSET_SAVE')).toEqual([{ assetId: null, kind: 'IMAGE', name: 'Coffee cover', description: null,
      language: 'ja', tags: [], confirmed: [], baseRevision: null, image: 'f7' }])
  })

  it('offers no saving while the place is empty', async () => {
    assetServer()
    renderActions({ store: null })
    expect(screen.getByTestId('cover-library-store')).toBeDisabled()
  })
})

const USAGE_LOGO = { assetId: 'a1', sponsorId: 's1', kind: 'IMAGE', name: 'Shop logo', description: null, language: 'en',
  tags: null, translations: null, image: 'f1', pdf: null, audio: null, url: null, durationSec: null, body: null,
  usage: null, prizeMethod: null, prizeDescription: null, digitalDelivery: null, digitalSendDays: null, revision: 1,
  editedAt: '2026-11-01T10:00:00Z' }
const USAGE_VIDEO = { ...USAGE_LOGO, assetId: 'a2', kind: 'VIDEO_LINK', name: 'Shop tour', image: null,
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 90 }

const MB = 1024 * 1024

describe('the usage on the asset library (F-C2)', () => {
  it('formats bytes and the share of the free amount', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(300)).toBe('300 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(500 * MB)).toBe('500.0 MB')
    expect(formatBytes(3 * 1024 * MB)).toBe('3.0 GB')
    expect(formatBytes(null)).toBe('0 B')
    expect(usedPercent({ storageBytes: 250 * MB, freeBytes: 500 * MB })).toBe(50)
    expect(usedPercent({ storageBytes: 900 * MB, freeBytes: 500 * MB })).toBe(100)
    expect(usedPercent({ storageBytes: 1, freeBytes: null })).toBeNull()
    expect(sizeOf({ fileBytes: 10, textBytes: 5, uses: 0, staleUses: 0, publicationUses: 0 })).toBe(15)
    expect(sizeOf(undefined)).toBe(0)
  })
})

/** A video share of the Sponsor's, as `qb.sponsor.my-shared-videos` gives it. */
const shareOf = (assetId: string, status: string, sharedAt: string, change: Record<string, unknown> = {}) => ({
  sharedVideoId: `${assetId}-${sharedAt}`, assetId, title: JSON.stringify({ zh: '视频', ja: '動画', en: 'Video' }),
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 90, vertical: false, topics: 'pets', status,
  sharedAt, approvedAt: null, rejectReason: null, withdrawnAt: null, takenDownAt: null, takedownReason: null,
  revision: 1, usesRunning: 0, ...change })

/** A ledger entry of another Sponsor's publication using a shared video, as the provider reads it. */
let ledgerCount = 0
const ledgerRow = (sharedVideoId: string, status: string) => {
  ledgerCount += 1
  return { publicationId: `pub${ledgerCount}`, name: `Round ${ledgerCount}`, publicationStatus: 'LIVE',
    videoTitle: JSON.stringify({ en: 'Video' }), sharedVideoId, userCompany: 'Other tea', videoUseId: `vu${ledgerCount}`,
    status, periodFrom: '2026-11-01', periodTo: '2026-11-30', pricing: 'FIXED', price: 1000, revision: 1, minGroup: 5 }
}

describe('the sharing on the asset library (F-C3, Q119i: in the panel)', () => {
  const video = (assetId: string, name: string, editedAt: string) => ({ ...USAGE_VIDEO, assetId, name, editedAt })
  const chooseRow = async (id: string) => {
    await waitFor(() => expect(screen.getAllByTestId('asset-row').length).toBeGreaterThan(0))
    const row = screen.getAllByTestId('asset-row').find((each) => each.dataset.id === id)!
    await userEvent.click(within(row).getByRole('button'))
    return screen.findByTestId('asset-share-box')
  }

  it('shows how the chosen video link\'s latest share stands, and offers sharing only while none stands', async () => {
    const { calls } = assetServer({
      assets: [video('v-none', 'Never shared', '2026-11-08T06:00:00Z'), video('v-shared', 'Shared', '2026-11-08T05:00:00Z'),
        video('v-back', 'Sent back', '2026-11-08T04:00:00Z'), video('v-again', 'Shared again', '2026-11-08T03:00:00Z')],
      shared: [
        shareOf('v-shared', 'APPROVED', '2026-11-08T02:00:00Z', { usesRunning: 2 }),
        shareOf('v-back', 'REJECTED', '2026-11-08T01:00:00Z', { rejectReason: 'Not entertainment' }),
        // The latest share counts: withdrawn, then shared again and in review.
        shareOf('v-again', 'PENDING', '2026-11-08T05:00:00Z'),
        shareOf('v-again', 'WITHDRAWN', '2026-11-08T04:00:00Z'),
      ],
      provided: [ledgerRow('v-shared-2026-11-08T02:00:00Z', 'SUBMITTED'), ledgerRow('v-shared-2026-11-08T02:00:00Z', 'CONFIRMED')],
    })
    openLibrary()
    let box = await chooseRow('v-shared')
    await waitFor(() => expect(within(box).getByTestId('shared-video-status')).toHaveTextContent(
      'Shared · used in 2 publications of others · 1 ledger entries for you to confirm'))
    expect(within(box).queryByTestId('asset-share')).toBeNull()
    await userEvent.click(within(box).getByTestId('asset-ledger'))
    expect(await screen.findByTestId('asset-ledger-dialog')).toHaveTextContent('Sharing “Shared”')
    await userEvent.keyboard('{Escape}')
    box = await chooseRow('v-again')
    await waitFor(() => expect(within(box).getByTestId('shared-video-status')).toHaveAttribute('data-status', 'PENDING'))
    expect(within(box).queryByTestId('asset-share')).toBeNull()
    box = await chooseRow('v-none')
    await waitFor(() => expect(within(box).getByTestId('shared-video-status')).toHaveTextContent('Not shared'))
    box = await chooseRow('v-back')
    await waitFor(() => expect(within(box).getByTestId('shared-video-status')).toHaveAttribute('data-status', 'REJECTED'))
    // Why it was sent back stays readable here (the list of one's shares merged into the panel).
    expect(within(box).getByTestId('shared-video-reason')).toHaveTextContent('Reason: Not entertainment')
    await expectAccessible()
    // Sharing a sent-back one again opens the dialog for it.
    await userEvent.click(within(box).getByTestId('asset-share'))
    expect(await screen.findByTestId('share-video-dialog')).toBeInTheDocument()
    expect(calls('QB_SHARED_VIDEO_SHARE')).toEqual([])
  })
})

describe('the library\'s words (P29: S29-1, S29-2, S29-4)', () => {
  const VIDEO = { ...LOGO, assetId: 'v1', kind: 'VIDEO_LINK', name: 'Tea hills', image: null, tags: null,
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 380, editedAt: '2026-11-25T00:00:00Z' }
  const STATS = [{ assetId: 'v1', fileBytes: 0, textBytes: 9, uses: 0, staleUses: 0, publicationUses: 0 },
    { assetId: 'a1', fileBytes: 86, textBytes: 3, uses: 0, staleUses: 0, publicationUses: 0, imageWidth: 1600,
      imageHeight: 900 }]

  afterEach(async () => {
    await i18next.changeLanguage('en')
  })

  it.each([
    ['zh', '视频 6:20', '1600×900', '视频 · 6 分 20 秒 · YouTube', '新建素材'],
    ['ja', '動画 6:20', '1600×900', '動画 · 6 分 20 秒 · YouTube', '新しい素材'],
    ['en', 'Video 6:20', 'Image 1600×900', 'Video · 6 min 20 s · YouTube', 'New asset'],
    // The kinds' other names come from the server's dictionary, which this server answers in English.
  ])('names a video 视频, an image by its pixels and the dialog 新建素材 (%s)', async (language, video, image, panel,
    dialogTitle) => {
    await i18next.changeLanguage(language)
    assetServer({ assets: [VIDEO, LOGO], stats: STATS })
    openLibrary()
    const row = async (id: string) => (await screen.findAllByTestId('asset-row')).find((each) => each.dataset.id === id)!
    await waitFor(async () => expect(within(await row('a1')).getByTestId('asset-kind-detail')).toHaveTextContent(image))
    expect(within(await row('v1')).getByTestId('asset-kind-detail')).toHaveTextContent(video)
    expect(within(await row('v1')).getByTestId('asset-kind-detail')).not.toHaveTextContent(/视频链接|Video link|86 B/)
    expect(screen.getByTestId('asset-panel-kind').textContent?.replace(/[\u00a0\u202f]/g, ' ')).toBe(panel)
    await userEvent.click(screen.getByTestId('asset-add'))
    const dialog = await screen.findByTestId('asset-dialog')
    expect(within(dialog).getByRole('heading', { name: dialogTitle })).toBeVisible()
    // S29-4: the kind a video link is offered as is 视频, as in the list (its link is what it asks for).
    expect(within(dialog).getByLabelText(video.split(' ')[0])).toHaveAttribute('data-testid', 'asset-kind-VIDEO_LINK')
    expect(dialog).not.toHaveTextContent(/视频链接|Video link|资源建好后/)
    if (language === 'zh') expect(dialog).toHaveTextContent('素材建好后种类不能改。')
  })
})
