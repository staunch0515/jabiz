import {
  ApiError,
  api,
  checkEmailLink,
  entryInfo,
  isProblem,
  languages,
  problemEmail,
  rememberSignInMethod,
  requestEmailLink,
  sitePath,
  unwrap,
  useOptionalAuth,
  type AuthState,
  type LinkRequested,
  type SignInStep,
} from '@jabiz/client'
import { Info, Mail } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { CompleteSignUp } from './CompleteSignUp'
import { AuthField, AuthFrame, AuthLink, AuthSubmit, InvalidLinkBack, navigateTo, OtherAddressButton, Outcome,
  useMainButtonClass } from './frame'
import type { MailLinkInfo, MailLinkPageBase } from './MailLinkPage'
import { MailSent, useDuration } from './MailSent'
import { MfaCodeStep } from './MfaCodeStep'
import { MfaEnrollment } from './MfaEnrollment'
import { CardActions, useCardTextClass } from './card'
import { useRetryWait } from './entry'
import { AUTH_NAMESPACE } from './messages'
import { challengeExpired } from './challengeExpiry'
import { useEntryValues } from './PasswordResetRequest'
import { Skeleton } from '../components/ui/skeleton'
import { failure, invalidLink, refusal } from './problems'

export interface EmailLinkFormProps {
  /** The entry the link signs in to; the frontend's when absent. */
  entry?: string
  /** The path the link leads back to once signed in, from the site's root within the entry's front end; its home when absent. */
  to?: string
  /** The address to start with. */
  initialEmail?: string
  /** The text of the button; "Send me a link" when absent. */
  submitLabel?: ReactNode
  /** The line above the field; "Enter your e-mail address…" when absent, `null` for none (phase 17zz36). */
  hint?: ReactNode
  /** The request was sent (the answer is the same for every address). */
  onSent?(email: string): void
}

/**
 * Asks for a link to sign in with by mail (docs/design/10-security.md section 15.11; decision D54): the address only,
 * no password. A part of a page, not a page: the application puts it where signing in starts (a page to share, its own
 * sign-in page). The answer is the same for every address, and so is what it says.
 */
export function EmailLinkForm({ entry, to, initialEmail = '', submitLabel, hint, onSent }: EmailLinkFormProps) {
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<{ email: string }>({ defaultValues: { email: initialEmail } })
  const { seconds: wait, hold, message: waitMessage } = useRetryWait(t('account.failed'))
  if (sent !== null) {
    return (
      <div className="flex flex-col gap-4" data-testid="email-link-form">
        <Outcome ok testId="email-link-sent">
          {t('emailLink.sent', { email: sent })}
        </Outcome>
        <Button variant="link" data-testid="email-link-again" onClick={() => setSent(null)}>
          {t('emailLink.otherAddress')}
        </Button>
      </div>
    )
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      data-testid="email-link-form"
      onSubmit={form.handleSubmit(async ({ email }) => {
        setError(null)
        try {
          const locale = (languages as readonly string[]).includes(i18n.language) ? i18n.language : undefined
          await requestEmailLink(email, { to, locale }, entry)
          setSent(email.trim())
          onSent?.(email.trim())
        } catch (e) {
          // Too many requests: said while the button waits as long as the server asks, gone after (gap 5).
          setError(hold(e) ? null : failure(e, t('account.failed')))
        }
      })}
    >
      {hint !== null && <p className="text-muted-foreground text-sm">{hint ?? t('emailLink.hint')}</p>}
      <AuthField
        icon={Mail}
        type="email"
        placeholder={t('account.email')}
        autoComplete="email"
        data-testid="email-link-email"
        error={form.formState.errors.email?.message ?? error ?? waitMessage ?? undefined}
        {...form.register('email', { validate: (v) => v.trim() !== '' || t('account.emailRequired') })}
      />
      <AuthSubmit busy={form.formState.isSubmitting} wait={wait}>{submitLabel ?? t('emailLink.send')}</AuthSubmit>
    </form>
  )
}

