import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import App from '../../App'
import '../../messages'
import { BRAND } from '../../qb/brand'
import { frameServer, json } from '../../test/frameServer'
import { fixDay } from '../../test/fixedDay'
import { securityPath } from '../accountPaths'
import { accountMessages } from './messages'
import { emphasized, NOTICE_LINES } from './noticeLine'

// The dates these rows show hold on one day, not on the day the tests run (Q123d).
fixDay()

/*
 * The boards of Q121f, in Chinese as they are drawn (prototype v209): their texts, their order and their states. Each
 * case names its board.
 */

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  window.localStorage.clear()
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

const WALLET = { available: '0', totalEarned: '0', pendingCount: 0, pendingAmount: '0', inTransfer: '0',
  held: '0', heldOpen: '0', heldUntil: null, usable: false }

type Extra = Record<string, (body: Record<string, unknown> | null) => Response>

function serve(extra: Extra = {}) {
  return frameServer({ wallet: WALLET, extra: (path, body) => extra[path]?.(body) })
}

const DELETION_OPEN = { available: true, pending: null, notices: [] }
const now = Date.now()
const minutesAgo = (n: number) => new Date(now - n * 60_000).toISOString()
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'

const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent)

describe('㉖+ Settings (v262)', () => {
  it('has the account on top, then the parts in the board\'s order and words, the texts and the delete row', async () => {
    serve({ '/api/auth/account/deletion': () => json(200, DELETION_OPEN) })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    const nav = await screen.findByTestId('me-settings')
    expect(screen.getByRole('heading', { level: 1, name: '设置' })).toBeInTheDocument()
    // The account's block: the name, the address under it, to the profile (㉗); no "资料" row any more.
    const account = screen.getByTestId('settings-account')
    expect(account).toHaveAttribute('href', '/account/profile')
    await waitFor(() => expect(screen.getByTestId('account-name')).toHaveTextContent('Kai'))
    expect(screen.getByTestId('account-who')).toHaveTextContent('kai@example.com')
    expect(screen.queryByTestId('account-menu-profile')).toBeNull()
    // Parts split by grey bands, with no names.
    expect(within(screen.getByTestId('settings')).queryByRole('heading', { level: 2 })).toBeNull()
    const titles = (part: string) => within(screen.getByTestId(`settings-part-${part}`)).getAllByRole('link')
      .map((link) => link.querySelector('span > span')!.textContent)
    expect(titles('common')).toEqual(['通知', '语言', '外观'])
    expect(titles('account')).toEqual(['登录与安全', '屏蔽与主题', 'App 设置'])
    expect(titles('help')).toEqual(['帮助', '店员柜台'])
    expect(texts(within(screen.getByTestId('settings-part-legal')).getAllByRole('link')))
      .toEqual(['用户条款', '隐私政策', '有奖活动规则', '关于本 App'])
    expect(nav.querySelectorAll('[data-slot="settings-band"]').length).toBeGreaterThanOrEqual(4)
    // The values at the right; only the staff counter has a hint.
    expect(screen.getByTestId('account-menu-language').querySelector('[data-slot="row-value"]')).toHaveTextContent('中文')
    expect(screen.getByTestId('account-menu-appearance').querySelector('[data-slot="row-value"]')).toHaveTextContent('跟随系统')
    expect(screen.getByTestId('account-menu-language')).toHaveAttribute('href', '/account/language')
    expect(screen.getByTestId('account-menu-appearance')).toHaveAttribute('href', '/account/appearance')
    expect(nav.querySelectorAll('[data-slot="row-hint"]')).toHaveLength(1)
    expect(screen.getByTestId('account-menu-id')).toHaveTextContent('店员柜台替发起方交付奖品时用')
    // The texts: small and grey, no arrow; deleting last, in red.
    expect(screen.getByTestId('account-menu-terms')).toHaveClass('text-sm', 'text-muted-foreground')
    expect(screen.getByTestId('account-menu-terms').querySelector('svg')).toBeNull()
    expect(screen.getByTestId('sign-out')).toHaveTextContent('退出登录')
    const deleteRow = await screen.findByTestId('account-menu-delete')
    expect(deleteRow).toHaveTextContent('删除账号')
    expect(deleteRow).toHaveClass('text-destructive', 'text-sm')
    expect(screen.getByTestId('account-about').compareDocumentPosition(deleteRow) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()
    await expectAccessible()
  })
})

describe('㉖+b Language (v262)', () => {
  it('says the one language is for the pages and the mail, and saves the choice at once', async () => {
    const saved: unknown[] = []
    serve({
      '/api/auth/account/locale': (body) => {
        if (body) saved.push(body)
        return json(200, body ? {} : { defaultLocale: 'en', effective: 'zh', locale: 'zh', languages: ['en', 'zh', 'ja'] })
      },
    })
    window.history.replaceState(null, '', '/account/language')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '语言' })).toBeInTheDocument()
    expect(screen.getByTestId('language-lead')).toHaveTextContent('页面和寄给你的邮件都用这种语言，知识问答也尽量用它。')
    const group = screen.getByRole('radiogroup', { name: '语言' })
    expect(texts(within(group).getAllByTestId(/^language-/))).toEqual(['中文', '日本語', 'English'])
    expect(screen.getByTestId('language-zh')).toHaveClass('bg-accent')
    expect(within(screen.getByTestId('language-zh')).getByRole('radio')).toHaveAttribute('aria-checked', 'true')
    await expectAccessible()
    await userEvent.click(within(screen.getByTestId('language-ja')).getByRole('radio'))
    await waitFor(() => expect(saved).toEqual([{ locale: 'ja' }]))
    expect(localStorage.getItem('jabiz.language')).toBe('ja')
    await changeLanguage('zh')
  })
})

