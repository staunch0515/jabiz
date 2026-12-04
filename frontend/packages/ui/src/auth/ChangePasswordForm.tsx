import { ApiError, changePassword, keepResetAddress, requestPasswordReset, useOptionalAuth } from '@jabiz/client'
import { ChevronRight, LockKeyhole } from 'lucide-react'
import { useState } from 'react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { cn } from '../lib/utils'
import { Button } from '../components/ui/button'
import { AuthError, AuthField, AuthLink, AuthSubmit, Outcome, type AuthNavigation } from './frame'
import { NewPasswordFields, type NewPassword } from './MailLinkPage'
import { AUTH_NAMESPACE } from './messages'
import { failure } from './problems'

type Values = NewPassword & { current: string }

export interface ChangePasswordFormProps extends AuthNavigation {
  /**
   * Whether the user ever set a password (phase 17zz36); the session's (`useAuth().passwordSet`) by default. Without
   * one there is no current password to give: the block offers to set a first one by mail instead.
   */
  passwordSet?: boolean
  /**
   * The page asking for the password link (`PasswordResetRequest`), as a path of this frontend: "set a password" goes
   * there with the user's own address. Absent: the block mails the link itself.
   */
  setPasswordPath?: string
  /**
   * How "not set yet" looks (phase 17zz36): `block` (default) a framed row with a line under it; `row` one plain line
   * of an account list — "Password" on the left, "Not set yet · Set a password" and › on the right, no frame, no
   * line under it (QuizBuks ㉙b). Only for the user who never set a password: the form is the same either way.
   */
  layout?: 'block' | 'row'
  /** Changes it; `changePassword` of `@jabiz/client` by default. */
  change?: (currentPassword: string, newPassword: string) => Promise<void>
  /** Called once changed. */
  onChanged?: () => void
  className?: string
}

/**
 * The signed-in user changes their own password (`POST /api/auth/account/password`, phase 16m; decision D43 item 3):
 * the current one, the new one twice. A wrong current password counts towards the lock-out; the other sessions of
 * the account end, this one is kept. Goes on a page of the caller's (a security or account page).
 */
export function ChangePasswordForm({ change = changePassword, onChanged, className, ...props }: ChangePasswordFormProps) {
  const session = useOptionalAuth()
  // Not known yet (no identity): the form, as before.
  const passwordSet = props.passwordSet ?? (session?.userId ? session.passwordSet : true)
  if (!passwordSet) {
    return <SetFirstPassword {...props} email={session?.email ?? null} className={className} />
  }
  return <ChangePassword change={change} onChanged={onChanged} className={className} />
}

/**
 * No password yet (phase 17zz36, QuizBuks ㉙b): the row says so and leads to the page that mails the link to set one
 * (no current password needed), with the user's own address; or mails it here when the caller gave no such page.
 */
