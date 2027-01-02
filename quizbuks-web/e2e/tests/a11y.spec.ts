import type { APIRequestContext, Page } from '@playwright/test'
import { signInAdmin, submittedPublication } from './admin'
import { bookingMonthOf, expectOverviewAccounts } from './finance'
import { completeQuiz, sponsor } from './content'
import { operatorWithLead, signInOperatorDesk, sponsorOfOperator } from './operators'
import { approvedSponsor, livePublication, openSection, saveAndCheck } from './publishing'
import { rewardingPublication, startAttempt, submitRight } from './transactions'
import { fundedSponsor, takerInJapan } from './wallet'
import { contentAdmin, legalAdmin, publishVersion } from './legal'
import {
  accessibleInBoth,
  adminToken,
  expect,
  expectAccessible,
  insert,
  openArea,
  PASSWORD,
  prepareQuizbuks,
  rows,
  run,
  searchPublications,
  setAppearance,
  signIn,
  signOut,
  takerArea,
  test,
  tokenOf,
  unique,
  verifiedUser, openTakerArea,
  openTakerSettings,
  address,
} from './support'

/**
 * WCAG 2.2 A and AA on every page of the QuizBuks front ends (docs/quizbuks/plans/QP-pages.md section 6), in the light
 * and the dark appearance, at a phone's width for the app (it is designed for 430 px) and a desktop's for both.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The widest screen F-F1's rule is checked on (F-F3d): a main button is still beside its title. */
const WIDE_SCREEN = 1920

/** A taker with a complete profile, signed in at the app. */
async function takerWithProfile(page: Page, request: APIRequestContext) {
  const email = await verifiedUser(request, 'app', 'Aiko')
  const token = await tokenOf(request, email, PASSWORD, 'app')
  await run(request, token, 'QB_PROFILE_SAVE', { displayName: 'Aiko', countryCode: 'JP', preferredCurrency: 'JPY' })
  await signIn(page, '/taker/', email)
  await expect(page.getByTestId('home')).toBeVisible()
}

