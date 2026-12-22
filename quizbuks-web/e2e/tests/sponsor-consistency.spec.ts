import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { fundedSponsor } from './play'
import { allowRewardMethods, livePublication } from './publishing'
import { expect, prepareQuizbuks, run, signIn, test, unique, verifiedUser } from './support'

/*
 * S-5 (canvas MoDRs v1796630019-7cc7: S1a, S5, S6a, S11, S30–32, S33, S7 today): one figure, one source, on the real
 * application (no route mocks). 今天's 「发起方资料还差 N 项」 is the profile card's 「还差 N 项」 and its 「N / 6」; the
 * public page's phone preview lists the live publications S10 counts before the page is published; a reward method
 * is applied for (Q125b, S30–32; no 「去挑战」); ＋新建 has 技能 and 成就; the name menu carries the board's lines;
 * S11 shows the start page Takers will see; S5 has three steps while the gate is off; S1a names Google only when the
 * entry offers it. (The expired counter claim is pinned by PrizeQueueIT: it needs a clock 10 minutes on.)
 * Screenshots at 1440 and 390, light and dark, for the pull request's table.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A quiz of two one-point questions, in Chinese, with its first version. */
async function quiz(request: APIRequestContext, token: string, title: string) {
  const made = await run(request, token, 'QB_QUIZ_SAVE', { title, intro: '茶山的知识。', language: 'zh', timeLimitSec: 300,
    shuffleQuestions: false })
  const quizId = made.quizId as string
  for (let no = 1; no <= 2; no++) {
    await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: `第 ${no} 题`, points: 1,
      options: [{ text: '对', correct: true }, { text: '错' }] })
  }
  const version = await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  return { quizId, versionId: version.versionId as string }
}

async function shot(page: Page, file: string) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.mouse.move(0, 0)
  await animationsSettled(page)
  const path = test.info().outputPath(file)
  await page.screenshot({ path, fullPage: true })
  await test.info().attach(file, { path, contentType: 'image/png' })
}

async function shots(page: Page, name: string, ready: () => Promise<void>) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await ready()
      await shot(page, `${name}-${width}-${scheme}.png`)
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.emulateMedia({ colorScheme: 'light' })
}

