import { BRAND } from '../qb/brand'
import { expectAccessible } from '@jabiz/ui/testing'
import { changeLanguage, configureClient, session } from '@jabiz/client'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { certificateLanguage } from '../qb/certificates'
import { fixDay } from '../test/fixedDay'
import { stateOf, type VerifiedCertificate } from './api'
import { takerHandleOf, verifyKeyOf } from './PublicCertificates'

fixDay()

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }
const USER = '01a0f4fe-4660-7000-8000-0000000000cc'
const KEY = '0123456789abcdef0123456789abcdef'

/** Q123b (⑲, ⑲c): the rows of `qb.app.achievements` as the server gives them (Q118d's shape). */
const HELD = [
  { key: 'a1', achievementId: 'a1', name: '{"zh":"古树茶寻访者","en":"Old-tree seeker"}', description: null,
    issuerId: 's1', issuerName: '云岭茶舍（样板）', issuerHandle: 'yunling', held: true, heldAt: '2026-12-02T05:00:00Z',
    source: 'NODE', litTreeId: 't1', litTreeName: '{"zh":"茶山","en":"Tea mountain"}', litNodeId: 'n1',
    litNodeName: '{"zh":"古茶树","en":"Old tea trees"}', litPublicationName: '一片叶子背后的山', recordRule: null,
    progress: null, ratio: null, certificateId: 'c1' },
  { key: 'l2', achievementId: null, name: '{"zh":"滇红入门","en":"Dianhong basics"}', description: null, issuerId: null,
    issuerName: '云岭茶舍（样板）', issuerHandle: null, held: true, heldAt: '2025-11-08T05:00:00Z', source: 'NODE',
    litTreeId: 't1', litTreeName: '{"zh":"茶山","en":"Tea mountain"}', litNodeId: 'n2',
    litNodeName: '{"zh":"滇红","en":"Dianhong"}', litPublicationName: null, recordRule: null, progress: null,
    ratio: null, certificateId: null },
]
const NEAR = [
  { key: 'near:t1/n3', achievementId: 'a3', name: '{"zh":"茶园半熟人","en":"Tea garden regular"}', description: null,
    issuerId: 's1', issuerName: '云岭茶舍（样板）', issuerHandle: null, held: false, heldAt: null, source: 'NODE',
    litTreeId: 't1', litTreeName: '{"zh":"茶山","en":"Tea mountain"}', litNodeId: 'n3',
    litNodeName: '{"zh":"茶园","en":"Tea garden"}', litPublicationName: null, recordRule: null,
    progress: '[{"done": 5, "need": 10}]', ratio: 0.5, certificateId: null },
]
/** ⑲c: the certificate of a1 (`QB_MY_CERTIFICATIONS`). */
const CERTIFICATE = { source: 'NODE', certificateId: 'c1', verifyKey: KEY, names: { zh: '古树茶寻访者' },
  issuerName: '云岭茶舍（样板）', litAt: '2026-12-02T05:00:00Z', revokedAt: null, shared: true, runId: null,
  heldUntil: null, certification: null }

const VERIFIED: VerifiedCertificate = { source: 'NODE', shared: true, certification: null, certificationVersion: null,
  certificationNames: null, certificateNames: { en: 'Coffee basics' }, issuerName: 'Beans Platform', holderName: 'Mei',
  heldFrom: '2026-10-01T00:00:00Z', validUntil: null, issuedAt: '2026-10-01T00:00:00Z', revokedAt: null }
const VERIFIED_OLD: VerifiedCertificate = { ...VERIFIED, source: 'CERTIFICATION', certification: 'SPONSOR_APPLY',
  certificationVersion: 1, certificateNames: null, issuerName: null, validUntil: '2099-10-01T00:00:00Z' }

interface Server {
  signedIn?: boolean
  certificates?: Record<string, unknown>[]
  held?: Record<string, unknown>[]
  near?: Record<string, unknown>[]
  settings?: Record<string, unknown> | null
  verified?: Record<string, unknown> | null
  earned?: Record<string, unknown> | null
  page?: Record<string, unknown>[]
  /** D-Q77-5b: the head of the public page (none: the page is off or unknown); a page given has a head by default. */
  head?: Record<string, unknown> | null
  skills?: Record<string, unknown>[]
  settingsRefusal?: Record<string, unknown>
}

