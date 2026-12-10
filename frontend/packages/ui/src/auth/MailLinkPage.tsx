import { acceptInvitation, api, checkPasswordReset, checkVerificationLink, confirmPasswordReset,
  confirmVerificationLink, handSignInAddress, requestVerificationHandoff, resendVerification, sitePath, unwrap, useMailLink } from '@jabiz/client'
import { Info, LockKeyhole, Mail } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { Skeleton } from '../components/ui/skeleton'
import {
  AuthField,
  AuthFrame,
  AuthLink,
  AuthSubmit,
  ContinueTo,
  InvalidLinkBack,
  OtherAddressButton,
  Outcome,
  useMainButtonClass,
  type AuthNavigation,
} from './frame'
import { CardActions, MailLinkCardLookProvider, useCardTextClass, useMailLinkCardLook } from './card'
import { AccountDeletionConfirm, AccountDeletionRequest, type AccountDeletionRequestWords } from './AccountDeletionLink'
import { EmailLinkPanel, type SignUpStep } from './EmailLink'
import { AUTH_NAMESPACE } from './messages'
import { PasskeyConfirmPanel } from './Passkeys'
import { PasswordResetRequest, useEntryValues } from './PasswordResetRequest'
import { failure, invalidLink, passwordProblems, passwordRequired } from './problems'

/**
 * Every page of a mailed link {@link MailLinkPage} shows, as the last segment of `{entryUrl}auth/<page>` (phase 17zk,
 * gap 3): a frontend routes those its entry mails (or all of them, as the demonstration portal does).
 */
export const MAIL_LINK_PAGES = ['verify-email', 'join', 'password-reset', 'email-link', 'account-deletion', 'invitation',
  'passkey-confirm'] as const

/** A mailed link as the panels use it: its entry and token, and where the entry's frontend is. */
export interface MailLinkInfo {
  entry: string
  token: string | null
  /** The root path of the entry's frontend (`app-path`): where the panel leads once done. */
  appPath: string
}

