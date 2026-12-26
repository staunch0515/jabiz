import { Button, cn, Input, Label, PageState } from '@jabiz/ui'
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { EmptyState } from '../EmptyState'
import { QB } from '../qb/messages'
import { navigate, useLocation } from '../qb/router'
import { PublicationRowItem } from '../rows/PublicationRow'
import { FilterChips, RowList, RowPager, RowsLoading } from '../rows/RowList'
import { PUBLICATION_KINDS, PUBLICATION_STATUSES, PUBLISHING_LIMITS, searchPublications, type PublicationKind,
  type PublicationStatus } from './api'
import './video/messages'
import { NEW_PUBLICATION, publicationPath, PUBLICATIONS_QUERY } from './paths'
import { useDebounced } from './shared'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { PublicationQrButton, PublicationRowMenu } from './PublicationRowMenu'

const PAGE_SIZE = 20
/** A group's rows when the list shows the groups: a Sponsor has few publications that are not ended. */
const GROUP_SIZE = 50

/** The groups of the list (Q119a, S10): which states each holds, in the order they show. */
export const PUBLICATION_GROUPS = {
  live: ['LIVE', 'PAUSED', 'FUNDS_SHORT'],
  scheduled: ['PENDING_REVIEW', 'SCHEDULED'],
  draft: ['DRAFT'],
  ended: ['ENDED'],
} as const satisfies Record<string, readonly PublicationStatus[]>
export type PublicationGroup = keyof typeof PUBLICATION_GROUPS
type Chip = 'all' | PublicationGroup
const CHIPS: readonly Chip[] = ['all', 'live', 'scheduled', 'draft', 'ended']

const groupOf = (status: PublicationStatus): PublicationGroup =>
  (Object.keys(PUBLICATION_GROUPS) as PublicationGroup[])
    .find((group) => (PUBLICATION_GROUPS[group] as readonly string[]).includes(status))!

/**
 * One group of the list: its heading, a line about it, and its rows (the running ones by their end, the soonest
 * first; the others the last changed first); nothing when it has none. Past {@link GROUP_SIZE} rows, a button shows
 * the whole group page by page.
 */
function Group({ group, now, onAll, kind }: { group: Exclude<PublicationGroup, 'ended'>; now: Date; onAll: () => void
  /** Q127 (V3): only this kind's; none: every kind. */
  kind: PublicationKind | null }) {
  const { t } = useTranslation(SPONSOR)
  const rows = useQuery({
    queryKey: [...PUBLICATIONS_QUERY, 'group', group, kind],
    queryFn: () => searchPublications({ statuses: PUBLICATION_GROUPS[group], kind: kind ?? undefined, offset: 0, limit: GROUP_SIZE,
      sorts: [group === 'live' ? { field: 'endAt', asc: true } : { field: 'editedAt', asc: false }] }),
  })
  const label = t(`rows.publications.${group}`)
  const headingId = `publications-group-${group}`
  if (rows.isPending) return <RowsLoading rows={2} label={label} />
  // P28 (S10-2, ⑦d): a group that failed says so, with its own retry (as Quizzes), never a silent gap.
  if (rows.isError) {
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-2" data-testid={`publication-group-${group}`}>
        <h2 id={headingId} className="text-lg font-extrabold">{label}</h2>
        <GroupError testId={`publication-group-${group}-error`} onRetry={() => void rows.refetch()} />
      </section>
    )
  }
  if (rows.data.items.length === 0) return null
  const items = rows.data.items
  const total = rows.data.total ?? items.length
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2" data-testid={`publication-group-${group}`}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id={headingId} className="text-lg font-extrabold">{label}</h2>
        <span className="text-muted-foreground text-sm">
          {t(`rows.publications.groupNotes.${group}`, { count: total })}
        </span>
      </div>
      <RowList label={label}>
        {items.map((row) => <PublicationRowItem key={row.publicationId} publication={row} now={now}
          menu={<PublicationRowMenu row={row} />} qr={<PublicationQrButton row={row} />} />)}
      </RowList>
      {total > items.length && (
        <Button variant="outline" className="self-start" data-testid={`publication-group-${group}-all`} onClick={onAll}>
          {t('rows.publications.showAll', { count: total })}
        </Button>
      )}
    </section>
  )
}

