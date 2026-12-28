import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import {
  Button,
  Checkbox,
  ConfirmDialog,
  DataTable,
  EXTENSION_NAMESPACE,
  notify,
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
import {
  approveRequest, readPendingPublications, readPendingSponsors, readVideoPublicationFee, VIDEO_KIND, type PublicationRow, type SponsorRow,
} from './api'
import { readPendingSponsorsAsOperator } from './operator-api'
import { EmptyState, LoadFailed, PublisherLink } from './components'
import { money, QUEUE, usePaged, videoLength, when } from './hooks'
import { PATH, PERMISSION } from './ids'
import { readPendingSponsorPages } from './page-api'
import { readPendingFeatureApplications } from './feature-api'
import { FeatureReview } from './FeatureApplicationPage'
import { SponsorPageQueue } from './SponsorPagesPage'
import { operatorColumn, useOperatorFilter } from './operator-filter'

/** The columns sorted on the server, by the template's `list.sorts` field (Q53a). */
const SORTS = { name: 'name', submittedAt: 'waitingSince' } as const
/** The columns sorted on the server, by the template's `list.sorts` field (Q53a). */
const SORTS_2 = { company: 'company', submittedAt: 'waitingSince' } as const

const linkClass = 'text-primary font-medium underline-offset-4 hover:underline'

/** F-S1b: what a queue shows the platform, which reads every operator's (by the one chosen) and decides none. */
interface Across { filters: Filter[]; across: boolean }

/** Q127 rule 7: an exposure video waiting for its first review can be ticked (a switch of version is a quiz's). */
const tickable = (row: PublicationRow) => row.kind === VIDEO_KIND && !!row.approvalRequestId && !row.pendingRequestId

/** After an approval the queue is read again this often, at most this many times, until the approved have left it. */
const SETTLE_EVERY_MS = 1500
const SETTLE_READS = 10

/** What is ticked in the queue, for the cells of its first column. */
interface Ticking {
  ticked: string[]
  busy: boolean
  /** Just approved, not yet out of the queue: shown ticked, not to be ticked again. */
  settled: string[]
  /** The rows of this page that can be ticked. */
  offered: string[]
  set: (next: string[] | ((all: string[]) => string[])) => void
}
const TickingContext = createContext<Ticking>({ ticked: [], busy: false, settled: [], offered: [], set: () => undefined })

/**
 * The budget cell of an exposure video: the exposure fee set aside at its submission, with tax, to those who read
 * amounts (`qb.admin.finance.read`); a dash to the others, and while it is read or when there is none.
 */
function VideoBudget({ publicationId }: { publicationId: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const finance = can(PERMISSION.financeRead)
  const fee = useQuery({ queryKey: ['qb-ext', 'video-publication-fee', publicationId],
    queryFn: () => readVideoPublicationFee(publicationId), enabled: finance })
  const frozen = finance ? fee.data?.frozen : null
  return (
    <span data-testid="queue-publication-fee" title={frozen != null ? t('videoPublication.feeTotal') : undefined}>
      {frozen != null ? money(frozen) : t('videoPublication.noAmount')}
    </span>
  )
}

function TickAll() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { ticked, busy, offered, set } = useContext(TickingContext)
  return (
    <Checkbox aria-label={t('videoPublication.selectAll')} data-testid="queue-tick-all"
      disabled={offered.length === 0 || busy}
      checked={offered.length > 0 && offered.every((id) => ticked.includes(id))}
      onCheckedChange={(checked) => set(checked === true ? offered : [])} />
  )
}

function Tick({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { ticked, busy, settled, set } = useContext(TickingContext)
  const approved = settled.includes(id)
  return (
    <Checkbox aria-label={t('videoPublication.select', { name })} data-testid="queue-tick" disabled={busy || approved}
      data-approved={approved} checked={approved || ticked.includes(id)}
      onCheckedChange={(checked) => set((all) => (checked === true
        ? [...all.filter((other) => other !== id), id] : all.filter((other) => other !== id)))} />
  )
}

function PublicationQueue({ filters, across }: Across) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const { query, table, sortable } = usePaged([...QUEUE.publications, filters],
    (offset, limit, sorts) => readPendingPublications(offset, limit, sorts, filters), true, SORTS)
  // Q127 rule 7: those who decide tick exposure videos and approve them at once; the platform, reading every
  // operator's queue, decides none.
  const decides = can(PERMISSION.reviewPublication) && !across
  const [ticked, setTicked] = useState<string[]>([])
  const [approving, setApproving] = useState(false)
  // The publications just approved: a publication follows its approval a moment later (an event), so the queue is
  // read again, a bounded number of times, until they have left it; meanwhile they cannot be ticked again.
  const [settling, setSettling] = useState<{ ids: string[]; reads: number }>({ ids: [], reads: 0 })
  const shown = table.data
  const waiting = shown.some((row) => settling.ids.includes(row.publicationId))
  useEffect(() => {
    if (!waiting || settling.reads >= SETTLE_READS) return undefined
    const timer = setTimeout(() => {
      setSettling((now) => ({ ...now, reads: now.reads + 1 }))
      void queryClient.invalidateQueries({ queryKey: QUEUE.publications })
    }, SETTLE_EVERY_MS)
    return () => clearTimeout(timer)
  }, [waiting, settling.reads, queryClient])
  const open = (row: PublicationRow) => tickable(row) && !settling.ids.includes(row.publicationId)
  // Only what is on the page now is approved: a row that left the queue is not.
  const chosen = shown.filter((row) => open(row) && ticked.includes(row.publicationId))
  const offered = shown.filter(open)
  const approve = async () => {
    setApproving(true)
    const done: string[] = []
    let failed = 0
    // One request after another: each is the platform's own decision, and one refused leaves the others as they are.
    for (const row of chosen) {
      try {
        await approveRequest(row.approvalRequestId!)
        done.push(row.publicationId)
      } catch {
        failed += 1
      }
    }
    setApproving(false)
    setTicked([])
    setSettling({ ids: done, reads: 0 })
    if (failed > 0) notify.error(t('videoPublication.approvedSome', { done: done.length, failed }))
    else notify.success(t('videoPublication.approved', { done: done.length }))
    await queryClient.invalidateQueries({ queryKey: QUEUE.publications })
  }
  const offeredIds = offered.map((row) => row.publicationId).join(',')
  const settledIds = settling.ids.join(',')
  const ticking = useMemo<Ticking>(() => ({
    ticked,
    busy: approving,
    settled: settledIds === '' ? [] : settledIds.split(','),
    offered: offeredIds === '' ? [] : offeredIds.split(','),
    set: setTicked,
  }), [ticked, approving, offeredIds, settledIds])
  const columns = useMemo<ColumnDef<PublicationRow, unknown>[]>(() => [
    // The cells read what is ticked themselves, so that ticking draws no row again.
    ...(decides ? [{
      id: 'tick',
      header: () => <TickAll />,
      meta: { className: 'w-10' },
      cell: ({ row }: { row: { original: PublicationRow } }) => (tickable(row.original)
        ? <Tick id={row.original.publicationId} name={row.original.name} /> : null),
    } satisfies ColumnDef<PublicationRow, unknown>] : []),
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
    // Q127: a quiz, a survey or an exposure video.
    { id: 'kind', header: t('videoPublication.kind'),
      cell: ({ row }) => <span data-testid="queue-publication-kind">{t(`videoPublication.kinds.${row.original.kind}`)}</span> },
    {
      id: 'quiz',
      // Right for the three kinds: a quiz's or survey's title and version, a video's length and viewers.
      header: t('videoPublication.content'),
      cell: ({ row }) => {
        const { quizTitle, versionLabel, pendingVersionLabel } = row.original
        // Q127: an exposure video has no quiz: its length and the Takers it plans to reach.
        if (row.original.kind === VIDEO_KIND) {
          return (
            <span data-testid="queue-publication-video">
              {t('videoPublication.queueLine', { length: videoLength(row.original.videoDurationSec),
                planned: (row.original.viewsPlanned ?? 0).toLocaleString(i18n.language) })}
            </span>
          )
        }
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
      cell: ({ row }) => <PublisherLink kind={row.original.publisherKind} id={row.original.publisherId}
        label={row.original.sponsorCompany} testId="queue-publication-sponsor" /> },
    ...(across ? [operatorColumn<PublicationRow>(t('pickers.operatorColumn'))] : []),
    { id: 'submittedAt', header: t('reviews.submittedAt'), cell: ({ row }) => when(row.original.waitingSince) },
    {
      id: 'budget',
      header: t('reviews.budget'),
      meta: { className: 'text-right tabular-nums' },
      // Q127: a video has no budget of rewards: what its exposure fee sets aside (finance), or a dash; never blank.
      cell: ({ row }) => (row.original.kind === VIDEO_KIND
        ? <VideoBudget publicationId={row.original.publicationId} /> : money(row.original.budgetCap)),
    },
  ], [t, i18n.language, across, decides])
  if (query.isError) return <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
  return (
    <div className="flex flex-col gap-3">
      {/* Always there for those who decide, so that ticking moves nothing. */}
      {decides && (
        <div className="flex flex-wrap items-center gap-3" data-testid="queue-approve-bar">
          <ConfirmDialog
            title={t('videoPublication.approveConfirmTitle', { n: chosen.length })}
            description={t('videoPublication.approveConfirm')}
            confirmLabel={t('videoPublication.approve')}
            onConfirm={approve}
            trigger={(
              <Button variant="outline" className="tabular-nums" disabled={chosen.length === 0 || approving}
                data-testid="queue-approve-selected">
                {approving ? t('videoPublication.approving')
                  : t('videoPublication.approveSelected', { n: chosen.length })}
              </Button>
            )}
          />
          <span className="text-muted-foreground text-sm">{t('videoPublication.approveHint')}</span>
        </div>
      )}
      <TickingContext.Provider value={ticking}>
        <DataTable label={t('reviews.publicationsTable')} columns={sortable(columns)} {...table}
          getRowId={(row) => row.publicationId} empty={<EmptyState art="done" title={t('reviews.nonePublications')} />}
          rowProps={(row) => ({ 'data-testid': 'queue-publication', 'data-id': row.publicationId,
            'data-kind': row.kind })} />
      </TickingContext.Provider>
    </div>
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
  // Q125 (board O2): the applications for reward methods and features are decided by the Sponsor's operator (those
  // who review Sponsors); the platform reads them across operators, as it reads the applications to join.
  const features = across ? can(PERMISSION.usersRead) : can(PERMISSION.reviewSponsor)
  const featureCount = useCount([...QUEUE.featureApplications, across, filters],
    (offset, limit) => readPendingFeatureApplications(offset, limit, undefined, filters, across), features)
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
        {features && <TabsContent value="features"><FeatureReview filters={filters} across={across} /></TabsContent>}
      </Tabs>
    </div>
  )
}