/** The server as the app sees it: a verified taker (or nobody), their certificates and the public templates. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let certificates = options.certificates ?? []
  let settings = options.settings ?? null
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        if (options.signedIn === false) return json(401, {})
        return json(200, { userId: USER, displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: settings ? [{ id: USER, version: 1, attributes: settings }] : [], offset: 0,
          limit: 1 })
      case '/api/queries/qb.app.achievements': {
        const held = (body?.params as { held?: boolean } | undefined)?.held
        const rows = held === false ? (options.near ?? NEAR) : (options.held ?? HELD)
        return json(200, { items: rows, offset: 0, limit: Number(body?.limit ?? 50) })
      }
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/processes/QB_MY_CERTIFICATIONS/latest':
        return json(200, { output: { certificates } })
      case '/api/processes/QB_CERTIFICATE_ISSUE/latest':
        certificates = certificates.map((c) => c.certificateId === body?.certificateId ? { ...c, runId: 'run1' } : c)
        return json(200, { output: { certificateId: body?.certificateId, verifyKey: KEY, runId: 'run1', issued: true } })
      case '/api/processes/QB_CERTIFICATE_SHARE_SET/latest':
        certificates = certificates.map((c) => c.certificateId === body?.certificateId
          ? { ...c, shared: body?.shared } : c)
        return json(200, { output: { certificateId: body?.certificateId, shared: body?.shared } })
      case '/api/documents/runs/run1/pdf':
        return new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="certificate.pdf"' } })
      case '/api/documents/runs':
        return json(200, [{ runId: 'run0' }])
      case '/api/documents/runs/run0/pdf':
        return new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } })
      case '/api/processes/QB_SETTINGS_SAVE/latest': {
        if (options.settingsRefusal) return json(422, options.settingsRefusal)
        const given = body as { publicHandle: string | null; publicPage: boolean | null }
        const handle = given.publicHandle === null ? (settings?.publicHandle ?? null)
          : given.publicHandle.trim().toLowerCase() || null
        settings = { ...(settings ?? {}), publicHandle: handle, publicPage: given.publicPage ?? settings?.publicPage
          ?? false }
        return json(200, { output: { soundOn: true, publicHandle: handle,
          publicPage: settings.publicPage } })
      }
      case '/api/public/queries/qb.public.certificate':
        return json(200, { items: options.verified === null ? [] : [options.verified ?? VERIFIED], offset: 0,
          limit: 1 })
      case '/api/public/queries/qb.public.certificate-earned':
        return json(200, { items: options.earned ? [options.earned] : [], offset: 0, limit: 1 })
      case '/api/public/queries/qb.public.taker-page':
        return json(200, { items: options.page ?? [], offset: 0, limit: 100 })
      case '/api/public/queries/qb.public.taker-profile': {
        const head = options.head === undefined
          ? (options.page?.length ? { handle: 'mei-q77', displayName: 'Mei', joinedAt: '2026-06-10T00:00:00Z', passed: 3 }
            : null)
          : options.head
        return json(200, { items: head ? [head] : [], offset: 0, limit: 1 })
      }
      case '/api/public/queries/qb.public.taker-skills':
        return json(200, { items: options.skills ?? [], offset: 0, limit: 100 })
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { processCalls }
}

const clicked: HTMLAnchorElement[] = []

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  configureClient({ entry: 'app' })
  clicked.length = 0
  // jsdom has neither object URLs nor navigation: the download is the anchor that was clicked.
  URL.createObjectURL = vi.fn(() => 'blob:certificate')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('certificates (Q77, F-S5b)', () => {
  it('reads the verify and public page paths, the language and the state', () => {
    expect(verifyKeyOf(`/verify/${KEY.toUpperCase()}`)).toBe(KEY)
    expect(verifyKeyOf('/verify/')).toBeNull()
    expect(verifyKeyOf('/verify/%E0%A4%A')).toBeNull()
    expect(takerHandleOf('/u/Mei-Q77')).toBe('mei-q77')
    expect(takerHandleOf('/u/a/b')).toBeNull()
    expect(certificateLanguage('zh-CN')).toBe('zh')
    expect(certificateLanguage('fr')).toBe('en')
    const now = Date.parse('2027-01-01T00:00:00Z')
    // A node's certificate has no end: valid until revoked or switched off.
    expect(stateOf(VERIFIED, now)).toBe('VALID')
    expect(stateOf(VERIFIED, Date.parse('2999-01-01T00:00:00Z'))).toBe('VALID')
    expect(stateOf({ ...VERIFIED, revokedAt: '2026-11-01T00:00:00Z' }, now)).toBe('REVOKED')
    expect(stateOf({ ...VERIFIED, shared: false }, now)).toBe('DISABLED')
    expect(stateOf({ ...VERIFIED, shared: false, revokedAt: '2026-11-01T00:00:00Z' }, now)).toBe('DISABLED')
    // Q77's certificates keep their end.
    expect(stateOf(VERIFIED_OLD, now)).toBe('VALID')
    expect(stateOf({ ...VERIFIED_OLD, validUntil: '2026-12-31T00:00:00Z' }, now)).toBe('EXPIRED')
  })

  it('⑲: 公开成就, a line, 快得到的, then 得到了 N 个 · 新得的在前, in this order', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    server({ settings: { publicHandle: 'zhangsan', publicPage: true } })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    const page = await screen.findByTestId('certificates')
    await screen.findByTestId('achievements-held-title')
    // Board ⑦e (v289): the one top bar, 「成就」 in the middle with no icon, nothing at the right.
    const bar = screen.getByTestId('area-header')
    expect(within(bar).getByRole('heading', { level: 1 })).toHaveTextContent(/^成就$/)
    expect(within(bar).getAllByRole('button')).toHaveLength(1)
    const parts = ['certificates-page', 'achievements-near', 'achievements-held-title']
      .map((id) => within(page).getByTestId(id))
    for (let i = 1; i < parts.length; i++) {
      expect(parts[i - 1].compareDocumentPosition(parts[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    const pub = screen.getByTestId('certificates-page')
    expect(pub).toHaveTextContent('公开成就')
    expect(pub).toHaveTextContent('别人能通过链接看到你的名字和成就，看不到分数和邮箱')
    expect(screen.getByTestId('certificates-page-on')).toBeChecked()
    // ⑲b: the row's switch is 52 × 30 (the platform's is smaller).
    expect(screen.getByTestId('certificates-page-on')).toHaveClass('h-[30px]', 'w-[52px]', 'data-[state=unchecked]:bg-(--qb-outline)')
    expect(screen.getByTestId('certificates-page-url')).toHaveTextContent(/^[^/]+\/u\/zhangsan$/)
    expect(screen.getByTestId('certificates-page-copy')).toHaveTextContent('复制')
    expect(screen.getByTestId('certificates-handle-edit')).toHaveTextContent('改地址')
    // No loose text link to the page (Q123b: "打开我的页面" removed).
    expect(screen.queryByTestId('certificates-page-link')).toBeNull()

    const near = screen.getByTestId('achievements-near')
    expect(near).toHaveTextContent('快得到的')
    const [row] = within(near).getAllByTestId('achievement-near')
    expect(row).toHaveTextContent('茶园半熟人')
    expect(within(row).getByTestId('achievement-near-count')).toHaveTextContent('5 / 10')
    expect(row).toHaveTextContent('云岭茶舍（样板） · 点亮「茶山」的「茶园」')
    expect(row).toHaveAttribute('href', '/maps/t1')

    expect(screen.getByTestId('achievements-held-title')).toHaveTextContent('得到了 2 个 · 新得的在前')
    const [first, second] = screen.getAllByTestId('achievement-held')
    expect(first).toHaveTextContent('古树茶寻访者')
    expect(first).toHaveTextContent('点亮「茶山」的「古茶树」')
    expect(first).toHaveTextContent('云岭茶舍（样板） · 12月2日')
    expect(first).toHaveAttribute('href', '/account/certificates/c1')
    // The certificate not written yet: the row leads nowhere; another year's day has its year.
    expect(second.tagName).not.toBe('A')
    expect(second).toHaveTextContent('2025年11月8日')
    // The certificates' old controls are gone (Q123b decision 2).
    for (const gone of ['certificate-download', 'certificate-copy', 'certificate-share']) {
      expect(screen.queryByTestId(gone)).toBeNull()
    }
    await expectAccessible()
    await changeLanguage('en')
  })

  it('shows the platform\'s achievement as issued by the brand in the language, not its one name (P6, ㊸b ㊸c)', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    const platform = { ...HELD[0], key: 'p1', achievementId: null, issuerId: null, issuerName: BRAND.name,
      issuerHandle: null, name: '{"zh":"好好学习吧学者","en":"Scholar"}', certificateId: 'c9' }
    server({ settings: { publicHandle: 'zhangsan', publicPage: true }, held: [platform] })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    const [row] = await screen.findAllByTestId('achievement-held')
    expect(row).toHaveTextContent(`${BRAND.names.zh} · 12月2日`)
    expect(row).not.toHaveTextContent(`${BRAND.name} ·`)
    await changeLanguage('en')
  })

  it('says what an achievement by the answer record is for, never an empty 「」の「」 (P23)', async () => {
    await changeLanguage('ja')
    session.store('access', 'refresh')
    const record = { ...HELD[0], key: 'r1', source: 'RECORD', litTreeId: null, litTreeName: null, litNodeId: null,
      litNodeName: null, litPublicationName: null, recordRule: '{"finished":1}', name: '{"ja":"常連"}',
      description: '{"ja":"一度回答した"}' }
    server({ settings: { publicHandle: 'zhangsan', publicPage: true }, held: [record] })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    const [row] = await screen.findAllByTestId('achievement-held')
    expect(row).toHaveTextContent('常連')
    expect(row).toHaveTextContent('一度回答した')
    expect(row).not.toHaveTextContent('「」')
    await changeLanguage('en')
  })

  it('⑲e: public achievements off: the switch off, 关着：只有你看得到, no address box; nothing close, no 快得到的', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    server({ near: [], settings: { publicHandle: 'zhangsan', publicPage: false } })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    await screen.findByTestId('achievements-held-title')
    expect(screen.queryByTestId('achievements-near')).toBeNull()
    expect(screen.getByTestId('certificates-page-on')).not.toBeChecked()
    expect(screen.queryByTestId('certificates-page-address')).toBeNull()
    expect(screen.getByTestId('certificates-page-hint')).toHaveTextContent(
      '关着：只有你看得到。打开后，别人能通过链接看到你的名字和成就，看不到分数和邮箱')
    // The rows still lead to ⑲c.
    expect(screen.getAllByTestId('achievement-held')[0]).toHaveAttribute('href', '/account/certificates/c1')
    await expectAccessible()
    await changeLanguage('en')
  })

  it('⑲b: none held: 还没有成就, the sentence and 去首页找知识问答', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    server({ held: [], near: [] })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    const empty = await screen.findByTestId('achievements-empty')
    expect(empty).toHaveTextContent('还没有成就')
    expect(empty).toHaveTextContent('在知识问答中合格、点亮技能点，就会得到成就。')
    expect(within(empty).getByTestId('achievements-empty-action')).toHaveTextContent('去首页找知识问答')
    expect(within(empty).getByTestId('achievements-empty-action')).toHaveAttribute('href', '/')
    expect(screen.queryByTestId('achievements-held-title')).toBeNull()
    await expectAccessible()
    await changeLanguage('en')
  })

  it('turning it on without an address asks for one first, and saves both', async () => {
    session.store('access', 'refresh')
    const { processCalls } = server({ held: [], near: [] })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    await userEvent.click(await screen.findByTestId('certificates-page-on'))
    expect(await screen.findByTestId('certificates-handle-sheet')).toBeInTheDocument()
    expect(processCalls('QB_SETTINGS_SAVE')).toEqual([])
    // A shape the rules refuse cannot be saved and is not said to be usable.
    await userEvent.type(screen.getByTestId('certificates-handle'), 'Mei')
    expect(screen.queryByTestId('certificates-handle-ok')).toBeNull()
    expect(screen.getByTestId('certificates-handle-save')).toBeDisabled()
    expect(screen.getByTestId('certificates-handle-save')).toHaveClass('bg-foreground', 'text-background')
    await userEvent.clear(screen.getByTestId('certificates-handle'))
    await userEvent.type(screen.getByTestId('certificates-handle'), 'mei-q77')
    expect(screen.getByTestId('certificates-handle-ok')).toHaveTextContent('Available')
    await userEvent.click(screen.getByTestId('certificates-handle-save'))
    await waitFor(() => expect(processCalls('QB_SETTINGS_SAVE')).toContainEqual({ soundOn: null,
      publicHandle: 'mei-q77', publicPage: true }))
    await waitFor(() => expect(screen.getByTestId('certificates-page-on')).toBeChecked())
    expect(await screen.findByTestId('certificates-page-url')).toHaveTextContent(/\/u\/mei-q77$/)
  })

  it('copies the address, and changes it in the sheet', async () => {
    session.store('access', 'refresh')
    const { processCalls } = server({ settings: { publicHandle: 'zhangsan', publicPage: true } })
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    await userEvent.click(await screen.findByTestId('certificates-page-copy'))
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^https?:\/\/.+\/u\/zhangsan$/))
    await userEvent.click(screen.getByTestId('certificates-handle-edit'))
    const input = await screen.findByTestId('certificates-handle')
    expect(input).toHaveValue('zhangsan')
    await userEvent.clear(input)
    await userEvent.type(input, 'zhang-san')
    await userEvent.click(screen.getByTestId('certificates-handle-save'))
    await waitFor(() => expect(processCalls('QB_SETTINGS_SAVE')).toContainEqual({ soundOn: null,
      publicHandle: 'zhang-san', publicPage: null }))
    await waitFor(() => expect(screen.getByTestId('certificates-page-url')).toHaveTextContent(/\/u\/zhang-san$/))
    await expectAccessible()
  })

  it('shows the server\'s reason when an address is refused', async () => {
    session.store('access', 'refresh')
    server({ held: [], near: [], settings: { publicHandle: 'zhangsan', publicPage: true },
      settingsRefusal: { status: 422, title: 'Unprocessable', detail: 'Rejected',
        violations: [{ field: 'publicHandle', code: 'QB_PUBLIC_HANDLE_TAKEN',
          message: 'This public name is taken. Please choose another.' }] } })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    await userEvent.click(await screen.findByTestId('certificates-handle-edit'))
    await userEvent.type(await screen.findByTestId('certificates-handle'), 'x')
    await userEvent.click(screen.getByTestId('certificates-handle-save'))
    expect(await screen.findByText(/public name is taken/)).toBeInTheDocument()
  })

  it('⑲d: 改公开地址 rises from below with its texts, 可以用 and the rules, and no ×', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    server({ settings: { publicHandle: 'zhangsan', publicPage: true } })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    await userEvent.click(await screen.findByTestId('certificates-handle-edit'))
    const sheet = await screen.findByTestId('certificates-handle-sheet')
    expect(sheet).toHaveTextContent('改公开地址')
    expect(sheet).toHaveTextContent('别人用这个地址打开你的公开成就。')
    expect(sheet).toHaveTextContent('地址')
    expect(sheet).toHaveTextContent(/\/u\//)
    await userEvent.clear(within(sheet).getByTestId('certificates-handle'))
    await userEvent.type(within(sheet).getByTestId('certificates-handle'), 'zhang-san')
    expect(within(sheet).getByTestId('certificates-handle-ok')).toHaveTextContent('可以用')
    expect(sheet).toHaveTextContent('3 到 30 个小写字母、数字或连字符。改了以后旧地址立即失效，以前发出去的链接会打不开。')
    expect(within(sheet).getByTestId('certificates-handle-save')).toHaveTextContent('保存')
    expect(within(sheet).queryByRole('button', { name: /close|关闭/i })).toBeNull()
    await changeLanguage('en')
  })

  it('⑲c: an achievement by the answer record says its rule (BadgePublic\'s wording), never 点亮「」的「」', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    const record = { ...HELD[0], source: 'RECORD', litTreeId: null, litTreeName: null, litNodeId: null,
      litNodeName: null, litPublicationName: null, recordRule: '{"finished":3,"passed":2}' }
    server({ certificates: [CERTIFICATE], held: [record] })
    window.history.replaceState(null, '', '/account/certificates/c1')
    render(<App />)
    const how = await screen.findByTestId('certificate-detail-how')
    expect(how).toHaveTextContent('怎么得到的')
    expect(screen.getByTestId('certificate-detail-rule')).toHaveTextContent(/^答题记录：在云岭茶舍（样板）答完 3 次，合格 2 次$/)
    expect(how).not.toHaveTextContent('「」')
    // No map was lit: the row leads nowhere (no link to an empty map).
    expect(how.tagName).not.toBe('A')
    await changeLanguage('en')
  })

  it('⑲c: the official Sponsor\'s 「初次合格」 counts any Sponsor\'s quizzes after becoming a Learner, and says so', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    const record = { ...HELD[0], issuerName: '好好学习吧平台官方', issuerHandle: 'official', source: 'RECORD',
      litTreeId: null, litTreeName: null, litNodeId: null, litNodeName: null, litPublicationName: null,
      name: '{"zh":"初次合格"}', recordRule: '{"passed":1,"allPublishers":true,"sinceScholar":true}' }
    server({ certificates: [CERTIFICATE], held: [record] })
    window.history.replaceState(null, '', '/account/certificates/c1')
    render(<App />)
    expect(await screen.findByTestId('certificate-detail-rule'))
      .toHaveTextContent(/^答题记录：在任何发起方合格 1 次（成为学者之后）$/)
    await changeLanguage('en')
  })

  it('⑲c: the medal, the issuer, how it was earned, then the certificate: PDF, the check link on, copy and share',
    async () => {
      await changeLanguage('zh')
      session.store('access', 'refresh')
      const { processCalls } = server({ certificates: [CERTIFICATE] })
      const writeText = vi.fn(async () => undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
      window.history.replaceState(null, '', '/account/certificates/c1')
      render(<App />)
      const page = await screen.findByTestId('certificate-detail')
      expect(screen.getByTestId('certificate-detail-name')).toHaveTextContent('古树茶寻访者')
      expect(screen.getByTestId('certificate-detail-when')).toHaveTextContent('12月2日得到')
      const issuer = screen.getByTestId('certificate-detail-issuer')
      expect(issuer).toHaveTextContent('云岭茶舍（样板）')
      expect(issuer).toHaveTextContent('颁发这个成就')
      expect(issuer).toHaveAttribute('href', '/s/yunling?tab=system')
      // v277 ⑲c: the issuer's round picture, its initial while it has none (the official Sponsor's the same way).
      expect(within(issuer).getByTestId('sponsor-initial')).toHaveTextContent('云')
      expect(within(issuer).getByTestId('sponsor-initial')).toHaveClass('rounded-full')
      expect(within(issuer).queryByTestId('brand-mark')).toBeNull()
      const how = screen.getByTestId('certificate-detail-how')
      expect(how).toHaveTextContent('怎么得到的')
      expect(how).toHaveTextContent('点亮「茶山」的「古茶树」')
      expect(how).toHaveTextContent('答「一片叶子背后的山」合格就点亮')
      expect(how).toHaveAttribute('href', '/maps/t1')
      expect(page).toHaveTextContent('证书')
      const pdf = screen.getByTestId('certificate-download')
      expect(pdf).toHaveTextContent('下载证书（PDF）')
      expect(pdf).toHaveTextContent('A4，写着你的名字、颁发方、日期和核实二维码')
      expect(screen.getByTestId('certificate-link')).toHaveTextContent('核实链接')
      expect(screen.getByTestId('certificate-link-hint')).toHaveTextContent('拿到链接的人能核实这张证书：成就、颁发方、你的名字和日期')
      expect(screen.getByTestId('certificate-share')).toBeChecked()
      expect(screen.getByTestId('certificate-share')).toHaveClass('h-[30px]', 'w-[52px]')
      expect(screen.getByTestId('certificate-link-box')).toHaveClass('rounded-[12px]')
      // The 证书号 line at the page's foot, as the board draws it.
      expect(screen.getByTestId('certificate-detail-footer')).toHaveClass('mt-auto')
      expect(screen.getByTestId('certificate-copy')).toHaveClass('dark:bg-transparent', 'border-(--qb-outline)')
      expect(screen.getByTestId('certificate-detail')).toHaveClass('flex-1')
      expect(screen.getByTestId('certificate-link-url')).toHaveTextContent(new RegExp(`/verify/${KEY}$`))
      expect(screen.getByTestId('certificate-copy')).toHaveTextContent('复制')
      expect(screen.getByTestId('certificate-share-link')).toHaveTextContent('分享')
      expect(screen.getByTestId('certificate-detail-footer')).toHaveTextContent(
        new RegExp(`^证书号 ${KEY} · 由.+记录。PDF 上的二维码打开的就是这个核实链接。$`))
      // In the board's order; no row with ← (the gesture goes back).
      const order = ['certificate-detail-name', 'certificate-detail-issuer', 'certificate-detail-how',
        'certificate-download', 'certificate-link', 'certificate-detail-footer'].map((id) => screen.getByTestId(id))
      for (let i = 1; i < order.length; i++) {
        expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
      expect(screen.queryByTestId('header-back')).toBeNull()

      await userEvent.click(screen.getByTestId('certificate-copy'))
      expect(writeText).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^https?://.+/verify/${KEY}$`)))
      // No system share sheet: sharing copies the link.
      await userEvent.click(screen.getByTestId('certificate-share-link'))
      expect(writeText).toHaveBeenCalledTimes(2)
      // The PDF is issued by the first download, then handed over as issued.
      await userEvent.click(pdf)
      await waitFor(() => expect(clicked).toHaveLength(1))
      expect(processCalls('QB_CERTIFICATE_ISSUE')).toEqual([{ certificateId: 'c1', language: 'zh' }])
      await expectAccessible()
      await changeLanguage('en')
    })

  it('⑲c with the check link off: 关着 and the link box folded; turning it on saves it', async () => {
    await changeLanguage('zh')
    session.store('access', 'refresh')
    const { processCalls } = server({ certificates: [{ ...CERTIFICATE, shared: false }] })
    window.history.replaceState(null, '', '/account/certificates/c1')
    render(<App />)
    await screen.findByTestId('certificate-detail')
    expect(screen.getByTestId('certificate-share')).not.toBeChecked()
    expect(screen.getByTestId('certificate-link-hint')).toHaveTextContent(
      '关着：打开链接只看到「链接已关闭」，PDF 上的二维码也一样')
    expect(screen.queryByTestId('certificate-link-box')).toBeNull()
    await userEvent.click(screen.getByTestId('certificate-share'))
    await waitFor(() => expect(processCalls('QB_CERTIFICATE_SHARE_SET')).toEqual([{ certificateId: 'c1', shared: true }]))
    expect(await screen.findByTestId('certificate-link-box')).toBeInTheDocument()
    await expectAccessible()
    await changeLanguage('en')
  })

  it('⑲c for a certificate that is not the caller\'s says so', async () => {
    session.store('access', 'refresh')
    server({ certificates: [CERTIFICATE] })
    window.history.replaceState(null, '', '/account/certificates/other')
    render(<App />)
    expect(await screen.findByTestId('certificate-detail-missing')).toHaveTextContent('This achievement is not among yours.')
  })

  it('verifies a certificate for anybody: valid (⑮d), revoked, switched off, or none', async () => {
    server({ signedIn: false })
    window.history.replaceState(null, '', `/verify/${KEY}`)
    render(<App />)
    // T1 ⑮d: a valid node's certificate is the achievement's page, with no validity (A2-12).
    const page = await screen.findByTestId('badge-page')
    expect(within(page).getByTestId('badge-name')).toHaveTextContent('Coffee basics')
    expect(within(page).getByTestId('badge-holder')).toHaveTextContent('Mei · earned')
    expect(within(page).getByTestId('badge-issuer')).toHaveTextContent('Beans Platform')
    expect(within(page).queryByText(/valid until|expires/i)).toBeNull()
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    await expectAccessible()
    cleanup()
    vi.restoreAllMocks()

    server({ signedIn: false, verified: { ...VERIFIED, revokedAt: '2026-11-01T00:00:00Z' } })
    render(<App />)
    expect(await screen.findByTestId('verify-state')).toHaveTextContent('Revoked')
    // ㊻b: the 32-character number small enough for one line at 390 (at 13px its last character wrapped alone).
    expect(screen.getByTestId('verify-number')).toHaveClass('font-mono', 'text-[12px]')
    cleanup()
    vi.restoreAllMocks()

    // Switched off by the holder: the state and nothing of the certificate.
    server({ signedIn: false, verified: { source: 'NODE', shared: false, certification: null, certificationVersion: null,
      certificationNames: null, certificateNames: null, issuerName: null, holderName: null, heldFrom: null,
      validUntil: null, issuedAt: null, revokedAt: null } })
    render(<App />)
    expect(await screen.findByTestId('verify-state')).toHaveTextContent('Link closed')
    expect(screen.getByTestId('verify-disabled')).toBeInTheDocument()
    expect(screen.queryByTestId('verify-holder')).toBeNull()
    expect(screen.getByTestId('verify-certification')).toHaveTextContent('This certificate cannot be seen')
    // P14 (㊻c): the board's mark, a diagonal chain link struck through, grey on grey.
    expect(screen.getByTestId('verify-link-off').closest('span')).toHaveClass('bg-muted', 'text-muted-foreground')
    await expectAccessible()
    cleanup()
    vi.restoreAllMocks()

    server({ signedIn: false, verified: null })
    render(<App />)
    expect(await screen.findByText('No such certificate')).toBeInTheDocument()
  })

  it('verifies a Q77 certificate with its holding', async () => {
    server({ signedIn: false, verified: { ...VERIFIED_OLD } })
    window.history.replaceState(null, '', `/verify/${KEY}`)
    render(<App />)
    const page = await screen.findByTestId('verify-page')
    expect(within(page).getByTestId('verify-certification')).toHaveTextContent('Sponsor Certification')
    expect(within(page).getByTestId('verify-held')).toHaveTextContent('–')
    expect(within(page).queryByTestId('verify-lit')).toBeNull()
  })

  it('shows a public page\'s certificates, each leading to its verify page', async () => {
    server({ signedIn: false, page: [
      { handle: 'mei-q77', source: 'NODE', certification: null, certificationNames: null,
        certificateNames: '{"en":"Coffee basics"}', issuerName: 'Beans Platform', holderName: 'Mei',
        heldFrom: VERIFIED.heldFrom, validUntil: null, verifyKey: KEY },
      { handle: 'mei-q77', source: 'CERTIFICATION', certification: 'SPONSOR_APPLY', certificationNames: null,
        certificateNames: null, issuerName: null, holderName: 'Mei', heldFrom: '2026-10-01T00:00:00Z',
        validUntil: '2099-10-01T00:00:00Z', verifyKey: 'd'.repeat(32) },
      { handle: 'mei-q77', source: 'CERTIFICATION', certification: 'REFERRER', certificationNames: null,
        certificateNames: null, issuerName: null, holderName: 'Mei', heldFrom: '2020-01-01T00:00:00Z',
        validUntil: '2021-01-01T00:00:00Z', verifyKey: 'f'.repeat(32) }] })
    window.history.replaceState(null, '', '/u/mei-q77')
    render(<App />)
    const page = await screen.findByTestId('taker-page')
    expect(within(page).getByTestId('taker-page-name')).toHaveTextContent('Mei')
    // The achievements' grid: each to its verify page, by its name.
    const node = within(page).getByTestId(`taker-page-${KEY}`)
    expect(node).toHaveAttribute('href', `/verify/${KEY}`)
    expect(node).toHaveTextContent('Coffee basics')
    expect(within(page).getByTestId('taker-page-SPONSOR_APPLY')).toBeInTheDocument()
    // Q77's, expired: left out.
    expect(within(page).queryByTestId('taker-page-REFERRER')).toBeNull()
    // ⑮b2 (v265): no loose "go to the app" link; the bar of ⑮b, "我也来挑战" to signing in and back here, and the
    // help and the texts as rows above it.
    expect(screen.queryByTestId('certificates-home')).toBeNull()
    const bar = screen.getByTestId('taker-join')
    expect(bar).toHaveTextContent('Answer quizzes, earn Kudos and prizes')
    expect(within(bar).getByTestId('taker-join-button')).toHaveAttribute('href', '/login?next=%2Fu%2Fmei-q77')
    expect(screen.getByTestId('footer-rows')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveClass('has-[[data-slot=join-bar]]:pb-28')
    await expectAccessible()
    cleanup()
    vi.restoreAllMocks()

    server({ signedIn: false, page: [], head: null })
    render(<App />)
    expect(await screen.findByText('This page is not available')).toBeInTheDocument()
  })
})


describe('a taker\'s public page as the boards ⑮b ⑮b2 draw it (D-Q77-5b, v232, v265)', () => {
  const TREE = (i: number, lit: number, all: number, owner = 'SPONSOR') => ({ treeId: `t${i}`, ownerKind: owner,
    name: JSON.stringify({ zh: `树${i}`, en: `Tree ${i}` }), sponsorCompany: owner === 'SPONSOR' ? `发起方${i}` : null,
    nodes: all, litNodes: lit })
  const BADGE = (i: number) => ({ handle: 'mei-q77', source: 'NODE', certification: null, certificationNames: null,
    certificateNames: JSON.stringify({ zh: `成就${i}`, en: `Badge ${i}` }), issuerName: 'X', holderName: 'Mei',
    heldFrom: '2026-10-01T00:00:00Z', validUntil: null, verifyKey: `k${i}`.padEnd(32, '0') })

  beforeEach(async () => {
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/u/mei-q77')
  })
  afterEach(() => changeLanguage('en'))

  it('⑮b: the initial, the name and the month, three numbers, three skills then 还有, eight achievements then 还有', async () => {
    server({ signedIn: false, head: { handle: 'mei-q77', displayName: 'mei', joinedAt: '2026-06-10T00:00:00Z', passed: 24 },
      skills: [TREE(1, 18, 32), TREE(2, 4, 9, 'PLATFORM'), TREE(3, 2, 10), TREE(4, 1, 5)],
      page: Array.from({ length: 10 }, (_, i) => BADGE(i)) })
    render(<App />)
    const page = await screen.findByTestId('taker-page')
    expect(within(page).getByTestId('taker-page-initial')).toHaveTextContent('M')
    expect(within(page).getByTestId('taker-page-name')).toHaveTextContent('mei')
    expect(within(page).getByTestId('taker-page-joined')).toHaveTextContent('2026年6月加入')
    // Three numbers, not links: passes, points lit (18 + 4 + 2 + 1), achievements.
    const numbers = within(page).getByTestId('taker-page-numbers')
    expect([...numbers.querySelectorAll('dt')].map((dt) => `${dt.nextElementSibling?.textContent}${dt.textContent}`))
      .toEqual(['24合格', '25技能点亮', '10成就'])
    expect(numbers.querySelector('a')).toBeNull()
    // Skills: the line, three rows "树1 18/32" with who drew it (the platform's by the brand), then 还有 1 个技能.
    const skills = within(page).getByTestId('taker-page-skills')
    expect(skills).toHaveTextContent('点亮 25 个，在 4 个领域')
    expect(within(skills).getByTestId('taker-skill-t1')).toHaveTextContent('树1 18/32')
    expect(within(skills).getByTestId('taker-skill-t1')).toHaveTextContent('56%')
    expect(within(skills).getByTestId('taker-skill-t2')).toHaveTextContent('好好学习吧')
    expect(within(skills).queryByTestId('taker-skill-t4')).toBeNull()
    await userEvent.click(within(skills).getByTestId('taker-page-more-skills'))
    expect(within(skills).getByTestId('taker-skill-t4')).toHaveTextContent('树4 1/5')
    expect(within(skills).queryByTestId('taker-page-more-skills')).toBeNull()
    // Achievements: "10 个", eight in the grid, then 还有 2 个成就.
    const badges = within(page).getByTestId('taker-page-achievements')
    expect(badges).toHaveTextContent('10 个')
    expect(badges.querySelectorAll('li')).toHaveLength(8)
    expect(within(badges).getByTestId('taker-page-more-achievements')).toHaveTextContent('还有 2 个成就')
    await userEvent.click(within(badges).getByTestId('taker-page-more-achievements'))
    expect(badges.querySelectorAll('li')).toHaveLength(10)
    // ⑮b2: signed out, the bar "我也来挑战"; the footer rows after the achievements.
    expect(screen.getByTestId('taker-join')).toBeInTheDocument()
    expect(screen.getByTestId('footer-rows')).toBeInTheDocument()
    await expectAccessible()
  })

  it('⑦c rule 4: another\'s page leaves out what is empty; all empty, only the name, the month and the bar', async () => {
    server({ signedIn: false, head: { handle: 'mei-q77', displayName: '林小雨', joinedAt: '2026-06-10T00:00:00Z', passed: 0 },
      skills: [], page: [] })
    render(<App />)
    const page = await screen.findByTestId('taker-page')
    expect(within(page).getByTestId('taker-page-name')).toHaveTextContent('林小雨')
    expect(within(page).getByTestId('taker-page-initial')).toHaveTextContent('林')
    expect(within(page).queryByTestId('taker-page-numbers')).toBeNull()
    expect(within(page).queryByTestId('taker-page-skills')).toBeNull()
    expect(within(page).queryByTestId('taker-page-achievements')).toBeNull()
    expect(screen.getByTestId('taker-join')).toBeInTheDocument()
  })

  it('signed in, no bar', async () => {
    server({ signedIn: true, head: { handle: 'mei-q77', displayName: 'Mei', joinedAt: '2026-06-10T00:00:00Z', passed: 1 },
      skills: [], page: [] })
    session.store('access', 'refresh')
    render(<App />)
    await screen.findByTestId('taker-page')
    expect(screen.queryByTestId('taker-join')).toBeNull()
  })
})

describe('the certificate check as the boards ㊻ ㊻b ㊻c ㊻d draw it (Q122c, prototype v204)', () => {
  const TEA: VerifiedCertificate = { ...VERIFIED, certificateNames: { zh: '古树茶寻访者', en: 'Old tea tree finder' },
    issuerName: '云岭茶舍（样板）', holderName: '林小雨', heldFrom: '2026-11-28T03:00:00Z' }
  const TEA_KEY = 'qb-7f3k-9x2m-p4td'

  beforeEach(async () => {
    await changeLanguage('zh')
    window.history.replaceState(null, '', `/verify/${TEA_KEY}`)
  })
  afterEach(() => changeLanguage('en'))

  /** The details as label → value, in their order. */
  function details() {
    const list = screen.getByTestId('verify-details')
    return [...list.querySelectorAll('dt')].map((dt) => `${dt.textContent}｜${dt.nextElementSibling?.textContent}`)
  }

  it('㊻ valid (Q77\'s certification): the brand, the title, the name with 有效, the rows in order and the note, no bar or links', async () => {
    server({ signedIn: false, verified: { ...TEA, source: 'CERTIFICATION', certification: 'SPONSOR_APPLY',
      certificationVersion: 1, certificateNames: null, issuerName: null, validUntil: '2099-11-28T03:00:00Z' } })
    render(<App />)
    const page = await screen.findByTestId('verify-page')
    expect(screen.getByTestId('verify-brand')).toHaveTextContent('好好学习吧')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('证书核实')
    expect(screen.getByTestId('verify-state')).toHaveTextContent('有效')
    expect(details()).toEqual(['持有人｜林小雨', '有效期｜2026年11月28日 – 2099年11月28日', `证书号｜${TEA_KEY}`])
    expect(screen.getByTestId('verify-hint')).toHaveTextContent('这一页是好好学习吧对这张证书的记录。名字是颁发时证书上的名字。')
    expect(screen.queryByTestId('public-header')).toBeNull()
    expect(screen.queryByTestId('public-back')).toBeNull()
    expect(screen.queryByTestId('footer-rows')).toBeNull()
    expect(screen.queryByTestId('spinner')).toBeNull()
    await expectAccessible()
  })

  it('㊻ signed in looks the same: no bar and no way back but the gesture', async () => {
    session.store('access', 'refresh')
    server({ verified: { ...TEA, revokedAt: '2026-12-01T03:00:00Z' } })
    render(<App />)
    await screen.findByTestId('verify-page')
    expect(screen.queryByTestId('public-back')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull()
  })

  it('㊻b revoked: 已撤销 and the day it was revoked before the number', async () => {
    server({ signedIn: false, verified: { ...TEA, revokedAt: '2026-12-01T03:00:00Z' } })
    render(<App />)
    expect(await screen.findByTestId('verify-state')).toHaveTextContent('已撤销')
    expect(details()).toEqual(['颁发方｜云岭茶舍（样板）', '持有人｜林小雨', '点亮｜2026年11月28日',
      '撤销｜2026年12月1日', `证书号｜${TEA_KEY}`])
  })

  it('㊻b expired (a certificate with an end): 已过期 grey, and 有效期 in place of 点亮', async () => {
    server({ signedIn: false, verified: { ...TEA, validUntil: '2026-11-30T03:00:00Z' } })
    render(<App />)
    expect(await screen.findByTestId('verify-state')).toHaveTextContent('已过期')
    expect(details()).toEqual(['颁发方｜云岭茶舍（样板）', '持有人｜林小雨', '有效期｜2026年11月28日 – 2026年11月30日',
      `证书号｜${TEA_KEY}`])
  })

  it('㊻c switched off: 看不到这张证书, 链接已关闭 and the sentence, nothing else', async () => {
    server({ signedIn: false, verified: { ...TEA, shared: false, holderName: null, issuerName: null } })
    render(<App />)
    expect(await screen.findByTestId('verify-certification')).toHaveTextContent('看不到这张证书')
    expect(screen.getByTestId('verify-state')).toHaveTextContent('链接已关闭')
    expect(screen.getByTestId('verify-disabled'))
      .toHaveTextContent('持有人关掉了这个链接，所以这里不显示证书的任何内容。需要的话，请持有人重新打开。')
    expect(screen.queryByTestId('verify-details')).toBeNull()
    expect(screen.queryByTestId('verify-hint')).toBeNull()
  })

  it('㊻d none: 没有这张证书, the sentence and the way to the app', async () => {
    server({ signedIn: false, verified: null })
    render(<App />)
    const none = await screen.findByTestId('verify-not-found')
    expect(within(none).getByRole('heading', { level: 1 })).toHaveTextContent('没有这张证书')
    expect(none).toHaveTextContent('请核对证书号，或者向持有人要核实链接。')
    expect(screen.getByTestId('verify-home')).toHaveTextContent('去好好学习吧看看')
    expect(screen.getByTestId('verify-home')).toHaveAttribute('href', '/')
  })
})


