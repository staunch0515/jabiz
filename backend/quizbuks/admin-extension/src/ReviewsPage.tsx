import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import {
  DataTable,
  EXTENSION_NAMESPACE,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  UserName,
  useAuth,
  type ColumnDef,
  type Filter,
} from '@jabiz/admin'
import { readPendingPublications, readPendingSponsors, type PublicationRow, type SponsorRow } from './api'
import { readPendingSponsorsAsOperator } from './operator-api'
import { EmptyState, LoadFailed, PublisherLink } from './components'
import { money, QUEUE, useLabels, usePaged, when } from './hooks'
import { DICTIONARY, PATH, PERMISSION } from './ids'
import { readPendingSponsorPages } from './page-api'
import { readPendingFeatureApplications, type FeatureApplicationRow } from './feature-api'
import { SponsorPageQueue } from './SponsorPagesPage'
import { operatorColumn, useOperatorFilter } from './operator-filter'

/** The columns sorted on the server, by the template's `list.sorts` field (Q53a). */
const SORTS = { name: 'name', submittedAt: 'waitingSince' } as const
/** The columns sorted on the server, by the template's `list.sorts` field (Q53a). */
const SORTS_2 = { company: 'company', submittedAt: 'waitingSince' } as const

const linkClass = 'text-primary font-medium underline-offset-4 hover:underline'

/** F-S1b: what a queue shows the platform, which reads every operator's (by the one chosen) and decides none. */
interface Across { filters: Filter[]; across: boolean }

function PublicationQueue({ filters, across }: Across) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { query, table, sortable } = usePaged([...QUEUE.publications, filters],
    (offset, limit, sorts) => readPendingPublications(offset, limit, sorts, filters), true, SORTS)
  const columns = useMemo<ColumnDef<PublicationRow, unknown>[]>(() => [
    {
      id: 'name',
      header: t('reviews.name'),
      cell: ({ row }) => (
        <Link to={PATH.publication(row.original.publicationId)} className={linkClass}
          aria-label={t('reviews.openPublication', { name: row.original.name })} data-testid="queue-publication-link">
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'quiz',
      header: t('reviews.quiz'),
      cell: ({ row }) => {
        const { quizTitle, versionLabel, pendingVersionLabel } = row.original
        // Q51: a running publication asking to switch its version shows from which to which.
        return pendingVersionLabel
          ? <span data-testid="queue-publication-switch">
            {[quizTitle, t('reviews.switch', { from: versionLabel ?? '', to: pendingVersionLabel })]
              .filter(Boolean).join(' · ')}
          </span>
          : [quizTitle, versionLabel].filter(Boolean).join(' · ')
      },
    },
    { id: 'sponsor', header: t('reviews.sponsor'),
      cell: ({ row }) => <PublisherLink kind={row.original.publisherKind} id={row.original.publisherId} /> },
    ...(across ? [operatorColumn<PublicationRow>(t('pickers.operatorColumn'))] : []),
    { id: 'submittedAt', header: t('reviews.submittedAt'), cell: ({ row }) => when(row.original.waitingSince) },
    {
      id: 'budget',
      header: t('reviews.budget'),
      meta: { className: 'text-right tabular-nums' },
      cell: ({ row }) => money(row.original.budgetCap),
    },
  ], [t, across])
  if (query.isError) return <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
  return (
    <DataTable label={t('reviews.publicationsTable')} columns={sortable(columns)} {...table}
      getRowId={(row) => row.publicationId} empty={<EmptyState art="done" title={t('reviews.nonePublications')} />}
      rowProps={(row) => ({ 'data-testid': 'queue-publication', 'data-id': row.publicationId })} />
  )
}

/** Q48a: an operator reads the applications through its own template (it reads no user's profile). */
function useSponsorReader() {
  const { can } = useAuth()
  return !can(PERMISSION.usersRead) && can(PERMISSION.operatorUse) ? readPendingSponsorsAsOperator : readPendingSponsors
}

