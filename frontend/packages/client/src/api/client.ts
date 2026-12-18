import createClient from 'openapi-fetch'
import type { paths } from './schema'
import { observedFetch } from './availability'
import { ApiError, toApiError } from './problem'
import { session, withRefreshLock } from './session'

/**
 * The typed API client, generated from the backend's OpenAPI document (docs/design/12-frontend.md section 3).
 * Every request carries the access token and the UI language (the server localizes messages and labels by
 * Accept-Language). A 401 triggers one refresh of the session, then the request is repeated once.
 */
let language = 'zh'

export function setApiLanguage(lang: string) {
  language = lang
}

/** The UI language the requests carry; also for calls made without the session (public visitor processes). */
export function apiLanguage(): string {
  return language
}

const SESSION_PATHS = ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout']
/** The step-up itself never asks for a step-up (but is refreshed on 401 like any other call). */
const STEP_UP_PATH = '/api/auth/step-up'

/**
 * Asks the user for a second factor when an operation requires a recent one (403 MFA_REQUIRED, docs/design/
 * 10-security.md section 10); resolves true once a new access token is stored. Set by the StepUpProvider.
 */
type StepUpHandler = () => Promise<boolean>
let stepUpHandler: StepUpHandler | null = null

export function setStepUpHandler(handler: StepUpHandler | null) {
  stepUpHandler = handler
}

let steppingUp: Promise<boolean> | null = null

/** Whether a response asks for a step-up: concurrent requests share one prompt. */
async function stepUpFor(response: Response): Promise<boolean> {
  if (response.status !== 403 || !stepUpHandler) return false
  try {
    const problem = (await response.clone().json()) as { violations?: { ruleCode?: string }[] }
    if (!problem.violations?.some((v) => v.ruleCode === 'MFA_REQUIRED')) return false
  } catch {
    return false
  }
  const handler = stepUpHandler
  steppingUp ??= handler().finally(() => {
    steppingUp = null
  })
  return steppingUp
}

function decorate(request: Request): Request {
  request.headers.set('Accept-Language', language)
  const token = session.accessToken()
  if (token && !request.headers.has('Authorization')) {
    request.headers.set('Authorization', `Bearer ${token}`)
  }
  return request
}

let refreshing: Promise<boolean> | null = null

/** How long a refresh may take before it counts as a network failure (the lock is held meanwhile). */
const REFRESH_TIMEOUT_MS = 15_000

/** Answers that refuse the refresh token itself: the session is over. Anything else (5xx, 429, network) may pass. */
const REFUSED = new Set([400, 401, 403, 422])

function timeLimit(): AbortSignal | undefined {
  return typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(REFRESH_TIMEOUT_MS) : undefined
}

/** The refresh itself, with the token read only now: under the lock, after any other tab's turn. */
async function exchange(): Promise<boolean> {
  const refreshToken = await session.lockedRefreshToken()
  if (!refreshToken) return false
  try {
    const response = await globalThis.fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': language },
      body: JSON.stringify({ refreshToken, entry: session.entry() }),
      signal: timeLimit(),
    })
    if (!response.ok) {
      // Refused: the session is over (in every tab, when kept on the device). A passing failure keeps it for later.
      if (REFUSED.has(response.status)) session.clear()
      return false
    }
    const tokens = (await response.json()) as { accessToken: string; refreshToken: string }
    await session.storeShared(tokens.accessToken, tokens.refreshToken)
    return true
  } catch {
    return false
  }
}

/**
 * Tabs sharing a refresh token kept on the device (decision D43 item 2) take turns: each reads the token only once it
 * holds the entry's lock, so a token another tab has just rotated is never sent again (the server would take that
 * for a stolen token and end the session everywhere). A token kept in the tab is the tab's own and needs no lock.
 */
function refresh(): Promise<boolean> {
  if (!session.refreshToken()) return Promise.resolve(false)
  return withRefreshLock(exchange)
}

/**
 * Ends the session: clears it here and signs the refresh token out on the server, under the refresh lock, so that a
 * refresh in another tab can neither use the token at the same time nor store a new one after it.
 */
