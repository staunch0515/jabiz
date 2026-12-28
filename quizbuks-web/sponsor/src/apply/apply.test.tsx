import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { applyStage } from './ApplyPage'
import { tipText } from '../test/infoTips'

/*
 * Q124, boards S5g S5a S5b S5c (Q119h's S5 before): the way to the gate quiz on the phone, then the application — the
 * narrow header, the four steps and the one now, the Sponsor terms, the company's details under the operator, the
 * review with the frozen platform fee credit — and the states the boards leave to us (unverified, sent back, loading).
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface Given {
  sponsor?: Record<string, unknown> | null
  gate?: Record<string, unknown>
  /** The Sponsor terms accepted already (by version), with the time. */
  accepted?: { versionNo: number; acceptedAt: string } | null
  /** The frozen credit of the pass. */
  grant?: number
  draft?: Record<string, unknown> | null
  emailVerified?: boolean
  /** Hold the onboarding's answer (to see the placeholders). */
  hold?: boolean
}

function server(given: Given = {}) {
  const posted: { path: string; body: unknown }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    if (request.method === 'POST') posted.push({ path, body: await request.clone().json().catch(() => null) })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, { name: 'sponsor', selfRegistration: true, appPath: '/', sessionPersistence: 'tab' })
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: '陈静', email: 'chen@yunling-tea.jp', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.me'], emailVerified: given.emailVerified ?? true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        if (given.hold) return new Promise<Response>(() => {})
        return json(200, { items: given.sponsor ? [{ id: 's1', version: 1, attributes: given.sponsor }] : [] })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorApplicationDraft/query':
        return json(200, { items: given.draft ? [{ id: 'u2', version: 1, attributes: given.draft }] : [] })
      case '/api/queries/qb.sponsor.apply-gate':
        return json(200, { items: [{ ...PUSHED, ...given.gate }] })
      case '/api/queries/qb.sponsor.become-sponsor-grant':
        return json(200, { items: [{ grantAmount: given.grant ?? 3000 }] })
      case '/api/datasets/urn:jabiz:dataset:me:QbConsent/query':
        return json(200, { items: given.accepted ? [{ id: 'c1', version: 1, attributes: { kind: 'TERMS_SPONSOR',
          versionNumber: given.accepted.versionNo, acceptedAt: given.accepted.acceptedAt } }] : [] })
      case '/api/public/queries/qb.public.legal-version': {
        // The text of the version being accepted, by its number (a version that took effect seconds ago is not yet
        // "in effect" to the minute-rounded public reads): only the third has this text here.
        const version = new URL(request.url, window.location.origin).searchParams.get('p.versionNo')
        return json(200, { items: version !== '3' ? [] : [{ kind: 'TERMS_SPONSOR', versionNo: 3,
          title: { zh: '发起方条款' }, body: { zh: '第一条 发起方在平台上发布知识问答。' }, changeSummary: null,
          requiresConsent: true, effectiveAt: '2026-12-01T00:00:00Z', withdrawn: false }] })
      }
      case '/api/queries/qb.me.consents':
        // Accepted: nothing to accept; else the texts in effect (the third version of the Sponsor terms).
        return json(200, { items: given.accepted ? ACCEPTED : CONSENTS })
      case '/api/processes/QB_CONSENT_ACCEPT/latest':
        return json(200, { output: {} })
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods: 'PLATFORM', own: false }] })
      case '/api/processes/QB_SPONSOR_APPLICATION_DRAFT_SAVE/latest':
        return json(200, { output: { savedAt: '2026-12-02T05:00:00Z' } })
      default:
        return json(404, {})
    }
  })
  return { posted }
}

/** The texts in effect: the Sponsor terms' third version and the privacy policy. */
const CONSENTS = [
  { kind: 'TERMS_SPONSOR', versionId: 'v3', versionNo: 3, title: { zh: '发起方条款' }, changeSummary: null,
    requiresConsent: true, effectiveAt: '2026-10-01T00:00:00Z', toAccept: 3, accepted: null, mustAccept: true },
  { kind: 'PRIVACY', versionId: 'p1', versionNo: 1, title: { zh: '隐私政策' }, changeSummary: null,
    requiresConsent: true, effectiveAt: '2026-09-01T00:00:00Z', toAccept: 1, accepted: null, mustAccept: true },
]