/** What every page of a mailed link takes: the frame and the navigation. */
export interface MailLinkPageBase extends AuthNavigation {
  /** The application's name, the page's heading. */
  brand: ReactNode
  /** Offers the appearance as well as the language (default true). */
  appearance?: boolean
  /** The sign-in page, as a path of this frontend; the entry's frontend (`app-path`) when absent. */
  signInPath?: string
  /** The page to ask for a new password, as a path of this frontend; this page's path when absent. */
  passwordResetPath?: string
  /**
   * Where this frontend manages the account's passkeys, as a path of it: the passkey mail's page links there
   * (phase 17zz35); no such line when absent.
   */
  passkeysPath?: string
  /**
   * Signed in with a mailed sign-in link (`email-link`, decision D54): goes to `path`, the link's own path of this
   * frontend; the frontend's navigation (`onNavigate`) or a page load when absent.
   */
  onSignedIn?(path: string): void
  /**
   * The application's terms on the last step of signing up by link (`email-link` at an entry with one "continue",
   * decision D84), and its own fields there (`CompleteSignUp`).
   */
  signUpNote?: ReactNode
  signUpExtra?: ReactNode
  /**
   * The application's own last step of signing up by link (phase 17zz46, decision D91): drawn in place of
   * `CompleteSignUp` (and its `signUpNote` / `signUpExtra`), so that an application asking for its own profile there asks
   * for the name once. The step still opens the account only with a name (D84); the token stays in the page (D89).
   */
  signUpForm?(step: SignUpStep): ReactNode
  /** The title over that step; the platform's ("Finish signing up") when absent. */
  signUpTitle?: string
  /**
   * Where the verified address's page leads (phase 17zz50, QuizBuks board ㉟h: back to the account's security page), as
   * a path of this frontend; the entry's frontend (`app-path`) when absent. Its words are `account.verifiedNext`.
   */
  verifiedPath?: string
  /**
   * The verification link's pages as QuizBuks boards ㉟g ㉟h draw them (phase 17zz50): the address the link was mailed
   * to in bold above the button, and once verified the round ✓ above the title with "<address> is verified" in plain
   * words (`account.verifiedAsBefore|After`). Without it (the default) the pages stay as before: no address, and
   * `account.verified` in a notice box, which frontends give words of their own (QuizBuks S2 ②).
   */
  verifiedSign?: boolean
  /**
   * The new password's page as QuizBuks board ㉟m draws it once set (phase 17zz50; no session opens, D36 item 5): the
   * ringed ✓ in the line of "new password set" (`titleIconInline`, v249), "sign in with <address> and the new password", the other devices signed out, and
   * a main button to the sign-in page (`signInPath`) with the address handed over (`handSignInAddress`), which opens
   * its password step. A notice box and "sign in" otherwise (the default).
   */
  resetSignIn?: boolean
  /** A new password is typed twice (the default); `false` asks for it once (phase 17zz39, QuizBuks board S2 ③). */
  confirmPassword?: boolean
  /** The joining page offers "use another address" (the default; phase 17zz39). */
  otherAddress?: boolean
  /**
   * What a link that is no good offers (phase 17zz39): a new one from this page (`resend`, the default), or only the
   * way back to signing in (`signIn`: the sign-in page asks for one), as QuizBuks board S2 ⑥ draws it.
   */
  invalidLink?: 'resend' | 'signIn'
  /** The sign-in link's page offers "not me" beside signing in, back to the sign-in page (phase 17zz39). */
  notMe?: boolean
  /**
   * Under the link's address, when and from which browser it was asked for ("12:58 from Chrome", decision D87): shown
   * by default where the page checks the link (an entry with one "continue"); `false` hides it.
   */
  requestedLine?: boolean
  /**
   * The entry's rule under a new password ("at least 10 characters", phase 17zz36) is said (the default); `false`
   * leaves the line out (phase 17zz42) — the server's own message still shows under the field when it refuses one.
   */
  passwordRule?: boolean
  /**
   * The size of the cards' sentences (phase 17zz42): `auto` (the default) as before, `even` every sentence 15 px with
   * relaxed leading.
   */
  text?: 'auto' | 'even'
  /**
   * The cards' buttons (phase 17zz42): `stacked` (the default) full width one under the other, `inline` side by side as
   * wide as their words, wrapping when narrow.
   */
  actions?: 'stacked' | 'inline'
}

export interface MailLinkPageProps extends MailLinkPageBase {
  /**
   * Which page of a link this is: `verify-email`, `join`, `password-reset`, `email-link`, `account-deletion`,
   * `invitation` or `passkey-confirm`; the last segment of the address when absent (links are `{entryUrl}auth/<page>?entry=…&token=…`, decision D43 item 4).
   */
  page?: string
  /** The query of the address, when a router keeps its own location; the address bar's when absent. */
  search?: string
  /**
   * The application's words on the page asking for a deletion link without a token (`account-deletion`, phase
   * 17zz37): heading, hint, button, what is under the page, and whether there is a button back to signing in.
   */
  accountDeletionRequest?: AccountDeletionRequestWords
}

/**
 * The pages mailed links lead to (docs/design/10-security.md section 15.7; decisions D36 and D43): verifying an
 * address, joining an entry with an existing account, choosing a new password (or, without a token, asking for
 * the link), signing in with a mailed link, confirming an account's deletion (or, without a token, asking for the
 * link; decision D62), accepting an administrator's invitation (decision D63) and adding a passkey after confirming
 * by mail (decision D71). The token is taken out of the address bar at once and the page sends no referrer while open;
 * nothing is sent before the person clicks, so that a mail scanner opening the link changes nothing.
 */
export function MailLinkPage({ passwordRule, text, actions, ...props }: MailLinkPageProps) {
  return (
    <MailLinkCardLookProvider passwordRule={passwordRule} text={text} actions={actions}>
      <MailLinkPageContent {...props} />
    </MailLinkCardLookProvider>
  )
}