function SponsorQueue({ filters, across }: Across) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const read = useSponsorReader()
  const { query, table, sortable: sortable2 } = usePaged([...QUEUE.sponsors, filters],
    (offset, limit, sorts) => read(offset, limit, sorts, filters), true, SORTS_2)
  const columns = useMemo<ColumnDef<SponsorRow, unknown>[]>(() => [
    {
      id: 'company',
      header: t('reviews.company'),
      cell: ({ row }) => {
        const name = row.original.company ?? row.original.contactName
        return (
          <Link to={PATH.sponsor(row.original.userId)} className={linkClass}
            aria-label={t('reviews.openSponsor', { name: name ?? row.original.email ?? '' })}
            data-testid="queue-sponsor-link">
            {name ?? <UserName id={row.original.userId} />}
          </Link>
        )
      },
    },
    {
      // Q119k: an approved sponsor's change of profile waits in the same queue as the applications.
      id: 'kind',
      header: t('reviews.kind'),
      cell: ({ row }) => (row.original.change ? t('sponsor.change.queue') : t('reviews.application')),
    },
    { id: 'contactName', header: t('reviews.contactName'), cell: ({ row }) => row.original.contactName ?? '' },
    { id: 'email', header: t('reviews.email'), cell: ({ row }) => row.original.email ?? '' },
    ...(across ? [operatorColumn<SponsorRow>(t('pickers.operatorColumn'))] : []),
    { id: 'submittedAt', header: t('reviews.submittedAt'),
      cell: ({ row }) => when(row.original.waitingSince ?? row.original.submittedAt) },
  ], [t, across])
  if (query.isError) return <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
  return (
    <DataTable label={t('reviews.sponsorsTable')} columns={sortable2(columns)} {...table}
      getRowId={(row) => row.onboardingId} empty={<EmptyState art="done" title={t('reviews.noneSponsors')} />}
      rowProps={(row) => ({ 'data-testid': 'queue-sponsor', 'data-id': row.userId })} />
  )
}

/** The columns sorted on the server, by the template's `list.sorts` field (Q53a). */
const SORTS_3 = { company: 'company', appliedAt: 'appliedAt' } as const

/**
 * Q125 (board O2 「开通申请」): the Sponsors' applications for reward methods and features, the first to arrive at the
 * top; each opens on its page, where the operator decides it.
 */
function FeatureQueue({ filters }: { filters: Filter[] }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const featureLabel = useLabels(DICTIONARY.sponsorFeature)
  const { query, table, sortable } = usePaged([...QUEUE.featureApplications, filters],
    (offset, limit, sorts) => readPendingFeatureApplications(offset, limit, sorts, filters), true, SORTS_3)
  const columns = useMemo<ColumnDef<FeatureApplicationRow, unknown>[]>(() => [
    {
      id: 'company',
      header: t('featureApplications.columns.sponsor'),
      cell: ({ row }) => {
        const name = row.original.company
        return (
          <Link to={PATH.featureApplication(row.original.featureRowId)} className={linkClass}
            aria-label={t('featureApplications.open', { name: name ?? '', feature: featureLabel(row.original.feature) })}
            data-testid="queue-feature-link">
            {name ?? <UserName id={row.original.userId} />}
          </Link>
        )
      },
    },
    { id: 'approvedAt', header: t('featureApplications.columns.approvedAt'), cell: ({ row }) => when(row.original.approvedAt) },
    { id: 'feature', header: t('featureApplications.columns.feature'), cell: ({ row }) => featureLabel(row.original.feature) },
    { id: 'appliedAt', header: t('featureApplications.columns.appliedAt'), cell: ({ row }) => when(row.original.appliedAt) },
  ], [t, featureLabel])
  if (query.isError) return <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-sm">{t('featureApplications.queueHint')}</p>
      <DataTable label={t('featureApplications.table')} columns={sortable(columns)} {...table}
        getRowId={(row) => row.featureRowId}
        empty={<EmptyState art="done" title={t('featureApplications.nonePending')} />}
        rowProps={(row) => ({ 'data-testid': 'queue-feature', 'data-id': row.featureRowId })} />
    </div>
  )
}

