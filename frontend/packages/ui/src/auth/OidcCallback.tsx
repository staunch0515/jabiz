import {
  finishIdentityLink,
  isProblem,
  keepSignInStep,
  languages,
  pendingProvider as storedProvider,
  problemEmail,
  requestEmailLink,
  startProviderSignIn,
  takeBinder as takeStoredBinder,
  pendingPurpose as storedPurpose,
  takeReturnPath as takeStoredReturnPath,
  useOptionalAuth,
  type AuthState,
  type IdentityLinked,
  type OidcPurpose,
  type SignInStep,
} from '@jabiz/client'
import { TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PageState } from '../components/page-state'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { Skeleton } from '../components/ui/skeleton'
import { AuthFrame, useMainButtonClass } from './frame'
import { MailSent } from './MailSent'
import { AUTH_NAMESPACE } from './messages'
import { oidcProviderName, useOidcProviders, type OidcProvider } from './OidcButtons'
import { useRetryWait } from './entry'
import { refusal } from './problems'

export interface OidcCallbackProps {
  /** Where to go after the round trip when the start did not say: the frontend's home. */
  fallbackPath: string
  /**
   * The application's name, the page's heading: the page is an entry page like the others (phase 17zk, gap 4); the
   * {@link EntryLayoutProvider}'s when absent.
   */
  brand?: ReactNode
  /** Offers the appearance as well as the language (default true). */
  appearance?: boolean
  /** Signed in: goes to the page the sign-in started from. */
  onSignedIn(path: string): void
  /**
   * A second factor (or its enrolment) comes next: the sign-in page continues with `step`, then goes to `path`. Both
   * are kept in this tab first (`keepSignInStep`), so a sign-in page given neither continues by itself, after a reload
   * too (phase 17zk, gap 2).
   */
  onSecondStep(step: SignInStep, path: string): void
  /** Back to the sign-in page after a failure. */
  onBack(): void
  /** The query of the address, when a router keeps its own location; the address bar's when absent. */
  search?: string
  /** Hands state and code over; the session's (`useAuth`) by default. */
  auth?: Pick<AuthState, 'signInWithProvider'>
  /** The binder and the return path kept across the round trip; `@jabiz/client`'s by default. */
  takeBinder?: () => string | null
  takeReturnPath?: (fallback: string) => string
  /**
   * The round trip linked a provider account to the signed-in user (phase 16f): goes back to the page it started from
   * (`path`), which may say so; `onSignedIn` when absent.
   */
  onLinked?(path: string, linked: IdentityLinked): void
  /** What the round trip was for, kept when it started; `@jabiz/client`'s by default. */
  pendingPurpose?: () => OidcPurpose
  /** Hands state and code over to link the account; `finishIdentityLink` of `@jabiz/client` by default. */
  finishLink?: (state: string, code: string, binder: string) => Promise<IdentityLinked>
  /** The provider of the round trip, kept when it started (phase 17zz36); `@jabiz/client`'s by default. */
  pendingProvider?: () => string | null
  /** The entry's providers, for their names; loaded when absent. */
  providers?: readonly OidcProvider[]
  /** "Try again": starts the same provider anew; `startProviderSignIn` of `@jabiz/client` by default. */
  start?: (providerId: string, returnTo: string) => Promise<void>
  /**
   * Mails a sign-in link to the address in use (㉟k); `requestEmailLink` of `@jabiz/client` by default. `returnTo` is
   * the address from the site's root (`hrefOf` applied), as the server takes it.
   */
  requestLink?: (email: string, returnTo: string) => Promise<void>
  /**
   * The address of a path of the front end, when its router keeps paths of its own under the entry's `app-path`
   * (`/p/7` at `/portal/p/7`), as `SignInForm`'s: the mailed link's `to` must lie within the app-path (phase 17zz64).
   */
  hrefOf?: (path: string) => string
  /** Where "open your mailbox" leads once that link is sent; `mailboxUrl` by default, `false` for no such button. */
  mailbox?: false | ((email: string) => string | null)
}

const missing = () => Promise.reject(new Error('OidcCallback needs an AuthProvider around it, or the auth property'))

type Failure =
  /** The provider sent no code (cancelled, refused, timed out): the page's own words, never the provider's. */
  | { kind: 'provider' }
  /** The address is an account's already (403 `OIDC_ACCOUNT_EXISTS`, decision D39 item 2), with it when told (D86). */
  | { kind: 'exists'; email?: string }
  /** The server refused, in its words (a sign-in guard, a disabled account). */
  | { kind: 'refused'; message: string }
  /** Linking an account failed: as before (phase 16f). */
  | { kind: 'link'; message: string }