describe('Appearance (its own page in ㉖+b\'s shape)', () => {
  it('offers light, dark and the system\'s, the chosen one in the light green', async () => {
    serve()
    window.history.replaceState(null, '', '/account/appearance')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '外观' })).toBeInTheDocument()
    const group = screen.getByRole('radiogroup', { name: '外观' })
    expect(texts(within(group).getAllByTestId(/^appearance-/))).toEqual(['浅色', '深色', '跟随系统'])
    expect(screen.getByTestId('appearance-system')).toHaveClass('bg-accent')
    await userEvent.click(within(screen.getByTestId('appearance-dark')).getByRole('radio'))
    await waitFor(() => expect(screen.getByTestId('appearance-dark')).toHaveClass('bg-accent'))
    expect(document.documentElement).toHaveClass('dark')
    await expectAccessible()
    await userEvent.click(within(screen.getByTestId('appearance-system')).getByRole('radio'))
  })
})

describe('㉙ Sign-in and security', () => {
  it('shows where each thing stands and the latest three sign-ins', async () => {
    serve({
      // The labels are the sign-in buttons' words, as application-social.yml has them; the row names the brands (P12).
      '/api/auth/oidc/providers': () => json(200, [{ id: 'google', kind: 'google', label: '用 Google 继续' },
        { id: 'line', kind: 'line', label: '用 LINE 继续' }]),
      '/api/auth/mfa': () => json(200, { enrolled: true, pending: false, recoveryCodesLeft: 10, passkeys: 0 }),
      '/api/auth/account/identities': () => json(200, []),
      '/api/auth/account/sessions': () => json(200, { sessions: [
        { id: 's1', current: true, device: { browser: 'CHROME', os: 'ANDROID', deviceType: 'MOBILE' } },
        { id: 's2', current: false, device: { browser: 'SAFARI', os: 'IOS', deviceType: 'MOBILE' } }] }),
      '/api/queries/qb.me.sign-ins': () => json(200, { items: [
        { loginRecordId: 'l1', attemptTime: minutesAgo(1), outcome: 'SUCCESS', entry: 'app', factor: 'PASSWORD',
          clientIp: null, userAgent: ANDROID },
        { loginRecordId: 'l2', attemptTime: minutesAgo(1), outcome: 'MFA_PENDING', entry: 'app', factor: 'PASSWORD',
          clientIp: null, userAgent: ANDROID },
        { loginRecordId: 'l3', attemptTime: minutesAgo(3), outcome: 'SUCCESS', entry: 'app', factor: 'PASSWORD',
          clientIp: null, userAgent: IOS }], offset: 0, limit: 3 }),
    })
    window.history.replaceState(null, '', '/account/security')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '登录与安全' })).toBeInTheDocument()
    const rows = screen.getByTestId('security-rows')
    await waitFor(() => expect(screen.getByTestId('security-sessions')).toHaveTextContent('2 台 · 本机是 Android 上的 Chrome'))
    expect(texts(within(rows).getAllByRole('link'))).toEqual([
      '邮箱kai@example.com',
      '密码修改密码',
      '两步验证已开启 · 还有 10 个恢复码',
      '用其他账号登录未关联 · 可关联 Google、LINE',
      '登录的设备2 台 · 本机是 Android 上的 Chrome',
    ])
    // Two-step verification on: in the main colour.
    expect(screen.getByTestId('security-mfa').querySelector('[data-slot="row-hint"]')).toHaveClass('text-primary')
    expect(screen.getByRole('heading', { name: '最近的登录' })).toBeInTheDocument()
    const signIns = await screen.findAllByTestId('sign-in')
    expect(signIns.map((row) => row.getAttribute('data-outcome'))).toEqual(['done', 'waiting', 'done'])
    expect(texts(screen.getAllByTestId('sign-in-what'))).toEqual(['登录成功', '已输入密码，等待两步验证', '登录成功'])
    expect(screen.getAllByTestId('sign-in-where')[0]).toHaveTextContent(/^今天 \d\d:\d\d · Android 上的 Chrome$/)
    expect(screen.getAllByTestId('sign-in-where')[2]).toHaveTextContent(/· iOS 上的 Chrome$/)
    expect(screen.getByTestId('security-all-sign-ins')).toHaveTextContent('全部登录记录')
    expect(screen.getByTestId('security-all-sign-ins')).toHaveAttribute('href', '/account/security/sign-ins')
    await expectAccessible()
  })
})

