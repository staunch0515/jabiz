import type { Browser, Page } from '@playwright/test'
import { boardShot } from './boards'
import { query } from './content'
import { fund } from './wallet'
import { loopCast, minuteJobWaitMs, STEP_TIMEOUT_MS } from './launch-loop'
import { expectSamePage } from './layout'
import { UPRIGHT_VIDEO_FILE, VIDEO_FILE, videoFileAt } from './video-server'
import { decideReview, publicationIdIn, publicationOf } from './publishing'
import {
  expect, expectAccessible, linkIn, mailTo, PASSWORD, prepareQuizbuks, regionOfLocale, rememberParams, run, setControlledParam, signIn,
  test, tokenOf, unique,
} from './support'

/*
 * Q127 E (docs/quizbuks/plans/impl/Q127.md, boards V1–V6): an exposure video on the real system, as its Sponsor does
 * it on the page — chosen under 「发布什么」, a video of the library, the three titles and the Takers booked, with what
 * submitting sets aside as the server prices it (the operator's distribution floor for each Taker); submitted,
 * approved, watched by two Takers, more Takers booked, ended by the Sponsor, and what was not watched given back by
 * the final job. Every amount the page shows is compared with the server's own templates, and the three relations a
 * Sponsor checks by hand hold: set aside = booked x the amount + tax, charged = watched x the amount + tax, and
 * charged + given back = set aside.
 *
 * It keeps a picture of every board in Chinese (V1, V2, V2b, V2c, V2i, V3, V4, V4b, V4q, V5, V6) and of V1, V2 and V4
 * in Japanese and English, and measures on each that no text is cut or runs out of its box or the window, and that
 * the changes of state on a page (the account short, the invited list, the top-up's quote) move nothing.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const VIDEO = 'https://www.youtube.com/shorts/dQw4w9WgXcQ'
const TITLES = { zh: '采茶的一个早晨', ja: '茶摘みの朝', en: 'A morning of tea picking' }
const LEADS = { zh: '清晨五点上山，跟着采茶人摘一芽两叶。', ja: '朝五時に山へ。茶摘みの人と一芯二葉を摘みます。',
  en: 'Up the hill at five, picking a bud and two leaves.' }
const LOCALES = { zh: 'zh-CN', ja: 'ja-JP', en: 'en-US' } as const
type Language = keyof typeof LOCALES

/** The digits of an amount or a count as the page writes it, whatever the language groups them with. */
const digits = (text: string | null) => (text ?? '').replace(/[^\d]/g, '')

/**
 * What does not fit on the page now: the page wider than the window, a box that cuts its text (hidden overflow with
 * more inside), a button or a link whose words run out of it, or anything drawn past the window's right edge.
 */
async function fitProblems(page: Page, where: string): Promise<string[]> {
  const found = await page.evaluate(() => {
    const problems: string[] = []
    const doc = document.documentElement
    if (doc.scrollWidth > doc.clientWidth) problems.push(`the page is ${doc.scrollWidth - doc.clientWidth}px wider than the window`)
    const name = (el: Element) => el.getAttribute('data-testid') ?? `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}"`
    for (const el of document.querySelectorAll<HTMLElement>('#root *, [role=dialog] *, [role=alertdialog] *')) {
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      // Read to screen readers only, or scrolled on purpose.
      if (el.closest('.sr-only, [aria-hidden=true], iframe, video')) continue
      const text = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
      if (!text) continue
      if (box.right > window.innerWidth + 1 || box.left < -1) problems.push(`${name(el)} is drawn outside the window`)
      // A line cut with an ellipsis on purpose (a name that may be any length) is not a fault.
      if (style.textOverflow !== 'ellipsis' && (style.overflowX === 'hidden' || style.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) {
        problems.push(`${name(el)} cuts its text (${el.scrollWidth - el.clientWidth}px)`)
      }
      // Its words inside the nearest box that is drawn (a button, a pill, a card).
      const frame = el.closest('button, a, [role=radio], [data-slot=badge]') as HTMLElement | null
      if (frame) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const words = range.getBoundingClientRect()
        const outer = frame.getBoundingClientRect()
        if (words.width > 0 && (words.right > outer.right + 1 || words.left < outer.left - 1
          || words.bottom > outer.bottom + 1 || words.top < outer.top - 1)) {
          problems.push(`${name(el)} runs out of ${name(frame)}`)
        }
      }
    }
    return [...new Set(problems)]
  })
  return found.map((problem) => `${where}: ${problem}`)
}

