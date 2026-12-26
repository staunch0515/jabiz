import { readPublicationProducts } from './api'
import { quizProducts } from '../qb/products'
import { countProductClick } from './counting'
import { ProductCards } from '../qb/view/ProductCards'
import { QBVIEW } from '../qb/view/messages'
import { entryInfo, i18n, type EntryInfo } from '@jabiz/client'
import { EmptyState } from '../frame/EmptyState'
import { signInOrder } from '../signin'
import { signInWays, waysPhrase } from './signInWays'
import { Button, cn, oidcProviderName, PageState, useOidcProviders, type OidcProvider } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { useDuration } from '../qb/view/PublicationContent'
import { formatKudos } from '../qb/kudos'
import { sponsorPagePath } from '../qb/page'
import { QB } from '../qb/messages'
import { canGoBack, Link, navigate, useLocation } from '../qb/router'
import type { FeedCard } from '../qb/play'
import { ShortsViewer } from '../shorts/ShortsViewer'
import { ChevronRight, Play } from 'lucide-react'
import { useMemo } from 'react'
import { trustedPlayer } from '../qb/video'
import { PublishedText, videoLength, videoLengthWords } from '../qb/view/FeedCard'
import { VideoPoster } from '../qb/view/VideoPoster'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { InAppBrowserNotice } from '../install'
import { readSharedPublication, sharePath, type SharedPublication } from './share'
import { useMainlandChina } from '../qb/region'
import { FileImage } from '../qb/FileImage'

/**
 * A publication's share link before signing in (Q15; docs/quizbuks/plans/Q15-share-link.md): what the quiz is, from
 * the public template, its sponsor as a row of its own (board ②c, v265: to their page ㉑h), and one button to the
 * sign-in page (㉞b), which leads back here after signing in, where the app's own page takes over. No loose text links
 * (the mailed link's form and "sign in with a password" were here before; a password is offered on ㉞b after the
 * address, ㉞c).
 */
