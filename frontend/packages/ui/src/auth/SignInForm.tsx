import {
  ApiError, PasskeyCancelledError, api, enrolPasskey, entryInfo, forgetSignInStep, handedSignInAddress, isProblem, joinOffer, languages,
  lastSignInMethod, takeSignInAddress, keepResetAddress, lastUserName, passkeyAutofill, passkeySupport, pendingSignInStep, rememberSignInMethod, requestEmailLink, sitePath, unwrap,
  useOptionalAuth, type AuthState, type SignInStep,
} from '@jabiz/client'
import { CircleCheck, Fingerprint, Info, LockKeyhole, Mail, TriangleAlert, User, UserRoundKey } from 'lucide-react'
import { Fragment, useEffect, useId, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { Separator } from '../components/ui/separator'
import { EmailLinkForm } from './EmailLink'
import { EntryTabs, useEntryLayout, useRetryWait } from './entry'
import {
  AUTH_FIELD_LINK_CLASS, AUTH_LINK_CLASS, AuthError, AuthField, AuthFrame, AuthLink, AuthSubmit, navigateTo, type AuthNavigation,
} from './frame'
import { ResendVerification } from './MailLinkPage'
import { AUTH_NAMESPACE } from './messages'
import { MfaCodeStep } from './MfaCodeStep'
import { MfaEnrollment } from './MfaEnrollment'
import { OidcButtons, useOidcProviders, type OidcProvider } from './OidcButtons'
import { passkeyDeviceName } from './Passkeys'
import { MailSent } from './MailSent'
import { ChallengeExpired, challengeExpired, challengeLimits, useChallengeDeadline } from './challengeExpiry'
import { failure, refusal } from './problems'
import { useCardTextClass } from './card'

const missing = () => Promise.reject(new Error('SignInForm needs an AuthProvider around it, or the auth property'))
/** What the form signs in with: a password and a code; with passkeys too where given (decision D71). */
type SignInAuth = Pick<AuthState, 'signIn' | 'verify'>
  & Partial<Pick<AuthState, 'signInWithPasskey' | 'verifyWithPasskey' | 'joinAndSignIn'>>
const NO_AUTH: SignInAuth = { signIn: missing, verify: missing }

/**
 * The pending suggestion of passkeys in the name field (conditional mediation), stopped before any other sign-in: a
 * browser runs one passkey request at a time. One per page, as there is one sign-in form.
 */
let pendingAutofill: AbortController | null = null

function stopAutofill() {
  pendingAutofill?.abort()
  pendingAutofill = null
}

/** A step of the sign-in form for `below` (phase 17zz35): the first, or after "continue" the link sent or the password. */
export type SignInFormStep = 'start' | 'sent' | 'password'

/** A way of signing in, for the order of the sign-in form (phase 17zk). */
export type SignInMethod = 'emailLink' | 'emailLinkButton' | 'passkey' | 'providers' | 'password'

type Step =
  | { kind: 'password'; notice?: 'enrolled' | 'enrolledPasskey' }
  | { kind: 'code'; challenge: string; deadline: number | null; minutes: number | null }
  | { kind: 'enroll'; challenge: string; deadline: number | null; minutes: number | null }
  /**
   * The account lacks the entry's roles and may join it (decision D104): one line and "join and sign in" in place of
   * the form, under the title of the step it came from.
   */
  | { kind: 'join'; challenge: string; deadline: number | null; minutes: number | null }
  /** The challenge of the second step (or of a join) ran out (decision D103): said so in place of the step it ended. */
  | { kind: 'expired'; of: 'code' | 'enroll' | 'join'; minutes: number | null }

/** The second step a sign-in's answer asks for, with when its challenge runs out. */
function secondStep(next: Extract<SignInStep, { challenge: string }>): Step {
  const limits = challengeLimits(next)
  return next.status === 'MFA_REQUIRED' ? { kind: 'code', challenge: next.challenge, ...limits }
    : { kind: 'enroll', challenge: next.challenge, ...limits }
}

/** The join step of an offer (decision D104), with when its challenge runs out. */
function joinStep(offer: { challenge: string; expiresAt?: string; receivedAt?: number }): Step {
  return { kind: 'join', challenge: offer.challenge,
    ...challengeLimits({ status: 'MFA_REQUIRED', ...offer }) }
}

export interface SignInFormProps extends AuthNavigation {
  /** The application's name, the page's heading. */
  brand: ReactNode
  /** Where to go once signed in: the page the user came from, else the frontend's home. */
  returnTo: string
  /** Called once signed in, with `returnTo`; goes there through the navigation by default. */
  onSignedIn?: (path: string) => void
  /** The step to continue with: back from an identity provider that wants a second factor. */
  initialStep?: SignInStep
  /** Says why the user is here: signed out after a period of inactivity. */
  notice?: 'idle'
  /** The user name filled in (after an idle lock, the one last used). */
  initialUserName?: string
  /** The page to ask for a new password; no link when absent. */
  passwordResetPath?: string
  /** The sign-up page; linked when given and the entry offers self-registration. */
  signUpPath?: string
  /** The identity providers when the caller has them; loaded otherwise. */
  providers?: readonly OidcProvider[]
  /**
   * How the providers are offered: full-width buttons (the default) or a row of icons (decision D61 item 5); since
   * phase 17zk also `responsive`, icons on a phone and buttons on a wide screen.
   */
  oidcLayout?: 'buttons' | 'icons' | 'responsive'
  /**
   * The order of the ways of signing in (phase 17zk, suggestion ③), per entry and, given as a function, per language
   * of the page: `emailLink` (the mailed link's form), `emailLinkButton` (the same behind a button, among "other
   * ways"), `passkey`, `providers`, `password`. Ways left out follow in the order of before (mailed link, passkey,
   * password, providers): none the entry offers is dropped. Absent: the order of before.
   */
  order?: readonly SignInMethod[] | ((language: string) => readonly SignInMethod[])
  /**
   * Signing in and signing up as two tabs of one page (phase 17zk, suggestion ④), in place of the link to signing up:
   * needs `signUpPath` and an entry that offers self-registration. This page's own path (`signInPath`) may be given.
   */
  tabs?: boolean
  /** This page's path, for its tab. */
  signInPath?: string
  /**
   * Under the form, inside its card: a hint about signing in here (phase 17zk); given as a function, one per step
   * (phase 17zz35): the first step, and after "continue" the link sent or the password.
   */
  below?: ReactNode | ((step: SignInFormStep) => ReactNode)
  /**
   * Above the form of the first step, under the title (phase 17zz36): the application's own content, such as a
   * slogan or a card of what the person came from. Nothing by default.
   */
  above?: ReactNode
  /**
   * With `continue`, a line between the address and "continue" (phase 17zz36): what happens next, such as "we mail
   * a sign-in link to this address". Nothing by default.
   */
  fieldHint?: ReactNode
  /**
   * With `continue`, the "open your mailbox" button once the link is sent (phase 17zz35): where it leads for the
   * address, `null` for no button. By default the inbox of the address's mail service on the web where it is a known
   * one (`mailboxUrl`); `false` offers none.
   */
  mailbox?: false | ((email: string) => string | null)
  /**
   * With `continue`, how many seconds "send again" waits after each link sent (phase 17zz35); 60 by default, 0 for
   * no wait. A longer wait the server asks for (429) wins.
   */
  resendAfter?: number
  /**
   * Continues the second step kept in this tab by the identity provider's return (`keepSignInStep`, phase 17zk gap
   * 2), with the page to return to it kept, also after a reload; off by default (a frontend opts in). `initialStep`
   * wins, and nothing is resumed on the page after an idle lock. A kept challenge the server no longer takes
   * (expired) is dropped: the form starts over at the password with the server's message.
   */
  resumeStep?: boolean
  /**
   * Offers signing in by a mailed link first, above the password (phase 17m; decision D54): for people who sign up with
   * their address and rarely keep a password. Shown only when the frontend's entry offers it (`email-link`).
   */
  emailLink?: boolean
  /**
   * What the name field asks for: `userName` (the default), or `email` where everybody signs up with their address
   * (phase 17m). Either way the server takes a user name or an address.
   */
  userNameLabel?: 'userName' | 'email'
  /**
   * Offers passkeys (decision D71): a button above the password, the browser's suggestions in the name field, the
   * second step and the enrolment a role requires with a passkey instead of a code. Shown only when the frontend's
   * entry takes passkeys (`passkeys`) and the browser can; inside another app's browser, a note to open the browser.
   */
  passkey?: boolean
  /** A line under the passkey button saying what a passkey is (phase 17zz39: "your fingerprint, face or lock"). */
  passkeyHint?: ReactNode
  /**
   * The passkey button's sign (phase 17zz51): `fingerprint` (the default), or `person` — a person with a key (QuizBuks
   * board ㉞, the button among the providers' pills).
   */
  passkeyIcon?: 'fingerprint' | 'person'
  /**
   * Where the "or" line goes (phase 17zz51): `password` (the default) before the password where something other than
   * a passkey comes before it; `form` between the address or password form and the ways next to it on either side,
   * passkeys too (QuizBuks board ㉞: the providers and the passkey, "or", the address — or the other way round).
   */
  orDivider?: 'password' | 'form'
  /**
   * With `continue`, the page saying the link was sent (phase 17zz51, QuizBuks board ㉟): `brand: false` leaves out the
   * row of the mark and the name on a phone (still the page's heading for screen readers); `sign` draws ✉ in the
   * title's line; `mailboxIcon: false` leaves the icon off "open your mailbox"; `spamAtFoot` puts the spam folder's line at
   * the foot of the page on a phone. Absent: as before.
   */
  sentStep?: { brand?: boolean; sign?: boolean; mailboxIcon?: boolean; spamAtFoot?: boolean }
  /**
   * Which way of signing in has the filled main button (phase 17zz42): `password` (the default) is the password's
   * "sign in", the passkey button outlined; `passkey` fills the passkey button and makes "sign in" near black. Only
   * where the passkey button shows; otherwise as `password`.
   */
  primary?: 'password' | 'passkey'
  /**
   * Where "forgot your password?" is (phase 17zz42): `below` the form (the default), or with the password `field` — at
   * the end of its label's row where labels are above the fields (`fieldLabels="above"`), else right under the field.
   */
  forgotPassword?: 'below' | 'field'
  /** Starts signing in through a provider; `startProviderSignIn` of `@jabiz/client` by default. */
  startProvider?: (providerId: string, returnTo: string) => Promise<void>
  /** Signing in and the second step; the session's (`useAuth`) by default. */
  auth?: SignInAuth
  /**
   * `continue`: signing in and signing up are one "continue" (docs/design/10-security.md section 15.19; decision D84),
   * where the frontend's entry has it (`unifiedSignIn`): the address only, then a link by mail with the password as
   * the other way on the same step; straight to the password where this device signed in with one last. The mailed
   * link, the password form, the sign-up link and the tabs give way to it; passkeys and providers stay as ordered.
   * The ordinary form where the entry does not have it.
   */
  flow?: 'continue'
  /**
   * Shows the first step's title with the open look (phase 17zz33), where it is otherwise for screen readers only:
   * "Sign in or sign up" and the line under it with `continue`, so that the page says it is both. No effect with tabs.
   */
  showTitle?: boolean
  /** Offers the appearance as well as the language (default true). */
  appearance?: boolean
  /** Small print under the form on every step (the admin shows the build it runs). */
  footer?: ReactNode
  /** The clock the second step's challenge runs out by (decision D103); `Date.now` by default. */
  now?: () => number
  /**
   * The line shown when the account may join this entry (decision D104), such as "this account is not a sponsor yet";
   * a general sentence by default. Its button is always "join and sign in".
   */
  joinOffer?: ReactNode
  /**
   * The card's title while the join is offered (and when that offer runs out), such as "join as a sponsor"; "join"
   * by default. The step it replaces (the password, the code) has its own title, which says nothing of joining.
   */
  joinTitle?: string
}

/**
 * Signing in (docs/design/10-security.md sections 4, 9 and 15): the password, then — for users with two-step
 * verification — a code, or the enrolment a role requires before the user signs in again; the identity providers;
 * links to reset a password and to sign up; where the application asks for it and the entry offers it, a link by mail
 * above the password. An entry that requires a verified address answers 403 EMAIL_NOT_VERIFIED
 * once the password was right: the form says so and offers a new link. A refusal by the application's rules
 * (SIGN_IN_REFUSED) gets a general text only. Every other refusal is the server's (LOGIN_FAILED, alike for every
 * cause), in the language of the request.
 */
export function SignInForm(props: SignInFormProps) {
  const { brand, initialStep, notice, appearance, footer, onNavigate, hrefOf } = props
  const passkeyHintId = useId()
  // The second step an identity provider's return kept in this tab, with its page to return to (gap 2).
  const [pending] = useState(() => (initialStep || !props.resumeStep || notice === 'idle' || props.initialUserName
    ? null : pendingSignInStep()))
  // Only a path of this site: the page to return to may come from an address anyone can write.
  const returnTo = sitePath(pending?.returnTo ?? props.returnTo)
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  const session = useOptionalAuth()
  const auth = props.auth ?? session ?? NO_AUTH
  const [error, setError] = useState<string | null>(null)
  const [unverified, setUnverified] = useState(false)
  const [step, setStep] = useState<Step>(() => {
    const first = initialStep ?? pending?.step
    return first && first.status !== 'SIGNED_IN' ? secondStep(first) : { kind: 'password' }
  })
  const now = props.now ?? Date.now
  const [mailOpen, setMailOpen] = useState(false)
  // After "continue" (decision D84): the address, and whether its link went out or its password is asked.
  // An address handed over in this tab (phase 17zz50, QuizBuks board ㉟m: "sign in" after a new password): the password
  // step of "continue" with it, or the user name filled in; taken once shown.
  const [handed] = useState(() => (props.initialUserName || initialStep ? null : handedSignInAddress()))
  useEffect(() => {
    if (handed) takeSignInAddress()
  }, [handed])
  const [continued, setContinued] = useState<{ email: string; mode: 'sent' | 'password' } | null>(
    () => (handed ? { email: handed, mode: 'password' } : null))
  // A password sign-in begun from "continue": remembered on this device once it is done, second step and all.
  const [byContinuedPassword, setByContinuedPassword] = useState(false)
  const continueForm = useForm<{ email: string; password: string }>({ defaultValues: { email: '', password: '' } })
  // With the fields' messages reserved (17zz63) and their labels above the box, the continue form's line under the
  // address shares the field's slot with its error (17zz67).
  // The settings around the form (the template's own contexts are set inside it, by its EntryLayout).
  const entrySettings = useEntryLayout()
  const hintInSlot = entrySettings.fieldMessages === 'reserved' && entrySettings.fieldLabels === 'above'
    && (entrySettings.look === 'open' || entrySettings.look === 'panel')
  // Too many attempts (429 with Retry-After, gap 5): the buttons wait as long as the server asks.
  const { seconds: wait, hold, message: waitMessage } = useRetryWait(t('common.error'))
  // "Send again" waits after each link sent (phase 17zz35), and as long as the server asks.
  const [cooldown, startCooldown] = useCountdown()
  const resendWait = Math.max(wait, cooldown)
  const belowOf = (at: SignInFormStep) => (typeof props.below === 'function' ? props.below(at) : props.below)
  // A refusal, else what the server said with "too many requests" while the wait lasts (it goes with the wait).
  const shownError = error ?? waitMessage
  const form = useForm<{ userName: string; password: string }>({
    defaultValues: { userName: props.initialUserName ?? handed ?? (notice === 'idle' ? lastUserName() : undefined) ?? '',
      password: '' },
  })
  const { selfRegistration, emailLink, passkeys, unifiedSignIn, loaded } = useEntryOffers(!!props.signUpPath,
    !!props.emailLink, !!props.passkey, props.flow === 'continue')
  const byEmail = props.userNameLabel === 'email'
  const support = passkeys ? passkeySupport() : 'unsupported'
  const withPasskey = passkeys && support === 'available' && !!auth.signInWithPasskey
  const providers = useOidcProviders(props.providers)

  const signedIn = () => {
    forgetSignInStep()
    // Only the way, never the address: next time this device goes straight to the password (decision D84).
    if (byContinuedPassword) rememberSignInMethod('password')
    if (props.onSignedIn) props.onSignedIn(returnTo)
    else navigateTo({ onNavigate, hrefOf }, returnTo)
  }
  /** Back to the password: the kept second step is done with. */
  const toPassword = (notice?: 'enrolled' | 'enrolledPasskey') => {
    forgetSignInStep()
    setStep(notice ? { kind: 'password', notice } : { kind: 'password' })
  }
  const failed = (e: unknown) => {
    setUnverified(false)
    // The credentials were right and the account may join the entry (decision D104): offered in place of the form.
    const offer = joinOffer(e)
    if (offer && auth.joinAndSignIn) {
      setError(null)
      setStep(joinStep(offer))
      return
    }
    if (hold(e)) {
      setError(null)
      return
    }
    if (isProblem(e, 'EMAIL_NOT_VERIFIED')) setUnverified(true)
    else if (isProblem(e, 'SIGN_IN_REFUSED')) setError(t('login.refused'))
    else setError(refusal(e, t('common.error')))
  }
  const frame = { brand, appearance, footer }
  /**
   * A failure of the second step: a resumed challenge the server no longer takes (401, expired) is dropped and the
   * form starts over at the password, saying why.
   */
  const stepFailed = (e: unknown, challenge: string) => {
    if (challengeExpired(e)) {
      expire()
      return
    }
    if (challenge === pending?.step.challenge && e instanceof ApiError && e.status === 401) toPassword()
    failed(e)
  }
  /**
   * The challenge ran out (decision D103): the step gives way to saying so, with no refusal of the password left on
   * the page. The kept step is done with.
   */
  const expire = () => {
    forgetSignInStep()
    setError(null)
    setStep((current) => (current.kind === 'code' || current.kind === 'enroll'
      ? { kind: 'expired', of: current.kind, minutes: current.minutes }
      : current.kind === 'join' ? { kind: 'expired', of: 'join', minutes: current.minutes }
        : current))
  }
  /** Whether the step's challenge has run out by this device's clock; said so at once when it has. */
  const outOfTime = () => {
    if ((step.kind === 'code' || step.kind === 'enroll' || step.kind === 'join') && step.deadline !== null
      && now() >= step.deadline) {
      expire()
      return true
    }
    return false
  }
  useChallengeDeadline(step.kind === 'code' || step.kind === 'enroll' || step.kind === 'join' ? step.deadline : null,
    now, expire)

  const passkeySignIn = async (options?: { autofill?: boolean; signal?: AbortSignal }) => {
    if (!auth.signInWithPasskey) return
    setError(null)
    try {
      await auth.signInWithPasskey(options)
      signedIn()
    } catch (e) {
      // Closed the dialog, or the suggestions were stopped: nothing to say.
      if (!(e instanceof PasskeyCancelledError)) failed(e)
    }
  }

  useEffect(() => {
    if (!withPasskey || step.kind !== 'password') return undefined
    let live = true
    void passkeyAutofill().then((available) => {
      if (!live || !available) return
      stopAutofill()
      const controller = new AbortController()
      pendingAutofill = controller
      void passkeySignIn({ autofill: true, signal: controller.signal })
    })
    return () => {
      live = false
      stopAutofill()
    }
    // Started once per password step; the sign-in's callbacks are this render's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withPasskey, step.kind])

  if (step.kind === 'expired') {
    return (
      <AuthFrame {...frame} title={step.of === 'join' ? props.joinTitle ?? t('login.joinTitle')
        : t(step.of === 'enroll' ? 'login.enrollTitle' : 'login.codeTitle')}
        testId={step.of === 'enroll' ? 'mfa-enroll' : undefined}>
        <ChallengeExpired minutes={step.minutes} onSignInAgain={() => {
          // Back to the password with the user name kept; the password is typed again.
          form.resetField('password')
          continueForm.resetField('password')
          toPassword()
        }} />
      </AuthFrame>
    )
  }

  if (step.kind === 'join') {
    const challenge = step.challenge
    return (
      <AuthFrame {...frame} title={props.joinTitle ?? t('login.joinTitle')} testId="join-step">
        <JoinOfferStep
          text={props.joinOffer ?? t('login.joinOffer')}
          error={shownError}
          wait={wait}
          onJoin={async () => {
            setError(null)
            if (outOfTime() || !auth.joinAndSignIn) return
            try {
              const next = await auth.joinAndSignIn(challenge)
              if (next.status === 'SIGNED_IN') signedIn()
              else setStep(secondStep(next))
            } catch (e) {
              stepFailed(e, challenge)
            }
          }}
          onBack={() => {
            setError(null)
            form.resetField('password')
            continueForm.resetField('password')
            toPassword()
          }}
        />
      </AuthFrame>
    )
  }

  if (step.kind === 'enroll') {
    const challenge = step.challenge
    /** An answer of the enrolment's endpoints; a challenge out of time ends the step instead (decision D103). */
    const underChallenge = async <T,>(work: () => Promise<T>): Promise<T> => {
      if (outOfTime()) throw new Error('Expired challenge')
      try {
        return await work()
      } catch (e) {
        if (challengeExpired(e)) expire()
        throw e
      }
    }
    return (
      <AuthFrame {...frame} title={t('login.enrollTitle')} testId="mfa-enroll">
        <Alert role="note">
          <Info aria-hidden />
          <AlertDescription>{t('login.enrollHint')}</AlertDescription>
        </Alert>
        <MfaEnrollment
          begin={() => underChallenge(async () => {
            const answer = await unwrap(api.POST('/api/auth/challenge/enroll', { body: { challenge } }))
            return { secret: answer.secret!, otpauthUri: answer.otpauthUri! }
          })}
          confirm={(code) => underChallenge(async () =>
            (await unwrap(api.POST('/api/auth/challenge/enroll/confirm', { body: { challenge, code } })))
              .recoveryCodes ?? [])}
          onDone={() => toPassword('enrolled')}
        />
        {withPasskey && (
          <Button variant="outline" data-testid="enroll-passkey" onClick={async () => {
            setError(null)
            if (outOfTime()) return
            try {
              await enrolPasskey(challenge, passkeyDeviceName())
              toPassword('enrolledPasskey')
            } catch (e) {
              if (!(e instanceof PasskeyCancelledError)) stepFailed(e, challenge)
            }
          }}>
            <Fingerprint aria-hidden />
            {t('login.enrollPasskey')}
          </Button>
        )}
        {shownError && <AuthError message={shownError} testId="login-error" />}
        <Button variant="link" onClick={() => toPassword()}>
          {t('login.back')}
        </Button>
      </AuthFrame>
    )
  }

  if (step.kind === 'code') {
    const challenge = step.challenge
    return (
      <AuthFrame {...frame} title={t('login.codeTitle')}>
        <MfaCodeStep
          error={shownError}
          onBack={() => {
            setError(null)
            toPassword()
          }}
          onVerify={async (code) => {
            setError(null)
            if (outOfTime()) return
            try {
              await auth.verify(challenge, code)
              signedIn()
            } catch (e) {
              stepFailed(e, challenge)
            }
          }}
        />
        {withPasskey && auth.verifyWithPasskey && (
          <Button variant="outline" data-testid="verify-passkey" onClick={async () => {
            setError(null)
            if (outOfTime()) return
            try {
              await auth.verifyWithPasskey!(challenge)
              signedIn()
            } catch (e) {
              if (e instanceof PasskeyCancelledError) return
              if (isProblem(e, 'MFA_NOT_ENROLLED')) setError(t('login.passkeyNoneForStep'))
              else stepFailed(e, challenge)
            }
          }}>
            <Fingerprint aria-hidden />
            {t('login.usePasskey')}
          </Button>
        )}
      </AuthFrame>
    )
  }

  /** Mails the link for the address (answered alike for every address), and says so. */
  const sendLink = async (email: string) => {
    setError(null)
    try {
      const locale = (languages as readonly string[]).includes(i18n.language) ? i18n.language : undefined
      await requestEmailLink(email, { to: hrefOf ? hrefOf(returnTo) : returnTo, locale })
      setContinued({ email, mode: 'sent' })
      startCooldown(props.resendAfter ?? 60)
    } catch (e) {
      setError(hold(e) ? null : failure(e, t('account.failed')))
    }
  }

  if (unifiedSignIn && continued) {
    const { email, mode } = continued
    const otherAddress = () => {
      setError(null)
      setUnverified(false)
      continueForm.reset({ email, password: '' })
      setContinued(null)
    }
    const notices = (
      <>
        {shownError && <AuthError message={shownError} testId="login-error" />}
        {unverified && (
          <>
            <Alert variant="warning" data-testid="login-email-not-verified">
              <TriangleAlert aria-hidden />
              <AlertDescription className="text-current">{t('login.emailNotVerified')}</AlertDescription>
            </Alert>
            <ResendVerification initialEmail={email} />
          </>
        )}
      </>
    )
    if (mode === 'sent') {
      return (
        <AuthFrame {...frame} title={t('continue.sentTitle')} testId="continue-sent-step" below={belowOf('sent')}
          brandOnPhone={props.sentStep?.brand} titleIcon={props.sentStep?.sign ? 'mail' : undefined}
          titleIcons={props.sentStep?.sign || undefined} titleIconInline={props.sentStep?.sign || undefined}>
          <MailSent
            email={email}
            mailbox={props.mailbox}
            mailboxIcon={props.sentStep?.mailboxIcon} spamAtFoot={props.sentStep?.spamAtFoot}
            notices={notices}
            testIdPrefix="continue"
            statusTestId="continue-link-sent"
            message={
              <>
                {t('continue.sentLead')}
                <br />
                <b className="break-all" data-testid="continue-address">{email}</b>
              </>
            }
            next={t('continue.sentNext')}
          >
            <Button size="lg" variant="outline" className="w-full" data-testid="continue-use-password" onClick={() => {
              setError(null)
              setContinued({ email, mode: 'password' })
            }}>
              {t('continue.usePassword')}
            </Button>
            <Button size="lg" variant="outline" className="w-full" data-testid="continue-send-again"
              disabled={resendWait > 0} data-waiting={resendWait > 0 ? resendWait : undefined}
              onClick={() => void sendLink(email)}>
              {resendWait > 0 ? t('continue.sendAgainIn', { seconds: resendWait }) : t('continue.sendAgain')}
            </Button>
            <Button size="lg" variant="outline" className="w-full" data-testid="continue-other-address" onClick={otherAddress}>
              {t('continue.otherAddress')}
            </Button>
          </MailSent>
        </AuthFrame>
      )
    }
    return (
      <AuthFrame {...frame} title={t('continue.passwordTitle')} testId="continue-password-step" below={belowOf('password')}>
        <div className="border-border flex items-center gap-2.5 rounded-xl border py-2 pr-2 pl-3.5">
          <span className="min-w-0 flex-1 font-bold break-all" data-testid="continue-address">{email}</span>
          <Button variant="link" className="h-auto shrink-0 px-1.5 font-bold" data-testid="continue-other-address"
            onClick={otherAddress}>
            {t('continue.otherAddress')}
          </Button>
        </div>
        {notices}
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={continueForm.handleSubmit(async ({ password }) => {
            setError(null)
            setUnverified(false)
            try {
              const next = await auth.signIn(email, password)
              if (next.status === 'SIGNED_IN') {
                rememberSignInMethod('password')
                signedIn()
              } else {
                // Remembered once the second step is done too (`signedIn`).
                setByContinuedPassword(true)
                setStep(secondStep(next))
              }
            } catch (e) {
              // A wrong password, an address without an account or without a password: one sentence, under the field
              // (decision D84 item 1); any other refusal above, as before.
              if (isProblem(e, 'LOGIN_FAILED')) {
                continueForm.setError('password', { message: t('continue.passwordWrong') }, { shouldFocus: true })
              } else {
                failed(e)
              }
            }
          })}
        >
          {/* The address for the browser's password manager, which pairs it with the password. */}
          <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
          <AuthField
            icon={LockKeyhole}
            type="password"
            placeholder={t('login.password')}
            autoComplete="current-password"
            data-testid="continue-password"
            error={continueForm.formState.errors.password?.message}
            {...continueForm.register('password', { validate: (v) => v !== '' || t('login.passwordRequired') })}
          />
          <AuthSubmit busy={continueForm.formState.isSubmitting} wait={wait}>{t('login.submit')}</AuthSubmit>
        </form>
        <div className="flex flex-col gap-2.5">
          {props.passwordResetPath && (
            <Button asChild size="lg" variant="outline" className="w-full">
              <AuthLink to={props.passwordResetPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="forgot-password"
                // The address goes along in this tab only, never in the address bar (17zz36).
                onClick={() => keepResetAddress(email)}>
                {t('continue.forgotPassword')}
              </AuthLink>
            </Button>
          )}
          <Button size="lg" variant="outline" className="w-full" data-testid="continue-use-link" disabled={wait > 0}
            onClick={() => {
              rememberSignInMethod('link')
              void sendLink(email)
            }}>
            <Mail aria-hidden />
            {t('continue.useLink')}
          </Button>
        </div>
      </AuthFrame>
    )
  }

  // Not the ordinary form first: what was typed there would go when "continue" replaces it.
  if (props.flow === 'continue' && !loaded && step.kind === 'password') {
    return (
      <AuthFrame {...frame} title={t('continue.title')} below={belowOf('start')} quietTitle={!props.showTitle}>
        <p className="text-muted-foreground text-sm" role="status" data-testid="continue-loading">{t('common.loading')}</p>
      </AuthFrame>
    )
  }

  const errors = form.formState.errors
  const userName = form.getValues('userName')
  const tabs = !unifiedSignIn && props.tabs && props.signUpPath && selfRegistration
    ? <EntryTabs current="signIn" signInPath={props.signInPath} signUpPath={props.signUpPath} onNavigate={onNavigate}
      hrefOf={hrefOf} />
    : undefined
  const emailLinkGroup = (
    // Two address fields on one page: each group says which way of signing in it is.
    <div role="group" aria-label={t('login.byEmailLink')} data-testid="login-email-link">
      <EmailLinkForm to={hrefOf ? hrefOf(returnTo) : returnTo} />
    </div>
  )
  const shown = (method: SignInMethod) => method === 'password'
    || (method === 'emailLink' || method === 'emailLinkButton' ? emailLink && !unifiedSignIn
      : method === 'passkey' ? withPasskey || (passkeys && support === 'in-app-browser')
        : providers.length > 0)
  // The passkey's button is the main one only where it shows (17zz42); "sign in" is then near black.
  const passkeyFirst = props.primary === 'passkey' && withPasskey
  const forgotLink = props.passwordResetPath && (
    <AuthLink to={props.passwordResetPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="forgot-password"
      data-place="field" className={AUTH_FIELD_LINK_CLASS}>
      {t('login.forgotPassword')}
    </AuthLink>
  )
  const forgotAtField = props.forgotPassword === 'field'
  const methods = orderOf(typeof props.order === 'function' ? props.order(i18n.language) : props.order).filter(shown)
  const PasskeySign = props.passkeyIcon === 'person' ? UserRoundKey : Fingerprint
  const orLine = (key: string, testId = 'login-or-password') => (
    <div key={key} className="text-muted-foreground flex items-center gap-3 text-sm" data-testid={testId}>
      <Separator className="flex-1" />
      {t(unifiedSignIn ? 'continue.or' : 'login.orPassword')}
      <Separator className="flex-1" />
    </div>
  )
  const parts: ReactNode[] = []
  let saidOr = false
  const orAtForm = props.orDivider === 'form'
  // With `orDivider="form"` the providers and the passkey next to each other are one group of pills (board ㉞), the
  // "or" line ours alone where the group follows the form or a passkey (the providers draw none of their own there).
  let pills: { key: string; nodes: ReactNode[] } | null = null
  const closePills = () => {
    if (pills) parts.push(<div key={pills.key} data-slot="sign-in-pills" className="flex flex-col gap-2">{pills.nodes}</div>)
    pills = null
  }
  const pill = (node: ReactNode, index: number) => {
    if (!orAtForm) parts.push(node)
    else if (pills) pills.nodes.push(node)
    else pills = { key: `pills-${index}`, nodes: [node] }
  }
  methods.forEach((method, index) => {
    // Only the providers and the passkey make a group.
    if (method !== 'providers' && method !== 'passkey') closePills()
    // "Or sign in with your password" once, where something other than a passkey comes before the password; with
    // `orDivider="form"` wherever anything comes before it.
    if (method === 'password' && !saidOr
      && methods.slice(0, index).some((m) => orAtForm || m !== 'passkey')) {
      parts.push(orLine('or'))
      saidOr = true
    }
    // And after the form, once, where the ways go on below it (a test id of its own: both lines may show).
    if (orAtForm && index > 0 && methods[index - 1] === 'password') {
      closePills()
      parts.push(orLine('or-after', 'login-or-after'))
    }
    if (method === 'emailLink') {
      parts.push(<Fragment key="emailLink">{emailLinkGroup}</Fragment>)
      if (methods[index + 1] === 'passkey' || methods[index + 1] === 'password') {
        parts.push(orLine('or'))
        saidOr = true
      }
    } else if (method === 'emailLinkButton') {
      parts.push(mailOpen ? <Fragment key="emailLink">{emailLinkGroup}</Fragment> : (
        <Button key="emailLink" size="lg" variant="outline" className="w-full" data-testid="login-email-link-open"
          onClick={() => setMailOpen(true)}>
          <Mail aria-hidden />
          {t('entry.emailLink')}
        </Button>
      ))
    } else if (method === 'passkey') {
      if (withPasskey && props.passkeyHint) {
        pill(
          <div key="passkey" className="flex flex-col gap-1.5">
            <Button size="lg" variant={passkeyFirst ? 'default' : 'outline'} className="w-full" data-testid="login-passkey"
              data-primary={passkeyFirst || undefined} aria-describedby={passkeyHintId}
              disabled={wait > 0} onClick={() => {
                stopAutofill()
                void passkeySignIn()
              }}>
              <PasskeySign aria-hidden />
              {t('login.passkey')}
            </Button>
            <p id={passkeyHintId} className="text-muted-foreground text-center text-[0.8125rem] leading-relaxed"
              data-testid="login-passkey-hint">{props.passkeyHint}</p>
          </div>,
          index,
        )
        return
      }
      pill(withPasskey ? (
        <Button key="passkey" size="lg" variant={passkeyFirst ? 'default' : 'outline'} className="w-full"
          data-testid="login-passkey" data-primary={passkeyFirst || undefined} disabled={wait > 0} onClick={() => {
            stopAutofill()
            void passkeySignIn()
          }}>
          <PasskeySign aria-hidden />
          {t('login.passkey')}
        </Button>
      ) : (
        <p key="passkey" className="text-muted-foreground text-sm" data-testid="login-passkey-in-app">{t('login.passkeyInApp')}</p>
      ), index)
    } else if (method === 'providers') {
      pill(
        <OidcButtons
          key="providers"
          returnTo={returnTo}
          providers={providers}
          start={props.startProvider}
          layout={props.oidcLayout}
          // Their own "or sign in with" only where no line of ours stands before them: after the mailed link's form.
          bare={index === 0 || (orAtForm && (methods[index - 1] === 'password' || methods[index - 1] === 'passkey'))}
          onError={(e) => (e === null ? setError(null) : failed(e))}
        />,
        index,
      )
    } else if (unifiedSignIn) {
      parts.push(
        <form
          key="password"
          noValidate
          className="flex flex-col gap-4"
          data-testid="continue-form"
          onSubmit={continueForm.handleSubmit(async ({ email }) => {
            stopAutofill()
            const address = email.trim()
            if (lastSignInMethod() === 'password') {
              setError(null)
              setContinued({ email: address, mode: 'password' })
            } else {
              await sendLink(address)
            }
          })}
        >
          <AuthField
            icon={Mail}
            type="email"
            placeholder={t('account.email')}
            autoComplete={withPasskey ? 'username webauthn' : 'username'}
            inputMode="email"
            data-testid="continue-email"
            error={continueForm.formState.errors.email?.message}
            // Reserved messages (17zz67, board ㉞2): the line under the address is the field's own hint, so that an
            // error takes its place in one slot and nothing under it moves.
            hint={hintInSlot ? props.fieldHint : undefined}
            hintTestId={hintInSlot ? 'continue-field-hint' : undefined}
            {...continueForm.register('email', { validate: (v) => {
              const address = v.trim()
              // An address that cannot be one is said under the field (17zz67), not sent.
              return address === '' ? t('account.emailRequired') : EMAIL_SHAPE.test(address) || t('account.emailInvalid')
            } })}
          />
          {props.fieldHint && !hintInSlot && (
            <p className="text-muted-foreground text-sm leading-relaxed" data-testid="continue-field-hint">
              {props.fieldHint}
            </p>
          )}
          <AuthSubmit busy={continueForm.formState.isSubmitting} wait={wait}>{t('continue.submit')}</AuthSubmit>
        </form>,
      )
    } else {
      parts.push(
        <Fragment key="password">
          <form
            noValidate
            className="flex flex-col gap-4"
            aria-label={emailLink ? t('login.byPassword') : undefined}
            onSubmit={form.handleSubmit(async ({ userName: name, password }) => {
              stopAutofill()
              setError(null)
              setUnverified(false)
              try {
                const next = await auth.signIn(name, password)
                if (next.status === 'SIGNED_IN') {
                  signedIn()
                } else {
                  setStep(secondStep(next))
                }
              } catch (e) {
                failed(e)
              }
            })}
          >
            <AuthField
              icon={byEmail ? Mail : User}
              placeholder={t(byEmail ? 'account.email' : 'login.userName')}
              autoComplete={withPasskey ? 'username webauthn' : 'username'}
              inputMode={byEmail ? 'email' : undefined}
              data-testid="login-user-name"
              error={errors.userName?.message}
              {...form.register('userName', {
                validate: (v) => v.trim() !== '' || t(byEmail ? 'account.emailRequired' : 'login.userNameRequired'),
              })}
            />
            <AuthField
              icon={LockKeyhole}
              type="password"
              placeholder={t('login.password')}
              autoComplete="current-password"
              error={errors.password?.message}
              labelEnd={forgotAtField ? forgotLink : undefined}
              {...form.register('password', { validate: (v) => v !== '' || t('login.passwordRequired') })}
            />
            <AuthSubmit busy={form.formState.isSubmitting} wait={wait} tone={passkeyFirst ? 'foreground' : 'main'}>
              {t('login.submit')}
            </AuthSubmit>
          </form>
          {props.passwordResetPath && !forgotAtField && (
            <Button variant="link" asChild className="self-center">
              <AuthLink to={props.passwordResetPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="forgot-password">
                {t('login.forgotPassword')}
              </AuthLink>
            </Button>
          )}
          {props.signUpPath && selfRegistration && !tabs && (
            <AuthLink to={props.signUpPath} onNavigate={onNavigate} hrefOf={hrefOf} className={AUTH_LINK_CLASS}
              data-testid="sign-up-link">
              {t('login.signUp')}
            </AuthLink>
          )}
        </Fragment>,
      )
    }
  })
  closePills()

  return (
    <AuthFrame {...frame} title={t(unifiedSignIn ? 'continue.title' : 'login.title')} tabs={tabs} below={belowOf('start')}
      showOtherEntry quietTitle={!props.showTitle}>
      {props.above && <div className="flex flex-col gap-3" data-testid="sign-in-above">{props.above}</div>}
      {props.showTitle && unifiedSignIn && !tabs && (
        <p className="text-muted-foreground -mt-2 text-[0.9375rem]" data-testid="continue-hint">{t('continue.hint')}</p>
      )}
      {notice === 'idle' && step.notice !== 'enrolled' && (
        <Alert variant="warning" data-testid="idle-locked">
          <TriangleAlert aria-hidden />
          <AlertDescription className="text-current">{t('login.idleLocked')}</AlertDescription>
        </Alert>
      )}
      {step.notice && (
        <Alert data-testid="mfa-enrolled">
          <CircleCheck aria-hidden className="text-success" />
          <AlertDescription className="text-foreground">
            {t(step.notice === 'enrolledPasskey' ? 'login.enrolledPasskey' : 'login.enrolled')}
          </AlertDescription>
        </Alert>
      )}
      {shownError && <AuthError message={shownError} testId="login-error" />}
      {unverified && (
        <>
          <Alert variant="warning" data-testid="login-email-not-verified">
            <TriangleAlert aria-hidden />
            <AlertDescription className="text-current">{t('login.emailNotVerified')}</AlertDescription>
          </Alert>
          <ResendVerification initialEmail={userName.includes('@') ? userName : ''} />
        </>
      )}
      {parts}
    </AuthFrame>
  )
}

/** The ways of signing in, in the order of before (phase 17zk keeps it as the default). */
const DEFAULT_ORDER: readonly SignInMethod[] = ['emailLink', 'passkey', 'password', 'providers']

/**
 * The order of the ways of signing in: the given one, then whatever it left out in the default order — a way the
 * entry offers is never dropped, and the password is always there. `emailLink` and `emailLinkButton` are one way.
 */
export function orderOf(given: readonly SignInMethod[] | undefined): SignInMethod[] {
  const order: SignInMethod[] = []
  const same = (a: SignInMethod, b: SignInMethod) => a === b
    || ((a === 'emailLink' || a === 'emailLinkButton') && (b === 'emailLink' || b === 'emailLinkButton'))
  for (const method of [...(given ?? []), ...DEFAULT_ORDER]) {
    if (!order.some((m) => same(m, method))) order.push(method)
  }
  return order
}

/**
 * What the frontend's entry offers of signing up, signing in by mail and with passkeys (asked only when the page would
 * show it).
 */
export function useEntryOffers(signUp: boolean, emailLink: boolean, passkeys: boolean, unified = false):
  { selfRegistration: boolean; emailLink: boolean; passkeys: boolean; unifiedSignIn: boolean; loaded: boolean } {
  const wanted = signUp || emailLink || passkeys || unified
  const [offered, setOffered] = useState({ selfRegistration: false, emailLink: false, passkeys: false,
    unifiedSignIn: false })
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (!wanted) return undefined
    let live = true
    entryInfo()
      .then((info) => {
        if (live) {
          setOffered({ selfRegistration: !!info.selfRegistration, emailLink: !!info.emailLink, passkeys: !!info.passkeys,
            unifiedSignIn: !!info.unifiedSignIn })
          setLoaded(true)
        }
      })
      // Not read: the ordinary form, which works without the entry's settings.
      .catch(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [wanted])
  return {
    selfRegistration: signUp && offered.selfRegistration,
    emailLink: emailLink && offered.emailLink,
    passkeys: passkeys && offered.passkeys,
    unifiedSignIn: unified && offered.unifiedSignIn,
    loaded: !wanted || loaded,
  }
}

/**
 * A wait this device keeps itself (phase 17zz35): the seconds left, and a way to start it anew. Counted from the clock,
 * so that a tab in the background shows the right number when it is back.
 */
function useCountdown(): [number, (seconds: number) => void] {
  const [until, setUntil] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === null) return undefined
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= until) setUntil(null)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [until])
  const start = (seconds: number) => {
    if (seconds <= 0) return
    const current = Date.now()
    setNow(current)
    setUntil(current + seconds * 1000)
  }
  return [until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000)), start]
}

/** The shape of an e-mail address the continue form sends a link to: something, @, a domain with a dot; no spaces. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * In place of the form when the account may join the entry (decision D104): one line, "join and sign in" as the main
 * button, and the way back to the password.
 */
function JoinOfferStep({ text, error, wait, onJoin, onBack }: {
  text: ReactNode; error: string | null; wait: number; onJoin(): Promise<void>; onBack(): void
}) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [busy, setBusy] = useState(false)
  const textClass = useCardTextClass('text-base leading-relaxed')
  return (
    <>
      <p className={textClass} data-testid="join-offer">{text}</p>
      {error && <AuthError message={error} testId="login-error" />}
      <form noValidate className="flex flex-col gap-2.5" onSubmit={(event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        void onJoin().finally(() => setBusy(false))
      }}>
        <AuthSubmit busy={busy} wait={wait}>{t('login.joinSubmit')}</AuthSubmit>
        <Button type="button" size="lg" variant="outline" className="w-full" data-testid="join-back" onClick={onBack}>
          {t('login.back')}
        </Button>
      </form>
    </>
  )
}