/** The page settled: no request under way, two frames drawn. */
async function settled(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}

/** A signed-in Sponsor's window in a language (the browser's, which the sign-in saves to the account: D99). */
async function desk(browser: Browser, language: Language, email: string, base = '/sponsor/',
  viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: LOCALES[language],
    timezoneId: 'Asia/Tokyo', viewport })
  await regionOfLocale(context, LOCALES[language])
  const page = await context.newPage()
  // The players are pages of another site: answered here, so that no picture waits for the network.
  await page.route(/https:\/\/(www\.youtube(-nocookie)?\.com|i\.ytimg\.com|img\.youtube\.com)\/.*/, (route) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><html lang="en"><title>Player</title><body style="background:#000"></body></html>' }))
  await signIn(page, base, email)
  return { page, close: () => context.close() }
}

/** The heights of the four figures at the top of the running publication: the same boxes in every language. */
async function figureBoxes(page: Page) {
  const boxes: Record<string, number> = {}
  for (const id of ['video-planned', 'video-watched', 'video-left', 'video-days']) {
    boxes[id] = Math.round((await page.getByTestId(id).boundingBox())?.height ?? 0)
  }
  return boxes
}

/**
 * 「追加人数」 keeps its size: from open and empty, to a number typed and priced, to the most the field takes. At 1440
 * and 1024, and once more with every letter set wider apart (other machines' fonts are wider than this one's, and a
 * sentence that fits here wraps there).
 */
async function topUpKeepsItsSize(page: Page, language: Language) {
  const before = page.viewportSize()!
  for (const width of [1440, 1024]) {
    for (const wide of [false, true]) {
      await page.setViewportSize({ width, height: 900 })
      const style = wide ? await page.addStyleTag({ content: '* { letter-spacing: 0.08em !important; }' }) : null
      await page.getByTestId('video-top-up').click()
      await expect(page.getByTestId('video-top-up-dialog')).toBeVisible()
      await settled(page)
      const total = page.getByTestId('video-top-up-total')
      await expectSamePage(page, `video top-up (${language}${wide ? ', wider letters' : ''}): typed and priced`, async () => {
        await page.getByTestId('video-top-up-additional').fill('10')
        await expect(total).toHaveText(/220/, { timeout: 30_000 })
        await settled(page)
        // The most the field takes: nine digits (refused or short, whichever the server says; the box is the same).
        await page.getByTestId('video-top-up-additional').fill('999999999')
        await expect(total).not.toHaveText(/220/, { timeout: 30_000 })
        await page.waitForTimeout(600)
        await settled(page)
      }, { root: '[data-testid=video-top-up-dialog]', changing: ['[data-testid=video-top-up-quote]',
        '[data-testid=video-top-up-account]', '[data-testid=video-top-up-confirm]',
        '[data-testid=video-top-up-additional]'] })
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('video-top-up-dialog')).toBeHidden()
      await style?.evaluate((node) => (node as HTMLElement).remove())
    }
  }
  await page.setViewportSize(before)
  await settled(page)
}