/**
 * The last step of signing up by link as the application draws it (`signUpForm`, phase 17zz46, decision D91).
 */
export interface SignUpStep {
  /** The link's address, when the check told it (decision D86). */
  email?: string
  /** What went wrong opening the account, in the platform's words; null before and after a good try. */
  error: string | null
  /**
   * Present where the entry asks for the account's password in this step (`sign-up-password`, decision D101): the
   * fewest characters it takes. `complete` then needs the password.
   */
  password?: { minLength: number }
  /**
   * Opens the account with the name (required, decision D84) and signs in with the link. `afterSignIn` runs once the
   * session exists and before the page leaves (after a second step, when one is asked); its failure is the
   * application's to show later: the page goes on all the same. Resolves when the try is over; a failure is in `error`.
   * `password` is the account's where the step asks for one (`password`), ignored otherwise.
   */
  complete(displayName: string, afterSignIn?: () => Promise<void>, password?: string): Promise<void>
}

export interface EmailLinkPanelProps extends MailLinkPageBase {
  link: MailLinkInfo
  /** The path the link leads back to (its `to`): followed only within the entry's front end (`app-path`). */
  to?: string | null
  /** Signs in with the token and finishes the second step; the session's (`useAuth`) by default. */
  auth?: Pick<AuthState, 'signInWithEmailLink' | 'verify'>
  /** Signed in: goes to `path`; the frontend's navigation (`onNavigate`) or a page load by default. */
  onSignedIn?(path: string): void
}

type PanelState =
  /** Asking the entry (and, where it has one "continue", the link) what the click will do. */
  | { kind: 'checking' }
  /** The click signs in; the link's address, when the check told it (decision D86), and who asked for it (D87). */
  | { kind: 'ready'; email?: string; requested?: LinkRequested }
  /** The link opens an account that needs its name first (decision D84). */
  | { kind: 'signUp'; email?: string }
  /** The link adds this entry to an account of another entry (decision D84 item 3): said before the click (17zz35). */
  | { kind: 'join'; email?: string; requested?: LinkRequested }
  /** The second step; `after` is the application's work once signed in (`SignUpStep.complete`). */
  | { kind: 'code'; challenge: string; after?: () => Promise<void> }
  | { kind: 'enroll'; challenge: string }
  | { kind: 'enrolled' }
  /** Back from the second step: asking for a new link (this one is used). */
  | { kind: 'request' }
  | { kind: 'refused'; message: string }
  /** No good: a new one, to the link's address when the server knows the link (decision D86). */
  | { kind: 'invalid'; email?: string }
  /** A new link was sent from the page of one that was no good (phase 17zz36). */
  | { kind: 'resent'; email: string }
  | { kind: 'failed' }

const NO_AUTH: Pick<AuthState, 'signInWithEmailLink' | 'verify'> = {
  signInWithEmailLink: () => Promise.reject(new Error('EmailLinkPanel needs an AuthProvider around it, or the auth property')),
  verify: () => Promise.reject(new Error('EmailLinkPanel needs an AuthProvider around it, or the auth property')),
}

/**
 * The time a link was asked for, in the viewer's zone: the hour and minute on the same day ("12:58"), else with the
 * date. Null for a value that is no time.
 */