for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`the app's pages pass axe (${appearance})`, async ({ page, request }) => {
    await setAppearance(page, appearance)
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      const size = `${width}px`
      // A first visit of the root: the sign-in (㉞), no introduction (T3).
      await page.goto('/taker/')
      await expect(page.getByTestId('intro')).toHaveCount(0)
      // One "continue" for signing in and signing up (Q113f-2).
      await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible()
      await page.goto('/taker/login')
      await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible()
      if (appearance === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
      else await expect(page.locator('html')).not.toHaveClass(/dark/)
      // Not configured as production: every page says it is a test system (platform 16zd), the title too.
      await expect(page.getByTestId('environment-badge')).toContainText('Test system, not the production system')
      await expect(page).toHaveTitle(/^\[TEST\] /)
      await expectAccessible(page, at(`app sign-in ${size}`))
      // Its second step, alike for every address: the link is on its way, the password on the same step.
      await page.getByTestId('continue-email').fill(address('a11y'))
      await page.getByTestId('continue-form').locator('button[type="submit"]').click()
      await expect(page.getByTestId('continue-link-sent')).toBeVisible()
      await expectAccessible(page, at(`app continue, link sent ${size}`))
      await page.getByTestId('continue-use-password').click()
      await expect(page.getByTestId('continue-password')).toBeVisible()
      await expectAccessible(page, at(`app continue, password ${size}`))
      await page.goto('/taker/password-reset')
      await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
      await expectAccessible(page, at(`app password reset ${size}`))
      // A token nobody issued: the page checks it on opening and says at once that it cannot be used (platform D89).
      await page.goto('/taker/auth/verify-email?entry=app&token=not-a-real-token')
      await expect(page.getByTestId('verify-state')).toBeVisible()
      await expect(page.getByTestId('verify-start')).toHaveCount(0)
      await expectAccessible(page, at(`app verification link ${size}`))
      // The app's own unsubscribe page (platform decision D52); without a token it says the link is no good.
      await page.goto('/taker/mail/unsubscribe')
      await expect(page.getByTestId('unsubscribe-state')).toHaveAttribute('data-state', 'invalid')
      await expectAccessible(page, at(`app unsubscribe ${size}`))
    }

    // Signed in without a profile: the welcome page (the address is verified, so the form is open).
    await page.setViewportSize({ width: 390, height: 844 })
    const email = await verifiedUser(request, 'app', 'Ren')
    await signIn(page, '/taker/', email)
    await expect(page.getByTestId('profile-form')).toBeVisible()
    await expect(page.getByTestId('profile-country')).not.toBeEmpty()
    await expectAccessible(page, at('app welcome'))
    // The country's sheet (Q121f, board ㉟c).
    await page.getByTestId('profile-country').click()
    await expect(page.getByTestId('country-sheet')).toBeVisible()
    await expectAccessible(page, at('app country picker'))
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('country-sheet')).toHaveCount(0)
    // F-F4: the welcome step has no menu; board ㉟b (T3): nor 退出登录, signing up is finished there.
    await expect(page.getByTestId('app-menu')).toHaveCount(0)
    await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
    await expect(page.getByTestId('sign-out')).toHaveCount(0)
    await signOut(page)

    await takerWithProfile(page, request)
    await expect(page.getByTestId('environment-badge')).toBeVisible()
    await expectAccessible(page, at('app home'))
    // T1 ⑮: the profile, then the settings (a page per part, Q56) and the sign-in and security page.
    await openTakerArea(page, 'me')
    await expect(page.getByTestId('profile-numbers')).toBeVisible()
    await expectAccessible(page, at('app profile'))
    await openTakerSettings(page)
    await expectAccessible(page, at('app settings'))
    await page.getByTestId('account-menu-security').click()
    await expect(page.getByTestId('sign-in').first()).toBeVisible()
    await expectAccessible(page, at('app account security'))
    await page.setViewportSize({ width: 1280, height: 900 })
    await expectAccessible(page, at('app account security 1280px'))

    // F-F4: every area with its tabs, and the pages of "Me" that are new, at a phone's and a desktop's width.
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      for (const [path, name] of [
        ['/taker/history', 'app answered'],
        ['/taker/history/prizes', 'app to collect'],
        ['/taker/scan/pass', 'app show my pass'],
        ['/taker/conversations', 'app conversations'],
        ['/taker/account', 'app me'],
        ['/taker/account/blocks', 'app blocks and topics'],
        ['/taker/account/preferences', 'app settings'],
      ]) {
        await page.goto(path)
        // Q120a: a first-level page's name is for assistive technology only on a phone.
        await expect(page.locator('[data-slot="page-title"]').first()).toBeAttached()
        await page.waitForLoadState('networkidle')
        await expectAccessible(page, at(`${name} ${width}px`))
      }
    }
  })

  test(`the Sponsor console's pages pass axe (${appearance})`, async ({ page, request }) => {
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/sponsor/login')
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
    await expect(page.getByTestId('environment-badge')).toContainText('test')
    await expectAccessible(page, at('sponsor sign-in'))
    await page.goto('/sponsor/signup')
    await expect(page.getByRole('button', { name: 'Create the account' })).toBeVisible()
    await expectAccessible(page, at('sponsor sign-up'))
    await page.goto('/sponsor/auth/password-reset?entry=sponsor')
    // The Sponsor pages' fields are labelled above their boxes (17zz42).
    await expect(page.getByLabel('E-mail address', { exact: true })).toBeVisible()
    await expectAccessible(page, at('sponsor password reset'))
    await page.goto('/sponsor/mail/unsubscribe')
    await expect(page.getByTestId('unsubscribe-state')).toHaveAttribute('data-state', 'invalid')
    await expectAccessible(page, at('sponsor unsubscribe'))

    const email = await verifiedUser(request, 'sponsor', 'Sam')
    await signIn(page, '/sponsor/', email)
    // Q119h, Q124 (boards S5a S5b): not approved yet, the console leads to the application: the terms, then the details.
    await expect(page.getByTestId('apply-terms-step')).toBeVisible()
    await expect(page.getByTestId('apply-terms-text')).toBeVisible()
    // The details (S5b) and the review (S5c) once the terms are accepted: become-sponsor-apply.spec.ts (accepting here
    // would take away the refusal of the onboarding form below).
    await expectAccessible(page, at('sponsor application'))
    await page.goto('/sponsor/company/basics')
    await expect(page.getByTestId('onboarding-form')).toBeVisible()
    // Disabled until the terms in effect are read: checked once it has faded in, not half-way (contrast).
    await expect(page.getByTestId('onboarding-submit')).toBeEnabled()
    await expectAccessible(page, at('sponsor onboarding'))
    // The refusal of a form without the terms, next to its fields.
    await page.getByTestId('onboarding-company').fill('Access Co')
    await page.getByTestId('onboarding-submit').click()
    await expect(page.locator('form .text-destructive').first()).toBeVisible()
    await expectAccessible(page, at('sponsor onboarding refused'))
    // F-F3, Q119a: the home and every area of the top row, each with its first tab, then the pages under the name.
    await openArea(page, 'home')
    await expect(page.getByTestId('today-status')).toBeVisible()
    // F-F3b: the list of what needs the Sponsor is part of the page; before the approval only the application's row
    // (S1, board D1b).
    await expect(page.getByTestId('todo')).toBeVisible()
    await expect(page.getByTestId('todo').locator('[data-testid^="todo-onboarding"]')).toHaveCount(1)
    await expectAccessible(page, at('sponsor home'))
    // Q60a-2: the sponsor's page editor, a section of the hub since Q65b (no "My page" in the menu).
    await expect(page.getByRole('link', { name: 'My page' })).toHaveCount(0)
    for (const [area, ready] of [['quizzes', 'quiz-list'], ['publications', 'publication-list'],
      ['skills', 'skills-page'], ['scholars', 'prizes-page']] as const) {
      await openArea(page, area)
      await expect(page.getByTestId('page-title')).toBeVisible()
      await expect(page.getByTestId(ready)).toBeVisible()
      // The counter's 全屏 button fades in from disabled when the counter code arrives; axe run during that fade reads
      // the half-faded label as too faint (CI, #1033). Checked once the code is there.
      if (area === 'scholars') await expect(page.getByTestId('counter-fullscreen')).toBeEnabled()
      await expectAccessible(page, at(`sponsor area ${area}`))
    }
    // Q119a: the Takers' other tabs, the quizzes' media and texts.
    await openArea(page, 'scholars', 'notices')
    await expect(page.getByTestId('notices-page')).toBeVisible()
    await expectAccessible(page, at('sponsor scholars notices'))
    await openArea(page, 'company', 'library')
    await expect(page.getByTestId('assets-page')).toBeVisible()
    await expectAccessible(page, at('sponsor company library'))
    // The money area's accounts (Q119f, board S25; the Kudos wallet only with Kudos), the platform fee account's and
    // the AI credit's detail pages under them, and its other tabs.
    await openArea(page, 'money')
    await expect(page.getByTestId('money-accounts')).toBeVisible()
    await expect(page.getByTestId('money-card-fee')).toBeVisible()
    await expectAccessible(page, at('sponsor money accounts'))
    // The detail pages have no entry on the accounts page (board S25); still reached by to-dos and links elsewhere.
    await page.goto('/sponsor/money/account')
    await expect(page.getByTestId('page-tab-accounts')).toHaveAttribute('aria-current', 'page')
    await expectAccessible(page, at('sponsor money account'))
    await page.goto('/sponsor/money/ai')
    await expect(page).toHaveURL(/\/sponsor\/money\/ai$/)
    await expectAccessible(page, at('sponsor money ai'))
    for (const tab of ['transactions', 'bills']) {
      await page.getByTestId(`page-tab-${tab}`).click()
      await expect(page.getByTestId('page-tab-' + tab)).toHaveAttribute('aria-current', 'page')
      await expectAccessible(page, at(`sponsor money ${tab}`))
    }
    // Q119g (S30–S32): "Sponsor profile" under the Sponsor's name, the head and the row of the Sponsor's tabs.
    await openArea(page, 'company', 'profile')
    await expect(page.getByTestId('company-review-status')).toBeVisible()
    await expect(page.getByTestId('company-methods')).toBeVisible()
    await expectAccessible(page, at('sponsor profile'))
    // F-C5: the prompt for another AI tool, with the parameters filled in (the package's line, S32).
    await page.getByTestId('profile-prompt').click()
    const prompt = page.getByTestId('profile-prompt-dialog')
    await expect(prompt).toBeVisible()
    await prompt.getByTestId('profile-prompt-website').fill('https://aini.example/')
    await prompt.getByTestId('profile-prompt-contact').fill('Sam Access')
    await expect(prompt.getByTestId('profile-prompt-copy')).toBeEnabled()
    await expect(prompt.getByTestId('profile-prompt-text')).toHaveValue(/(官网地址：|公式サイトの URL：|Website: )https:\/\/aini\.example\//)
    await expectAccessible(page, at('sponsor profile prompt'))
    await page.keyboard.press('Escape')
    await expect(prompt).toBeHidden()
    await page.getByTestId('page-tab-page').click()
    await expect(page.getByTestId('sponsor-page-form')).toBeVisible()
    await expectAccessible(page, at('sponsor page editor'))
    await page.goto('/sponsor/company/page/stats')
    await expect(page.getByTestId('stats-page')).toBeVisible()
    await expect(page.getByTestId('page-tab-page')).toHaveAttribute('aria-current', 'page')
    await expectAccessible(page, at('sponsor page statistics'))
    // Q60b-2: the sponsor's products, a tab of the asset library since F-C1c.
    await openArea(page, 'company', 'products')
    await expect(page.getByTestId('product-add')).toBeVisible()
    await expectAccessible(page, at('sponsor products'))
    // The sponsored benefits are no menu entry without a benefit role; their address still opens.
    await expect(page.getByTestId('menu-benefits')).toHaveCount(0)
    await page.goto('/sponsor/benefits')
    await expect(page.getByTestId('page-title')).toBeVisible()
    await expectAccessible(page, at('sponsor benefits'))
    await page.getByTestId('global-create').click()
    await expect(page.getByTestId('global-create-quiz')).toBeVisible()
    await expectAccessible(page, at('sponsor new menu'))
    await page.keyboard.press('Escape')
    await page.getByTestId('avatar-menu-open').click()
    await expect(page.getByTestId('avatar-account')).toBeVisible()
    await expectAccessible(page, at('sponsor avatar menu'))
    await page.getByTestId('avatar-account').click()
    await expect(page.getByTestId('account-sign-in')).toBeVisible()
    await expectAccessible(page, at('sponsor account'))
    // F-F3d: at the widest screen the page's main button stays by the title (F-F1's rule on the Sponsor pages).
    await page.setViewportSize({ width: WIDE_SCREEN, height: 900 })
    // Board S10 (Q119p): 新建发布 at the head's right, in the head on a phone too (P28: no 提交全部草稿).
    await openArea(page, 'publications')
    await expect(page.getByTestId('new-publication').or(page.getByTestId('publications-empty-new'))).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByTestId('new-publication').or(page.getByTestId('publications-empty-new'))).toBeVisible()
    await expect(page.getByTestId('page-fab')).toHaveCount(0)
    await page.setViewportSize({ width: WIDE_SCREEN, height: 900 })
    // Board S8 (#901 check): 导入 then 新建知识问答 at the head's right, at every width; with no quiz yet (S8e) the
    // empty card's button in its place.
    await openArea(page, 'quizzes', undefined)
    await expect(page.getByTestId('quiz-import')).toBeVisible()
    await expect(page.getByTestId('new-quiz').or(page.getByTestId('quizzes-empty-new'))).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByTestId('new-quiz').or(page.getByTestId('quizzes-empty-new'))).toBeVisible()
    await page.setViewportSize({ width: WIDE_SCREEN, height: 900 })
    // Boards S29 / S29b: the library's and the products' add sit at the head's right, at every width (Q119n).
    for (const [tab, button] of [['library', 'asset-add'], ['products', 'product-add']] as const) {
      await openArea(page, 'company', tab)
      await expect(page.getByTestId(button)).toBeVisible()
      await page.setViewportSize({ width: 390, height: 844 })
      await expect(page.getByTestId(button)).toBeVisible()
      await page.setViewportSize({ width: WIDE_SCREEN, height: 900 })
    }
    // At a phone's width (F-F3, Q119a: 360 px): the bottom menu and the drawer; every area, and the profile under the
    // name, opens without sideways scrolling and passes axe.
    await page.setViewportSize({ width: 360, height: 780 })
    await expectAccessible(page, at('sponsor account 360px'))
    await expect(page.getByTestId('bottom-bar-home')).toBeVisible()
    for (const area of ['home', 'quizzes', 'publications', 'skills', 'scholars', 'money', 'company']) {
      await openArea(page, area, area === 'company' ? 'profile' : undefined)
      // Each page's title (the home's is its banner's until F-F3b gives it the area's head).
      await expect(page.locator('h1').filter({ visible: true }).first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        area).toBeLessThanOrEqual(0)
      await expectAccessible(page, at(`sponsor area ${area} 360px`))
    }
  })

  test(`the Sponsor console's quiz pages pass axe (${appearance})`, async ({ page, request }) => {
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    const { email, token } = await sponsor(request, 'Cleo')
    const quiz = await completeQuiz(request, token)
    await signIn(page, '/sponsor/', email)
    await expect(page).toHaveURL(/\/sponsor\/apply$/)

    await page.goto('/sponsor/quizzes')
    await expect(page.getByTestId('quiz-row').first()).toBeVisible()
    await expectAccessible(page, at('sponsor quizzes'))
    await page.getByTestId('new-quiz').click()
    await expect(page.getByTestId('new-quiz-dialog')).toBeVisible()
    await expectAccessible(page, at('sponsor new quiz'))
    await page.keyboard.press('Escape')

    await page.getByRole('link', { name: quiz.title }).click()
    await page.getByTestId('tab-quiz').click()
    await expect(page.getByTestId('heading-cover-current').getByRole('img')).toBeVisible()
    await page.getByTestId('heading-intro-preview-toggle').click()
    await expectAccessible(page, at('sponsor quiz editor'))
    // QB1–QB3: the questions are on the bank page, one open in its panel (the questions' summary opened first: one
    // section is open at a time).
    await page.getByTestId('tab-questions').click()
    await expectAccessible(page, at('sponsor quiz editor questions'))
    await page.getByTestId('bank-manage').click()
    await expect(page.getByTestId('bank-row-2')).toBeVisible()
    await expectAccessible(page, at('sponsor questions'))
    await page.getByTestId('bank-row-1').getByTestId('bank-row-stem').click()
    await expect(page.getByTestId('bank-panel').getByTestId('bank-panel-option-text')).toHaveCount(2)
    await expectAccessible(page, at('sponsor question open'))
    await page.getByTestId('bank-panel-close').click()
    await page.getByTestId('bank-back').click()
    await page.getByTestId('tab-materials').click()
    await page.getByTestId('material').first().locator('summary').click()
    await expectAccessible(page, at('sponsor materials'))
    await page.getByTestId('material-add').click()
    await page.getByTestId('material-dialog').getByRole('radio', { name: 'Images' }).click()
    await expectAccessible(page, at('sponsor material dialog'))
    await page.keyboard.press('Escape')
    await page.getByTestId('tab-versions').click()
    await expect(page.getByTestId('version-row')).toHaveCount(1)
    await expectAccessible(page, at('sponsor versions'))
    await page.getByTestId('version-view').click()
    await expect(page.getByTestId('version-question')).toHaveCount(2)
    await expectAccessible(page, at('sponsor version'))
    await page.keyboard.press('Escape')

    // Refused: a version that did not change, and an edit of a quiz changed elsewhere.
    await page.getByTestId('save-version').click()
    await expect(page.getByTestId('version-problems')).toBeVisible()
    await run(request, token, 'QB_QUIZ_SAVE', { quizId: quiz.quizId, title: `${quiz.title} 2` })
    await page.getByTestId('tab-quiz').click()
    // S-2: "收起" saves only a changed heading.
    await page.getByTestId('heading-title').fill(`${quiz.title} 3`)
    await page.getByTestId('heading-save').click()
    await expect(page.getByTestId('stale')).toBeVisible()
    await expectAccessible(page, at('sponsor quiz refused'))
    await page.setViewportSize({ width: 390, height: 844 })
    await expectAccessible(page, at('sponsor quiz editor 390px'))
  })

  test(`the Sponsor console's publishing pages pass axe (${appearance})`, async ({ page, request }) => {
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    const { email, token } = await approvedSponsor(request, 'Ada')
    const quiz = await completeQuiz(request, token)
    const live = await livePublication(request, token, quiz.quizId, `Access run ${quiz.title}`)
    await signIn(page, '/sponsor/', email)
    await expect(page.getByTestId('today-status')).toBeVisible()

    await page.goto('/sponsor/publications')
    // Q119a: the running one under "Running", one row each.
    await expect(page.getByTestId('publication-group-live').getByTestId('publication-row').first())
      .toHaveAttribute('data-status', 'LIVE')
    await expectAccessible(page, at('sponsor publications'))

    // The draft's sections, the quiz chooser open, and the problems of an incomplete draft.
    await page.getByTestId('new-publication').click()
    await expect(page.getByTestId('publication-quiz')).toBeVisible()
    await expectAccessible(page, at('sponsor new publication'))
    await page.getByTestId('publication-quiz').click()
    // Checked once the search typed is answered (the choices before it stay until then): the first choices are
    // shown, so the next answer of the quizzes' template is the search's (the request's body is a stream, which
    // Playwright does not show).
    await expect(page.getByRole('option').first()).toBeVisible()
    const searched = page.waitForResponse((response) => response.url().endsWith('/api/queries/qb.sponsor.quizzes'))
    await page.getByPlaceholder('Search your quizzes').fill(quiz.title)
    await searched
    await expect(page.getByRole('option', { name: new RegExp(quiz.title) })).toBeVisible()
    await expectAccessible(page, at('sponsor publication quiz chooser'))
    await page.getByRole('option', { name: new RegExp(quiz.title) }).click()
    await expect(page.getByTestId('publication-version')).toContainText(`Version ${quiz.versionNo}`)
    // Typed wrong: the field is marked and says why.
    await page.getByTestId('publication-pass-score').fill('1.5')
    // Q119p (S11): the draft saves by itself; the refused field is marked.
    await expect(page.getByTestId('publication-pass-score')).toHaveAttribute('aria-invalid', 'true', { timeout: 10_000 })
    await whereTheStepOpens(page)
    await expectAccessible(page, at('sponsor publication typed wrong'))
    await page.getByTestId('publication-pass-score').fill('')
    await openSection(page, 'name')
    await page.getByTestId('publication-name').fill('Access draft')
    await openSection(page, 'reward')
    await page.getByTestId('tier-add').click()
    await page.getByTestId('tier-reward').fill('10')
    await whereTheStepOpens(page)
    await expectAccessible(page, at('sponsor publication audience and rewards'))
    // Q47: who it is for, with a condition switched on.
    await openSection(page, 'audience')
    await page.getByTestId('audience-gender-on').click()
    await whereTheStepOpens(page)
    await expectAccessible(page, at('sponsor publication customer matching'))
    await page.getByTestId('audience-gender-off').click()
    await saveAndCheck(page)
    await expect(page.getByTestId('publication-problems')).toBeVisible()
    await expectAccessible(page, at('sponsor publication problems'))
    await page.setViewportSize({ width: 390, height: 844 })
    await expectAccessible(page, at('sponsor publication problems 390px'))
    await page.setViewportSize({ width: 1280, height: 900 })
    // Q119p (S10): a draft is deleted from its row's 「···」 on the list.
    const draftId = decodeURIComponent(/\/publications\/([^/?]+)/.exec(page.url())![1])
    await page.goto('/sponsor/publications')
    await searchPublications(page, 'Access draft')
    await expect(page.getByTestId('publication-row')).toHaveCount(1)
    const draftRow = page.locator(`[data-testid="publication-row"][data-publication="${draftId}"]`)
    await draftRow.getByTestId('publication-menu').click()
    await page.getByTestId('publication-menu-delete').click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await expectAccessible(page, at('sponsor publication delete'))
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(draftRow).toHaveCount(0)

    // A live publication: frozen, with its actions and their confirmations.
    await page.goto(`/sponsor/publications/${live}`)
    await expect(page.getByTestId('publication-view')).toHaveAttribute('data-status', 'LIVE')
    await expectAccessible(page, at('sponsor live publication'))
    // Q119c: the live figures open first, then each section of the page once (the analytics have their own test).
    await expect(page.getByTestId('publication-live')).toBeVisible()
    for (const section of ['quiz', 'name', 'time', 'reward', 'gain', 'audience', 'share', 'fees']) {
      await page.getByTestId(`tab-${section}`).click()
      await expect(page.getByTestId(`tab-${section}`)).toHaveAttribute('aria-expanded', 'true')
      if (section === 'share') await expect(page.getByTestId('publication-qr-image')).toBeVisible()
      await expectAccessible(page, at(`sponsor live publication ${section} tab`))
    }
    // Q119c (S14): the preview, each screen once, the right answers marked and the result.
    await page.goto(`/sponsor/publications/${live}/preview`)
    for (const [key, screen] of [['home', 'home'], ['page', 'page'], ['q1', 'questions'], ['result', 'result'],
      ['why', 'why'], ['reward', 'reward']]) {
      await page.getByTestId(`preview-screen-${key}`).click()
      await expect(page.getByTestId('preview-frame')).toHaveAttribute('data-screen', screen)
      if (screen === 'questions') await page.getByTestId('preview-mark-correct').click()
      await expectAccessible(page, at(`sponsor preview ${screen}`))
    }
    await page.goto(`/sponsor/publications/${live}`)
    await expect(page.getByTestId('publication-view')).toHaveAttribute('data-status', 'LIVE')
    await page.getByTestId('publication-pause').click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await expectAccessible(page, at('sponsor publication pause'))
    await page.keyboard.press('Escape')
    // S-4 (S12): a copy is in the head's 「···」; opened once the pause dialog has gone (a closing dialog dismisses it).
    await expect(page.getByRole('alertdialog')).toBeHidden()
    await page.getByTestId('publication-more').click()
    await page.getByTestId('publication-copy').click()
    await expect(page.getByTestId('publication-copy-dialog')).toBeVisible()
    await expectAccessible(page, at('sponsor publication copy'))
    await page.keyboard.press('Escape')
    // The QR code of the share link (Q21), once drawn.
    await page.getByTestId('publication-qr').click()
    await expect(page.getByTestId('publication-qr-image')).toBeVisible()
    await expectAccessible(page, at('sponsor publication QR code'))
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    await expectAccessible(page, at('sponsor live publication 390px'))
  })

  test(`the Sponsor console's analytics pages pass axe (${appearance})`, async ({ page, request }) => {
    test.setTimeout(150_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    const funded = await fundedSponsor(request, 1000)
    const taker = await takerInJapan(request, 'Lena')
    const { publicationId } = await rewardingPublication(request, funded.token, 10, taker.token)
    await submitRight(request, taker.token, await startAttempt(request, taker.token, publicationId))
    const answered = (page: Page, id: string) =>
      page.waitForResponse((response) => response.url().endsWith(`/api/queries/${id}`) && response.ok())

    // "Today" (S1, board D1: no charts on the home since the dashboard went), once its templates answered: the last
    // seven days in the head, the running publication and the money.
    const read = Promise.all(['qb.sponsor.today', 'qb.sponsor.publications', 'qb.sponsor.analytics.trend']
      .map((id) => answered(page, id)))
    await signIn(page, '/sponsor/', funded.email)
    await read
    await expect(page.locator(`[data-testid="today-live-row"][data-publication="${publicationId}"]`)).toBeVisible()
    await expect(page.getByTestId('today-money-line')).toBeVisible()
    await expect(page.getByTestId('today')).toHaveAttribute('aria-busy', 'false')
    await expectAccessible(page, at('sponsor today'))
    await page.setViewportSize({ width: 390, height: 844 })
    await expectAccessible(page, at('sponsor today 390px'))

    // A publication's analytics: the minimum group holds the questions back.
    await page.setViewportSize({ width: 1280, height: 900 })
    const readPage = Promise.all(['qb.sponsor.analytics.overview', 'qb.sponsor.analytics.questions',
      'qb.sponsor.analytics.trend'].map((id) => answered(page, id)))
    await page.goto(`/sponsor/publications/${publicationId}/analytics`)
    await readPage
    await expect(page.getByTestId('analytics-overview')).toBeVisible()
    await expect(page.getByTestId('questions-suppressed')).toBeVisible()
    await expect(page.getByTestId('trend')).toHaveAttribute('data-buckets', '24')
    await page.getByTestId('funnel-table').getByText('Show the data as a table').click()
    await page.getByTestId('trend-table').getByText('Show the data as a table').click()
    await expectAccessible(page, at('sponsor publication analytics'))
    const daily = answered(page, 'qb.sponsor.analytics.trend')
    await page.getByRole('radio', { name: 'Last 7 days (by the day)' }).click()
    await daily
    await expect(page.getByTestId('trend')).toHaveAttribute('data-buckets', '7')
    await expectAccessible(page, at('sponsor publication analytics by day'))
    await page.setViewportSize({ width: 390, height: 844 })
    await expectAccessible(page, at('sponsor publication analytics 390px'))
  })

  test(`the administration's QuizBuks pages pass axe (${appearance})`, async ({ page, request }) => {
    test.setTimeout(150_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    const { token } = await approvedSponsor(request, 'Ines')
    const quiz = await completeQuiz(request, token)
    const publicationId = await submittedPublication(request, token, quiz.quizId, `Access review ${quiz.title}`)
    const applicant = await sponsor(request, 'Jonas')
    await run(request, applicant.token, 'QB_SPONSOR_APPLY', { displayName: 'Jonas', company: 'Jonas Co',
      intro: 'We **ask**.', acceptTerms: true })
    const userId = (await rows(request, applicant.token, 'urn:jabiz:dataset:sponsor:QbSponsor', []))[0]
      .attributes.userId as string
    await signInAdmin(page)

    await page.goto('/admin/qb/reviews')
    await expect(page.getByTestId('queue-publication').first()).toBeVisible()
    if (appearance === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
    else await expect(page.locator('html')).not.toHaveClass(/dark/)
    await expectAccessible(page, at('admin review queue'))
    await page.getByTestId('tab-sponsors').click()
    await expect(page.getByTestId('queue-sponsor').first()).toBeVisible()
    await expectAccessible(page, at('admin Sponsor queue'))
    await page.goto(`/admin/qb/reviews/publications/${publicationId}`)
    await expect(page.getByTestId('preview-question')).toHaveCount(2)
    await expect(page.getByTestId('version-preview').getByRole('img').first()).toBeVisible()
    await expect(page.getByTestId('approval-approve')).toBeVisible()
    await expectAccessible(page, at('admin publication review'))
    await page.goto(`/admin/qb/reviews/sponsors/${userId}`)
    await expect(page.getByTestId('approval-approve')).toBeVisible()
    await expectAccessible(page, at('admin Sponsor review'))
    await page.goto('/admin/qb/users')
    await expect(page.getByTestId('user-row').first()).toBeVisible()
    await expectAccessible(page, at('admin users'))
    await page.goto(`/admin/qb/users/${userId}`)
    await expect(page.getByTestId('user-attempts')).toBeVisible()
    await expect(page.getByTestId('user-payout')).toBeVisible()
    await expectAccessible(page, at('admin user summary'))
    // Q17: every quiz, one quiz with its version shown, every publication.
    await page.goto(`/admin/qb/quizzes?${new URLSearchParams({ q: quiz.title })}`)
    await expect(page.getByTestId('quiz-row')).toHaveCount(1)
    await expectAccessible(page, at('admin quizzes'))
    await page.goto(`/admin/qb/quizzes/${quiz.quizId}`)
    await expect(page.getByTestId('quiz-draft').getByTestId('preview-question')).toHaveCount(2)
    await page.getByTestId('quiz-version-show').first().click()
    await expect(page.getByTestId('quiz-version-content').getByTestId('preview-question')).toHaveCount(2)
    await expectAccessible(page, at('admin quiz'))
    await page.goto(`/admin/qb/publications?${new URLSearchParams({ quiz: quiz.quizId })}`)
    await expect(page.getByTestId('publication-row')).toHaveCount(1)
    await expectAccessible(page, at('admin publications'))
  })
}

// Q9c: finance's pages in the administration, with a funded sponsor and a paid reward so that the lists and the
// month's reports have rows.
for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`the administration's finance pages pass axe (${appearance})`, async ({ page, request }) => {
    test.setTimeout(150_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    const sponsor = await fundedSponsor(request, 1000)
    const taker = await takerInJapan(request, 'Ida')
    const { publicationId } = await rewardingPublication(request, sponsor.token, 100, taker.token)
    const started = await startAttempt(request, taker.token, publicationId)
    expect(await submitRight(request, taker.token, started)).toBe('PAID')
    const month = await bookingMonthOf(request, 'QbAttempt', started.attemptId)
    await signInAdmin(page)

    await page.goto('/admin/qb/finance')
    await expect(page.getByTestId('finance-in-review')).toBeVisible()
    await expectOverviewAccounts(page, request)
    await expect(page.getByTestId('finance-fee-account').first()).toBeVisible()
    if (appearance === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
    await expectAccessible(page, at('admin finance overview'))
    await page.goto('/admin/qb/finance/transfers')
    await expect(page.getByTestId('finance-transfers')).toBeVisible()
    await expect(page.locator('[data-slot="table"]').first()).toBeVisible()
    await expectAccessible(page, at('admin finance transfers'))
    await page.goto('/admin/qb/finance/topups')
    await expect(page.getByTestId('topup-row').first()).toBeVisible()
    await expectAccessible(page, at('admin finance top-ups'))
    await page.goto('/admin/qb/finance/reconciliation')
    await expect(page.getByTestId('recon-runs')).toBeVisible()
    await expectAccessible(page, at('admin finance reconciliation'))
    // #688 review M3 (F-M14): a run with an item of each level, its help and the days of the one for attention. The
    // rows are this test's own (served in place of the run's): the shared database's runs hold whatever the other tests
    // left, and a difference there would be a broken ledger.
    const rows = { offset: 0, limit: 100, total: 3, items: [
      { itemId: 'e2e-d', checkCode: 'LEDGER_ZERO', partyId: null, reference: null, expected: 0, actual: 1, difference: 1 },
      { itemId: 'e2e-a', checkCode: 'CREDIT_UNUSED_WITH_DUE', partyId: null, reference: null, expected: 0, actual: 5,
        difference: 5 },
      { itemId: 'e2e-n', checkCode: 'TAKER_WALLET_LAG', partyId: null, reference: null, expected: 1, actual: 2,
        difference: 1 }] }
    const days = { offset: 0, limit: 100, items: [{ checkCode: 'CREDIT_UNUSED_WITH_DUE', objectKey: '-', days: 2 }] }
    await page.route('**/api/queries/qb.admin.recon-items', (route) => route.fulfill({ contentType: 'application/json',
      body: JSON.stringify(rows) }))
    await page.route('**/api/queries/qb.admin.recon-attention-days', (route) => route.fulfill({
      contentType: 'application/json', body: JSON.stringify(days) }))
    await page.goto('/admin/qb/finance/reconciliation?run=00000000-0000-4000-8000-000000000688')
    // One item of each level: a group each.
    await expect(page.getByTestId('recon-group')).toHaveCount(rows.items.length)
    await expect(page.locator('[data-testid="recon-level"][data-level="DIFFERENCE"]')).toBeVisible()
    await expect(page.locator('[data-testid="recon-level"][data-level="ATTENTION"]')).toBeVisible()
    await expect(page.locator('[data-testid="recon-level"][data-level="NOTE"]')).toBeVisible()
    await expect(page.getByTestId('recon-days')).toBeVisible()
    await expectAccessible(page, at('admin finance reconciliation run by level'))
    await page.unroute('**/api/queries/qb.admin.recon-items')
    await page.unroute('**/api/queries/qb.admin.recon-attention-days')
    await page.goto(`/admin/qb/finance/reports?month=${month}`)
    await expect(page.locator('[data-testid="monthly-row"][data-category="REWARD"]')).toBeVisible()
    await expect(page.getByTestId('balance-row').first()).toBeVisible()
    await expectAccessible(page, at('admin finance reports'))
    // Q9d: the journal export with the next month's preview, and the account mapping.
    await page.goto('/admin/qb/finance/journal')
    await page.getByTestId('journal-preview').click()
    await expect(page.getByTestId('journal-preview-result')).toBeVisible()
    await expectAccessible(page, at('admin finance journal'))
    await page.goto('/admin/qb/finance/journal/mapping')
    await expect(page.getByTestId('mapping-row').first()).toBeVisible()
    await expectAccessible(page, at('admin finance journal mapping'))
    // Q18a: the bank top-up's settings, with the form (the e2e administrator holds every permission).
    await page.goto('/admin/qb/finance/bank-settings')
    await expect(page.getByTestId('bank-settings-current')).toBeVisible()
    await expect(page.getByTestId('bank-settings-form')).toBeVisible()
    await expectAccessible(page, at('admin bank settings'))
    // Q18b: manual credits, with the recording dialog (the e2e administrator holds every permission).
    await page.goto('/admin/qb/finance/manual-credits')
    await expect(page.getByTestId('manual-credits')).toBeVisible()
    await page.getByTestId('manual-new').click()
    await expect(page.getByTestId('manual-record-dialog')).toBeVisible()
    await expectAccessible(page, at('admin manual credits'))
  })
}

// Q119f (board S24; before it Q9b): the transactions with a reward and a top-up, the month chooser open and one Taker
// chosen, at both widths.
for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`the Sponsor console's transactions page passes axe (${appearance})`, async ({ page, request }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 1280, height: 900 })
    const sponsor = await fundedSponsor(request, 1000)
    const taker = await takerInJapan(request, 'Iris')
    const { publicationId } = await rewardingPublication(request, sponsor.token, 100, taker.token)
    expect(await submitRight(request, taker.token, await startAttempt(request, taker.token, publicationId)))
      .toBe('PAID')
    await signIn(page, '/sponsor/', sponsor.email)
    await expect(page.getByTestId('today-status')).toBeVisible()

    await page.goto('/sponsor/money/transactions')
    await expect(page.getByTestId('ledger-row')).toHaveCount(2)
    await expect(page.getByTestId('ledger-sum-rewards')).toContainText('100 Kudos')
    await expectAccessible(page, at('sponsor transactions'))
    await page.getByTestId('ledger-month').click()
    await expect(page.getByRole('menuitemradio').first()).toBeVisible()
    await expectAccessible(page, at('sponsor transactions month chooser'))
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    // Q119f (board S24): at a phone's width each row is a plain card (no table); the row keeps its test id.
    await expect(page.locator('[data-slot="data-table"]')).toHaveCount(0)
    await expect(page.getByTestId('ledger-row').first()).toHaveJSProperty('tagName', 'LI')
    await expectAccessible(page, at('sponsor transactions 390px'))
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.locator('[data-slot="data-table"]')).toBeVisible()
  })
}

