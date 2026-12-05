import { getAccountDeletion } from '@jabiz/client'
import { AccountDeletion, APPEARANCES, SegmentedControl, useAppearance, type Appearance } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { AccountSection, AccountSections } from '../qb/AccountSections'
import { LanguageSelect } from '../qb/LanguageSelect'
import { QB } from '../qb/messages'
import { navigate } from '../qb/router'
import { SoundSwitch } from '../qb/SoundSettings'
import '../shell/messages'

export const ACCOUNT_PATH = '/account'

/** The id of the section of the language and the appearance (the name's menu leads to it, S1). */
export const APPEARANCE_SECTION = 'appearance'

/** Scrolls to the section of the language and the appearance and moves the focus to its heading. */
function showSection() {
  const heading = document.getElementById(APPEARANCE_SECTION)
  heading?.scrollIntoView({ block: 'start' })
  heading?.focus()
}

/** Opens the account page at the section of the language and the appearance (the name's menu, S1, board D0). */
export function openAppearance() {
  navigate(`${ACCOUNT_PATH}#${APPEARANCE_SECTION}`)
  window.requestAnimationFrame(showSection)
}

/**
 * The language and the appearance (S1: one entry of the name's menu leads here, in place of its two submenus): the
 * interface language (the mail language is asked about, never changed silently, D49) and light, dark or the device's.
 */
function AppearanceSection() {
  const { t } = useTranslation(SPONSOR)
  const { appearance, setAppearance } = useAppearance()
  const id = useId()
  useEffect(() => {
    if (window.location.hash === `#${APPEARANCE_SECTION}`) showSection()
  }, [])
  return (
    <section className="flex flex-col gap-3" aria-labelledby={APPEARANCE_SECTION} data-testid="account-appearance">
      <h2 id={APPEARANCE_SECTION} tabIndex={-1} className="text-[20px] leading-6 font-extrabold outline-none">
        {t('shell.settings.title')}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-muted-foreground w-16 text-sm">{t('shell.settings.language')}</span>
        <LanguageSelect />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span id={`${id}-appearance`} className="text-muted-foreground w-16 text-sm">{t('shell.settings.appearance')}</span>
        <SegmentedControl<Appearance> value={appearance} onChange={setAppearance} aria-labelledby={`${id}-appearance`}
          data-testid="account-appearance-choice"
          options={APPEARANCES.map((value) => ({ value, label: t(`shell.settings.appearances.${value}`) }))} />
      </div>
    </section>
  )
}

/**
 * The sponsor's own account (M-02, M-03, M-70): the address, the password, optional two-step verification (Q-7), the
 * sessions at the console, the latest sign-ins, the mail settings (Q7a), the interface language and the sound effects (Q57). The name and company are the sponsor
 * profile's (onboarding page). No provider accounts: the console offers no identity provider (Q-6).
 */
/**
 * Deleting the account (Q72; platform D62), where the sponsor entry allows it (`QB_SPONSOR_ACCOUNT_DELETION`), or while
 * a request waits: the platform's block, which lists what the sponsor should know before asking.
 */
function DeletionSection() {
  const { t } = useTranslation(SPONSOR)
  const status = useQuery({ queryKey: ['qb', 'account-deletion'], queryFn: getAccountDeletion, retry: false })
  if (!status.data || !(status.data.available || status.data.pending)) return null
  return (
    <AccountSection title={t('deletion.title')} testId="account-deletion-section">
      <p className="text-muted-foreground text-sm">{t('deletion.hint')}</p>
      <AccountDeletion />
    </AccountSection>
  )
}

export function AccountPage() {
  const { t } = useTranslation(QB)
  const { t: tSponsor } = useTranslation(SPONSOR)
  return (
    <section className="flex max-w-xl flex-col gap-8" aria-labelledby="account-title" data-testid="account">
      <h1 id="account-title" className="text-xl font-semibold">{t('account.title')}</h1>
      <AccountSections returnTo={ACCOUNT_PATH} mailHint={tSponsor('mail.hint')}
        onSignedOut={() => navigate('/login', { replace: true })} />
      <AppearanceSection />
      <AccountSection title={t('sound.title')} testId="account-sound">
        <SoundSwitch />
      </AccountSection>
      <DeletionSection />
    </section>
  )
}