describe('an achievement\'s public page as the boards BadgePublic and BadgePublicIn draw it (T1 ⑮d)', () => {
  const TEA: VerifiedCertificate = { ...VERIFIED, certificateNames: { zh: '古树茶寻访者', en: 'Old tea tree finder' },
    issuerName: '云岭茶舍（样板）', holderName: '账号 B', heldFrom: '2026-12-02T03:00:00Z' }
  const EARNED = { source: 'NODE', issuerLogo: null, issuerHandle: 'yunling', treeName: '{"zh":"茶山","en":"Tea hill"}',
    nodeName: '{"zh":"古茶树","en":"Old tea trees"}', recordRule: null, publicationId: 'p1',
    publicationName: '一片叶子背后的山', cover: null }

  beforeEach(async () => {
    await changeLanguage('zh')
    window.history.replaceState(null, '', `/verify/${KEY}`)
  })
  afterEach(() => changeLanguage('en'))

  it('signed out: the badge, the holder, the issuer, how it is earned, the record and 我也来挑战', async () => {
    server({ signedIn: false, verified: { ...TEA }, earned: EARNED })
    render(<App />)
    const page = await screen.findByTestId('badge-page')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('古树茶寻访者')
    expect(screen.getByTestId('badge-holder')).toHaveTextContent('账号 B · 2026年12月2日得到')
    // The name issued on the certificate (the template's frozen holderName), shown with its initial only, never a photo.
    expect(screen.getByTestId('badge-holder-initial')).toHaveTextContent('账')
    expect(within(screen.getByTestId('badge-holder-line')).queryByRole('img')).toBeNull()
    expect(screen.getByTestId('badge-holder-line').querySelector('img')).toBeNull()
    expect(await screen.findByTestId('badge-how-node')).toHaveTextContent('点亮「茶山」的「古茶树」')
    const issuer = screen.getByTestId('badge-issuer')
    expect(issuer).toHaveTextContent('云岭茶舍（样板）颁发这个成就')
    expect(issuer).toHaveAttribute('href', '/s/yunling?tab=system')
    expect(screen.getByTestId('badge-how-quiz')).toHaveTextContent('古茶树：答「一片叶子背后的山」合格就点亮')
    expect(within(screen.getByTestId('badge-how')).getByRole('heading', { level: 2 })).toHaveTextContent('怎么得到的')
    expect(screen.getByTestId('badge-record')).toHaveTextContent('由好好学习吧记录这个页面的地址就是凭证')
    expect(screen.getByTestId('badge-record')).not.toHaveTextContent('编号')
    const bar = screen.getByTestId('badge-join')
    expect(bar).toHaveTextContent('你也能得到这个成就答「一片叶子背后的山」合格我也来挑战')
    expect(screen.getByTestId('badge-join-button')).toHaveAttribute('href', `/login?next=${encodeURIComponent('/p/p1')}`)
    expect(screen.queryByTestId('badge-challenge')).toBeNull()
    expect(screen.queryByTestId('public-back')).toBeNull()
    await expectAccessible()
  })

  it('signed in: the quiz lighting it, 合格就能得到这个成就 and 挑战 to it', async () => {
    session.store('access', 'refresh')
    server({ verified: { ...TEA }, earned: EARNED })
    render(<App />)
    const bar = await screen.findByTestId('badge-challenge')
    expect(bar).toHaveTextContent('一片叶子背后的山合格就能得到这个成就挑战')
    // ⑮d: the quiz's cover in the bar has the board's 8 px corners.
    expect(bar.querySelector('span[aria-hidden]')).toHaveClass('rounded-[8px]')
    expect(screen.getByTestId('badge-challenge-button')).toHaveAttribute('href', '/p/p1')
    expect(screen.queryByTestId('badge-join')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull()
    await expectAccessible()
  })

  it('one got from any Sponsor\'s answers says so, not 「在<issuer>」 (the official Sponsor\'s 初次合格)', async () => {
    server({ signedIn: false, verified: { ...TEA, source: 'RECORD' }, earned: { ...EARNED, source: 'RECORD',
      treeName: null, nodeName: null, recordRule: '{"passed": 1, "allPublishers": true, "sinceScholar": true}',
      publicationId: null, publicationName: null } })
    render(<App />)
    expect(await screen.findByTestId('badge-how-rule')).toHaveTextContent(/^答题记录：在任何发起方合格 1 次（成为学者之后）$/)
  })

  it('one got from the answers says its rule; with no quiz to answer, signing in comes back here', async () => {
    server({ signedIn: false, verified: { ...TEA, source: 'RECORD' }, earned: { ...EARNED, source: 'RECORD',
      treeName: null, nodeName: null, recordRule: '{"finished": 3, "passed": 2}', publicationId: null,
      publicationName: null } })
    render(<App />)
    expect(await screen.findByTestId('badge-how-rule')).toHaveTextContent('答题记录：在云岭茶舍（样板）答完 3 次，合格 2 次')
    expect(screen.queryByTestId('badge-how-node')).toBeNull()
    expect(screen.getByTestId('badge-join')).toHaveTextContent('你也能得到这个成就我也来挑战')
    expect(screen.getByTestId('badge-join-button'))
      .toHaveAttribute('href', `/login?next=${encodeURIComponent(`/verify/${KEY}`)}`)
  })

  it('signed in with no quiz to answer: no bar; with no published page the issuer leads nowhere', async () => {
    session.store('access', 'refresh')
    server({ verified: { ...TEA }, earned: { ...EARNED, issuerHandle: null, publicationId: null, publicationName: null } })
    render(<App />)
    expect(await screen.findByTestId('badge-how-node')).toHaveTextContent('点亮「茶山」的「古茶树」')
    expect(screen.queryByTestId('badge-how-quiz')).toBeNull()
    expect(screen.queryByTestId('badge-challenge')).toBeNull()
    expect(screen.getByTestId('badge-issuer').tagName).toBe('DIV')
  })
})
