import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { applyStage } from './ApplyPage'

/*
 * Q119h, board S5: the application to become a Sponsor — the narrow header, the four steps and the one now, the
 * company's details, and the states the board leaves to us (unverified, gate unlit, submitted, sent back, loading).
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface Given {
  sponsor?: Record<string, unknown> | null
  gate?: { gated: boolean; open: boolean; publicationId?: string | null; questions?: number | null }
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
        return json(200, { items: [{ gated: given.gate?.gated ?? true, open: given.gate?.open ?? true,
          publicationId: given.gate?.publicationId ?? null, operatorName: '东京茶文化运营中心',
          questions: given.gate && 'questions' in given.gate ? given.gate.questions : 5 }] })
      case '/api/queries/qb.me.consents':
        // An applicant has the texts in effect to accept; a sponsor of before has accepted them (no consent prompt).
        return json(200, { items: given.sponsor ? [] : CONSENTS })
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

describe('the application (board S5)', () => {
  it('draws the board: the narrow header, the four steps with ③ now, the details card and its texts', async () => {
    server({ draft: { contactName: '陈静', company: '云岭茶舍', language: 'zh', intro: '我们在云南临沧的山上和茶农一起做茶。' } })
    const { container } = render(<App />)
    const form = await screen.findByTestId('apply-form')
    const header = screen.getByTestId('apply-header')
    expect(within(header).getByTestId('apply-chip')).toHaveTextContent('还在申请')
    expect(within(header).getByTestId('apply-help')).toHaveAttribute('href', '/help')
    // Board S5: the "?" in an outlined circle, as the console's header draws it.
    expect(within(header).getByTestId('apply-help')).toHaveTextContent('?')
    expect(within(header).getByTestId('apply-help')).toHaveClass('rounded-full')
    expect(within(header).getByTestId('apply-menu-open')).toHaveTextContent('陈静')
    expect(screen.queryByRole('navigation', { name: /区域|Areas/ })).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('申请成为发起方')
    const steps = within(screen.getByTestId('apply-steps')).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      '✓ 完成① 注册、验证邮箱chen@yunling-tea.jp',
      '✓ 完成② 点亮「成为发起方」看官方视频，答 5 题 · 已合格',
      '现在③ 公司资料填好就提交',
      '之后④ 运营商审核一般一个工作日',
    ])
    expect(steps[2]).toHaveAttribute('aria-current', 'step')
    expect(within(form).getByRole('heading', { level: 2 })).toHaveTextContent('③ 公司资料')
    expect(screen.getByTestId('apply-form-hint')).toHaveTextContent(
      '运营商据此审核；通过后，公司名、简介、标志就是学者在每个知识问答上看到的（之后在「云岭茶舍 › 公开主页」里改）。')
    expect(within(form).getAllByText(/^(标志|公司或品牌（学者看到的）|联系人|官网|主要语言|简介)$/).map((label) =>
      label.textContent)).toEqual(['标志', '公司或品牌（学者看到的）', '联系人', '官网', '主要语言', '简介'])
    expect(screen.getByTestId('apply-logo-initial')).toHaveTextContent('云')
    expect(screen.getByTestId('apply-company')).toHaveValue('云岭茶舍')
    expect(screen.getByTestId('apply-language')).toHaveTextContent('中文')
    expect(within(form).getByText('至多 5,000 字；不能放网址和联系方式。')).toBeInTheDocument()
    expect(screen.getByTestId('apply-operator')).toHaveTextContent('运营商：东京茶文化运营中心')
    // Board S5: the operator at the right end of the grey consent row; the square logo left of the grid; 「▾」 after the name.
    expect(within(screen.getByTestId('apply-consent-row')).getByTestId('apply-operator')).toBeInTheDocument()
    expect(within(screen.getByTestId('apply-consent-row')).getByTestId('apply-terms')).toBeInTheDocument()
    expect(within(screen.getByTestId('apply-company-block')).getByTestId('apply-logo-initial')).toHaveClass('rounded-xl')
    expect(within(header).getByTestId('apply-menu-caret')).toBeInTheDocument()
    expect(screen.getByTestId('apply-note')).toHaveTextContent(
      '提交后一般一个工作日内有结果，会寄邮件给你。在这之前可以先写知识问答，只是不能发布。')
    // Board S5: the note left of the two buttons, on one row on a wide screen.
    expect(screen.getByTestId('apply-foot')).toHaveClass('sm:flex-row')
    expect(screen.getByTestId('apply-foot').firstElementChild).toBe(screen.getByTestId('apply-note'))
    // The consent in one line, both texts linked in it, the terms' version the one in effect.
    expect(await screen.findByTestId('apply-terms-sponsor')).toHaveTextContent('发起方条款（第 3 版）')
    expect(screen.getByTestId('apply-terms-block')).toHaveTextContent('我已阅读并同意 发起方条款（第 3 版） 和 隐私政策')
    expect(screen.getByTestId('apply-terms-privacy')).toHaveAttribute('href', expect.stringContaining('?v=1'))
    // The board's buttons are pills.
    for (const id of ['apply-save', 'apply-submit']) expect(screen.getByTestId(id)).toHaveClass('rounded-full')
    expect(screen.getByTestId('apply-save')).toHaveTextContent('先保存')
    expect(screen.getByTestId('apply-submit')).toHaveTextContent('提交申请')
    expect(container.textContent).not.toMatch(/顾客|您/)
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('saves the details as typed with "先保存", the website and language too', async () => {
    const { posted } = server()
    render(<App />)
    await userEvent.type(await screen.findByTestId('apply-company'), '云岭茶舍')
    await userEvent.type(screen.getByTestId('apply-website'), 'https://yunling-tea.jp')
    await userEvent.click(screen.getByTestId('apply-save'))
    expect(await screen.findByTestId('apply-done')).toHaveTextContent('已保存')
    expect(posted.find((p) => p.path === '/api/processes/QB_SPONSOR_APPLICATION_DRAFT_SAVE/latest')?.body).toEqual({
      displayName: '陈静', company: '云岭茶舍', website: 'https://yunling-tea.jp', language: 'zh', intro: null,
      avatar: null })
  })

  it('with the gate unlit, makes ② now, links the App\'s challenge and keeps submitting closed', async () => {
    server({ gate: { gated: true, open: false, publicationId: 'pub-1' } })
    render(<App />)
    expect(await screen.findByTestId('apply-step-gate')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByTestId('apply-step-gate')).toHaveTextContent('现在② 点亮「成为发起方」看官方视频，答 5 题')
    expect(screen.getByTestId('apply-gate-start')).toHaveTextContent('开始挑战')
    expect(screen.getByTestId('apply-gate-start')).toHaveAttribute('href', '/taker/p/pub-1')
    expect(screen.getByTestId('apply-submit')).toBeDisabled()
    expect(screen.getByTestId('apply-save')).toBeEnabled()
  })

  it('says 「答几道题」 when no publication gives the number', async () => {
    server({ gate: { gated: true, open: false, publicationId: null, questions: null } })
    render(<App />)
    expect(await screen.findByTestId('apply-step-gate')).toHaveTextContent('看官方视频，答几道题')
  })

  it('with nothing to light, leaves step ② out and numbers the rest ① ② ③ (S-5)', async () => {
    server({ gate: { gated: false, open: false } })
    render(<App />)
    const steps = within(await screen.findByTestId('apply-steps')).getAllByRole('listitem')
    // Not 「✓ 完成 · 点亮「成为发起方」 · 现在不用点亮」: only the state that applies.
    expect(steps.map((step) => step.textContent)).toEqual([
      '✓ 完成① 注册、验证邮箱chen@yunling-tea.jp',
      '现在② 公司资料填好就提交',
      '之后③ 运营商审核一般一个工作日',
    ])
    expect(screen.queryByTestId('apply-step-gate')).toBeNull()
    expect(screen.queryByText(/现在不用点亮/)).toBeNull()
    expect(screen.getByTestId('apply-step-company')).toHaveAttribute('aria-current', 'step')
    expect(within(screen.getByTestId('apply-form')).getByRole('heading', { level: 2 })).toHaveTextContent('② 公司资料')
    // Board S5: the consent names the version in effect when sent back too (the one accepted before is still read).
    expect(await screen.findByTestId('apply-terms-sponsor')).toHaveTextContent('发起方条款（第 3 版）')
  })

  it('unverified, makes ① now with the mail card and no form', async () => {
    server({ emailVerified: false })
    render(<App />)
    expect(await screen.findByTestId('apply-step-verify')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByTestId('apply-verify')).toHaveTextContent('验证链接已经寄到 chen@yunling-tea.jp')
    expect(screen.queryByTestId('apply-form')).toBeNull()
    // Q119n: ② is 之后 until the address is verified; its line does not say 已合格 yet (the gate was already lit).
    expect(screen.getByTestId('apply-step-gate')).toHaveAttribute('data-mark', 'next')
    expect(screen.getByTestId('apply-step-gate')).toHaveTextContent('之后② 点亮「成为发起方」看官方视频，答 5 题')
    expect(screen.getByTestId('apply-step-gate')).not.toHaveTextContent('已合格')
    // S5: the whole address, wrapped rather than cut.
    expect(screen.getByTestId('apply-step-verify-sub')).toHaveTextContent('chen@yunling-tea.jp')
    expect(screen.getByTestId('apply-step-verify-sub')).not.toHaveClass('truncate')
  })

  it('submitted, makes ④ now with the time, the details read-only until "修改申请"', async () => {
    server({ sponsor: { ...ZH_COMPANY, reviewStatus: 'PENDING', submittedAt: '2026-12-02T05:00:00Z' } })
    render(<App />)
    expect(await screen.findByTestId('apply-step-review')).toHaveAttribute('aria-current', 'step')
    // To the minute, as a person says it: "12月2日 14:00 提交".
    expect(screen.getByTestId('apply-step-review')).toHaveTextContent(/12月2日 \d{2}:\d{2} 提交$/)
    expect(screen.getByTestId('apply-step-company')).toHaveAttribute('data-mark', 'done')
    expect(screen.getByTestId('apply-company')).toHaveAttribute('readonly')
    expect(screen.queryByTestId('apply-save')).toBeNull()
    await userEvent.click(screen.getByTestId('apply-change'))
    expect(screen.getByTestId('apply-company')).not.toHaveAttribute('readonly')
    expect(screen.getByTestId('apply-submit')).toBeEnabled()
  })

  it('sent back, makes ③ now and shows the operator\'s reason', async () => {
    server({ sponsor: { ...ZH_COMPANY, reviewStatus: 'REJECTED', rejectReason: '请写上官网。' } })
    render(<App />)
    expect(await screen.findByTestId('apply-reject-reason')).toHaveTextContent('请写上官网。')
    expect(screen.getByTestId('apply-step-company')).toHaveTextContent('被退回了：改好再提交')
    expect(screen.getByTestId('apply-step-company')).toHaveAttribute('aria-current', 'step')
  })

  it('shows grey placeholders while loading, no spinner', async () => {
    server({ hold: true })
    render(<App />)
    expect(await screen.findByTestId('apply-loading')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('apply-page')).toHaveAttribute('data-stage', 'loading')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('approved, leads home', async () => {
    server({ sponsor: { ...ZH_COMPANY, reviewStatus: 'APPROVED' } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
  })
})

describe('where an applicant stands', () => {
  it('follows the address, the gate and the review', () => {
    const lit = { gated: true, open: true }
    expect(applyStage(false, lit, 'NONE')).toBe('verify')
    expect(applyStage(true, { gated: true, open: false }, 'NONE')).toBe('gate')
    expect(applyStage(true, { gated: false, open: false }, 'NONE')).toBe('company')
    expect(applyStage(true, lit, 'NONE')).toBe('company')
    expect(applyStage(true, { gated: true, open: false }, 'REJECTED')).toBe('company')
    expect(applyStage(true, lit, 'PENDING')).toBe('review')
    expect(applyStage(false, lit, 'PENDING')).toBe('review')
  })
})
