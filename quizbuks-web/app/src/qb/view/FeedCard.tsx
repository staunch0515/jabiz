import { cn } from '@jabiz/ui'
import { Banknote, Gift, Share, Ticket, Users, type LucideIcon } from 'lucide-react'
import { KudosIcon } from './icons'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatKudos } from '../kudos'
import type { FeedCard, RewardMethod } from '../play'
import { sponsorPagePath } from '../page'
import { Link } from '../router'
import { LazyImage } from './LazyImage'
import { QBVIEW } from './messages'
import { SponsorPicture } from './SponsorPicture'
import { VideoPlayer } from './VideoPlayer'
import { VideoPoster } from './VideoPoster'
import { useVideoFailed } from '../videoFailures'
import { useFirstVertical } from '../videoShape'
import { postAge } from './postAge'
import { OpenTimeText } from './OpenTimeText'
import { prizeOf } from './prize'
import { Phrases } from '../phrases/Phrases'

/** The icon of each way a reward is paid (Q34): on the cards, the quiz's page and the home's reward menu. */
export const REWARD_METHOD_ICONS: Record<RewardMethod, LucideIcon> = {
  PLATFORM: KudosIcon,
  SPONSOR_CASH: Banknote,
  OFFLINE_REDEEM: Gift,
  DIGITAL_PRIZE: Ticket,
}

type Translate = (key: string, options?: Record<string, unknown>) => string

/**
 * What passing earns, as the home's post says it (board ①) and the video mode after it (board ⑤): a prize by its name
 * (the first sentence of what the sponsor wrote of it, decision 1 of 2026-12-03) and what it is worth; the Kudos
 * otherwise; a survey what answering earns. Q123e: cash is "现金奖励 · 值 N 学分", as a prize by its name. `after` is
 * what follows the name and is never cut: the worth, and an entry fee (Q88b).
 */
export function rewardParts(card: FeedCard, t: Translate): { reward: string; after: string[] } {
  const survey = card.kind === 'SURVEY'
  const prize = prizeOf(card) ?? (!survey && card.rewardMethod === 'SPONSOR_CASH' ? t('feed.cashReward') : null)
  // ⑦c: a quiz that pays nothing (the official study quizzes) says no amount, never "最高 0 学分".
  if (!prize && !paysSomething(card.maxReward)) return { reward: '', after: [] }
  const reward = survey ? t('feed.surveyReward', { amount: formatKudos(card.maxReward) })
    : prize ?? t('feed.upTo', { amount: formatKudos(card.maxReward) })
  const after = [
    prize ? t('feed.prizeValue', { amount: formatKudos(card.maxReward) }) : null,
    card.entryFee ? t('feed.entryFee', { amount: formatKudos(card.entryFee) }) : null,
  ].filter((part): part is string => !!part)
  return { reward, after }
}

/** Whether the most a quiz pays is more than nothing (⑦c: no "最高 0 学分"). */
export function paysSomething(maxReward: unknown): boolean {
  const amount = Number(maxReward ?? 0)
  return Number.isFinite(amount) && amount > 0
}

/**
 * ① (decision 2 of 2026-12-03), and ⑤ after it: what passing lights, the node the quiz is bound to while not yet lit and
 * the achievement it grants ("点亮 1 个技能点 · 成就「古树茶寻访者」"); empty when nothing.
 */
export function gainsOf(card: FeedCard, t: Translate): string[] {
  return [
    card.gainNodes ? t('feed.gains.nodes', { count: card.gainNodes }) : null,
    card.gainNodes && card.gainAchievement ? t('feed.gains.achievement', { name: card.gainAchievement }) : null,
  ].filter((part): part is string => !!part)
}

/**
 * What passing earns in one line, the same words as the home's post (`rewardParts`): the video mode's reward
 * (board ⑤: "试饮装 · 值 100 学分"); the worth is never cut, the name gives way.
 */
export function RewardText({ card, className }: { card: FeedCard
  /** The look where the default is not readable (Q113c: the video mode's black). */
  className?: string }) {
  const { t } = useTranslation(QBVIEW)
  const { reward, after } = rewardParts(card, t)
  if (!reward) return null
  return (
    <span className={cn('text-foreground flex min-w-0 font-medium', className)} data-testid="feed-card-reward"
      data-entry-fee={card.entryFee || undefined}>
      <span className="min-w-0 truncate" data-testid="feed-card-reward-text">{reward}</span>
      {after.length > 0 && (
        <span className="shrink-0 whitespace-nowrap" data-testid="feed-card-prize-value">&nbsp;· {after.join(' · ')}</span>
      )}
    </span>
  )
}

