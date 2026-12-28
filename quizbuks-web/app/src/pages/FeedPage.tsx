import { i18n, useAuth, type Filter } from '@jabiz/client'
import {
  Button,
  cn,
  Combobox,
  Input,
  Label,
  notify,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Spinner,
  Switch,
} from '@jabiz/ui'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, LayoutGrid, Search, WifiOff, X, type LucideIcon } from 'lucide-react'
import { FilterIcon } from '../frame/icons'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { LoadMore, loadFailure } from '../frame/LoadMore'
import { Loading, PostPlaceholder } from '../frame/Placeholder'
import { PullRefresh } from '../frame/PullRefresh'
import { SEARCH_PATH } from '../frame/areas'
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ACCOUNT_BLOCKS_PATH } from './accountPaths'
import { APP } from '../messages'
import { FeedCardView, REWARD_METHOD_ICONS } from '../qb/view/FeedCard'
import { DEFAULT_SETTINGS, readCountries, saveMySettings, shownLanguages, type UserSettings } from '../qb/api'
import { cardProgress, DEFAULT_FEED_SORT, FEED_SORTS, readFeed, readOpenCashRewards, readOpenRedemptions, type BlockKind, type FeedCard, type FeedSort, type RewardMethod }
  from '../qb/play'
import { canGoBack, Link, navigate, useLocation } from '../qb/router'
import { prefersStillVideo, trackable } from '../qb/video'
import { videoFailed } from '../qb/videoFailures'
import { QBVIEW } from '../qb/view/messages'
import { openWithSound, VideoSlot } from '../video/stage'
import { useShapesReady } from '../qb/videoShape'
import { SETTINGS_QUERY, useSoundSetting } from '../qb/SoundSettings'
import { problemText } from '../qb/problems'
import { HomeInstallOffer } from '../install'
import { SharePostButton } from '../share/SharePostButton'
import { useMainlandChina } from '../qb/region'
import { ShortsViewer } from '../shorts/ShortsViewer'
import { useWatchedVideos } from '../videoview/reporter'
import { HomeNotice } from './HomeNotice'
import { FeedScholarNotice, useScholarNeeded } from '../become/scholar'
import { HomePrompt } from '../questions/Entries'
import { countShortsOpen } from '../shorts/api'
import { useExposureSettings } from '../exposure/ExposureWatch'
import { BlockMenu } from '../blocks/BlockMenu'
import { covers } from '../blocks/api'
import { OUTLINE_PILL } from '../share/site/style'
import { countryName } from './location/CountrySheet'

/** The home's address, searched from the header (Q63): `/?q=<text>`. */
export const HOME_PATH = '/'

/** The address of a search: on the search's page (Q113a-2), or on the home as before (`base`). */
export function searchPath(q: string, base = HOME_PATH): string {
  return q ? `${base}?q=${encodeURIComponent(q)}` : base
}

/** The search an address of the home carries; empty for none. */
export function searchOf(search: string): string {
  return (new URLSearchParams(search).get('q') ?? '').trim().slice(0, 100)
}

/**
 * F-S10: the publication an old address of the vertical mode (`shorts=<id>`, the home's shelf of short videos, gone
 * 2026-11-28) was open on; null for none. The home opens the video mode on it instead.
 */
export function shortsOf(search: string): string | null {
  return new URLSearchParams(search).get('shorts') || null
}

/**
 * Q113c (§9.3 "视频流转模式"): the home's address with the video mode open on a post's video (`video=<id>`), the search
 * kept: the same mode as the row of shorts, over the home's posts that have a video. A second name, so that a reload
 * or the way back builds the list it was opened on.
 */
export function videoPath(q: string, publicationId: string | null, base = HOME_PATH): string {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (publicationId) params.set('video', publicationId)
  const query = params.toString()
  return query ? `${base}?${query}` : base
}

/** The publication the video mode of the home's posts is open on; null when it is closed. */
export function videoOf(search: string): string | null {
  return new URLSearchParams(search).get('video') || null
}

/** Cards per page of the feed. */
export const FEED_PAGE = 10

/** The ways a reward is paid the home can be narrowed to (Q22): all, or one of the methods. */
export type MethodChoice = 'ALL' | RewardMethod
const METHOD_CHOICES: readonly MethodChoice[] = ['ALL', 'PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE']
const METHOD_KEY = 'qb.feed.method'

/** The method chosen last on this device; all when none or when the browser keeps nothing. */
export function storedMethod(): MethodChoice {
  try {
    const stored = window.localStorage.getItem(METHOD_KEY)
    return (METHOD_CHOICES as readonly string[]).includes(stored ?? '') ? (stored as MethodChoice) : 'ALL'
  } catch {
    return 'ALL'
  }
}