function MailLinkPageContent({ page, search, accountDeletionRequest, ...base }: MailLinkPageProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const link = useMailLink(search)
  const which = page ?? link.page
  if (which === 'verify-email') return <VerifyEmailPanel {...base} link={link} />
  if (which === 'join') return <JoinPanel {...base} link={link} />
  if (which === 'email-link') {
    return <EmailLinkPanel {...base} link={link} to={new URLSearchParams(search ?? window.location.search).get('to')} />
  }
  if (which === 'password-reset') {
    return link.token
      ? <PasswordResetConfirm {...base} link={link} />
      : <PasswordResetRequest {...base} entry={link.entry} />
  }
  if (which === 'invitation') return <InvitationPanel {...base} link={link} />
  if (which === 'passkey-confirm') return <PasskeyConfirmPanel {...base} link={link} />
  if (which === 'account-deletion') {
    return link.token
      ? <AccountDeletionConfirm {...base} link={link} />
      : <AccountDeletionRequest {...base} {...accountDeletionRequest} entry={link.entry} />
  }
  return (
    <AuthFrame brand={base.brand} appearance={base.appearance} title={t('account.continue')}>
      <Outcome ok={false} testId="mail-link-unknown">
        {t('account.unknownPage')}
      </Outcome>
    </AuthFrame>
  )
}

type PanelProps = MailLinkPageBase & { link: MailLinkInfo }

export type NewPassword = { password: string; confirm: string }

/**
 * A new password, twice; the server's rules (length) answer with their own message. `minLength` (phase 17zz36) says
 * the rule under the first field, `confirmLabel` names the second.
 */
export function NewPasswordFields({ form, serverError, minLength, confirmLabel, confirm = true, label,
  requiredMessage }: {
  form: UseFormReturn<NewPassword>; serverError?: string | null; minLength?: number; confirmLabel?: string
  /** Typed a second time (the default); phase 17zz39 asks once where a frontend wants it. */
  confirm?: boolean
  /** The first field's name; "New password" by default (phase 17zz42). */
  label?: string
  /** What an empty first field says; "Enter a new password." by default (phase 17zz54: a page without a password before). */
  requiredMessage?: string
}) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const { passwordRule } = useMailLinkCardLook()
  const errors = form.formState.errors
  return (
    <>
      <AuthField
        icon={LockKeyhole}
        type="password"
        placeholder={label ?? t('account.newPassword')}
        autoComplete="new-password"
        data-testid="new-password"
        hint={minLength && passwordRule ? t('reset.passwordHint', { count: minLength }) : undefined}
        error={errors.password?.message ?? serverError ?? undefined}
        {...form.register('password', { validate: (v) => v !== '' || (requiredMessage ?? t('account.passwordRequired')) })}
      />
      {confirm && <AuthField
        icon={LockKeyhole}
        type="password"
        data-testid="new-password-confirm"
        placeholder={confirmLabel ?? t('account.confirmPassword')}
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...form.register('confirm', {
          validate: (v, values) => v === values.password || t('account.passwordMismatch'),
        })}
      />}
    </>
  )
}

type VerifyState = 'checking' | 'ready' | 'password' | 'done' | 'invalid' | 'failed'

/**
 * Where the link of a verification mail leads (decision D36 item 3). The click first asks the server what the link
 * needs (without using it): an account that registered itself and was never verified needs its password, or a new
 * one from whoever owns the mailbox but did not register (which takes the account over). A link that is no good
 * (expired, used, superseded) offers to send a new one; the answer is the same whatever the address. After a failure
 * that is not the link's, the person may try again.
 *
 * On opening, the link is checked (a dry run: nothing is used), so one that is no good says so at once. A page without
 * a session then asks the tabs of this browser (decision D89): the registrant's own signed-in tab of the entry uses
 * the link in its session and moves the session here, so the address is verified and the person signed in without a
 * click or a password. Otherwise the click and, for a pre-claimable account, the password follow as before.
 */