/** Accepted (by an earlier visit or the step ② just done): nothing left to accept. */
const ACCEPTED = CONSENTS.map((row) => ({ ...row, accepted: row.toAccept, mustAccept: false }))

/** Passed by an operator's push code (decision 2). */
const PUSHED = { gated: true, open: true, passedAt: '2026-12-02T05:05:00Z', publicationId: 'pub-1', questions: 5,
  operatorName: '东京茶文化运营中心', operatorIntro: { zh: '在东京帮茶店和咖啡店做知识问答。' },
  operatorContactName: '佐藤', operatorContactEmail: 'support@tokyo-tea.example', operatorPlatform: false,
  operatorReason: 'PUSH' }
const PLATFORM = { operatorName: '好好学习吧 平台运营', operatorIntro: { zh: '平台自己的运营团队。' }, operatorContactName: null,
  operatorContactEmail: 'support@quizbuks.example', operatorPlatform: true, operatorReason: 'PLATFORM' }
const AGREED = { versionNo: 3, acceptedAt: '2026-12-02T05:12:00Z' }

const ZH_COMPANY = { contactName: '陈静', company: '云岭茶舍', intro: '我们在云南临沧的山上和茶农一起做茶。',
  avatar: null, revision: 1 }

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  configureClient({ entry: 'sponsor' })
  session.clear()
  session.store('access', 'refresh')
  window.history.replaceState(null, '', '/apply')
  await act(() => changeLanguage('zh'))
})
afterEach(async () => {
  vi.restoreAllMocks()
  document.documentElement.classList.remove('dark')
  await changeLanguage('en')
})

describe('not passed yet (board S5g)', () => {
  it('draws the way there: the three steps, the platform\'s QR code, the note on codes and signing in again', async () => {
    server({ gate: { gated: true, open: false, passedAt: null, operatorName: null, operatorReason: null } })
    const { container } = render(<App />)
    expect(await screen.findByTestId('sponsor-gate')).toBeInTheDocument()
    // The column's sentence is the page's title; the card's is 「用手机扫这个码」.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('成为发起方，先在手机上答一套题')
    expect(screen.getByRole('heading', { name: '用手机扫这个码' })).toBeInTheDocument()
    expect(screen.getByTestId('sponsor-gate-body')).toHaveTextContent('答「成为发起方」的题。这套题由平台官方出，看一段视频、答 5 题。')
    const steps = within(screen.getByTestId('sponsor-gate-steps')).getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[1]).toHaveTextContent('看视频、答 5 题；第一次合格送平台费赠送额度，入驻通过后到账')
    const qr = await screen.findByTestId('sponsor-gate-qr')
    expect(qr).toHaveAttribute('alt', '二维码：平台运营的推荐页')
    expect(qr).toHaveAttribute('data-link', `${window.location.origin}/taker/become-sponsor`)
    expect(screen.getByTestId('sponsor-gate-caption')).toHaveTextContent('平台运营的推荐页 · 答合格后由平台运营负责你的账号')
    expect(tipText('sponsor-gate-code-note')).toContain('运营商在这里不能选，也不能以后再改。')
    expect(screen.getByTestId('sponsor-gate-sign-in')).toHaveTextContent('用答题的账号登录')
    expect(screen.queryByTestId('apply-form')).toBeNull()
    expect(container.textContent).not.toMatch(/顾客|您/)
    await expectAccessible(container)
  })

  it('is open before signing in at /become-sponsor', async () => {
    session.clear()
    window.history.replaceState(null, '', '/become-sponsor')
    server()
    render(<App />)
    expect(await screen.findByTestId('sponsor-gate')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('sponsor-gate-sign-in'))
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })
})

