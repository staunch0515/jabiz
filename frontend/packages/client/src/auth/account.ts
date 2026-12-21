import { useSyncExternalStore } from 'react'
import { api, sessionFetch, unwrap } from '../api/client'
import { ApiError, toApiError } from '../api/problem'
import type { components } from '../api/schema'
import { session, withRefreshLock } from '../api/session'

/**
 * The account functions without a page (decision D43; docs/design/10-security.md section 15): what the sign-up,
 * mailed-link and password pages of `@jabiz/ui` call, for an application that draws its own pages instead. They all
 * act for the frontend's sign-in entry unless another is named. Each throws an {@link ApiError} when refused.
 */

/** What a sign-in entry offers (`GET /api/auth/entries/{name}`), with its session's persistence (phase 16m). */
export type EntryInfo = components['schemas']['EntryInfo']

const entries = new Map<string, Promise<EntryInfo>>()

/** The entry's public settings, asked once per page (a failure is asked again next time). */
export function entryInfo(name: string = session.entry()): Promise<EntryInfo> {
  let info = entries.get(name)
  if (!info) {
    info = unwrap(api.GET('/api/auth/entries/{name}', { params: { path: { name } } })) as Promise<EntryInfo>
    info.catch(() => entries.delete(name))
    entries.set(name, info)
  }
  return info
}

/** Forgets what {@link entryInfo} read (tests, or after the configured entry changed). */
export function forgetEntryInfo() {
  entries.clear()
}

/**
 * Reads where the entry keeps its session and keeps the refresh token there (decision D43 item 2). The administration
 * is always `tab` and is not asked. A failure leaves things as they are.
 */
export async function loadSessionSettings(): Promise<void> {
  if (session.entry() === 'admin') return
  try {
    const info = await entryInfo()
    await session.applyPersistence(info.sessionPersistence === 'device' ? 'device' : 'tab')
  } catch {
    // Offline or refused: the token stays where it was found.
  }
}

/** The body of `POST /api/auth/account/password`. */
type PasswordChange = components['schemas']['PasswordRequest']

export interface Registration {
  email: string
  password: string
  displayName?: string
  /** The language of the mails (a platform language); the interface language when absent. */
  locale?: string
}

/**
 * Registers an account at the frontend's entry (decision D36): answered 202 alike whether the address is new, taken or
 * refused, so that nobody learns who has an account; the mail says what happened.
 */
export async function register(registration: Registration, entry: string = session.entry()): Promise<void> {
  await unwrap(api.POST('/api/auth/register', { body: { ...registration, entry } }))
}

/** Asks for a link to choose a new password; answered alike whatever the address. */
export async function requestPasswordReset(email: string, entry: string = session.entry()): Promise<void> {
  await unwrap(api.POST('/api/auth/password-reset/request', { body: { email: email.trim(), entry } }))
}

/**
 * The address of a password reset link, without using it (decision D86): its page says whose password is set. A link
 * that would not set one throws `TOKEN_INVALID`.
 */
export async function checkPasswordReset(token: string): Promise<{ email?: string }> {
  const check = await unwrap(api.POST('/api/auth/password-reset/check', { body: { token } }))
  return check.email ? { email: check.email } : {}
}

const RESET_ADDRESS_KEY = 'jabiz.resetAddress.'

/**
 * Hands the address typed on the sign-in page to the page that asks for a password reset link (phase 17zz36): kept in
 * this tab only, until {@link takeResetAddress} reads it once; never in the address bar, never on the device.
 */
export function keepResetAddress(email: string, entry: string = session.entry()): void {
  try {
    if (email.trim()) sessionStorage.setItem(RESET_ADDRESS_KEY + entry, email.trim())
    else sessionStorage.removeItem(RESET_ADDRESS_KEY + entry)
  } catch {
    // Storage refused: the page starts empty.
  }
}

/** The address {@link keepResetAddress} handed over, once; null when none. */
export function takeResetAddress(entry: string = session.entry()): string | null {
  try {
    const value = sessionStorage.getItem(RESET_ADDRESS_KEY + entry)
    sessionStorage.removeItem(RESET_ADDRESS_KEY + entry)
    return value
  } catch {
    return null
  }
}

