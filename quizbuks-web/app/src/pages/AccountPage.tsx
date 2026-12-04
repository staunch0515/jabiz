import { CertificatesPart } from '../certificates/CertificatesPart'
import { AreaHeader } from '../frame/AreaHeader'
import { MePage } from '../frame/MePage'
import '../frame/messages'
import { Redirect } from '../qb/router'
import { StaffAccount } from '../staff/StaffAccount'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { BlocksPart } from './account/BlocksPart'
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
 * and security (㉙, a page per row under it), notifications (㉚), blocks and topics (㉛), the app's settings (㉜),
 * deleting the account (㉖b ㉖c), the certificates and the staff counter. The settings that lead here are
 * `frame/SettingsPage.tsx`; "Me" itself is `frame/MePage.tsx`.
 */
export function AccountPage({ path }: { path: string }) {
  if (path === ACCOUNT_DELETION_PATH) return <DeletionPart />
  const row = securityRowOf(path)
  if (row) return <SecurityRowPage row={row} />
  const part = partOf(path)
  if (part === undefined) return <Redirect to={ACCOUNT_PATH} />
  if (part === null) return <MePage />
  switch (part) {
    case 'profile': return <ProfilePart />
    case 'security': return <SecurityPart />
    case 'mail': return <MailPart />
    case 'blocks': return <BlocksPart />
    case 'preferences': return <PreferencesPart />
    case 'certificates': return <OldPart part={part} title="account.titles.certificates"><CertificatesPart /></OldPart>
    case 'id': return <OldPart part={part} title="account.titles.id"><div className="flex flex-col gap-8"><StaffAccount /></div></OldPart>
  }
}

/** A part not drawn by Q121f's boards: as before, under the area's header. */
function OldPart({ part, title, children }: { part: AccountPart; title: string; children: React.ReactNode }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-col gap-6" aria-labelledby="account-part-title" data-testid={`account-${part}-page`}>
      <AreaHeader area="me" id="account-part-title" title={t(title)} />
      {children}
    </section>
  )
}
