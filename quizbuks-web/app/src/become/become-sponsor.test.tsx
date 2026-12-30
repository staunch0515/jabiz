import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import type { AttemptResult, PublicationView } from '../qb/play'
import { shareNext, rememberShareNext } from '../share/share'
import { becomeSponsorHref, becomeSponsorOf, maskedAddress, pushCodeOf, trialKeyOf, type BecomeSponsorState } from './api'

const TRIAL = 'ab'.repeat(24)
import { BecomeSponsorPage } from './BecomeSponsorPage'
import { BecomeSponsorAbove, leadsToBecomeSponsor, pushLinkOf, pushLinkTarget } from './SignedOut'
import { ResultPage } from '../pages/ResultPage'
import { noteVideoShape } from '../qb/videoShape'

/*
 * Q124: the boards ㉕+ (BecomeSponsorRef), ㉕+a (BecomeSponsorApp), ㉕+b (BecomeSponsorSignIn), ㉕+c
 * (BecomeSponsorStopped), ㉕+d (BecomeSponsorPassed), ㉕+e (BecomeSponsorMailSent), ㉕+f (BecomeSponsorFailed) and ㉕+g
 * (AlreadySponsor) of the taker prototype v263 as assertions, in their words. The 1,000 is the frozen amount the
 * template gives (the parameter's value), never written in. The boards write it 「¥1,000」 with 「不是学分」 beside it:
 * the owner, 2026-12-28 (「平台收的费用一律不写「¥」」, and 「可以。」 to these two places), has it in Kudos with
 * 「只能用来付平台费」 (registered in docs/quizbuks/prototypes.md).
 */

const readBecomeSponsor = vi.hoisted(() => vi.fn())
const readBecomeSponsorGrant = vi.hoisted(() => vi.fn())
const sendSponsorLink = vi.hoisted(() => vi.fn())
const readPushCode = vi.hoisted(() => vi.fn())
const readPublication = vi.hoisted(() => vi.fn())
const readAttemptResult = vi.hoisted(() => vi.fn())
const startAttempt = vi.hoisted(() => vi.fn())
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), readBecomeSponsor,
  readBecomeSponsorGrant, sendSponsorLink, readPushCode }))
vi.mock('../qb/play', async (original) => ({ ...(await original<typeof import('../qb/play')>()), readPublication,
  readAttemptResult, startAttempt }))
vi.mock('@jabiz/client', async (original) => ({ ...(await original<typeof import('@jabiz/client')>()),
  useAuth: () => ({ email: 'ann@gmail.com', userId: 'u1' }) }))

/** The board's quiz: 怎样成为发起方, 5 questions of 10 points, 40 to pass, 5 minutes, a 3:20 video. */
const QUIZ = {
  publicationId: 'p-gate', name: '怎样成为发起方', sponsorCompany: '好好学习吧平台官方', sponsorAvatar: null, cover: null, video: null, videoDurationSec: 200, questionCount: 5,
  pickCount: null, fullScore: 50, passScore: 40, timeLimitSec: 300,
} as unknown as PublicationView

const state = (over: Partial<BecomeSponsorState> = {}): BecomeSponsorState => ({
  ...becomeSponsorOf({ gated: true, publicationId: 'p-gate', operatorName: '东京学习推进社', operatorReason: 'PUSH',
    codeGiven: true, codeActive: true, codeOperatorName: '东京学习推进社' }),
  ...over,
})

const result = (score: number, passed: boolean): AttemptResult => ({
  attemptId: 'a1', publicationId: 'p-gate', status: 'SUBMITTED', kind: 'QUIZ', name: '怎样成为发起方', score, fullScore: 50,
  passScore: 40, passed, startedAt: '2026-12-13T05:02:20Z', submittedAt: '2026-12-13T05:05:00Z', serverTime: '2026-12-13T05:06:00Z',
  questions: [1, 2, 3, 4, 5].map((no) => ({ no })), result: [1, 2, 3, 4, 5].map((no) => ({ no, selected: [1],
    correct: no * 10 <= score ? [1] : [2], points: no * 10 <= score ? 10 : 0 })),
}) as unknown as AttemptResult