/** The help centre, the legal texts, the About page and the consent prompt (Q7b), in both appearances. */
for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`the help, the texts, About and the consent prompt pass axe (${appearance})`, async ({ page, request }) => {
    await setAppearance(page, appearance)
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      const size = `${width}px`
      await page.goto('/taker/help')
      await expect(page.getByTestId('help')).toBeVisible()
      await expect(page.locator('[data-state="loading"]')).toHaveCount(0)
      await expectAccessible(page, at(`app help ${size}`))
      await page.goto('/taker/legal/terms')
      await expect(page.getByTestId('legal-text')).toBeVisible()
      await expectAccessible(page, at(`app terms ${size}`))
      await page.goto('/taker/about')
      await expect(page.getByTestId('about-version')).toBeVisible()
      await expectAccessible(page, at(`app about ${size}`))
      // Boards ㊳b ㊳c (Q122b): the list the build wrote, and one licence.
      await page.goto('/taker/about/licenses')
      await expect(page.getByTestId('oss-package').first()).toBeVisible()
      await expectAccessible(page, at(`app licences ${size}`))
      await page.getByTestId('oss-package').filter({ hasText: /^react\d/ }).click()
      await expect(page.getByTestId('oss-text')).toBeVisible()
      await expectAccessible(page, at(`app licence ${size}`))
    }
    await page.setViewportSize({ width: 1280, height: 844 })
    await page.goto('/sponsor/help')
    await expect(page.getByTestId('help')).toBeVisible()
    await expect(page.locator('[data-state="loading"]')).toHaveCount(0)
    await expectAccessible(page, at('sponsor help'))
    await page.goto('/sponsor/legal/privacy')
    await expect(page.getByTestId('legal-text')).toBeVisible()
    await expectAccessible(page, at('sponsor privacy policy'))

    // A taker who accepted, then a change of substance: the prompt after signing in.
    await page.setViewportSize({ width: 390, height: 844 })
    const email = await verifiedUser(request, 'app', 'Yui')
    const token = await tokenOf(request, email, PASSWORD, 'app')
    await run(request, token, 'QB_PROFILE_SAVE', { displayName: 'Yui', countryCode: 'JP', preferredCurrency: 'JPY' })
    const { token: content } = await legalAdmin(request)
    await publishVersion(request, content, 'PRIVACY', true, `a11y ${appearance} ${Date.now()}`)
    await signIn(page, '/taker/', email)
    await expect(page.getByTestId('consent-gate')).toBeVisible()
    await expectAccessible(page, at('app consent prompt'))
    await page.getByTestId('consent-accept').click()
    await expect(page.getByTestId('home')).toBeVisible()
  })
}