function requestedTime(at: string, language: string, now: Date = new Date()): { time: string; today: boolean } | null {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return null
  const today = when.toDateString() === now.toDateString()
  return { today, time: when.toLocaleString(language, today
    ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }
}

/** `to` when it is a path within the front end at `appPath`, else null. */
function withinFrontEnd(to: string | null | undefined, appPath: string): string | null {
  // Only a path of this site, then only of the entry's front end: the path comes from an address anyone can write.
  const path = sitePath(to, '')
  if (!path) return null
  const root = appPath.endsWith('/') ? appPath : `${appPath}/`
  const bare = path.split(/[?#]/, 1)[0]
  return bare === appPath || bare.startsWith(root) ? path : null
}

/**
 * Where a mailed sign-in link leads (decision D54): the click signs in (nothing is sent before it, so that a mail
 * scanner opening the link uses nothing), a second factor is asked like after a password, and the page goes back to
 * the path of the link. The link is used by the click whatever comes of it: a link that is no good, or a sign-in that
 * was refused or not finished, offers to send a new one for the same path.
 */
export function EmailLinkPanel({ link, to, brand, appearance, onNavigate, hrefOf, signUpNote, signUpExtra, signUpForm,
  signUpTitle, ...props }:
  EmailLinkPanelProps) {
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  const session = useOptionalAuth()
  const auth = props.auth ?? session ?? NO_AUTH
  const { entry, token, appPath } = link
  const path = withinFrontEnd(to, appPath)
  const returnTo = path ?? appPath
  const [state, setState] = useState<PanelState>(token ? { kind: 'ready' } : { kind: 'invalid' })
  const mainButton = useMainButtonClass()
  const info = useEntryValues(entry)
  const duration = useDuration()
  // The account's password in the same step, where the entry asks for it (decision D101).
  const askPassword = !!info?.signUpPassword
  const passwordRule = askPassword ? { minLength: info?.passwordMinLength ?? 1 } : undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return undefined
    let live = true
    // The check is a dry run: it uses nothing, whatever the entry (decision D54). Where the entry has one "continue" a
    // link may wait for a name and the page shows its address (D84, D86); at an entry with the link alone the page only
    // adds when and from which browser it was asked for (decision D95, board S2 ⑤), and signs in on the click as before.
    entryInfo(entry)
      .then(async (info) => {
        if (!live || (!info.unifiedSignIn && !info.emailLink)) return
        const unified = !!info.unifiedSignIn
        // Only while nothing was clicked: the click's own answer wins over the check's.
        setState((now) => (now.kind === 'ready' ? { kind: 'checking' } : now))
        const { signUp, join, email, requested } = await checkEmailLink(token)
        if (live) {
          setState((now) => (now.kind !== 'checking' ? now
            : !unified ? { kind: 'ready', requested }
              : signUp ? { kind: 'signUp', email } : join ? { kind: 'join', email, requested }
                : { kind: 'ready', email, requested }))
        }
      })
      .catch((e: unknown) => {
        if (!live) return
        setState((now) => {
          if (now.kind !== 'ready' && now.kind !== 'checking') return now
          if (invalidLink(e)) return { kind: 'invalid', email: problemEmail(e) }
          // A sign-up guard's refusal (SIGN_UP_REFUSED), in the server's words.
          if (e instanceof ApiError && e.status === 403) return { kind: 'refused', message: refusal(e, t('common.error')) }
          // The entry could not be read: the click answers for itself.
          return { kind: 'ready' }
        })
      })
    return () => {
      live = false
    }
    // Once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, token])

  // `after`: the application's work once the account it asked for is signed in (`SignUpStep.complete`), run before
  // leaving. Its failure is the application's: the account exists and is signed in, so the page goes on.
  const signedIn = async (after?: () => Promise<void>) => {
    if (after) await after().catch(() => undefined)
    // Only the way, never the address: this device's next "continue" mails a link again (decision D84).
    rememberSignInMethod('link', entry)
    if (props.onSignedIn) props.onSignedIn(returnTo)
    else navigateTo({ onNavigate, hrefOf }, returnTo)
  }
  const next = async (step: SignInStep, after?: () => Promise<void>) => {
    if (step.status === 'SIGNED_IN') await signedIn(after)
    else if (step.status === 'MFA_REQUIRED') setState({ kind: 'code', challenge: step.challenge, after })
    else setState({ kind: 'enroll', challenge: step.challenge })
  }
  /** An answer under the enrolment's challenge; out of time, the step gives way to saying so (decision D103). */
  const endsWhenExpired = async <T,>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work()
    } catch (e) {
      if (challengeExpired(e)) setState({ kind: 'refused', message: t('login.expired') })
      throw e
    }
  }
  const refused = (e: unknown) =>
    isProblem(e, 'SIGN_IN_REFUSED') ? t('login.refused') : refusal(e, t('common.error'))

  const start = async () => {
    setBusy(true)
    try {
      await next(await auth.signInWithEmailLink(token!))
    } catch (e) {
      // Clicked before the check answered: the link opens an account that needs its name first, and is still unused.
      if (isProblem(e, 'REQUIRED')) setState({ kind: 'signUp' })
      else if (invalidLink(e)) setState((now) => ({ kind: 'invalid', email: 'email' in now ? now.email : undefined }))
      else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setState({ kind: 'refused', message: refused(e) })
      } else setState({ kind: 'failed' })
    } finally {
      setBusy(false)
    }
  }

  const finish = async (displayName: string, after?: () => Promise<void>, password?: string) => {
    setError(null)
    let step: SignInStep
    try {
      const locale = (languages as readonly string[]).includes(i18n.language) ? i18n.language : undefined
      step = await auth.signInWithEmailLink(token!, { displayName, locale,
        ...(askPassword && password !== undefined ? { password } : {}) })
    } catch (e) {
      if (invalidLink(e)) setState({ kind: 'invalid' })
      else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setState({ kind: 'refused', message: refused(e) })
      } else setError(failure(e, t('account.failed')))
      return
    }
    await next(step, after)
  }

  const again = <EmailLinkForm entry={entry} to={path ?? undefined} />
  // The card's sentences, 15 px where the cards' text is even (17zz42).
  const mainText = useCardTextClass('text-base leading-relaxed')
  const smallText = useCardTextClass('text-sm')
  const noteText = useCardTextClass('text-muted-foreground text-sm leading-relaxed')
  const requestedText = useCardTextClass('text-muted-foreground text-sm')
  // When and from which browser the link was asked for (decision D87; board S2 ⑤): the time and the browser only.
  const requestedLine = (requested: LinkRequested | undefined) => {
    if (!requested || props.requestedLine === false) return null
    const at = requestedTime(requested.at, i18n.language)
    if (!at) return null
    const browser = requested.browser && requested.browser !== 'OTHER'
      ? t(`sessions.browser.${requested.browser}`, { defaultValue: '' }) : ''
    // The browser on its system, as the sessions name a device ("Safari on iOS"), for words that use {{device}}
    // (phase 17zz50, QuizBuks board ㉟e); today's time may have words of its own (`…Today`, the same by default).
    const os = requested.os && requested.os !== 'OTHER' ? t(`sessions.os.${requested.os}`, { defaultValue: '' }) : ''
    const device = browser && os ? t('sessions.deviceName', { browser, os }) : browser
    const key = browser ? 'emailLink.requestedFrom' : 'emailLink.requestedAt'
    return (
      <p className={requestedText} data-testid="email-link-requested">
        {t(at.today ? `${key}Today` : key, { time: at.time, browser, device })}
      </p>
    )
  }
  // Signing in after the click (phase 17zz50, QuizBuks board ㉟e): the address over grey lines until the page leaves.
  const signingIn = state.kind === 'ready' && busy
  const clickNote = t('emailLink.clickNote')
  const title = signingIn ? t('emailLink.signingIn') : state.kind === 'code' ? t('login.codeTitle')
    : state.kind === 'enroll' ? t('login.enrollTitle')
      : state.kind === 'signUp' ? signUpTitle ?? t('continue.finishTitle')
        : state.kind === 'join' ? t('emailLink.joinTitle')
          : state.kind === 'invalid' ? t('emailLink.invalidTitle')
            : state.kind === 'resent' ? t('continue.sentTitle') : t('emailLink.title')
  // Signing in another way: the entry's sign-in page (a whole button, as the boards draw it).
  const otherWays = (
    <Button asChild size="lg" variant="outline" className="w-full">
      {props.signInPath ? (
        <AuthLink to={props.signInPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="email-link-other-ways">
          {t('emailLink.otherWays')}
        </AuthLink>
      ) : (
        <a href={appPath} data-testid="email-link-other-ways">{t('emailLink.otherWays')}</a>
      )}
    </Button>
  )
  const backOnly = props.invalidLink === 'signIn'
  const below = state.kind === 'invalid' && !backOnly
    ? <span data-testid="email-link-other-device">{t('emailLink.otherDevice')}</span> : undefined
  const titleIcon = state.kind === 'invalid' || state.kind === 'refused' || state.kind === 'failed' ? 'alert'
    : state.kind === 'enrolled' ? 'ok' : 'mail'

  return (
    <AuthFrame brand={brand} appearance={appearance} title={title} testId="email-link" below={below}
      titleIcon={titleIcon}>
      {state.kind === 'checking' && (
        // Grey lines where the page will be, no spinner (phase 17zz36); the words for screen readers only.
        <div className="flex flex-col gap-3" role="status" data-testid="email-link-checking">
          <span className="sr-only">{t('common.loading')}</span>
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-11 w-full rounded-full" />
        </div>
      )}
      {state.kind === 'signUp' && (
        signUpForm ? signUpForm({ email: state.email, error, complete: finish,
          ...(passwordRule ? { password: passwordRule } : {}) })
          : <CompleteSignUp onSubmit={(name, password) => finish(name, undefined, password)} note={signUpNote}
            extra={signUpExtra} error={error} password={passwordRule} />
      )}
      {state.kind === 'join' && (
        <>
          <div className="flex flex-col gap-2.5" data-testid="email-link-join">
            <p className={mainText}>
              {state.email ? (
                // The address first, then the words (17zz35): no markup inside the messages.
                <>
                  <b className="break-all" data-testid="email-link-address">{state.email}</b>
                  {t('emailLink.joinHintAfter')}
                </>
              ) : t('emailLink.joinHint')}
            </p>
            {requestedLine(state.requested)}
            <p className={noteText}>{t('emailLink.joinNote')}</p>
          </div>
          <div className="flex flex-col gap-2.5">
            <CardActions>
              <Button size="lg" className={mainButton} disabled={busy} aria-busy={busy || undefined}
                data-testid="email-link-start" onClick={() => void start()}>
                {t('account.continue')}
              </Button>
              <OtherAddressButton signInPath={props.signInPath} appPath={appPath} onNavigate={onNavigate} hrefOf={hrefOf}
                testId="email-link-other-address" />
            </CardActions>
          </div>
        </>
      )}
      {signingIn && (
        <div className="flex flex-col gap-10" role="status" data-testid="email-link-signing-in">
          {state.email ? <p className="font-bold break-all" data-testid="email-link-address">{state.email}</p>
            : <span className="sr-only">{title}</span>}
          <div className="flex flex-col gap-3">
            <Skeleton className="h-3.5 w-full rounded-full" />
            <Skeleton className="h-3.5 w-[82%] rounded-full" />
            <Skeleton className="h-3.5 w-[64%] rounded-full" />
          </div>
        </div>
      )}
      {state.kind === 'ready' && !signingIn && (
        <>
          <div className="flex flex-col gap-1.5">
            {state.email && <p className="font-bold break-all" data-testid="email-link-address">{state.email}</p>}
            {requestedLine(state.requested)}
            {/* With the address shown, the line about its owner says nothing more (17zz36, ㉟e). */}
            {!state.email && <p className={smallText}>{t('emailLink.signInHint')}</p>}
          </div>
          <CardActions>
          <Button size="lg" className={mainButton} disabled={busy} aria-busy={busy || undefined}
            data-testid="email-link-start" onClick={() => void start()}>
            {t('emailLink.signIn')}
          </Button>
          {props.notMe && (
            // Phase 17zz39: not asked for by this person — nothing is used, back to the sign-in page.
            <Button asChild size="lg" variant="outline" className="w-full">
              {props.signInPath ? (
                <AuthLink to={props.signInPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="email-link-not-me">
                  {t('emailLink.notMe')}
                </AuthLink>
              ) : (
                <a href={appPath} data-testid="email-link-not-me">{t('emailLink.notMe')}</a>
              )}
            </Button>
          )}
          </CardActions>
          {/* Why the click (D54), in the frontend's words (phase 17zz50, QuizBuks board ㉟e); empty by default. */}
          {clickNote && <p className={noteText} data-testid="email-link-click-note">{clickNote}</p>}
        </>
      )}
      {state.kind === 'code' && (
        <MfaCodeStep
          error={error}
          onBack={() => {
            setError(null)
            setState({ kind: 'request' })
          }}
          onVerify={async (code) => {
            setError(null)
            try {
              await auth.verify(state.challenge, code)
              await signedIn(state.after)
            } catch (e) {
              // Out of time (decision D103): said in place of the step, with a new link to ask for.
              if (challengeExpired(e)) setState({ kind: 'refused', message: t('login.expired') })
              else setError(refused(e))
            }
          }}
        />
      )}
      {state.kind === 'enroll' && (
        <>
          <Alert role="note">
            <Info aria-hidden />
            <AlertDescription>{t('login.enrollHint')}</AlertDescription>
          </Alert>
          <MfaEnrollment
            begin={() => endsWhenExpired(async () => {
              const answer = await unwrap(api.POST('/api/auth/challenge/enroll', { body: { challenge: state.challenge } }))
              return { secret: answer.secret!, otpauthUri: answer.otpauthUri! }
            })}
            confirm={(code) => endsWhenExpired(async () =>
              (await unwrap(api.POST('/api/auth/challenge/enroll/confirm', { body: { challenge: state.challenge, code } })))
                .recoveryCodes ?? [])}
            onDone={() => setState({ kind: 'enrolled' })}
          />
          <Button variant="link" onClick={() => setState({ kind: 'request' })}>
            {t('login.back')}
          </Button>
        </>
      )}
      {state.kind === 'enrolled' && (
        <>
          <Outcome ok testId="email-link-state">
            <span data-state="enrolled">{t('emailLink.enrolled')}</span>
          </Outcome>
          {again}
        </>
      )}
      {state.kind === 'request' && again}
      {state.kind === 'refused' && (
        <>
          <Outcome ok={false} testId="email-link-state">
            <span data-state="refused">{state.message}</span>
          </Outcome>
          {again}
        </>
      )}
      {state.kind === 'failed' && (
        <Outcome
          ok={false}
          testId="email-link-state"
          next={
            <Button variant="outline" className="w-full" data-testid="email-link-retry"
              onClick={() => setState({ kind: 'ready' })}>
              {t('account.retry')}
            </Button>
          }
        >
          <span data-state="failed">{t('account.failed')}</span>
        </Outcome>
      )}
      {state.kind === 'invalid' && backOnly && (
        <InvalidLinkBack signInPath={props.signInPath} appPath={appPath} onNavigate={onNavigate} hrefOf={hrefOf}
          testId="email-link-state"
          body={t('emailLink.invalidBody', { duration: duration(info?.emailLinkTtlSeconds ?? 900) })} />
      )}
      {state.kind === 'invalid' && !backOnly && (
        <>
          <p className={mainText} data-testid="email-link-state" data-state="invalid">
            {t('emailLink.invalidBody', { duration: duration(info?.emailLinkTtlSeconds ?? 900) })}
          </p>
          <div className="flex flex-col gap-2.5">
            <EmailLinkForm entry={entry} to={path ?? undefined} initialEmail={state.email} hint={null}
              submitLabel={t('emailLink.resend')} onSent={(email) => setState({ kind: 'resent', email })} />
            {otherWays}
          </div>
        </>
      )}
      {state.kind === 'resent' && (
        <MailSent
          email={state.email}
          testIdPrefix="email-link"
          statusTestId="email-link-resent"
          message={
            <>
              {t('continue.sentLead')}
              <br />
              <b className="break-all" data-testid="email-link-address">{state.email}</b>
            </>
          }
          next={t('continue.sentNext')}
        >
          {otherWays}
        </MailSent>
      )}
    </AuthFrame>
  )
}