let client: QueryClient
function draw(ui: ReactNode, search = '') {
  window.history.replaceState(null, '', `/become-sponsor${search}`)
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  readPublication.mockResolvedValue(QUIZ)
  readBecomeSponsorGrant.mockResolvedValue(1000)
  readAttemptResult.mockResolvedValue(result(50, true))
  sendSponsorLink.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.sessionStorage.clear()
})

describe('the push code in the address (decision 3: never on the device)', () => {
  it('reads ?op= in capitals; anything else is no code anyone has', () => {
    expect(pushCodeOf('?op=k7m2p9q4rt')).toEqual({ given: true, code: 'K7M2P9Q4RT' })
    expect(pushCodeOf('')).toEqual({ given: false, code: null })
    expect(pushCodeOf('?op=')).toEqual({ given: false, code: null })
    expect(pushCodeOf('?op=a%20b')).toEqual({ given: true, code: null })
    expect(becomeSponsorHref('K7M2P9Q4RT')).toBe('/become-sponsor?op=K7M2P9Q4RT')
    expect(becomeSponsorHref(null)).toBe('/become-sponsor')
    // Q124 §1.6: a prospecting trial's key goes on with the code (48 hexadecimal digits, else dropped).
    expect(trialKeyOf(`?op=K7&src=${TRIAL}`)).toBe(TRIAL)
    expect(trialKeyOf('?src=abc')).toBeNull()
    expect(becomeSponsorHref('K7M2P9Q4RT', TRIAL)).toBe(`/become-sponsor?op=K7M2P9Q4RT&src=${TRIAL}`)
    expect(becomeSponsorHref(null, TRIAL)).toBe(`/become-sponsor?src=${TRIAL}`)
  })
  it('leads /r/<code> to becoming a Sponsor with the code', () => {
    expect(pushLinkOf('/r/K7M2P9Q4RT')).toBe('K7M2P9Q4RT')
    expect(pushLinkOf('/r/')).toBeNull()
    expect(pushLinkOf('/result/a1')).toBeNull()
    expect(pushLinkTarget('k7m2p9q4rt')).toBe('/become-sponsor?op=K7M2P9Q4RT')
    expect(pushLinkTarget('k7m2p9q4rt', `?src=${TRIAL}`)).toBe(`/become-sponsor?op=K7M2P9Q4RT&src=${TRIAL}`)
  })
  it('keeps the way back through the welcome step in this tab only, as a share link\'s', () => {
    rememberShareNext('/become-sponsor?op=K7M2P9Q4RT')
    expect(shareNext()).toBe('/become-sponsor?op=K7M2P9Q4RT')
    rememberShareNext(`/become-sponsor?op=K7M2P9Q4RT&src=${TRIAL}`)
    expect(shareNext()).toBe(`/become-sponsor?op=K7M2P9Q4RT&src=${TRIAL}`)
    rememberShareNext('/become-sponsor?op=K7M2P9Q4RT&x=//evil')
    expect(shareNext()).toBeNull()
    expect(leadsToBecomeSponsor('/become-sponsor?op=K7')).toBe(true)
    expect(leadsToBecomeSponsor('/become-sponsored')).toBe(false)
    expect(window.localStorage.length).toBe(0)
  })
  it('shows the address as the board does: a***@gmail.com', () => {
    expect(maskedAddress('ann@gmail.com')).toBe('a***@gmail.com')
    expect(maskedAddress(null)).toBe('')
  })
})

