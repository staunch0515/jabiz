import { expect, expectAccessible, openTakerArea, openTakerDrawerRow, prepareQuizbuks, setAppearance, signIn, test } from './support'
import { earnReward, takerInJapan } from './wallet'

/**
 * The profile and the Kudos page against the real server (T1, boards ⑮ ⑮e ⑯ ⑯b; docs/quizbuks/plans/impl/T1.md):
 * a new Taker's empty pages, then the same pages after a quiz passed with a reward paid by the platform. At a phone's
 * width, both appearances, axe on every page.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`a Learner's profile and Kudos, empty and then with a reward (${appearance})`, async ({ page, request }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 390, height: 844 })
    const me = await takerInJapan(request, 'Profile')
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // ⑮e: nothing yet. The numbers are noughts, the heat map waits, and the lists send the Taker to the home.
    await openTakerArea(page, 'me')
    const profile = page.getByTestId('profile')
    await expect(profile.getByTestId('profile-name')).toHaveText('Profile')
    await expect(profile.getByTestId('profile-number-answered')).toContainText('0')
    await expect(profile.getByTestId('profile-to-feed')).toBeVisible()
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await expectAccessible(page, at('app profile, nothing yet (T1 ⑮e)'))

    // ⑯b: no rewards; the sentence says how they come.
    await openTakerDrawerRow(page, 'kudos', '/wallet')
    await expect(page).toHaveURL(/\/taker\/wallet$/)
    await expect(page.getByTestId('wallet-settled-line')).toHaveText(/Pass a quiz/)
    await expect(page.getByTestId('ledger-empty')).toBeVisible()
    await expectAccessible(page, at('app Kudos, nothing yet (T1 ⑯b)'))

    // A quiz passed, its reward paid by the platform.
    const name = await earnReward(request, me.token, 500)

    await page.goto('/taker/account')
    await expect(profile.getByTestId('profile-number-answered')).toContainText('1')
    await expect(profile.getByTestId('profile-number-passed')).toContainText('1')
    // Today's square of the heat map is green.
    await expect(profile.locator('[data-testid="profile-heat-day"][data-level="1"]')).toHaveCount(1)
    // The quiz lights no skill and gives no achievement: those two still say so (⑮e's sentences stay).
    await expect(profile.getByTestId('profile-to-feed')).toBeVisible()
    await expect(profile.getByTestId('profile-recent-row').first()).toContainText(name)
    await expect(profile.getByTestId('profile-sponsor')).toHaveCount(1)
    await expectAccessible(page, at('app profile (T1 ⑮)'))

    await openTakerDrawerRow(page, 'kudos', '/wallet')
    const wallet = page.getByTestId('wallet')
    await expect(wallet.getByTestId('wallet-total')).toContainText('500')
    await expect(wallet.getByTestId('kudos-PLATFORM-figures')).toContainText('Earned 500')
    await expect(wallet.getByTestId('kudos-SPONSOR_CASH-none')).toHaveText('None yet')
    const row = wallet.getByTestId('ledger-row').filter({ hasText: name })
    await expect(row.getByTestId('ledger-amount')).toHaveText('+500')
    await expectAccessible(page, at('app Kudos (T1 ⑯)'))

    // ⑯c: the platform's row opens its page; the reward is there with where it stands, the row to its result.
    await wallet.getByTestId('kudos-PLATFORM').click()
    await expect(page).toHaveURL(/\/taker\/wallet\/kudos\/PLATFORM$/)
    const method = page.getByTestId('kudos-method')
    await expect(method.getByRole('heading', { level: 1 })).toHaveText('Kudos paid by the platform')
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await expect(method.getByTestId('kudos-method-earned')).toHaveText('500')
    const reward = method.getByTestId('kudos-reward').filter({ hasText: name })
    await expect(reward.getByTestId('kudos-reward-line'))
      .toHaveText(/^500\sKudos · (Held, can be paid out from .+|Can be paid out|Here)$/)
    await expect(reward.getByTestId('kudos-reward-open')).toHaveAttribute('href', /\/taker\/result\//)
    await expectAccessible(page, at('app Kudos paid by the platform (T1 ⑯c)'))
  })
}