function storeMethod(choice: MethodChoice) {
  try {
    window.localStorage.setItem(METHOD_KEY, choice)
  } catch {
    // A private window or blocked storage: the choice lasts for the page only.
  }
}

/** The icon of each choice of the reward menu (Q34): the menu's button shows the chosen one. */
export const METHOD_ICONS: Record<MethodChoice, LucideIcon> = { ALL: LayoutGrid, ...REWARD_METHOD_ICONS }

/** The ways a reward is paid, as chips at the top of the filters' sheet (Q64; Q63 had them in a row on the home). */
function MethodChoices({ value, onChange }: { value: MethodChoice; onChange: (choice: MethodChoice) => void }) {
  const { t } = useTranslation(APP)
  const label = (choice: MethodChoice) => (choice === 'ALL' ? t('methods.all') : t(`methods.${choice}Short`))
  return (
    <div role="group" aria-label={t('methods.choose')} className="flex flex-wrap gap-2" data-testid="feed-chips">
      {METHOD_CHOICES.map((choice) => {
        const Icon = METHOD_ICONS[choice]
        const on = choice === value
        return (
          <Button key={choice} type="button" size="sm" variant={on ? 'default' : 'secondary'} aria-pressed={on}
            className="rounded-full" data-testid={`feed-method-${choice}`} onClick={() => onChange(choice)}>
            <Icon aria-hidden />
            {label(choice)}
          </Button>
        )
      })}
    </div>
  )
}

/** The advanced filters (U-13); empty texts are no filter. */
export interface FeedFilters {
  /**
   * The order (Q34: in the advanced filters, so that the search stays on one line). Q127 H (①s): the scholar's own
   * choice, remembered on their account (`FeedControlsProvider`); the highest reward first until they choose.
   */
  sort: FeedSort
  /** Also the publications the taker answered (Q34: left out by default). */
  includeAnswered: boolean
  sponsor: string
  sponsorCountry: string | null
  rewardMin: string
  rewardMax: string
  minCompletions: string
}

export const NO_FILTERS: FeedFilters = { sort: DEFAULT_FEED_SORT, includeAnswered: false, sponsor: '', sponsorCountry: null, rewardMin: '', rewardMax: '',
  minCompletions: '' }

/**
 * How many of the advanced filters differ from none (the button's dot): the answered switch too. The order is not one
 * (board ①s2: sorted by the newest, the button has no dot): it leaves nothing out, and it is the account's setting.
 */
export function activeFilterCount(filters: FeedFilters): number {
  return feedFilters(filters).length + (filters.includeAnswered ? 1 : 0)
}

/** A pattern of the template's LIKE that finds the text as written: % _ and \ match themselves. */
/**
 * The home's choices (Q64): the way a reward is paid and the advanced filters, chosen from the header's filter button
 * and read by the home; they last while the app is open (the way a reward is paid also on this device).
 */
interface FeedControls {
  method: MethodChoice
  chooseMethod: (choice: MethodChoice) => void
  filters: FeedFilters
  setFilters: (filters: FeedFilters | ((current: FeedFilters) => FeedFilters)) => void
  open: boolean
  setOpen: (open: boolean) => void
}

const FeedControlsContext = createContext<FeedControls | null>(null)

export function FeedControlsProvider({ children }: { children: ReactNode }) {
  const [method, setMethod] = useState<MethodChoice>(storedMethod)
  const [chosen, setChosen] = useState<FeedFilters>(NO_FILTERS)
  const [open, setOpen] = useState(false)
  // Q127 H (①s): the order is the account's (the settings the home waits for before its first read, so the feed is
  // never drawn in one order and then another); a new choice shows at once and is saved to the account. A save that
  // fails says so and the choice stays for this visit.
  const queryClient = useQueryClient()
  const sort = useSoundSetting().data?.feedSort ?? DEFAULT_FEED_SORT
  const filters = useMemo<FeedFilters>(() => ({ ...chosen, sort }), [chosen, sort])
  const setFilters = useCallback<FeedControls['setFilters']>((next) => {
    const now = { ...chosen, sort }
    const to = typeof next === 'function' ? next(now) : next
    setChosen(to)
    if (to.sort === sort) return
    queryClient.setQueryData<UserSettings>(SETTINGS_QUERY,
      (before) => ({ ...(before ?? DEFAULT_SETTINGS), feedSort: to.sort }))
    saveMySettings({ feedSort: to.sort }).catch((error: unknown) => notify.error(problemText(error)))
  }, [chosen, sort, queryClient])
  const value = useMemo<FeedControls>(() => ({
    method,
    chooseMethod: (choice) => {
      setMethod(choice)
      storeMethod(choice)
    },
    filters, setFilters, open, setOpen,
  }), [method, filters, setFilters, open])
  return <FeedControlsContext.Provider value={value}>{children}</FeedControlsContext.Provider>
}

