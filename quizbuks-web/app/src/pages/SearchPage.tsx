import { i18n } from '@jabiz/client'
import { Button, PageState, PageTabs } from '@jabiz/ui'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Clock, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SEARCH_PATH } from '../frame/areas'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { TopHead } from '../frame/Header'
import { LoadMore } from '../frame/LoadMore'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { shownLanguages } from '../qb/api'
import { readFeed, searchSponsors } from '../qb/play'
import { problemText } from '../qb/problems'
import { useMainlandChina } from '../qb/region'
import { Link, navigate, useLocation } from '../qb/router'
import { useSoundSetting } from '../qb/SoundSettings'
import { activeFilterCount, FEED_PAGE, FeedFiltersButton, feedFilters, FiltersSheet, NO_FILTERS, searchOf, searchPath, useFeedControls,
  type FeedFilters, type MethodChoice } from './FeedPage'
import { SearchResultRow, SearchRowsPlaceholder, SearchSponsorRow } from './SearchResultRow'
import '../frame/messages'
import { forgetSearch, forgetSearches, recentSearches, rememberSearch } from './recentSearches'

/**
 * The search's box (Q63; Q122a, board ⑫): white, a 2 px outline of the primary colour, the magnifier first (a picture:
 * Enter searches), the words in 16 px, and while there are words a round black ✕ that empties the box and keeps the
 * focus in it (the results stay until the next search). In the search page's head, and in the right column of a wide
 * screen (Q113 §9.2: the same box).
 */
export function SearchForm({ initial = '', autoFocus = false, testId = 'feed-search' }: {
  initial?: string
  autoFocus?: boolean
  /** The field's test id; the form's and the ✕'s are the same followed by `-form` and `-erase`. */
  testId?: string
}) {
  const { t } = useTranslation(APP)
  const [text, setText] = useState(initial)
  const field = useRef<HTMLInputElement>(null)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    navigate(searchPath(text.trim(), SEARCH_PATH))
  }
  return (
    <form role="search" onSubmit={submit} data-testid={`${testId}-form`}
      className="bg-background border-primary text-muted-foreground flex h-[42px] w-full items-center gap-2 rounded-full border-2 pr-2 pl-3">
      <Search aria-hidden className="size-[18px] shrink-0" />
      <input ref={field} type="search" enterKeyHint="search" value={text} maxLength={100} placeholder={t('frame.search.title')}
        aria-label={t('feed.search')} autoFocus={autoFocus} data-testid={testId}
        className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
        onChange={(event) => setText(event.target.value)} />
      {text && (
        <button type="button" aria-label={t('frame.search.clear')} data-testid={`${testId}-erase`}
          className="bg-foreground text-background flex size-[26px] shrink-0 items-center justify-center rounded-full"
          onClick={() => { setText(''); field.current?.focus() }}>
          <X aria-hidden className="size-4" />
        </button>
      )}
    </form>
  )
}

/** The search's two tabs (Q122a, board ⑫); the quizzes unless the address says `tab=sponsors`. */
export type SearchTab = 'quizzes' | 'sponsors'

export function searchTabOf(search: string): SearchTab {
  return new URLSearchParams(search).get('tab') === 'sponsors' ? 'sponsors' : 'quizzes'
}

export function searchTabPath(q: string, tab: SearchTab): string {
  const path = searchPath(q, SEARCH_PATH)
  return tab === 'sponsors' ? `${path}&tab=sponsors` : path
}

/** How many Sponsors a page of the tab "Sponsors" asks for. */
const SPONSOR_PAGE = 20

/**
 * The search's page (Q113 §9.2, the bottom menu's second entry; Q122a, board ⑫): a first-level head whose title is the
 * box, the filters at its right. Searched: two tabs, the quizzes and the Sponsors, each with how many there are, and
 * the rows of the tab chosen. Before a search (Q114 C10): the hint, the recent searches of this device and the Sponsors
 * whose quizzes the taker can answer now. The home's own `/?q=` stays as it was, for the links that have it.
 */
export function SearchPage({ country }: { name: string; country: string | null }) {
  const { t } = useTranslation(APP)
  const location = useLocation().search
  const q = searchOf(location)
  // Q114 C10: a search made is kept on this device for the page before the next one.
  useEffect(() => {
    if (q) rememberSearch(q)
  }, [q])
  return (
    <section className="flex flex-col" aria-labelledby="search-title" data-testid="search">
      {/* The key: a new search (from the right column, the history) starts the box again with its words. */}
      <TopHead title={t('frame.search.title')} id="search-title" bleed actions={q ? <FeedFiltersButton /> : undefined}
        field={<SearchForm key={q} initial={q} autoFocus={!q} />} />
      {q ? (
        <>
          <SearchResults q={q} tab={searchTabOf(location)} country={country} />
          <SearchFiltersSheet />
        </>
      ) : (
        <>
          <p className="text-muted-foreground pt-4 pb-2 text-[15px] leading-5" data-testid="search-hint">{t('frame.search.hint')}</p>
          <RecentSearches />
          <SponsorsNow country={country} />
        </>
      )}
    </section>
  )
}

