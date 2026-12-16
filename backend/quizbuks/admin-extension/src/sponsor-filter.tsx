import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EXTENSION_NAMESPACE, Label, useAuth, type Filter } from '@jabiz/admin'
import { PERMISSION } from './ids'
import { SponsorPicker } from './pickers'

/**
 * The filter by sponsor of a list (the owner 2026-12-16): the sponsor found by company, contact, address or user id,
 * since there may be millions, rather than a user id typed into a box. Its filter is on the list's `sponsorId`. A
 * session that may not read the sponsors (`qb.admin.users.read`, an operator's) keeps the box: `fallback` says so.
 */
export function useSponsorFilter(testId: string) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const choosable = can(PERMISSION.usersRead)
  const [sponsorId, setSponsorId] = useState<string | null>(null)
  const filters: Filter[] = choosable && sponsorId ? [{ field: 'sponsorId', op: 'eq', value: sponsorId }] : []
  const id = `${testId}-input`
  const bar = choosable ? (
    <div className="flex w-72 flex-col gap-1">
      <Label htmlFor={id}>{t('fee.sponsor')}</Label>
      <SponsorPicker id={id} value={sponsorId} clearable approvedOnly={false} placeholder={t('pickers.allSponsors')}
        data-testid={testId} onChange={setSponsorId} />
    </div>
  ) : null
  return { filters, bar, fallback: !choosable }
}
