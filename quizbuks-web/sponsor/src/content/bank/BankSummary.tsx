import { Button, cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { Link } from '../../qb/router'
import { readBankLimits, readQuestionGroups, type QuestionSummary } from '../api'
import { BANK_LIMITS_QUERY, bankPath, groupsQuery } from '../paths'
import { useQuestionSummary } from '../questionSummary'
import './messages'

/**
 * QB1: the questions' section of the editor holds only what the bank holds and what is to do: its line, four figures
 * (not links: the bank page's filters find them), the groups' counts, what stops the next version, and "管理题目" to
 * the bank page, where the questions are managed.
 */
export function BankSummary({ quizId, survey, count }: { quizId: string; survey: boolean
  /** The quiz's questions as the draft counts them, until the summary is read. */
  count: number }) {
  const { t } = useTranslation(SPONSOR)
  const summary = useQuestionSummary(quizId)
  const limits = useQuery({ queryKey: BANK_LIMITS_QUERY, queryFn: readBankLimits })
  const groups = useQuery({ queryKey: groupsQuery(quizId), queryFn: () => readQuestionGroups(quizId) })
  const data: QuestionSummary | undefined = summary.data
  const total = data?.questionCount ?? count
  const unmarked = survey ? 0 : data?.unmarked ?? 0
  const unexplained = survey ? 0 : data?.unexplained ?? 0
  const groupCount = groups.data?.groups.length ?? data?.groupCount ?? 0
  const ungrouped = groups.data?.ungrouped ?? data?.ungrouped ?? 0
  const line = bankLine(t, total, data, survey, groupCount)
  const max = limits.data?.maxQuestions ?? 0
  const figures: { key: string; value: number; label: string; warn?: boolean }[] = [
    { key: 'count', value: total, label: max > 0 ? t('bankPage.summary.countOf', { max: max.toLocaleString() })
      : t('bankPage.summary.countPlain') },
    { key: 'groups', value: groupCount, label: t('bankPage.summary.groupsOf', { count: ungrouped }) },
    ...(survey ? [] : [
      { key: 'unmarked', value: unmarked, label: t('bankPage.summary.unmarked'), warn: unmarked > 0 },
      { key: 'unexplained', value: unexplained, label: t('bankPage.summary.unexplained'), warn: unexplained > 0 },
    ]),
  ]
  const groupLine = groups.data && groups.data.groups.length > 0
    ? [...groups.data.groups.map((g) => `${g.name} ${g.questionCount.toLocaleString()}`),
      `${t('bankPage.groups.ungrouped')} ${groups.data.ungrouped.toLocaleString()}`].join(' · ')
    : null
  return (
    <div className="flex flex-col gap-4" data-testid="bank-summary">
      <h2 id="section-questions-title" className="text-xl font-extrabold">{t('quizEditor.sections.questions')}</h2>
      {/* Two lines' height whatever it says, read or not (as the editor's line always was): how long it comes is known
          only once read, and nothing under it moves. */}
      <div data-testid="questions-summary" className="min-h-[2lh] text-[15px]">
        {summary.isPending ? (
          <span className="block">
            {line}{' · '}
            <Skeleton aria-hidden className="inline-block h-3.5 w-48 max-w-[50%] align-middle" />
          </span>
        ) : <span className="block">{line}</span>}
      </div>
      <div className="flex gap-2.5">
        {figures.map((figure) => (
          <div key={figure.key} data-testid={`bank-summary-figure-${figure.key}`}
            className={cn('flex min-w-0 flex-1 flex-col gap-1 rounded-xl border px-4 py-3.5',
              figure.warn ? 'bg-qb-desk-warn text-qb-desk-warn-foreground border-qb-desk-warn-foreground/20'
                : 'bg-muted/40')}>
            {/* The number's place is the same span while read: a grey bar the height of the number. */}
            <span className="relative text-[22px] leading-7 font-extrabold">
              {summary.isPending ? (
                <>
                  <span className="invisible" aria-hidden>0</span>
                  <Skeleton aria-hidden className="absolute top-0 left-0 h-7 w-16" />
                </>
              ) : figure.value.toLocaleString()}
            </span>
            <span className={cn('text-[13px]', !figure.warn && 'text-muted-foreground')}>
              {figure.key === 'count' && limits.isPending ? <PendingMax /> : figure.label}</span>
          </div>
        ))}
      </div>
      {groupLine && <p className="text-muted-foreground text-[13px] leading-relaxed" data-testid="bank-summary-groups">
        {groupLine}</p>}
      {unmarked > 0 && (
        <p className="text-qb-desk-warn-foreground text-[13px] leading-relaxed" data-testid="bank-summary-blocking">
          {t('bankPage.summary.blocking', { count: unmarked })}</p>
      )}
      <Button asChild size="lg"
        className="bg-foreground text-background hover:bg-foreground/90 h-12 w-full rounded-full text-base font-extrabold">
        <Link to={bankPath(quizId)} data-testid="bank-manage">{t('bankPage.manage')}</Link>
      </Button>
    </div>
  )
}

/**
 * QB1's line, in the board's order: "1,000 题 · 单选 640 / 多选 360 · 每题 5 分 · 3 题没标正确答案 · 12 题没有解析 · 5 组"
 * (a count of none left out; points that differ give the full score instead of "每题 N 分").
 */
function bankLine(t: TFunction, count: number, summary: QuestionSummary | undefined, survey: boolean,
  groups: number): string {
  const parts = [t('quizEditor.questions.count', { count })]
  if (!survey && summary && count > 0) {
    if (summary.single > 0 && summary.multiple > 0) {
      parts.push(t('bankPage.summary.line.choices', { single: summary.single, multiple: summary.multiple }))
    } else if (summary.single > 0) parts.push(t('bankPage.summary.line.singleOnly', { single: summary.single }))
    else if (summary.multiple > 0) parts.push(t('bankPage.summary.line.multipleOnly', { multiple: summary.multiple }))
    parts.push(summary.minPoints === summary.maxPoints
      ? t('bankPage.summary.line.each', { count: summary.minPoints })
      : t('bankPage.summary.line.full', { score: summary.fullScore }))
    if (summary.unmarked > 0) parts.push(t('bankPage.summary.line.unmarked', { count: summary.unmarked }))
    if (summary.unexplained > 0) parts.push(t('bankPage.summary.line.unexplained', { count: summary.unexplained }))
  }
  if (groups > 0) parts.push(t('bankPage.summary.groups', { count: groups }))
  return parts.join(' · ')
}

/** "题（上限 …）" while the limit is read: the words in place, the number grey (the label keeps its length). */
function PendingMax() {
  const { t } = useTranslation(SPONSOR)
  const [before, after] = t('bankPage.summary.countOf', { max: '\u0000' }).split('\u0000')
  return (
    <>
      {before}
      {/* As wide as the usual limit, so the words wrap where they will (390: the figures are narrow). */}
      <span aria-hidden className="relative">
        <span className="invisible">{(1000).toLocaleString()}</span>
        <Skeleton className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2" />
      </span>
      {after}
    </>
  )
}
