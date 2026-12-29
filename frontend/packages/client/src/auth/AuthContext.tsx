import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listenForSessionHandoff } from './handoff'
import { api, endSession, refreshSession as refreshTokens, unwrap, type RefreshOptions } from '../api/client'
import { session } from '../api/session'
import { loadSessionSettings, type EmailLinkSignUp } from './account'
import { passkeySecondStep, passkeySignIn, type PasskeySignInOptions } from './passkey'
import { syncAccountLanguage } from '../i18n'
import { ApiError } from '../api/problem'

/**
 * How far a sign-in got (docs/design/10-security.md section 9): signed in, or a second factor (or its enrolment)
 * comes next under the challenge.
 */
export type SignInStep =
  | { status: 'SIGNED_IN' }
  | {
    status: 'MFA_REQUIRED' | 'MFA_ENROLLMENT_REQUIRED'
    challenge: string
    /** When the server stops taking the challenge (ISO-8601, `challengeExpiresAt`; decision D103). */
    expiresAt?: string
    /** When this device received it (milliseconds of its clock): with `expiresAt`, how long the step lasts. */
    receivedAt?: number
  }

/** The step of a second-step answer, with when its challenge expires and when it arrived here. */
function challengeStep(answer: { status?: string; challenge?: string; challengeExpiresAt?: string }): SignInStep {
  return {
    status: answer.status as 'MFA_REQUIRED' | 'MFA_ENROLLMENT_REQUIRED',
    challenge: answer.challenge!,
    ...(answer.challengeExpiresAt ? { expiresAt: answer.challengeExpiresAt, receivedAt: Date.now() } : {}),
  }
}

/**
 * The join a sign-in offers (decision D104): the password, and the second factor where the account has one, were
 * right, but the account lacks the entry's roles and may join it. `joinAndSignIn` with the challenge joins and signs in.
 */
export interface JoinOffer {
  challenge: string
  /** When the server stops taking the challenge (ISO-8601, `challengeExpiresAt`). */
  expiresAt?: string
  /** When this device received it (milliseconds of its clock). */
  receivedAt?: number
}

/** The join offered by a refused sign-in (401 `JOIN_AVAILABLE`, decision D104); null for any other failure. */
export function joinOffer(error: unknown): JoinOffer | null {
  if (!(error instanceof ApiError) || error.status !== 401
    || !error.violations.some((v) => v.ruleCode === 'JOIN_AVAILABLE')) return null
  const { challenge, challengeExpiresAt } = error.problem
  if (typeof challenge !== 'string' || !challenge) return null
  return { challenge,
    ...(typeof challengeExpiresAt === 'string' ? { expiresAt: challengeExpiresAt, receivedAt: Date.now() } : {}) }
}

export interface AuthState {
  /** False until a stored session has been restored (or found missing). */
  ready: boolean
  signedIn: boolean
  /** The sign-in entry of this frontend (decision D43): sessions, sign-in and refresh are the entry's. */
  entry: string
  userId: string | null
  /** The signed-in user's display name (or user name); null for an actor that is no user. */
  displayName: string | null
  /** The signed-in user's e-mail address; null when none or not known yet. */
  email: string | null
  /**
   * Whether the address was verified when the access token was issued (decision D36); a fresh verification counts
   * after {@link refreshSession} with `force`. False while not known.
   */
  emailVerified: boolean
  /**
   * Whether the user ever set a password (phase 17zz36): one who signed up by a mailed link or an identity provider
   * sets their first through the password reset mail, without a current one. False while not known.
   */
  passwordSet: boolean
  /** When the user last set their password (decision D97), ISO 8601; null when none, unknown or set before it was kept. */
  passwordChangedAt: string | null
  permissions: ReadonlySet<string>
  /** After how many seconds without activity the session is locked (section 11); null until known or never. */
  idleTimeoutSeconds: number | null
  /** The span of business time the session's data is limited to (section 13.2); null when not limited. */
  dataPeriod: DataPeriod | null
  signIn(userName: string, password: string): Promise<SignInStep>
  /** The second step of a sign-in: a TOTP or recovery code under the challenge. */
  verify(challenge: string, code: string): Promise<void>
  /**
   * Signs in with one of the user's passkeys at this entry (decision D71): two factors, so no second step follows.
   * Throws `PasskeyCancelledError` when the person closed the system's dialog.
   */
  signInWithPasskey(options?: PasskeySignInOptions): Promise<void>
  /** The second step of a sign-in with one of the challenge's user's passkeys instead of a code. */
  verifyWithPasskey(challenge: string): Promise<void>
  /**
   * Takes the join a sign-in offered ({@link joinOffer}, decision D104): the entry's roles, then the session; or the
   * enrolment of a second factor a new role requires.
   */
  joinAndSignIn(challenge: string): Promise<SignInStep>
  /** The return from an identity provider (docs/design/10-security.md section 12): state and code. */
  signInWithProvider(state: string, code: string, binder: string): Promise<SignInStep>
  /**
   * The token of a mailed sign-in link (decision D54); used once, whatever the answer. A link that opens an account at
   * an entry with one "continue" needs its name first (`signUp` of `checkEmailLink`, decision D84): without one it is
   * refused (422 `REQUIRED`) and stays unused.
   */
  signInWithEmailLink(token: string, signUp?: EmailLinkSignUp): Promise<SignInStep>
  /**
   * A token another platform signed for the person in front of it, such as the session token of a page embedded in a
   * shop's administration (decision D59), at this entry; used once, whatever the answer. Ask the platform for a fresh
   * token for every sign-in.
   */
  signInWithExternalToken(token: string): Promise<SignInStep>
  /** New tokens for the session: with `force`, after the address was verified, so that the new ones say so. */
  refreshSession(options?: RefreshOptions): Promise<boolean>
  signOut(): Promise<void>
  /** Whether the user holds the permission ("*" holds all). Only decides what the UI offers; the server checks. */
  can(permission: string): boolean
}