test('an exposure video: drafted, reviewed, watched, more booked, ended, the rest returned; the boards in three languages',
  async ({ browser, request }) => {
    // The grace after the end, then the first final job (every minute here).
    const graceSec = 60
    const settledWithinMs = minuteJobWaitMs(graceSec * 1_000)
    test.setTimeout(3 * STEP_TIMEOUT_MS + settledWithinMs)
    const { sora, operator, rin, kai } = await loopCast(request)
    const restore = await rememberParams(request, [
      { key: 'qb.exposure.billing.enabled', absent: 'false' },
      { key: 'qb.exposure.final.end-grace-sec', absent: '3600' },
    ])
    const problems: string[] = []
    const opened: { close: () => Promise<void> }[] = []
    try {
      await setControlledParam(request, 'qb.exposure.billing.enabled', 'true')
      await setControlledParam(request, 'qb.exposure.final.end-grace-sec', String(graceSec),
        { type: 'numeric', precision: 5, scale: 0 })
      // Her operator's lead prices a start between 20 and 100: a Taker who watched costs the floor, 20.
      await run(request, operator.operatorToken, 'QB_OPERATOR_DISTRIBUTION_PRICE_SET', { rate: '0.0100',
        unitFloor: '20.0000', unitCeiling: '100.0000', minimumDeposit: 500, reason: 'Exposure video' })
      const UNIT = 20
      // Two videos in her library: the one she uses and another, so that the picker lists more than one.
      await run(request, sora.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: '一片叶子背后的山', language: 'zh',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 380 })
      await run(request, sora.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: TITLES.zh, language: 'zh', url: VIDEO,
        durationSec: 48 })
      const account = async () => {
        const [w] = await query(request, sora.token, 'qb.sponsor.wallet', {})
        return { spendable: Number(w.cashBalance) + Number(w.feeCreditBalance), held: Number(w.prepaymentHeld) }
      }
      // Her platform fee account: what the fee is set aside from.
      await fund(request, sora.token, 5000)
      const before = await account()

      // ---- V1 发布什么, V2c 选视频, V2 the draft ----
      const zh = await desk(browser, 'zh', sora.email)
      opened.push(zh)
      const page = zh.page
      await page.goto('/sponsor/publications/new')
      await expect(page.getByTestId('publication-kind-VIDEO')).toBeVisible()
      await settled(page)
      await boardShot(page, 'V1 发布什么 (zh)', 'V1-zh-1440.png')
      problems.push(...await fitProblems(page, 'V1 zh'))
      await page.getByTestId('publication-kind-VIDEO').click()
      await expect(page.getByTestId('video-publication-editor')).toBeVisible()
      await page.getByTestId('video-pick').click()
      await expect(page.getByTestId('video-picker-item').first()).toBeVisible()
      await page.getByTestId('video-picker-item').filter({ hasText: TITLES.zh }).click()
      await expect(page.getByTestId('video-picker-use')).toBeEnabled()
      await settled(page)
      await boardShot(page, 'V2c 选视频 (zh)', 'V2c-zh-1440.png')
      problems.push(...await fitProblems(page, 'V2c zh'))
      await page.getByTestId('video-picker-use').click()
      await expect(page.getByTestId('video-chosen')).toHaveAttribute('data-chosen', 'true')
      for (const language of ['zh', 'ja', 'en'] as const) {
        await page.getByTestId(`video-title-${language}`).fill(TITLES[language])
        await page.getByTestId(`video-lead-${language}`).fill(LEADS[language])
      }
      await page.getByTestId('video-views').fill('20')
      // Saved, and priced by the server: 20 Takers at 20, tax 40, 440 set aside.
      await expect(page.getByTestId('video-fee-total-amount')).toHaveText(/440/, { timeout: 30_000 })
      expect(digits(await page.getByTestId('video-fee-distribution-amount').textContent())).toBe(String(20 * UNIT))
      expect(digits(await page.getByTestId('video-fee-tax-amount').textContent())).toBe('40')
      await expect(page.getByTestId('video-fee-distribution')).toContainText(String(UNIT))
      await expect(page.getByTestId('video-funds')).toHaveAttribute('data-short', 'false')
      await expect(page.getByTestId('video-check-ready')).toBeVisible()
      const publicationId = publicationIdIn(page)
      const drafted = await publicationOf(request, sora.token, publicationId)
      expect(drafted).toEqual(expect.objectContaining({ status: 'DRAFT', form: 'VIDEO', viewsPlanned: 20 }))
      await settled(page)
      await boardShot(page, 'V2 编辑曝光视频 (zh)', 'V2-zh-1440.png', { fullPage: true })
      problems.push(...await fitProblems(page, 'V2 zh'))
      await expectAccessible(page, 'sponsor exposure video draft')

      // ---- V2b the account short: the same page, only the amounts and the account's line change ----
      await page.getByTestId('editor-section-views').scrollIntoViewIfNeeded()
      await expectSamePage(page, 'video draft: the account short', async () => {
        await page.getByTestId('video-views').fill('20000')
        await expect(page.getByTestId('video-funds')).toHaveAttribute('data-short', 'true', { timeout: 30_000 })
        await settled(page)
      }, { changing: ['[data-testid=video-fees]', '[data-testid=video-funds]', '[data-testid=video-reach]',
        '[data-testid=video-views]', '[data-testid=editor-outline]', '[data-testid=editor-section-check]',
        '[data-testid=publication-saved-at]', '[data-testid=video-preview-aside]'],
      // The test system's badge is the platform's, drawn over the page's corner: not a part of this page.
      ignore: ['[data-testid=environment-badge]'] })
      await expect(page.getByTestId('video-funds-topup')).toBeVisible()
      await expect(page.getByTestId('publication-check-submit')).toBeDisabled()
      await boardShot(page, 'V2b 账户不够 (zh)', 'V2b-zh-1440.png', { fullPage: true })
      problems.push(...await fitProblems(page, 'V2b zh'))
      await page.getByTestId('video-views').fill('20')
      await expect(page.getByTestId('video-funds')).toHaveAttribute('data-short', 'false', { timeout: 30_000 })
      await expect(page.getByTestId('video-fee-total-amount')).toHaveText(/440/)

      // ---- V2i 只给我邀请的人 ----
      await page.getByTestId('editor-section-audience').scrollIntoViewIfNeeded()
      await page.getByTestId('publication-audience-INVITED').click()
      await expect(page.getByTestId('video-invited')).toBeVisible()
      await settled(page)
      await boardShot(page, 'V2i 只给我邀请的人 (zh)', 'V2i-zh-1440.png', { fullPage: true })
      problems.push(...await fitProblems(page, 'V2i zh'))
      await page.getByTestId('publication-audience-PUBLIC').click()
      await expect(page.getByTestId('publication-conditions')).toBeVisible()
      await expect(page.getByTestId('video-check-ready')).toBeVisible({ timeout: 30_000 })

      // ---- Submitted: V5 审核中, then approved ----
      await expect(page.getByTestId('publication-check-submit')).toBeEnabled({ timeout: 30_000 })
      await page.getByTestId('publication-check-submit').click()
      await page.getByRole('alertdialog').getByRole('button').last().click()
      await expect(page.getByTestId('video-publication')).toBeVisible({ timeout: 30_000 })
      const [held] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId }))
        .filter((row) => row.purpose === 'EXPOSURE')
      expect(held).toEqual(expect.objectContaining({ status: 'OPEN', amount: 440 }))
      const submitted = await publicationOf(request, sora.token, publicationId)
      if (submitted.status === 'PENDING_REVIEW') {
        await expect(page.getByTestId('video-publication')).toHaveAttribute('data-status', 'PENDING_REVIEW')
        await expect(page.getByTestId('video-frozen-value')).toHaveText(/440/)
        await expect(page.getByTestId('publication-withdraw')).toBeVisible()
        await settled(page)
        await boardShot(page, 'V5 审核中 (zh)', 'V5-review-zh-1440.png', { fullPage: true })
        problems.push(...await fitProblems(page, 'V5 review zh'))
        await decideReview(request, sora.token, publicationId, 'APPROVE')
      }
      await expect.poll(async () => (await publicationOf(request, sora.token, publicationId)).status,
        { message: 'the video is live', timeout: 30_000 }).toBe('LIVE')

      // ---- Two Takers watch it: V4 进行中 ----
      for (const watcher of [rin, kai]) {
        const reported = await run(request, watcher.token, 'QB_VIDEO_VIEW_REPORT', { publicationId, surface: 'MODE',
          seconds: 60, timer: 'PLAYER' })
        expect(reported.outcome, JSON.stringify(reported)).toBe('COUNTED')
      }
      await page.goto(`/sponsor/publications/${publicationId}`)
      await expect(page.getByTestId('video-publication')).toHaveAttribute('data-status', 'LIVE')
      await expect(page.getByTestId('video-watched-value')).toHaveText('2')
      await expect(page.getByTestId('video-planned-value')).toHaveText('20')
      await expect(page.getByTestId('video-left-value')).toHaveText('18')
      // No end was given: the page says so, though the server keeps the longest run as its end.
      await expect(page.getByTestId('video-days-value')).toHaveText('—')
      const days = page.getByTestId('video-daily-row')
      await expect(days).toHaveCount(1)
      await expect(days.first()).toContainText('今天')
      await expect(days.first()).toContainText('2')
      await expect(page.getByTestId('video-line-fees')).toContainText('440')
      await expect(page.getByTestId('video-line-fees')).toContainText(String(UNIT))
      await settled(page)
      await boardShot(page, 'V4 进行中的曝光视频 (zh)', 'V4-zh-1440.png', { fullPage: true })
      problems.push(...await fitProblems(page, 'V4 zh'))
      await expectAccessible(page, 'sponsor exposure video, live')
      const boxes: Partial<Record<Language, Record<string, number>>> = { zh: await figureBoxes(page) }

      // ---- V4b 追加人数: the quote is the server's; typing moves nothing in the dialog ----
      await topUpKeepsItsSize(page, 'zh')
      await page.getByTestId('video-top-up').click()
      const dialog = page.getByTestId('video-top-up-dialog')
      await expect(dialog).toBeVisible()
      await page.getByTestId('video-top-up-additional').fill('10')
      await expect(page.getByTestId('video-top-up-total')).toHaveText(/220/, { timeout: 30_000 })
      await settled(page)
      await expect(page.getByTestId('video-top-up-account')).toHaveAttribute('data-short', 'false')
      await boardShot(page, 'V4b 追加人数 (zh)', 'V4b-zh-1440.png')
      problems.push(...await fitProblems(page, 'V4b zh'))
      await page.getByTestId('video-top-up-confirm').click()
      await expect(dialog).toBeHidden({ timeout: 30_000 })
      await expect(page.getByTestId('video-planned-value')).toHaveText('30')
      await expect(page.getByTestId('video-left-value')).toHaveText('28')
      await expect(page.getByTestId('video-line-fees')).toContainText('660')
      // True after a top-up too: what is set aside so far, not 「提交时冻结」 (part of it was set aside just now).
      await expect(page.getByTestId('video-line-fees')).toContainText('已冻结')
      await expect(page.getByTestId('video-line-fees')).not.toContainText('提交时冻结')
      const [raised] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId }))
        .filter((row) => row.purpose === 'EXPOSURE')
      expect(raised).toEqual(expect.objectContaining({ status: 'OPEN', amount: 660 }))
      expect((await account()).held).toBe(before.held + 660)

      // ---- V4q 给这条视频加上题目 ----
      await page.getByTestId('video-add-questions').click()
      await expect(page.getByTestId('new-quiz-dialog')).toBeVisible()
      await expect(page.getByTestId('new-quiz-title')).toHaveValue(TITLES.zh)
      await settled(page)
      await boardShot(page, 'V4q 给这条视频加上题目 (zh)', 'V4q-zh-1440.png')
      problems.push(...await fitProblems(page, 'V4q zh'))
      await page.getByTestId('new-quiz-create').click()
      await expect(page).toHaveURL(/\/sponsor\/quizzes\/[0-9a-f-]{36}/, { timeout: 30_000 })
      const live = await publicationOf(request, sora.token, publicationId)
      expect(String(live.questionsQuizId)).toMatch(/^[0-9a-f-]{36}$/)
      expect(page.url()).toContain(String(live.questionsQuizId))
      // Asked again, it is the same draft: nothing is made twice.
      expect(await run(request, sora.token, 'QB_VIDEO_PUBLICATION_ADD_QUESTIONS', { publicationId, title: 'Again',
        kind: 'QUIZ' })).toEqual({ quizId: live.questionsQuizId, created: false })

      // ---- V3 the list ----
      await page.goto('/sponsor/publications')
      const row = page.locator(`[data-testid=publication-row][data-publication="${publicationId}"]`)
      await expect(row).toHaveAttribute('data-kind', 'VIDEO')
      await expect(row.getByTestId('publication-answered')).toContainText('2')
      // It gave no end date: the row says what its page says, not the end the server keeps (a year out).
      await expect(row.getByTestId('publication-when')).toHaveText('人数看满时结束')
      await settled(page)
      await boardShot(page, 'V3 发布列表 (zh)', 'V3-zh-1440.png')
      problems.push(...await fitProblems(page, 'V3 zh'))

      // ---- Japanese and English: V1, V2 (a second draft of the same video), V4 ----
      const second = await run(request, sora.token, 'QB_PUBLICATION_COPY', { publicationId })
      const draftId = String(second.publicationId)
      for (const language of ['ja', 'en'] as const) {
        const other = await desk(browser, language, sora.email)
        opened.push(other)
        const p = other.page
        await p.goto('/sponsor/publications/new')
        await expect(p.getByTestId('publication-kind-VIDEO')).toBeVisible()
        await expect(p.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
        await settled(p)
        await boardShot(p, `V1 (${language})`, `V1-${language}-1440.png`)
        problems.push(...await fitProblems(p, `V1 ${language}`))
        await p.goto(`/sponsor/publications/${draftId}`)
        await expect(p.getByTestId('video-publication-editor')).toBeVisible()
        await expect(p.getByTestId('video-fee-total-amount')).toHaveText(/\d/, { timeout: 30_000 })
        await settled(p)
        await boardShot(p, `V2 (${language})`, `V2-${language}-1440.png`, { fullPage: true })
        problems.push(...await fitProblems(p, `V2 ${language}`))
        await p.goto(`/sponsor/publications/${publicationId}`)
        await expect(p.getByTestId('video-watched-value')).toHaveText('2')
        await expect(p.getByTestId('video-line-fees')).toContainText('660')
        await settled(p)
        await boardShot(p, `V4 (${language})`, `V4-${language}-1440.png`, { fullPage: true })
        problems.push(...await fitProblems(p, `V4 ${language}`))
        boxes[language] = await figureBoxes(p)
        // 「追加人数」 in this language: its rows as wide and as high.
        await topUpKeepsItsSize(p, language)
        await p.getByTestId('video-top-up').click()
        await p.getByTestId('video-top-up-additional').fill('10')
        await expect(p.getByTestId('video-top-up-total')).toHaveText(/220/, { timeout: 30_000 })
        await settled(p)
        problems.push(...await fitProblems(p, `V4b ${language}`))
        await p.keyboard.press('Escape')
      }
      // The four figures are the same boxes in the three languages.
      expect(boxes.ja).toEqual(boxes.zh)
      expect(boxes.en).toEqual(boxes.zh)

      // ---- V6 on the phone: the row of the Sponsor's page in the Taker app, and its last days ----
      // The same address continues at the app: its mailed link joins it to the app's entry (D84).
      const asked = await request.post('/api/auth/email-link', { data: { email: sora.email, entry: 'app', locale: 'en' } })
      expect(asked.status(), await asked.text()).toBe(202)
      const mailed = await mailTo(request, sora.email, /link/i)
      const linkToken = linkIn(mailed.text, '/auth/email-link').searchParams.get('token')!
      const joined = await request.post('/api/auth/email-link/confirm', { data: { token: linkToken } })
      expect(joined.status(), await joined.text()).toBe(200)
      const appToken = await tokenOf(request, sora.email, PASSWORD, 'app')
      await run(request, appToken, 'QB_PROFILE_SAVE', { displayName: 'Sora', countryCode: 'JP', preferredCurrency: 'JPY' })
      const phone = await desk(browser, 'zh', sora.email, '/taker/', { width: 390, height: 844 })
      opened.push(phone)
      await phone.page.goto('/taker/my-sponsor')
      const mine = phone.page.getByTestId('my-sponsor-publication').filter({ hasText: TITLES.zh })
      await expect(mine).toHaveAttribute('data-status', 'LIVE')
      await expect(mine.getByTestId('my-sponsor-counts')).toContainText('2')
      await expect(mine.getByTestId('my-sponsor-counts')).toContainText('28')
      // 「最近 7 天」: the day and those who watched, nothing else.
      await mine.getByTestId('my-sponsor-week').locator('summary').click()
      const week = mine.getByTestId('my-sponsor-week-table')
      await expect(week.locator('tbody tr')).toHaveCount(1)
      await expect(week.locator('tbody tr')).toContainText('2')
      await expect(week.locator('thead th')).toHaveCount(2)
      await settled(phone.page)
      await boardShot(phone.page, 'V6 手机上的一行 (zh)', 'V6-zh-390.png', { fullPage: true })
      problems.push(...await fitProblems(phone.page, 'V6 zh'))
      await mine.getByTestId('my-sponsor-pause').click()
      await phone.page.getByRole('alertdialog').getByRole('button').last().click()
      await expect(mine).toHaveAttribute('data-status', 'PAUSED')
      await mine.getByTestId('my-sponsor-resume').click()
      await phone.page.getByRole('alertdialog').getByRole('button').last().click()
      await expect(mine).toHaveAttribute('data-status', 'LIVE')

      // ---- Ended by the Sponsor: V5 已结束, and what was not watched comes back ----
      await page.goto(`/sponsor/publications/${publicationId}`)
      await page.getByTestId('publication-end-now').click()
      await page.getByRole('alertdialog').getByRole('button').last().click()
      await expect(page.getByTestId('video-publication')).toHaveAttribute('data-status', 'ENDED', { timeout: 30_000 })
      await expect(page.getByTestId('publication-copy')).toBeVisible()
      await expect.poll(async () => {
        const [prepaid] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId }))
          .filter((item) => item.purpose === 'EXPOSURE')
        return prepaid?.status
      }, { message: 'the rest is given back by the final job', timeout: settledWithinMs, intervals: [5_000] })
        .toBe('RELEASED')
      const [figures] = await query(request, sora.token, 'qb.sponsor.video-publication', { publicationId })
      // Two watched at 20 and tax 4; 660 was set aside, so 616 came back.
      expect(Number(figures.views)).toBe(2)
      expect(Number(figures.frozen)).toBe(660)
      expect(Number(figures.charged)).toBe(2 * UNIT + 4)
      expect(Number(figures.released)).toBe(660 - 44)
      const [closed] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId }))
        .filter((item) => item.purpose === 'EXPOSURE')
      expect(Number(closed.charged)).toBe(44)
      expect(Number(closed.released)).toBe(616)
      const after = await account()
      expect(after.held).toBe(before.held)
      expect(after.spendable).toBe(before.spendable - 44)
      await page.reload()
      await expect(page.getByTestId('video-refund-value')).toHaveText('616')
      await expect(page.getByTestId('video-left-value')).toHaveText('28')
      await expect(page.getByTestId('video-watched-value')).toHaveText('2')
      await expect(page.getByTestId('video-state-notice')).toContainText('28')
      await settled(page)
      await boardShot(page, 'V5 已结束 (zh)', 'V5-ended-zh-1440.png', { fullPage: true })
      problems.push(...await fitProblems(page, 'V5 ended zh'))
      await expectAccessible(page, 'sponsor exposure video, ended')

      expect(problems, 'nothing is cut or runs out of its box in the three languages').toEqual([])
    } finally {
      for (const window of opened) await window.close().catch(() => undefined)
      await restore()
    }
  })