/** The inbox, a message, the message centre and the administration's announcements (Q7c), in both appearances. */
for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`the inbox, the message centre and the announcements pass axe (${appearance})`, async ({ page, request }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    const sponsor = await fundedSponsor(request, 1000)
    const taker = await takerInJapan(request, 'Uta')
    const { publicationId } = await rewardingPublication(request, sponsor.token, 10, taker.token)
    expect(await submitRight(request, taker.token, await startAttempt(request, taker.token, publicationId)))
      .toBe('PAID')
    const saved = await run(request, sponsor.token, 'QB_BROADCAST_SAVE', { publicationId, regions: ['GLOBAL'],
      title: { en: 'A week left' }, body: { en: 'Only a week left to answer.' } })
    await run(request, sponsor.token, 'QB_BROADCAST_SEND', { broadcastId: saved.broadcastId,
      baseRevision: saved.revision })

    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, '/taker/', taker.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await takerArea(page, 'messages').click()
    // The reward's message comes from the event's consumer: wait for both rows (and the network) before checking.
    await expect(async () => {
      await page.reload()
      await expect(page.getByTestId('inbox-row')).toHaveCount(2, { timeout: 2_000 })
    }).toPass({ timeout: 30_000 })
    await page.waitForLoadState('networkidle')
    await expectAccessible(page, at('app inbox'))
    await page.getByTestId('inbox-row').first().getByRole('link').click()
    await expect(page.getByTestId('inbox-item')).toBeVisible()
    await expectAccessible(page, at('app inbox item'))
    await page.setViewportSize({ width: 1280, height: 844 })
    await page.goBack()
    await expect(page.getByTestId('inbox-row')).toHaveCount(2)
    await page.waitForLoadState('networkidle')
    await expectAccessible(page, at('app inbox 1280px'))

    await signIn(page, '/sponsor/', sponsor.email)
    await expect(page.getByTestId('today-status')).toBeVisible()
    await page.goto('/sponsor/scholars/notices')
    await expect(page.getByTestId('notice-row')).toHaveCount(1)
    await page.waitForLoadState('networkidle')
    await expectAccessible(page, at('sponsor message centre'))
    await page.getByTestId('notice-new').click()
    await expect(page.getByTestId('notice-composer')).toBeVisible()
    await page.waitForLoadState('networkidle')
    // The editor opens under the pointer: a hovered field is not the page's state.
    await page.mouse.move(0, 0)
    await expectAccessible(page, at('sponsor notice editor'))
    await page.getByTestId('messages-tab-inbox').click()
    await expect(page.getByTestId('messages-tab-inbox')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('[data-state="loading"]')).toHaveCount(0)
    await page.waitForLoadState('networkidle')
    await expectAccessible(page, at('sponsor announcements'))

    await signInAdmin(page, await contentAdmin(request, 'Mio'), PASSWORD)
    await page.goto('/admin/qb/broadcasts')
    await expect(page.getByTestId('broadcast-row').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expectAccessible(page, at('admin announcements'))
    await page.getByTestId('broadcast-new').click()
    await page.getByTestId('broadcast-title-en').fill('Maintenance')
    await page.getByTestId('broadcast-body-en').fill('On **Sunday**.')
    await page.getByTestId('broadcast-save').click()
    await expect(page.getByTestId('broadcast-ready')).toBeVisible()
    await expectAccessible(page, at('admin announcement editor'))
  })
}

