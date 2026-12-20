import { CertificateDetailPage } from '../certificates/CertificateDetailPage'
import { CertificatesPart } from '../certificates/CertificatesPart'
import { Store, type LucideIcon } from 'lucide-react'
import '../frame/messages'
import { TopBar } from '../frame/Header'
import { TitleLead } from '../frame/PageLead'
import { Redirect } from '../qb/router'
import { StaffAccount } from '../staff/StaffAccount'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { ProfilePage } from '../profile/ProfilePage'
import { BlocksPart } from './account/BlocksPart'
import { AppearancePart, LanguagePart } from './account/ChoiceParts'
import { DeletionPart } from './account/DeletionPart'
import { MailPart } from './account/MailPart'
import { PreferencesPart } from './account/PreferencesPart'
import { ProfilePart } from './account/ProfilePart'
import { SecurityPart } from './account/SecurityPart'
import { rememberLinked, SecurityRowPage } from './account/SecurityRowPage'
import {
  ACCOUNT_BLOCKS_PATH,
  ACCOUNT_DELETION_PATH,
  ACCOUNT_DETAILS_PATH,
  ACCOUNT_PARTS,
  ACCOUNT_PATH,
  ACCOUNT_SECURITY_PATH,
  accountPath,
  isAccountPath,
  securityRowOf,
  type AccountPart,
} from './accountPaths'

// The addresses live in `accountPaths.ts` (no imports, so that `frame/areas.ts` can read them too); the pages that
// were used to take them from here still can.
export {
  ACCOUNT_BLOCKS_PATH,
  ACCOUNT_DELETION_PATH,
  ACCOUNT_DETAILS_PATH,
  ACCOUNT_PARTS,
  ACCOUNT_PATH,
  ACCOUNT_SECURITY_PATH,
  accountPath,
  isAccountPath,
  rememberLinked,
  type AccountPart,
}

/** The part a path names; null for the menu, undefined for a part there is not. */
function partOf(path: string): AccountPart | null | undefined {
  if (path === ACCOUNT_PATH) return null
  const part = path.slice(ACCOUNT_PATH.length + 1)
  return (ACCOUNT_PARTS as readonly string[]).includes(part) ? (part as AccountPart) : undefined
}

/**
 * "Me" and the parts of the account under it (U-70, U-71; Q56, F-F4; the boards of Q121f): the profile (㉗), sign-in
 * and security (㉙, a page per row under it), notifications (㉚), blocks and topics (㉛), the app's settings (㉜), the
 * language (㉖+b) and the appearance, deleting the account (㉖b ㉖c), the certificates and the staff counter. The
 * settings that lead here are `frame/SettingsPage.tsx`; the profile itself (T1, ⑮) is `profile/ProfilePage.tsx`.
 */
export function AccountPage({ path }: { path: string }) {
  if (path === ACCOUNT_DELETION_PATH) return <DeletionPart />
  if (path.startsWith(`${ACCOUNT_PATH}/certificates/`)) {
    return <CertificateDetailPage certificateId={decodeURIComponent(path.slice(`${ACCOUNT_PATH}/certificates/`.length))} />
  }
  const row = securityRowOf(path)
  if (row) return <SecurityRowPage row={row} />
  const part = partOf(path)
  if (part === undefined) return <Redirect to={ACCOUNT_PATH} />
  if (part === null) return <ProfilePage />
  switch (part) {
    case 'profile': return <ProfilePart />
    case 'security': return <SecurityPart />
    case 'mail': return <MailPart />
    case 'blocks': return <BlocksPart />
    case 'preferences': return <PreferencesPart />
    case 'language': return <LanguagePart />
    case 'appearance': return <AppearancePart />
    case 'certificates': return <AchievementsPart />
    case 'id': return (
      <LeadPart part={part} icon={Store} title="set.rows.id"><div className="flex flex-col gap-4"><StaffAccount /></div></LeadPart>
    )
  }
}

/** 「成就」 (⑲): a page of the drawer, so the one top bar (board ⑦e, v289), its name in the middle, nothing at the right. */
function AchievementsPart() {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-certificates-page">
      <TopBar id="account-part-title" title={t('frame.drawer.items.achievements')} />
      <CertificatesPart />
    </section>
  )
}

/**
 * A part whose first row is its title (Q122e2, as ㊼ "交付记录"): no frame's row with ←, the taker's pages having no way
 * back but the gesture. Named as the row that leads here (页名同菜单名): "成就" (⑲) with the drawer's medal, "店员柜台"
 * (㉝) with the board's storefront.
 */
function LeadPart({ part, icon, title, children }: { part: AccountPart; icon: LucideIcon; title: string;
  children: React.ReactNode }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-col gap-6" aria-labelledby="account-part-title" data-testid={`account-${part}-page`}>
      <TitleLead icon={icon} id="account-part-title" title={t(title)} />
      {children}
    </section>
  )
}