/**
 * The address a refusal tells its caller (decision D86): that of a sign-in link that can no longer be used
 * (`TOKEN_INVALID` of {@link checkEmailLink}), or the one an identity provider vouched for (`OIDC_ACCOUNT_EXISTS`).
 * Undefined for any other error.
 */
export function problemEmail(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  const email = error.problem.email
  return typeof email === 'string' && email ? email : undefined
}

/** Sets a new password with the token of the mailed link; ends the account's sessions (no session is opened). */
export async function confirmPasswordReset(token: string, password: string): Promise<void> {
  await unwrap(api.POST('/api/auth/password-reset/confirm', { body: { token, password } }))
}

/**
 * Accepts an administrator's invitation (decision D63): sets the account's password with the token of the mailed link,
 * which also proves the address; no session is opened, the person signs in afterwards.
 */
export async function acceptInvitation(token: string, password: string): Promise<void> {
  await unwrap(api.POST('/api/auth/invitation/confirm', { body: { token, password } }))
}

/** Asks for a new verification mail; answered alike whatever the address. */
export async function resendVerification(email: string, entry: string = session.entry()): Promise<void> {
  await unwrap(api.POST('/api/auth/verify-email/resend', { body: { email: email.trim(), entry } }))
}

/** What a verification link needs, and whether it is being used in the signed-in user's own session. */
export interface VerificationCheck {
  passwordRequired: boolean
  /** The link was checked in this frontend's session: use it there too ({@link confirmVerificationLink}). */
  inSession: boolean
  /** The address the link was mailed to (decisions D86, D93); absent from an older server. */
  email?: string
}

function hasSession(): boolean {
  return session.accessToken() !== null || session.refreshToken() !== null
}

/**
 * What a verification link needs (a dry run). With a session, asked in it (decision D61 item 4): the account's own
 * session stands for its password, so an account opened through an identity provider (it has none) is verified and
 * kept. A session the server no longer takes (401) is no reason to fail the link: then asked anonymously.
 */
export async function checkVerificationLink(token: string): Promise<VerificationCheck> {
  if (hasSession()) {
    try {
      const check = await unwrap(api.POST('/api/auth/account/verify-email/check', { body: { token } }))
      return { passwordRequired: check.passwordRequired ?? false, inSession: true, email: check.email ?? undefined }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e
    }
  }
  const check = await unwrap(api.POST('/api/auth/verify-email/check', { body: { token } }))
  return { passwordRequired: check.passwordRequired ?? false, inSession: false, email: check.email ?? undefined }
}

/** Proves the address with a verification link, in the session when it was checked there. */
export async function confirmVerificationLink(token: string, inSession: boolean,
  passwords: { password?: string; newPassword?: string } = {}): Promise<void> {
  await unwrap(api.POST(inSession ? '/api/auth/account/verify-email/confirm' : '/api/auth/verify-email',
    { body: { token, ...passwords } }))
}

export interface EmailLinkRequest {
  /**
   * The path the link leads back to once signed in: from the site's root, within the entry's front end (`app-path`),
   * such as `/portal/p/123?ref=share`; the entry's home when absent.
   */
  to?: string
  /** The language of the mail (a platform language); the interface language when absent. */
  locale?: string
}

/**
 * Asks for a link to sign in with by mail (decision D54): answered 202 alike for every address, so that nobody learns
 * who has an account. A trusted address of an account gets a link that signs its user in; an address nobody uses gets
 * one that opens an account where the entry opens accounts; any other address gets nothing.
 */
export async function requestEmailLink(email: string, request: EmailLinkRequest = {},
  entry: string = session.entry()): Promise<void> {
  await unwrap(api.POST('/api/auth/email-link', { body: { email: email.trim(), entry, to: request.to,
    locale: request.locale } }))
}

/** The new account a link to an address nobody has opens at an entry with one "continue" (decision D84). */
export interface EmailLinkSignUp {
  /** Required: the name others see. */
  displayName: string
  /** Its language (a platform language); the account has none when absent. */
  locale?: string
  /**
   * Its password, where the entry asks for one on signing up (`signUpPassword` of the entry, decision D101); ignored
   * elsewhere. Missing or too short there: 400 with the field `password`, the link unused.
   */
  password?: string
}

