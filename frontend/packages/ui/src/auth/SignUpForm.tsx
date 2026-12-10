import { entryInfo, LANGUAGE_NAMES, languages, register as registerAccount, resendVerification, useOptionalAuth, type Language,
  type Registration } from '@jabiz/client'
import { Mail, User } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui/button'
import { Label } from '../components/ui/label'
import { Separator } from '../components/ui/separator'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select'
import { OidcButtons, useOidcProviders, type OidcProvider } from './OidcButtons'
import { AUTH_LINK_CLASS, AuthError, AuthField, AuthFrame, AuthLink, AuthSubmit, Outcome, type AuthNavigation } from './frame'
import { NewPasswordFields, ResendVerification, type NewPassword } from './MailLinkPage'
import { EntryTabs, useRetryWait } from './entry'
import { useEntryOffers } from './SignInForm'
import { AUTH_NAMESPACE } from './messages'
import { failure, passwordProblems } from './problems'

/** The values of the sign-up form; an application's own fields (`extra`) add theirs. */
export type SignUpValues = NewPassword & { email: string; displayName: string; locale: string } & Record<string, unknown>

/**
 * What `onSubmitted` receives: everything entered but the passwords. Spelt out, since `Omit` of a type with an index
 * signature loses the named fields.
 */
export type SignUpSubmitted = { email: string; displayName: string; locale: string } & Record<string, unknown>

export interface SignUpFormProps extends AuthNavigation {
  /** The application's name, the page's heading. */
  brand: ReactNode
  appearance?: boolean
  /** The sign-in page, as a path of this frontend; no link when absent. */
  signInPath?: string
  /**
   * Signing in and signing up as two tabs of one page (phase 17zk, suggestion ④), in place of the link to signing in:
   * needs `signInPath`. This page's own path (`signUpPath`) may be given; the address bar's otherwise.
   */
  tabs?: boolean
  /** This page's path, for its tab. */
  signUpPath?: string
  /**
   * The application's own fields between the password and the button (say, consent to its terms), registered on the
   * form: a field whose rule fails stops the sign-up. They are not sent; `onSubmitted` receives them.
   */
  extra?: (form: UseFormReturn<SignUpValues>) => ReactNode
  /** Called once the server accepted the sign-up, with what was entered (not the password). */
  onSubmitted?: (values: SignUpSubmitted) => void
  /** Registers the account; `register` of `@jabiz/client` (the frontend's entry) by default. */
  submit?: (registration: Registration) => Promise<void>
  /**
   * Signing up through an identity provider (a provider's first sign-in opens the account where the entry allows it;
   * decision D39): its buttons in the card, under "Other ways to sign up", as the sign-in form has them. None when absent.
   */
  oidc?: {
    /** Where to go once signed in (kept across the round trip; only paths of this site). */
    returnTo: string
    layout?: 'buttons' | 'icons' | 'responsive'
    /** The providers when the caller has them; loaded otherwise. */
    providers?: readonly OidcProvider[]
    /** Starts the round trip; `startProviderSignIn` of `@jabiz/client` by default. */
    start?: (providerId: string, returnTo: string) => Promise<void>
  }
  /** Small print at the bottom of the card: the texts signing up agrees to, say. */
  note?: ReactNode
  /** A line at the top of the card, before everything else (phase 17zz39): what signing up is for. */
  lead?: ReactNode
  /** The identity providers first, then "or with your e-mail" and the form (phase 17zz39); the form first by default. */
  providersFirst?: boolean
  /** The name first, then the address and the password (phase 17zz39); the address first by default. */
  nameFirst?: boolean
  /** The password typed twice (the default); `false` asks for it once (phase 17zz39). */
  confirmPassword?: boolean
  /**
   * The language of the mails offered as a choice (the default); `false` takes the page's language without asking
   * (phase 17zz39: the account's settings change it later).
   */
  mailLanguage?: boolean
  /** A line under the address field (phase 17zz39): which address to use. */
  emailHint?: string
  /** The entry's rule for passwords said under the password field ("at least 10 characters", phase 17zz39). */
  passwordRule?: boolean
  /**
   * The password field's name (phase 17zz42): `new` ("New password", the default) or `password` ("Password"), for a
   * page where the account has no password before.
   */
  passwordLabel?: 'new' | 'password'
  /** The name must be filled in (phase 17zz54); optional by default. */
  nameRequired?: boolean
  /**
   * After signing up: `link` (the default) is "didn't get the mail?" and back to signing in, under the tabs;
   * `buttons` (phase 17zz39, QuizBuks board S2 ①) is a card of its own titled for the mailbox, with "send it again"
   * (to the same address, answered alike for every address) and "use another address" (back to the form).
   */
  sentActions?: 'link' | 'buttons'
  /**
   * Signs the registrant in once the server accepted the sign-up (decision D89), with the address and password just
   * typed, while the card that says to look in the mailbox stays: a tab of an entry that keeps sessions in the tab
   * then verifies the mailed link opened in a new tab without asking for the password, and signs that tab in. Any
   * refusal is silent (the sign-up's answer is the same whatever the address). Needs the `AuthProvider`; for an entry
   * that lets unverified users sign in (no `require-verified-email`).
   */
  signInAfter?: boolean
}