/**
 * Where an identity provider sends the user back (docs/design/10-security.md section 12; decision D43 item 5): hands
 * state and code to the server once, then continues like a sign-in with a password — into the frontend, or to the
 * second step. A round trip started to link an account (`startIdentityLink`) finishes the link instead and goes back.
 * Since phase 17zz36 (QuizBuks ㉟e ㉟k ㉟l): grey lines while it signs in, no spinner; an address that belongs to an
 * account already (403 `OIDC_ACCOUNT_EXISTS`, decision D39 item 2) has a page of its own that mails a sign-in link to
 * it; any other failure, a cancel at the provider too (decision D86 replaces D67's silent return), names the provider
 * and offers to try again or to sign in by e-mail.
 */
export function OidcCallback({
  fallbackPath,
  brand,
  appearance,
  onSignedIn,
  onSecondStep,
  onBack,
  search,
  auth,
  takeBinder = takeStoredBinder,
  takeReturnPath = takeStoredReturnPath,
  onLinked,
  pendingPurpose = storedPurpose,
  finishLink = finishIdentityLink,
  pendingProvider = storedProvider,
  providers,
  start = startProviderSignIn,
  requestLink,
  mailbox,
  hrefOf,
}: OidcCallbackProps) {
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  const session = useOptionalAuth()
  const signInWithProvider = (auth ?? session)?.signInWithProvider ?? missing
  const [failed, setFailed] = useState<Failure | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [purpose] = useState<OidcPurpose>(() => pendingPurpose())
  const [providerId] = useState(() => pendingProvider())
  const known = useOidcProviders(providers)
  const mainButton = useMainButtonClass()
  const { seconds: wait, hold, message: waitMessage } = useRetryWait(t('account.failed'))
  const [sendError, setSendError] = useState<string | null>(null)
  const started = useRef(false)
  // The kept return path is taken once: a second send or try (after a refusal) goes to the same page, not home.
  const kept = useRef<string | null>(null)
  const returnPath = () => (kept.current ??= takeReturnPath(fallbackPath))
  const [params] = useState(() => new URLSearchParams(search ?? window.location.search))
  const state = params.get('state')
  const code = params.get('code')
  // The provider sent no code: cancelled, refused or timed out there, or the page was opened without what it needs.
  const noCode = !state || !code
  const provider = known.find((p) => p.id === providerId)
  const providerName = (provider && oidcProviderName(provider)) || t('oidc.provider')
  const failure: Failure | null = failed
    ?? (noCode ? (purpose === 'LINK'
      ? { kind: 'link', message: params.get('error_description') ?? params.get('error') ?? t('login.linkFailed') }
      : { kind: 'provider' }) : null)

  useEffect(() => {
    // The code works once: never send it twice (React may run effects twice in development).
    if (started.current || !state || !code) return
    started.current = true
    const binder = takeBinder() ?? ''
    if (purpose === 'LINK') {
      finishLink(state, code, binder)
        .then((linked) => (onLinked ?? onSignedIn)(takeReturnPath(fallbackPath), linked))
        .catch((e: unknown) => setFailed({ kind: 'link', message: refusal(e, t('common.error')) }))
      return
    }
    signInWithProvider(state, code, binder)
      .then((next) => {
        const returnTo = takeReturnPath(fallbackPath)
        if (next.status === 'SIGNED_IN') {
          onSignedIn(returnTo)
        } else {
          keepSignInStep(next, returnTo)
          onSecondStep(next, returnTo)
        }
      })
      .catch((e: unknown) => setFailed(isProblem(e, 'OIDC_ACCOUNT_EXISTS', 403)
        ? { kind: 'exists', email: problemEmail(e) }
        : { kind: 'refused', message: refusal(e, t('common.error')) }))
  }, [state, code, purpose, signInWithProvider, finishLink, takeBinder, takeReturnPath, fallbackPath, onSignedIn,
    onLinked, onSecondStep, t])

  const backButton = (label: string, testId: string) => (
    <Button size="lg" variant="outline" className="w-full" data-testid={testId} onClick={onBack}>{label}</Button>
  )

  if (!failure) {
    // While busy, linking an account is no sign-in: a neutral title.
    const busyTitle = purpose === 'LINK' ? t('common.loading') : t('oidc.signingIn')
    return (
      <AuthFrame brand={brand} appearance={appearance} title={busyTitle} testId="oidc-callback">
        <div className="flex flex-col gap-3" role="status" data-testid="oidc-busy">
          <span className="sr-only">{busyTitle}</span>
          {/* Three grey lines, as the pages of signing in by a mailed link (phase 17zz50, QuizBuks board ㉟e). */}
          <Skeleton className="h-3.5 w-full rounded-full" />
          <Skeleton className="h-3.5 w-[82%] rounded-full" />
          <Skeleton className="h-3.5 w-[64%] rounded-full" />
        </div>
      </AuthFrame>
    )
  }

  if (failure.kind === 'link') {
    // Linking an account failed: the warning as before (phase 16f).
    const failedTitle = t('login.linkFailed')
    return (
      <AuthFrame brand={brand} appearance={appearance} title={failedTitle} testId="oidc-callback" ownHeading>
        <PageState
          kind="warning"
          titleAs="h2"
          title={failedTitle}
          className="p-0"
          description={
            <Alert variant="destructive" data-testid="oidc-error" className="text-left">
              <TriangleAlert aria-hidden />
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          }
          action={<Button onClick={onBack}>{t('login.back')}</Button>}
        />
      </AuthFrame>
    )
  }

  if (failure.kind === 'exists') {
    const email = failure.email
    if (sent) {
      return (
        <AuthFrame brand={brand} appearance={appearance} title={t('continue.sentTitle')} testId="oidc-callback">
          <MailSent
            email={sent}
            mailbox={mailbox}
            testIdPrefix="oidc"
            statusTestId="oidc-link-sent"
            message={
              <>
                {t('continue.sentLead')}
                <br />
                <b className="break-all" data-testid="oidc-address">{sent}</b>
              </>
            }
            next={t('continue.sentNext')}
          >
            {backButton(t('oidc.back'), 'oidc-back')}
          </MailSent>
        </AuthFrame>
      )
    }
    const send = async () => {
      if (!email) return
      setSending(true)
      setSendError(null)
      // The router's path stays the router's; the server takes only a path under the entry's app-path.
      const path = returnPath()
      const to = hrefOf ? hrefOf(path) : path
      try {
        if (requestLink) await requestLink(email, to)
        else {
          const locale = (languages as readonly string[]).includes(i18n.language) ? i18n.language : undefined
          await requestEmailLink(email, { to, locale })
        }
        setSent(email)
      } catch (e) {
        setSendError(hold(e) ? null : refusal(e, t('account.failed')))
      } finally {
        setSending(false)
      }
    }
    return (
      <AuthFrame brand={brand} appearance={appearance} title={t('oidc.existsTitle')} testId="oidc-callback">
        <div className="flex flex-col gap-2.5" data-testid="oidc-error">
          <p className="text-base leading-relaxed">
            {email ? (
              // The address first, then the words: no markup inside the messages.
              <>
                <b className="break-all" data-testid="oidc-address">{email}</b>
                {t('oidc.existsAfter', { provider: providerName })}
              </>
            ) : t('login.accountExists')}
          </p>
          {email && (
            <p className="text-muted-foreground text-[0.9375rem] leading-relaxed">
              {t('oidc.existsNext', { provider: providerName })}
            </p>
          )}
        </div>
        {(sendError ?? waitMessage) && (
          <p className="text-destructive text-sm" role="alert" data-testid="oidc-send-error">{sendError ?? waitMessage}</p>
        )}
        <div className="flex flex-col gap-2.5">
          {email && (
            <Button size="lg" className={mainButton} disabled={sending || wait > 0} aria-busy={sending || undefined}
              data-testid="oidc-send-link" onClick={() => void send()}>
              {t('oidc.existsSend', { email })}
            </Button>
          )}
          {backButton(t('oidc.back'), 'oidc-back')}
        </div>
      </AuthFrame>
    )
  }

  // Could not sign in: cancelled or timed out at the provider, or refused here.
  const retry = async () => {
    if (!providerId) return
    setRetrying(true)
    try {
      // Kept for this page again, as the first start kept it: the router's path (`onSignedIn` follows it).
      await start(providerId, returnPath())
    } catch (e) {
      setFailed({ kind: 'refused', message: refusal(e, t('common.error')) })
      setRetrying(false)
    }
  }
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('oidc.failedTitle', { provider: providerName })}
      testId="oidc-callback">
      <p className="text-base leading-relaxed" data-testid="oidc-error">
        {failure.kind === 'refused' ? failure.message : t('oidc.failedReason', { provider: providerName })}
      </p>
      <div className="flex flex-col gap-2.5">
        {/* Another round trip helps only where the provider failed, not where this server refused. */}
        {providerId && failure.kind === 'provider' && (
          <Button size="lg" className={mainButton} disabled={retrying} aria-busy={retrying || undefined}
            data-testid="oidc-retry" onClick={() => void retry()}>
            {t('oidc.retry')}
          </Button>
        )}
        {backButton(t('oidc.useEmail'), 'oidc-back')}
      </div>
    </AuthFrame>
  )
}
