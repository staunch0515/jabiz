import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import {
  Badge,
  Button,
  DataTable,
  EXTENSION_NAMESPACE,
  Input,
  Label,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  UserName,
  useAuth,
  type ColumnDef,
} from '@jabiz/admin'
import { EmptyState, LoadFailed, PublisherLink, StatusBadge } from './components'
import { StatusFilter } from './finance-components'
import { useLabels, usePaged, videoLength, when } from './hooks'
import { PUBLICATION_KINDS, VIDEO_KIND } from './api'
import { operatorColumn, useOperatorFilter } from './operator-filter'
import { RegionExceptionAction } from './RegionExceptionAction'
import { useMoreFilters } from './moreFilters'
import { DICTIONARY, PATH, PERMISSION } from './ids'
import { publicationFilterOf, readPublications, type PublicationListRow } from './overview-api'

/** The columns sorted on the server, by the template's `list.sorts` field (Q53a). */
const SORTS = { name: 'name', status: 'status', period: 'startAt', editedAt: 'editedAt' } as const

const linkClass = 'text-primary font-medium underline-offset-4 hover:underline'
const right = { className: 'text-right tabular-nums' }

/** What a publication's page goes back to when it was opened from this list. */
export interface BackTo {
  path: string
  label: 'publications.backToList' | 'publications.backToQuiz'
}

/**
 * Every publication in every state (Q17), the last edited first: unlike the review queue, a publication stays here
 * once it was decided. Searched by name and narrowed by state, sponsor or quiz (the address carries the filter: a
 * quiz's and a user's pages link here). Each opens on the publication's page, and its attempts on the attempt list.
 */
