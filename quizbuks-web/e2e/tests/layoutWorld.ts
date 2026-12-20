import type { APIRequestContext, Page, Route } from '@playwright/test'
import { completeQuiz, query } from './content'
import { allowRewardMethods, approvedSponsor } from './publishing'
import { reviewerFor } from './operators'
import { expectSamePage, type SamePageOptions } from './layout'
import { expect, run } from './support'

/*
 * What the whole-page layout checks (layout-taker, layout-sponsor; audit docs/quizbuks/reviews/
 * layout-jump-audit-2026-12-20.md) share: three widths, holding the server's answers so that a page shows as it first
 * paints, and a world with something on every page (a live quiz, one answered with a prize waiting).
 */

export const AUDIT_WIDTHS = [
  { name: 'wide', viewport: { width: 1440, height: 900 } },
  { name: 'laptop', viewport: { width: 1024, height: 768 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
] as const

export const AUDIT_LANGUAGES = ['zh', 'ja', 'en'] as const

/** The language as the person chose it (the platform's keys, D99): no guess by country. */
export async function chooseLanguage(page: Page, language: string) {
  await page.addInitScript((value) => {
    window.localStorage.setItem('jabiz.language', value)
    window.localStorage.setItem('jabiz.language.source', 'choice')
  }, language)
}

/**
 * Holds the page's reads (templates and processes; not sign-in, not the files) until the returned function releases
 * them: what the page shows while it waits is its loading state.
 */
export async function holdReads(page: Page) {
  const held: Route[] = []
  let released = false
  const handler = (route: Route) => {
    if (released) return route.continue()
    held.push(route)
  }
  await page.route('**/api/queries/**', handler)
  await page.route('**/api/processes/**', handler)
  return async () => {
    released = true
    for (const route of held.splice(0)) await route.continue().catch(() => undefined)
    await page.unroute('**/api/queries/**', handler)
    await page.unroute('**/api/processes/**', handler)
  }
}

/** Nothing is loading any more: no placeholder, no busy list, no request in flight. */
export async function settled(page: Page) {
  await page.waitForLoadState('networkidle')
  await expect(page.locator('[data-slot=skeleton]:visible, [data-testid*=placeholder]:visible, [data-testid$=-loading]:visible'))
    .toHaveCount(0, { timeout: 20_000 })
  await page.waitForLoadState('networkidle')
}

/**
 * Opens `path` with the reads held, waits until the loading state has painted (⑦d draws placeholders after 0.3 s),
 * then lets the answers in and expects the filled page to be the same page: what was there stays, placeholders give way
 * to their content in their own frames, lists grow downwards.
 */
export async function expectLoadsInPlace(page: Page, label: string, path: string, ready: () => Promise<void>,
  options: SamePageOptions = {}) {
  const release = await holdReads(page)
  await page.goto(path)
  await page.waitForTimeout(600)
  await expectSamePage(page, `${label} loading → loaded`, async () => {
    await release()
    await ready()
    await settled(page)
  }, options)
}

/**
 * A world with something on each page: a sponsor with a live quiz the taker has not answered, and one the taker passed
 * whose prize (to collect at the counter) waits.
 */
export async function layoutWorld(request: APIRequestContext, takerToken: string) {
  const sponsor = await approvedSponsor(request, 'Lay')
  await allowRewardMethods(request, sponsor.token, ['PLATFORM', 'OFFLINE_REDEEM'])
  const publish = async (name: string, method: 'PLATFORM' | 'OFFLINE_REDEEM') => {
    const quiz = await completeQuiz(request, sponsor.token, { questions: 2 })
    const versionId = (await query(request, sponsor.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0].versionId
    const now = Date.now()
    const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name, regions: ['GLOBAL'],
      startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
      timeLimitSec: 300, passScore: 1, rewardMethod: method,
      redeemDescription: method === 'OFFLINE_REDEEM' ? '试饮装一份' : null,
      tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 2, reward: 100 }] })
    const publicationId = saved.publicationId as string
    const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
    if (submitted.approval === 'PENDING') {
      await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE', {
        requestId: submitted.approvalRequestId, decision: 'APPROVE' })
    }
    await expect.poll(async () => {
      const response = await request.post('/api/queries/qb.app.publication', {
        headers: { Authorization: `Bearer ${takerToken}` },
        data: { params: { publicationId, at: new Date().toISOString(), country: 'JP' } },
      })
      if (!response.ok()) return false
      return ((await response.json()).items ?? [])[0]?.canStart === true
    }, { message: 'the publication goes live', timeout: 30_000 }).toBe(true)
    return publicationId
  }
  const open = await publish(`一片叶子背后的山 ${Date.now() % 10_000}`, 'OFFLINE_REDEEM')
  const answered = await publish(`雪乡的一天 ${Date.now() % 10_000}`, 'OFFLINE_REDEEM')
  const started = await run(request, takerToken, 'QB_ATTEMPT_START', { publicationId: answered })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const answers = questions.map((q) => ({ questionNo: q.no,
    selected: q.options.filter((o) => o.text.startsWith('Right')).map((o) => o.no) }))
  await run(request, takerToken, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId: answered, answers })
  return { sponsor, open, answered, attemptId: started.attemptId as string }
}

/**
 * For checking a change on this machine without rebuilding the jar: LAYOUT_LOCAL_BUILDS="biz=<dir>,taker=<dir>,
 * sponsor=<dir>" serves those prefixes' pages and files from freshly built directories (`VITE_BASE=/<prefix>/ pnpm build
 * --outDir <dir>`); the API is still the server's. Not set in CI.
 */
export async function serveLocalBuilds(page: Page) {
  const setting = process.env.LAYOUT_LOCAL_BUILDS
  if (!setting) return
  const { existsSync, readFileSync, statSync } = await import('node:fs')
  const { extname, join } = await import('node:path')
  const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
    '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain' }
  for (const entry of setting.split(',')) {
    const [prefix, dir] = entry.split('=')
    await page.route(new RegExp(`^https?://[^/]+/${prefix}(/|$)`), async (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() !== 'GET') return route.fallback()
      const rest = decodeURIComponent(url.pathname.slice(prefix.length + 2))
      let file = join(dir, rest)
      if (!existsSync(file) || statSync(file).isDirectory()) {
        file = existsSync(join(file, 'index.html')) ? join(file, 'index.html') : join(dir, 'index.html')
      }
      // A service worker of the jar's would serve its own copies: none from here.
      if (/sw\.js$/.test(file)) return route.fulfill({ status: 404, body: '' })
      if (extname(file) === '.html') {
        // The values the server writes into the page (`{{jabiz:名}}`, 17g) are taken from the jar's own page.
        let html = readFileSync(file, 'utf8')
        if (html.includes('{{jabiz:')) {
          const live = await (await route.fetch({ url: `${url.origin}/${prefix}/` })).text()
          html = html.replace(/<meta name="([^"]+)" content="\{\{jabiz:[^}]+\}\}"/g, (_whole, name: string) => {
            const value = new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(live)?.[1] ?? ''
            return `<meta name="${name}" content="${value}"`
          })
        }
        return route.fulfill({ status: 200, contentType: types['.html'], body: html })
      }
      return route.fulfill({ status: 200, contentType: types[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) })
    })
  }
}
