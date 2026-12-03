import { entryInfo, requestPasswordReset, sitePath, takeResetAddress, type EntryInfo } from '@jabiz/client'
import { Mail } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui/button'
import { AuthField, AuthFrame, AuthLink, AuthSubmit, type AuthNavigation } from './frame'
import { useRetryWait } from './entry'
import { MailSent, useDuration } from './MailSent'
import { AUTH_NAMESPACE } from './messages'
import { failure } from './problems'

export interface PasswordResetRequestProps extends AuthNavigation {
  /** The application's name, the page's heading. */
  brand: ReactNode
  appearance?: boolean
  /** The entry whose mails and pages the link is for; the frontend's when absent. */
  entry?: string
  /** The sign-in page, as a path of this frontend; the entry's frontend (`app-path`) when absent. */
  signInPath?: string
  /**
   * The address to start with (phase 17zz36): the signed-in user's own, setting a first password. Absent: the one the
   * sign-in page handed over in this tab ("forgot password" after typing it), else none.
   */
  initialEmail?: string
  /**
   * Under the page (phase 17zz36): by default that people who never set a password set their first one here too;
   * `null` for nothing.
   */
  below?: ReactNode
  /** Where "open your mailbox" leads once the link is sent; `mailboxUrl` by default, `false` for no such button. */
  mailbox?: false | ((email: string) => string | null)
}

/**
 * Asking for a link to choose a new password (docs/design/10-security.md section 15; decision D36 item 5), or a first
 * one for whoever never set any (phase 17zz36): the address of the account; the answer is the same whatever it is,
 * and the page then says where the link went, how long it holds, and how to go on.
 */
export function PasswordResetRequest({ brand, appearance, entry, signInPath, initialEmail, below, mailbox, onNavigate,
  hrefOf }: PasswordResetRequestProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Taken once, on the first render only: the address typed on the sign-in page of this tab.
  const [start] = useState(() => initialEmail ?? takeResetAddress(entry) ?? '')
  const form = useForm<{ email: string }>({ defaultValues: { email: start } })
  const info = useEntryValues(entry)
  const appPath = info ? sitePath(info.appPath) : '/'
  const duration = useDuration()
  const { seconds: wait, hold, message: waitMessage } = useRetryWait(t('account.failed'))
  // Back to signing in: a whole button, as the boards draw it (no loose text link).
  const back = (label: string) => (
    <Button asChild size="lg" variant="outline" className="w-full">
      {signInPath ? (
        <AuthLink to={signInPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="reset-back">{label}</AuthLink>
      ) : (
        <a href={appPath} data-testid="reset-back">{label}</a>
      )}
    </Button>
  )

  if (sent !== null) {
    return (
      <AuthFrame brand={brand} appearance={appearance} title={t('reset.sentTitle')} testId="password-reset">
        <MailSent
          email={sent}
          mailbox={mailbox}
          testIdPrefix="reset"
          statusTestId="reset-state"
          message={
            <>
              {t('reset.sentBefore')}
              <b className="break-all" data-testid="reset-address">{sent}</b>
              {t('reset.sentAfter')}
            </>
          }
          next={info ? t('reset.sentNext', { duration: duration(info.passwordResetTtlSeconds ?? 3600) }) : null}
        >
          {back(t('reset.backToSignIn'))}
        </MailSent>
      </AuthFrame>
    )
  }
  const note = below === undefined ? t('reset.firstPassword') : below
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('reset.requestTitle')} testId="password-reset"
      below={note ? <span data-testid="reset-below">{note}</span> : undefined}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(async ({ email }) => {
          setError(null)
          try {
            await requestPasswordReset(email, entry)
            setSent(email.trim())
          } catch (e) {
            // Too many requests: said while the button waits as long as the server asks, gone after (gap 5).
            setError(hold(e) ? null : failure(e, t('account.failed')))
          }
        })}
      >
        <p className="text-muted-foreground text-sm">{t('reset.requestHint')}</p>
        <AuthField
          icon={Mail}
          type="email"
          placeholder={t('account.email')}
          autoComplete="email"
          data-testid="reset-email"
          error={form.formState.errors.email?.message ?? error ?? waitMessage ?? undefined}
          {...form.register('email', { validate: (v) => v.trim() !== '' || t('account.emailRequired') })}
        />
        <div className="flex flex-col gap-2.5">
          <AuthSubmit busy={form.formState.isSubmitting} wait={wait}>{t('reset.send')}</AuthSubmit>
          {back(t('reset.back'))}
        </div>
      </form>
    </AuthFrame>
  )
}

/** What the pages say of the entry's links and passwords (phase 17zz36); null until known, or when unknown. */
export function useEntryValues(entry: string | undefined): EntryInfo | null {
  const [info, setInfo] = useState<EntryInfo | null>(null)
  useEffect(() => {
    let live = true
    entryInfo(entry)
      .then((answer) => {
        if (live) setInfo(answer)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [entry])
  return info
}

/** The root path of the entry's frontend, asked only when wanted. */
export function useAppPath(entry: string | undefined, wanted: boolean): string {
  const [path, setPath] = useState('/')
  useEffect(() => {
    if (!wanted) return undefined
    let live = true
    entryInfo(entry)
      .then((info) => {
        if (live) setPath(sitePath(info.appPath))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [entry, wanted])
  return path
}