export function VerifyEmailPanel({ link, brand, appearance, confirmPassword, invalidLink: onInvalid, signInPath,
  onNavigate, hrefOf, verifiedPath, verifiedSign }: PanelProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const { entry, token, appPath } = link
  const [state, setState] = useState<VerifyState>(token ? 'checking' : 'invalid')
  const [busy, setBusy] = useState(false)
  // Checked in this frontend's session (decision D61 item 4): then used there too.
  const [inSession, setInSession] = useState(false)
  // The address the link was mailed to (decision D93), once the check tells it.
  const [address, setAddress] = useState<string | null>(null)
  const mainButton = useMainButtonClass()

  const failed = (e: unknown) => setState(invalidLink(e) ? 'invalid' : 'failed')

  // Once per page (not again in React's development double run): the check, then the tabs of this browser.
  const opened = useRef(false)
  useEffect(() => {
    if (!token || opened.current) return
    opened.current = true
    void (async () => {
      try {
        const check = await checkVerificationLink(token)
        if (check.email) setAddress(check.email)
        if (!check.inSession && (await requestVerificationHandoff(token)) === 'moved') {
          setState('done')
          return
        }
      } catch (e) {
        if (invalidLink(e)) {
          setState('invalid')
          return
        }
        // Anything else is asked again on the click.
      }
      setState('ready')
    })()
  }, [token])

  const start = async () => {
    setBusy(true)
    try {
      const check = await checkVerificationLink(token!)
      setInSession(check.inSession)
      if (check.email) setAddress(check.email)
      if (check.passwordRequired) {
        setState('password')
      } else {
        await confirmVerificationLink(token!, check.inSession)
        setState('done')
      }
    } catch (e) {
      failed(e)
    } finally {
      setBusy(false)
    }
  }

  const text = useCardTextClass('text-sm')
  const doneText = useCardTextClass('text-base leading-relaxed')
  const notYou = t('account.verifyNotYou')
  const signed = state === 'done' && verifiedSign
  const next = <ContinueTo path={verifiedPath ?? appPath} label={t('account.verifiedNext')} main={signed} />
  const verifiedWords = signed && address
    // The address in bold, the frontend's words around it (no markup inside the messages).
    ? <>{t('account.verifiedAsBefore')}<b className="break-all" data-testid="verified-address">{address}</b>
      {t('account.verifiedAsAfter')}</>
    : t('account.verified')
  return (
    <AuthFrame brand={brand} appearance={appearance} testId="verify-email"
      title={t(state === 'done' ? 'account.verifiedTitle' : state === 'invalid' && onInvalid === 'signIn'
        ? 'account.invalidTitle' : 'account.verifyTitle')}
      titleIcon={state === 'done' ? 'ok' : state === 'invalid' || state === 'failed' ? 'alert' : 'mail'}
      titleIcons={signed || undefined}
      below={notYou && (state === 'ready' || state === 'checking')
        ? <span data-testid="verify-not-you">{notYou}</span> : undefined}>
      {(state === 'ready' || state === 'checking') && (
        <>
          <div className="flex flex-col gap-2">
            {verifiedSign && (address ? <p className="text-base font-bold break-all" data-testid="verify-address">{address}</p>
              : state === 'checking' && <Skeleton className="h-5 w-3/5" data-testid="verify-address-loading" />)}
            {/* Grey under the address as ㉟g draws it (with `verifiedSign`); the card's text otherwise. */}
            <p className={verifiedSign ? `${text} text-muted-foreground` : text} data-testid="verify-state"
              data-state={state}>
              {t('account.verifyHint')}
            </p>
          </div>
          <CardActions>
            <Button size="lg" className={mainButton} disabled={busy || state === 'checking'}
              aria-busy={busy || state === 'checking' || undefined} data-testid="verify-start"
              onClick={() => void start()}>
              {t('account.verify')}
            </Button>
          </CardActions>
        </>
      )}
      {state === 'password' && <PasswordStep token={token!} inSession={inSession} onDone={() => setState('done')}
        onFailed={failed} confirm={confirmPassword} />}
      {signed && (
        <>
          <p role="status" className={doneText} data-testid="verify-state"
            data-state={state}>{verifiedWords}</p>
          <CardActions>{next}</CardActions>
        </>
      )}
      {state === 'done' && !signed && (
        <Outcome ok testId="verify-state" next={next}>
          <span data-state={state}>{verifiedWords}</span>
        </Outcome>
      )}
      {state === 'failed' && (
        <Outcome
          ok={false}
          testId="verify-state"
          next={
            <Button variant="outline" className="w-full" data-testid="verify-retry" onClick={() => setState('ready')}>
              {t('account.retry')}
            </Button>
          }
        >
          <span data-state={state}>{t('account.failed')}</span>
        </Outcome>
      )}
      {state === 'invalid' && onInvalid === 'signIn' && (
        <InvalidLinkBack body={t('account.invalidBody')} signInPath={signInPath} appPath={appPath}
          onNavigate={onNavigate} hrefOf={hrefOf} testId="verify-state" />
      )}
      {state === 'invalid' && onInvalid !== 'signIn' && (
        <>
          <Outcome ok={false} testId="verify-state">
            <span data-state={state}>{t('account.invalidLink')}</span>
          </Outcome>
          <p className="text-muted-foreground text-sm">{t('account.invalidLinkHint')}</p>
          <ResendVerification entry={entry} />
        </>
      )}
    </AuthFrame>
  )
}