test('an operator without a distribution price: the draft says why it cannot be submitted', async ({ browser, request }) => {
  test.setTimeout(STEP_TIMEOUT_MS)
  const { sora } = await loopCast(request)
  const restore = await rememberParams(request, [{ key: 'qb.exposure.billing.enabled', absent: 'false' }])
  const windows: { close: () => Promise<void> }[] = []
  try {
    await setControlledParam(request, 'qb.exposure.billing.enabled', 'true')
    const asset = await run(request, sora.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: unique('Clip '),
      language: 'en', url: VIDEO, durationSec: 48 })
    const saved = await run(request, sora.token, 'QB_VIDEO_PUBLICATION_SAVE', { assetId: asset.assetId,
      titles: TITLES, leads: LEADS, regions: [], audience: 'PUBLIC', placement: 'FEED', endAt: null, viewsPlanned: 20 })
    // The funds check refuses it, as the submission would.
    const refused = await request.post('/api/processes/QB_PUBLICATION_FUNDS_CHECK/latest', {
      headers: { Authorization: `Bearer ${sora.token}` }, data: { publicationId: saved.publicationId } })
    expect(refused.status(), await refused.text()).toBe(422)
    expect(await refused.text()).toContain('QB_PUBLICATION_VIDEO_PRICE_MISSING')
    const texts: Record<Language, RegExp> = { zh: /还没有定价.*运营商/, ja: /まだ設定されていない.*運営パートナー/,
      en: /no price yet.*operator/ }
    for (const language of ['zh', 'ja', 'en'] as const) {
      const window = await desk(browser, language, sora.email)
      windows.push(window)
      await window.page.goto(`/sponsor/publications/${saved.publicationId}`)
      await expect(window.page.getByTestId('video-check-views')).toContainText(texts[language], { timeout: 30_000 })
      await expect(window.page.getByTestId('publication-check-submit')).toBeDisabled()
      expect(await fitProblems(window.page, `no price ${language}`)).toEqual([])
    }
  } finally {
    for (const window of windows) await window.close().catch(() => undefined)
    await restore()
  }
})