const AuthContext = createContext<AuthState | null>(null)

/** Either end may be open; the end is exclusive. */
export interface DataPeriod {
  from?: string
  to?: string
}

interface Identity {
  userId: string
  displayName: string | null
  email: string | null
  emailVerified: boolean
  passwordSet: boolean
  passwordChangedAt: string | null
  permissions: string[]
  idleTimeoutSeconds: number
  dataPeriod: DataPeriod | null
}

const USER_NAME_KEY = 'jabiz.userName'

/** The name last signed in with in this tab, to fill in again after an idle lock (not a secret). */
export function lastUserName(): string | undefined {
  try {
    return window.sessionStorage.getItem(USER_NAME_KEY) ?? undefined
  } catch {
    return undefined
  }
}

function rememberUserName(userName: string) {
  try {
    window.sessionStorage.setItem(USER_NAME_KEY, userName)
  } catch {
    // Only a convenience.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const token = useSyncExternalStore(session.subscribe, session.accessToken, () => null)
  const [ready, setReady] = useState(false)

  // A reload keeps the refresh token (stored) but not the access token: restore the session once. Where the entry
  // keeps it is read alongside; a token found on the device is used meanwhile (only the server put it there).
  useEffect(() => {
    let cancelled = false
    void loadSessionSettings()
    const restore = session.refreshToken() && !session.accessToken() ? refreshTokens() : Promise.resolve(false)
    void restore.finally(() => {
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Decision D89: a mail-link page of this browser may ask for this tab's session (its own user's link only).
  useEffect(() => listenForSessionHandoff(), [])

  // Who the token belongs to: asked from the server rather than decoded, so the UI never trusts unverified claims.
  const me = useQuery({
    queryKey: ['auth', 'identity', token],
    enabled: !!token,
    staleTime: Infinity,
    queryFn: async (): Promise<Identity | null> => {
      const answer = await unwrap(api.GET('/api/auth/me'))
      if (answer.entry && answer.entry !== session.entry()) {
        // A session of another entry (decision D43 item 1) is never this frontend's: it ends here (signed out).
        session.clear()
        return null
      }
      return {
        userId: answer.userId ?? '',
        displayName: answer.displayName ?? null,
        email: answer.email ?? null,
        emailVerified: answer.emailVerified ?? false,
        passwordSet: answer.passwordSet ?? true,
        passwordChangedAt: answer.passwordChangedAt ?? null,
        permissions: answer.permissions ?? [],
        idleTimeoutSeconds: answer.idleTimeoutSeconds ?? 0,
        dataPeriod:
          answer.dataFrom || answer.dataTo ? { from: answer.dataFrom ?? undefined, to: answer.dataTo ?? undefined } : null,
      }
    },
  })
  const identity = token ? me.data ?? null : null
  const signedInUser = identity?.userId || null

  // Decision D99: once a sign-in or a restored session names the user, the interface shows the account's language
  // (or saves to it the one chosen on this device while signed out).
  useEffect(() => {
    if (signedInUser) void syncAccountLanguage()
  }, [signedInUser])

  const signIn = useCallback(
    async (userName: string, password: string): Promise<SignInStep> => {
      const answer = await unwrap(api.POST('/api/auth/login', { body: { userName, password, entry: session.entry() } }))
      rememberUserName(userName)
      if (answer.status === 'MFA_REQUIRED' || answer.status === 'MFA_ENROLLMENT_REQUIRED') {
        return challengeStep(answer)
      }
      session.store(answer.accessToken!, answer.refreshToken!)
      queryClient.clear()
      return { status: 'SIGNED_IN' }
    },
    [queryClient],
  )

  const signInWithProvider = useCallback(
    async (state: string, code: string, binder: string): Promise<SignInStep> => {
      const answer = await unwrap(api.POST('/api/auth/oidc/callback', { body: { state, code, binder } }))
      if (answer.status === 'MFA_REQUIRED' || answer.status === 'MFA_ENROLLMENT_REQUIRED') {
        return challengeStep(answer)
      }
      session.store(answer.accessToken!, answer.refreshToken!)
      queryClient.clear()
      return { status: 'SIGNED_IN' }
    },
    [queryClient],
  )

  const signInWithEmailLink = useCallback(
    async (token: string, signUp?: EmailLinkSignUp): Promise<SignInStep> => {
      const answer = await unwrap(api.POST('/api/auth/email-link/confirm', { body: { token,
        displayName: signUp?.displayName, locale: signUp?.locale, password: signUp?.password } }))
      if (answer.status === 'MFA_REQUIRED' || answer.status === 'MFA_ENROLLMENT_REQUIRED') {
        return challengeStep(answer)
      }
      session.store(answer.accessToken!, answer.refreshToken!)
      queryClient.clear()
      return { status: 'SIGNED_IN' }
    },
    [queryClient],
  )

  const signInWithExternalToken = useCallback(
    async (token: string): Promise<SignInStep> => {
      const answer = await unwrap(api.POST('/api/auth/external-token', { body: { token, entry: session.entry() } }))
      if (answer.status === 'MFA_REQUIRED' || answer.status === 'MFA_ENROLLMENT_REQUIRED') {
        return challengeStep(answer)
      }
      session.store(answer.accessToken!, answer.refreshToken!)
      queryClient.clear()
      return { status: 'SIGNED_IN' }
    },
    [queryClient],
  )

  const verify = useCallback(
    async (challenge: string, code: string) => {
      const tokens = await unwrap(api.POST('/api/auth/challenge/verify', { body: { challenge, code } }))
      session.store(tokens.accessToken!, tokens.refreshToken!)
      queryClient.clear()
    },
    [queryClient],
  )

  const joinAndSignIn = useCallback(
    async (challenge: string): Promise<SignInStep> => {
      const answer = await unwrap(api.POST('/api/auth/challenge/join', { body: { challenge } }))
      if (answer.status === 'MFA_REQUIRED' || answer.status === 'MFA_ENROLLMENT_REQUIRED') {
        return challengeStep(answer)
      }
      session.store(answer.accessToken!, answer.refreshToken!)
      queryClient.clear()
      return { status: 'SIGNED_IN' }
    },
    [queryClient],
  )

  const signInWithPasskey = useCallback(
    async (options?: PasskeySignInOptions) => {
      const tokens = await passkeySignIn(options)
      session.store(tokens.accessToken!, tokens.refreshToken!)
      queryClient.clear()
    },
    [queryClient],
  )

  const verifyWithPasskey = useCallback(
    async (challenge: string) => {
      const tokens = await passkeySecondStep(challenge)
      session.store(tokens.accessToken!, tokens.refreshToken!)
      queryClient.clear()
    },
    [queryClient],
  )

  const signOut = useCallback(async () => {
    const ended = endSession()
    queryClient.clear()
    await ended
  }, [queryClient])

  const value = useMemo<AuthState>(() => {
    const permissions = new Set(identity?.permissions ?? [])
    return {
      ready,
      signedIn: !!token,
      entry: session.entry(),
      userId: identity?.userId ?? null,
      displayName: identity?.displayName ?? null,
      email: identity?.email ?? null,
      emailVerified: identity?.emailVerified ?? false,
      passwordSet: identity?.passwordSet ?? true,
      passwordChangedAt: identity?.passwordChangedAt ?? null,
      permissions,
      idleTimeoutSeconds: identity?.idleTimeoutSeconds || null,
      dataPeriod: identity?.dataPeriod ?? null,
      signIn,
      verify,
      signInWithPasskey,
      verifyWithPasskey,
      joinAndSignIn,
      signInWithProvider,
      signInWithEmailLink,
      signInWithExternalToken,
      // A new access token changes the identity query's key, so the identity is asked again.
      refreshSession: refreshTokens,
      signOut,
      can: (permission: string) => permissions.has('*') || permissions.has(permission),
    }
  }, [ready, token, identity, signIn, verify, signInWithPasskey, verifyWithPasskey, joinAndSignIn, signInWithProvider, signInWithEmailLink, signInWithExternalToken,
    signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const state = useContext(AuthContext)
  if (!state) throw new Error('useAuth outside AuthProvider')
  return state
}

/** The session when there is an {@link AuthProvider} around, else null: for components that also work without. */
export function useOptionalAuth(): AuthState | null {
  return useContext(AuthContext)
}