export function useFeedControls(): FeedControls {
  const controls = useContext(FeedControlsContext)
  if (!controls) throw new Error('useFeedControls needs a <FeedControlsProvider> around it')
  return controls
}

/** The header's filter button on the home (Q64): a dot says something narrows the feed. */
export function FeedFiltersButton() {
  const { t } = useTranslation(APP)
  const { method, filters, setOpen } = useFeedControls()
  const count = activeFilterCount(filters) + (method === 'ALL' ? 0 : 1)
  return (
    <Button variant="ghost" size="icon" className="relative size-9 rounded-full" data-testid="feed-filters-open"
      aria-label={count > 0 ? `${t('feed.filters')}, ${t('feed.activeFilters', { count })}` : t('feed.filters')}
      onClick={() => setOpen(true)}>
      <FilterIcon aria-hidden className="size-5" />
      {count > 0 && (
        <span aria-hidden className="bg-primary absolute top-0.5 right-0.5 size-2 rounded-full" data-testid="feed-filters-dot" />
      )}
    </Button>
  )
}

export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/** A whole number typed by the taker, or null when the field is empty or not a number. */
function wholeNumber(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,13}$/.test(trimmed)) return null
  return Number(trimmed)
}

/** The template's filters of the advanced filters. */
export function feedFilters(filters: FeedFilters): Filter[] {
  const result: Filter[] = []
  const sponsor = filters.sponsor.trim()
  if (sponsor) result.push({ field: 'sponsorCompany', op: 'like', value: containsPattern(sponsor) })
  if (filters.sponsorCountry) result.push({ field: 'sponsorCountry', op: 'eq', value: filters.sponsorCountry })
  const min = wholeNumber(filters.rewardMin)
  const max = wholeNumber(filters.rewardMax)
  if (min !== null) result.push({ field: 'maxReward', op: 'gte', value: min })
  if (max !== null) result.push({ field: 'maxReward', op: 'lte', value: max })
  const completions = wholeNumber(filters.minCompletions)
  if (completions !== null) result.push({ field: 'passes', op: 'gte', value: completions })
  return result
}

/**
 * The card in the middle of the screen (Q63): of the cards with a video, the one crossing the screen's middle band
 * plays; none while the viewer asked for less motion or the browser cannot tell.
 */
function useCentredVideo(list: HTMLElement | null, count: number): string | null {
  const [centred, setCentred] = useState<string | null>(null)
  useEffect(() => {
    if (!list || typeof IntersectionObserver === 'undefined' || prefersStillVideo()) return
    const inBand = new Set<string>()
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.publication!
        if (entry.isIntersecting) inBand.add(id)
        else inBand.delete(id)
      }
      // The first in the list's order of those in the band.
      const first = Array.from(list.querySelectorAll<HTMLElement>('[data-video]'))
        .map((card) => card.dataset.publication!).find((id) => inBand.has(id))
      setCentred(first ?? null)
    }, { rootMargin: '-40% 0px -40% 0px' })
    list.querySelectorAll('[data-video]').forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [list, count])
  return centred
}

/**
 * The playing card's video (Q65): the app's one player, which nothing on the card touches; a tap on it opens the
 * start page with the sound on, the same player playing on.
 */
/** How many of the first posts the home reads the videos' shapes of before its first paint. */
const FIRST_SHAPES = 4

function CardVideo({ card, player, cover, to, vertical }: { card: FeedCard; player: string; cover: ReactNode
  /** The post's shape as its box has it (`useFirstVertical`). */
  vertical: boolean
  /** Q113c: where a tap on the playing video leads (the video mode from this post), with the sound on. */
  to: string }) {
  const { t } = useTranslation(QBVIEW)
  const open = useCallback(() => {
    openWithSound(player)
    // F-S10: the vertical mode's openings, counted for a vertical video (the shelf that counted them is gone).
    if (vertical) countShortsOpen(card)
    navigate(to)
  }, [to, player, card, vertical])
  // No background of its own: the cover comes in the stage's strip beside the player (see `video/stage.tsx`).
  return <VideoSlot id={`card:${card.publicationId}`} player={player} mode="card" onOpen={open}
    // All of the card's video box (16:9, or 9:16 for a vertical video): the player is the cover's size.
    publicationId={card.publicationId} className="absolute inset-0 size-full" cover={cover}
    // The video fills the card's box as its cover does (a 3:4 file in a 9:16 box left bands where the cover showed
    // through, 2026-11-28).
    fit={vertical ? 'cover' : 'fill'}
    title={t('feed.videoTitle', { name: card.name })} />
}