/** A video's length as a player shows it (m:ss, or h:mm:ss); null when it is not known. */
export function videoLength(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null
  const whole = Math.round(seconds)
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const sec = String(whole % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/**
 * Q127 (②v, ㉑b2): a video's length in words, "1 分 12 秒", "2 分 05 秒", "58 秒"; null when it is not known.
 */
export function videoLengthWords(seconds: number | null | undefined, t: Translate): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null
  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / 60)
  return minutes === 0 ? t('video.seconds', { count: whole })
    : t('video.minutesSeconds', { minutes, seconds: String(whole % 60).padStart(2, '0') })
}

/**
 * "3d", "5h", "Nov 2": the post's age in the interface's language (`postAge`); also the time of a row of the app's
 * other lists (Q113d-1: answered, notifications), with the full time as its title.
 */
export function PostAgeText({ startAt, at, testId = 'feed-card-age', title }: { startAt: string; at: string
  testId?: string
  /** The full time, for whoever points at it. */
  title?: string }) {
  const { t, i18n } = useTranslation(QBVIEW)
  const age = postAge(startAt, at)
  if (!age) return null
  const text = 'unit' in age ? t(`feed.age.${age.unit}`, { count: age.count })
    : new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric',
      ...(age.withYear ? { year: 'numeric' } : {}) }).format(age.date)
  return <time dateTime={startAt} title={title} className="shrink-0" data-testid={testId}>{text}</time>
}

/**
 * Q121a (①), board ⑦e: how long the quiz is open, after the sponsor's name, in the one sentence every page uses
 * (`OpenTimeText`): "长期开放", "还剩 6 天 8 小时" (under a day in the warning colour) or "截止 12月14日".
 */
export function TimeLeftText({ endAt, at }: { endAt: string | null | undefined; at: string | undefined }) {
  if (endAt && !at) return null
  return (
    <span className="shrink-0">
      <span aria-hidden>· </span><OpenTimeText endAt={endAt} now={at} testId="feed-card-left" />
    </span>
  )
}

/**
 * Q127 (①v): a video publication says the day it was published where a quiz says how long it is open: "12月20日", in
 * the reader's own time zone (the year too once it is another year's).
 */
export function PublishedText({ startAt, at, testId = 'feed-card-date', lead = true }: { startAt: string
  /** The reader's now (a time or its milliseconds); the device's when none. */
  at?: string | number
  testId?: string
  /** The "· " before it (after the sponsor's name on a card). */
  lead?: boolean }) {
  const { i18n } = useTranslation(QBVIEW)
  const day = new Date(startAt)
  if (!startAt || Number.isNaN(day.getTime())) return null
  const now = at != null && at !== '' ? new Date(at) : new Date()
  const text = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric',
    ...(day.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }).format(day)
  return (
    <span className="shrink-0">
      {lead && <span aria-hidden>· </span>}<time dateTime={startAt} data-testid={testId}>{text}</time>
    </span>
  )
}

/** The board's mark of what passing lights (①; ⑫'s row too): a burst of eight rays. */
export function GainMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
      className="size-3.5 shrink-0">
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />
    </svg>
  )
}

/**
 * One post of the home (Q113b-1, laid out by board ① in Q121a): the sponsor's picture (40 px) at the left, 8 px from
 * the rest; the first line, the sponsor's name and how long the quiz is still open (`TimeLeftText`), with `menu` (F-S8:
 * blocking) at its right end; the name in bold, whole, with `badge` (the taker's own progress) after it; the
 * introduction in two lines at most; the picture 12 px under it at 16:9 with 16 px corners, its video's length in a
 * corner (a video's place has no cover nor play mark, and its player while `playing`: the home plays the post in the
 * middle of the screen, Q65); then one row 44 px high: the way the reward is paid, what passing earns (a prize by its
 * name and what it is worth), how many passed (「新」 while nobody has) and `share` at its end (no time limit, board ⑦ v290); last, in the brand's colour,
 * what passing lights (a node not yet lit, and the achievement it grants). Three places to tap (§9.3): the sponsor's
 * picture and name to their page; the name, the introduction and the picture to the quiz (`href`; the picture goes to
 * the video mode once Q113c makes it). `onOpen` is told of a tap that opens it. A preview (`href` null) leads nowhere.
 */