describe('㉕+ with a code, ㉕+a without', () => {
  it('㉕+: the band, the brand, the title, the box with the operator and the frozen credit, the four rules', async () => {
    readBecomeSponsor.mockResolvedValue(state())
    const { container } = draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    expect(await screen.findByTestId('become-sponsor-ref')).toHaveTextContent(/^由 东京学习推进社 推荐$/)
    // v277 ㉕+: the quiz's Sponsor, the official one as any other: its round picture and company, "发起方入驻".
    const publisher = await screen.findByTestId('become-sponsor-publisher')
    expect(publisher).toHaveTextContent(/好好学习吧平台官方发起方入驻$/)
    expect(within(publisher).getByTestId('sponsor-initial')).toHaveClass('rounded-full')
    expect(within(publisher).queryByTestId('brand-mark')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^怎样成为发起方$/)
    expect(screen.getByText('发起方能做什么、要准备什么、审核怎么走、奖励怎么发。')).toBeInTheDocument()
    expect(screen.getByTestId('become-sponsor-operator')).toHaveTextContent(
      '成为 东京学习推进社 的发起方合格后去电脑上填入驻资料，审核一般 1–2 个工作日。')
    expect(await screen.findByTestId('become-sponsor-grant')).toHaveTextContent(
      '第一次合格，送平台费赠送额度 1,000 学分入驻审核通过后到账，只能用来付平台费。')
    expect(readBecomeSponsorGrant).toHaveBeenCalled()
    const rules = await screen.findByTestId('become-sponsor-rules')
    expect(within(rules).getByTestId('become-sponsor-rule-questions')).toHaveTextContent('题目5 题，题目与选项都乱序，每题 10 分')
    expect(within(rules).getByTestId('become-sponsor-rule-pass')).toHaveTextContent('合格40 分（满分 50）')
    expect(within(rules).getByTestId('become-sponsor-rule-time')).toHaveTextContent('时限5 分钟，点开始即计时')
    expect(within(rules).getByTestId('become-sponsor-rule-chances')).toHaveTextContent('机会没合格可以重看视频、再挑战')
    // The values at the right, the grey labels at the left (justify-content: space-between, as ②c).
    expect(within(rules).getByTestId('become-sponsor-rule-time')).toHaveClass('justify-between')
    expect(rules.querySelectorAll('dd.text-right')).toHaveLength(4)
    // Each row of the box has its icon: a flag before whose Sponsor, a gift before the credit.
    expect(screen.getByTestId('become-sponsor-operator').querySelector('svg.lucide-flag')).not.toBeNull()
    expect(screen.getByTestId('become-sponsor-grant').querySelector('svg.lucide-gift')).not.toBeNull()
    expect(screen.getByTestId('become-sponsor-start')).toHaveTextContent('开始挑战')
    expect(document.body).not.toHaveTextContent('学分 1,000')
    await expectAccessible(container)
  })

  it('starts the attempt with the code of the address', async () => {
    readBecomeSponsor.mockResolvedValue(state())
    startAttempt.mockReturnValue(new Promise(() => {}))
    draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    await userEvent.click(await screen.findByTestId('become-sponsor-start'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0]![0]).toBe('p-gate')
    expect(startAttempt.mock.calls[0]![4]).toBe('K7M2P9Q4RT')
  })

  it('starts and retries in the language the quiz is shown in, not its main one', async () => {
    readPublication.mockResolvedValue({ ...QUIZ, displayLanguage: 'ja' })
    readBecomeSponsor.mockResolvedValue(state())
    startAttempt.mockReturnValue(new Promise(() => {}))
    draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    await userEvent.click(await screen.findByTestId('become-sponsor-start'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0]![2]).toBe('ja')
    cleanup()
    startAttempt.mockClear()
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'a1', attemptStatus: 'SUBMITTED', round: 1 }))
    readAttemptResult.mockResolvedValue(result(30, false))
    draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    const retry = await screen.findByTestId('become-sponsor-retry')
    await waitFor(() => expect(readPublication).toHaveBeenCalledWith(expect.objectContaining({ country: null })))
    await userEvent.click(retry)
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0]![2]).toBe('ja')
  })

  it('starts the attempt with a prospecting trial\'s key of the address too (Q124 §1.6)', async () => {
    readBecomeSponsor.mockResolvedValue(state())
    startAttempt.mockReturnValue(new Promise(() => {}))
    draw(<BecomeSponsorPage country="JP" />, `?op=K7M2P9Q4RT&src=${TRIAL}`)
    await userEvent.click(await screen.findByTestId('become-sponsor-start'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0]![4]).toBe('K7M2P9Q4RT')
    expect(startAttempt.mock.calls[0]![5]).toBe(TRIAL)
  })

  it('㉕+a: no band, the title 怎样成为发起方, the box says 成为发起方 (no name); the start sends no code', async () => {
    readBecomeSponsor.mockResolvedValue(state({ codeGiven: false, codeActive: false, codeOperatorName: null,
      operatorName: '好好学习吧官方', operatorReason: 'PLATFORM', operatorPlatform: true }))
    startAttempt.mockReturnValue(new Promise(() => {}))
    draw(<BecomeSponsorPage country="JP" />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^怎样成为发起方$/)
    expect(screen.queryByTestId('become-sponsor-ref')).toBeNull()
    expect(screen.getByTestId('become-sponsor-operator')).toHaveTextContent(/^成为发起方合格后/)
    expect(screen.getByTestId('become-sponsor-operator')).not.toHaveTextContent('好好学习吧官方')
    await userEvent.click(screen.getByTestId('become-sponsor-start'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0]![4]).toBeNull()
  })

  it('2026-12-24: plays an upright video file 9:16 at the left, an across one 16:9', async () => {
    readBecomeSponsor.mockResolvedValue(state())
    noteVideoShape('https://videos.example.com/gate/up.mp4', 1080, 1920)
    readPublication.mockResolvedValue({ ...QUIZ, video: 'https://videos.example.com/gate/up.mp4', videoVertical: false })
    draw(<BecomeSponsorPage country="JP" />)
    const video = await screen.findByTestId('become-sponsor-video')
    expect(video).toHaveAttribute('data-vertical', 'true')
    expect(video).toHaveClass('aspect-[9/16]', 'w-full', 'max-w-[287px]')
    cleanup()
    noteVideoShape('https://videos.example.com/gate/across.mp4', 1920, 1080)
    readPublication.mockResolvedValue({ ...QUIZ, video: 'https://videos.example.com/gate/across.mp4', videoVertical: true })
    draw(<BecomeSponsorPage country="JP" />)
    const across = await screen.findByTestId('become-sponsor-video')
    expect(across).not.toHaveAttribute('data-vertical')
    expect(across).toHaveClass('aspect-video')
  })

  it('says nothing of a credit when the grants are off (0)', async () => {
    readBecomeSponsor.mockResolvedValue(state())
    readBecomeSponsorGrant.mockResolvedValue(0)
    draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    await screen.findByTestId('become-sponsor-rules')
    await waitFor(() => expect(readBecomeSponsorGrant).toHaveBeenCalled())
    expect(screen.queryByTestId('become-sponsor-grant')).toBeNull()
  })

  it('an attempt under way is continued, even when its code was stopped since', async () => {
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'a1', attemptStatus: 'IN_PROGRESS', codeActive: false,
      codeOperatorName: null }))
    draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    expect(await screen.findByTestId('become-sponsor-start')).toHaveTextContent('继续挑战')
  })
})