describe('the terms (board S5a)', () => {
  it('draws the four steps with ② now, the terms in full, and agrees only when ticked', async () => {
    const { posted } = server()
    const { container } = render(<App />)
    expect(await screen.findByTestId('apply-terms-step')).toBeInTheDocument()
    expect(within(screen.getByTestId('apply-header')).getByTestId('apply-chip')).toHaveTextContent('还在申请')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('申请成为发起方')
    expect(tipText('apply-lead')).toContain(
      '你在手机上答合格了「成为发起方」。先读一遍发起方条款，同意后填公司资料。')
    const steps = within(screen.getByTestId('apply-steps')).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      '✓ 完成① 在手机上答题「成为发起方」· 已合格',
      '现在② 同意发起方条款读完，自己勾选',
      '之后③ 公司资料填好就提交',
      '之后④ 运营商审核一般一个工作日',
    ])
    expect(steps[1]).toHaveAttribute('aria-current', 'step')
    expect(within(screen.getByTestId('apply-terms-step')).getByRole('heading', { level: 2 }))
      .toHaveTextContent('② 发起方条款（第 3 版）')
    expect(await screen.findByTestId('apply-terms-text')).toHaveTextContent('第一条 发起方在平台上发布知识问答。')
    expect(screen.getByTestId('apply-terms-block')).toHaveTextContent('我本人已阅读并同意发起方条款（第 3 版）和 隐私政策')
    expect(screen.getByTestId('apply-terms-note')).toHaveTextContent('同意的版本和时间会记在你的账号上。')
    expect(screen.getByTestId('apply-terms-next')).toHaveTextContent('同意，填公司资料')
    expect(screen.getByTestId('apply-terms-next')).toBeDisabled()
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('apply-terms'))
    await userEvent.click(screen.getByTestId('apply-terms-next'))
    await waitFor(() => expect(posted.find((p) => p.path === '/api/processes/QB_CONSENT_ACCEPT/latest')?.body)
      .toEqual({ items: [{ kind: 'TERMS_SPONSOR', versionNo: 3 }, { kind: 'PRIVACY', versionNo: 1 }] }))
  })
})

