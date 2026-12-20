import { getAccountDeletion, LANGUAGE_NAMES, languages, useAuth, type Language } from '@jabiz/client'
import { Skeleton, useAppearance } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Avatar } from '../avatar/Avatar'
import { MY_SPONSOR_PATH, useMySponsor } from '../mysponsor/api'
import { BECOME_SPONSOR_PATH } from '../become/paths'
import '../become/messages'
import { PROFILE_QUERY } from '../pages/ProfileForm'
import { ACCOUNT_DELETION_PATH, accountPath } from '../pages/accountPaths'
import {
  AccountBlock,
  DeleteRow,
  QuietRow,
  SettingsBand,
  SettingsPart,
  ValueRow,
} from '../pages/account/SettingsRow'
import '../pages/account/messages'
import { APP } from '../messages'
import { readMyProfile } from '../qb/api'
import { QB } from '../qb/messages'
import { SETTINGS_SECTIONS, type MeRow } from './areas'
import { TopBar } from './Header'
import { useSignOut } from './signOut'

/** The query of the account's deletion (the settings' last row, and its page). */
export const DELETION_QUERY = ['qb', 'account-deletion'] as const

/**
 * The settings (board ㉖+, v262; the requester 2026-12-13): the title, the account's block (to the profile, ㉗), then
 * the parts of `SETTINGS_SECTIONS` split by grey bands with no names; the texts small and grey. Kept from before though
 * the board does not draw them (the requester's decision 10, 2026-12-03): a Sponsor's way to their own page, becoming a
 * Sponsor and signing out, a part of their own before the texts. Last, in red, deleting the account (where the entry
 * allows it, or while a request is pending: Q71, Apple 5.1.1(v)). The drawer's "Settings" leads here.
 */
export function SettingsPage() {
  const { t, i18n } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { email } = useAuth()
  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  const { appearance } = useAppearance()
  const mySponsor = useMySponsor()
  const sponsor = mySponsor.data
  const signOut = useSignOut()
  const deletion = useQuery({ queryKey: DELETION_QUERY, queryFn: getAccountDeletion, retry: false })
  const deletable = !!deletion.data && (deletion.data.available || !!deletion.data.pending)
  const language = i18n.language as Language
  // The value at a row's right (㉖+: the language in its own name, the appearance).
  const valueOf = (row: MeRow) => row.key === 'language' ? LANGUAGE_NAMES[language] ?? language
    : row.key === 'appearance' ? t(`set.prefs.appearances.${appearance}`) : undefined
  const shown = (row: MeRow) => row.key !== 'language' || languages.length > 1
  const sections = SETTINGS_SECTIONS.filter((section) => !section.quiet)
  const quiet = SETTINGS_SECTIONS.filter((section) => section.quiet)
  return (
    <section className="flex flex-col" aria-labelledby="settings-title" data-testid="settings">
      {/* Board ⑦e (v289): the one top bar, the page's name without an icon. */}
      <TopBar id="settings-title" title={t('set.title')} />
      <AccountBlock to={accountPath('profile')} name={profile.data?.displayName || email || ''} email={email ?? undefined}
        avatar={<Avatar className="size-13 text-[22px]" />} />
      <nav aria-label={t('set.title')} data-testid="me-settings" className="flex flex-col">
        {sections.map((section) => (
          <div key={section.key} className="contents">
            <SettingsBand />
            <SettingsPart testId={`settings-part-${section.key}`}>
              {section.rows.filter(shown).map((row) => (
                <ValueRow key={row.key} to={row.path} title={t(row.title)} value={valueOf(row)}
                  hint={row.hint ? t(row.hint) : undefined} testId={`account-menu-${row.key}`} />
              ))}
            </SettingsPart>
          </div>
        ))}
        <SettingsBand />
        {/* Decision 10: a Sponsor's way to their own page (Q68), or applying (Q69, Q123a), and signing out. */}
        <SettingsPart testId="settings-part-more">
          {sponsor && <ValueRow to={MY_SPONSOR_PATH} title={t('set.rows.mySponsor')} testId="account-menu-my-sponsor" />}
          {mySponsor.isSuccess && !sponsor && (
            <ValueRow to={BECOME_SPONSOR_PATH} title={t('become.sponsor.title')} testId="account-menu-become-sponsor" />
          )}
          {/* One of the two rows comes: its place is kept while it is read, so 「退出登录」 never moves (2026-12-20). */}
          {mySponsor.isPending && (
            <div className="flex min-h-13 items-center px-4" aria-hidden data-testid="account-menu-sponsor-placeholder">
              <Skeleton className="h-4 w-32 motion-reduce:animate-none" />
            </div>
          )}
          <button type="button" onClick={signOut} data-testid="sign-out"
            className="hover:bg-accent/60 flex min-h-13 items-center px-4 text-start text-base">
            {tQb('signOut')}
          </button>
        </SettingsPart>
        {quiet.map((section) => (
          <div key={section.key} className="contents">
            <SettingsBand />
            <div data-testid={`settings-part-${section.key}`} className="-mx-4 flex flex-col pt-2 pb-1">
              {section.rows.map((row) => (
                <QuietRow key={row.key} to={row.path} title={t(row.title)}
                  testId={row.key === 'about' ? 'account-about' : `account-menu-${row.key}`} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      {deletable && <DeleteRow to={ACCOUNT_DELETION_PATH} title={t('set.rows.delete')} testId="account-menu-delete" />}
    </section>
  )
}