/** ①b ①d's full-width outline pills: the boards' outline line (#cfd9d6) and no fill, in the dark look too. */
const WIDE = cn(OUTLINE_PILL, 'w-full')

/**
 * Under an empty home (①b) or search (⑦c): the answered ones are left out by default (Q34), said so with the way to
 * show them (`onShow`; none when they are shown already), then what the page adds (①b: the search).
 */
function AnsweredHidden({ onShow, children }: { onShow?: () => void; children?: ReactNode }) {
  const { t } = useTranslation(APP)
  if (!onShow && !children) return null
  return (
    <>
      <div aria-hidden className="bg-border mt-7 h-px" />
      <div className="flex flex-col gap-2.5 pt-5" data-testid="home-answered-hidden">
        {onShow && (
          <>
            <p className="text-muted-foreground text-center text-sm leading-relaxed">{t('feed.answeredHidden')}</p>
            <Button variant="outline" className={WIDE} data-testid="home-show-answered" onClick={onShow}>
              {t('feed.includeAnswered')}
            </Button>
          </>
        )}
        {children}
      </div>
    </>
  )
}

/**
 * ①d: the first load of the feed failed (nothing shown yet): the reason (⑦d 9; the board draws the network's, the
 * server's sentence is ⑦d's), and "重试" across the row. A pull at the top tries again too (`PullRefresh`).
 */
function FeedError({ cause, retrying, onRetry }: { cause: unknown; retrying: boolean; onRetry: () => void }) {
  const { t } = useTranslation(APP)
  const failure = loadFailure(cause)
  const Icon = failure === 'offline' ? WifiOff : CircleAlert
  return (
    <section className="flex flex-col items-center gap-2 px-2 pt-(--x-empty-top) text-center" data-testid="home-error"
      data-reason={failure}>
      {/* ①d: a 28 px mark, 8 px over the title. */}
      <Icon aria-hidden className="text-muted-foreground size-7" data-testid="home-error-icon" />
      <h2 className="text-xl leading-7 font-extrabold">{t('home.error.title')}</h2>
      <p className="text-muted-foreground text-[15px] leading-relaxed">{t(`home.error.${failure}`)}</p>
      <Button variant="outline" className={cn(WIDE, 'mt-2.5')} disabled={retrying} onClick={onRetry}
        data-testid="home-retry">
        {retrying ? <Spinner label={t('home.error.retry')} /> : t('home.error.retry')}
      </Button>
    </section>
  )
}

/**
 * ⑦c's title of a search that found nothing, the words searched in a span of their own (home-frame.css keeps them,
 * as the head's, out of the pixel comparison: they carry the run's token).
 */
function SearchedTitle({ q }: { q: string }) {
  const { t } = useTranslation(APP)
  const [before, after = ''] = t('feed.noMatchSearchTitle', { q: '\u0000' }).split('\u0000')
  return <>{before}<span data-testid="home-empty-searched">{q}</span>{after}</>
}

/**
 * The taker's own progress on a card (Q64, Q66; ① draws it as a tag after the name): nothing before answering, else in
 * progress or answered. The start page it opens leads on: to start, to continue, or to the result.
 */
function useCardProgress(at: string): (card: FeedCard) => ReactNode {
  const { t } = useTranslation(APP)
  return (card) => {
    const progress = cardProgress(card, new Date(at))
    return progress === 'start' ? undefined
      : <span data-testid="feed-card-progress" data-progress={progress}>{t(`feed.progress.${progress}`)}</span>
  }
}