describe('㉕+c a stopped code', () => {
  it('says the link no longer works and leads home', async () => {
    readBecomeSponsor.mockResolvedValue(state({ codeActive: false, codeOperatorName: null }))
    const { container } = draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    expect(await screen.findByTestId('become-sponsor-stopped-title')).toHaveTextContent(/^此链接已停用$/)
    expect(screen.getByText('请联系推荐你的运营商，要一个新的二维码或链接。')).toBeInTheDocument()
    expect(screen.getByTestId('become-sponsor-home')).toHaveTextContent(/^去首页$/)
    expect(screen.queryByTestId('become-sponsor-start')).toBeNull()
    await expectAccessible(container)
  })
  it('a code of no shape anyone has is answered the same way', async () => {
    readBecomeSponsor.mockResolvedValue(state({ codeGiven: false }))
    draw(<BecomeSponsorPage country="JP" />, '?op=%E2%80%94')
    expect(await screen.findByTestId('become-sponsor-stopped')).toBeInTheDocument()
  })
})

describe('㉕+d passed, ㉕+e mailed', () => {
  it('㉕+d: the score, whose Sponsor, the credit, the way on to a computer, "看答案解析"', async () => {
    readBecomeSponsor.mockResolvedValue(state({ passed: true, attemptId: 'a1', attemptStatus: 'SUBMITTED',
      passedAt: '2026-12-13T05:05:00Z', round: 1 }))
    const { container } = draw(<BecomeSponsorPage country="JP" />)
    expect(await screen.findByTestId('become-sponsor-score')).toHaveTextContent('50 / 50 分 · 合格')
    expect(screen.getByTestId('become-sponsor-score-line')).toHaveTextContent('答对 5 题 · 40 分合格 · 用时 2分40秒')
    expect(screen.getByTestId('become-sponsor-quiz-name')).toHaveTextContent('怎样成为发起方')
    expect(screen.getByTestId('become-sponsor-operator')).toHaveTextContent('你已通过将成为 东京学习推进社 的发起方。')
    expect(screen.getByTestId('become-sponsor-operator').querySelector('svg.lucide-check')).not.toBeNull()
    expect(await screen.findByTestId('become-sponsor-grant')).toHaveTextContent('平台费赠送额度 1,000 学分入驻审核通过后到账，只能用来付平台费。')
    expect(readBecomeSponsorGrant).toHaveBeenCalledWith('2026-12-13T05:05:00Z')
    const computer = screen.getByTestId('become-sponsor-computer')
    expect(computer).toHaveTextContent('下一步：在电脑上开通要填公司信息、上传证明，电脑上更方便。')
    expect(screen.getByTestId('become-sponsor-mail')).toHaveTextContent('发到我的邮箱，在电脑上打开')
    expect(computer).toHaveTextContent('或者在电脑的浏览器里打开')
    expect(screen.getByTestId('become-sponsor-site-address')).toHaveTextContent(/\/sponsor$/)
    expect(screen.getByTestId('become-sponsor-copy')).toHaveTextContent('复制')
    expect(screen.getByTestId('become-sponsor-same-email')).toHaveTextContent('用同一个邮箱 a***@gmail.com 登录。')
    expect(screen.getByTestId('become-sponsor-review')).toHaveTextContent(/^看答案解析$/)
    await expectAccessible(container)
  })

  it('㉕+e: mailed, where to and how long it works, and "再寄一次"', async () => {
    readBecomeSponsor.mockResolvedValue(state({ passed: true, attemptId: 'a1', attemptStatus: 'SUBMITTED',
      passedAt: '2026-12-13T05:05:00Z' }))
    draw(<BecomeSponsorPage country="JP" />)
    await userEvent.click(await screen.findByTestId('become-sponsor-mail'))
    expect(sendSponsorLink).toHaveBeenCalledTimes(1)
    expect(await screen.findByTestId('become-sponsor-sent')).toHaveTextContent(
      '已寄到 a***@gmail.com在电脑上打开这封邮件，点「打开发起方」。链接 30 分钟内有效，只能用一次。')
    expect(screen.queryByTestId('become-sponsor-mail')).toBeNull()
    await userEvent.click(screen.getByTestId('become-sponsor-resend'))
    expect(screen.getByTestId('become-sponsor-resend')).toHaveTextContent('再寄一次')
    await waitFor(() => expect(sendSponsorLink).toHaveBeenCalledTimes(2))
  })

  it('says why when the join or the mail is refused, and keeps the button for another try', async () => {
    readBecomeSponsor.mockResolvedValue(state({ passed: true, attemptId: 'a1', attemptStatus: 'SUBMITTED',
      passedAt: '2026-12-13T05:05:00Z' }))
    sendSponsorLink.mockRejectedValueOnce(new Error('Pass the quiz first'))
    const { container } = draw(<BecomeSponsorPage country="JP" />)
    await userEvent.click(await screen.findByTestId('become-sponsor-mail'))
    expect(await screen.findByTestId('become-sponsor-mail-error')).toBeInTheDocument()
    expect(screen.queryByTestId('become-sponsor-sent')).toBeNull()
    expect(screen.getByTestId('become-sponsor-mail')).toBeEnabled()
    await expectAccessible(container)
  })
})