describe('Sign in with other accounts (㉙\'s row; no board of its own)', () => {
  it('says what it is in the boards\' voice, names the providers by brand, and says when none is linked', async () => {
    serve({
      '/api/auth/oidc/providers': () => json(200, [{ id: 'google', kind: 'google', label: '用 Google 继续' },
        { id: 'line', kind: 'line', label: '用 LINE 继续' }]),
      '/api/auth/account/identities': () => json(200, []),
    })
    window.history.replaceState(null, '', securityPath('identities'))
    render(<App />)
    const block = await screen.findByTestId('linked-identities')
    expect(block).toHaveTextContent('除了密码，也可以用这些账号登录。')
    expect(block).not.toHaveTextContent('身份提供方')
    expect(await screen.findByTestId('linked-identities-none')).toHaveTextContent(/^还没有关联。$/)
    expect(screen.getByTestId('link-google')).toHaveTextContent(/Google$/)
    expect(screen.getByTestId('link-google')).not.toHaveTextContent('继续')
  })
})

describe('㉙b Sign-in and security, no password yet', () => {
  const NO_PASSWORD = {
    '/api/auth/me': () => json(200, { userId: 'u1', displayName: 'Kai', email: 'kai@example.com', roles: ['QB_TAKER'],
      permissions: ['qb.me', 'qb.account.read'], emailVerified: true, idleTimeoutSeconds: 0, passwordSet: false }),
    '/api/auth/mfa': () => json(200, { enrolled: false, pending: false, recoveryCodesLeft: 0, passkeys: 0 }),
    '/api/auth/account/identities': () => json(200, []),
    '/api/auth/account/sessions': () => json(200, { sessions: [] }),
    '/api/queries/qb.me.sign-ins': () => json(200, { items: [], offset: 0, limit: 3 }),
  }

  it('says so in the main colour and leads to the page that mails the link, the address filled in', async () => {
    serve(NO_PASSWORD)
    window.history.replaceState(null, '', '/account/security')
    render(<App />)
    const row = await screen.findByTestId('security-password')
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'none'))
    expect(row).toHaveTextContent('密码还没设过 · 设一个密码')
    expect(row.querySelector('[data-slot="row-hint"]')).toHaveClass('text-primary')
    expect(row).toHaveAttribute('href', '/password-reset')
    row.click()
    // ㉞e, open while signed in, with the account's address.
    expect(await screen.findByDisplayValue('kai@example.com')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/password-reset')
    await expectAccessible()
  })

  it('shows the platform\'s line for it on the password\'s own page', async () => {
    serve(NO_PASSWORD)
    window.history.replaceState(null, '', '/account/security/password')
    render(<App />)
    const block = await screen.findByTestId('change-password')
    expect(block).toHaveAttribute('data-layout', 'row')
    expect(screen.getByTestId('set-first-password')).toHaveAttribute('href', '/password-reset')
  })

  it('keeps "Change password" for an account that has one', async () => {
    serve({ ...NO_PASSWORD, '/api/auth/me': () => json(200, { userId: 'u1', displayName: 'Kai', email: 'kai@example.com',
      roles: ['QB_TAKER'], permissions: ['qb.me'], emailVerified: true, idleTimeoutSeconds: 0, passwordSet: true }) })
    window.history.replaceState(null, '', '/account/security')
    render(<App />)
    const row = await screen.findByTestId('security-password')
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'set'))
    expect(row).toHaveTextContent('密码修改密码')
    expect(row).toHaveAttribute('href', '/account/security/password')
  })
})