/**
 * The page put back where a section of the draft opens (its top) before axe looks. With a sticky header, a control is
 * left partly under it at some scroll positions, and axe's target-size counts a partly covered target against it (a
 * wholly covered one is not checked): the result depends on where the test's last action stopped the scroll, not on
 * the section's layout (CI, F-F3a: the dates' calendar buttons at y 54-90 under the header at 32-80 after filling a
 * reward, scrollY 454). The rule is unchanged and every target is checked; the page's scroll-padding-top keeps what
 * the browser scrolls to below the header (shell/stickyTop.ts).
 */
async function whereTheStepOpens(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
}

/**
 * F-F11b (docs/quizbuks/plans/impl/F-F11.md section 6.3): the operator's Sponsor list with Sponsors ticked for the
 * onboarding Kudos' bulk confirm, and the dialog that sets a mainland China exception from a row, in both appearances.
 * Nothing is confirmed or saved: the page as it stands is what axe looks at.
 */
test('the operator\'s Sponsor list with Sponsors ticked, and the exception dialog, pass axe (light and dark)',
  async ({ browser, request }) => {
    test.setTimeout(300_000)
    const tag = unique('Axe ')
    const operator = await operatorWithLead(request, 'Axe')
    const first = await sponsorOfOperator(request, operator, 'Ann', `${tag} Ann Co`)
    const second = await sponsorOfOperator(request, operator, 'Ben', `${tag} Ben Co`)
    const context = await browser.newContext()
    try {
      const desk = await context.newPage()
      await signInOperatorDesk(desk, operator)
      await desk.goto(`/operator/qb/operator/sponsors?q=${encodeURIComponent(tag)}`)
      const row = (s: { userId: string }) => desk.locator(`[data-testid="sponsor-row"][data-id="${s.userId}"]`)
      for (const s of [first, second]) await row(s).getByTestId('sponsor-grant-select').click()
      await expect(desk.getByTestId('operator-sponsors-confirm-selected')).toContainText('2 selected')
      await accessibleInBoth(desk, 'operator sponsor list, ticked for the bulk confirm')

      await row(first).getByTestId('region-add-for-sponsor').click()
      const dialog = desk.getByTestId('region-exception-dialog')
      await expect(dialog).toBeVisible()
      await dialog.getByTestId('region-exception-reason').fill('Sample: test mainland China access')
      await accessibleInBoth(desk, 'operator region exception dialog')
    } finally {
      await context.close()
    }
  })

