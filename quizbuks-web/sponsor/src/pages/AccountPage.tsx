import {
  api,
  getAccountDeletion,
  getMailLanguage,
  getMailPreferences,
  LANGUAGE_NAMES,
  listIdentities,
  listPasskeys,
  listSessions,
  onMailLanguageChange,
  revokeOtherSessions,
  revokeSession,
  setMailLanguage,
  unwrap,
  useAuth,
  type Language,
  type SessionInfo,
} from '@jabiz/client'
import {
  AccountDeletion,
  Button,
  ChangePasswordForm,
  cn,
  Input,
  Label,
  LinkedIdentities,
  MailPreferences,
  MfaSettings,
  notify,
  Passkeys,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  useAppearance,
  useEntryPasskeys,
  useOidcProviders,
  type Appearance,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AccountGroup, AccountRow, RowButton, RowDialog } from '../account/AccountRows'
import { browserKey, deviceKey, deviceWhen } from '../account/devices'
import { passwordDay } from '../account/passwordChanged'
import { remindersLine } from '../account/reminders'
import '../account/s38Messages'
import { SPONSOR } from '../messages'
import { SPONSOR_QUERY, useMySponsor } from '../profile/api'
import { saveSponsorProfile } from '../qb/api'
import { LanguageSelect } from '../qb/LanguageSelect'
import { problemText } from '../qb/problems'
import { navigate } from '../qb/router'
import { SoundSwitch, useSoundToggle } from '../qb/SoundSettings'
import { formatWhen } from '../qb/when'
import { DotParts } from '../rows/DotParts'
import '../shell/messages'

export const ACCOUNT_PATH = '/account'

/** The id of the group of the language and the appearance (the name's menu leads to it, S1). */
export const APPEARANCE_SECTION = 'appearance'

/** Scrolls to the group of the language and the appearance and moves the focus to its heading. */
function showSection() {
  const heading = document.getElementById(APPEARANCE_SECTION)
  heading?.scrollIntoView({ block: 'start' })
  heading?.focus()
}

/** Opens the account page at the group of the language and the appearance (the name's menu, S1, board D0). */
export function openAppearance() {
  navigate(`${ACCOUNT_PATH}#${APPEARANCE_SECTION}`)
  window.requestAnimationFrame(showSection)
  // The name's menu gives the focus back to its button as it closes, which can come after the frame on a slow
  // device: the heading takes it again then.
  window.setTimeout(() => {
    if (document.activeElement !== document.getElementById(APPEARANCE_SECTION)) showSection()
  }, 120)
}

/** The groups in the board's order: the outline's entries and their anchors. */
const GROUPS = [
  { key: 'signIn', id: 's38-sign-in' },
  { key: 'security', id: 's38-security' },
  { key: 'devices', id: 's38-devices' },
  { key: 'mail', id: 's38-mail' },
  { key: 'look', id: APPEARANCE_SECTION },
  { key: 'deletion', id: 's38-deletion' },
] as const

type GroupKey = (typeof GROUPS)[number]['key']

const ACCOUNT_KEY = ['qb', 'account'] as const
const MFA_QUERY = [...ACCOUNT_KEY, 'mfa'] as const
const SESSIONS_QUERY = [...ACCOUNT_KEY, 'sessions'] as const
const IDENTITIES_QUERY = ['qb', 'identities'] as const
const PASSKEYS_QUERY = [...ACCOUNT_KEY, 'passkeys'] as const
const MAIL_QUERY = [...ACCOUNT_KEY, 'mail-preferences'] as const
const MAIL_LANGUAGE_QUERY = [...ACCOUNT_KEY, 'mail-language'] as const
const DELETION_QUERY = ['qb', 'account-deletion'] as const

interface MfaStatus {
  enrolled?: boolean
  pending?: boolean
  passkeys?: number
  recoveryCodesLeft?: number
}

const readMfa = () => unwrap(api.GET('/api/auth/mfa')) as Promise<MfaStatus>

/** A day as the board writes it ("11月20日", "Nov 20"), in the interface language. */
function shortDate(value: string | undefined, language: string) {
  if (!value) return ''
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? value
    : new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' }).format(time)
}

