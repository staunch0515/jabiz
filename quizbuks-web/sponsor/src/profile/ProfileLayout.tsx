import { UserPlus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { mainAction } from '../shell/mainAction'
import type { ProfileSection } from './paths'
import { TransferMenu, TransferTools } from './TransferMenu'

/** The staff page's main button takes the sponsor to the field that names a new staff member (Q39). */
function focusStaffId() {
  const field = document.querySelector<HTMLInputElement>('[data-testid="staff-id"]')
  field?.scrollIntoView({ block: 'center' })
  field?.focus()
}

/** The message key of a section (the hyphen is no key character). */
export const sectionKey = (section: ProfileSection) => section === 'mail-server' ? 'mailServer' : section

/**
 * The sponsor hub's frame (Q79; Q119a: the pages under the Sponsor's name, its sections the tabs and views under the
 * title): the section's name, the line about it, the tabs and views, and the section's page.
 */
export function ProfileLayout({ section, children }: { section: ProfileSection; children: ReactNode }) {
  const { t } = useTranslation(SPONSOR)
  const frame = (
    <div className="flex flex-col gap-4" data-testid="profile" data-section={section}>
      <AreaPageHeader title={t(`profile.nav.${sectionKey(section)}`)}
        description={t(`profile.navHint.${sectionKey(section)}`)}
        primaryAction={section === 'staff' ? mainAction({ label: t('publishing.staff.addTitle'), icon: UserPlus,
          testId: 'staff-add-open', onClick: focusStaffId }) : undefined}
        actions={section === 'overview' ? <TransferMenu /> : undefined} />
      <div className="flex min-w-0 flex-col gap-6" data-testid="profile-content">{children}</div>
    </div>
  )
  // F-F3d: the overview's head has "Import and export" (the profile package, the sponsor package).
  return section === 'overview' ? <TransferTools>{frame}</TransferTools> : frame
}

/**
 * A section's two columns (D-Q79-5): the form (or list) on the left, an aside with the explanation and a preview
 * on the right from `lg` up; below it the aside follows the form.
 */
export function ProfileColumns({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      {aside && <aside className="flex flex-col gap-4 lg:sticky lg:top-4" data-testid="profile-aside">{aside}</aside>}
    </div>
  )
}
