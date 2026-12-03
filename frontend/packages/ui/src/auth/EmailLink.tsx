import {
  ApiError,
  api,
  checkEmailLink,
  entryInfo,
  isProblem,
  languages,
  rememberSignInMethod,
  requestEmailLink,
  sitePath,
  unwrap,
  useOptionalAuth,
  type AuthState,
  type SignInStep,
} from '@jabiz/client'
import { Info, Mail } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { CompleteSignUp } from './CompleteSignUp'
import { AuthField, AuthFrame, AuthSubmit, navigateTo, OtherAddressButton, Outcome, useMainButtonClass } from './frame'
import type { MailLinkInfo, MailLinkPageBase } from './MailLinkPage'
import { MfaCodeStep } from './MfaCodeStep'
import { MfaEnrollment } from './MfaEnrollment'
import { useRetryWait } from './entry'
import { AUTH_NAMESPACE } from './messages'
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
  /** The request was sent (the answer is the same for every address). */
  onSent?(email: string): void
}

/**
 * Asks for a link to sign in with by mail (docs/design/10-security.md section 15.11; decision D54): the address only,
 * no password. A part of a page, not a page: the application puts it where signing in starts (a page to share, its own
 * sign-in page). The answer is the same for every address, and so is what it says.
 */
export function EmailLinkForm({ entry, to, initialEmail = '', submitLabel, onSent }: EmailLinkFormProps) {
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
      <p className="text-muted-foreground text-sm">{t('emailLink.hint')}</p>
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
  | { kind: 'ready' }
  /** The link opens an account that needs its name first (decision D84). */
  | { kind: 'signUp' }
  /** The link adds this entry to an account of another entry (decision D84 item 3): said before the click (17zz35). */
  | { kind: 'join'; email?: string }
  | { kind: 'code'; challenge: string }
  | { kind: 'enroll'; challenge: string }
  | { kind: 'enrolled' }
  /** Back from the second step: asking for a new link (this one is used). */
  | { kind: 'request' }
  | { kind: 'refused'; message: string }
  | { kind: 'invalid' }
  | { kind: 'failed' }

const NO_AUTH: Pick<AuthState, 'signInWithEmailLink' | 'verify'> = {
  signInWithEmailLink: () => Promise.reject(new Error('EmailLinkPanel needs an AuthProvider around it, or the auth property')),
  verify: () => Promise.reject(new Error('EmailLinkPanel needs an AuthProvider around it, or the auth property')),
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
export function EmailLinkPanel({ link, to, brand, appearance, onNavigate, hrefOf, signUpNote, signUpExtra, ...props }:
  EmailLinkPanelProps) {
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  const session = useOptionalAuth()
  const auth = props.auth ?? session ?? NO_AUTH
  const { entry, token, appPath } = link
  const path = withinFrontEnd(to, appPath)
  const returnTo = path ?? appPath
  const [state, setState] = useState<PanelState>(token ? { kind: 'ready' } : { kind: 'invalid' })
  const mainButton = useMainButtonClass()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return undefined
    let live = true
    // Only where the entry has one "continue" does a link wait for a name: elsewhere nothing is asked before the click.
    entryInfo(entry)
      .then(async (info) => {
        if (!info.unifiedSignIn || !live) return
        // Only while nothing was clicked: the click's own answer wins over the check's.
        setState((now) => (now.kind === 'ready' ? { kind: 'checking' } : now))
        const { signUp, join, email } = await checkEmailLink(token)
        if (live) {
          setState((now) => (now.kind === 'checking' ? (signUp ? { kind: 'signUp' } : join ? { kind: 'join', email } : { kind: 'ready' }) : now))
        }
      })
      .catch((e: unknown) => {
        if (!live) return
        setState((now) => {
          if (now.kind !== 'ready' && now.kind !== 'checking') return now
          if (invalidLink(e)) return { kind: 'invalid' }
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

  const signedIn = () => {
    // Only the way, never the address: this device's next "continue" mails a link again (decision D84).
    rememberSignInMethod('link', entry)
    if (props.onSignedIn) props.onSignedIn(returnTo)
    else navigateTo({ onNavigate, hrefOf }, returnTo)
  }
  const next = (step: SignInStep) => {
    if (step.status === 'SIGNED_IN') signedIn()
    else setState({ kind: step.status === 'MFA_REQUIRED' ? 'code' : 'enroll', challenge: step.challenge })
  }
  const refused = (e: unknown) =>
    isProblem(e, 'SIGN_IN_REFUSED') ? t('login.refused') : refusal(e, t('common.error'))

  const start = async () => {
    setBusy(true)
    try {
      next(await auth.signInWithEmailLink(token!))
    } catch (e) {
      // Clicked before the check answered: the link opens an account that needs its name first, and is still unused.
      if (isProblem(e, 'REQUIRED')) setState({ kind: 'signUp' })
      else if (invalidLink(e)) setState({ kind: 'invalid' })
      else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setState({ kind: 'refused', message: refused(e) })
      } else setState({ kind: 'failed' })
    } finally {
      setBusy(false)
    }
  }

  const finish = async (displayName: string) => {
    setError(null)
    try {
      const locale = (languages as readonly string[]).includes(i18n.language) ? i18n.language : undefined
      next(await auth.signInWithEmailLink(token!, { displayName, locale }))
    } catch (e) {
      if (invalidLink(e)) setState({ kind: 'invalid' })
      else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setState({ kind: 'refused', message: refused(e) })
      } else setError(failure(e, t('account.failed')))
    }
  }

  const again = <EmailLinkForm entry={entry} to={path ?? undefined} />
  const title = state.kind === 'code' ? t('login.codeTitle')
    : state.kind === 'enroll' ? t('login.enrollTitle')
      : state.kind === 'signUp' ? t('continue.finishTitle')
        : state.kind === 'join' ? t('emailLink.joinTitle') : t('emailLink.title')

  return (
    <AuthFrame brand={brand} appearance={appearance} title={title} testId="email-link">
      {state.kind === 'checking' && (
        <p className="text-muted-foreground text-sm" role="status" data-testid="email-link-checking">{t('common.loading')}</p>
      )}
      {state.kind === 'signUp' && (
        <CompleteSignUp onSubmit={finish} note={signUpNote} extra={signUpExtra} error={error} />
      )}
      {state.kind === 'join' && (
        <>
          <div className="flex flex-col gap-2.5" data-testid="email-link-join">
            <p className="text-base leading-relaxed">
              {state.email ? (
                // The address first, then the words (17zz35): no markup inside the messages.
                <>
                  <b className="break-all" data-testid="email-link-address">{state.email}</b>
                  {t('emailLink.joinHintAfter')}
                </>
              ) : t('emailLink.joinHint')}
            </p>
            <p className="text-muted-foreground text-sm leading-relaxed">{t('emailLink.joinNote')}</p>
          </div>
          <div className="flex flex-col gap-2.5">
            <Button size="lg" className={mainButton} disabled={busy} aria-busy={busy || undefined}
              data-testid="email-link-start" onClick={() => void start()}>
              {t('account.continue')}
            </Button>
            <OtherAddressButton signInPath={props.signInPath} appPath={appPath} onNavigate={onNavigate} hrefOf={hrefOf}
              testId="email-link-other-address" />
          </div>
        </>
      )}
      {state.kind === 'ready' && (
        <>
          <p className="text-sm">{t('emailLink.signInHint')}</p>
          <Button size="lg" className="w-full" disabled={busy} aria-busy={busy || undefined}
            data-testid="email-link-start" onClick={() => void start()}>
            {t('emailLink.signIn')}
          </Button>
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
              signedIn()
            } catch (e) {
              setError(refused(e))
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
            begin={async () => {
              const answer = await unwrap(api.POST('/api/auth/challenge/enroll', { body: { challenge: state.challenge } }))
              return { secret: answer.secret!, otpauthUri: answer.otpauthUri! }
            }}
            confirm={async (code) =>
              (await unwrap(api.POST('/api/auth/challenge/enroll/confirm', { body: { challenge: state.challenge, code } })))
                .recoveryCodes ?? []
            }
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
      {state.kind === 'invalid' && (
        <>
          <Outcome ok={false} testId="email-link-state">
            <span data-state="invalid">{t('account.invalidLink')}</span>
          </Outcome>
          <p className="text-muted-foreground text-sm">{t('emailLink.invalidHint')}</p>
          {again}
        </>
      )}
    </AuthFrame>
  )
}