describe('㉚ Notifications', () => {
  const MAIL = [
    { template: 'qb.prize-won', displayName: '中奖', subscribed: true },
    { template: 'qb.conversation-reply', displayName: '发起方的回复', subscribed: false },
    { template: 'qb.invitation', displayName: '邀请', subscribed: true },
  ]
  const PUSH = { enabled: true, apns: false, webPushKey: 'key', devices: [], templates: [
    { template: 'qb.prize-won', displayName: '中奖通知', subscribed: true },
    { template: 'qb.conversation-reply', displayName: '发起方的回复', subscribed: true },
    { template: 'qb.invitation', displayName: '邀请', subscribed: false }] }
  const LANGUAGE = { defaultLocale: 'en', effective: 'zh', locale: 'zh', languages: ['en', 'zh', 'ja'] }

  it('is one table of the five kinds by push and mail, then the mail language and the footnote, in the board\'s words', async () => {
    const saved: unknown[] = []
    serve({
      '/api/auth/mail/preferences': (body) => {
        if (body) saved.push(body)
        return json(200, body ? {} : { templates: MAIL })
      },
      '/api/auth/account/push': () => json(200, PUSH),
      '/api/auth/account/locale': () => json(200, LANGUAGE),
    })
    window.history.replaceState(null, '', '/account/mail')
    const { container } = render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '通知' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: '通知方式' })
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['通知内容', '推送', '邮件'])
    const rows = within(table).getAllByTestId('notify-row')
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      '奖品与学分获奖、待领取、快到期、到账', '发起方的回复对话里有新消息', '答过的发起方有新的知识问答',
      '知识问答邀请发起方邀请你来答', '平台消息新功能与活动'])

    // Mail: each cell is the template's preference; a kind the server does not list yet is off and cannot be turned on.
    const mail = (kind: string) => screen.getByTestId(`notify-mail-${kind}`)
    expect(mail('prizes')).toHaveAttribute('aria-checked', 'true')
    expect(mail('prizes')).toHaveAccessibleName('奖品与学分：邮件')
    expect(mail('replies')).toHaveAttribute('aria-checked', 'false')
    expect(mail('invitations')).toHaveAttribute('aria-checked', 'true')
    expect(mail('sponsors')).toBeDisabled()
    // The board's tracks: on is the primary, off the pale outline, and a disabled one is fainter still.
    expect(mail('prizes')).toHaveAttribute('data-state', 'on')
    expect(mail('prizes')).toHaveClass('bg-primary')
    expect(mail('replies')).toHaveAttribute('data-state', 'off')
    expect(mail('replies')).toHaveClass('bg-qb-outline')
    expect(mail('replies')).not.toHaveClass('bg-input')
    expect(mail('sponsors')).toHaveAttribute('data-state', 'disabled')
    expect(mail('sponsors')).toHaveClass('bg-qb-outline', 'disabled:opacity-40')
    // Push cannot be had in this browser: every push cell is off and disabled.
    for (const kind of ['prizes', 'replies', 'sponsors', 'invitations', 'platform']) {
      const cell = screen.getByTestId(`notify-push-${kind}`)
      expect(cell).toHaveAttribute('aria-checked', 'false')
      expect(cell).toBeDisabled()
    }

    mail('replies').click()
    await waitFor(() => expect(saved).toEqual([{ template: 'qb.conversation-reply', subscribed: true }]))

    // One language for the app and the mail (the requester, 2026-12-13): no mail-language row of its own.
    expect(screen.queryByTestId('notify-language')).toBeNull()
    expect(screen.getByTestId('mail-footnote')).toHaveTextContent(
      '验证邮箱、重设密码、转账这类和账号有关的邮件总会发送。推送只在装了 App 或把网页加到主屏幕后才有。')
    await expectAccessible(container)
  })
})

