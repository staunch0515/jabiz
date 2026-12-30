import { readFileSync } from 'node:fs'
import { certificatesOf, stateOfVerifyPage, verifyPage } from './certificates'
import { operatorWithLead } from './operators'
import { taker } from './play'
import { boundPublication, pass, platformMap } from './tree'
import {
  accessibleInBoth, adminToken, expect, prepareQuizbuks, run, signIn, test, unique,
} from './support'

/*
 * Node certificates (docs/quizbuks/plans/impl/F-S5.md, F-S5a and F-S5b; the first launch's loop, steps 5 and 6): a node
 * that names a certificate gives one the moment it is lit, with no end date. A Taker lights a node of the platform's map:
 * the certificate is in the app, its PDF is issued on the first download, anybody opens its verify page without signing in
 * (valid, with the day it was lit and no validity), the holder turns the link off (the page says only that) and back on,
 * and once the account is deleted the number finds nothing. (Q125c took the Sponsor's challenges and
 * certificates away.) The pages are checked by keyboard and with axe in both
 * appearances.
 *
 * The verify page is cached by the browser for up to a minute (`cacheSeconds` of `qb.public.certificate`), so every
 * look at it is in a browser context of its own, which has no cache.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

type Row = Record<string, unknown>

test('a Learner lights a node: the achievement is in the app and leads to its certificate, its PDF is issued on the first request, anybody verifies it, the holder turns the link off and on, and a deleted account leaves nothing',
  async ({ page, browser, baseURL, request }) => {
    test.setTimeout(420_000)
    const certificate = unique('Fair dealing certificate ')
    const map = await platformMap(request, 'TAKER', certificate)
    // The operator's own Sponsor binds a publication to the platform's map; the Taker passes it.
    const operator = await operatorWithLead(request, 'Cert')
    const publicationId = await boundPublication(request, operator.sponsorToken, map.treeId, map.node,
      unique('Certificate quiz '))
    const me = await taker(request, 'Mio')
    await pass(request, me.token, publicationId)
    const [issued] = await certificatesOf(request, me.token, 'QB_MY_CERTIFICATIONS')
    const key = String(issued.verifyKey)
    expect(issued).toMatchObject({ source: 'NODE', shared: true, revokedAt: null, runId: null, heldUntil: null })

    // ⑲ (Q123b): the app lists it as an achievement held, leading to its own page ⑲c.
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.goto('/taker/account/certificates')
    const item = page.getByTestId('achievement-held').filter({ hasText: certificate })
    await expect(item).toBeVisible()
    await expect(item).toHaveAttribute('href', `/taker/account/certificates/${issued.certificateId}`)
    await accessibleInBoth(page, 'app achievements')

    // ⑲c: the check link (on), copy, and the PDF: the first download issues it; it is a PDF.
    await item.click()
    await expect(page.getByTestId('certificate-detail')).toBeVisible()
    await expect(page.getByTestId('certificate-detail-name')).toHaveText(certificate)
    await expect(page.getByTestId('certificate-share')).toBeChecked()
    await expect(page.getByTestId('certificate-link-url')).toContainText(`/verify/${key}`)
    await accessibleInBoth(page, 'app achievement detail')
    const downloading = page.waitForEvent('download')
    await page.getByTestId('certificate-download').click()
    const download = await downloading
    const file = await download.path()
    expect(readFileSync(file).subarray(0, 4).toString()).toBe('%PDF')
    // The row now has its document: it was issued once, by the holder.
    await expect.poll(async () => ((await run(request, me.token, 'QB_MY_CERTIFICATIONS', {}))
      .certificates as Row[])[0].runId, { message: 'the PDF is recorded', timeout: 30_000 }).not.toBeNull()

    // Anybody opens the verify page: valid, with the day it was lit and no validity row.
    const first = await verifyPage(browser, baseURL, key)
    // T1 ⑮d: valid, it is the achievement's page (no validity: a node's has no end).
    await expect(first.visitor.getByTestId('badge-name')).toHaveText(certificate)
    await expect(first.visitor.getByTestId('badge-holder')).toBeVisible()
    await expect(first.visitor.getByTestId('verify-held')).toHaveCount(0)
    await expect(first.visitor.getByText(/valid until|expires/i)).toHaveCount(0)
    await accessibleInBoth(first.visitor, 'certificate verify page')
    await first.close()

    // The holder turns the link off on ⑲c: the link box folds; the verify page says only that it is off.
    await page.getByTestId('certificate-share').click()
    await expect(page.getByTestId('certificate-share')).not.toBeChecked()
    await expect(page.getByTestId('certificate-link-box')).toHaveCount(0)
    await expect.poll(() => stateOfVerifyPage(browser, baseURL, key), { message: 'the page says it is turned off',
      timeout: 90_000 }).toBe('DISABLED')
    const off = await verifyPage(browser, baseURL, key)
    await expect(off.visitor.getByTestId('verify-state')).toHaveText('Link closed')
    await expect(off.visitor.getByTestId('verify-disabled')).toBeVisible()
    await expect(off.visitor.getByTestId('verify-holder')).toHaveCount(0)
    await expect(off.visitor.getByText(certificate)).toHaveCount(0)
    await accessibleInBoth(off.visitor, 'certificate verify page, link turned off')
    await off.close()

    // Turned on again on ⑲c: the same number is valid.
    await page.getByTestId('certificate-share').click()
    await expect(page.getByTestId('certificate-link-box')).toBeVisible()
    await expect.poll(() => stateOfVerifyPage(browser, baseURL, key), { message: 'the page is valid again',
      timeout: 90_000 }).toBe('VALID')

    // The account is deleted (an administrator schedules it; the tests' cooling-off is a second): the number finds nothing.
    const myId = String((await (await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${me.token}` } }))
      .json()).userId)
    await run(request, await adminToken(request), 'SEC_USER_DELETION_SCHEDULE', { userId: myId })
    // The deletion job runs every minute here (app.env): not asked for by hand, which a scheduled run holding its lock
    // answers 409 JOB_BUSY, and which would only take the requests due by an earlier scheduled time anyway.
    await expect.poll(() => stateOfVerifyPage(browser, baseURL, key), {
      message: 'the certificate is gone with the account', timeout: 180_000, intervals: [5_000] }).toBe('NONE')
    const gone = await verifyPage(browser, baseURL, key)
    await expect(gone.visitor.getByText('No such certificate')).toBeVisible()
    await accessibleInBoth(gone.visitor, 'certificate verify page, no such certificate')
    await gone.close()
  })

test('the public pages say there is nothing to verify for an unknown number, and the public certification page lists nothing without a certificate',
  async ({ page, browser, baseURL, request }) => {
    test.setTimeout(180_000)
    const me = await taker(request, 'Mei')
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.goto('/taker/account/certificates')
    // ⑲b: none yet.
    await expect(page.getByTestId('achievements-empty')).toBeVisible()
    await accessibleInBoth(page, 'app achievements, none')

    // The public page: turned on, it asks for an address first (the sheet), then it is on; with no certificate it is
    // the page of ⑮b2 (D-Q77-5b): the name, no numbers, no skills, no achievements, the bar to join.
    const handle = unique('cert-').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 30).replace(/-+$/, '')
    const on = page.getByTestId('certificates-page-on')
    await on.focus()
    await page.keyboard.press('Space')
    await page.getByTestId('certificates-handle').fill(handle)
    await page.getByTestId('certificates-handle-save').click()
    await expect(on).toBeChecked()
    await expect(page.getByTestId('certificates-page-url')).toContainText(`/u/${handle}`)
    const context = await browser.newContext({ baseURL })
    const visitor = await context.newPage()
    await visitor.goto(`/taker/u/${handle}`)
    await expect(visitor.getByTestId('taker-page-name')).toHaveText('Mei')
    await expect(visitor.getByTestId('taker-page-numbers')).toHaveCount(0)
    await expect(visitor.getByTestId('taker-page-skills')).toHaveCount(0)
    await expect(visitor.getByTestId('taker-page-achievements')).toHaveCount(0)
    await expect(visitor.getByTestId('taker-join')).toBeVisible()
    await accessibleInBoth(visitor, 'public certification page')
    await visitor.goto(`/taker/verify/${'0'.repeat(32)}`)
    await expect(visitor.getByText('No such certificate')).toBeVisible()
    await accessibleInBoth(visitor, 'certificate verify page, unknown number')
    await context.close()
    await on.focus()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('certificates-page-address')).toBeHidden()
  })