/**
 * The person's own sign-in account (Q119g, board S38): apart from the Sponsor's profile, it stays with the person.
 * An outline on the left (not on a phone) and six groups of rows (name, value, button); every change opens a dialog
 * with the platform's block (the password, the linked accounts, two-step verification, passkeys, the mail, the
 * deletion) or calls the platform's account endpoints (the sessions, the mail language). Nothing of its own.
 */
export function AccountPage() {
  const { t } = useTranslation(SPONSOR)
  const { displayName } = useAuth()
  const sponsor = useMySponsor()
  const deletion = useQuery({ queryKey: DELETION_QUERY, queryFn: getAccountDeletion, retry: false })
  const deletable = !!deletion.data && !!(deletion.data.available || deletion.data.pending)
  const groups = GROUPS.filter((group) => group.key !== 'deletion' || deletable)
  const name = sponsor.data?.contactName || displayName || ''
  const company = sponsor.data?.company?.trim()
  return (
    <section className="flex flex-col gap-6 pb-10" aria-labelledby="account-title" data-testid="account">
      <header className="flex flex-col gap-1.5">
        <h1 id="account-title" data-slot="page-title" className="font-desk-serif text-[30px] leading-9 font-bold">
          {t('s38.title')}
        </h1>
        <p className="text-muted-foreground text-sm" data-testid="account-description">
          {company ? t('s38.description', { name, company }) : t('s38.descriptionNoCompany', { name })}
        </p>
      </header>
      <div className="flex flex-col gap-4 md:grid md:grid-cols-[12.5rem_minmax(0,1fr)] md:items-start md:gap-6">
        <Outline groups={groups} />
        <div className="flex min-w-0 flex-col gap-4">
          <SignInGroup name={name} />
          <SecurityGroup />
          <DevicesGroup />
          <MailGroup />
          <LookGroup />
          {deletable && <DeletionCard pendingDue={deletion.data?.pending?.dueTime}
            coolingOffSeconds={deletion.data?.coolingOffSeconds} />}
        </div>
      </div>
    </section>
  )
}