describe('㉛ Blocks and topics', () => {
  it('has the topics as pills and the switch first, then what is blocked, each unblocked on its own', async () => {
    serve({
      '/api/queries/qb.app.topics': () => json(200, { items: [
        { topicId: 'travel', name: JSON.stringify({ zh: '旅行', en: 'Travel' }), active: true },
        { topicId: 'food', name: JSON.stringify({ zh: '饮食', en: 'Food' }), active: true }], offset: 0, limit: 500 }),
      '/api/queries/qb.app.blocks': () => json(200, { items: [
        { blockId: 'b1', kind: 'SPONSOR', objectId: 's1', name: '华擎重工集团', publicationId: null, createdAt: minutesAgo(9) },
        { blockId: 'b2', kind: 'QUIZ', objectId: 'q1', name: '重型机械安全常识', publicationId: null, createdAt: minutesAgo(8) }],
      offset: 0, limit: 100 }),
    })
    window.history.replaceState(null, '', '/account/blocks')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '屏蔽与主题' })).toBeInTheDocument()
    const page = screen.getByTestId('account-blocks-page')
    const headings = within(page).getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['喜欢的主题', '屏蔽的'])
    expect(screen.getByTestId('strict-topics')).toHaveTextContent('首页只看喜欢的主题')
    expect(screen.getByTestId('account-blocks')).toHaveTextContent('不会出现在首页、视频、搜索和通知里，解除后才会再看到')
    const items = await screen.findAllByTestId('block-list-item')
    expect(texts(items.map((item) => within(item).getByTestId('block-list-name'))))
      .toEqual(['华擎重工集团', '重型机械安全常识（全部期）'])
    expect(texts(items.map((item) => within(item).getByTestId('block-list-kind')))).toEqual(['发起方', '知识问答'])
    expect(within(items[1]!).getByTestId('block-list-initial')).toHaveTextContent('重')
    expect(within(items[0]!).getByTestId('block-list-initial')).toHaveTextContent('华')
    expect(within(items[0]!).getByTestId('block-list-initial')).toHaveClass('rounded-full')
    expect(within(items[1]!).getByTestId('block-list-initial')).not.toHaveClass('rounded-full')
    expect(within(items[0]!).getByTestId('block-list-unblock')).toHaveTextContent('解除')
    // No date on a row (the board has none).
    expect(items[0]).not.toHaveTextContent('屏蔽于')
    await expectAccessible()
  })
})

describe('㉖d Deleting by mail', () => {
  it('has the board\'s title, explanation and button', async () => {
    serve()
    window.history.replaceState(null, '', '/auth/account-deletion')
    render(<App />)
    const page = await screen.findByTestId('account-deletion-request')
    expect(within(page).getByRole('heading', { name: `删除${BRAND.names.zh}的账号` })).toBeInTheDocument()
    expect(page).toHaveTextContent('填上账号的邮箱，我们寄一封确认邮件。点邮件里的链接，就申请删除；14 天后删除，之前登录可以撤回。')
    expect(within(page).getByRole('button', { name: '寄确认邮件' })).toBeInTheDocument()
  })

  it('the mailed link\'s page says to withdraw in Settings, as ㉖c (the app has no account page)', async () => {
    serve()
    window.history.replaceState(null, '', '/auth/account-deletion?token=board-token')
    render(<App />)
    const hint = await screen.findByTestId('account-deletion-link-hint')
    expect(hint).toHaveTextContent(/^确认后将删除此邮箱的账号。账号在(确认 \d+ 天后|等待期结束时)删除；在那之前登录，在设置里撤回。$/)
    expect(screen.getByTestId('account-deletion-confirm')).not.toHaveTextContent('账户页面')
  })
})

describe('㉜ App settings', () => {
  it('has the rows in the board\'s order and words', async () => {
    serve({
      '/api/dictionaries/urn:jabiz:dict:quizbuks:currency': () => json(200, [{ code: 'JPY', label: '日元' },
        { code: 'CNY', label: '人民币' }]),
      '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query': () => json(200, { items: [], offset: 0, limit: 1 }),
    })
    window.history.replaceState(null, '', '/account/preferences')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'App 设置' })).toBeInTheDocument()
    expect(await screen.findByTestId('prefs-currency')).toHaveTextContent('币种日元 · 跟着所在国家，现金奖励和转出金额用它显示')
    // v262: the language and the appearance moved to the settings (㉖+), each a page of its own.
    expect(screen.queryByTestId('prefs-language')).toBeNull()
    expect(screen.queryByTestId('prefs-appearance')).toBeNull()
    // The requester (2026-12-01, 2026-12-15): the quizzes follow the interface language; no switch for other languages.
    expect(screen.queryByTestId('prefs-others')).toBeNull()
    // P23: one short word each in Japanese and English, so the segment never wraps (the platform's 「システムに合わせる」 did).
    for (const [language, words] of [['ja', ['ライト', 'ダーク', 'システム']], ['en', ['Light', 'Dark', 'System']]] as const) {
      expect(Object.values((accountMessages[language] as { set: { prefs: { appearances: Record<string, string> } } })
        .set.prefs.appearances)).toEqual(words)
    }
    expect(screen.getByTestId('prefs-sound')).toHaveTextContent('音效交卷、获奖时的短提示音')
    const order = ['prefs-currency', 'prefs-sound']
      .map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    await expectAccessible()
  })
})