export function SharePage({ publicationId }: { publicationId: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const duration = useDuration()
  // F-S11: asked from mainland China, a quiz with a video that cannot be played there says so instead.
  const region = useMainlandChina()
  // Q115: the cover in the interface's language, where the card has one.
  const language = i18n.language.slice(0, 2)
  const shared = useQuery({ queryKey: ['qb', 'share', publicationId, region.mainlandChina, language],
    queryFn: () => readSharedPublication(publicationId, region.mainlandChina), enabled: !region.pending })
  // Q60b: the products the sponsor shows with the quiz; quietly none when they cannot be read.
  const products = useQuery({ queryKey: ['qb', 'publication-products', publicationId, language],
    queryFn: () => readPublicationProducts(publicationId), enabled: !!shared.data, retry: false })
  const { t: tView } = useTranslation(QBVIEW)
  // Signing in by a mailed link is the entry's (QB_APP_EMAIL_LINK): off, the password only.
  const entry = useQuery({ queryKey: ['qb', 'entry'], queryFn: () => entryInfo(), staleTime: Infinity })
  // ②c: the line under the button names the ways ㉞b offers now, in its order (the same order and providers as there).
  const providers = useOidcProviders()
  const hint = useSignInHint(entry.data, providers)
  const here = sharePath(publicationId)
  const signIn = `/login?next=${encodeURIComponent(here)}`

  if (shared.isPending || entry.isPending) return <PageState kind="loading" />
  if (shared.isError) return <PageState kind="error" description={tQb('failed')} />
  const p = shared.data
  // ⑦c rule 1 (as ㉕+c): a title saying how things are, one sentence, one button across the row; no underlined link.
  if (!p) {
    return (
      <EmptyState titleAs="h1" title={t('share.notFound')} description={t('share.notFoundHint')}
        action={{ label: t('share.home'), to: '/login', testId: 'share-sign-in' }} data-testid="share-not-found" />
    )
  }
  if (p.regionBlocked) {
    return (
      <EmptyState titleAs="h1" title={t('share.regionUnavailable')} description={t('share.regionUnavailableHint')}
        action={{ label: t('share.home'), to: '/login', testId: 'share-sign-in' }} data-testid="share-region-unavailable" />
    )
  }
  if (p.kind === 'VIDEO') return <SharedVideo publication={p} />
  const survey = p.kind === 'SURVEY'
  return (
    <article className="flex flex-col gap-6" aria-labelledby="share-title" data-testid="share">
      {/* Shared in WeChat or LINE, the link opens inside it: the way out to the phone's browser first (Q50). */}
      <InAppBrowserNotice />
      {/* Q115: the cover, a public file while the quiz is live and public; none without one (C11). */}
      {p.cover && (
        <span className="bg-muted border-qb-outline relative block aspect-video w-full overflow-hidden rounded-[16px] border"
          data-testid="share-cover">
          <FileImage fileId={p.cover} variant="w640" alt="" publicFile className="absolute inset-0 size-full" />
        </span>
      )}
      <header className="flex flex-col gap-1">
        {/* ⑦ TextRules: a publication has one quiz; its title is the publication's alone, never the quiz's again. */}
        <h1 id="share-title" className="text-xl font-semibold">{p.name}</h1>
      </header>
      {p.sponsorCompany && <SponsorRow company={p.sponsorCompany} handle={p.sponsorHandle ?? null}
        avatar={p.sponsorAvatar ?? null} />}
      {/* ②c: one row a fact, the grey label at the left and the bold value at the right, thin lines between, no
          box; the values written as on ② (the deadline "1月31日 20:00"). */}
      <dl className={cn('-mx-4 flex flex-col', p.sponsorCompany && '-mt-4')} data-testid="share-facts">
        {[
          ...(survey ? [{ key: 'kind', label: t('detail.kind'), value: t('detail.survey') }] : []),
          { key: 'questions', label: t('detail.questions'), value: p.pickCount != null
            // The text of the quiz's own page (namespace qbview), the same words wherever takers see the draw.
            ? tView('detail.pickCount', { count: p.pickCount, total: p.questionCount })
            : tView('detail.questionCount', { count: p.questionCount }) },
          { key: 'timeLimit', label: t('detail.timeLimit'), value: duration(p.timeLimitSec) },
          { key: 'maxReward', label: survey ? t('detail.surveyReward') : t('detail.maxReward'),
            value: formatKudos(p.maxReward) },
          { key: 'endAt', label: t('detail.endAt'), value: deadline(p.endAt, i18n.language) },
        ].map((fact) => (
          <div key={fact.key} className="border-border flex min-h-12 items-center gap-3 border-b px-4 text-[15px]"
            data-testid={`share-fact-${fact.key}`}>
            <dt className="text-muted-foreground flex-1">{fact.label}</dt>
            <dd className="text-right font-bold">{fact.value}</dd>
          </div>
        ))}
      </dl>
      <ProductCards products={quizProducts(products.data)}
        title={tView('products.related')} testId="share-products" onOpen={countProductClick} />
      {/* ②c: one full-width main button to ㉞b and back here, the ways of signing in under it in grey. */}
      <section className="flex flex-col gap-2" data-testid="share-start">
        <Button asChild className="bg-foreground text-background hover:bg-foreground/90 h-12 w-full rounded-full text-base font-bold">
          <Link to={signIn} data-testid="share-sign-in-start">{t('share.signInToStart')}</Link>
        </Button>
        {hint && (
          <p className="text-muted-foreground text-center text-[13px] leading-normal" data-testid="share-sign-in-hint">
            {hint}</p>
        )}
      </section>
    </article>
  )
}

/**
 * Q127 (②v): a video publication's share link before signing in: the title and its line, the sponsor's row, the video
 * (▶ over its picture, its length at the corner), its length and the day it was published, and one main button that
 * opens the video mode on it. Watching without an account is not recorded; the line under the button says what signing in adds.
 */
function SharedVideo({ publication: p }: { publication: SharedPublication }) {
  const { t } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  const { path, search } = useLocation()
  const player = trustedPlayer(p.video ?? null)
  // ②v: the picture and the button both open the video mode (⑤v) on this video; the address says so, so that the
  // phone's back closes it.
  const watching = !!player && new URLSearchParams(search).get('watch') === '1'
  const watch = () => navigate(`${path}?watch=1`)
  const close = () => {
    if (canGoBack()) window.history.back()
    else navigate(path, { replace: true })
  }
  const vertical = p.videoVertical === true || (p.videoVertical as unknown) === 'true'
  const card = useMemo((): FeedCard => ({
    publicationId: p.publicationId, name: p.name, quizTitle: p.quizTitle, introLead: p.introLead ?? null,
    cover: null, video: p.video ?? null, watchRequired: false,
    videoDurationSec: p.videoDurationSec == null ? null : Number(p.videoDurationSec), videoVertical: vertical,
    quizId: null, kind: 'VIDEO', viewedAt: null, maxReward: 0, rewardMethod: 'PLATFORM', digitalDelivery: null,
    digitalDescription: null, completions: 0, passes: 0, sponsorName: null, sponsorCompany: p.sponsorCompany,
    sponsorAvatar: p.sponsorAvatar ?? null, sponsorCountry: null, startAt: p.startAt, endAt: p.endAt, timeLimitSec: 0,
    questionCount: 0, pickCount: null, entryFee: 0, fullScore: 0, sponsorHandle: p.sponsorHandle ?? null,
  }), [p, vertical])
  const length = videoLength(p.videoDurationSec)
  const words = videoLengthWords(p.videoDurationSec == null ? null : Number(p.videoDurationSec), tView)
  const box = cn('bg-muted border-qb-outline relative block w-full overflow-hidden rounded-[16px] border',
    vertical ? 'mx-auto aspect-[9/16] max-w-[287px]' : 'aspect-video')
  return (
    <article className="flex flex-col gap-6" aria-labelledby="share-title" data-testid="share" data-kind="VIDEO">
      <InAppBrowserNotice />
      <header className="flex flex-col gap-1.5">
        <h1 id="share-title" className="text-2xl leading-tight font-bold">{p.name}</h1>
        {p.introLead && <p className="text-muted-foreground text-[15px] leading-normal" data-testid="share-lead">{p.introLead}</p>}
      </header>
      {p.sponsorCompany && <SponsorRow company={p.sponsorCompany} handle={p.sponsorHandle ?? null}
        avatar={p.sponsorAvatar ?? null} />}
      {player && (
        <button type="button" className={box} onClick={watch} aria-label={t('share.watchVideo')} data-testid="share-video">
          <VideoPoster player={player} cover={null} whole={vertical} frame />
          <span aria-hidden className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white">
            <Play className="size-6 fill-current" />
          </span>
          {length && (
            <span aria-hidden className="absolute bottom-2 left-2 rounded bg-black/75 px-1 text-[13px] leading-5 text-white tabular-nums"
              data-testid="share-video-length">{length}</span>
          )}
        </button>
      )}
      <dl className="-mx-4 -mt-2 flex flex-col" data-testid="share-facts">
        {words && (
          <div className="border-border flex min-h-12 items-center gap-3 border-b px-4 text-[15px]" data-testid="share-fact-length">
            <dt className="text-muted-foreground flex-1">{t('share.videoLength')}</dt>
            <dd className="text-right font-bold">{words}</dd>
          </div>
        )}
        <div className="border-border flex min-h-12 items-center gap-3 border-b px-4 text-[15px]" data-testid="share-fact-published">
          <dt className="text-muted-foreground flex-1">{t('share.published')}</dt>
          <dd className="text-right font-bold"><PublishedText startAt={p.startAt} testId="share-published" lead={false} /></dd>
        </div>
      </dl>
      <section className="flex flex-col gap-2" data-testid="share-start">
        <Button type="button" disabled={!player} onClick={watch} data-testid="share-watch"
          className="bg-foreground text-background hover:bg-foreground/90 h-12 w-full rounded-full text-base font-bold">
          {t('share.watchVideo')}
        </Button>
        <p className="text-muted-foreground text-center text-[13px] leading-normal" data-testid="share-sign-in-hint">
          {t('share.signInForMore')}</p>
      </section>
      {/* The video mode over the page, on this one video: watching without an account is not recorded. */}
      {watching && (
        <ShortsViewer cards={[card]} startId={card.publicationId} onClose={close} exposure={false}
          title={t('shorts.videoTitle')} onDetails={close} onBlocked={close} />
      )}
    </article>
  )
}

/** ②c: the sponsor as a row across the column (40 px initial, "Sponsor" over the name, ›), to their page (㉑h). */
function SponsorRow({ company, handle, avatar }: { company: string; handle: string | null; avatar: string | null }) {
  const { t } = useTranslation(APP)
  const body = (
    <>
      {/* The sponsor's own avatar, read without a session; their initial when they have none (2026-12-16). */}
      <SponsorPicture avatar={avatar} name={company} className="text-base" publicFile />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-muted-foreground text-[13px]">{t('share.sponsor')}</span>
        <span className="truncate text-base font-bold" data-testid="share-sponsor-name">{company}</span>
      </span>
    </>
  )
  const classes = 'text-foreground border-border -mx-4 flex min-h-[60px] items-center gap-3 border-y px-4 no-underline'
  return handle ? (
    <Link to={sponsorPagePath(handle)} className={classes} data-testid="share-sponsor">
      {body}
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  ) : <div className={classes} data-testid="share-sponsor">{body}</div>
}

/** A deadline as ② writes it: "1月31日 20:00", "January 31 at 20:00" (the month in words, the time on 24 hours). */
function deadline(time: string, language: string): string {
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23' }).format(date)
}

/**
 * ②c: "用邮箱、Google、Facebook、LINE 或通行密钥登录；有密码的，输入邮箱后可改用密码" — the ways ㉞b offers now (the
 * entry's mailed link and passkeys, the providers offered to it), in its order for the language; the password's half
 * where the address leads to it (the one "continue"). Null when there is none to name.
 */
function useSignInHint(entry: EntryInfo | undefined, providers: readonly OidcProvider[]): string | null {
  const { t, i18n: { language } } = useTranslation(APP)
  if (!entry) return null
  const unified = !!entry.unifiedSignIn
  const ways = signInWays(signInOrder(language, unified), { unified, emailLink: !!entry.emailLink,
    providers: providers.map((p) => oidcProviderName(p)).filter((name): name is string => !!name),
    passkey: !!entry.passkeys })
  if (ways.length === 0) return null
  const names = ways.map((way) => way.kind === 'email' ? t('share.ways.email')
    : way.kind === 'passkey' ? t('share.ways.passkey') : way.name)
  const password = unified && ways.some((way) => way.kind === 'email')
  return t('share.ways.signInWith', { ways: waysPhrase(names, language) }) + (password ? t('share.ways.password') : '')
}