/**
 * F-M8d (Fable's review of #690): the exposure fee's three administration pages, in both appearances, with a price
 * set so that the lists have a row: the headquarters' prices, the operator's own price, and finance's settlements.
 */
test('the exposure fee\'s prices, the operator\'s own price and the settlements pass axe (light and dark)',
  async ({ browser, page, request }) => {
    test.setTimeout(240_000)
    const operator = await operatorWithLead(request, 'Exa')
    await run(request, operator.operatorToken, 'QB_OPERATOR_EXPOSURE_PRICE_SET', { unit: '2.0000', reason: 'Axe sample' })
    await signInAdmin(page)
    await page.goto('/admin/qb/exposure-fee/prices')
    await expect(page.getByTestId('exposure-fee-price-row').first()).toBeVisible()
    await accessibleInBoth(page, 'admin exposure fee prices')
    await page.goto('/admin/qb/finance/exposure-settlements')
    await expect(page.getByTestId('exposure-fee-period')).toBeVisible()
    await accessibleInBoth(page, 'admin exposure fee settlements')
    const context = await browser.newContext()
    try {
      const desk = await context.newPage()
      await signInOperatorDesk(desk, operator)
      await desk.goto('/operator/qb/operator/exposure-price')
      await expect(desk.getByTestId('exposure-fee-price-form')).toBeVisible()
      await accessibleInBoth(desk, 'operator exposure fee price')
    } finally {
      await context.close()
    }
  })