/**
 * What a mailed sign-in link would do, without using it (decision D84): `signUp` when it opens an account that first
 * needs its name (`signInWithEmailLink(token, { displayName })`); `join` when it adds the entry to an account of
 * another entry (phase 17zz35); `email`, the link's address (decision D86). A link that is no good throws
 * `TOKEN_INVALID`, with the address when the server knows the link ({@link problemEmail}); a sign-up guard's refusal
 * throws `SIGN_UP_REFUSED`, as using it would.
 */
/** When a mailed link was asked for and from which browser and system (codes, as for sessions; decision D87). */
export interface LinkRequested {
  at: string
  browser?: string
  os?: string
}

export async function checkEmailLink(token: string): Promise<{
  signUp: boolean
  join: boolean
  email?: string
  requested?: LinkRequested
}> {
  const check = await unwrap(api.POST('/api/auth/email-link/check', { body: { token } }))
  return {
    signUp: check.signUp ?? false,
    join: check.join ?? false,
    ...(check.email ? { email: check.email } : {}),
    ...(check.requestedAt ? {
      requested: {
        at: check.requestedAt,
        ...(check.requestedBrowser ? { browser: check.requestedBrowser } : {}),
        ...(check.requestedOs ? { os: check.requestedOs } : {}),
      },
    } : {}),
  }
}

/** How the person signed in last at an entry with one "continue": only the way, never the address (decision D84). */
export type RememberedSignIn = 'password' | 'link'

const METHOD_KEY = 'jabiz.signInMethod.'

/** The way this device signed in last at the entry, if it remembers one. */
export function lastSignInMethod(entry: string = session.entry()): RememberedSignIn | null {
  try {
    const value = localStorage.getItem(METHOD_KEY + entry)
    return value === 'password' || value === 'link' ? value : null
  } catch {
    return null
  }
}

/** Remembers on this device the way it signed in at the entry. */
export function rememberSignInMethod(method: RememberedSignIn, entry: string = session.entry()): void {
  try {
    localStorage.setItem(METHOD_KEY + entry, method)
  } catch {
    // Storage refused (private mode): the next "continue" mails a link, as for anyone.
  }
}

const ADDRESS_KEY = 'jabiz.signInAddress.'

/**
 * Hands an address to the entry's sign-in page in this tab (phase 17zz50, QuizBuks board ㉟m: "sign in" after a new
 * password opens the password step with the address filled in). Kept in this tab's storage, never in the address bar,
 * and taken once: unlike the way of signing in (`rememberSignInMethod`, decision D84), the address is not remembered.
 */
export function handSignInAddress(email: string, entry: string = session.entry()): void {
  try {
    sessionStorage.setItem(ADDRESS_KEY + entry, email)
  } catch {
    // Storage refused (private mode): the sign-in page starts empty, as for anyone.
  }
}

/**
 * The address handed to the sign-in page in this tab, if any (`handSignInAddress`), without taking it: a render may
 * read it more than once (StrictMode); the page takes it with `takeSignInAddress` once shown.
 */
export function handedSignInAddress(entry: string = session.entry()): string | null {
  try {
    const value = sessionStorage.getItem(ADDRESS_KEY + entry)
    return value && value.includes('@') ? value : null
  } catch {
    return null
  }
}

/** Takes the address handed to the sign-in page in this tab: it is removed, and returned once. */
export function takeSignInAddress(entry: string = session.entry()): string | null {
  const value = handedSignInAddress(entry)
  try {
    sessionStorage.removeItem(ADDRESS_KEY + entry)
  } catch {
    // Nothing to remove.
  }
  return value
}

/**
 * Changes the signed-in user's own password (`POST /api/auth/account/password`, phase 16m; decision D43 item 3): needs
 * the current one, a wrong one counting towards the lock-out. The other sessions end; this one is kept, as its
 * refresh token is sent along.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  // Not api.POST: the body is made for each attempt, since a refresh between them rotates the token, and the session
  // kept is the one of the token current when sent. Read as a refresh reads it (under the lock, from the copy every tab
  // sees alike): this tab's view of localStorage may lag another tab's refresh, and an unknown token keeps no session.
  const response = await sessionFetch('/api/auth/account/password', async () => {
    const refreshToken = await withRefreshLock(() => session.lockedRefreshToken())
    const body: PasswordChange = { currentPassword, newPassword, refreshToken: refreshToken ?? undefined }
    return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  })
  if (!response.ok) throw await toApiError(response)
}

/** The signed-in user's live sessions at this frontend's entry (`GET /api/auth/account/sessions`, phase 16g). */
export type SessionList = components['schemas']['SessionList']
/** One live session: where and with what it was last used, whether it is this one (`current`). */
export type SessionInfo = components['schemas']['SessionView']
/** How many sessions ended, and how long their access tokens may still work. */
export type SessionsRevoked = components['schemas']['Revoked']