export default function PublicationsPage() {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const quizzes = can(PERMISSION.quizRead)
  const statusLabel = useLabels(DICTIONARY.publicationStatus)
  const [search, setSearch] = useSearchParams()
  const filter = publicationFilterOf(search)
  const [text, setText] = useState(filter.q ?? '')
  // The box follows the address (back and forward, the menu's link without a search).
  const [shownQ, setShownQ] = useState(filter.q)
  if (shownQ !== filter.q) {
    setShownQ(filter.q)
    setText(filter.q ?? '')
  }
  const set = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(search)
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearch(next, { replace: true })
  }
  const more = useMoreFilters([
    { kind: 'time', name: 'startAt', label: t('publications.startAt') },
    { kind: 'time', name: 'submittedAt', label: t('publications.submittedAt') },
  ], 'publications-filters')
  const operators = useOperatorFilter()
  const filters = [...more.filters, ...operators.filters]
  const { query, table, sortable } = usePaged(['qb-ext', 'publications', filter, filters],
    (offset, limit, sorts) => readPublications(filter, offset, limit, sorts, filters), true, SORTS)
  const here = `${PATH.publications}${search.size > 0 ? `?${search}` : ''}`

  const columns = useMemo<ColumnDef<PublicationListRow, unknown>[]>(() => [
    {
      id: 'name',
      header: t('publications.name'),
      cell: ({ row }) => (
        <Link to={PATH.publication(row.original.publicationId)} className={linkClass} data-testid="publication-link"
          state={{ backTo: { path: here, label: 'publications.backToList' } satisfies BackTo }}
          aria-label={t('publications.open', { name: row.original.name })}>
          {row.original.name}
        </Link>
      ),
    },
    // Q127: a quiz, a survey or an exposure video.
    { id: 'kind', header: t('videoPublication.kind'),
      cell: ({ row }) => <span data-testid="publication-kind">{t(`videoPublication.kinds.${row.original.kind}`)}</span> },
    {
      id: 'quiz',
      header: t('videoPublication.content'),
      cell: ({ row }) => {
        // Q127: an exposure video has no quiz: its length and the Takers it plans to reach.
        if (row.original.kind === VIDEO_KIND) {
          return (
            <span data-testid="publication-video">
              {t('videoPublication.queueLine', { length: videoLength(row.original.videoDurationSec),
                planned: (row.original.viewsPlanned ?? 0).toLocaleString(i18n.language) })}
            </span>
          )
        }
        const label = [row.original.quizTitle, row.original.versionLabel].filter(Boolean).join(' · ')
        return quizzes && row.original.quizId
          ? <Link to={PATH.quiz(row.original.quizId)} className={linkClass}>{label}</Link>
          : label
      },
    },
    ...(operators.across ? [operatorColumn<PublicationListRow>(t('pickers.operatorColumn'))] : []),
    {
      id: 'sponsor',
      header: t('publications.sponsor'),
      cell: ({ row }) => (
        <PublisherLink kind={row.original.publisherKind} id={row.original.publisherId}
          label={row.original.sponsorCompany} testId="publication-sponsor" />
      ),
    },
    {
      id: 'status',
      header: t('publications.status'),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge code={row.original.status} label={statusLabel(row.original.status)} />
          {row.original.status === 'DRAFT' && row.original.rejectReason && (
            <Badge variant="warning" data-testid="publication-sent-back">{t('publications.sentBack')}</Badge>
          )}
        </span>
      ),
    },
    // F-F11b: a mainland China exception for this publication, or the note that one is in force.
    ...(can(PERMISSION.regionWrite) ? [{
      id: 'region',
      header: t('region.title'),
      cell: ({ row }: { row: { original: PublicationListRow } }) => (
        <RegionExceptionAction kind="PUBLICATION" id={row.original.publicationId} name={row.original.name} />),
    } satisfies ColumnDef<PublicationListRow, unknown>] : []),
    {
      id: 'period',
      header: t('publications.period'),
      // Q127: a video that gave no end date says so; the end the server keeps for it is no date of its own.
      cell: ({ row }) => (
        <span data-testid="publication-period">
          {row.original.startAt || row.original.endAt
            ? t('publications.periodValue', { start: when(row.original.startAt),
              end: row.original.openEnded ? t('videoPublication.noEnd') : when(row.original.endAt) })
            : ''}
        </span>
      ),
    },
    // Q127: an exposure video is watched, not answered: the Takers who watched of those planned, and nothing to
    // complete, pass or win.
    { id: 'starts', header: t('publications.participants'), meta: right,
      cell: ({ row }) => (row.original.kind === VIDEO_KIND
        ? <span data-testid="publication-viewers">{t('videoPublication.viewers', {
          views: (row.original.views ?? 0).toLocaleString(i18n.language),
          planned: (row.original.viewsPlanned ?? 0).toLocaleString(i18n.language) })}</span>
        : String(row.original.starts)) },
    { id: 'completions', header: t('publications.completed'), meta: right,
      cell: ({ row }) => (row.original.kind === VIDEO_KIND ? '' : String(row.original.completions)) },
    { id: 'passes', header: t('publications.passed'), meta: right,
      cell: ({ row }) => (row.original.kind === VIDEO_KIND ? '' : String(row.original.passes)) },
    { id: 'winners', header: t('publications.winners'), meta: right,
      cell: ({ row }) => (row.original.kind === VIDEO_KIND ? '' : String(row.original.winners)) },
    {
      id: 'attempts',
      header: t('publications.attempts'),
      cell: ({ row }) => (row.original.starts === 0 ? '' : (
        <Link to={PATH.attemptsOf({ publication: row.original.publicationId })} className={linkClass}
          data-testid="publication-attempts" aria-label={t('publications.attemptsOf', { name: row.original.name })}>
          {t('publications.attempts')}
        </Link>
      )),
    },
    { id: 'editedAt', header: t('publications.editedAt'), cell: ({ row }) => when(row.original.editedAt) },
  ], [t, i18n.language, statusLabel, quizzes, here, operators.across, can])

  return (
    <div className="flex flex-col gap-4" data-testid="qb-publications">
      <PageHeader title={t('publications.title')} description={t('publications.description')} className="pb-0" />
      <div className="flex flex-wrap items-end gap-4">
        <form role="search" className="flex max-w-md items-center gap-2" onSubmit={(event) => {
          event.preventDefault()
          set({ q: text.trim() || null })
        }}>
          <Input type="search" value={text} onChange={(event) => setText(event.target.value)}
            placeholder={t('publications.search')} aria-label={t('publications.search')} maxLength={100}
            data-testid="publications-search" />
          <Button type="submit" variant="outline">
            <Search aria-hidden />
            {t('publications.searchButton')}
          </Button>
        </form>
        <StatusFilter dictionary={DICTIONARY.publicationStatus} value={filter.status} testId="publications-status"
          onChange={(value) => set({ status: value })} />
        {/* Q127: only quizzes, surveys or exposure videos. */}
        <div className="flex flex-col gap-1">
          <Label htmlFor="publications-kind">{t('videoPublication.kind')}</Label>
          <Select value={filter.kind ?? 'ALL'} onValueChange={(next) => set({ kind: next === 'ALL' ? null : next })}>
            <SelectTrigger id="publications-kind" className="w-48" data-testid="publications-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t('videoPublication.allKinds')}</SelectItem>
              {PUBLICATION_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>{t(`videoPublication.kinds.${kind}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {filter.sponsorId && (
          <span className="text-sm" data-testid="publications-sponsor">
            {t('publications.ofSponsor')} <UserName id={filter.sponsorId} />
          </span>
        )}
        {filter.quizId && quizzes && (
          <span className="text-sm" data-testid="publications-quiz">
            {t('publications.ofQuiz')}{' '}
            <Link to={PATH.quiz(filter.quizId)} className={linkClass}>{t('publications.openQuiz')}</Link>
          </span>
        )}
        {(filter.q || filter.status || filter.sponsorId || filter.quizId || filter.kind) && (
          <Button variant="ghost" size="sm" data-testid="publications-all" onClick={() => {
            setText('')
            set({ q: null, status: null, sponsor: null, quiz: null, kind: null })
          }}>
            {t('publications.all')}
          </Button>
        )}
      </div>
      {operators.bar}
      {more.bar}
      {query.isError
        ? <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
        : (
          <DataTable label={t('publications.table')} columns={sortable(columns)} {...table}
            getRowId={(row) => row.publicationId} empty={<EmptyState art="search" title={t('publications.none')} />}
            rowProps={(row) => ({ 'data-testid': 'publication-row', 'data-id': row.publicationId,
              'data-status': row.status })} />
        )}
    </div>
  )
}
