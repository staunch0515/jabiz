import { Badge, Button, cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Thumbnail } from '../content/ContentImage'
import { SPONSOR } from '../messages'
import { withIssue } from '../qb/issue'
import { QB } from '../qb/messages'
import { QBVIEW } from '../qb/view/messages'
import { checkPublication, type PublicationRow as Publication } from '../publishing/api'
import { missingItems, useMissingText } from '../publishing/missing'
import { publicationPath, PUBLICATIONS_QUERY } from '../publishing/paths'
import { useRewardMethodShort, useVersionName } from '../publishing/naming'
import { CoverBlank } from '../qb/view/CoverBlank'
import { formatKudos } from '../qb/kudos'
import { pickText } from '../qb/legal'
import { useMySponsor } from '../profile/api'
import { Link } from '../qb/router'
import { Row, RowFigure, RowMain, RowMeter, RowWhen, shortDate, shortTime } from './RowList'
import { whenOf, type WhenText } from './when'
import './messages'
import { checkVideoPublication, clock } from '../publishing/video/api'
import { VIDEO_SECTIONS, videoSectionOf } from '../publishing/video/sections'
import { VideoThumb } from '../publishing/video/VideoField'
import '../publishing/video/messages'

/** The figure column's width, the same in every group of S10. */
const FIGURE = 'flex-[0_0_11rem]'

/** The words of a row's time. */
export function useWhenLabel() {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  return (when: WhenText) => {
    switch (when.key) {
      case 'endsToday': return t('rows.when.endsToday', { time: shortTime(when.time, lang) })
      case 'endsInDays': return t('rows.when.endsInDays', { count: when.count })
      case 'open': return t('rows.when.open')
      // Q127: the words of the video's own page (V4), one source.
      case 'whenFull': return t('videoPub.detail.openEnded')
      case 'startsOn': return t('rows.when.startsOn', { date: shortDate(when.date, lang, true) })
      default: return t(`rows.when.${when.key}`, { date: shortDate(when.date, lang) })
    }
  }
}

/**
 * What is left of a publication's prizes (named) or budget, and the share used (S7 and S10, 「试饮装还剩 38 / 50 份」,
 * 「预算还剩 4,580 / 5,000 学分」); a draft's says who waits for it. One wording for both boards.
 */
export function usePublicationLeft() {
  const { t, i18n } = useTranslation(SPONSOR)
  const n = (value: number) => value.toLocaleString(i18n.language)
  return (p: Publication): { text: string | null; used: number | null } => {
    const draft = p.status === 'DRAFT'
    const started = p.status === 'LIVE' || p.status === 'PAUSED' || p.status === 'FUNDS_SHORT' || p.status === 'ENDED'
    const cap = p.budgetCap ?? p.maxSpend
    const prize = p.prizeName?.trim() || null
    // Board S10: a draft has sent nothing; its column says who is waiting for it, when its node is counted.
    return draft
      ? { text: p.waiting ? t('rows.publication.waiting', { count: p.waiting, formatted: n(p.waiting) }) : null, used: null }
      // S-4 (S10): a reward in Kudos is counted against its budget (「预算还剩 4,580 / 5,000 学分」) even when it also caps
      // the winners; prizes by the copies left.
      : p.maxWinners !== null && !(p.rewardMethod === 'PLATFORM' && cap !== null)
      ? { text: prize
        ? t('rows.publication.namedLeft', { prize, left: n(Math.max(0, p.maxWinners - p.winners)), max: n(p.maxWinners) })
        : t('rows.publication.prizesLeft', { left: n(Math.max(0, p.maxWinners - p.winners)), max: n(p.maxWinners) }),
        used: p.maxWinners > 0 ? p.winners / p.maxWinners : null }
      : cap !== null
        ? started
          ? { text: t('rows.publication.budgetLeft', { left: n(Math.max(0, Number(cap) - Number(p.spent))),
            max: formatKudos(cap) }), used: Number(cap) > 0 ? Number(p.spent) / Number(cap) : null }
          : { text: t('rows.publication.budget', { amount: formatKudos(cap) }), used: null }
        : { text: t('rows.publication.paidOut', { amount: formatKudos(p.spent) }), used: null }
  }
}

/**
 * A publication as one row (Q119a, S7 and S10): its quiz's cover, its name (the link to its page) with what needs
 * saying (sent back, wallet too low), its quiz and version and how it rewards; how many answered and passed; what is
 * left of its prize (named) or budget; its time; and its 「···」. Q119p (S10): a draft says what it lacks before it can
 * be submitted (「还差 2 项 · 时间、奖励」, from `QB_PUBLICATION_CHECK`), the node it is bound to and how many wait for it
 * (「23 人在等这一场」).
 */