/** The advanced filters' form; it starts from the filters applied each time the sheet opens. */
function FiltersForm({ value, onApply }: { value: FeedFilters; onApply: (filters: FeedFilters) => void }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const id = useId()
  const [draft, setDraft] = useState(value)
  const countries = useQuery({ queryKey: ['qb', 'countries'], queryFn: readCountries, staleTime: Infinity })
  const options = (countries.data ?? [])
    .map((c) => ({ value: c.code, label: countryName(c, language) }))
    .sort((a, b) => a.label.localeCompare(b.label, language))
  const set = (patch: Partial<FeedFilters>) => setDraft((current) => ({ ...current, ...patch }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onApply(draft)
  }
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4" data-testid="feed-filters">
      <SheetHeader>
        <SheetTitle>{t('feed.filters')}</SheetTitle>
        <SheetDescription>{t('feed.filtersHint')}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4">
        {/* ①s: the order, one of four rows across the sheet (a thin line between, the chosen one tinted and bold). */}
        <div className="-mx-4 flex flex-col">
          <div id={`${id}-sort`} className="text-muted-foreground px-4 pt-1 pb-2 text-[13px] font-bold">{t('feed.sort')}</div>
          <div role="radiogroup" aria-labelledby={`${id}-sort`} className="border-border flex flex-col border-t"
            data-testid="feed-sort">
            {(Object.keys(FEED_SORTS) as FeedSort[]).map((key) => {
              const on = draft.sort === key
              return (
                <button key={key} type="button" role="radio" aria-checked={on} data-testid={`feed-sort-${key}`}
                  className={cn('border-border flex h-[52px] w-full items-center gap-3 border-b px-4 text-left text-[16px] whitespace-nowrap',
                    on ? 'bg-primary/8 font-bold' : 'font-normal')}
                  onClick={() => set({ sort: key })}>
                  <span aria-hidden className={cn('flex size-[22px] shrink-0 items-center justify-center rounded-full border-2',
                    on ? 'border-primary' : 'border-muted-foreground/60')}>
                    {on && <span className="bg-primary size-2.5 rounded-full" />}
                  </span>
                  {/* Both weights take the bold one's width: choosing a row moves nothing. */}
                  <span className="grid">
                    <span aria-hidden className="invisible col-start-1 row-start-1 font-bold">{t(`feed.sorts.${key}`)}</span>
                    <span className="col-start-1 row-start-1">{t(`feed.sorts.${key}`)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={`${id}-answered`} className="flex flex-col items-start gap-0.5">
            <span>{t('feed.includeAnswered')}</span>
            <span className="text-muted-foreground text-xs font-normal">{t('feed.includeAnsweredHint')}</span>
          </Label>
          <Switch id={`${id}-answered`} checked={draft.includeAnswered} data-testid="feed-filter-answered"
            onCheckedChange={(checked) => set({ includeAnswered: checked })} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-sponsor`}>{t('feed.sponsor')}</Label>
          <Input id={`${id}-sponsor`} value={draft.sponsor} maxLength={100} data-testid="feed-filter-sponsor"
            onChange={(event) => set({ sponsor: event.target.value })} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-country`}>{t('feed.sponsorCountry')}</Label>
          <Combobox id={`${id}-country`} value={draft.sponsorCountry}
            onChange={(code) => set({ sponsorCountry: code })} options={options}
            placeholder={t('feed.anyCountry')} clearable searchPlaceholder={t('profile.searchCountry')}
            emptyText={t('profile.noCountry')} data-testid="feed-filter-country" />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('feed.reward')}</legend>
          <div className="flex items-center gap-2">
            <Label htmlFor={`${id}-min`} className="sr-only">{t('feed.rewardMin')}</Label>
            <Input id={`${id}-min`} value={draft.rewardMin} inputMode="numeric" placeholder={t('feed.rewardMin')}
              data-testid="feed-filter-reward-min" onChange={(event) => set({ rewardMin: event.target.value })} />
            <span aria-hidden>–</span>
            <Label htmlFor={`${id}-max`} className="sr-only">{t('feed.rewardMax')}</Label>
            <Input id={`${id}-max`} value={draft.rewardMax} inputMode="numeric" placeholder={t('feed.rewardMax')}
              data-testid="feed-filter-reward-max" onChange={(event) => set({ rewardMax: event.target.value })} />
          </div>
        </fieldset>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-completions`}>{t('feed.minCompletions')}</Label>
          <Input id={`${id}-completions`} value={draft.minCompletions} inputMode="numeric"
            data-testid="feed-filter-completions" onChange={(event) => set({ minCompletions: event.target.value })} />
        </div>
      </div>
      <SheetFooter className="flex-row justify-end">
        <Button type="button" variant="outline" data-testid="feed-filters-clear"
          onClick={() => setDraft((current) => ({ ...NO_FILTERS, sort: current.sort }))}>{t('feed.clear')}</Button>
        <Button type="submit" data-testid="feed-filters-apply">{t('feed.apply')}</Button>
      </SheetFooter>
    </form>
  )
}

/** The advanced filters in a sheet from the bottom; applied together. */
export function FiltersSheet({ open, onOpenChange, value, onApply, method, onMethod }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: FeedFilters
  onApply: (filters: FeedFilters) => void
  method: MethodChoice
  onMethod: (choice: MethodChoice) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[90vh] max-w-md overflow-y-auto">
        {/* Q64: the way a reward is paid applies at once; the advanced filters with their button. */}
        <div className="px-4 pt-12"><MethodChoices value={method} onChange={onMethod} /></div>
        <FiltersForm value={value} onApply={(filters) => {
          onApply(filters)
          onOpenChange(false)
        }} />
      </SheetContent>
    </Sheet>
  )
}

/**
 * Home: the publications the taker can answer now (U-10 – U-14; template `qb.app.feed`), newest first, searched by
 * name and title, sorted and filtered; more on request. The country is the profile's: without one (an unverified
 * taker who has not completed it) only publications aimed at everybody.
 */
export function FeedPage({ name, country, base = HOME_PATH }: {
  name: string
  country: string | null
  /** The page the feed is on: the home, or the search's page (`/search`), whose own head names it (Q113a-2). */
  base?: string
}) {
  // On the search's page the feed is the results alone: no greeting, no offers or notices of the home.
  const results = base !== HOME_PATH
  const { t } = useTranslation(APP)
  // The feed is for the moment the page opened; a search or a new sort asks again for that moment.
  const [at, setAt] = useState(() => new Date().toISOString())
  // Q63: searched from the header (`/?q=`).
  const search = useLocation().search
  const q = searchOf(search)
  const scholarGate = useScholarNeeded(null)
  // F-S10: the vertical mode, open over the home on this publication; Q113c: the video mode of the posts.
  const shortsOpen = shortsOf(search)
  const videoOpen = shortsOpen === null ? videoOf(search) : null
  // Q64: chosen from the header's filter button (Q22: one way of paying the reward, remembered on this device).
  const { method, chooseMethod, filters, setFilters, open: filtersOpen, setOpen: setFiltersOpen } = useFeedControls()
  const filterList = feedFilters(filters)
  // What narrows the feed besides a search: the filters (the sort and the answered ones aside) or a way of paying.
  const filtered = filterList.length > 0 || method !== 'ALL'
  // The cash rewards still waiting for the taker or the sponsor, and the prizes to collect: the pill at the top.
  const cash = useQuery({ queryKey: ['qb', 'cash-rewards', 'open'], queryFn: readOpenCashRewards })
  const openCash = cash.data ?? []
  const prizes = useQuery({ queryKey: ['qb', 'redemptions', 'open'], queryFn: readOpenRedemptions })
  const openPrizes = prizes.data ?? []

  // Q59a: only the languages the taker switched on (the app's language until they choose).
  const settings = useSoundSetting()
  const languages = shownLanguages(i18n.language)
  // F-S11: from mainland China, what has a video that cannot be played there is left out.
  const region = useMainlandChina()
  const mainlandChina = region.mainlandChina
  // F-S9: strict mode is the server's (it reads the taker's settings); a change of it asks again.
  const strictTopics = settings.data?.strictTopics === true
  const likedKey = (settings.data?.likedTopics ?? []).join(',')
  // The feed of a moment: the one shown, or (Q121a: a pull to refresh) the next one, read before it is shown.
  const feedOf = (moment: string) => ({
    queryKey: ['qb', 'feed', moment, country, q, filters.sort, filters.includeAnswered, method, filterList, i18n.language,
      languages, mainlandChina, strictTopics, likedKey],
    queryFn: ({ pageParam }: { pageParam: number }) => readFeed({ at: moment, country, q, sort: filters.sort,
      method: method === 'ALL' ? null : method, includeAnswered: filters.includeAnswered, languages, mainlandChina,
      filters: filterList, offset: pageParam, limit: FEED_PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last: { items: unknown[]; offset: number }) =>
      (last.items.length < FEED_PAGE ? undefined : last.offset + FEED_PAGE),
  })
  const feed = useInfiniteQuery({
    ...feedOf(at),
    // The settings and the region first: a feed of the wrong languages, or of quizzes that cannot be played here, would
    // show for a moment otherwise.
    enabled: !settings.isPending && !region.pending,
    // A refreshed feed was read just before it is shown: not again at once.
    staleTime: 10_000,
  })
  // Q121a (⑦d 5): a pull at the top reads the feed of now; the posts shown stay until it has come, and stay when it
  // fails (the reason in a notice). With nothing shown, it is the retry.
  const queryClient = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const refresh = () => {
    const now = new Date().toISOString()
    if (feed.data === undefined) {
      setAt(now)
      return
    }
    setRefreshing(true)
    queryClient.fetchInfiniteQuery(feedOf(now))
      .then(() => setAt(now))
      .catch((error: unknown) => {
        notify.error(t('home.refreshFailed', { reason: t(`frame.list.reason.${loadFailure(error)}`) }))
      })
      .finally(() => setRefreshing(false))
  }
  const readCards = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data])
  // Q127 (①v2): a video publication watched long enough leaves the home at once (the server leaves it out of the next
  // read). 「显示答过的知识问答」 brings the answered quizzes back, never a watched video (①b2: they are in History).
  const watchedVideos = useWatchedVideos()
  const cards = useMemo(() => readCards.filter((card) => !watchedVideos.has(card.publicationId)
    && !(card.kind === 'VIDEO' && card.viewedAt)), [readCards, watchedVideos])
  // The video mode keeps the list it opened with: the video being watched stays where it is while it is recorded, and
  // is gone the next time the mode opens.
  const [modeWatched, setModeWatched] = useState(watchedVideos)
  if (videoOpen === null && modeWatched !== watchedVideos) setModeWatched(watchedVideos)
  // 2026-12-24: the first posts are drawn in their videos' own shapes (`videoShape`): the home waits for the shapes
  // of the first video files it shows (at most a moment) before its first paint, and never again (no jump after).
  const shapesWait = !useShapesReady(cards.slice(0, FIRST_SHAPES).map((card) => card.video), cards.length > 0)
    && cards.length > 0
  const { emailVerified } = useAuth()
  // F-S13: the reports' parameters read with the home, so that the video mode's first report goes as they say.
  useExposureSettings(emailVerified)
  // 2026-11-28 (the requester): no shelf of short videos on the home (x.com's way): a post's video opens the video mode.
  // An old address of the vertical mode (`?shorts=<id>`) opens the video mode on the same publication.
  useEffect(() => {
    if (shortsOpen !== null) navigate(videoPath(q, shortsOpen, base), { replace: true })
  }, [shortsOpen, q, base])
  // Q113c: the posts with a video that plays, in the home's order (one that failed shows its cover and is left out).
  const videoCards = useMemo(() => readCards.filter((card) => !!card.video && !videoFailed(card.video)
    && !modeWatched.has(card.publicationId) && !(card.kind === 'VIDEO' && card.viewedAt)), [readCards, modeWatched])
  const viewingVideos = videoOpen !== null && videoCards.some((card) => card.publicationId === videoOpen)
  const closeVideos = useCallback(() => {
    if (canGoBack()) window.history.back()
    else navigate(videoPath(q, null, base), { replace: true })
  }, [q, base])
  // F-S8: a block moves the video mode on as it does the vertical one.
  const blockedInVideos = (card: FeedCard, kind: BlockKind) => {
    const at = videoCards.findIndex((c) => c.publicationId === card.publicationId)
    const next = [...videoCards.slice(at + 1), ...videoCards.slice(0, Math.max(0, at)).reverse()]
      .find((c) => !covers(kind, card, c))
    if (next) navigate(videoPath(q, next.publicationId, base), { replace: true })
    else closeVideos()
  }
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const progressOf = useCardProgress(at)
  const showAnswered = () => setFilters((current) => ({ ...current, includeAnswered: true }))
  const centred = useCentredVideo(list, cards.length)
  // Q65: one player: none of the home's while a video mode is open over it.
  const playing = viewingVideos ? null : centred

  // ㊹d: the gate's box is the first row, the first post 4 px under it with no line between them (the board).
  const gated = !results && !q && scholarGate.needed
  return (
    <section className="flex flex-col" aria-labelledby={results ? 'search-title' : 'home-title'}
      data-testid={results ? 'search-results' : 'home'}>
      {/* What waits for the taker: one pill under the header (x.com's "Show new posts"), gone once tapped. P6: not
          over the first load's grey shapes nor over its failure (boards ①c ①d draw none), only over the posts. */}
      {!results && !feed.isPending && !(feed.isError && cards.length === 0)
        && <HomeNotice prizes={openPrizes} cash={openCash} />}
      {/* Q123a ㊹d: while the scholar gate is on and not lit, the first row says to become one. */}
      {gated && <FeedScholarNotice />}
      {/* Q65: what comes before the cards takes room only when there is something to see: the first card is right
          under the header otherwise. */}
      <div className="flex flex-col gap-4 has-[>:not(.sr-only)]:pb-4" data-testid="home-top">
      {/* Q66: no greeting band; the page's heading is for assistive technology only. */}
      {!results && <h1 id="home-title" className="sr-only">{t('home.greeting', { name })}</h1>}
      {!results && <HomeInstallOffer />}
      {/* Q119d ①+: a Sponsor's questions, while a quiz open now is missed only for want of the answers. */}
      {!results && !q && <HomePrompt country={country} />}
      {q && (
        <div className="flex items-center gap-2 text-sm" data-testid="feed-searched">
          <span className="min-w-0 truncate">{t('feed.searchedFor', { q })}</span>
          <Button variant="ghost" size="sm" onClick={() => navigate(base)} data-testid="feed-search-clear">
            <X aria-hidden />
            {t('feed.clearSearch')}
          </Button>
        </div>
      )}
      {/* F-S9: strict mode leaves out what has none of the topics liked; say so, with the way to change it. */}
      {strictTopics && (
        <div className="text-muted-foreground flex items-center gap-2 text-sm" data-testid="home-strict-topics">
          <span className="min-w-0">{t('topics.homeNotice')}</span>
          <Link to={ACCOUNT_BLOCKS_PATH} className="text-foreground underline underline-offset-4"
            data-testid="home-strict-topics-change">{t('topics.homeChange')}</Link>
        </div>
      )}
      <FiltersSheet open={filtersOpen} onOpenChange={setFiltersOpen} value={filters} onApply={setFilters}

        method={method} onMethod={chooseMethod} />
      </div>
      {/* Q121a (⑦d 5): a pull at the top refreshes, whatever is shown. */}
      <PullRefresh onRefresh={refresh} refreshing={refreshing} data-testid="home-pull">
      {feed.isPending || shapesWait ? (
        // ①c: the posts' grey shapes, not a spinner (⑦d).
        <Loading data-testid="feed-loading"><PostPlaceholder count={2} /></Loading>
      ) : feed.isError && cards.length === 0 ? (
        // ①d: the first load failed: why, and the way on.
        <FeedError cause={feed.error} retrying={feed.isFetching} onRetry={() => void feed.refetch()} />
      ) : cards.length === 0 && !viewingVideos ? (
        q || filtered ? (
          // ⑦c: a search that finds nothing says what was searched and to try other words; "清除筛选" only when
          // filters narrowed it (it clears them and the way of paying; the words searched are cleared by the bar's
          // own "清除"). The answered ones stay on offer under it (Q34): a search for one answered finds it there.
          <div className="flex flex-col">
            <EmptyState data-testid="home-empty"
              title={q ? <SearchedTitle q={q} /> : t('feed.noMatchTitle')}
              description={q ? t('feed.noMatchSearch') : undefined}
              action={filtered ? { label: t('feed.clearFilters'), testId: 'home-clear-filters', onClick: () => {
                setFilters((current) => ({ ...NO_FILTERS, sort: current.sort, includeAnswered: current.includeAnswered }))
                chooseMethod('ALL')
              } } : undefined} />
            {!filters.includeAnswered && <AnsweredHidden onShow={showAnswered} />}
          </div>
        ) : (
          // ①b: nothing open now (2026-11-30, the requester: no illustration over it).
          <div className="flex flex-col">
            <EmptyState titleAs={results ? 'h2' : 'h1'} title={t('home.emptyTitle')} description={t('home.empty')}
              data-testid="home-empty" />
            <AnsweredHidden onShow={filters.includeAnswered ? undefined : showAnswered}>
              <Button asChild variant="outline" className={WIDE}>
                <FrameLink to={SEARCH_PATH} data-testid="home-search"><Search aria-hidden />{t('home.search')}</FrameLink>
              </Button>
            </AnsweredHidden>
          </div>
        )
      ) : (
        <>
          {/* Q113b-1: posts across the column, a divider between them (Q63: the one with a video in the middle of the screen plays). */}
          <ul ref={setList} className={cn('border-border -mx-4 flex flex-col', !gated && 'border-t')} data-testid="feed-list"
            aria-label={t('feed.listTitle')}>
            {cards.map((card) => (
                  <FeedCardView key={card.publicationId} card={card} href={`/p/${card.publicationId}`}
                    videoHref={videoPath(q, card.publicationId, base)}
                    playing={playing === card.publicationId} badge={progressOf(card)}
                    menu={<BlockMenu item={card} className="text-muted-foreground hover:text-primary rounded-full" />} at={at}
                    share={<SharePostButton publicationId={card.publicationId} name={card.name} />}
                    video={trackable(card.video) ? (cover, { vertical }) => <CardVideo card={card} player={card.video!} cover={cover}
                      vertical={vertical}
                      to={videoPath(q, card.publicationId, base)} />
                      : undefined}
                    onOpen={trackable(card.video) ? () => openWithSound(card.video!) : undefined} />
            ))}
          </ul>
          {viewingVideos && (
            <ShortsViewer cards={videoCards} startId={videoOpen!} onClose={closeVideos} exposure={emailVerified}
              title={t('shorts.videoTitle')}
              onDetails={(card) => navigate(`/p/${card.publicationId}`)}
              onNearEnd={() => { if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage() }}
              onBlocked={(card, kind) => blockedInVideos(card, kind)} />
          )}
          {/* ①, decision 4: more as the end comes near, "没有更多了" at the end (⑦d 4, 9). */}
          <LoadMore hasMore={!!feed.hasNextPage} loading={feed.isFetchingNextPage} error={feed.isFetchNextPageError}
            cause={feed.error} onMore={() => void feed.fetchNextPage()} />
        </>
      )}
      </PullRefresh>
    </section>
  )
}