export function endSession(): Promise<void> {
  return withRefreshLock(async () => {
    const refreshToken = await session.lockedRefreshToken()
    session.clear()
    if (!refreshToken) return
    try {
      await globalThis.fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': language },
        body: JSON.stringify({ refreshToken }),
        signal: timeLimit(),
      })
    } catch {
      // The local session is gone either way.
    }
  })
}

/** Options of {@link refreshSession}. */
export interface RefreshOptions {
  /**
   * A refresh of its own rather than joining one under way: after something changed what new tokens say (an address
   * just verified, decision D36), a refresh that started before it does not count.
   */
  force?: boolean
}

/** Refreshes the session; concurrent callers share one refresh (a refresh token can be used only once). */
export function refreshSession(options: RefreshOptions = {}): Promise<boolean> {
  if (options.force && refreshing) {
    return refreshing.then(() => refreshSession(options))
  }
  refreshing ??= refresh().finally(() => {
    refreshing = null
  })
  return refreshing
}

/** Waits for a refresh this tab has under way (if any): its outcome, or nothing. */
export async function refreshSettled(): Promise<void> {
  await refreshing?.catch(() => false)
}

async function authFetch(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname
  const retry = request.clone()
  const again = request.clone()
  // Every call notes whether the service answered (17x): the proxy's maintenance page is not the application's error.
  let response = await observedFetch(decorate(request))
  if (response.status === 401 && !SESSION_PATHS.includes(path) && session.refreshToken()) {
    // A refused refresh has already ended the session; a failed one (network) keeps it for the next attempt.
    if (await refreshSession()) {
      retry.headers.delete('Authorization')
      response = await observedFetch(decorate(retry))
    }
  }
  if (!SESSION_PATHS.includes(path) && path !== STEP_UP_PATH && (await stepUpFor(response))) {
    again.headers.delete('Authorization')
    return observedFetch(decorate(again))
  }
  return response
}

/**
 * fetch with the session for calls outside the typed client (uploads, file contents): the same headers and the same
 * single refresh on 401. The body is passed as given, so a FormData upload is streamed by the browser. `init` may be a
 * function, called for each attempt: for a body that must say what is current when it is sent.
 */
export async function sessionFetch(
  path: string,
  request: RequestInit | (() => RequestInit | Promise<RequestInit>) = {},
): Promise<Response> {
  const send = async () => {
    const init = typeof request === 'function' ? await request() : request
    const headers = new Headers(init.headers)
    headers.set('Accept-Language', language)
    const token = session.accessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return observedFetch(path, { ...init, headers })
  }
  let response = await send()
  if (response.status === 401 && session.refreshToken() && (await refreshSession())) {
    response = await send()
  }
  if (await stepUpFor(response)) {
    return send()
  }
  return response
}

/**
 * Confirms the signed-in user with a second factor: stores the new access token. Throws an {@link ApiError} with the
 * server's violations (MFA_CODE_INVALID, MFA_NOT_ENROLLED) when refused.
 */
export async function stepUp(code: string): Promise<void> {
  const answer = await unwrap(api.POST('/api/auth/step-up', { body: { code } }))
  session.storeAccess(answer.accessToken!)
}

/**
 * A typed client of other paths with the platform's session (decision D43; docs/design/12-frontend.md section 12):
 * an application's own single-page application passes the types generated from its own OpenAPI snapshot. Every call
 * carries the access token and the language, is refreshed once on 401 and stepped up on MFA_REQUIRED, as with
 * {@link api}; processes and templates still go through runProcess / runQuery.
 */
export function createApiClient<Paths extends object>() {
  return createClient<Paths>({
    baseUrl: typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
    fetch: authFetch,
  })
}

export const api = createApiClient<paths>()

/** The data of a successful call; otherwise throws an {@link ApiError} with the server's violations. */
export async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call
  if (!response.ok || error !== undefined) {
    throw await toApiError(response, error)
  }
  return data as T
}

export { ApiError }
