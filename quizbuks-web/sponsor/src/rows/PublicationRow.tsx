import { Badge } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { Thumbnail } from '../content/ContentImage'
import { SPONSOR } from '../messages'
import type { PublicationRow as Publication } from '../publishing/api'
import { publicationPath } from '../publishing/paths'
import { useRewardMethodLabel } from '../publishing/shared'
import { CoverPlaceholder } from '../qb/Illustrations'
import { formatKudos } from '../qb/kudos'
import { Link } from '../qb/router'
import { Row, RowFigure, RowMain, RowMeter, RowWhen, shortDate, shortTime } from './RowList'
import { whenOf, type WhenText } from './when'
import './messages'

/** The words of a row's time. */
export function useWhenLabel() {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  return (when: WhenText) => {
    switch (when.key) {
      case 'endsToday': return t('rows.when.endsToday', { time: shortTime(when.time, lang) })
      case 'endsInDays': return t('rows.when.endsInDays', { count: when.count })
      case 'open': return t('rows.when.open')
      case 'startsOn': return t('rows.when.startsOn', { date: shortDate(when.date, lang, true) })
      default: return t(`rows.when.${when.key}`, { date: shortDate(when.date, lang) })
    }
  }
}

/**
 * A publication as one row (Q119a, S7 and S10): its quiz's cover, its name (the link to its page) with what needs
 * saying (sent back, wallet too low, a reward method other than the platform's), its quiz and version and how it
 * rewards; how many answered and passed; what is left of its prizes or budget; and its time.
 */
export function PublicationRowItem({ publication: p, now }: { publication: Publication; now: Date }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const methodLabel = useRewardMethodLabel()
  const whenLabel = useWhenLabel()
  const lang = i18n.language
  const n = (value: number) => value.toLocaleString(lang)
  const when = whenOf(p, now)
  const started = p.status === 'LIVE' || p.status === 'PAUSED' || p.status === 'FUNDS_SHORT' || p.status === 'ENDED'
  const cap = p.budgetCap ?? p.maxSpend
  const quiz = p.versionLabel ? t('rows.publication.quiz', { title: p.quizTitle, version: p.versionLabel })
    : t('publishing.list.noQuiz')
  // Board S10: a draft has sent nothing and its prizes or budget are not set yet; its column says nothing.
  const left = p.status === 'DRAFT' ? { text: null, used: null }
    : p.maxWinners !== null
    ? { text: t('rows.publication.prizesLeft', { left: n(Math.max(0, p.maxWinners - p.winners)), max: n(p.maxWinners) }),
      used: p.maxWinners > 0 ? p.winners / p.maxWinners : null }
    : cap !== null
      ? { text: t('rows.publication.budgetLeft', { left: formatKudos(Math.max(0, Number(cap) - Number(p.spent))),
        max: formatKudos(cap) }), used: Number(cap) > 0 ? Number(p.spent) / Number(cap) : null }
      : { text: t('rows.publication.paidOut', { amount: formatKudos(p.spent) }), used: null }
  return (
    <Row testId="publication-row" data={{ publication: p.publicationId, status: p.status }}>
      <span className="h-10 w-14 shrink-0 overflow-hidden rounded-md">
        {p.cover
          ? <Thumbnail fileId={p.cover} width={112} className="size-full" />
          : <CoverPlaceholder seed={p.publicationId} className="size-full" />}
      </span>
      <RowMain
        title={(
          <Link to={publicationPath(p.publicationId)} data-testid="publication-link"
            className="underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
            {p.name}
          </Link>
        )}
        badges={<>
          {p.status === 'DRAFT' && (p.rejectReason || p.rejectCode) && (
            <Badge variant="destructive" data-testid="publication-sent-back">{t('publishing.list.sentBack')}</Badge>
          )}
          {p.status === 'PAUSED' && <Badge variant="outline">{t('rows.publication.paused')}</Badge>}
          {p.fundsShort && (
            <Badge variant="warning" data-testid="publication-funds-short">{t('publishing.list.fundsShort')}</Badge>
          )}
        </>}
        sub={(
          <>
            {quiz}
            {' · '}
            {/* The test id only on a method other than the platform's, as the list's badge was (Q34b). */}
            <span data-testid={p.rewardMethod === 'PLATFORM' ? undefined : 'publication-method-badge'}
              data-method={p.rewardMethod}>
              {methodLabel(p.rewardMethod)}
            </span>
          </>
        )} />
      {started
        ? <RowFigure testId="publication-answered" value={t('rows.publication.answered', { count: n(p.completions) })}
          label={t('rows.publication.passed', { count: n(p.passes) })} />
        : <RowFigure testId="publication-answered" className="[&>span:first-child]:text-muted-foreground [&>span:first-child]:text-sm"
          value={p.status === 'DRAFT' ? t('rows.publication.draft')
            : p.status === 'PENDING_REVIEW' ? t('rows.publication.inReview') : t('rows.publication.notStarted')} />}
      <RowMeter testId="publication-left" text={left.text} used={started ? left.used : null} />
      <RowWhen testId="publication-when" soon={when.soon}>{whenLabel(when)}</RowWhen>
    </Row>
  )
}