/** P28 (⑦d): what failed to load, said in a line with 「重试」 beside it. */
function GroupError({ message, testId, onRetry }: { message?: string; testId: string; onRetry: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  return (
    <div role="alert" data-testid={testId}
      className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4">
      <span className="text-muted-foreground text-sm">{message ?? t('rows.publications.groupFailed')}</span>
      <Button variant="outline" size="sm" className="rounded-full" onClick={onRetry}>{tQb('retry')}</Button>
    </div>
  )
}

/**
 * The sponsor's publications (M-34; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md S10): one row each with its
 * quiz, how many answered and passed, what is left of its prizes or budget and its time. Unfiltered, they are grouped:
 * running (the soonest end first), scheduled and in review, drafts, with the ended ones a press away; a chip shows one
 * group as a list of pages, searched by name (`qb.sponsor.publications`).
 */
export function PublicationListPage() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const [now] = useState(() => new Date())
  const [search, setSearch] = useState('')
  const q = useDebounced(search, 300)
  // The home's "to do" leads here with the state it means (`?status=FUNDS_SHORT`, F-F3b): its group's chip, that
  // state only until another chip is chosen.
  const { search: locationSearch } = useLocation()
  const [exact, setExact] = useState<PublicationStatus | null>(() => {
    const asked = new URLSearchParams(locationSearch).get('status')
    return PUBLICATION_STATUSES.find((code) => code === asked) ?? null
  })
  const [chip, setChip] = useState<Chip>(() => (exact ? groupOf(exact) : 'all'))
  // ... and `?exposureLow=1` (F-M8): the running publications whose bought exposures are running low.
  const [exposureLow, setExposureLow] = useState(() => new URLSearchParams(locationSearch).get('exposureLow') === '1')
  const [pageIndex, setPageIndex] = useState(0)
  // Q127 (V3): 「所有种类 / 知识问答 / 调查问卷 / 曝光视频」; the chips' counts and the groups follow it.
  const [kind, setKind] = useState<PublicationKind | null>(null)
  const grouped = chip === 'all' && !q && !exposureLow && !exact

  const flat = useQuery({
    queryKey: [...PUBLICATIONS_QUERY, 'list', q, chip, exact, exposureLow, pageIndex, kind],
    queryFn: () => searchPublications({
      q,
      status: exact,
      statuses: chip === 'all' ? undefined : PUBLICATION_GROUPS[chip],
      exposureLow,
      kind: kind ?? undefined,
      offset: pageIndex * PAGE_SIZE,
      limit: PAGE_SIZE,
      sorts: [{ field: 'editedAt', asc: false }],
    }),
    placeholderData: keepPreviousData,
    enabled: !grouped,
  })
  // How many each chip holds (S10 「全部 20 · 进行中 3 …」); the ended count is also the way to them under the groups,
  // and all of them whether there is anything at all.
  const counts = useQueries({
    queries: CHIPS.map((key) => ({
      queryKey: [...PUBLICATIONS_QUERY, 'count', key, kind],
      queryFn: () => searchPublications({ statuses: key === 'all' ? undefined : PUBLICATION_GROUPS[key],
        kind: kind ?? undefined, offset: 0,
        limit: 1 }),
    })),
  })
  const countOf = (key: Chip) => counts[CHIPS.indexOf(key)].data?.total ?? null
  // P28 (S10-3, ⑦c ⑦d): a count on its way is a grey placeholder; one that failed leaves its chip without a number and
  // the page says so once, with a retry of the failed ones.
  const countFailed = counts.filter((count) => count.isError)
  const endedCount = countOf('ended') ?? 0
  const allCount = countOf('all')

  // S8e: no publication at all: the card's button starts one, so the head has no 新建发布 and there are no chips and
  // no search (as on the quizzes' page).
  const none = allCount === 0 && search === '' && !exposureLow && !exact && kind === null
  const choose = (next: Chip) => {
    setChip(next)
    setExact(null)
    setPageIndex(0)
  }
  const chips = CHIPS.map((key) => ({ key, label: t(`rows.publications.${key}`), count: countOf(key),
    pending: counts[CHIPS.indexOf(key)].isPending }))
  const rows = flat.data?.items ?? []
  // Q119w: a search's first rows replace the groups only once they come (no empty list meanwhile); until the rows
  // shown are the ones asked for, the results say they are busy.
  const showGroups = grouped || (flat.isPending && chip === 'all' && !exposureLow && !exact)
  const busy = search !== q || (!grouped && (flat.isPending || flat.isPlaceholderData))
  const label = t('publishing.list.table')

  return (
    <section className="flex flex-col gap-4" data-testid="publication-list">
      <AreaPageHeader title={t('publishing.list.title')} description={t('publishing.list.intro')}
        actions={
          // Q119p (S10): 新建发布 at the head's right; on a phone too (not a floating button). P28: no 「提交全部草稿」
          // (removed, the owner on 12-11): each draft is submitted from its own page.
          <div className="flex flex-wrap gap-2">
            {!none && (
              <Button className="h-11 px-5" data-testid="new-publication"
                onClick={() => navigate(publicationPath(NEW_PUBLICATION))}>
                <Plus aria-hidden />{t('publishing.list.new')}
              </Button>
            )}
          </div>
        } />
      {!none && <div className="flex flex-wrap items-end justify-between gap-4">
        <FilterChips chips={chips} value={chip} onChange={choose} testId="publication-filter" />
        {/* Q127 (V3): the kinds, at the right of the chips' line; the search keeps its place after them. */}
        <div className="bg-muted flex rounded-full p-1" role="radiogroup" aria-label={t('videoPub.list.kinds')}
          data-testid="publication-kind-filter">
          {([null, ...PUBLICATION_KINDS] as const).map((key) => {
            const on = key === kind
            return (
              <button key={key ?? 'all'} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
                data-testid={`publication-kind-filter-${key ?? 'all'}`}
                className={cn('focus-visible:ring-ring h-8 rounded-full px-3.5 text-sm font-bold whitespace-nowrap outline-none '
                  + 'focus-visible:ring-2', on && 'bg-background shadow-xs')}
                onKeyDown={(event) => {
                  const all = [null, ...PUBLICATION_KINDS]
                  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
                    : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
                  if (step === 0) return
                  event.preventDefault()
                  const next = all[(all.indexOf(kind) + step + all.length) % all.length]
                  setKind(next)
                  setPageIndex(0)
                  requestAnimationFrame(() => document
                    .querySelector<HTMLElement>(`[data-testid="publication-kind-filter-${next ?? 'all'}"]`)?.focus())
                }}
                onClick={() => {
                  setKind(key)
                  setPageIndex(0)
                }}>
                {key === null ? t('videoPub.list.all') : t(`videoPub.kind.names.${key}`)}
              </button>
            )
          })}
        </div>
        <form role="search" className="flex w-full flex-col gap-2 sm:max-w-xs" onSubmit={(event) => event.preventDefault()}>
          <Label htmlFor={`${id}-search`} className="sr-only">{t('publishing.list.search')}</Label>
          <Input id={`${id}-search`} type="search" value={search} maxLength={PUBLISHING_LIMITS.name} autoComplete="off"
            className="px-4" placeholder={t('publishing.list.search')} data-testid="publication-search" onChange={(event) => {
              setSearch(event.target.value)
              setPageIndex(0)
            }} />
        </form>
      </div>}
      {countFailed.length > 0 && (
        <GroupError message={t('rows.publications.countsFailed')} testId="publication-counts-error"
          onRetry={() => countFailed.forEach((count) => void count.refetch())} />
      )}
      {exposureLow && (
        <p className="flex flex-wrap items-center gap-3 text-sm" data-testid="publication-exposure-low">
          {t('rows.publications.exposureLow')}
          <Button variant="outline" size="sm" data-testid="publication-exposure-clear"
            onClick={() => { setExposureLow(false); setPageIndex(0) }}>
            {t('rows.publications.clearExposure')}
          </Button>
        </p>
      )}
      <div className="flex flex-col gap-4" aria-busy={busy} data-testid="publication-results">
        {showGroups ? (
          allCount === 0 && kind !== null
            ? <EmptyState testId="publications-no-match" title={t('publishing.list.noMatch')}
              action={{ label: t('publishing.list.clearFilters'), testId: 'publications-clear-filters', quiet: true,
                onClick: () => setKind(null) }} />
            : allCount === 0
            ? <EmptyState testId="publications-empty" title={t('publishing.list.emptyTitle')}
              description={t('publishing.list.emptyText')} action={{ label: t('publishing.list.new'),
                onClick: () => navigate(publicationPath(NEW_PUBLICATION)), testId: 'publications-empty-new' }} />
            : (
              <div className="flex flex-col gap-6" data-testid="publication-groups">
                <Group group="live" now={now} kind={kind} onAll={() => choose('live')} />
                <Group group="scheduled" now={now} kind={kind} onAll={() => choose('scheduled')} />
                <Group group="draft" now={now} kind={kind} onAll={() => choose('draft')} />
                {endedCount > 0 && (
                  <Button variant="outline" className="h-11 self-start px-5" data-testid="publication-show-ended"
                    onClick={() => choose('ended')}>
                    {t('rows.publications.showEnded', { count: endedCount })}
                  </Button>
                )}
              </div>
            )
        ) : flat.isError
          ? <PageState kind="error" description={tQb('failed')}
            action={<Button variant="outline" onClick={() => void flat.refetch()}>{tQb('retry')}</Button>} />
          : flat.isPending ? <RowsLoading label={label} />
            : rows.length === 0 ? <EmptyState testId="publications-no-match" title={t('publishing.list.noMatch')}
              action={{ label: t('publishing.list.clearFilters'), testId: 'publications-clear-filters', quiet: true,
                onClick: () => {
                  setSearch('')
                  setExposureLow(false)
                  setKind(null)
                  choose('all')
                } }} />
              : (
                <>
                  <RowList label={label} testId="publication-rows" className={flat.isPlaceholderData ? 'opacity-60' : undefined}>
                    {rows.map((row) => <PublicationRowItem key={row.publicationId} publication={row} now={now}
                      menu={<PublicationRowMenu row={row} />} qr={<PublicationQrButton row={row} />} />)}
                  </RowList>
                  <RowPager pageIndex={pageIndex} pageSize={PAGE_SIZE} total={flat.data?.total} onPage={setPageIndex} />
                </>
              )}
      </div>
    </section>
  )
}