describe('㉖b ㉖c Deleting the account', () => {
  it('says what is deleted and what stays, then the request and the way to transfer Kudos first', async () => {
    serve({ '/api/auth/account/deletion': () => json(200, DELETION_OPEN) })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '删除账号' })).toBeInTheDocument()
    expect(screen.getByTestId('deletion-lead')).toHaveTextContent('申请后 14 天删除。这 14 天里账号照常能用，登录后随时可以撤回。')
    expect(texts(within(screen.getByTestId('deletion-erased')).getAllByRole('listitem')))
      .toEqual(['名字、头像、邮箱、所在地、资料里的回答', '给发起方的回答、银行账户', '登录的设备和通行密钥'])
    expect(texts(within(screen.getByTestId('deletion-kept')).getAllByRole('listitem')))
      .toEqual(['答过的题和成绩，发起方的统计还要用', '法律要求保存的记录，比如学分和转出的记录'])
    expect(await screen.findByTestId('account-deletion-start')).toHaveTextContent('申请删除账号')
    expect(screen.getByTestId('deletion-wallet')).toHaveTextContent('先去转出学分')
    expect(screen.getByTestId('deletion-wallet')).toHaveAttribute('href', '/wallet')
    // Said once, at the top: the block's own line under it is not there.
    expect(screen.getByTestId('account-delete-page')).not.toHaveTextContent('申请后，账号在等待期结束时删除')
    await expectAccessible()
  })

  it('says what the person gives up as one plain line, with no boxes to tick, and asking acknowledges it', async () => {
    const NOTICE = { code: 'qb.kudos-and-rewards-left',
      message: '你还有 120 平台支付学分和 1 份待领的奖品。删除后就不能再转出或领取。' }
    const asked: (Record<string, unknown> | null)[] = []
    serve({ '/api/auth/account/deletion': (body) => {
      if (!body) return json(200, { available: true, pending: null, notices: [NOTICE] })
      asked.push(body)
      return body.currentPassword
        ? json(200, { requestId: 'r1', dueTime: '2026-12-16T05:00:00Z' })
        : json(422, { type: 'about:blank', status: 422, title: 'Unprocessable',
          violations: [{ field: 'currentPassword', ruleCode: 'REAUTHENTICATION_REQUIRED', message: '' }] })
    } })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    const notices = await screen.findByTestId('deletion-notices')
    expect(notices).toHaveAttribute('role', 'note')
    expect(texts(within(notices).getAllByTestId('deletion-notice'))).toEqual([NOTICE.message])
    // The board's figures in bold, the rest plain.
    expect(texts(within(notices).getAllByText((_, element) => element?.tagName === 'B')))
      .toEqual(['120 平台支付学分', '1 份待领的奖品'])
    const page = screen.getByTestId('account-delete-page')
    // Walk 12-08: no checklist, no "请确认", no second paragraph about the fourteen days.
    expect(within(page).queryByRole('checkbox')).toBeNull()
    expect(page).not.toHaveTextContent('请确认')
    expect(page).not.toHaveTextContent('请逐条确认后再继续。')
    expect(page).not.toHaveTextContent('你可以申请删除账号')
    await userEvent.click(await screen.findByTestId('account-deletion-start'))
    await userEvent.click(await screen.findByTestId('account-deletion-confirm'))
    // The server wants the password: the dialog says so and asks for it (the 422 the walker met).
    expect(await screen.findByTestId('account-deletion-password-hint')).toHaveTextContent('输入现在的密码，确认是你本人。')
    await userEvent.type(screen.getByTestId('account-deletion-password'), 'secret-1')
    await userEvent.click(screen.getByTestId('account-deletion-confirm'))
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(asked.map((body) => body!.acknowledgedNotices)).toEqual([[NOTICE.code], [NOTICE.code]])
  })

  it('once asked, says when as the board\'s red box and offers to withdraw', async () => {
    serve({ '/api/auth/account/deletion': () => json(200, { available: true, notices: [],
      pending: { requestedTime: '2026-12-02T05:00:00Z', dueTime: '2026-12-16T05:00:00Z' } }) })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    expect(await screen.findByTestId('deletion-pending-title')).toHaveTextContent(/^账号将在 12月16日 删除$/)
    expect(screen.getByTestId('deletion-pending-since')).toHaveTextContent(/^12月2日申请。在那之前账号照常能用。$/)
    expect(screen.getByTestId('deletion-pending')).toHaveAttribute('role', 'status')
    expect(await screen.findByTestId('account-deletion-withdraw')).toHaveTextContent('撤回，不删了')
    expect(screen.getByTestId('deletion-pending-note')).toHaveTextContent('撤回后什么都不会变。我们也发了邮件，邮件里同样可以撤回。')
    expect(screen.queryByTestId('deletion-erased')).toBeNull()
    expect(screen.queryByTestId('deletion-wallet')).toBeNull()
    await expectAccessible()
  })
})