/** The password of an account nobody verified yet: the registrant's current one, or a new one that takes it over. */
function PasswordStep({ token, inSession, onDone, onFailed, confirm }: {
  token: string
  inSession: boolean
  onDone(): void
  onFailed(e: unknown): void
  confirm?: boolean
}) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [mode, setMode] = useState<'current' | 'new'>('current')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const current = useForm<{ password: string }>({ defaultValues: { password: '' } })
  const fresh = useForm<NewPassword>({ defaultValues: { password: '', confirm: '' } })

  const send = async (body: { token: string; password?: string; newPassword?: string }) => {
    setFieldError(null)
    try {
      await confirmVerificationLink(token, inSession, { password: body.password, newPassword: body.newPassword })
      onDone()
    } catch (e) {
      const problems = passwordProblems(e)
      if (problems.length > 0) setFieldError(problems.join(' '))
      else onFailed(e)
    }
  }

  return (
    <>
      <Alert role="note">
        <Info aria-hidden />
        <AlertDescription data-testid="verify-password-hint">{t('account.verifyPasswordHint')}</AlertDescription>
      </Alert>
      {/* An account opened through Google, Facebook or LINE has no password (decision D61 item 4). */}
      <p className="text-muted-foreground text-sm" data-testid="verify-session-hint">{t('account.verifySessionHint')}</p>
      {mode === 'current' ? (
        <form noValidate className="flex flex-col gap-4"
          onSubmit={current.handleSubmit(({ password }) => send({ token, password }))}>
          <AuthField
            icon={LockKeyhole}
            type="password"
            placeholder={t('login.password')}
            autoComplete="current-password"
            error={current.formState.errors.password?.message ?? fieldError ?? undefined}
            {...current.register('password', { validate: (v) => v !== '' || t('login.passwordRequired') })}
          />
          <CardActions><AuthSubmit busy={current.formState.isSubmitting}>{t('account.verify')}</AuthSubmit></CardActions>
        </form>
      ) : (
        <form noValidate className="flex flex-col gap-4"
          onSubmit={fresh.handleSubmit(({ password }) => send({ token, newPassword: password }))}>
          <NewPasswordFields form={fresh} serverError={fieldError} confirm={confirm} />
          <CardActions><AuthSubmit busy={fresh.formState.isSubmitting}>{t('account.verify')}</AuthSubmit></CardActions>
        </form>
      )}
      <Button variant="link" data-testid="verify-mode" onClick={() => {
        setFieldError(null)
        setMode(mode === 'current' ? 'new' : 'current')
      }}>
        {mode === 'current' ? t('account.useNewPassword') : t('account.useCurrentPassword')}
      </Button>
    </>
  )
}

/**
 * Asks for a new verification mail for an address; answered alike for every address. For a link that is no good,
 * after signing in was refused for an unverified address, and in the banner of a signed-in user.
 */