function SetFirstPassword({ setPasswordPath, onNavigate, hrefOf, email, className, layout = 'block' }:
  Omit<ChangePasswordFormProps, 'change' | 'onChanged'> & { email: string | null }) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mail = async () => {
    if (!email) return
    setBusy(true)
    setError(null)
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (e) {
      setError(failure(e, t('account.failed')))
    } finally {
      setBusy(false)
    }
  }
  if (layout === 'row') {
    const line = (
      <>
        <span className="flex-1 text-base">{t('password.label')}</span>
        <span className="text-primary text-sm font-bold">{t('reset.notSet')} · {t('reset.setOne')}</span>
        <ChevronRight aria-hidden className="text-muted-foreground size-4" />
      </>
    )
    const lineClass = 'flex min-h-12 w-full items-center gap-3 px-0 py-3 text-left'
    return (
      <div className={cn('flex flex-col', className)} data-testid="change-password" data-password-set="false"
        data-layout="row">
        {setPasswordPath ? (
          <AuthLink to={setPasswordPath} onNavigate={onNavigate} hrefOf={hrefOf} className={lineClass}
            data-testid="set-first-password" onClick={() => email && keepResetAddress(email)}>
            {line}
          </AuthLink>
        ) : (
          <Button variant="ghost" className={cn(lineClass, 'h-auto rounded-none hover:bg-transparent')}
            disabled={busy || !email || sent} data-testid="set-first-password" onClick={() => void mail()}>
            {line}
          </Button>
        )}
        {sent && email && (
          <Outcome ok testId="change-password-state">
            {t('reset.sentBefore')}<b className="break-all">{email}</b>{t('reset.sentAfter')}
          </Outcome>
        )}
        {error && <AuthError message={error} testId="change-password-error" />}
      </div>
    )
  }
  const row = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-muted-foreground text-sm">{t('reset.notSet')}</span>
        <span className="text-primary font-bold">{t('reset.setOne')}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-4" />
    </>
  )
  const rowClass = 'border-border flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left'
  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="change-password" data-password-set="false">
      {setPasswordPath ? (
        <AuthLink to={setPasswordPath} onNavigate={onNavigate} hrefOf={hrefOf} className={rowClass}
          data-testid="set-first-password" onClick={() => email && keepResetAddress(email)}>
          {row}
        </AuthLink>
      ) : (
        <Button variant="ghost" className={cn(rowClass, 'h-auto')} disabled={busy || !email || sent}
          data-testid="set-first-password" onClick={() => void mail()}>
          {row}
        </Button>
      )}
      <p className="text-muted-foreground text-sm">{t('reset.setOneHint')}</p>
      {sent && email && (
        <Outcome ok testId="change-password-state">
          {t('reset.sentBefore')}<b className="break-all">{email}</b>{t('reset.sentAfter')}
        </Outcome>
      )}
      {error && <AuthError message={error} testId="change-password-error" />}
    </div>
  )
}

function ChangePassword({ change, onChanged, className }:
  Required<Pick<ChangePasswordFormProps, 'change'>> & Pick<ChangePasswordFormProps, 'onChanged' | 'className'>) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [currentError, setCurrentError] = useState<string | null>(null)
  const [newError, setNewError] = useState<string | null>(null)
  const form = useForm<Values>({ defaultValues: { current: '', password: '', confirm: '' } })
  return (
    <div className={cn('flex flex-col gap-4', className)} data-testid="change-password">
      {done && (
        <Outcome ok testId="change-password-state">
          {t('password.changed')}
        </Outcome>
      )}
      {error && <AuthError message={error} testId="change-password-error" />}
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(async ({ current, password }) => {
          setDone(false)
          setError(null)
          setCurrentError(null)
          setNewError(null)
          try {
            await change(current, password)
            form.reset()
            setDone(true)
            onChanged?.()
          } catch (e) {
            // A wrong current password is PASSWORD_INCORRECT whatever field the server names; the new one's rules
            // (length) name the new password.
            const violations = e instanceof ApiError ? e.violations : []
            const wrong = violations
              .filter((v) => v.ruleCode === 'PASSWORD_INCORRECT' || v.field === 'currentPassword')
              .map((v) => v.message)
            const weak = violations
              .filter((v) => v.ruleCode !== 'PASSWORD_INCORRECT' && (v.field === 'newPassword' || v.field === 'password'))
              .map((v) => v.message)
            if (wrong.length > 0) setCurrentError(wrong.join(' '))
            if (weak.length > 0) setNewError(weak.join(' '))
            if (wrong.length === 0 && weak.length === 0) setError(failure(e, t('account.failed')))
          }
        })}
      >
        <AuthField
          icon={LockKeyhole}
          type="password"
          placeholder={t('password.current')}
          autoComplete="current-password"
          error={form.formState.errors.current?.message ?? currentError ?? undefined}
          {...form.register('current', { validate: (v) => v !== '' || t('password.currentRequired') })}
        />
        <NewPasswordFields form={form as unknown as UseFormReturn<NewPassword>} serverError={newError} />
        <AuthSubmit busy={form.formState.isSubmitting}>{t('password.submit')}</AuthSubmit>
      </form>
    </div>
  )
}