/*
 * The walk of 2026-12-28 (6): a portrait file stored by pasting its link was registered as landscape, and read 「横」
 * on the draft, the detail and the review. The page reads the file's own shape before the link is saved (a real
 * 90×160 file here), the library keeps it and the draft copies it; a file that lies across stays 「横」.
 */
test('a pasted video file is registered with its own shape: a portrait file reads 竖', async ({ browser, request }) => {
  test.setTimeout(STEP_TIMEOUT_MS)
  const { sora } = await loopCast(request)
  const window = await desk(browser, 'zh', sora.email)
  try {
    const { page } = window
    for (const [file, shape, vertical] of [[UPRIGHT_VIDEO_FILE, '竖视频', true], [VIDEO_FILE, '横视频', false]] as const) {
      const saved = await run(request, sora.token, 'QB_VIDEO_PUBLICATION_SAVE', { titles: { zh: unique('竖拍 ') } })
      const publicationId = String(saved.publicationId)
      await page.goto(`/sponsor/publications/${publicationId}`)
      await page.getByTestId('video-pick').click()
      const dialog = page.getByTestId('video-picker')
      await dialog.getByTestId('video-picker-tab-paste').click()
      // Its own address each run: the library holds a link once.
      const link = `${file}?v=${unique('')}`.replace(/\s/g, '')
      await videoFileAt(page, link, vertical)
      await dialog.getByTestId('video-link').fill(link)
      await dialog.getByTestId('video-link-name').fill(unique('文件 '))
      await dialog.getByTestId('video-picker-use').click()
      await expect(dialog).toBeHidden({ timeout: 30_000 })
      await expect(page.getByTestId('video-chosen-sub')).toContainText(shape)
      // Saved with the draft: the server copied the library's shape.
      await expect.poll(async () => {
        const checked = await run(request, sora.token, 'QB_PUBLICATION_CHECK', { publicationId })
        return (checked.video as { url?: string; vertical?: boolean } | null)?.vertical ?? null
      }, { timeout: 30_000 }).toBe(vertical)
    }
  } finally {
    await window.close().catch(() => undefined)
  }
})