export function ResendVerification({ entry, initialEmail = '' }: { entry?: string; initialEmail?: string }) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<{ email: string }>({ defaultValues: { email: initialEmail } })
  if (done) {
    return (
      <Outcome ok testId="resend-state">
        {t('account.resent')}
      </Outcome>
    )
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit(async ({ email }) => {
        setError(null)
        try {
          await resendVerification(email, entry)
          setDone(true)
        } catch (e) {
          setError(failure(e, t('account.failed')))
        }
      })}
    >
      <p className="text-muted-foreground text-sm">{t('account.resendHint')}</p>
      <AuthField
        icon={Mail}
        type="email"
        placeholder={t('account.email')}
        autoComplete="email"
        error={form.formState.errors.email?.message ?? error ?? undefined}
        {...form.register('email', { validate: (v) => v.trim() !== '' || t('account.emailRequired') })}
      />
      <AuthSubmit busy={form.formState.isSubmitting}>{t('account.resend')}</AuthSubmit>
    </form>
  )
}

type JoinState = 'ready' | 'password' | 'done' | 'invalid'

/**
 * Where the link of the "you already have an account" mail leads (decision D36 item 2 and implementation note 6):
 * continuing adds the entry's roles to the account. An account somebody may have registered with this address before
 * must get a new password at the same time (the server answers 422 REQUIRED for `password`). Only problems of the
 * password go under its field; any other goes to the alert above the form.
 */
export function JoinPanel({ link, brand, appearance, signInPath, onNavigate, hrefOf, confirmPassword, otherAddress = true,
  invalidLink: onInvalid }: PanelProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const { token, appPath } = link
  const [state, setState] = useState<JoinState>(token ? 'ready' : 'invalid')
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const form = useForm<NewPassword>({ defaultValues: { password: '', confirm: '' } })
  const text = useCardTextClass('text-sm')

  const join = async (password?: string) => {
    setError(null)
    setFieldError(null)
    try {
      await unwrap(api.POST('/api/auth/join', { body: password === undefined ? { token: token! } : { token: token!, password } }))
      setState('done')
    } catch (e) {
      if (invalidLink(e)) {
        setState('invalid')
      } else if (password === undefined && passwordRequired(e)) {
        setState('password')
      } else if (passwordProblems(e).length > 0) {
        setFieldError(passwordProblems(e).join(' '))
      } else {
        setError(failure(e, t('account.failed')))
      }
    }
  }

  return (
    <AuthFrame brand={brand} appearance={appearance} testId="join"
      title={t(state === 'invalid' && onInvalid === 'signIn' ? 'account.invalidTitle' : 'account.joinTitle')}
      titleIcon={state === 'invalid' ? 'alert' : state === 'password' ? 'mail' : 'ok'}>
      {error && (
        <Outcome ok={false} testId="join-error">
          {error}
        </Outcome>
      )}
      {state === 'ready' && (
        <>
          <p className={text}>{t('account.joinHint')}</p>
          <CardActions>
          <Button
            size="lg"
            className="w-full"
            disabled={busy}
            data-testid="join-continue"
            onClick={async () => {
              setBusy(true)
              await join()
              setBusy(false)
            }}
          >
            {t('account.joinSubmit')}
          </Button>
          {otherAddress && <OtherAddressButton signInPath={signInPath} appPath={appPath} onNavigate={onNavigate}
            hrefOf={hrefOf} testId="join-other-address" />}
          </CardActions>
        </>
      )}
      {state === 'password' && (
        <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit(({ password }) => join(password))}>
          <Alert role="note">
            <Info aria-hidden />
            <AlertDescription data-testid="join-password-hint">{t('account.joinPasswordHint')}</AlertDescription>
          </Alert>
          <NewPasswordFields form={form} serverError={fieldError} confirm={confirmPassword} />
          <CardActions><AuthSubmit busy={form.formState.isSubmitting}>{t('account.joinSubmit')}</AuthSubmit></CardActions>
        </form>
      )}
      {state === 'done' && (
        <Outcome ok testId="join-state" next={<ContinueTo path={appPath} label={t('account.signIn')} />}>
          {t('account.joined')}
        </Outcome>
      )}
      {state === 'invalid' && (onInvalid === 'signIn' ? (
        <InvalidLinkBack body={t('account.invalidBody')} signInPath={signInPath} appPath={appPath}
          onNavigate={onNavigate} hrefOf={hrefOf} testId="join-state" />
      ) : (
        <Outcome ok={false} testId="join-state">
          {t('account.invalidLink')}
        </Outcome>
      ))}
    </AuthFrame>
  )
}

