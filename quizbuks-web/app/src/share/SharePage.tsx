import { readPublicationProducts } from './api'
import { formatWhen } from '../qb/when'
import { quizProducts } from '../qb/products'
import { countProductClick } from './counting'
import { ProductCards } from '../qb/view/ProductCards'
import { QBVIEW } from '../qb/view/messages'
import { entryInfo, i18n } from '@jabiz/client'
import { Button, cn, DescriptionList, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { useDuration } from '../qb/view/PublicationContent'
import { formatKudos } from '../qb/kudos'
import { sponsorPagePath } from '../qb/page'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'
import { ChevronRight } from 'lucide-react'
import { sponsorBackground } from '../qb/avatarColour'
import { InAppBrowserNotice } from '../install'
import { readSharedPublication, sharePath } from './share'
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
    queryFn: () => readSharedPublication(publicationId, region.mainlandChina, language), enabled: !region.pending })
  // Q60b: the products the sponsor shows with the quiz; quietly none when they cannot be read.
  const products = useQuery({ queryKey: ['qb', 'publication-products', publicationId],
    queryFn: () => readPublicationProducts(publicationId), enabled: !!shared.data, retry: false })
  const { t: tView } = useTranslation(QBVIEW)
  // Signing in by a mailed link is the entry's (QB_APP_EMAIL_LINK): off, the password only.
  const entry = useQuery({ queryKey: ['qb', 'entry'], queryFn: () => entryInfo(), staleTime: Infinity })
  const here = sharePath(publicationId)
  const signIn = `/login?next=${encodeURIComponent(here)}`

  if (shared.isPending || entry.isPending) return <PageState kind="loading" />
  if (shared.isError) return <PageState kind="error" description={tQb('failed')} />
  const p = shared.data
  if (!p) {
    return (
      <PageState kind="notFound" titleAs="h1" title={t('share.notFound')} description={t('share.notFoundHint')}
        action={<Link to="/login" className="text-primary text-sm underline" data-testid="share-sign-in">
          {t('share.home')}</Link>} />
    )
  }
  if (p.regionBlocked) {
    return (
      <PageState kind="notFound" titleAs="h1" title={t('share.regionUnavailable')}
        description={t('share.regionUnavailableHint')} data-testid="share-region-unavailable"
        action={<Link to="/login" className="text-primary text-sm underline">{t('share.home')}</Link>} />
    )
  }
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
        <h1 id="share-title" className="text-xl font-semibold">{p.name}</h1>
        {p.quizTitle !== p.name && <p className="text-muted-foreground text-sm">{p.quizTitle}</p>}
      </header>
      {p.sponsorCompany && <SponsorRow company={p.sponsorCompany} handle={p.sponsorHandle ?? null} />}
      <DescriptionList data-testid="share-facts" items={[
        ...(survey ? [{ key: 'kind', label: t('detail.kind'), value: t('detail.survey') }] : []),
        { key: 'questions', label: t('detail.questions'), value: p.pickCount != null
          // The text of the quiz's own page (namespace qbview), the same words wherever takers see the draw.
          ? tView('detail.pickCount', { count: p.pickCount, total: p.questionCount }) : p.questionCount },
        { key: 'timeLimit', label: t('detail.timeLimit'), value: duration(p.timeLimitSec) },
        { key: 'maxReward', label: survey ? t('detail.surveyReward') : t('detail.maxReward'),
          value: formatKudos(p.maxReward) },
        { key: 'endAt', label: t('detail.endAt'), value: formatWhen(p.endAt) },
      ]} />
      <ProductCards products={quizProducts(products.data)}
        title={tView('products.related')} testId="share-products" onOpen={countProductClick} />
      {/* ②c: one full-width main button to ㉞b and back here, the ways of signing in under it in grey. */}
      <section className="flex flex-col gap-2" data-testid="share-start">
        <Button asChild className="bg-foreground text-background hover:bg-foreground/90 h-12 w-full rounded-full text-base font-bold">
          <Link to={signIn} data-testid="share-sign-in-start">{t('share.signInToStart')}</Link>
        </Button>
        {entry.data?.emailLink && (
          <p className="text-muted-foreground text-center text-[13px] leading-normal" data-testid="share-sign-in-hint">
            {t('share.signInHint')}</p>
        )}
      </section>
    </article>
  )
}

/** ②c: the sponsor as a row across the column (40 px initial, "Sponsor" over the name, ›), to their page (㉑h). */
function SponsorRow({ company, handle }: { company: string; handle: string | null }) {
  const { t } = useTranslation(APP)
  const body = (
    <>
      <span aria-hidden className={cn(sponsorBackground(company),
        'text-qb-avatar-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-base font-bold')}>
        {Array.from(company)[0] ?? ''}</span>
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
