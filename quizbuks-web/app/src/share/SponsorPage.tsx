import { i18n, useAuth } from '@jabiz/client'
import {
  Button,
  cn,
  PageTabs,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@jabiz/ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Ban, Ellipsis, Flag, LogIn } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sponsorBackground } from '../qb/avatarColour'
import { useBlock } from '../blocks/BlockMenu'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { StickyHead } from '../frame/Header'
import { EntityLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { linkLanguageOf } from '../linkLanguage'
import { APP } from '../messages'
import { FileImage } from '../qb/FileImage'
import { CoverPlaceholder } from '../qb/Illustrations'
import { CARD } from './site/style'
import { readFeed } from '../qb/play'
import { useMainlandChina } from '../qb/region'
import { Link, useLocation } from '../qb/router'
import { ReportSheet, SHEET_CLASS, SheetHandle } from '../report/ReportSheet'
import { QB } from '../qb/messages'
import { readPageProducts, readPagePublications, readPublicSponsorPage, type PublicSponsorPage } from './api'
import { countPageView } from './counting'
import { AboutTab } from './site/AboutTab'
import { ContribTab } from './site/ContribTab'
import { SystemTab } from './site/SystemTab'
import { readPastPublications } from './site/api'
import { publicationFilterOf, siteTabOf, SITE_TABS, type SiteTab } from './site/paths'
import { PublicationsTab, PublicPublications } from './site/PublicationsTab'
import { RecordTab } from './site/RecordTab'
import { ShopTab } from './site/ShopTab'
import { SponsorMap } from './SponsorMap'
import './site/messages'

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

/**
 * The tabs a visitor is offered. Signed in, the boards' six less those still to come; signed out, no 学历 (a record is
 * the caller's own).
 */
export function offeredTabs(signedIn: boolean): SiteTab[] {
  // Signed out: no 学历 (the caller's own) and no 贡献 (its totals are read signed in, qb.app.sponsor-contrib).
  return SITE_TABS.filter((tab) => signedIn || (tab !== 'record' && tab !== 'contrib'))
}

/**
 * A Sponsor's site on the taker's side (T4; boards ㉑ ㉑b ㉑d ㉑e ㉑f ㉑g; Q60's page before it): the Sponsor's picture,
 * name and headline with the ㉓ menu, the banner (the page's cover), and the tabs 学历 · 发布 · 贡献 · 体系 · 商品 · 介绍,
 * each in the address (`?tab=`). For anybody: signed out from the public templates only, without 学历.
 */
export function SponsorPage({ handle, signedIn = false, country = null }: { handle: string; signedIn?: boolean
  country?: string | null }) {
  const { t } = useTranslation(APP)
  // Q73c: in the language chosen on the page (a link's ?lang= first), else the interface's, else the page's main one.
  const [chosen, setChosen] = useState<string | null>(() => linkLanguageOf(window.location.pathname))
  const languages = [chosen, i18n.language.slice(0, 2)].filter((l, i, all): l is string => !!l && all.indexOf(l) === i)
  const page = useQuery({ queryKey: ['qb', 'sponsor-page', handle, languages],
    queryFn: () => readPublicSponsorPage(handle, languages), placeholderData: keepPreviousData })
  const products = useQuery({ queryKey: ['qb', 'sponsor-page-products', handle, languages],
    queryFn: () => readPageProducts(handle, languages), enabled: !!page.data, retry: false,
    placeholderData: keepPreviousData })
  const { path, search } = useLocation()
  // The page's now, fixed while it is open: the lists and their counts agree.
  const [at] = useState(() => new Date().toISOString())
  // Q60c: a view of a page that exists (published), once per page shown; the server counts a visitor once a day.
  const shown = page.data ? page.data.handle : null
  useEffect(() => {
    if (shown) countPageView(shown)
  }, [shown])

  if (page.isPending) return <SitePlaceholder />
  if (page.isError) return <EmptyState titleAs="h1" title={t('sponsorPage.notFound')} data-testid="sponsor-page-error" />
  const p = page.data
  if (!p) {
    return (
      <EmptyState titleAs="h1" title={t('sponsorPage.notFound')} description={t('sponsorPage.notFoundHint')}
        action={{ label: t('sponsorPage.home'), to: '/' }} data-testid="sponsor-page-not-found" />
    )
  }
  const offered = offeredTabs(signedIn)
  const tab = siteTabOf(search, offered)
  const shownIn = p.displayLanguage ?? p.language
  const pageLanguages = String(p.languages ?? p.language).split(',').filter(Boolean)
  const avatar = p.logo
    ? <FileImage fileId={p.logo} variant="w256" alt="" className="size-full object-cover" data-testid="sponsor-page-logo" />
    : <span aria-hidden data-testid="sponsor-initial" className={cn(sponsorBackground(p.company),
      'text-qb-avatar-foreground flex size-full items-center justify-center text-xl font-bold')}>
      {Array.from(p.company)[0] ?? ''}</span>
  return (
    <article className="flex flex-col" aria-labelledby="sponsor-page-title" data-testid="sponsor-page" data-tab={tab}>
      <EntityLead id="sponsor-page-title" avatar={avatar} name={p.company}
        note={<span lang={shownIn} data-testid="sponsor-page-headline">{p.headline}</span>}
        actions={signedIn ? <SiteMenu handle={handle} company={p.company} country={country} at={at} />
          : <SignInButton path={path} />} />
      <div className={cn(CARD, 'bg-muted relative mx-[-2px] mt-3 h-[120px] overflow-hidden')}
        data-testid="sponsor-page-cover-frame">
        {p.cover ? (
          <FileImage fileId={p.cover} variant="w640" alt="" className="absolute inset-0 size-full object-cover"
            data-testid="sponsor-page-cover" />
        ) : <CoverPlaceholder seed={handle} aria-hidden className="absolute inset-0 size-full" />}
        {/* Q73c: the page's languages, over the banner's top right (the boards draw a page in one language). */}
        {pageLanguages.length > 1 && <LanguageChoice offered={pageLanguages} shownIn={shownIn} onChange={setChosen} />}
      </div>
      <div className="-mx-4 mt-3">
        <StickyHead testId="sponsor-page-tabs" tabs={
          <PageTabs label={t('site.tabs')} current={tab} indicator="label"
            tabs={offered.map((key) => ({ key, path: `${path}?tab=${key}`, label: t(`site.tab.${key}`) }))}
            fill className="[&_[data-slot=page-tab-label]]:min-w-0"
            renderLink={(item, props) => <FrameLink to={item.path} replace {...props} data-testid={`site-tab-${item.key}`} />} />
        } />
      </div>
      <div className="-mx-4 flex flex-col" data-testid={`sponsor-page-tab-${tab}`}>
        <SiteTabContent tab={tab} page={p} handle={handle} signedIn={signedIn} country={country} at={at} search={search}
          products={products.isError ? null : products.data} />
      </div>
    </article>
  )
}

function SiteTabContent({ tab, page, handle, signedIn, country, at, search, products }: { tab: SiteTab
  page: PublicSponsorPage; handle: string; signedIn: boolean; country: string | null; at: string; search: string
  products: Parameters<typeof ShopTab>[0]['products'] }) {
  switch (tab) {
    case 'record':
      return <RecordTab handle={handle} company={page.company} country={country} at={at} />
    case 'publications':
      return signedIn
        ? <PublicationsTab handle={handle} country={country} at={at} filter={publicationFilterOf(search)} />
        : <PublicPublications handle={handle} at={at} />
    case 'contrib':
      return <ContribTab handle={handle} at={at} />
    case 'system':
      return signedIn ? <SystemTab handle={handle} company={page.company} country={country} at={at} />
        : <div className="px-4 pt-4"><SponsorMap handle={page.handle} signedIn={false} /></div>
    case 'shop':
      return <ShopTab company={page.company} products={products} />
    case 'about':
      return <AboutTab page={page} handle={handle} signedIn={signedIn} at={at} />
  }
}

function LanguageChoice({ offered, shownIn, onChange }: { offered: string[]; shownIn: string
  onChange: (language: string) => void }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  return (
    <Select value={shownIn} onValueChange={onChange}>
      <SelectTrigger size="sm" className="bg-background/80 text-foreground hover:bg-background dark:bg-background/80 dark:hover:bg-background absolute top-3 right-3 rounded-full shadow-md backdrop-blur" aria-label={t('sponsorPage.language')}
        data-testid="sponsor-page-languages">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {offered.map((language) => (
          <SelectItem key={language} value={language} lang={language} data-testid={`sponsor-page-language-${language}`}>
            {tQb(`languages.${language}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Signed out: signing in, and back to this page (Q60a), a round button at the end of the first row. */
function SignInButton({ path }: { path: string }) {
  const { t } = useTranslation(APP)
  return (
    <Button asChild variant="outline" size="icon" className="size-9 shrink-0 rounded-full">
      <Link to={`/login?next=${encodeURIComponent(path)}`} aria-label={t('public.signIn')} data-testid="public-back">
        <LogIn aria-hidden className="size-[18px]" />
      </Link>
    </Button>
  )
}

/** The page in grey while it is read (⑦d): the head row, the banner, the tabs, three rows. */
function SitePlaceholder() {
  return (
    <Loading className="gap-3" data-testid="sponsor-page-loading">
      <div className="flex items-center gap-2">
        <Bone.Circle className="size-[52px]" />
        <div className="flex flex-1 flex-col gap-1.5"><Bone.Bar width={50} title /><Bone.Bar width={70} /></div>
      </div>
      <Bone.Media className="aspect-auto h-[120px] rounded-[12px]" />
      <div className="flex justify-between gap-3">{Array.from({ length: 6 }, (_, i) => <Bone.Bar key={i} width={12} />)}</div>
      {Array.from({ length: 3 }, (_, i) => <Bone.Bar key={i} width={90 - i * 15} />)}
    </Loading>
  )
}

/**
 * The ··· of the head (㉓, as the start page's): 屏蔽 the Sponsor, 举报. Both act through one of the Sponsor's
 * publications (what a block and a report are about): the first of those going now, else the last ended. Without
 * any, or before the e-mail address is verified, there is no menu.
 */
function SiteMenu({ handle, company, country, at }: { handle: string; company: string; country: string | null
  at: string }) {
  const { t } = useTranslation(APP)
  const { emailVerified } = useAuth()
  const block = useBlock()
  const region = useMainlandChina()
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const about = useQuery({
    queryKey: ['qb', 'sponsor-site', handle, 'menu', at, country],
    queryFn: async () => {
      const live = await readFeed({ at, country, mainlandChina: region.mainlandChina, sponsor: handle,
        includeAnswered: true, limit: 1 })
      if (live.items[0]) return live.items[0].publicationId
      const past = await readPastPublications(handle, at, i18n.language, 0, 1)
      if (past.items[0]) return past.items[0].publicationId
      // Signed out the public list is what there is; signed in the two above cover it.
      const listed = await readPagePublications(handle)
      return listed[0]?.publicationId ?? null
    },
    enabled: emailVerified && !region.pending,
    retry: false,
  })
  const publicationId = about.data ?? null
  if (!emailVerified || !publicationId) return null
  const act = (then: () => void) => () => {
    setOpen(false)
    then()
  }
  return (
    <>
      <Button type="button" variant="ghost" size="icon" className="text-muted-foreground size-9 shrink-0 rounded-full"
        aria-label={t('site.more')} disabled={block.isPending} onClick={() => setOpen(true)} data-testid="sponsor-page-more">
        <Ellipsis aria-hidden className="size-[18px]" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="sponsor-page-menu">
          <SheetHandle />
          <SheetTitle className="sr-only">{t('site.more')}</SheetTitle>
          <SheetDescription className="sr-only">{company}</SheetDescription>
          <button type="button" className={MENU_ROW}
            onClick={act(() => block.mutate({ publicationId, kind: 'SPONSOR' }))} data-testid="sponsor-page-menu-block">
            <Ban aria-hidden className="size-[22px] shrink-0" />
            <span className="truncate">{t('shorts.menu.block', { name: company })}</span>
          </button>
          <button type="button" className={cn(MENU_ROW, 'text-destructive')} onClick={act(() => setReporting(true))}
            data-testid="sponsor-page-menu-report">
            <Flag aria-hidden className="size-[22px] shrink-0" />
            {t('shorts.menu.report')}
          </button>
          <Button type="button" variant="outline" className="mt-3 h-12 w-full rounded-full text-[16px] font-bold"
            onClick={() => setOpen(false)} data-testid="sponsor-page-menu-cancel">{t('report.cancel')}</Button>
        </SheetContent>
      </Sheet>
      <ReportSheet publicationId={publicationId} sponsor={company} open={reporting} onOpenChange={setReporting} />
    </>
  )
}

/** A row of the ㉓ menu: 56 px, 16/700, a 22 px icon. */
const MENU_ROW = 'flex h-14 w-full items-center gap-3 text-left text-[16px] font-bold'