/**
 * Sets the new password with the token of a mailed link (decision D36 item 5), which ends the account's sessions; the
 * person then signs in (no session is opened here). A link that is no good leads to asking for a new one. Since phase
 * 17zz36 the page names the account (the link's address, asked without using it: decision D86), says the password's
 * rule and, under the page, that the account's other devices are signed out.
 */
export function PasswordResetConfirm({ link, brand, appearance, passwordResetPath, onNavigate, hrefOf, confirmPassword,
  resetSignIn, signInPath, invalidLink: onInvalid }:
  PanelProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const { entry, token, appPath } = link
  const [state, setState] = useState<'form' | 'done' | 'invalid'>(token ? 'form' : 'invalid')
  const [address, setAddress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const form = useForm<NewPassword>({ defaultValues: { password: '', confirm: '' } })
  const info = useEntryValues(entry)
  const text = useCardTextClass('text-base leading-relaxed')
  useEffect(() => {
    if (!token) return undefined
    let live = true
    checkPasswordReset(token)
      .then(({ email }) => {
        if (live && email) setAddress(email)
      })
      .catch((e: unknown) => {
        // A link that would not set one: said at once. Anything else: the form answers for itself.
        if (live && invalidLink(e)) setState((now) => (now === 'form' ? 'invalid' : now))
      })
    return () => {
      live = false
    }
  }, [token])
  const signed = state === 'done' && resetSignIn
  const mutedText = useCardTextClass('text-muted-foreground text-sm leading-relaxed')
  const mainButton = useMainButtonClass()
  // Only a path of this site: an address like //host/… would be another site's.
  const again = `${passwordResetPath ?? sitePath(window.location.pathname)}?entry=${encodeURIComponent(entry)}`
  return (
    <AuthFrame brand={brand} appearance={appearance} testId="password-reset"
      title={signed ? t('reset.doneTitle')
        : state === 'invalid' && onInvalid === 'signIn' ? t('account.invalidTitle') : t('reset.confirmTitle')}
      titleIcon={state === 'done' ? 'ok' : state === 'invalid' ? 'alert' : 'mail'} titleIcons={signed || undefined}
      titleIconInline={signed || undefined}
      below={state === 'form' && t('reset.signsOut')
        ? <span data-testid="reset-signs-out">{t('reset.signsOut')}</span> : undefined}>
      {state === 'form' && address && (
        // The address in bold, the frontend's words around it (17zz39; no markup inside the messages).
        <p className={text} data-testid="reset-for">
          {t('reset.forBefore')}<b className="break-all" data-testid="reset-address">{address}</b>{t('reset.forAfter')}
        </p>
      )}
      {state === 'form' && (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit(async ({ password }) => {
            setError(null)
            setFieldError(null)
            try {
              await confirmPasswordReset(token ?? '', password)
              setState('done')
            } catch (e) {
              if (invalidLink(e)) setState('invalid')
              else if (passwordProblems(e).length > 0) setFieldError(passwordProblems(e).join(' '))
              else setError(failure(e, t('account.failed')))
            }
          })}
        >
          {error && (
            <Outcome ok={false} testId="reset-error">
              {error}
            </Outcome>
          )}
          {/* The account for the browser's password manager, which pairs it with the new password. */}
          {address && <input type="email" name="username" autoComplete="username" value={address} readOnly hidden />}
          <NewPasswordFields form={form} serverError={fieldError} minLength={info?.passwordMinLength}
            confirmLabel={t('reset.confirmLabel')} confirm={confirmPassword} />
          <CardActions><AuthSubmit busy={form.formState.isSubmitting}>{t('reset.confirmSubmit')}</AuthSubmit></CardActions>
        </form>
      )}
      {signed && (
        <>
          <div className="flex flex-col gap-2" role="status" data-testid="reset-state">
            <p className={text}>
              {address ? <>{t('reset.doneBefore')}<b className="break-all" data-testid="reset-address">{address}</b>
                {t('reset.doneAfter')}</> : t('reset.doneNoAddress')}
            </p>
            <p className={mutedText} data-testid="reset-signed-out">{t('reset.doneSignedOut')}</p>
          </div>
          <CardActions>
            <Button asChild size="lg" className={mainButton}>
              {signInPath ? (
                <AuthLink to={signInPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="reset-sign-in"
                  onClick={() => { if (address) handSignInAddress(address, entry) }}>
                  {t('reset.doneNext')}
                </AuthLink>
              ) : (
                <a href={appPath} data-testid="reset-sign-in"
                  onClick={() => { if (address) handSignInAddress(address, entry) }}>{t('reset.doneNext')}</a>
              )}
            </Button>
          </CardActions>
        </>
      )}
      {state === 'done' && !signed && (
        <Outcome ok testId="reset-state" next={<ContinueTo path={appPath} label={t('account.signIn')} />}>
          {t('account.resetDone')}
        </Outcome>
      )}
      {state === 'invalid' && onInvalid === 'signIn' && (
        // Phase 17zz54: as the other mailed pages draw a link that is no good, only the way back to signing in.
        <InvalidLinkBack body={t('account.invalidBody')} signInPath={signInPath} appPath={appPath}
          onNavigate={onNavigate} hrefOf={hrefOf} testId="reset-state" />
      )}
      {state === 'invalid' && onInvalid !== 'signIn' && (
        <Outcome
          ok={false}
          testId="reset-state"
          next={
            // A whole button, not a loose link (phase 17zz50).
            <Button asChild size="lg" variant="outline" className="w-full">
              {passwordResetPath ? (
                <AuthLink to={again} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="reset-send-link">
                  {t('account.sendLink')}
                </AuthLink>
              ) : (
                <a href={again} data-testid="reset-send-link">{t('account.sendLink')}</a>
              )}
            </Button>
          }
        >
          {t('account.invalidLink')}
        </Outcome>
      )}
    </AuthFrame>
  )
}

/**
 * Where an administrator's invitation leads (decision D63): the person chooses the password of the account created for
 * them, which also proves the address; no session is opened, they sign in afterwards. A link that is no good cannot be
 * sent again from here: only an administrator invites.
 */
export function InvitationPanel({ link, brand, appearance, confirmPassword }: PanelProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const { token, appPath } = link
  const [state, setState] = useState<'form' | 'done' | 'invalid'>(token ? 'form' : 'invalid')
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const form = useForm<NewPassword>({ defaultValues: { password: '', confirm: '' } })
  const text = useCardTextClass('text-sm')
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('account.invitationTitle')} testId="invitation"
      titleIcon={state === 'done' ? 'ok' : state === 'invalid' ? 'alert' : 'mail'}>
      {state === 'form' && (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit(async ({ password }) => {
            setError(null)
            setFieldError(null)
            try {
              await acceptInvitation(token ?? '', password)
              setState('done')
            } catch (e) {
              if (invalidLink(e)) setState('invalid')
              else if (passwordProblems(e).length > 0) setFieldError(passwordProblems(e).join(' '))
              else setError(failure(e, t('account.failed')))
            }
          })}
        >
          <p className={text} data-testid="invitation-hint">{t('account.invitationHint')}</p>
          {error && (
            <Outcome ok={false} testId="invitation-error">
              {error}
            </Outcome>
          )}
          <NewPasswordFields form={form} serverError={fieldError} confirm={confirmPassword} />
          <CardActions><AuthSubmit busy={form.formState.isSubmitting}>{t('account.setPassword')}</AuthSubmit></CardActions>
        </form>
      )}
      {state === 'done' && (
        <Outcome ok testId="invitation-state" next={<ContinueTo path={appPath} label={t('account.signIn')} />}>
          {t('account.invitationDone')}
        </Outcome>
      )}
      {state === 'invalid' && (
        <Outcome ok={false} testId="invitation-state" next={<ContinueTo path={appPath} label={t('account.signIn')} />}>
          {t('account.invitationInvalid')}
        </Outcome>
      )}
    </AuthFrame>
  )
}