describe('the details (board S5b)', () => {
  it('draws ③ now under the operator that reviews, with the terms agreed in a grey row', async () => {
    server({ accepted: AGREED, draft: { contactName: '陈静', company: '云岭茶舍', language: 'zh' } })
    const { container } = render(<App />)
    const form = await screen.findByTestId('apply-form')
    const steps = within(screen.getByTestId('apply-steps')).getAllByRole('listitem')
    expect(steps.map((step) => step.getAttribute('data-mark'))).toEqual(['done', 'done', 'now', 'next'])
    expect(screen.getByTestId('apply-step-terms-sub')).toHaveTextContent(/^12月2日同意$/)
    expect(within(form).getByRole('heading', { level: 2 })).toHaveTextContent('③ 公司资料')
    expect(screen.getByTestId('apply-operator-name')).toHaveTextContent('东京茶文化运营中心')
    expect(screen.getByTestId('apply-operator-mark')).toHaveTextContent('东')
    expect(screen.getByTestId('apply-operator-intro')).toHaveTextContent('在东京帮茶店和咖啡店做知识问答。')
    expect(screen.getByTestId('apply-operator-contact')).toHaveTextContent('联系人 佐藤 · support@tokyo-tea.example')
    expect(tipText('apply-operator-why')).toContain(
      '你是扫它的推荐码来答题的，所以由它负责你的账号。这里不能改。')
    expect(screen.getByTestId('apply-agreed')).toHaveTextContent(/^你已同意发起方条款（第 3 版）· 12月2日 \d{2}:12$/)
    expect(tipText('apply-note')).toContain(
      '提交后由东京茶文化运营中心审核，一般一个工作日内有结果，会寄邮件给你。在这之前可以先写知识问答，只是不能发布。')
    expect(screen.getByTestId('apply-company')).toHaveValue('云岭茶舍')
    expect(screen.getByTestId('apply-save')).toHaveTextContent('先保存')
    expect(screen.getByTestId('apply-submit')).toHaveTextContent('提交申请')
    expect(container.textContent).not.toMatch(/顾客|您/)
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('names the platform\'s operators and why, with no code', async () => {
    server({ accepted: AGREED, gate: PLATFORM })
    render(<App />)
    expect(await screen.findByTestId('apply-operator-name')).toHaveTextContent('好好学习吧 平台运营')
    expect(screen.getByTestId('apply-operator-mark').querySelector('svg')).not.toBeNull()
    expect(screen.getByTestId('apply-operator-contact')).toHaveTextContent('联系：support@quizbuks.example')
    expect(tipText('apply-operator-why')).toContain(
      '你答题时没有经过某个运营商的推荐码，所以由平台运营负责。这里不能改。')
    expect(tipText('apply-note')).toContain('提交后由好好学习吧 平台运营审核')
  })

  it('submits the details with the terms\' versions and no trial key of the browser', async () => {
    const { posted } = server({ accepted: AGREED })
    render(<App />)
    await userEvent.type(await screen.findByTestId('apply-company'), '云岭茶舍')
    await userEvent.click(screen.getByTestId('apply-submit'))
    await waitFor(() => expect(posted.some((p) => p.path === '/api/processes/QB_SPONSOR_APPLY/latest')).toBe(true))
    const body = posted.find((p) => p.path === '/api/processes/QB_SPONSOR_APPLY/latest')!.body as Record<string, unknown>
    expect(body).toMatchObject({ company: '云岭茶舍', acceptTerms: true })
    expect(body).not.toHaveProperty('trialKey')
    expect(window.localStorage.getItem('qb.trial-src')).toBeNull()
  })

  it('saves the details as typed with "先保存", the website and language too', async () => {
    const { posted } = server({ accepted: AGREED })
    render(<App />)
    await userEvent.type(await screen.findByTestId('apply-company'), '云岭茶舍')
    await userEvent.type(screen.getByTestId('apply-website'), 'https://yunling-tea.jp')
    await userEvent.click(screen.getByTestId('apply-save'))
    expect(await screen.findByTestId('apply-done')).toHaveTextContent('已保存')
    expect(posted.find((p) => p.path === '/api/processes/QB_SPONSOR_APPLICATION_DRAFT_SAVE/latest')?.body).toEqual({
      displayName: '陈静', company: '云岭茶舍', website: 'https://yunling-tea.jp', language: 'zh', intro: null,
      avatar: null, companyUntranslated: false })
  })

  // Three languages, package 2 (board S5bi): one field, the box 「名字不翻译」 and the AI's hint under it.
  it('offers not translating the name, with the board\'s hint, and sends the box', async () => {
    const { posted } = server({ accepted: AGREED })
    render(<App />)
    const company = await screen.findByTestId('apply-company')
    expect(screen.getByText('公司或品牌（学者看到的）')).toBeInTheDocument()
    expect(screen.getByText('名字不翻译，各语言都用这个')).toBeInTheDocument()
    expect(screen.getByTestId('apply-company-untranslated')).not.toBeChecked()
    await userEvent.type(company, '云岭茶舍')
    expect(tipText('apply-company-hint')).toContain('用哪种语言填都行。提交时 AI 补上另外两种语言，'
      + '标「AI」，和这个一起给运营商审核；通过后在「云岭茶舍 › 公开主页」里看和改。')
    await userEvent.click(screen.getByTestId('apply-company-untranslated'))
    await userEvent.click(screen.getByTestId('apply-save'))
    expect(await screen.findByTestId('apply-done')).toHaveTextContent('已保存')
    expect(posted.find((p) => p.path === '/api/processes/QB_SPONSOR_APPLICATION_DRAFT_SAVE/latest')?.body)
      .toMatchObject({ company: '云岭茶舍', companyUntranslated: true })
  })

  it('without a gate quiz, leaves step ① out and numbers the rest ① ② ③', async () => {
    server({ gate: { gated: false, open: false, passedAt: null } })
    render(<App />)
    const steps = within(await screen.findByTestId('apply-steps')).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      '现在① 同意发起方条款读完，自己勾选',
      '之后② 公司资料填好就提交',
      '之后③ 运营商审核一般一个工作日',
    ])
    expect(tipText('apply-lead')).toMatch(/^先读一遍发起方条款，同意后填公司资料。$/)
  })

  it('unverified, shows the mail card and no form', async () => {
    server({ emailVerified: false, accepted: AGREED })
    render(<App />)
    expect(await screen.findByTestId('apply-verify')).toHaveTextContent('验证链接已经寄到 chen@yunling-tea.jp')
    expect(screen.queryByTestId('apply-form')).toBeNull()
  })

  it('sent back, makes ③ now and shows the operator\'s reason', async () => {
    server({ accepted: AGREED, sponsor: { ...ZH_COMPANY, reviewStatus: 'REJECTED', rejectReason: '请写上官网。' } })
    render(<App />)
    expect(await screen.findByTestId('apply-reject-reason')).toHaveTextContent('请写上官网。')
    expect(screen.getByTestId('apply-step-company')).toHaveTextContent('被退回了：改好再提交')
    expect(screen.getByTestId('apply-step-company')).toHaveAttribute('aria-current', 'step')
  })
})

