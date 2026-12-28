import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  EXTENSION_NAMESPACE,
  Input,
  Label,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useAuth,
  UserName,
} from '@jabiz/admin'
import { readSuspiciousExposures, readSuspiciousVideoViews } from './exposure-api'
import { EmptyState, LoadFailed, Section } from './components'
import { QUEUE } from './hooks'
import { PATH, PERMISSION } from './ids'

/**
 * The suspicious inflation of exposures (F-S13; docs/quizbuks/operations.md §7.31), one page for headquarters and the
 * operators: the Takers the daily cap refused, most refusals first, with the publications refused, the last day and
 * the exposures they counted. An operator's session reads its own Sponsors' publications only (the server's scope).
 */
export default function ExposurePage() {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const users = can(PERMISSION.usersRead)
  const rows = useQuery({ queryKey: [...QUEUE.exposure, 'suspicious'], queryFn: () => readSuspiciousExposures(100) })
  const n = (value: number) => value.toLocaleString(i18n.language)
  return (
    <div className="flex flex-col gap-6" data-testid="qb-exposure">
      <PageHeader title={t('exposure.title')} description={t('exposure.description')} className="pb-0" />
      <Section title={t('exposure.title')} testId="exposure-suspicious">
        {rows.isError
          ? <LoadFailed error={rows.error} onRetry={() => void rows.refetch()} />
          : rows.data && rows.data.length === 0
            ? <EmptyState art="search" title={t('exposure.none')} testId="exposure-none" />
            : rows.data && (
              <Table aria-label={t('exposure.title')}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('exposure.taker')}</TableHead>
                    <TableHead className="text-right">{t('exposure.hits')}</TableHead>
                    <TableHead className="text-right">{t('exposure.publications')}</TableHead>
                    <TableHead>{t('exposure.lastCappedOn')}</TableHead>
                    <TableHead className="text-right">{t('exposure.successes')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.data.map((row) => (
                    <TableRow key={row.userId} data-testid="exposure-row" data-id={row.userId}>
                      <TableCell>
                        {users
                          ? <Link to={PATH.user(row.userId)} className="underline-offset-4 hover:underline">
                            <UserName id={row.userId} /></Link>
                          : <span className="font-mono text-xs">{row.userId}</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums" data-testid="exposure-hits">{n(row.hits)}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(row.publications)}</TableCell>
                      <TableCell>{row.lastCappedOn ?? '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(row.successes)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
      </Section>
      <VideoViews users={users} />
    </div>
  )
}

/**
 * Q127 F: the Takers who watched many exposure videos on one day, the most first (`qb.admin.video-view-suspicious`):
 * the Taker, the day, the videos counted and of how many Sponsors. The reader may ask for the days of at least so many;
 * the table keeps its place while it reads again.
 */
function VideoViews({ users }: { users: boolean }) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const [text, setText] = useState('')
  const least = /^[1-9][0-9]{0,4}$/.test(text.trim()) ? Number(text.trim()) : null
  const rows = useQuery({ queryKey: [...QUEUE.exposure, 'video-views', least],
    queryFn: () => readSuspiciousVideoViews(least, 100), placeholderData: keepPreviousData })
  const n = (value: number) => value.toLocaleString(i18n.language)
  return (
    <Section title={t('videoPublication.suspicious.title')} testId="video-views-suspicious">
      <p className="text-muted-foreground text-sm">{t('videoPublication.suspicious.description')}</p>
      <div className="flex flex-col gap-1">
        <Label htmlFor="video-views-least">{t('videoPublication.suspicious.least')}</Label>
        <Input id="video-views-least" className="w-32" inputMode="numeric" maxLength={5} value={text}
          onChange={(event) => setText(event.target.value)} data-testid="video-views-least" />
      </div>
      {rows.isError
        ? <LoadFailed error={rows.error} onRetry={() => void rows.refetch()} />
        : rows.data && rows.data.length === 0
          ? <EmptyState art="search" title={t('videoPublication.suspicious.none')} testId="video-views-none" />
          : rows.data && (
            <Table aria-label={t('videoPublication.suspicious.title')}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('exposure.taker')}</TableHead>
                  <TableHead>{t('videoPublication.suspicious.day')}</TableHead>
                  <TableHead className="text-right">{t('videoPublication.suspicious.views')}</TableHead>
                  <TableHead className="text-right">{t('videoPublication.suspicious.publishers')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.data.map((row) => (
                  <TableRow key={row.rowKey} data-testid="video-views-row" data-id={row.userId}>
                    <TableCell>
                      {users
                        ? <Link to={PATH.user(row.userId)} className="underline-offset-4 hover:underline">
                          <UserName id={row.userId} /></Link>
                        : <span className="font-mono text-xs">{row.userId}</span>}
                    </TableCell>
                    <TableCell>{row.day}</TableCell>
                    <TableCell className="text-right tabular-nums" data-testid="video-views-count">{n(row.views)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(row.publishers)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
    </Section>
  )
}
