import { Button } from '@jabiz/ui'
import { Clock, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SEARCH_PATH } from '../frame/areas'
import { TopHead } from '../frame/Header'
import { APP } from '../messages'
import { navigate, useLocation } from '../qb/router'
import { FeedFiltersButton, FeedPage, searchOf, searchPath } from './FeedPage'
import '../frame/messages'
import { i18n } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { shownLanguages } from '../qb/api'
import { sponsorPagePath } from '../qb/page'
import { readFeed } from '../qb/play'
import { useMainlandChina } from '../qb/region'
import { Link } from '../qb/router'
import { useSoundSetting } from '../qb/SoundSettings'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { forgetSearch, forgetSearches, recentSearches, rememberSearch } from './recentSearches'

/**
 * The search's box (Q63; Q113 §9.2, the prototype's right column): a pill filled with the dividers' grey, the
 * magnifier first, whose search opens the results on the search's page (`/search?q=`). In the search page's head, and
 * in the right column of a wide screen.
 */
export function SearchForm({ initial = '', autoFocus = false, testId = 'feed-search' }: {
  initial?: string
  autoFocus?: boolean
  /** The field's test id; the button's is the same followed by `-submit`. */
  testId?: string
}) {
  const { t } = useTranslation(APP)
  const [text, setText] = useState(initial)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    navigate(searchPath(text.trim(), SEARCH_PATH))
  }
  return (
    <form role="search" onSubmit={submit} data-testid={`${testId}-form`}
      className="bg-border text-muted-foreground focus-within:ring-primary flex h-[42px] w-full items-center gap-3 rounded-full pr-4 pl-1.5 focus-within:ring-2">
      <Button type="submit" variant="ghost" size="icon-sm" aria-label={t('feed.searchButton')}
        className="size-8 shrink-0 rounded-full hover:bg-transparent" data-testid={`${testId}-submit`}>
        <Search aria-hidden className="size-[18px]" />
      </Button>
      <input type="search" value={text} maxLength={100} placeholder={t('frame.search.title')} aria-label={t('feed.search')}
        autoFocus={autoFocus} data-testid={testId}
        className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-[15px] outline-none"
        onChange={(event) => setText(event.target.value)} />
    </form>
  )
}

/**
 * The search's page (Q113 §9.2, the bottom menu's second entry): a first-level head whose title is the box, the
 * filters at its right, and the feed searched under it (the home's cards, shorts and filters, Q63). Before a search
 * (Q114 C10, x.com's place for trends): the hint, the recent searches of this device and the Sponsors whose quizzes
 * the taker can answer now. The home's own `/?q=` stays as it was, for the links that have it.
 */
export function SearchPage({ name, country }: { name: string; country: string | null }) {
  const { t } = useTranslation(APP)
  const q = searchOf(useLocation().search)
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
        <div className="pt-4">
          <FeedPage name={name} country={country} base={SEARCH_PATH} />
        </div>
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
    const byHandle = new Map<string, { handle: string; name: string; avatar: string | null; open: number }>()
    for (const card of feed.data?.items ?? []) {
      if (!card.sponsorHandle) continue
      const known = byHandle.get(card.sponsorHandle)
      if (known) known.open += 1
      else byHandle.set(card.sponsorHandle, { handle: card.sponsorHandle,
        name: card.sponsorCompany ?? card.sponsorName ?? card.sponsorHandle, avatar: card.sponsorAvatar, open: 1 })
    }
    return [...byHandle.values()].slice(0, SPONSORS_SHOWN)
  }, [feed.data])
  if (sponsors.length === 0) return null
  return (
    <section aria-labelledby="search-sponsors-title" data-testid="search-sponsors">
      <SectionTitle id="search-sponsors-title">{t('frame.search.sponsors')}</SectionTitle>
      <ul className="-mx-4 flex flex-col">
        {sponsors.map((sponsor) => (
          <li key={sponsor.handle}>
            <Link to={sponsorPagePath(sponsor.handle)} data-testid="search-sponsor"
              className="hover:bg-accent/60 flex items-center gap-3 px-4 py-3">
              <SponsorPicture avatar={sponsor.avatar} name={sponsor.name} />
              <span className="flex min-w-0 flex-col text-[15px] leading-5">
                <span className="truncate font-bold">{sponsor.name}</span>
                <span className="text-muted-foreground" data-testid="search-sponsor-open">
                  {t('frame.search.open', { count: sponsor.open })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