describe('the review (board S5c)', () => {
  const pending = { ...ZH_COMPANY, reviewStatus: 'PENDING', submittedAt: '2026-12-02T05:20:00Z' }

  it('draws ④ now, the frozen credit, writing quizzes meanwhile, the operator and what was submitted', async () => {
    server({ accepted: AGREED, sponsor: pending, grant: 3000 })
    const { container } = render(<App />)
    expect(await screen.findByTestId('apply-waiting')).toBeInTheDocument()
    const steps = within(screen.getByTestId('apply-steps')).getAllByRole('listitem')
    expect(steps.map((step) => step.getAttribute('data-mark'))).toEqual(['done', 'done', 'done', 'now'])
    expect(screen.getByTestId('apply-step-company-sub')).toHaveTextContent(/^12月2日提交$/)
    expect(screen.getByTestId('apply-waiting-submitted')).toHaveTextContent(/^12月2日 \d{2}:20 提交$/)
    expect(screen.getByTestId('apply-waiting-title')).toHaveTextContent('等东京茶文化运营中心审核')
    expect(screen.getByTestId('apply-waiting-body')).toHaveTextContent(
      '一般一个工作日内有结果，会寄到 chen@yunling-tea.jp。要改什么，可以在审核之前改了再提交。')
    // Decision 4: the amount frozen at the pass, credited once approved; in Kudos, never with ¥ (2026-12-28).
    const grant = await screen.findByTestId('apply-waiting-grant')
    expect(grant).toHaveTextContent('通过后到账')
    expect(grant).toHaveTextContent('平台费赠送额度 3,000 学分')
    // S0i (OnboardWaiting): the grant's note is behind the ⓘ after its title.
    expect(tipText('apply-waiting-grant-tip', grant)).toContain('入驻通过后到账；只能用来付平台费。')
    expect(screen.getByTestId('apply-waiting-now')).toHaveTextContent('先写知识问答')
    expect(tipText('apply-waiting-now-tip')).toContain('可以写、可以预览；审核通过之后才能发布。')
    expect(screen.getByTestId('apply-waiting-write')).toHaveAttribute('href', '/quizzes')
    expect(screen.getByTestId('apply-change')).toHaveTextContent('改申请')
    expect(screen.getByTestId('apply-operator-name')).toHaveTextContent('东京茶文化运营中心')
    expect(screen.getByTestId('apply-sent-company')).toHaveTextContent('云岭茶舍')
    expect(screen.getByTestId('apply-sent-terms')).toHaveTextContent(/^第 3 版 · 12月2日 \d{2}:12 同意$/)
    expect(screen.queryByTestId('apply-form')).toBeNull()
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('apply-change'))
    expect(await screen.findByTestId('apply-form')).toBeInTheDocument()
    expect(screen.getByTestId('apply-step-company')).toHaveAttribute('aria-current', 'step')
  })

  it('leaves the credit out when grants are off', async () => {
    server({ accepted: AGREED, sponsor: pending, grant: 0 })
    render(<App />)
    expect(await screen.findByTestId('apply-waiting-now')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('apply-waiting-grant')).toBeNull())
  })

  it('shows grey placeholders while loading, no spinner', async () => {
    server({ hold: true })
    render(<App />)
    expect(await screen.findByTestId('apply-loading')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('apply-page')).toHaveAttribute('data-stage', 'loading')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('approved, leads home', async () => {
    server({ sponsor: { ...ZH_COMPANY, reviewStatus: 'APPROVED' }, accepted: AGREED })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
  })
})

describe('where an applicant stands', () => {
  it('follows the terms and the review', () => {
    expect(applyStage(false, 'NONE')).toBe('terms')
    expect(applyStage(true, 'NONE')).toBe('company')
    expect(applyStage(true, 'REJECTED')).toBe('company')
    // Newer terms in effect: back to ② before the details, never accepted without a tick.
    expect(applyStage(false, 'REJECTED')).toBe('terms')
    expect(applyStage(false, 'PENDING', true)).toBe('terms')
    expect(applyStage(false, 'PENDING')).toBe('review')
    expect(applyStage(true, 'PENDING')).toBe('review')
    expect(applyStage(true, 'PENDING', true)).toBe('company')
  })
})