/**
 * Signing up at the frontend's entry (docs/design/10-security.md section 15; decision D36): the address, the password
 * twice, the name and the language of the mails. The server answers alike whether the address is new, taken or
 * refused, so the form then always says to look in the mailbox ({@link SignUpSent}); the mail says what happened.
 */
export function SignUpForm({ brand, appearance, signInPath, extra, onSubmitted, submit = registerAccount, oidc, note, onNavigate,
  hrefOf, tabs: withTabs, signUpPath, lead, providersFirst, nameFirst, confirmPassword = true, mailLanguage = true,
  emailHint, passwordRule, passwordLabel = 'new', sentActions = 'link', signInAfter = false, nameRequired = false }: SignUpFormProps) {
  const auth = useOptionalAuth()
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  const languageId = useId()
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const form = useForm<SignUpValues>({
    defaultValues: {
      email: '',
      displayName: '',
      password: '',
      confirm: '',
      locale: (languages as readonly string[]).includes(i18n.language) ? i18n.language : languages[0],
    },
  })
  const locale = useWatch({ control: form.control, name: 'locale' })
  const navigation = { onNavigate, hrefOf }
  const { seconds: wait, hold, message: waitMessage } = useRetryWait(t('account.failed'))
  // Tabs only where the entry takes self-registration, as on the sign-in page; otherwise the plain sign-in link.
  const { selfRegistration } = useEntryOffers(!!withTabs, false, false)
  const tabs = withTabs && signInPath && selfRegistration
    ? <EntryTabs current="signUp" signInPath={signInPath} signUpPath={signUpPath} {...navigation} /> : undefined

  const minLength = useMinLength(!!passwordRule)
  // Loaded here (none without `oidc`) so that "or with your e-mail" shows only under buttons that are there.
  const offered = useOidcProviders(oidc ? oidc.providers : NONE)
  if (sent !== null) {
    return sentActions === 'buttons'
      ? <SignUpMailed brand={brand} appearance={appearance} email={sent} onOtherAddress={() => setSent(null)} />
      : <SignUpSent brand={brand} appearance={appearance} email={sent} signInPath={signInPath} tabs={tabs} {...navigation} />
  }

  const errors = form.formState.errors
  const nameField = (
    <AuthField
      icon={User}
      placeholder={t('signUp.displayName')}
      autoComplete="name"
      error={errors.displayName?.message}
      {...form.register('displayName', nameRequired
        ? { validate: (v) => v.trim() !== '' || t('signUp.displayNameRequired') } : undefined)}
    />
  )
  const providers = oidc && (
    <OidcButtons returnTo={oidc.returnTo} providers={offered} start={oidc.start} layout={oidc.layout}
      purpose="signUp" bare={providersFirst}
      onError={(e) => setError(e === null || hold(e) ? null : t('common.error'))} />
  )
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('signUp.title')} testId="sign-up" tabs={tabs}
      showOtherEntry>
      {lead && <p className="text-[0.9375rem] leading-relaxed" data-testid="sign-up-lead">{lead}</p>}
      {(error ?? waitMessage) && <AuthError message={(error ?? waitMessage)!} testId="sign-up-error" />}
      {providersFirst && providers}
      {providersFirst && offered.length > 0 && (
        <div className="text-muted-foreground flex items-center gap-3 text-sm" data-testid="sign-up-or-email">
          <Separator className="flex-1" />
          {t('signUp.orEmail')}
          <Separator className="flex-1" />
        </div>
      )}
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null)
          setFieldError(null)
          const { password, confirm: _confirm, ...rest } = values
          void _confirm
          const email = values.email.trim()
          try {
            await submit({
              email,
              password,
              displayName: values.displayName.trim() || undefined,
              locale: values.locale || undefined,
            })
            onSubmitted?.({ ...rest, email, displayName: values.displayName, locale: values.locale })
            setSent(email)
          } catch (e) {
            if (passwordProblems(e).length > 0) setFieldError(passwordProblems(e).join(' '))
            // Too many requests: said while the button waits as long as the server asks, gone after (gap 5).
            else if (hold(e)) setError(null)
            else setError(failure(e, t('account.failed')))
            return
          }
          // Decision D89: signed in with what was just typed, so that this tab's session can verify the mailed link
          // in a new tab. The card stays; anything but a plain sign-in (an address in use with another password, a
          // second step, a guard, a limit) leaves this tab signed out, as without the option.
          if (signInAfter && auth) {
            try {
              await auth.signIn(email, password)
            } catch {
              // Nothing to say: the mailed link works without it.
            }
          }
        })}
      >
        {nameFirst && nameField}
        <AuthField
          icon={Mail}
          type="email"
          placeholder={t('account.email')}
          autoComplete="email"
          hint={emailHint}
          error={errors.email?.message}
          {...form.register('email', { validate: (v) => v.trim() !== '' || t('account.emailRequired') })}
        />
        {!nameFirst && nameField}
        <NewPasswordFields form={form as unknown as UseFormReturn<NewPassword>} serverError={fieldError}
          confirm={confirmPassword} minLength={minLength}
          label={passwordLabel === 'password' ? t('login.password') : undefined}
          requiredMessage={passwordLabel === 'password' ? t('login.passwordRequired') : undefined} />
        {mailLanguage && languages.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={languageId}>{t('signUp.language')}</Label>
            <Select value={locale} onValueChange={(lang) => form.setValue('locale', lang)}>
              <SelectTrigger id={languageId} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {languages.map((lang: Language) => (
                  <SelectItem key={lang} value={lang} lang={lang}>
                    {LANGUAGE_NAMES[lang]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {extra?.(form)}
        <AuthSubmit busy={form.formState.isSubmitting} wait={wait}>{t('signUp.submit')}</AuthSubmit>
      </form>
      {signInPath && !tabs && (
        <AuthLink to={signInPath} {...navigation} className={AUTH_LINK_CLASS} data-testid="sign-in-link">
          {t('signUp.haveAccount')}
        </AuthLink>
      )}
      {!providersFirst && providers}
      {note && <div className="text-muted-foreground text-center text-sm" data-testid="sign-up-note">{note}</div>}
    </AuthFrame>
  )
}

export interface SignUpSentProps extends AuthNavigation {
  brand: ReactNode
  appearance?: boolean
  /** The address the mail went to. */
  email: string
  /** The sign-in page, as a path of this frontend; no link when absent. */
  signInPath?: string
  /** The tabs of signing in and signing up, when the sign-up page has them (phase 17zk). */
  tabs?: ReactNode
}

/**
 * After signing up (202): look in the mailbox. A new mail can be asked for (answered alike for every address), behind
 * "didn't get the mail?": offered at once, it was sent by people waiting for the first, whose link it used to void.
 */
export function SignUpSent({ brand, appearance, email, signInPath, onNavigate, hrefOf, tabs }: SignUpSentProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [resending, setResending] = useState(false)
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('signUp.title')} testId="sign-up-sent" tabs={tabs}>
      <Outcome ok testId="sign-up-state">
        {t('signUp.sent', { email })}
      </Outcome>
      <p className="text-muted-foreground text-sm">{t('signUp.sentHint')}</p>
      {resending ? <ResendVerification initialEmail={email} /> : (
        <Button variant="link" className="h-auto self-start p-0" data-testid="sign-up-no-mail"
          onClick={() => setResending(true)}>
          {t('signUp.noMail')}
        </Button>
      )}
      {signInPath && (
        <AuthLink to={signInPath} onNavigate={onNavigate} hrefOf={hrefOf} className={AUTH_LINK_CLASS}>
          {t('login.back')}
        </AuthLink>
      )}
    </AuthFrame>
  )
}

const NONE: readonly OidcProvider[] = []

/** The entry's shortest password, asked only when wanted (`passwordRule`); none until it is known. */
function useMinLength(wanted: boolean): number | undefined {
  const [minLength, setMinLength] = useState<number>()
  useEffect(() => {
    if (!wanted) return undefined
    let live = true
    entryInfo()
      .then((info) => {
        if (live) setMinLength(info.passwordMinLength)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [wanted])
  return minLength
}

/**
 * After signing up, as a card of its own (`sentActions="buttons"`, phase 17zz39; QuizBuks board S2 ①): look in the
 * mailbox, then "send it again" to the same address (answered alike for every address) or "use another address".
 */
function SignUpMailed({ brand, appearance, email, onOtherAddress }:
  { brand: ReactNode; appearance?: boolean; email: string; onOtherAddress(): void }) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [state, setState] = useState<'idle' | 'busy' | 'resent' | 'failed'>('idle')
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('signUp.sentTitle')} testId="sign-up-sent" titleIcon="mail">
      <div className="flex flex-col gap-1" data-testid="sign-up-state" role="status">
        <p className="text-base leading-relaxed">{t('signUp.sent', { email })}</p>
        <p className="text-muted-foreground text-[0.9375rem] leading-relaxed">{t('signUp.sentHint')}</p>
      </div>
      {state === 'resent' && <Outcome ok testId="resend-state">{t('account.resent')}</Outcome>}
      {state === 'failed' && <AuthError message={t('account.failed')} testId="resend-error" />}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11 rounded-full px-5 font-bold" disabled={state === 'busy'}
          aria-busy={state === 'busy' || undefined} data-testid="sign-up-send-again"
          onClick={async () => {
            setState('busy')
            try {
              await resendVerification(email)
              setState('resent')
            } catch {
              setState('failed')
            }
          }}>
          {t('signUp.sendAgain')}
        </Button>
        <Button variant="outline" className="min-h-11 rounded-full px-5 font-bold" data-testid="sign-up-other-address"
          onClick={onOtherAddress}>
          {t('signUp.otherAddress')}
        </Button>
      </div>
    </AuthFrame>
  )
}