export function FeedCardView({ card, href, videoHref, playing = false, badge, video, onOpen, menu, at, share, draftNote }: {
  card: FeedCard
  href: string | null
  /**
   * Q113c (§9.3): where the post's video leads, the full-screen video mode from this post; its picture, and a tap on
   * the video playing on the home, go there (the name and the text still go to the quiz). None: the picture goes to
   * `href`, as without a video.
   */
  videoHref?: string
  playing?: boolean
  /** Q121a (①): the taker's progress ("答题中"), a small tag after the name; none when there is nothing to say. */
  badge?: ReactNode
  /** Q65: the app's own place for the playing video (its one player, given the cover it comes in beside); a plain
      player otherwise. */
  video?: (cover: ReactNode, shape: { vertical: boolean }) => ReactNode
  onOpen?: () => void
  /** F-S8: the app's menu of the card (blocking), at the end of its first line; none in a preview. */
  menu?: ReactNode
  /** The home's now, for how long it is still open; none in a preview. */
  at?: string
  /** The app's way to share the post, at the end of its reward row; none in a preview. */
  share?: ReactNode
  /**
   * A quiz's draft in the Sponsor's preview (S14): its reward and its Takers are its publication's, not yet known; this
   * says so in the reward's place and no count of Takers is shown (not "最高 0 学分 · 0").
   */
  draftNote?: string }) {
  const { t } = useTranslation(QBVIEW)
  const sponsor = card.sponsorCompany ?? card.sponsorName
  const MethodIcon = REWARD_METHOD_ICONS[card.rewardMethod]
  // Q127 (①v): a video alone has a title, a line, its video and the share key: no reward, no count, nothing lit.
  const videoOnly = card.kind === 'VIDEO'
  // F-S15: a video file that failed to play: the cover, and a link to the file.
  const failed = useVideoFailed(card.video)
  // 2026-11-28 (the requester): a post with a video shows no cover of the sponsor's (swapped for the video as it
  // started, it flashed) nor a blank surface: the video's own picture (`VideoPoster`), which its player fades in over
  // once it has its first frame (the stage's `crossFade`), never black. A post without a video, and a video file that
  // failed, keep the cover.
  const plays = !!card.video && !failed
  // 2026-12-24: the video's own shape where the device knows it (a file's metadata, `videoShape`), else the card's
  // flag; taken when the post is first drawn and kept, so that the home never jumps.
  const vertical = useFirstVertical(card.video, card.videoVertical) && !!card.video
  const cover = plays
    ? <VideoPoster player={card.video!} cover={card.cover} whole={vertical} />
    : card.cover
    ? <LazyImage fileId={card.cover} variant="w640" alt=""
      className="absolute inset-0 size-full transition-transform duration-300 group-hover:scale-105" />
    : null
  // 2026-11-30 (the requester): no illustration standing in for a picture; a post with neither a video nor a cover
  // is its words alone (as a post on x.com without media).
  const hasPicture = cover !== null
  const length = card.video && !failed ? videoLength(card.videoDurationSec) : null
  // §9.1: media have 16 px corners. Written out: the brand's theme still squares its radius steps (Q34, which Q113 P2
  // replaces page by page).
  // Q113 §9.3 (x.com, 2026-11-27): a vertical video keeps its shape on the home, 9:16 at most 287 px across (x.com's
  // 285 by 506), at the left; its cover and its player both fill this box, so they are one size.
  const frame = cn('bg-muted border-qb-outline relative mt-3 block w-full overflow-hidden rounded-[16px] border',
    vertical ? 'aspect-[9/16] max-w-[287px]' : 'aspect-video')
  const picture = (
    <span className={cn('group', frame)}>
      {cover}
      {/* No play mark over the video's place (2026-11-28, the requester): said to assistive technology only. */}
      {plays && <span className="sr-only" data-testid="feed-card-video-mark">{t('feed.hasVideo')}</span>}
      {length && (
        <span aria-hidden className="absolute bottom-2 left-2 rounded bg-black/75 px-1 text-[13px] leading-5 text-white tabular-nums"
          data-testid="feed-card-length">{length}</span>
      )}
    </span>
  )
  // Q64, Q66: the sponsor's page, when it is published (the app's own route; the preview leads nowhere).
  const sponsorPage = href && card.sponsorHandle ? sponsorPagePath(card.sponsorHandle) : null
  // The Sponsor's round picture (the official Sponsor's too, the requester 2026-12-15); a blank name
  // falls back to the quiz's for the letter (never an empty circle).
  const avatar = <SponsorPicture avatar={card.sponsorAvatar}
    name={sponsor?.trim() ? sponsor : card.name} />
  // ①: the name whole on a line of its own, the progress tag after it; the introduction under it, two lines at most.
  const text = (
    <>
      <span className="block font-bold" data-testid="feed-card-name">
        <Phrases>{card.name}</Phrases>
        {badge && <>{' '}<span className="bg-warning/10 text-warning ml-0.5 inline-block rounded-full px-2 align-[2px] text-[12px] leading-[18px] font-bold"
          data-testid="feed-card-badge">{badge}</span></>}
      </span>
      {/* An ordinary space between them, which a screen reader keeps (the lines are blocks, the name is read apart). */}
      {card.introLead && <>{' '}<span className="line-clamp-2" data-testid="feed-card-intro">{card.introLead}</span></>}
    </>
  )
  // The text is a target of its own (§9.3): 2 px above and below make even one line 24 px tall (WCAG 2.5.8), and the
  // margin under it gives the 2 px back.
  const textClass = 'mt-0.5 -mb-0.5 block py-0.5 text-[15px] leading-[21px] break-words'
  const { reward, after } = videoOnly ? { reward: '', after: [] } : rewardParts(card, t)
  const gains = videoOnly ? [] : gainsOf(card, t)
  // ①v: a video has no start page; its words open the video mode on it, as its picture does.
  const textHref = videoOnly && videoHref && plays ? videoHref : href
  return (
    <li className="border-border flex gap-2 border-b px-4 pt-3" data-testid="feed-card" data-publication={card.publicationId}
      data-kind={card.kind}
      data-video={plays || undefined} data-playing={(plays && playing) || undefined}>
      {sponsorPage
        ? <Link to={sponsorPage} className="h-fit shrink-0 rounded-full" data-testid="feed-card-avatar"
          aria-label={t('feed.sponsorPage', { name: sponsor ?? '' })}>{avatar}</Link>
        : <span className="shrink-0" data-testid="feed-card-avatar">{avatar}</span>}
      <div className={cn('relative min-w-0 flex-1', gains.length === 0 && 'pb-1')}>
        {/* P6 (board ①): the first row is the "···" button's 28 px, the names in its middle, so the pill over the
            first post covers this row only and never its title. */}
        <div className={cn('text-muted-foreground flex h-7 min-w-0 items-center gap-1 text-[15px] leading-5 whitespace-nowrap',
          menu && 'pr-7')} data-testid="feed-card-head">
          {sponsor && (sponsorPage
            // A target of 24 px (WCAG 2.5.8): 4 px more above the line, into the post's own padding, none below (the
            // text's target begins there), so the line stays where it is.
            ? <Link to={sponsorPage} data-testid="feed-card-sponsor"
              className="text-foreground -mt-1 min-w-0 truncate pt-1 font-bold underline-offset-2 hover:underline">{sponsor}</Link>
            : <span className="text-foreground min-w-0 truncate font-bold" data-testid="feed-card-sponsor">{sponsor}</span>)}
          {videoOnly ? <PublishedText startAt={card.startAt} at={at} /> : <TimeLeftText endAt={card.endAt} at={at} />}
        </div>
        {menu && <div className="absolute -top-0.5 -right-2" data-testid="feed-card-menu">{menu}</div>}
        {textHref
          ? <Link to={textHref} data-testid="feed-card-link" onNavigate={onOpen}
            className={cn(textClass, 'focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-[3px]')}>{text}</Link>
          : <span className={textClass}>{text}</span>}
        {plays && playing
          // The cover stays still under the player, which comes in over it once it has its first frame (the stage).
          ? <span className={frame} data-testid="feed-card-playing">
            <span className="absolute inset-0 block" aria-hidden data-testid="feed-card-cover">{cover}</span>
            {video ? video(cover, { vertical }) : <VideoPlayer player={card.video!} autoplay title={t('feed.videoTitle', { name: card.name })}
              className="bg-muted absolute inset-0 size-full overflow-hidden" />}
            {/* Q113c: another site's player takes taps of its own (it is in a frame): a tap anywhere on it opens the
                video mode, whose controls it has (x.com's way). The app's own player (`video`) has the stage's button
                for that (`video/stage.tsx`). */}
            {videoHref && plays && !video && (
              <Link to={videoHref} onNavigate={onOpen} data-testid="feed-card-video-open"
                aria-label={t('feed.openVideoMode', { name: card.name })}
                className="focus-visible:ring-ring absolute inset-0 z-10 block rounded-[16px] outline-none focus-visible:ring-[3px] focus-visible:ring-inset">
                <span className="sr-only">{t('feed.openVideoMode', { name: card.name })}</span>
              </Link>
            )}
          </span>
          : !hasPicture ? null
          : href
            ? <Link to={videoHref && plays ? videoHref : href} data-testid="feed-card-picture" onNavigate={onOpen}
              aria-label={videoHref && plays ? t('feed.openVideoMode', { name: card.name }) : card.name}
              className="block rounded-[16px]">{picture}</Link>
            : picture}
        {/* ①: one row 44 px high; the reward is cut short when long, the counts never. */}
        <div className="flex h-11 min-w-0 items-center gap-1.5 text-[14px] leading-5" data-testid="feed-card-facts">
          {!videoOnly && (draftNote || reward) && <span className="text-qb-reward-foreground flex min-w-0 items-center gap-1.5" data-testid="feed-card-reward"
            data-entry-fee={card.entryFee || undefined}>
            <span className="contents" data-testid="feed-card-method" data-method={card.rewardMethod}>
              <MethodIcon aria-hidden className="size-[18px] shrink-0" />
              <span className="sr-only">{t(`methods.${card.rewardMethod}Short`)}</span>
            </span>
            {card.kind === 'SURVEY' && <span className="sr-only" data-testid="feed-card-survey">{t('feed.survey')}</span>}
            <span className={cn('min-w-0 truncate', draftNote ? 'text-muted-foreground' : 'font-bold')}
              data-testid="feed-card-reward-text">
              {draftNote ?? reward}
            </span>
            {!draftNote && after.length > 0 && (
              // The worth is never cut: the name gives way (Q123e, decision 1).
              <span className="shrink-0 whitespace-nowrap" data-testid="feed-card-prize-value">· {after.join(' · ')}</span>
            )}
          </span>}
          {/* ①e: no reward and nothing lit says so, in grey, in the reward's place; with something lit the row begins
              with who passed. */}
          {!videoOnly && !draftNote && !reward && gains.length === 0 && (
            <span className="text-muted-foreground shrink-0" data-testid="feed-card-no-reward">{t('feed.noReward')}</span>
          )}
          {/* Board ①, ⑦c (v290): nobody has passed yet is a small green tag 「新」, never 👥0. */}
          {!videoOnly && !draftNote && card.passes === 0 && (
            <span className={cn('bg-primary/10 text-primary flex h-5 shrink-0 items-center rounded-full px-[7px] text-[12px] font-bold',
              reward && 'ml-1.5')} data-testid="feed-card-new" role="img" aria-label={t('feed.newQuiz')}>
              <span aria-hidden>{t('feed.newTag')}</span>
            </span>
          )}
          {!videoOnly && !draftNote && card.passes > 0 && (
            <span className={cn('text-muted-foreground flex shrink-0 items-center gap-0.5', reward && 'ml-1.5')}
              data-testid="feed-card-passed"
              role="img" aria-label={t('passed', { count: card.passes })}>
              <Users aria-hidden className="size-3.5" />
              <span className="tabular-nums">{card.passes.toLocaleString()}</span>
            </span>
          )}
          {/* Board ⑦ (v290): the card says no time limit; the start page alone says 「10 分钟」. */}
          {share ? <span className="text-muted-foreground -mr-2 ml-auto shrink-0" data-testid="feed-card-share">{share}</span>
            : <Share aria-hidden className="text-muted-foreground ml-auto size-[18px] shrink-0 opacity-60" />}
        </div>
        {gains.length > 0 && (
          <p className="text-primary -mt-1.5 mb-2.5 flex items-center gap-1 text-[13px] leading-[18px] font-semibold"
            data-testid="feed-card-gains">
            <GainMark />
            <span className="min-w-0">{gains.join(' · ')}</span>
          </p>
        )}
      </div>
    </li>
  )
}