test.describe('S-5: one figure, one source, on the Sponsor pages (zh)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } })

  test('今天, 发起方资料, the preview, the methods, ＋新建, the name menu and S11 agree', async ({ page, request }) => {
    test.setTimeout(420_000)
    const sponsor = await fundedSponsor(request, '云岭茶舍（S5）')
    await allowRewardMethods(request, sponsor.token, ['PLATFORM'])
    const base = unique('S5 ')
    const made = await quiz(request, sponsor.token, `${base}一片叶子背后的山`)
    await livePublication(request, sponsor.token, made.quizId, `${base}台地茶和古树茶`)
    const draft = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: made.versionId,
      name: `${base}冷泡入门` })
    await signIn(page, '/sponsor/', sponsor.email)

    // 1c: the same count on 今天 and on the profile card (approved, nothing else set up: 1 / 6, 还差 5).
    await page.goto('/sponsor/home')
    const todo = page.getByTestId('todo-profileMissing')
    await expect(todo).toBeVisible()
    const left = Number(await todo.getAttribute('data-count'))
    expect(left).toBeGreaterThan(0)
    await expect(todo).toContainText(`发起方资料还差 ${left} 项`)
    await todo.click()
    await expect(page).toHaveURL(/\/sponsor\/company(\/profile)?$/)
    await expect(page.getByTestId('company-setup-count')).toHaveText(`${6 - left} / 6`)
    await expect(page.getByTestId('company-setup')).toContainText(`还差 ${left} 项`)

    // 1d (Q125b, S30–32 replace the challenge's 「去挑战」): cash is applied for, never opened by a challenge.
    const cash = page.getByTestId('company-method-SPONSOR_CASH')
    await expect(cash.getByTestId('company-method-SPONSOR_CASH-go')).toHaveCount(0)
    await expect(cash.getByTestId('company-method-SPONSOR_CASH-state')).toHaveText('没有开通')
    await expect(cash.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveText('申请开通')
    await shots(page, 'S30-company', async () => {
      await expect(page.getByTestId('company-setup-count')).toBeVisible()
    })

    // 1b: the page is not published, and the preview still lists the live publication.
    await page.goto('/sponsor/company/page')
    const preview = page.getByTestId('s33-preview')
    await expect(preview.getByTestId('s33-preview-challenge')).toHaveCount(1)
    await expect(preview.getByTestId('s33-preview-challenge')).toContainText(`${base}台地茶和古树茶`)
    // P15: a week to go is 「还有 N 天 · 20 学分」 as board S33 writes it (whole days, as the start page counts them).
    await expect(preview.getByTestId('s33-preview-challenge-when')).toHaveText(/^还有\s[67]\s天\s·\s20\s学分$/)
    await page.goto('/sponsor/publications')
    await expect(page.getByTestId('publication-filter-live-count')).toHaveText('1')
    // S10's draft row (冷泡入门, no condition): what is left does not name 受众.
    const draftLeft = page.getByTestId('publication-answered').filter({ hasText: '还差' })
    await expect(draftLeft.first()).toBeVisible()
    await expect(draftLeft.filter({ hasText: '受众' })).toHaveCount(0)
    await shots(page, 'S10-publications', async () => {
      await expect(draftLeft.first()).toBeVisible()
    })
    await page.goto('/sponsor/company/page')
    await shots(page, 'S33-page', async () => {
      await expect(page.getByTestId('s33-preview-challenge')).toHaveCount(1)
    })

    // 3: ＋新建 as board S6a.
    await page.goto('/sponsor/home')
    await page.getByTestId('global-create').click()
    const create = page.getByRole('menu')
    await expect(create.getByRole('menuitem')).toHaveCount(5)
    await expect(create.getByTestId('global-create-notice')).toContainText('通知')
    await expect(create.getByTestId('global-create-skill')).toContainText('技能')
    await expect(create.getByTestId('global-create-achievement')).toContainText('成就')
    await shot(page, 'S6a-create-1440-light.png')
    await page.keyboard.press('Escape')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByTestId('global-create').click()
    await expect(create.getByRole('menuitem')).toHaveCount(5)
    await shot(page, 'S6a-create-1440-dark.png')
    await page.emulateMedia({ colorScheme: 'light' })
    await create.getByTestId('global-create-achievement').click()
    await expect(page).toHaveURL(/\/sponsor\/skills\/achievements\?achievement=new$/)

    // 4: the name menu as board S6m (v1797876738-93cf): the Sponsor's row and the person's row name the two groups;
    // each entry one line, its explanation behind an ⓘ, the bubble to the left of the menu while the entry is
    // highlighted; only the background changes.
    await page.goto('/sponsor/home')
    await page.getByTestId('avatar-menu-open').click()
    const menu = page.getByTestId('avatar-menu')
    await expect(page.getByTestId('avatar-menu-arrow')).toHaveText('▴')
    await expect(menu.getByTestId('name-menu-sponsor-name')).toHaveText('云岭茶舍（S5）')
    await expect(menu.getByTestId('sponsor-user-name')).not.toHaveText('我')
    await expect(menu.locator('[title]')).toHaveCount(0)
    await expect(menu.getByTestId('name-menu-page')).toHaveAccessibleDescription('学者看到的你：编辑、预览、统计')
    await expect(menu.getByTestId('name-menu-profile')).toHaveAccessibleDescription('基本信息、企业认证、奖励方式与功能的开通')
    await expect(menu.getByTestId('avatar-account')).toHaveAccessibleDescription('密码、通行密钥、登录设备')
    await expect(menu.getByTestId('name-menu-page')).toHaveAccessibleName('公开主页')
    await expect(menu.getByTestId('sign-out')).toHaveText('退出')
    const library = menu.getByTestId('name-menu-library')
    // Measure once the menu's open animation (zoom-in) has finished: mid-animation boxes are scaled.
    await animationsSettled(page)
    const before = await library.boundingBox()
    const infoBefore = await menu.getByTestId('name-menu-library-info').boundingBox()
    await expect(menu.getByTestId('name-menu-library-tip')).toBeHidden()
    await library.hover()
    const tip = menu.getByTestId('name-menu-library-tip')
    await expect(tip).toBeVisible()
    await expect(tip).toHaveText('视频、文章、图片、奖品卡片和常用文字')
    await animationsSettled(page)
    expect(await library.boundingBox()).toEqual(before)
    expect(await menu.getByTestId('name-menu-library-info').boundingBox()).toEqual(infoBefore)
    // The bubble stands outside the menu, on its left.
    const menuBox = (await menu.boundingBox())!
    const tipBox = (await tip.boundingBox())!
    expect(tipBox.x + tipBox.width).toBeLessThan(menuBox.x)
    await shot(page, 'S6m-name-menu-1440-light.png')
    await page.keyboard.press('Escape')

    // 7: S11, the start page Takers will see beside the draft.
    await page.goto(`/sponsor/publications/${draft.publicationId as string}`)
    const aside = page.getByTestId('publication-draft-aside')
    await expect(aside.getByTestId('start-page-panel-time')).toHaveText('时间还没设')
    await expect(aside.getByTestId('start-page-panel-prize')).toHaveText('奖励还没设')
    await expect(aside.getByTestId('start-page-panel-note')).toHaveText('对应学者端 ② 开始答题页')
    // 谁能看、谁能答 with no condition (saved without regions): 「所有学者」, ✓, and not in 「还差」 (board S11).
    await expect(page.getByTestId('outline-audience').getByRole('img')).toHaveAccessibleName('已完成')
    await expect(page.getByTestId('publication-todo')).toContainText('还差')
    await expect(page.getByTestId('publication-todo')).not.toContainText('受众')
    await shots(page, 'S11-draft', async () => {
      await expect(page.getByTestId('start-page-panel')).toBeVisible()
    })
  })

  test('S5 has three steps while the gate is off (the terms first), and S1a names no Google without a Google sign-in', async ({ page,
    request }) => {
    test.setTimeout(240_000)
    await page.goto('/sponsor/login')
    await expect(page.getByTestId('signin-taker-account')).toContainText('密码照旧')
    await expect(page.getByTestId('signin-taker-account')).not.toContainText('Google')
    await shots(page, 'S1a-signin', async () => {
      await expect(page.getByTestId('signin-taker-account')).toBeVisible()
    })

    const email = await verifiedUser(request, 'sponsor', 'Chen')
    await signIn(page, '/sponsor/', email)
    await expect(page).toHaveURL(/\/sponsor\/apply$/)
    await expect(page.getByTestId('apply-steps').getByRole('listitem')).toHaveCount(3)
    // Q124: without a gate quiz, no step ① 在手机上答题; the terms are ① and the details ②.
    await expect(page.getByTestId('apply-step-passed')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: /^① 发起方条款（第 \d+ 版）$/ })).toBeVisible()
    await expect(page.getByTestId('apply-step-company')).toContainText('② 公司资料')
    await shots(page, 'S5-apply', async () => {
      await expect(page.getByTestId('apply-steps')).toBeVisible()
    })
  })
})
