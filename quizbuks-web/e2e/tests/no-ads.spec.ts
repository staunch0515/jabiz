import type { Page } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, test } from './support'
import { fundedSponsor, taker } from './play'

/*
 * No ads (the requester, 2026-12-19: "Google Adsense 广告全部删除了。不要了。"; deploy/quizbuks/DEPLOY.md "Google AdSense
 * （已撤下）"): the Taker's home, the Sponsor app and the business site /biz/ ask nothing of Google's ad hosts and carry
 * neither AdSense's verification tag nor its loader. The loader used to stay out of automated browsers on its own, so
 * the pages' heads are checked as well as the requests.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const AD_HOSTS = /googlesyndication|doubleclick|adtrafficquality|adservice\.google|googleadservices/i

/** Every request of the page's context (its frames and pop-ups too), from now on. */
function requestsOf(page: Page): string[] {
  const urls: string[] = []
  page.context().on('request', (request) => urls.push(request.url()))
  return urls
}

async function expectNoAds(page: Page, urls: string[], where: string) {
  await page.waitForLoadState('networkidle')
  expect(urls.filter((url) => AD_HOSTS.test(url)), `${where}: requests to ad hosts`).toEqual([])
  await expect(page.locator('meta[name="google-adsense-account"]'), where).toHaveCount(0)
  await expect(page.locator('script[src*="adsbygoogle"], ins.adsbygoogle'), where).toHaveCount(0)
}

test('the Learner home, the Sponsor app and the business site load no ads', async ({ page, request }) => {
  const urls = requestsOf(page)

  for (const path of ['/biz/', '/biz/zh/', '/biz/ja/sponsors/']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await expectNoAds(page, urls, path)
  }

  const { email: takerEmail } = await taker(request, 'Aoi')
  await signIn(page, '/taker/', takerEmail)
  await page.goto('/taker/')
  await expect(page.getByTestId('home')).toBeVisible()
  await expectNoAds(page, urls, 'the Learner home')

  const { email: sponsorEmail } = await fundedSponsor(request)
  await signIn(page, '/sponsor/', sponsorEmail)
  await expect(page).toHaveURL(/\/sponsor\//)
  await expectNoAds(page, urls, 'the Sponsor app')

  expect(urls.some((url) => url.includes('/sponsor/')), 'the Sponsor app was opened').toBe(true)
})