export function PublicationRowItem(props: { publication: Publication; now: Date; menu?: ReactNode; qr?: ReactNode }) {
  // Q127 (V3): a video publication's row has its own columns (who watched, the Takers booked and left).
  return props.publication.kind === 'VIDEO' ? <VideoRowItem {...props} /> : <QuizRowItem {...props} />
}

/**
 * Q127 (board V3): a video publication as one row — the video's still block with its length (a vertical one upright in
 * the cover's cell), its name, 「曝光视频 · 竖 · 0:48」; 「1,240 人看过」; 「预定 5,000 人 · 还剩 3,760 人」 with the share
 * watched (in the warning colour once under a tenth is left); its time. A draft says what it lacks, as a quiz's does.
 */
function VideoRowItem({ publication: p, now, menu, qr }: { publication: Publication; now: Date; menu?: ReactNode
  qr?: ReactNode }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const whenLabel = useWhenLabel()
  const lang = i18n.language
  const n = (value: number) => value.toLocaleString(lang)
  const when = whenOf(p, now)
  const draft = p.status === 'DRAFT'
  const reviewing = p.status === 'PENDING_REVIEW'
  const started = p.status === 'LIVE' || p.status === 'PAUSED' || p.status === 'FUNDS_SHORT' || p.status === 'ENDED'
  const check = useQuery({
    queryKey: [...PUBLICATIONS_QUERY, 'check', p.publicationId, p.editedAt],
    queryFn: () => checkVideoPublication(p.publicationId),
    enabled: draft,
    staleTime: 60_000,
    retry: false,
  })
  const missing = check.data
    ? VIDEO_SECTIONS.filter((section) => check.data.problems.some((problem) => videoSectionOf(problem.field) === section))
    : null
  const vertical = p.videoVertical === true
  const planned = p.viewsPlanned ?? null
  const views = p.views ?? 0
  const left = planned === null ? null : Math.max(0, planned - Math.min(views, planned))
  const low = started && planned !== null && planned > 0 && left !== null && left * 10 < planned
  const kind = t('videoPub.kind.names.VIDEO')
  return (
    <Row testId="publication-row" data={{ publication: p.publicationId, status: p.status, kind: 'VIDEO' }}>
      <span className="flex h-[72px] w-24 shrink-0 items-center justify-center" data-testid="row-cover">
        {p.video ? <VideoThumb vertical={vertical} durationSec={p.videoDurationSec ?? null}
          className={vertical ? 'h-[72px] w-10' : 'h-[54px] w-24 rounded-[10px]'} />
          : <CoverBlank className="h-[54px] w-24 rounded-[10px]" />}
      </span>
      <RowMain
        title={(
          <Link to={publicationPath(p.publicationId)} data-testid="publication-link"
            className="underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
            {p.name || t('publishing.wizard.newTitle')}
          </Link>
        )}
        badges={<>
          {draft && (p.rejectReason || p.rejectCode) && (
            <Badge variant="destructive" data-testid="publication-sent-back">{t('publishing.list.sentBack')}</Badge>
          )}
          {p.placement === 'LINK_ONLY' && (
            <Badge variant="outline" className="bg-qb-reward/25 text-qb-reward-foreground border-transparent dark:text-foreground"
              data-testid="publication-link-only">{t('rows.publication.linkOnly')}</Badge>
          )}
          {p.status === 'PAUSED' && <Badge variant="outline">{t('rows.publication.paused')}</Badge>}
          {p.fundsShort && (
            <Badge variant="warning" data-testid="publication-funds-short">{t('publishing.list.fundsShort')}</Badge>
          )}
        </>}
        sub={(
          <span data-testid="publication-sub">
            {p.video ? t('videoPub.list.sub', { kind, shape: t(`videoPub.shapesShort.${vertical ? 'vertical' : 'horizontal'}`),
              length: clock(p.videoDurationSec) ?? '' }).replace(/ · $/, '') : t('videoPub.list.subNoVideo', { kind })}
          </span>
        )} />
      {started
        ? <RowFigure testId="publication-answered" className={FIGURE} value={t('videoPub.list.watched', { n: n(views) })} />
        : draft && check.isPending
          ? <div className={cn('flex flex-col gap-1.5', FIGURE)} data-testid="publication-answered"
            data-loading="true" role="status" aria-label={t('rows.publication.draft')}>
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-3 w-28" />
          </div>
          : draft && check.isError
            ? <div className={cn('flex flex-[0_0_8rem] flex-col items-start gap-0.5', FIGURE)}
              data-testid="publication-answered" data-check-failed="true">
              <span className="text-muted-foreground text-sm font-semibold">{t('rows.publication.draft')}</span>
              <span role="alert" className="text-muted-foreground text-xs">{t('rows.publication.checkFailed')}</span>
              <Button variant="outline" size="sm" className="relative z-10 mt-1 h-7 rounded-full px-3 text-xs"
                data-testid="publication-check-retry" onClick={() => void check.refetch()}>{tQb('retry')}</Button>
            </div>
            : draft && missing && missing.length > 0
              ? <RowFigure testId="publication-answered" className={FIGURE}
                value={t('rows.publication.missing', { count: missing.length })}
                label={missing.map((section) => t(`videoPub.list.missing.${section}`)).join(t('rows.publication.itemsJoin'))} />
              : <RowFigure testId="publication-answered"
                className={cn(FIGURE, reviewing ? '' : '[&>span:first-child]:text-muted-foreground [&>span:first-child]:text-sm')}
                value={draft ? (missing ? t('rows.publication.ready') : t('rows.publication.draft'))
                  : reviewing ? t('rows.publication.inReview') : t('rows.publication.notStarted')} />}
      <div className="flex flex-[0_0_14rem] flex-col gap-1.5" data-testid="publication-left" data-low={low ? 'true' : undefined}>
        <span className={cn('text-sm', low && 'text-warning font-bold')}>
          {planned === null ? t('videoPub.list.noPlanned')
            : started ? t('videoPub.list.plannedLeft', { planned: n(planned), left: n(left ?? 0) })
              : t('videoPub.list.planned', { n: n(planned) })}
        </span>
        {started && planned !== null && planned > 0 && (
          <span aria-hidden className="bg-muted block h-1.5 overflow-hidden rounded-full">
            <span className={cn('block h-1.5 rounded-full', low ? 'bg-warning' : 'bg-primary')}
              style={{ width: `${Math.round(Math.min(1, views / planned) * 100)}%` }} />
          </span>
        )}
      </div>
      <RowWhen testId="publication-when" soon={when.soon}>
        {reviewing && p.submittedAt
          ? t('videoPub.list.submittedOn', { date: shortDate(new Date(p.submittedAt), lang) }) : whenLabel(when)}
      </RowWhen>
      {qr !== undefined && (
        <div className="flex flex-[0_0_96px] justify-end" data-testid="publication-qr-column">{qr}</div>
      )}
      {menu}
    </Row>
  )
}

