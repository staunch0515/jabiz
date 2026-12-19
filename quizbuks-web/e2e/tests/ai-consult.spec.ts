import { signInAdmin } from './admin'
import { aiCredit, aiOpened, aiReady } from './ai'
import { approvedSponsor } from './publishing'
import { expect, expectAccessible, prepareQuizbuks, setAppearance, setControlledParam, signIn, test } from './support'

/**
 * The AI consultation (boards SAI, SAI-s, B12) with the provider answered by the local stub: a Sponsor opens "AI
 * consultation" in the header, accepts the AI notice, answers the platform's question and the AI's until the plan,
 * with "do it" buttons; the administrators' page lists it and opens it. Every page passes axe, light and dark.
 */
let consultOn = false

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
  await aiReady(request)
  if (!consultOn) {
    await setControlledParam(request, 'qb.ai.consult.enabled', 'true')
    consultOn = true
  }
})

for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`a Sponsor consults the AI up to a plan (${appearance})`, async ({ page, request }) => {
    test.setTimeout(300_000)
    await setAppearance(page, appearance)
    const sponsor = await approvedSponsor(request, 'Ada')
    await aiCredit(request, sponsor.token)
    await aiOpened(request, sponsor.token)
    await signIn(page, '/sponsor/', sponsor.email)
    await expect(page.getByTestId('today-status')).toBeVisible()

    await page.getByTestId('consult-open').click()
    const drawer = page.getByTestId('consult-drawer')
    await expect(drawer.getByTestId('consult-opening')).toContainText('What do you most want to solve this time?')
    await expect(drawer.getByTestId('consult-credit')).toBeVisible()
    await expect(drawer.getByTestId('ai-notice')).toBeVisible()
    await expectAccessible(page, at('sponsor AI consultation'))
    await drawer.getByTestId('ai-notice-agree').click()
    await drawer.getByTestId('consult-opening').getByRole('radio', { name: 'More people visiting the shop' }).click()

    // Each answer is a job at the stub: a new question until the round's last answer, then the plan.
    for (let answer = 1; answer < 5; answer++) {
      // The AI's next question (one more each answer), once it has come.
      await expect(drawer.getByTestId('consult-question')).toHaveCount(answer, { timeout: 60_000 })
      const question = drawer.getByTestId('consult-question').last()
      // The stub asks something else each time; its first option is the answer.
      await expect(question.getByRole('radio').first()).toBeEnabled()
      await question.getByRole('radio').first().click()
    }
    const plan = drawer.getByTestId('consult-plan')
    await expect(plan).toBeVisible({ timeout: 60_000 })
    await expect(plan.getByTestId('consult-go-PUBLICATION')).toHaveText('New publication')
    await expect(plan.getByTestId('consult-fees')).toContainText('See the price list for the rates.')
    await expect(plan.getByTestId('consult-used')).toBeVisible()
    await expectAccessible(page, at('sponsor AI consultation plan'))
    await plan.getByTestId('consult-go-QUIZ').click()
    await expect(drawer).toBeHidden()
    await expect(page).toHaveURL(/\/sponsor\/quizzes\?new=1/)

    await signInAdmin(page)
    await page.goto('/admin/qb/ai-consults')
    await expect(page.getByTestId('consult-week')).toBeVisible()
    const row = page.getByTestId('consult-row').first()
    await expect(row).toContainText('5 answers')
    await expectAccessible(page, at('admin AI consultations'))
    await row.getByTestId('consult-open').click()
    await expect(page.getByTestId('consult-conversation')).toContainText('Plan given')
  })
}