/**
 * The filters the quizzes are searched with: the home's own choices (the head's filter button opens their panel), so
 * that a filter chosen on either page narrows both, and clearing them here clears them there too.
 */
function useSearchFilters(): { method: MethodChoice; filters: FeedFilters; active: number; clear: () => void
  showAnswered: () => void } {
  const { method, chooseMethod, filters, setFilters } = useFeedControls()
  return {
    method,
    filters,
    showAnswered: () => setFilters((current) => ({ ...current, includeAnswered: true })),
    active: activeFilterCount(filters) + (method === 'ALL' ? 0 : 1),
    clear: () => {
      setFilters(NO_FILTERS)
      chooseMethod('ALL')
    },
  }
}

/** The filters' panel of the search's page (the home draws its own while it is shown). */
function SearchFiltersSheet() {
  const { method, chooseMethod, filters, setFilters, open, setOpen } = useFeedControls()
  return <FiltersSheet open={open} onOpenChange={setOpen} value={filters} onApply={setFilters} method={method}
    onMethod={chooseMethod} />
}

/** The results of a search: both tabs' first pages are read at once, for their numbers and the empty state. */
function SearchResults({ q, tab, country }: { q: string; tab: SearchTab; country: string | null }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [at] = useState(() => new Date().toISOString())
  const settings = useSoundSetting()
  const languages = shownLanguages(settings.data, i18n.language)
  const region = useMainlandChina()
  const mainlandChina = region.mainlandChina
  const ready = !settings.isPending && !region.pending
  const { method, filters, active, clear, showAnswered } = useSearchFilters()
  const filterList = feedFilters(filters)
  const quizzes = useInfiniteQuery({
    queryKey: ['qb', 'search', 'quizzes', at, country, q, filters.sort, filters.includeAnswered, method, filterList,
      languages, mainlandChina],
    queryFn: ({ pageParam }) => readFeed({ at, country, q, sort: filters.sort, method: method === 'ALL' ? null : method,
      includeAnswered: filters.includeAnswered, languages, mainlandChina, filters: filterList, offset: pageParam,
      limit: FEED_PAGE, count: pageParam === 0 }),
    enabled: ready,
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < FEED_PAGE ? undefined : last.offset + FEED_PAGE),
  })
  const sponsors = useInfiniteQuery({
    queryKey: ['qb', 'search', 'sponsors', at, q, mainlandChina],
    queryFn: ({ pageParam }) => searchSponsors({ at, q, mainlandChina, offset: pageParam, limit: SPONSOR_PAGE,
      count: pageParam === 0 }),
    enabled: !region.pending,
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < SPONSOR_PAGE ? undefined : last.offset + SPONSOR_PAGE),
  })
  const quizRows = useMemo(() => quizzes.data?.pages.flatMap((page) => page.items) ?? [], [quizzes.data])
  const sponsorRows = useMemo(() => sponsors.data?.pages.flatMap((page) => page.items) ?? [], [sponsors.data])
  const quizTotal = quizzes.data?.pages[0]?.total
  const sponsorTotal = sponsors.data?.pages[0]?.total
  const current = tab === 'quizzes' ? quizzes : sponsors
  const currentRows = tab === 'quizzes' ? quizRows : sponsorRows
  // ⑦c: both none, one sentence for both (and the filters' clearing); one none, a sentence for that kind alone.
  const noneAtAll = quizTotal === 0 && sponsorTotal === 0
  return (
    <>
      <PageTabs label={t('frame.search.tabsLabel')} current={tab} indicator="label" fill
        className="border-border -mx-4 border-b"
        tabs={(['quizzes', 'sponsors'] as const).map((key) => ({ key, path: searchTabPath(q, key),
          label: t(`frame.search.tabs.${key}`), badge: key === 'quizzes' ? quizTotal : sponsorTotal }))}
        renderLink={(item, props) => <FrameLink to={item.path} {...props} data-testid={`search-tab-${item.key}`} />} />
      <div data-testid="search-results" data-tab={tab}>
        {current.isPending ? (
          tab === 'quizzes' ? <SearchRowsPlaceholder /> : <Loading data-testid="search-loading"><RowPlaceholder /></Loading>
        ) : current.isError ? (
          <PageState kind="error" description={problemText(current.error)}
            action={<Button variant="outline" onClick={() => void current.refetch()}>{tQb('retry')}</Button>} />
        ) : currentRows.length === 0 ? (
          <>
          <EmptyState data-testid="search-empty"
            title={noneAtAll ? t('frame.search.noneTitle', { q })
              : t(tab === 'quizzes' ? 'frame.search.noneQuizzes' : 'frame.search.noneSponsors', { q })}
            description={noneAtAll ? t('frame.search.noneHint') : undefined}
            action={noneAtAll && active > 0
              ? { label: t('frame.search.clearFilters'), onClick: clear, testId: 'search-clear-filters' } : undefined} />
            {/* Q34, as the home under ⑦c: the answered quizzes are left out by default; said so, with the way to
                show them (once shown, the filters' panel hides them again). */}
            {tab === 'quizzes' && !filters.includeAnswered && (
              <>
                <div aria-hidden className="bg-border mt-7 h-px" />
                <div className="flex flex-col gap-2.5 pt-5" data-testid="search-answered-hidden">
                  <p className="text-muted-foreground text-center text-sm leading-relaxed">{t('feed.answeredHidden')}</p>
                  <Button variant="outline" className="h-11 w-full rounded-full text-[15px] font-bold"
                    data-testid="search-show-answered" onClick={showAnswered}>{t('feed.includeAnswered')}</Button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <ul className="-mx-4 flex flex-col" data-testid={`search-${tab}-list`}>
              {tab === 'quizzes'
                ? quizRows.map((card) => <SearchResultRow key={card.publicationId} card={card} at={at} />)
                : sponsorRows.map((sponsor) => <SearchSponsorRow key={sponsor.handle} sponsor={sponsor} />)}
            </ul>
            <LoadMore hasMore={current.hasNextPage} loading={current.isFetchingNextPage} error={current.isFetchNextPageError}
              cause={current.error} onMore={() => void current.fetchNextPage()} />
          </>
        )}
      </div>
    </>
  )
}

/** A section's title, as the settings' and My Kudos' menus have them (20 px). */
function SectionTitle({ id, children, action }: { id: string; children: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 pt-4 pb-1">
      <h2 id={id} className="text-[20px] leading-6 font-extrabold">{children}</h2>
      {action}
    </div>
  )
}

/** Q114 C10: the searches made on this device, newest first: each searches again, or is removed. */
function RecentSearches() {
  const { t } = useTranslation(APP)
  const [searches, setSearches] = useState(recentSearches)
  if (searches.length === 0) return null
  return (
    <section aria-labelledby="search-recent-title" data-testid="search-recent">
      <SectionTitle id="search-recent-title" action={(
        <Button variant="link" className="h-auto p-0 text-[15px]" data-testid="search-recent-clear"
          onClick={() => { forgetSearches(); setSearches([]) }}>
          {t('frame.search.clearAll')}
        </Button>
      )}>{t('frame.search.recent')}</SectionTitle>
      <ul className="-mx-4 flex flex-col">
        {searches.map((q) => (
          <li key={q} className="hover:bg-accent/60 flex items-center gap-3 px-4" data-testid="search-recent-item">
            <Clock aria-hidden className="text-muted-foreground size-5 shrink-0" />
            <Link to={searchPath(q, SEARCH_PATH)} className="min-w-0 flex-1 truncate py-3 text-[15px] leading-5"
              data-testid="search-recent-link">{q}</Link>
            <Button variant="ghost" size="icon" className="-mr-2 size-9 shrink-0 rounded-full"
              aria-label={t('frame.search.remove', { q })} data-testid="search-recent-remove"
              onClick={() => { forgetSearch(q); setSearches(recentSearches()) }}>
              <X aria-hidden className="size-[18px]" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** How many posts of the feed are looked through for its Sponsors. */
const SPONSORS_FROM = 50

/** At most this many Sponsors are offered. */
const SPONSORS_SHOWN = 10

/**
 * Q114 C10: the Sponsors whose quizzes the taker can answer now (the home's feed, its first posts: the same country,
 * languages and region), each with a published page, leading to it with how many of their quizzes are open.
 */
function SponsorsNow({ country }: { country: string | null }) {
  const { t } = useTranslation(APP)
  const [at] = useState(() => new Date().toISOString())
  const settings = useSoundSetting()
  const languages = shownLanguages(settings.data, i18n.language)
  const region = useMainlandChina()
  const feed = useQuery({
    queryKey: ['qb', 'search-sponsors', at, country, languages, region.mainlandChina],
    queryFn: () => readFeed({ at, country, languages, mainlandChina: region.mainlandChina, offset: 0, limit: SPONSORS_FROM }),
    enabled: !settings.isPending && !region.pending,
  })
  const sponsors = useMemo(() => {
    const byHandle = new Map<string, { handle: string; company: string; avatar: string | null; open: number }>()
    for (const card of feed.data?.items ?? []) {
      if (!card.sponsorHandle) continue
      const known = byHandle.get(card.sponsorHandle)
      if (known) known.open += 1
      else byHandle.set(card.sponsorHandle, { handle: card.sponsorHandle,
        company: card.sponsorCompany ?? card.sponsorName ?? card.sponsorHandle, avatar: card.sponsorAvatar, open: 1 })
    }
    return [...byHandle.values()].slice(0, SPONSORS_SHOWN)
  }, [feed.data])
  if (sponsors.length === 0) return null
  return (
    <section aria-labelledby="search-sponsors-title" data-testid="search-sponsors">
      <SectionTitle id="search-sponsors-title">{t('frame.search.sponsors')}</SectionTitle>
      <ul className="-mx-4 flex flex-col">
        {sponsors.map((sponsor) => <SearchSponsorRow key={sponsor.handle} sponsor={sponsor} />)}
      </ul>
    </section>
  )
}
