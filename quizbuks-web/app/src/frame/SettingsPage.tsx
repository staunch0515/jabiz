import { getAccountDeletion, useAuth } from '@jabiz/client'
import { Button } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MY_SPONSOR_PATH, useMySponsor } from '../mysponsor/api'
import { BECOME_SPONSOR_PATH } from '../become/paths'
import '../become/messages'
import { ACCOUNT_DELETION_PATH } from '../pages/accountPaths'
import { GroupTitle, LinkRow } from '../pages/account/SettingsRow'
import '../pages/account/messages'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { SETTINGS_GROUPS } from './areas'
import { SettingsIcon } from './icons'
import { TitleLead } from './PageLead'
import { useSignOut } from './signOut'

/** The query of the account's deletion (the settings' last row, and its page). */
export const DELETION_QUERY = ['qb', 'account-deletion'] as const

/**
 * The settings (board ㉖, v203; Q121f): the first row says it with the address under it, then the rows in three named
 * groups (`SETTINGS_GROUPS` in `frame/areas.ts`), whole rows with the arrow. Kept from before though the board does
 * not draw them (the requester's decision 10, 2026-12-03): a Sponsor's way to their own page, becoming a Sponsor and
 * signing out, after the groups. Last, in red, deleting the account (where the entry allows it, or while a request is
 * pending: Q71, Apple 5.1.1(v)). The drawer's "Settings" leads here.
 */
export function SettingsPage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { email } = useAuth()
  const mySponsor = useMySponsor()
  const sponsor = mySponsor.data
  const signOut = useSignOut()
  const deletion = useQuery({ queryKey: DELETION_QUERY, queryFn: getAccountDeletion, retry: false })
  const deletable = !!deletion.data && (deletion.data.available || !!deletion.data.pending)
  return (
    <section className="flex flex-col" aria-labelledby="settings-title" data-testid="settings">
      <TitleLead icon={SettingsIcon} id="settings-title" title={t('set.title')}
        note={email ? <span className="truncate" data-testid="account-who">{email}</span> : undefined} />
      <nav aria-label={t('set.title')} data-testid="me-settings" className="flex flex-col">
        {SETTINGS_GROUPS.map((group) => (
          <div key={group.key} role="group" aria-labelledby={`settings-group-${group.key}`}
            data-testid={`settings-group-${group.key}`}>
            <GroupTitle id={`settings-group-${group.key}`}>{t(`set.groups.${group.key}`)}</GroupTitle>
            {group.rows.map((row) => (
              <LinkRow key={row.key} to={row.path} title={t(row.title)} hint={row.hint ? t(row.hint) : undefined}
                testId={row.key === 'about' ? 'account-about' : `account-menu-${row.key}`} />
            ))}
          </div>
        ))}
      </nav>
      {/* Decision 10: a Taker who is a Sponsor too has the way to their own page here as well (Q68). */}
      {sponsor && (
        <div className="border-border mt-3 border-t pt-1">
          <LinkRow to={MY_SPONSOR_PATH} title={t('set.rows.mySponsor')} testId="account-menu-my-sponsor" />
        </div>
      )}
      {/* Decision 10 (Q69): a Taker who is no Sponsor may apply; Q123a (Q4, a move) applying is on ㉕, here its row. */}
      {mySponsor.isSuccess && !sponsor && (
        <div className="border-border mt-3 border-t pt-1">
          <LinkRow to={BECOME_SPONSOR_PATH} title={t('become.sponsor.title')} testId="account-menu-become-sponsor" />
        </div>
      )}
      <Button variant="outline" className="border-qb-outline mt-4 self-start rounded-full" onClick={signOut}
        data-testid="sign-out">
        <LogOut aria-hidden />
        {tQb('signOut')}
      </Button>
      {deletable && (
        <div className="mt-3">
          <LinkRow to={ACCOUNT_DELETION_PATH} title={t('set.rows.delete')} danger testId="account-menu-delete" />
        </div>
      )}
    </section>
  )
}
