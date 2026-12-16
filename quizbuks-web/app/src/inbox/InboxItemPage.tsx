import { i18n } from '@jabiz/client'
import { Button, MarkdownView, PageState } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dayText, daysLeft } from '../frame/days'
import { useClaimHead } from '../frame/Header'
import { EntityLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { brandNameIn } from '../qb/sponsorShown'
import { BrandMark } from '../qb/BrandMark'
import { CoverBlank } from '../qb/view/CoverBlank'
import { formatKudos } from '../qb/kudos'
import { paysSomething } from '../qb/view/FeedCard'
import { pickText } from '../qb/legal'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { readPublication, type PublicationView } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { LazyImage } from '../qb/view/LazyImage'
import { inboxOriginal, INBOX_PATH, INBOX_QUERY, markItem, readInboxItem, targetOf, type InboxItem, type ItemKind } from './api'
import './messages'
import { prizeOf } from '../qb/view/prize'

/** The near-black button across the page (⑪e ⑪f ⑪g). */
const GO = 'bg-foreground text-background hover:bg-foreground/90 h-12 w-full rounded-full text-base font-bold'

/** ⑪f: what passing the notice's quiz offers and how long it is open ("门票 1 张 · 值 300 学分 · 还剩 28 天"). */
export function offerLine(publication: Pick<PublicationView, 'maxReward' | 'redeemDescription' | 'digitalDescription'
  | 'rewardMethod' | 'endAt' | 'prizeName'>, at: string, t: (key: string, options?: Record<string, unknown>) => string): string {
  const amount = paysSomething(publication.maxReward) ? formatKudos(publication.maxReward) : ''
  // Q123e: the prize by its name.
  const offer = prizeOf(publication)
  const worth = offer && amount ? t('history.row.worth', { name: offer, amount })
    : amount ? t('history.row.upTo', { amount }) : ''
  const left = Number.isFinite(Date.parse(publication.endAt))
    ? t('history.row.daysLeft', { count: daysLeft(publication.endAt, at) }) : ''
  return [worth, left].filter(Boolean).join(' · ')
}

/** ⑪f: the notice's quiz as a small card (its cover 96 × 54, its name, what it offers), leading to its start page. */
function PublicationCard({ publicationId, at }: { publicationId: string; at: string }) {
  const { t } = useTranslation(APP)
  const publication = useQuery({ queryKey: ['qb', 'inbox-publication', publicationId],
    queryFn: () => readPublication({ publicationId, at, country: null }), retry: false })
  const found = publication.data
  if (!found) return null
  return (
    <Link to={`/p/${encodeURIComponent(publicationId)}`} data-testid="inbox-item-publication"
      className="border-border text-foreground flex gap-3 rounded-[14px] border p-2.5">
      <span className="bg-muted relative h-[54px] w-24 shrink-0 overflow-hidden rounded-[8px]">
        {found.cover
          ? <LazyImage fileId={found.cover} variant="w320" alt="" className="absolute inset-0 size-full" />
          : <CoverBlank className="absolute inset-0 size-full" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="truncate text-[15px] font-bold">{found.name}</span>
        <span className="text-muted-foreground text-[13px]">{offerLine(found, at, t)}</span>
      </span>
    </Link>
  )
}

/**
 * The first row: who it is from, and when. A Sponsor's item (its notice, its prize, its reply, and the platform's
 * announcements, which come from the official Sponsor as any Sponsor's, v277 ⑪e) is that Sponsor's picture, company
 * and mini site; only the system's own messages, from no Sponsor, are the product's mark.
 */
function Lead({ item, at }: { item: InboxItem; at: string }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const sponsor = !!item.sponsorName || item.sender === 'SPONSOR'
  const day = dayText(item.at, at, language, t('history.row.today'))
  const until = item.expiresAt ? t('inbox.note.validUntil', { date: dayText(item.expiresAt, at, language, t('history.row.today')) }) : null
  const publication = useQuery({ queryKey: ['qb', 'inbox-publication', item.publicationId],
    queryFn: () => readPublication({ publicationId: item.publicationId!, at, country: null }),
    enabled: sponsor && !item.sponsorHandle && !!item.publicationId, retry: false })
  const handle = item.sponsorHandle ?? publication.data?.sponsorHandle
  if (!sponsor) {
    const brand = brandNameIn(i18n.language)
    return (
      <EntityLead square name={brand} to="/about" id="inbox-item-head"
        avatar={<span className="bg-primary text-primary-foreground flex size-full items-center justify-center"><BrandMark className="size-8" /></span>}
        note={[t('inbox.official'), day].join(' · ')} />
    )
  }
  const name = item.sponsorName ?? t('inbox.fromSponsorUnknown')
  return (
    <EntityLead name={name} to={handle ? sponsorPagePath(handle) : undefined} id="inbox-item-head"
      sponsor={{ avatar: item.sponsorAvatar, name }}
      note={[day, until].filter(Boolean).join(' · ')} />
  )
}

/**
 * One item of the inbox (U-62, U-63; ⑪e ⑪f ⑪g, Q121d): read when opened (the server records the first reading,
 * Q7-14). No bar above it: the first row is who it is from and when; the title, the text, and the way on as a
 * near-black button across the page. QuizBuks's texts are Markdown (`MarkdownView`, no raw HTML); a sponsor's notice
 * is plain text, never rendered, with its quiz as a card and "Challenge" (which records the click before going there).
 * Only an item still in the taker's inbox is found: a withdrawn or expired one is gone (⑪g).
 */
export function InboxItemPage({ kind, id }: { kind: ItemKind; id: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  // ⑪e ⑪f ⑪g: no bar above the page, whatever state it is in (the first row claims it too).
  useClaimHead()
  const [at] = useState(() => new Date().toISOString())
  const item = useQuery({ queryKey: [...INBOX_QUERY, 'item', kind, id], queryFn: () => readInboxItem(kind, id) })
  const marked = useRef(false)
  const read = useMutation({
    mutationFn: () => markItem(kind, id, 'READ'),
    // The badge, and the list too: a taker who goes back before the mark was written has asked for a list that still
    // shows the item unread, and nothing else would ask again (the list is one list for as long as the page stays).
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...INBOX_QUERY, 'unread'] })
      void queryClient.invalidateQueries({ queryKey: [...INBOX_QUERY, 'list'] })
    },
  })
  const click = useMutation({ mutationFn: () => markItem(kind, id, 'CLICK') })
  const found = item.data
  useEffect(() => {
    if (found && !found.readAt && !marked.current) {
      marked.current = true
      read.mutate()
    }
  }, [found, read])

  if (item.isPending) {
    // ⑦d: the first row's and the text's shapes, not a spinner.
    return (
      <Loading>
        <div className="flex items-center gap-2">
          <Bone.Circle className="size-[52px]" />
          <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={50} title /><Bone.Bar width={35} /></div>
        </div>
        <div className="mt-5 flex flex-col gap-2"><Bone.Bar width={80} title /><Bone.Bar /><Bone.Bar width={90} /></div>
      </Loading>
    )
  }
  if (item.isError) {
    return <PageState kind="error" description={problemText(item.error)}
      action={<Button variant="outline" onClick={() => void item.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!found) {
    return (
      <section className="flex flex-col items-center gap-2.5 px-2 pt-[120px] text-center" data-testid="inbox-item-gone">
        <BellOff aria-hidden className="text-muted-foreground size-10" strokeWidth={1.6} />
        <h1 className="text-xl font-extrabold" tabIndex={-1} data-slot="page-title">{t('inbox.goneTitle')}</h1>
        <p className="text-muted-foreground text-[15px] leading-relaxed">{t('inbox.goneHint')}</p>
        <Button asChild className={`${GO} mt-[18px]`}>
          <Link to={INBOX_PATH} data-testid="inbox-item-back">{t('inbox.backToInbox')}</Link>
        </Button>
      </section>
    )
  }
  const title = pickText(found.title, i18n.language, inboxOriginal(found))
  const body = pickText(found.body, i18n.language, inboxOriginal(found))
  const target = targetOf(found)
  const notice = found.itemKind === 'BROADCAST' && found.sender === 'SPONSOR'
  const label = notice ? t('inbox.challenge')
    : found.itemKind === 'MESSAGE' && found.action ? t(`inbox.action.${found.action}`) : t('inbox.viewQuiz')
  const go = () => {
    if (!target) return
    // The click is recorded first (Q7-14: a conversion is a start after it); a failure does not keep the taker.
    click.mutate(undefined, { onSettled: () => navigate(target) })
  }
  return (
    <article className="flex flex-col" aria-labelledby="inbox-item-head" data-testid="inbox-item" data-kind={found.itemKind}>
      <Lead item={found} at={at} />
      <h2 id="inbox-item-title" data-testid="inbox-item-title" className="pt-5 text-[22px] leading-[1.35] font-extrabold"
        lang={title.lang}>{title.text}</h2>
      {/* Markdown only for the platform's announcements; a message or a notice carries others' words (review H2). */}
      <div className="pt-3 text-base leading-[1.7]">
        {found.markdown && found.itemKind === 'BROADCAST' && found.sender === 'PLATFORM' ? (
          <MarkdownView text={body.text} lang={body.lang} />
        ) : (
          // A sponsor's text, or a message with a sponsor's publication name, exactly as written: never a link (Q7-10).
          <p className="whitespace-pre-wrap break-words" lang={body.lang} data-testid="inbox-item-plain">{body.text}</p>
        )}
      </div>
      {/* Q68: a sponsor's own message: what to do about it is the Sponsor console's, on a computer. */}
      {found.itemKind === 'MESSAGE' && (found.action === 'CASH' || found.action === 'REDEEM'
        || found.action === 'DIGITAL') && (
        <p className="text-muted-foreground pt-3 text-[15px] leading-5" data-testid="inbox-item-console">{t('mySponsor.consoleHint')}</p>
      )}
      {notice && found.publicationId && <div className="pt-5"><PublicationCard publicationId={found.publicationId} at={at} /></div>}
      {target && (
        <Button className={`${GO} mt-6`} onClick={go} disabled={click.isPending} data-testid="inbox-item-go">{label}</Button>
      )}
    </article>
  )
}
