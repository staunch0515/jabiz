import { readPageProducts } from './api'
import { formatWhen } from '../qb/when'
import { ProductCards } from '../qb/view/ProductCards'
import { QBVIEW } from '../qb/view/messages'
import { i18n } from '@jabiz/client'
import { Button, MarkdownView, PageState, PageTabs, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@jabiz/ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { CalendarClock, Clock, Globe, ListChecks } from 'lucide-react'
import { REWARD_METHOD_ICONS } from '../qb/view/FeedCard'
import { LazyImage } from '../qb/view/LazyImage'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { FileImage } from '../qb/FileImage'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { VerifiedMark } from '../qb/VerifiedMark'
import { readPagePublications, readPublicSponsorPage } from './api'
import { Link, useLocation } from '../qb/router'
import { FrameLink } from '../frame/FrameLink'
import { sharePath } from './share'
import { SponsorMap } from './SponsorMap'
import { countPageView, countProductClick } from './counting'
import { linkLanguageOf } from '../linkLanguage'
import { useMainlandChina } from '../qb/region'
import { SponsorQuestionsRow } from '../questions/Entries'

const SPONSOR_PAGE = /^\/s\/([^/]+)$/

/** The handle of a sponsor's page path (`/s/<handle>`), in lowercase as stored, or null for any other path. */
export function sponsorPageOf(path: string): string | null {
  const match = SPONSOR_PAGE.exec(path)
  if (!match) return null
  try {
    return decodeURIComponent(match[1]).toLowerCase()
  } catch {
    return null
  }
}

/** Only an https link is ever made a link (the server accepts no other, this is the second line). */
function httpsUrl(url: string | null): string | null {
  return url && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null
}

/** The page's tabs (2026-11-28, the requester: x.com's profile tabs), in this order. */
export const SPONSOR_PAGE_TABS = ['about', 'products', 'quizzes'] as const
export type SponsorPageTab = (typeof SPONSOR_PAGE_TABS)[number]

/**
 * The tab an address asks for (`?tab=`) among those the page has; else the first it has (the introduction, else the
 * products, else the quizzes, which every page has).
 */
export function sponsorTabOf(search: string, has: readonly SponsorPageTab[]): SponsorPageTab {
  const asked = new URLSearchParams(search).get('tab')
  return has.find((tab) => tab === asked) ?? has[0] ?? 'quizzes'
}

/**
 * A sponsor's page (Q60a; docs/quizbuks/plans/Q60-sponsor-page.md), for anybody, signed in or not: the cover, the
 * logo, the company, the headline, the story (Markdown, no HTML), the website, and the sponsor's quizzes open now,
 * each leading to its own page (the share page before signing in). From the public templates only.
 */
export function SponsorPage({ handle, signedIn = false }: { handle: string; signedIn?: boolean }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  // Q73c: in the language chosen on the page (a link's ?lang= first), else the interface's, else the page's main one.
  const [chosen, setChosen] = useState<string | null>(() => linkLanguageOf(window.location.pathname))
  const languages = [chosen, i18n.language.slice(0, 2)].filter((l, i, all): l is string => !!l && all.indexOf(l) === i)
  const page = useQuery({ queryKey: ['qb', 'sponsor-page', handle, languages],
    queryFn: () => readPublicSponsorPage(handle, languages), placeholderData: keepPreviousData })
  // Q60b: the page's listed products, in the sponsor's order.
  const products = useQuery({ queryKey: ['qb', 'sponsor-page-products', handle, languages],
    queryFn: () => readPageProducts(handle, languages), enabled: !!page.data, retry: false,
    placeholderData: keepPreviousData })
  const { t: tView } = useTranslation(QBVIEW)
  const { path, search } = useLocation()
  // F-S11: from mainland China, without what has a video that cannot be played there.
  const region = useMainlandChina()
  // Q115: the covers in the language the page is read in.
  const coverLanguage = languages[0]
  const publications = useQuery({
    queryKey: ['qb', 'sponsor-page-publications', handle, region.mainlandChina, coverLanguage],
    queryFn: () => readPagePublications(handle, region.mainlandChina, coverLanguage),
    enabled: !!page.data && !region.pending, placeholderData: keepPreviousData })
  // Q60c: a view of a page that exists (published), once per page shown; the server counts a visitor once a day.
  const shown = page.data ? page.data.handle : null
  useEffect(() => {
    if (shown) countPageView(shown)
  }, [shown])

  if (page.isPending) return <PageState kind="loading" />
  if (page.isError) return <PageState kind="error" description={tQb('failed')} />
  const p = page.data
  if (!p) {
    return (
      <PageState kind="notFound" titleAs="h1" title={t('sponsorPage.notFound')} description={t('sponsorPage.notFoundHint')}
        action={<Link to="/" className="text-primary text-sm underline" data-testid="sponsor-page-home">
          {t('sponsorPage.home')}</Link>} />
    )
  }
  const website = httpsUrl(p.website)
  // The tabs it has: the introduction when written, the products when listed, the quizzes always.
  // (An address asking for the products keeps that tab while they are read, rather than showing another first.)
  const askedProducts = new URLSearchParams(search).get('tab') === 'products'
  const has: SponsorPageTab[] = SPONSOR_PAGE_TABS.filter((key) => key === 'quizzes' || (key === 'about' && !!p.story)
    || (key === 'products' && ((products.data?.length ?? 0) > 0 || (products.isPending && askedProducts))))
  const tab = sponsorTabOf(search, has)
  const offered = String(p.languages ?? p.language).split(',').filter(Boolean)
  const shownIn = p.displayLanguage ?? p.language
  return (
    <article className="flex flex-col gap-6" aria-labelledby="sponsor-page-title" data-testid="sponsor-page">
      <header className="flex flex-col gap-3">
        {/* The cover meets the top bar: the page's top padding (main's py-4) is taken back. */}
        {/* 2026-11-30 (the requester): no illustration; without a cover the banner is the muted ground (x.com's). */}
        <div className="bg-muted relative -mx-4 -mt-4 aspect-video overflow-hidden sm:mx-0 sm:border sm:border-t-0"
          data-testid="sponsor-page-cover-frame">
          {p.cover && (
            <FileImage fileId={p.cover} variant="w640" alt="" className="absolute inset-0 size-full object-cover"
              data-testid="sponsor-page-cover" />
          )}
          {/* Q114 M10: the language choice floats over the cover's top right (it crowded the name onto two lines and
              the tabs to the screen's edge), the way back being at its top left when signed out. */}
          {offered.length > 1 && (
            <Select value={shownIn} onValueChange={setChosen}>
              <SelectTrigger size="sm" className="bg-background/80 text-foreground hover:bg-background dark:bg-background/80 dark:hover:bg-background absolute top-3 right-3 rounded-full shadow-md backdrop-blur" aria-label={t('sponsorPage.language')}
                data-testid="sponsor-page-languages">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {offered.map((language) => (
                  <SelectItem key={language} value={language} lang={language}
                    data-testid={`sponsor-page-language-${language}`}>
                    {tQb(`languages.${language}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {/* The logo, the company and the website's button share one row. */}
        <div className="flex items-start gap-3">
          {p.logo && <FileImage fileId={p.logo} variant="w256" alt="" className="size-14 shrink-0 rounded-full border object-cover"
            data-testid="sponsor-page-logo" />}
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 id="sponsor-page-title" className="text-xl font-semibold" data-testid="sponsor-page-company">{p.company}</h1>
            {p.verifiedDomain && <VerifiedMark domain={p.verifiedDomain} />}
            {/* The sponsor's own words are in the page's language; the rest is the interface's. */}
            <p className="text-muted-foreground text-sm" lang={shownIn} data-testid="sponsor-page-headline">
              {p.headline}</p>
          </div>
          {/* 2026-11-28 (the requester): the sponsor's own website is a round button at the row's end, not a line of
              its own. */}
          {website && (
            <Button asChild variant="ghost" size="icon" className="shrink-0 rounded-full">
              <a href={website} target="_blank" rel="noopener noreferrer nofollow ugc" data-testid="sponsor-page-website"
                aria-label={t('sponsorPage.websiteOf', { company: p.company })} title={t('sponsorPage.website')}>
                <Globe aria-hidden />
              </a>
            </Button>
          )}
        </div>
      </header>
      {/* 2026-11-28 (the requester): the introduction, the products and the quizzes open now are tabs (x.com's
          profile), each in the address (`?tab=`); a tab with nothing in it is not offered. */}
      <div className="-mx-4 flex flex-col">
        <PageTabs label={t('sponsorPage.tabs')} current={tab} indicator="label" fill className="border-b"
          tabs={has.map((key) => ({ key, path: `${path}?tab=${key}`, label: t(`sponsorPage.tab.${key}`) }))}
          renderLink={(item, props) => <FrameLink to={item.path} replace {...props} />} />
        <div className="flex flex-col gap-3 px-4 pt-4" data-testid={`sponsor-page-tab-${tab}`}>
          {tab === 'about' && p.story && (
            <section aria-labelledby="sponsor-page-story" className="flex flex-col gap-2">
              <h2 id="sponsor-page-story" className="sr-only">{t('sponsorPage.story')}</h2>
              <div lang={shownIn} data-testid="sponsor-page-story"><MarkdownView text={p.story} /></div>
            </section>
          )}
          {/* 2026-11-29 (the requester): the tab names them; no line "From the Sponsor" over them. */}
          {tab === 'products' && (
            <ProductCards products={products.data ?? []} label={tView('products.title')} testId="sponsor-page-products"
              onOpen={countProductClick} />
          )}
          {tab === 'quizzes' && (
            <>
              {/* Q119d: the Sponsor's own questions, for a signed-in Taker while they have any. */}
              {signedIn && <SponsorQuestionsRow handle={p.handle} />}
              <section aria-labelledby="sponsor-page-quizzes" className="flex flex-col gap-3">
                <h2 id="sponsor-page-quizzes" className="sr-only">{t('sponsorPage.quizzes')}</h2>
                {publications.isPending && <PageState kind="loading" />}
                {publications.isError && <PageState kind="error" description={tQb('failed')} />}
                {publications.isSuccess && publications.data.length === 0 && (
                  <p className="text-muted-foreground text-sm" data-testid="sponsor-page-none">{t('sponsorPage.none')}</p>
                )}
                {publications.isSuccess && publications.data.length > 0 && (
                  // 2026-11-29 (the requester): rows across the column between dividers, as the answered ones (no
                  // boxes): the name with the cover beside it at the right (where there is one), then the reward and
                  // its kind, how many questions, the time to answer and the day it ends.
                  <ul className="border-border -mx-4 flex flex-col border-b" data-testid="sponsor-page-publications">
                    {publications.data.map((publication) => {
                      const MethodIcon = REWARD_METHOD_ICONS[publication.rewardMethod]
                      const minutes = tView('detail.minutes', { count: Math.ceil(publication.timeLimitSec / 60) })
                      return (
                        <li key={publication.publicationId} className="border-border border-t first:border-t-0">
                          <Link to={sharePath(publication.publicationId)}
                            className="hover:bg-accent/60 flex flex-col gap-1 px-4 py-3 text-[15px] leading-5"
                            data-testid="sponsor-page-publication">
                            <span className="flex gap-3">
                              <span className="line-clamp-2 min-w-0 flex-1 font-bold">{publication.name}</span>
                              {publication.cover && (
                                <span className="bg-muted border-qb-outline relative aspect-video w-16 shrink-0 self-start overflow-hidden rounded-[8px] border"
                                  data-testid="sponsor-page-publication-cover">
                                  <LazyImage fileId={publication.cover} variant="w320" alt="" publicFile
                                    className="absolute inset-0 size-full" />
                                </span>
                              )}
                            </span>
                            <span className="text-qb-reward-foreground flex items-start gap-1 text-[13px] font-bold"
                              data-testid="sponsor-page-publication-reward">
                              <MethodIcon aria-hidden className="size-[18px] shrink-0" />
                              <span className="sr-only">{tView(`methods.${publication.rewardMethod}Short`)}</span>
                              <span className="min-w-0 break-words">
                                {publication.kind === 'SURVEY'
                                  ? tView('feed.surveyReward', { amount: formatKudos(publication.maxReward) })
                                  : tView('feed.upTo', { amount: formatKudos(publication.maxReward) })}
                              </span>
                            </span>
                            <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]"
                              data-testid="sponsor-page-publication-facts">
                              <span className="inline-flex items-center gap-1" data-testid="sponsor-page-publication-questions">
                                <ListChecks aria-hidden className="size-4" />
                                {tView('detail.questionCount', { count: publication.pickCount ?? publication.questionCount })}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Clock aria-hidden className="size-4" />{minutes}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <CalendarClock aria-hidden className="size-4" />
                                {t('sponsorPage.endsAt', { time: formatWhen(publication.endAt) })}
                              </span>
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
              {/* F-S3c: the Sponsor's knowledge map, with the quizzes it leads to (the signed-in Taker's states, or
                  anybody's names and conditions). */}
              <SponsorMap handle={p.handle} signedIn={signedIn} />
            </>
          )}
        </div>
      </div>
    </article>
  )
}