/**
 * The operators' help (the help centre's questions of their audience): an operator's member reads a published one on
 * the operator desk, in both appearances; the public help centre never gives it out, whatever audience is asked for.
 */
test('the operators\' help is read on the operator desk (light and dark) and is never public', async ({ browser, request }) => {
  test.setTimeout(240_000)
  const operator = await operatorWithLead(request, 'Hlp')
  const admin = await adminToken(request)
  const shown = unique('How is a month settled ')
  await insert(request, admin, 'urn:jabiz:dataset:default:QbFaqEntry', { audience: 'OPERATOR', category: 'OTHER',
    question: { en: shown }, answer: { en: 'Every day, **once**.' }, seq: 1, published: true })
  // Never public: not for the operators' audience, not for the others'.
  for (const audience of ['OPERATOR', 'APP', 'SPONSOR']) {
    const answer = await request.get(`/api/public/queries/qb.public.faq?p.audience=${audience}`)
    expect(answer.ok()).toBe(true)
    expect(JSON.stringify(await answer.json())).not.toContain(shown)
  }
  const context = await browser.newContext()
  try {
    const desk = await context.newPage()
    await signInOperatorDesk(desk, operator)
    await desk.goto('/operator/qb/operator/help')
    const entry = desk.getByTestId('operator-faq-entry').filter({ hasText: shown })
    await expect(entry).toBeVisible()
    await entry.locator('summary').click()
    await expect(entry.getByTestId('operator-faq-answer').locator('strong')).toHaveText('once')
    await accessibleInBoth(desk, 'operator help')
  } finally {
    await context.close()
  }
})