/** How many wait in a queue, as the server counted them (a request of one row). */
function useCount(key: readonly unknown[], read: (offset: number, limit: number) => Promise<{ total?: number }>,
  enabled: boolean) {
  const count = useQuery({ queryKey: [...key, 'count'], queryFn: () => read(0, 1), enabled })
  return count.data?.total == null ? '…' : count.data.total.toLocaleString()
}

/**
 * The review queue (02-design §7.3, P-09): submitted publications and sponsor applications that wait for a decision,
 * the longest waiting first, page by page with their counts. Each opens on a page that shows everything the decision
 * is about; the decision itself is taken there. A tab is offered to those who may review its kind; the server decides
 * either way. F-S1b: the operators review; the platform reads every operator's queues, by the operator chosen, and
 * decides none.
 */
export default function ReviewsPage() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const [search, setSearch] = useSearchParams()
  const operators = useOperatorFilter('reviews-operator')
  const { filters, across } = operators
  const publications = can(PERMISSION.reviewPublication) || (across && can(PERMISSION.publicationRead))
  const sponsors = can(PERMISSION.reviewSponsor) || (across && can(PERMISSION.usersRead))
  const readSponsors = useSponsorReader()
  const publicationCount = useCount([...QUEUE.publications, filters],
    (offset, limit) => readPendingPublications(offset, limit, undefined, filters), publications)
  const sponsorCount = useCount([...QUEUE.sponsors, filters],
    (offset, limit) => readSponsors(offset, limit, undefined, filters), sponsors)
  // Q60a-3: sponsors' pages are reviewed by those who review sponsors, read through a template that needs the
  // publications' read permission as well.
  const pages = sponsors && can(PERMISSION.publicationRead)
  const pageCount = useCount([...QUEUE.sponsorPages, filters],
    (offset, limit) => readPendingSponsorPages(offset, limit, undefined, filters), pages)
  // Q125: the applications for reward methods and features are decided by the Sponsor's operator (those who review
  // Sponsors); the platform's read-across view has no such tab (the template takes no operator filter).
  const features = !across && can(PERMISSION.reviewSponsor)
  const featureCount = useCount([...QUEUE.featureApplications, filters],
    (offset, limit) => readPendingFeatureApplications(offset, limit, undefined, filters), features)
  const asked = search.get('tab')
  const tab = (asked === 'sponsors' && sponsors) || (asked === 'pages' && pages) || (asked === 'features' && features)
    ? asked
    : publications ? 'publications' : 'sponsors'
  return (
    <div className="flex flex-col gap-4" data-testid="qb-reviews">
      <PageHeader title={t('reviews.title')} description={t(across ? 'reviews.acrossDescription' : 'reviews.description')}
        className="pb-0" />
      {operators.bar}
      <Tabs value={tab} onValueChange={(value) => setSearch(value === 'publications' ? {} : { tab: value },
        { replace: true })}>
        <TabsList>
          {publications && (
            <TabsTrigger value="publications" data-testid="tab-publications">
              {t('reviews.publications', { n: publicationCount })}
            </TabsTrigger>
          )}
          {sponsors && (
            <TabsTrigger value="sponsors" data-testid="tab-sponsors">
              {t('reviews.sponsors', { n: sponsorCount })}
            </TabsTrigger>
          )}
          {pages && (
            <TabsTrigger value="pages" data-testid="tab-sponsor-pages">
              {t('sponsorPages.reviewsTab', { n: pageCount })}
            </TabsTrigger>
          )}
          {features && (
            <TabsTrigger value="features" data-testid="tab-feature-applications">
              {t('featureApplications.reviewsTab', { n: featureCount })}
            </TabsTrigger>
          )}
        </TabsList>
        {publications && <TabsContent value="publications"><PublicationQueue filters={filters} across={across} /></TabsContent>}
        {sponsors && <TabsContent value="sponsors"><SponsorQueue filters={filters} across={across} /></TabsContent>}
        {pages && <TabsContent value="pages"><SponsorPageQueue filters={filters} across={across} /></TabsContent>}
        {features && <TabsContent value="features"><FeatureQueue filters={filters} /></TabsContent>}
      </Tabs>
    </div>
  )
}