describe('㉕+f not passed', () => {
  it('the score, how far from passing, "再挑战" and "重看视频"', async () => {
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'a1', attemptStatus: 'SUBMITTED', round: 1 }))
    readAttemptResult.mockResolvedValue(result(30, false))
    startAttempt.mockReturnValue(new Promise(() => {}))
    const { container } = draw(<BecomeSponsorPage country="JP" />)
    expect(await screen.findByTestId('become-sponsor-score')).toHaveTextContent('30 / 50 分 · 没合格')
    expect(screen.getByTestId('become-sponsor-gap')).toHaveTextContent(
      '差 10 分合格可以重看视频，再挑战一次；次数不限，每次的题目与选项都重新乱序。')
    expect(screen.getByTestId('become-sponsor-retry')).toHaveTextContent(/^再挑战$/)
    expect(screen.getByTestId('become-sponsor-rewatch')).toHaveTextContent(/^重看视频$/)
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('become-sponsor-retry'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    // Without a code in the address the next round carries the last one's (the server's): the page sends none.
    expect(startAttempt.mock.calls[0]![4] ?? null).toBeNull()
  })
  it('"再挑战" sends the code the page was opened with: the code scanned decides (decision 3)', async () => {
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'a1', attemptStatus: 'SUBMITTED', round: 1 }))
    readAttemptResult.mockResolvedValue(result(30, false))
    startAttempt.mockReturnValue(new Promise(() => {}))
    draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    await userEvent.click(await screen.findByTestId('become-sponsor-retry'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0]![4]).toBe('K7M2P9Q4RT')
  })
  it('"重看视频" shows the video and the rules again, with the start', async () => {
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'a1', attemptStatus: 'EXPIRED', round: 2, codeGiven: false }))
    readAttemptResult.mockResolvedValue(result(0, false))
    draw(<BecomeSponsorPage country="JP" />)
    await userEvent.click(await screen.findByTestId('become-sponsor-rewatch'))
    expect(await screen.findByTestId('become-sponsor-intro')).toBeInTheDocument()
    expect(screen.getByTestId('become-sponsor-start')).toHaveTextContent('开始挑战')
  })
})

