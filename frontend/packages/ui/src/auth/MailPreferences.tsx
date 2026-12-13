import {
  getMailPreferences,
  LANGUAGE_NAMES,
  setMailPreference,
  type Language,
  type MailLanguage,
  type MailPreference,
} from '@jabiz/client'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Spinner } from '../components/spinner'
import { Button } from '../components/ui/button'
import { Label } from '../components/ui/label'
import { Switch } from '../components/ui/switch'
import { cn } from '../lib/utils'
import { AuthError, Outcome } from './frame'
import { AUTH_NAMESPACE } from './messages'
import { failure } from './problems'

export interface MailPreferencesProps {
  /** Lists the notifications; `getMailPreferences` of `@jabiz/client` by default. Pass a stable function. */
  load?: () => Promise<MailPreference[]>
  /** Turns one on or off; `setMailPreference` by default. */
  save?: (template: string, subscribed: boolean) => Promise<void>
  /** @deprecated Not read since decision D99: mail goes in the interface language, which the language switch sets. */
  loadLanguage?: () => Promise<MailLanguage>
  /** @deprecated Not called since decision D99 (see `loadLanguage`). */
  saveLanguage?: (locale: Language | null) => Promise<void>
  className?: string
}

/**
 * The signed-in user's mail settings (docs/design/18-numbering-approvals-tasks.md section 5.6; phase 16s, decisions
 * D49 and D99): a switch for each notification of this frontend's sign-in entry, by its display name, and the
 * notifications of other entries the user turned off, so that they can turn them on again. Mail about the account
 * itself (verification, password reset) is always sent and not listed. Every change is saved at once. The language of
 * the mail is the interface's (decision D99): the block says so and offers no choice of its own. Goes on a page of the
 * caller's (a security or account page).
 */
export function MailPreferences({
  load = getMailPreferences,
  save = setMailPreference,
  className,
}: MailPreferencesProps) {
  const { t, i18n: current } = useTranslation(AUTH_NAMESPACE)
  const listId = useId()
  const [templates, setTemplates] = useState<MailPreference[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // Read again when this changes (trying again after a failure).
  const [attempt, setAttempt] = useState(0)

  // Listed again when the interface language changes: the names are in it.
  useEffect(() => {
    let cancelled = false
    load().then(
      (list) => {
        if (cancelled) return
        setTemplates(list)
        setError(null)
        setFailed(false)
      },
      (e: unknown) => {
        if (cancelled) return
        setError(failure(e, t('mailPreferences.failed')))
        setFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [load, t, current.language, attempt])

  const toggle = async (preference: MailPreference, subscribed: boolean) => {
    const template = preference.template!
    setBusy(template)
    setDone(null)
    setError(null)
    try {
      await save(template, subscribed)
      setTemplates((list) => list?.map((p) => (p.template === template ? { ...p, subscribed } : p)) ?? list)
      const name = preference.displayName ?? template
      setDone(subscribed ? t('mailPreferences.on', { name }) : t('mailPreferences.off', { name }))
    } catch (e) {
      setError(failure(e, t('mailPreferences.failed')))
    } finally {
      setBusy(null)
    }
  }

  const loaded = templates !== null
  const own = templates?.filter((p) => !p.otherEntry) ?? []
  const others = templates?.filter((p) => p.otherEntry) ?? []
  const shown = LANGUAGE_NAMES[current.language as Language] ?? current.language
  const list = (items: MailPreference[], label: string, testId: string) => (
    <ul className="divide-border flex flex-col divide-y rounded-md border" aria-label={label} data-testid={testId}>
      {items.map((preference) => {
        const id = `${listId}-${preference.template}`
        return (
          <li key={preference.template} className="flex items-center justify-between gap-4 p-3"
            data-testid="mail-preference">
            <Label htmlFor={id} className="font-normal">
              {preference.displayName ?? preference.template}
            </Label>
            <Switch id={id} checked={preference.subscribed ?? true} disabled={busy !== null}
              onCheckedChange={(on) => void toggle(preference, on)} data-testid={`mail-preference-${preference.template}`} />
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className={cn('flex flex-col gap-4', className)} data-testid="mail-preferences">
      <p className="text-muted-foreground text-sm">{t('mailPreferences.hint')}</p>
      {done && (
        <Outcome ok testId="mail-preferences-state">
          {done}
        </Outcome>
      )}
      {error && <AuthError message={error} testId="mail-preferences-error" />}
      {failed && (
        <Button variant="outline" className="self-start" data-testid="mail-preferences-retry"
          onClick={() => {
            setError(null)
            setFailed(false)
            setAttempt((a) => a + 1)
          }}>
          {t('mailPreferences.retry')}
        </Button>
      )}
      {!loaded && !error && <Spinner />}
      <p className="text-muted-foreground text-sm" data-testid="mail-language-follows">
        {t('mailPreferences.languageFollows', { language: shown })}
      </p>
      {loaded && own.length > 0 && list(own, t('mailPreferences.list'), 'mail-preferences-own')}
      {loaded && own.length === 0 && (
        <p className="text-muted-foreground text-sm" data-testid="mail-preferences-none">
          {t('mailPreferences.none')}
        </p>
      )}
      {loaded && others.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="mail-preferences-others">
          <h3 className="text-sm font-medium">{t('mailPreferences.othersTitle')}</h3>
          <p className="text-muted-foreground text-sm">{t('mailPreferences.othersHint')}</p>
          {list(others, t('mailPreferences.othersTitle'), 'mail-preferences-other-list')}
        </div>
      )}
    </div>
  )
}