/**
 * The signed-in user's live sessions at the entry of this one, the most recently used first (at most 50, `truncated`
 * when there are more). Sessions at other entries (another frontend) are not listed (decision D36).
 */
export async function listSessions(): Promise<SessionList> {
  return unwrap(api.GET('/api/auth/account/sessions')) as Promise<SessionList>
}

/**
 * Ends one of the signed-in user's sessions (`POST /api/auth/account/sessions/{id}/revoke`): it can no longer be
 * refreshed, its access token works until it expires (`effectiveWithinSeconds` of the list). Ending this frontend's
 * own session (`current`) signs it out here as well.
 */
export async function revokeSession(id: string, current = false): Promise<void> {
  await unwrap(api.POST('/api/auth/account/sessions/{id}/revoke', { params: { path: { id } } }))
  if (current) session.clear()
}

/** Ends every other session of the signed-in user at this entry; this one stays. */
export async function revokeOtherSessions(): Promise<SessionsRevoked> {
  return unwrap(api.POST('/api/auth/account/sessions/revoke-others')) as Promise<SessionsRevoked>
}

/** One provider account linked to the signed-in user (`GET /api/auth/account/identities`, phase 16f). */
export type LinkedIdentity = components['schemas']['IdentityView']
/** The account linked by {@link finishIdentityLink}: `LINKED`, or `ALREADY_LINKED` when it was linked before. */
export type IdentityLinked = components['schemas']['LinkResult']

/** The provider accounts linked to the signed-in user, by provider. */
export async function listIdentities(): Promise<LinkedIdentity[]> {
  return unwrap(api.GET('/api/auth/account/identities')) as Promise<LinkedIdentity[]>
}

/**
 * Hands the provider's state and code back to the server to link the account the round trip of `startIdentityLink`
 * proved (decision D39 item 2); the session stays as it is. Refusals are 422 (`IDENTITY_IN_USE`,
 * `IDENTITY_PROVIDER_LINKED`, `IDENTITY_LINK_UNAVAILABLE`, `IDENTITY_LINK_FAILED`).
 */
export async function finishIdentityLink(state: string, code: string, binder: string): Promise<IdentityLinked> {
  return unwrap(api.POST('/api/auth/account/identities/callback', { body: { state, code, binder } })) as
    Promise<IdentityLinked>
}

/**
 * Removes a linked provider account; refused (422 `LAST_SIGN_IN_METHOD`) when it is the only way left to sign in.
 * Sessions signed in through it end at their next refresh.
 */
export async function unlinkIdentity(id: string): Promise<void> {
  await unwrap(api.DELETE('/api/auth/account/identities/{id}', { params: { path: { id } } }))
}

/**
 * Joins another sign-in entry with the signed-in account (`POST /api/auth/account/entries/{entry}/join`, decision
 * D66): that entry's registration roles are added, after the application's sign-up guards. The session stays as it
 * is; the user signs in at the joined entry afterwards. Joining an entry whose roles the account holds already changes
 * nothing. Refusals: 403 `EMAIL_NOT_VERIFIED` (verify the address first), 403 `SIGN_UP_REFUSED` (the message says
 * why), 404 for an entry that does not exist or takes no registrations, 429 `RATE_LIMITED`.
 */
export async function joinEntry(entry: string): Promise<void> {
  await unwrap(api.POST('/api/auth/account/entries/{entry}/join', { params: { path: { entry } } }))
}

/** Whether a failure is the server's refusal with this rule code (and, when given, this status). */
export function isProblem(error: unknown, code: string, status?: number): error is ApiError {
  return error instanceof ApiError && (status === undefined || error.status === status)
    && error.violations.some((v) => v.ruleCode === code)
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** Whether the browser believes it is online; follows the `online` / `offline` events. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true)
}