describe('㉕+g a Sponsor already', () => {
  it('whose Sponsor, that the work is on a computer, the mail and the address', async () => {
    readBecomeSponsor.mockResolvedValue(state({ sponsorStatus: 'APPROVED', operatorReason: 'ASSIGNED' }))
    const { container } = draw(<BecomeSponsorPage country="JP" />, '?op=K7M2P9Q4RT')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^你已经是 东京学习推进社 的发起方$/)
    expect(screen.getByTestId('become-sponsor-ref')).toHaveTextContent('由 东京学习推进社 推荐')
    expect(screen.getByText('发起方的事在电脑上办：出题、发布、看效果。')).toBeInTheDocument()
    expect(screen.getByTestId('become-sponsor-mail')).toBeInTheDocument()
    expect(screen.getByTestId('become-sponsor-site')).toBeInTheDocument()
    expect(screen.queryByTestId('become-sponsor-start')).toBeNull()
    await expectAccessible(container)
  })
})

describe('㉕+b the sign-in on the way', () => {
  it('"登录后就能挑战", the card with who recommended, and the way back with no scholar first', async () => {
    readPushCode.mockResolvedValue({ active: true, operatorName: '东京学习推进社' })
    draw(<BecomeSponsorAbove next="/become-sponsor?op=K7M2P9Q4RT" />)
    const card = await screen.findByTestId('signin-become-sponsor')
    expect(readPushCode).toHaveBeenCalledWith('K7M2P9Q4RT')
    expect(card).toHaveTextContent('登录后就能挑战')
    expect(screen.getByTestId('signin-become-sponsor-title')).toHaveTextContent(/^怎样成为发起方$/)
    expect(screen.getByTestId('signin-become-sponsor-meta')).toHaveTextContent(/官方 · 由 东京学习推进社 推荐$/)
    expect(card).toHaveTextContent('登录完回到这里，直接开始挑战；不用先成为学者。')
  })
})

describe('the result of the gate quiz', () => {
  it('is the page of becoming a Sponsor (㉕+d ㉕+f), not the ordinary result', async () => {
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'a1', attemptStatus: 'SUBMITTED', round: 1 }))
    readAttemptResult.mockResolvedValue(result(30, false))
    draw(<ResultPage attemptId="a1" />)
    await waitFor(() => expect(window.location.pathname).toBe('/become-sponsor'))
    expect(readBecomeSponsor).toHaveBeenCalledWith(null)
  })
  it('leaves another quiz\'s result alone', async () => {
    readBecomeSponsor.mockResolvedValue(state({ attemptId: 'other', attemptStatus: 'SUBMITTED' }))
    readAttemptResult.mockResolvedValue({ ...result(30, false), publicationId: 'p-else' })
    window.history.replaceState(null, '', '/result/a1')
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><ResultPage attemptId="a1" /></QueryClientProvider>)
    expect(await screen.findByTestId('result')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/result/a1')
  })
})