function QuizRowItem({ publication: p, now, menu, qr }: { publication: Publication; now: Date
  /** The row's 「···」 (S10); none where the list does not draw it. */
  menu?: ReactNode
  /** S10q (PUB-LINK-ONLY): the 「二维码」 column, kept on every row of the list (empty but for those only by QR code or
   * link) so the columns line up; none where the list does not draw it. */
  qr?: ReactNode }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { t: tView } = useTranslation(QBVIEW)
  const methodLabel = useRewardMethodShort()
  const versionName = useVersionName()
  const whenLabel = useWhenLabel()
  const leftOf = usePublicationLeft()
  const missingText = useMissingText()
  const lang = i18n.language
  const when = whenOf(p, now)
  const draft = p.status === 'DRAFT'
  const started = p.status === 'LIVE' || p.status === 'PAUSED' || p.status === 'FUNDS_SHORT' || p.status === 'ENDED'
  const check = useQuery({
    queryKey: [...PUBLICATIONS_QUERY, 'check', p.publicationId, p.editedAt],
    queryFn: () => checkPublication(p.publicationId),
    enabled: draft,
    staleTime: 60_000,
    retry: false,
  })
  const missing = check.data ? missingItems(check.data.problems) : null
  const quiz = p.versionLabel ? t('rows.publication.quiz', { title: p.quizTitle, version: versionName(p.versionLabel) })
    : t('rows.publication.noQuiz')
  // In the interface language, else as the map's owner wrote it; the levels are the Sponsor's own (their language).
  const node = p.nodeName ? pickText(p.nodeName, lang, p.treeOriginal).text : ''
  const bound = node ? t('rows.publication.bound', { tree: pickText(p.treeName, lang, p.treeOriginal).text, node }) : null
  const own = useMySponsor().data?.language ?? null
  const left = leftOf(p)
  return (
    <Row testId="publication-row" data={{ publication: p.publicationId, status: p.status }}>
      <span className="h-[54px] w-24 shrink-0 overflow-hidden rounded-[10px]" data-testid="row-cover">
        {p.cover
          ? <Thumbnail fileId={p.cover} width={192} className="size-full" />
          : <CoverBlank className="size-full" />}
      </span>
      <RowMain
        title={(
          <Link to={publicationPath(p.publicationId)} data-testid="publication-link"
            className="underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
            {withIssue(p.name, p, t)}
          </Link>
        )}
        badges={<>
          {draft && (p.rejectReason || p.rejectCode) && (
            <Badge variant="destructive" data-testid="publication-sent-back">{t('publishing.list.sentBack')}</Badge>
          )}
          {p.tiers && p.tiers.length > 0 && (
            // P30 (board S10): 「高级茶客专享」, the levels its 「是我的哪一层」 condition names.
            <Badge variant="outline" className="bg-qb-reward/25 text-qb-reward-foreground border-transparent dark:text-foreground"
              data-testid="publication-tiers">
              {t('rows.publication.tiersOnly', { tiers: p.tiers.map((name) => pickText(name, lang, own).text)
                .join(t('rows.publication.itemsJoin')) })}
            </Badge>
          )}
          {p.placement === 'LINK_ONLY' && (
            // S10q (PUB-LINK-ONLY): 「仅扫码/链接」, drawn as 「高级茶客专享」 is; beside it when both.
            <Badge variant="outline" className="bg-qb-reward/25 text-qb-reward-foreground border-transparent dark:text-foreground"
              data-testid="publication-link-only">{t('rows.publication.linkOnly')}</Badge>
          )}
          {p.status === 'PAUSED' && <Badge variant="outline">{t('rows.publication.paused')}</Badge>}
          {p.fundsShort && (
            <Badge variant="warning" data-testid="publication-funds-short">{t('publishing.list.fundsShort')}</Badge>
          )}
        </>}
        sub={(
          <span data-testid="publication-sub">
            {quiz}
            {draft
              // S10: a draft says the node it is bound to, not yet how it rewards (「还没选知识问答」 alone).
              ? p.versionLabel && bound && <>{' · '}{bound}</>
              : (
                <>
                  {' · '}
                  {/* The test id only on a method other than the platform's, as the list's badge was (Q34b). */}
                  <span data-testid={p.rewardMethod === 'PLATFORM' ? undefined : 'publication-method-badge'}
                    data-method={p.rewardMethod}>
                    {methodLabel(p.rewardMethod)}
                  </span>
                </>
              )}
          </span>
        )} />
      {/* S10: one column width in every group (wide enough for 「还差 3 项」's items without leaving a character alone), so
          「41 人合格」, 「还没开始」 and 「还差 N 项」 line up. 2026-12-15: the Takers who passed, the App's one number. */}
      {started
        ? <RowFigure testId="publication-answered" className={FIGURE}
          value={tView('passed', { count: p.passes })} />
        // P28 (S10-4, ⑦c): until the check answers, a grey placeholder, not 「草稿」.
        : draft && check.isPending
          ? <div className={cn('flex flex-col gap-1.5', FIGURE)} data-testid="publication-answered"
            data-loading="true" role="status" aria-label={t('rows.publication.draft')}>
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-3 w-28" />
          </div>
        // P28 (S10-4, ⑦d): a check that failed says so under 「草稿」, with its own 重试 that asks again.
        : draft && check.isError
          ? <div className={cn('flex flex-[0_0_8rem] flex-col items-start gap-0.5', FIGURE)}
            data-testid="publication-answered" data-check-failed="true">
            <span className="text-muted-foreground text-sm font-semibold">{t('rows.publication.draft')}</span>
            <span role="alert" className="text-muted-foreground text-xs">{t('rows.publication.checkFailed')}</span>
            <Button variant="outline" size="sm" className="relative z-10 mt-1 h-7 rounded-full px-3 text-xs"
              data-testid="publication-check-retry" onClick={() => void check.refetch()}>{tQb('retry')}</Button>
          </div>
        : draft && missing && missing.length > 0
          ? <RowFigure testId="publication-answered" className={FIGURE}
            value={t('rows.publication.missing', { count: missing.length })} label={missingText(missing)} />
          : <RowFigure testId="publication-answered"
            className={cn(FIGURE, '[&>span:first-child]:text-muted-foreground [&>span:first-child]:text-sm')}
            // S-4: a draft with nothing missing says it can be submitted, not 「草稿」 again.
            value={draft ? (missing ? t('rows.publication.ready') : t('rows.publication.draft'))
              : p.status === 'PENDING_REVIEW' ? t('rows.publication.inReview') : t('rows.publication.notStarted')}
            />}
      <RowMeter testId="publication-left" text={left.text} used={started ? left.used : null} />
      <RowWhen testId="publication-when" soon={when.soon}>{whenLabel(when)}</RowWhen>
      {qr !== undefined && (
        <div className="flex flex-[0_0_96px] justify-end" data-testid="publication-qr-column">{qr}</div>
      )}
      {menu}
    </Row>
  )
}