describe('㉖e ㉖f Deleting without a password', () => {
  const ME = { userId: 'u1', displayName: 'Kai', email: 'tanaka@example.com', roles: ['QB_TAKER'],
    permissions: ['qb.me'], emailVerified: true, idleTimeoutSeconds: 0 }
  const NOTICE = { code: 'qb.kudos-and-rewards-left',
    message: '你还有 120 平台支付学分和 1 份待领的奖品。删除后就不能再转出或领取。' }
  const LINK = '/api/auth/account-deletion'

  it('㉖e: mails the link to the account\'s own address instead of asking for a password, then ㉖f says where', async () => {
    const mailed: (Record<string, unknown> | null)[] = []
    serve({
      '/api/auth/me': () => json(200, { ...ME, passwordSet: false }),
      '/api/auth/account/deletion': (body) => body ? json(500, {}) : json(200, { available: true, pending: null, notices: [NOTICE] }),
      [LINK]: (body) => { mailed.push(body); return new Response(null, { status: 202 }) },
    })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    const lead = await screen.findByTestId('deletion-mail-lead')
    expect(lead).toHaveTextContent('你用邮件登录，账号没有密码。我们把确认链接寄到 tanaka@example.com，点邮件里的链接就申请删除。')
    expect(texts(within(lead).getAllByText((_, element) => element?.tagName === 'B'))).toEqual(['tanaka@example.com'])
    // The board's lines above it are ㉖b's, the notice included.
    expect(screen.getByTestId('deletion-lead')).toHaveTextContent('申请后 14 天删除。')
    expect(texts(screen.getAllByTestId('deletion-notice'))).toEqual([NOTICE.message])
    expect(screen.queryByTestId('account-deletion-start')).toBeNull()
    expect(screen.getByTestId('deletion-mail-send')).toHaveTextContent(/^寄确认邮件$/)
    expect(screen.getByTestId('deletion-wallet')).toHaveTextContent('先去转出学分')
    // The boards' outline pill: a line, no fill, in the dark appearance too (#946's OUTLINE_PILL).
    expect(screen.getByTestId('deletion-wallet')).toHaveClass('bg-transparent', 'dark:bg-transparent')
    await expectAccessible()

    await userEvent.click(screen.getByTestId('deletion-mail-send'))
    const sent = await screen.findByTestId('deletion-mail-sent')
    expect(sent).toHaveAttribute('role', 'status')
    expect(sent).toHaveTextContent('确认邮件已寄到 tanaka@example.com。点邮件里的链接，就申请删除。')
    expect(mailed).toEqual([{ email: 'tanaka@example.com', entry: 'app' }])
    expect(screen.queryByTestId('deletion-mail-lead')).toBeNull()
    expect(screen.queryByTestId('deletion-wallet')).toBeNull()
    expect(screen.getByTestId('deletion-mail-resend')).toHaveTextContent(/^没收到，再寄一次$/)
    expect(screen.getByTestId('deletion-mail-resend')).toHaveClass('bg-transparent', 'dark:bg-transparent')
    await expectAccessible()

    await userEvent.click(screen.getByTestId('deletion-mail-resend'))
    await waitFor(() => expect(mailed).toHaveLength(2))
    expect(screen.getByTestId('deletion-mail-sent')).toBeInTheDocument()
  })

  it('says so when the mail could not be sent (too often), and keeps the button', async () => {
    serve({
      '/api/auth/me': () => json(200, { ...ME, passwordSet: false }),
      '/api/auth/account/deletion': () => json(200, DELETION_OPEN),
      [LINK]: () => json(429, { type: 'about:blank', status: 429, title: 'Too Many Requests',
        violations: [{ field: null, ruleCode: 'RATE_LIMITED', message: '' }] }),
    })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    await userEvent.click(await screen.findByTestId('deletion-mail-send'))
    expect(await screen.findByTestId('deletion-mail-failed')).toHaveTextContent('邮件没有寄出，请稍后再试。')
    expect(screen.getByTestId('deletion-mail-send')).toBeEnabled()
    expect(screen.queryByTestId('deletion-mail-sent')).toBeNull()
  })

  it('㉖b turns into ㉖e when the server answers that this account cannot confirm here', async () => {
    serve({
      '/api/auth/me': () => json(200, { ...ME, passwordSet: true }),
      '/api/auth/account/deletion': (body) => body
        ? json(422, { type: 'about:blank', status: 422, title: 'Unprocessable',
          violations: [{ field: null, ruleCode: 'REAUTHENTICATION_UNAVAILABLE', message: '' }] })
        : json(200, DELETION_OPEN),
    })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    await userEvent.click(await screen.findByTestId('account-deletion-start'))
    await userEvent.click(await screen.findByTestId('account-deletion-confirm'))
    expect(await screen.findByTestId('deletion-mail-lead')).toHaveTextContent('tanaka@example.com')
    expect(screen.queryByTestId('account-deletion-start')).toBeNull()
  })

  it('says so as ㉖b does when the account cannot be deleted here, or the status did not come', async () => {
    serve({ '/api/auth/me': () => json(200, { ...ME, passwordSet: false }),
      '/api/auth/account/deletion': () => json(200, { available: false, pending: null, notices: [] }) })
    window.history.replaceState(null, '', '/account/delete')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('account-deletion-unavailable')).toBeInTheDocument()
    expect(screen.queryByTestId('deletion-mail-send')).toBeNull()
    unmount()

    serve({ '/api/auth/me': () => json(200, { ...ME, passwordSet: false }),
      '/api/auth/account/deletion': () => json(503, { type: 'about:blank', status: 503, title: 'Unavailable' }) })
    render(<App />)
    expect(await screen.findByTestId('account-deletion-error')).toBeInTheDocument()
    expect(screen.queryByTestId('deletion-mail-send')).toBeNull()
  })

  it('once asked by the link, shows ㉖c like any other request', async () => {
    serve({
      '/api/auth/me': () => json(200, { ...ME, passwordSet: false }),
      '/api/auth/account/deletion': () => json(200, { available: true, notices: [],
        pending: { requestedTime: '2026-12-02T05:00:00Z', dueTime: '2026-12-16T05:00:00Z' } }),
    })
    window.history.replaceState(null, '', '/account/delete')
    render(<App />)
    expect(await screen.findByTestId('account-deletion-withdraw')).toHaveTextContent('撤回，不删了')
    expect(screen.queryByTestId('deletion-mail-send')).toBeNull()
  })
})

describe('㉖b the notices\' bold figures', () => {
  // The page's copies of the server's sentences, with the figures marked: word for word the server's messages.
  const properties = (language: string) => Object.fromEntries(readFileSync(join(__dirname,
    `../../../../../backend/quizbuks/src/main/resources/messages_${language}.properties`), 'utf8').split('\n')
    .filter((line) => line.startsWith('erasure.notice.qb.')).map((line) => [line.slice(0, line.indexOf('=')),
      line.slice(line.indexOf('=') + 1)]))

  it('are the server\'s sentences, word for word, in every language', () => {
    for (const language of ['en', 'zh', 'ja'] as const) {
      const lines = (accountMessages[language] as { set: { deletion: { noticeLines: Record<string, string> } } })
        .set.deletion.noticeLines
      for (const [code, name] of Object.entries(NOTICE_LINES)) {
        expect(lines[name].replace(/<\/?b>/g, ''), `${language} ${code}`).toBe(properties(language)[`erasure.notice.${code}`])
      }
    }
  })

  it('leave a sentence that does not read as its copy as it is', () => {
    expect(emphasized('别的说法 120', '你还有 <b>{balance} 平台支付学分</b>。')).toBe('别的说法 120')
  })
})