/** The outline: the groups, the one last chosen marked; hidden on a phone, where the groups follow each other. */
function Outline({ groups }: { groups: readonly { key: GroupKey; id: string }[] }) {
  const { t } = useTranslation(SPONSOR)
  const [current, setCurrent] = useState<GroupKey>('signIn')
  return (
    <nav aria-label={t('s38.outline')} className="hidden md:sticky md:top-4 md:block" data-testid="account-outline">
      <ul className="flex flex-col gap-1">
        {groups.map((group) => (
          <li key={group.key}>
            <a href={`#${group.id}`} data-testid={`account-outline-${group.key}`}
              aria-current={current === group.key ? 'location' : undefined}
              className={cn('block rounded-lg px-3 py-2 text-sm font-semibold outline-none focus-visible:ring-2',
                'focus-visible:ring-ring hover:bg-accent/60',
                current === group.key && 'bg-accent text-accent-foreground')}
              onClick={(event) => {
                event.preventDefault()
                setCurrent(group.key)
                const heading = document.getElementById(group.id)
                heading?.scrollIntoView({ block: 'start' })
                heading?.focus()
              }}>
              {t(`s38.groups.${group.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** A group's id by its key. */
const idOf = (key: GroupKey) => GROUPS.find((group) => group.key === key)!.id

function SignInGroup({ name }: { name: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { email, emailVerified, passwordSet, passwordChangedAt } = useAuth()
  const sponsor = useMySponsor()
  return (
    <AccountGroup id={idOf('signIn')} title={t('s38.groups.signIn')} testId="account-sign-in">
      <AccountRow testId="account-name" name={t('s38.name.label')} value={name} loading={sponsor.isPending}
        action={sponsor.data?.reviewStatus === 'APPROVED' ? <NameDialog name={name} /> : undefined} />
      {/* No change of the address: the platform has none for oneself (Q119g, not built as drawn). */}
      <AccountRow testId="account-email" name={t('s38.email.label')}
        value={email ? `${email} · ${emailVerified ? t('s38.email.verified') : t('s38.email.unverified')}` : ''} />
      {/* S38 ①: the day it was last set (platform D97); one set before that was kept says only that it is set. */}
      <AccountRow testId="account-password" name={t('s38.password.label')}
        value={!passwordSet ? t('s38.password.unset') : passwordChangedAt
          ? t('s38.password.changed', { date: passwordDay(passwordChangedAt, i18n.language) }) : t('s38.password.set')}
        action={<RowDialog testId="account-password-change" label={t('s38.password.change')}
          title={t('s38.password.change')}><ChangePasswordForm /></RowDialog>} />
      <IdentitiesRow />
    </AccountGroup>
  )
}

/** The name the Sponsor goes by (their profile's, `QB_SPONSOR_PROFILE_SAVE`; no review). */
function NameDialog({ name }: { name: string }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const sponsor = useMySponsor()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(name)
  const save = useMutation({
    mutationFn: () => {
      const s = sponsor.data!
      return saveSponsorProfile({ displayName: value.trim(), company: s.company, intro: s.intro, avatar: s.avatar,
        baseRevision: s.revision })
    },
    onSuccess: async () => {
      notify.success(t('s38.name.saved'))
      setOpen(false)
      await queryClient.invalidateQueries({ queryKey: SPONSOR_QUERY })
    },
  })
  return (
    <RowDialog testId="account-name-change" label={t('s38.change')} title={t('s38.name.dialog')}
      description={t('s38.name.hint')} open={open} onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setValue(name)
          save.reset()
        }
      }}>
      <form className="flex flex-col gap-3" noValidate onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}>
        <Label htmlFor={`${id}-name`}>{t('s38.name.label')}</Label>
        <Input id={`${id}-name`} value={value} maxLength={100} autoComplete="name" required
          aria-invalid={save.isError || undefined} data-testid="account-name-input"
          onChange={(event) => setValue(event.target.value)} />
        {save.isError && <p className="text-destructive text-sm" role="alert">{problemText(save.error)}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t('s38.cancel')}</Button>
          <Button type="submit" className="bg-foreground text-background hover:bg-foreground/90"
            disabled={save.isPending || value.trim() === '' || !sponsor.data} data-testid="account-name-save">
            {t('s38.save')}
          </Button>
        </div>
      </form>
    </RowDialog>
  )
}

/** The provider accounts (shown where the entry offers a provider or some are linked already). */
function IdentitiesRow() {
  const { t } = useTranslation(SPONSOR)
  const providers = useOidcProviders()
  const queryClient = useQueryClient()
  const identities = useQuery({ queryKey: IDENTITIES_QUERY, queryFn: listIdentities })
  const linked = identities.data ?? []
  if (providers.length === 0 && linked.length === 0) return null
  // A provider's own name ("Google", "Apple"), never its lower-case id.
  const labelOf = (provider?: string) => {
    const label = providers.find((p) => p.id === provider)?.label ?? linked.find((i) => i.provider === provider)?.label
      ?? provider ?? ''
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
  // Every provider the entry offers, linked or not, then any linked one it no longer offers; each once.
  const shown = [...new Set([...providers.map((p) => p.id), ...linked.map((i) => i.provider)])]
    .filter((p, i, all): p is string => !!p && all.indexOf(p) === i)
  const value = shown.length === 0 ? t('s38.identities.none') : shown.map((provider) =>
    linked.some((i) => i.provider === provider)
      ? t('s38.identities.linked', { provider: labelOf(provider) })
      : t('s38.identities.notLinked', { provider: labelOf(provider) })).join(' · ')
  return (
    <AccountRow testId="account-identities" name={t('s38.identities.label')} value={value}
      loading={identities.isPending}
      action={<RowDialog testId="account-identities-manage" label={t('s38.manage')} title={t('s38.identities.label')}
        onOpenChange={(open) => {
          if (!open) void queryClient.invalidateQueries({ queryKey: IDENTITIES_QUERY })
        }}>
        <LinkedIdentities returnTo={ACCOUNT_PATH} providers={providers} />
      </RowDialog>} />
  )
}

function SecurityGroup() {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const offersPasskeys = useEntryPasskeys()
  const mfa = useQuery({ queryKey: MFA_QUERY, queryFn: readMfa })
  const passkeys = useQuery({ queryKey: PASSKEYS_QUERY, queryFn: listPasskeys, enabled: offersPasskeys })
  const refresh = (open: boolean) => {
    if (!open) void queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
  }
  const mfaValue = !mfa.data ? '' : mfa.data.enrolled
    ? t('s38.mfa.on', { count: mfa.data.recoveryCodesLeft ?? 0 })
    : mfa.data.pending ? t('s38.mfa.pending') : t('s38.mfa.off')
  const list = passkeys.data ?? []
  const passkeyValue = list.length === 0 ? t('s38.passkeys.none') : t('s38.passkeys.some', {
    count: list.length,
    names: list.map((p) => t('s38.passkeys.item', { name: p.name || t('s38.passkeys.unnamed'),
      date: shortDate(p.createdAt, i18n.language) })).join('、'),
  })
  return (
    <AccountGroup id={idOf('security')} title={t('s38.groups.security')} testId="account-security">
      {/* S38 at 390: the line wraps between its parts only ("恢复码还剩 8 个" never leaves "个" alone). */}
      <AccountRow testId="account-mfa" name={t('s38.mfa.label')} value={<DotParts line={mfaValue} />}
        loading={mfa.isPending}
        action={<RowDialog testId="account-mfa-manage" label={t('s38.manage')} title={t('s38.mfa.label')}
          onOpenChange={refresh}><MfaSettings /></RowDialog>} />
      {/* Q97: only where this front end's entry takes passkeys (platform decision D71). */}
      {offersPasskeys && (
        <AccountRow testId="account-passkeys" name={t('s38.passkeys.label')} value={passkeyValue}
          loading={passkeys.isPending}
          action={<RowDialog testId="account-passkeys-add" label={t('s38.passkeys.add')} title={t('s38.passkeys.label')}
            onOpenChange={refresh}><Passkeys offered /></RowDialog>} />
      )}
    </AccountGroup>
  )
}

/** The live sessions at this entry: this one first, each other with "sign out", then "sign out all the others". */
function DevicesGroup() {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const sessions = useQuery({ queryKey: SESSIONS_QUERY, queryFn: listSessions })
  const refresh = () => queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY })
  const revoke = useMutation({
    mutationFn: (id: string) => revokeSession(id),
    onSuccess: async () => {
      notify.success(t('s38.devices.revoked'))
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const revokeOthers = useMutation({
    mutationFn: revokeOtherSessions,
    onSuccess: async (answer) => {
      notify.success(t('s38.devices.othersRevoked', { count: answer.revoked ?? 0 }))
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const all = [...(sessions.data?.sessions ?? [])].sort((a, b) => Number(!!b.current) - Number(!!a.current))
  const others = all.filter((s) => !s.current)
  const line = (session: SessionInfo) => [t(browserKey(session.device)),
    session.current ? t('s38.devices.now')
      : session.lastUsedAt ? deviceWhen(session.lastUsedAt, new Date(), i18n.language, t) : ''].filter(Boolean)
    .join(' · ')
  return (
    <AccountGroup id={idOf('devices')} title={t('s38.groups.devices')} testId="account-devices">
      {sessions.isPending && <AccountRow name={<Skeleton className="h-3.5 w-20" />} loading />}
      {sessions.isError && <AccountRow name={t('s38.failed')} />}
      {all.map((session) => (
        <AccountRow key={session.id} testId={session.current ? 'account-device-current' : 'account-device'}
          name={t(deviceKey(session.device, !!session.current))} value={line(session)}
          action={session.current ? undefined : (
            <RowButton testId="account-device-sign-out" busy={revoke.isPending && revoke.variables === session.id}
              disabled={revoke.isPending} onClick={() => revoke.mutate(session.id!)}>
              {t('s38.devices.signOut')}
            </RowButton>
          )} />
      ))}
      {sessions.isSuccess && (
        <div className="flex justify-end px-5 py-3">
          {others.length > 0
            ? <RowButton testId="account-devices-sign-out-others" disabled={revokeOthers.isPending}
              busy={revokeOthers.isPending} onClick={() => revokeOthers.mutate()}>
              {t('s38.devices.signOutOthers')}
            </RowButton>
            : <span className="text-muted-foreground w-full text-sm" data-testid="account-devices-none">
              {t('s38.devices.none')}</span>}
        </div>
      )}
    </AccountGroup>
  )
}

/** The mail: what is always sent, the reminders that can be turned off (the platform's block), the mail's language. */
function MailGroup() {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const preferences = useQuery({ queryKey: MAIL_QUERY, queryFn: getMailPreferences })
  const language = useQuery({ queryKey: MAIL_LANGUAGE_QUERY, queryFn: getMailLanguage })
  // The language changed elsewhere on the page (the notice that follows a change of the page language).
  useEffect(() => onMailLanguageChange(() => {
    void queryClient.invalidateQueries({ queryKey: MAIL_LANGUAGE_QUERY })
  }), [queryClient])
  const reminders = remindersLine(preferences.data ?? [], t)
  return (
    <AccountGroup id={idOf('mail')} title={t('s38.groups.mail')} testId="account-mail">
      <AccountRow testId="account-mail-always" name={t('s38.mail.always.label')} value={t('s38.mail.always.value')} />
      <AccountRow testId="account-mail-reminders" name={t('s38.mail.reminders.label')} value={reminders}
        loading={preferences.isPending}
        action={(preferences.data ?? []).length > 0 ? (
          <RowDialog testId="account-mail-reminders-change" label={t('s38.change')}
            title={t('s38.mail.reminders.label')} onOpenChange={(open) => {
              if (!open) void queryClient.invalidateQueries({ queryKey: MAIL_QUERY })
            }}>
            <MailPreferences />
          </RowDialog>
        ) : undefined} />
      <AccountRow testId="account-mail-language" name={t('s38.mail.language.label')}
        value={language.data?.effective ? LANGUAGE_NAMES[language.data.effective as Language]
          ?? language.data.effective : ''}
        loading={language.isPending}
        action={language.data ? <MailLanguageDialog current={language.data.effective}
          languages={language.data.languages ?? []} /> : undefined} />
    </AccountGroup>
  )
}

function MailLanguageDialog({ current, languages }: { current?: string; languages: readonly string[] }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const set = useMutation({
    mutationFn: (locale: Language) => setMailLanguage(locale),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MAIL_LANGUAGE_QUERY }),
    onError: (error) => notify.error(problemText(error)),
  })
  return (
    <RowDialog testId="account-mail-language-change" label={t('s38.change')} title={t('s38.mail.language.dialog')}>
      <Select value={current} onValueChange={(value) => set.mutate(value as Language)}>
        <SelectTrigger aria-label={t('s38.mail.language.label')} data-testid="account-mail-language-select">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {languages.map((lang) => (
            <SelectItem key={lang} value={lang} lang={lang}>{LANGUAGE_NAMES[lang as Language] ?? lang}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </RowDialog>
  )
}

/** The order the board names the appearances in. */
const APPEARANCE_ORDER: readonly Appearance[] = ['system', 'light', 'dark']

/**
 * The page language (the mail language is asked about, never changed silently, D49), the appearance and the sounds.
 * The name's menu leads here (S1).
 */
function LookGroup() {
  const { t, i18n } = useTranslation(SPONSOR)
  const { appearance, setAppearance } = useAppearance()
  const sound = useSoundToggle()
  const id = useId()
  const [choosingLanguage, setChoosingLanguage] = useState(false)
  useEffect(() => {
    if (window.location.hash === `#${APPEARANCE_SECTION}`) showSection()
  }, [])
  // Once chosen, the dialog closes: the question whether the mail follows (D49) must not sit behind it.
  useEffect(() => {
    const close = () => setChoosingLanguage(false)
    i18n.on('languageChanged', close)
    return () => i18n.off('languageChanged', close)
  }, [i18n])
  const language = LANGUAGE_NAMES[i18n.language as Language] ?? i18n.language
  const appearances: ReactNode = APPEARANCE_ORDER.map((value, index) => (
    <span key={value}>
      {index > 0 && ' · '}
      <span className={value === appearance ? 'font-semibold' : 'text-muted-foreground'}
        aria-current={value === appearance ? 'true' : undefined}>{t(`s38.appearances.${value}`)}</span>
    </span>
  ))
  return (
    <AccountGroup id={APPEARANCE_SECTION} title={t('s38.groups.look')} testId="account-appearance">
      <AccountRow testId="account-page-language" name={t('s38.look.language.label')}
        value={t('s38.look.language.value', { language })}
        action={<RowDialog testId="account-page-language-change" label={t('s38.change')}
          title={t('s38.look.language.label')} open={choosingLanguage} onOpenChange={setChoosingLanguage}>
          <LanguageSelect className="w-full" />
        </RowDialog>} />
      <AccountRow testId="account-look" name={t('s38.look.appearance.label')} value={appearances}
        action={<RowDialog testId="account-look-change" label={t('s38.change')} title={t('s38.look.appearance.label')}>
          <div className="flex flex-col gap-2">
            <span id={`${id}-appearance`} className="sr-only">{t('s38.look.appearance.label')}</span>
            <SegmentedControl<Appearance> value={appearance} onChange={setAppearance}
              aria-labelledby={`${id}-appearance`} data-testid="account-appearance-choice"
              options={APPEARANCE_ORDER.map((value) => ({ value, label: t(`s38.appearances.${value}`) }))} />
          </div>
        </RowDialog>} />
      <AccountRow testId="account-sound" name={t('s38.look.sound.label')}
        value={sound.on ? t('s38.look.sound.on') : t('s38.look.sound.off')}
        action={<RowDialog testId="account-sound-change" label={t('s38.change')} title={t('s38.look.sound.label')}>
          <SoundSwitch />
        </RowDialog>} />
    </AccountGroup>
  )
}

/**
 * Deleting the account (Q72; platform D62), where the Sponsor entry allows it (`QB_SPONSOR_ACCOUNT_DELETION`) or while
 * a request waits: the card, and the platform's block in a dialog (it lists what to know before asking).
 */
function DeletionCard({ pendingDue, coolingOffSeconds }: { pendingDue?: string; coolingOffSeconds?: number }) {
  const { t } = useTranslation(SPONSOR)
  // The entry's waiting period, as the server sets it (platform D88): 30 days for Sponsors.
  const days = coolingOffSeconds && coolingOffSeconds > 0 && coolingOffSeconds % 86400 === 0
    ? coolingOffSeconds / 86400 : undefined
  const queryClient = useQueryClient()
  return (
    <section aria-labelledby={idOf('deletion')} data-testid="account-deletion-section"
      className="bg-card border-warning/40 flex scroll-mt-20 flex-wrap items-center gap-4 rounded-xl border px-5 py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id={idOf('deletion')} tabIndex={-1} className="font-desk-serif text-[18px] leading-6 font-bold outline-none">
          {t('s38.deletion.title')}
        </h2>
        <p className="text-muted-foreground text-[13px]" data-testid="account-deletion-hint">
          {pendingDue ? t('s38.deletion.pending', { date: formatWhen(pendingDue) })
            : days ? t('s38.deletion.hintDays', { count: days }) : t('s38.deletion.hint')}
        </p>
      </div>
      <RowDialog testId="account-deletion-request" label={pendingDue ? t('s38.deletion.open') : t('s38.deletion.request')}
        // Board S38: the warm border and the warning ink (#e7c9b0, #8a3b00) as the theme's warning colour.
        title={t('s38.deletion.title')} triggerClassName="border-warning/40 text-warning hover:text-warning"
        onOpenChange={(open) => {
          if (!open) void queryClient.invalidateQueries({ queryKey: DELETION_QUERY })
        }}>
        <AccountDeletion />
      </RowDialog>
    </section>
  )
}
