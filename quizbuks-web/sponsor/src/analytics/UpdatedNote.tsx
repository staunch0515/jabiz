import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { zoneTime } from './api'
import './messages'

/**
 * "Updated every 10 minutes", with the job's last run in the deployment's zone, named; shown only once a template
 * has said what the zone is.
 */
export function UpdatedNote({ refreshedAt, zone }: { refreshedAt: string | null; zone: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  return (
    <p className="text-muted-foreground text-sm" data-testid="analytics-updated" data-refreshed={refreshedAt ?? ''}>
      {refreshedAt
        ? t('analytics.updated', { time: zoneTime(refreshedAt, zone, i18n.language), zone })
        : t('analytics.notYet')}
    </p>
  )
}
