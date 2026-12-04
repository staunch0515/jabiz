import { vi } from 'vitest'

/*
 * The server as the staff pages see it (tests only): a verified taker in Japan, on a Sponsor's staff when told so.
 * Records what was posted.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }
export const USER = '01a0f4fe-4660-7000-8000-0000000000aa'

/** The Sponsor of the boards (㊱ ㊼ ㉝). */
export const PLACE = { sponsorId: 's1', sponsorCompany: '云岭茶舍（样板）', sponsorAvatar: null,
  sponsorHandle: 'yunling', addedAt: '2026-10-20T00:00:00Z' }
export const ISSUED = { status: 200, body: { output: { redeemKey: 'staff-key-1', kind: 'ROTATING',
  issuedAt: '2026-10-20T01:00:00Z', expiresAt: '2026-10-20T01:02:00Z' } } }

/** A row of the counter's lists (`qb.app.staff-redemptions`). */
export const counterPrize = (over: Record<string, unknown>) => ({ redemptionId: 'r1', code: 'C-ABCD1234',
  publicationName: '一片叶子背后的山', takerName: '张**', description: '古树普洱试饮装 1 份', status: 'CLAIMED',
  claimedAt: '2026-12-02T06:40:00Z', confirmBy: new Date(Date.now() + 4 * 60_000 - 1_000).toISOString(),
  redeemedAt: null, ...over })

/** A row of `qb.app.staff-handled`: 14:12 in Japan on 2 December unless told otherwise. */
export const handledPrize = (n: number, over: Record<string, unknown> = {}) => ({ redemptionId: `h${n}`,
  code: `C-0000000${n}`, publicationName: '一片叶子背后的山', takerName: '张**', description: '古树普洱试饮装 1 份',
  amount: 100, redeemedAt: '2026-12-02T05:12:00Z', ...over })

export const TOTALS = { todayCount: 3, todayValue: 300, weekCount: 4, weekValue: 400, monthCount: 4,
  monthValue: 400, zone: 'Asia/Tokyo' }
export const NO_TOTALS = { todayCount: 0, todayValue: 0, weekCount: 0, weekValue: 0, monthCount: 0, monthValue: 0,
  zone: 'Asia/Tokyo' }

export interface StaffServer {
  /** The sponsor whose staff the taker is on; none by default. */
  staffOf?: Record<string, unknown> | null
  /** The counter's prizes, answered by their status filter. */
  counter?: Record<string, unknown>[]
  processes?: Record<string, { status: number; body: unknown }>
  /** What the staff member handed over, by period (the same rows for every period unless given). */
  handled?: Record<string, unknown>[] | Partial<Record<'TODAY' | 'WEEK' | 'MONTH' | 'ALL', Record<string, unknown>[]>>
  totals?: Record<string, unknown> | null
  /** The pass a counter reads (`QB_STAFF_REDEMPTION_PASS_CHECK`). */
  pass?: Record<string, unknown>
}

export function staffServer(options: StaffServer = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let staffOf = options.staffOf ?? null
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)
    if (process) {
      if (process[1] === 'QB_STAFF_LEAVE') staffOf = null
      if (process[1] === 'QB_STAFF_CODE_GET' && !options.processes?.QB_STAFF_CODE_GET) {
        return json(200, { output: { code: 'ST-8K2F-4Q' } })
      }
      if (process[1] === 'QB_STAFF_REDEMPTION_PASS_CHECK' && options.pass) return json(200, { output: options.pass })
      const answer = options.processes?.[process[1]] ?? { status: 404, body: {} }
      return json(answer.status, answer.body)
    }
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: USER, displayName: 'Kai', email: 'kai@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Kai', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.app.staff-of':
        return json(200, { items: staffOf ? [staffOf] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.staff-redemptions': {
        const filter = (body as { filters?: { field: string; value: string }[] } | null)?.filters
          ?.find((f) => f.field === 'status')
        const items = (options.counter ?? []).filter((row) => !filter || row.status === filter.value)
        return json(200, { items, offset: 0, limit: 50 })
      }
      case '/api/queries/qb.app.staff-handled': {
        const read = body as { limit?: number; offset?: number; params?: { period?: string } } | null
        const period = (read?.params?.period ?? 'TODAY') as 'TODAY'
        const all = Array.isArray(options.handled) ? options.handled : options.handled?.[period] ?? []
        const offset = Number(read?.offset ?? 0)
        const limit = Number(read?.limit ?? 20)
        return json(200, { items: all.slice(offset, offset + limit), offset, limit, total: all.length })
      }
      case '/api/queries/qb.app.staff-handled-totals': {
        const totals = options.totals === undefined ? (staffOf ? TOTALS : null) : options.totals
        return json(200, { items: totals ? [totals] : [], offset: 0, limit: 1 })
      }
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  const queries = (id: string) => posted.filter((p) => p.path === `/api/queries/${id}`).map((p) => p.body)
  return { posted, processCalls, queries,
    setStaffOf: (place: Record<string, unknown> | null) => { staffOf = place } }
}
