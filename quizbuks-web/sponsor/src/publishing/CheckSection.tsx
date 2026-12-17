import { Alert, AlertDescription, AlertTitle, Button } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import { Link } from '../qb/router'
import { Bar, Loading } from '../shell/Placeholder'
import { fundsCheckQuery, readFundsCheck, type RewardMethod } from './api'
import { sectionOfField, type DraftSection } from './sections'
import { missingItems, type MissingItem } from './missing'
import { useProblemWords } from './shared'
import './checkMessages'
import { InfoTip } from '../infotip/InfoTip'

/** A problem the last save or check found, as the save gives it. */
export interface CheckProblem {
  field: string | null
  code?: string
  message: string
}

/** What 「提交时从你的账户留出」 is built from: the save's output and the server's funds check, never worked out here. */
export interface CheckReserve {
  method: RewardMethod
  /** The save's 「预计最大支出」 of a reward in Kudos. */
  maxSpend: string | null
  maxReward: string | null
  maxWinners: number | null
  /** The fees section's own line (「按条件计费的项目 3 个（…）；平台还没开始收」), when conditions are charged for. */
  feesLine: string | null
  billable: boolean
  publicationId: string | null
  revision: number | null
}

export interface CheckSectionProps {
  /** No check has answered yet: grey rows (⑦c), never 「还没设」. */
  loading: boolean
  problems: readonly CheckProblem[]
  /** The sections the draft shows, in order, without the check itself. */
  sections: readonly { key: DraftSection; title: string }[]
  /** Each section's words, as its closed summary writes them (board S11c: 「各节的写法与 S11、S12 的摘要相同」). */
  recap: Partial<Record<DraftSection, string | null>>
  /** P28 (⑦c): sections whose words are not known yet; their rows are a grey bar, never a guess. */
  pending?: Partial<Record<DraftSection, boolean>>
  /**
   * P29c (S11c): a figure read apart from a section's words, after them (「… · 现在约 640 人」): a grey bar while it is
   * read, nothing when it could not be read.
   */
  figures?: Partial<Record<DraftSection, { pending: boolean; text: string | null }>>
  /** 需求方 2026-12-15 (S11c): a grey line under a row's words (who cannot see it for its languages); words only. */
  notes?: Partial<Record<DraftSection, string | null>>
  onOpen: (key: DraftSection) => void
  /** The quiz's video cannot be played in mainland China, which this publication reaches (a reminder only). */
  mainland: boolean
  quizHref: string | null
  reserve: CheckReserve
  startAt: string | null
  /** The 「提交审核」 button (it asks first). */
  submit: ReactNode
  /** What the server refused at the last submission, if anything. */
  refusal?: ReactNode
}

/**
 * P29b (board S11c, owner-confirmed 12-11): the draft's 「检查并提交」. With nothing missing: every section in words with
 * 「改」, the reminders that do not stop submitting, what submitting sets aside, what happens after, and 「提交审核」 with
 * the autosave line. With something missing: 「还差 N 项才能提交」, one row per problem with 「去设」.
 */
export function CheckSection(props: CheckSectionProps) {
  const { t } = useTranslation(SPONSOR)
  if (props.loading) {
    return (
      <Loading data-testid="check-placeholder">
        <div className="flex flex-col gap-3 py-1">
          {Array.from({ length: 6 }, (_, i) => <Bar key={i} width={i % 2 ? '70%' : '85%'} className="h-4" />)}
        </div>
      </Loading>
    )
  }
  return (
    <div className="flex flex-col gap-5" data-testid="publication-check">
      {props.problems.length > 0 ? <NotReady {...props} /> : <Ready {...props} />}
      {props.refusal}
      {/* The board's not-ready state has no button: its rows each open what is missing. */}
      {props.problems.length === 0 && (
        <div className="flex flex-wrap items-center gap-3">
          {props.submit}
          {/* P29 (S11-5): the draft saves itself; nothing asks to save it again. */}
          <InfoTip label={t('publishing.wizard.submit')} testId="publication-autosaved">
            {t('publishing.wizard.alwaysSaved')}</InfoTip>
        </div>
      )}
    </div>
  )
}

/** One row: what it is, its words, and the button that opens its section. */
function CheckRow({ name, text, action, testId, section, tone, pending, figure, note }: { name: string; text: string;
  action: ReactNode; testId: string; section: DraftSection; tone?: 'todo'; pending?: boolean;
  figure?: { pending: boolean; text: string | null }; note?: string | null }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3" data-testid={testId} data-section={section}>
      <span className={tone === 'todo' ? 'text-warning flex-[0_0_7.5rem] text-sm font-semibold'
        : 'text-muted-foreground flex-[0_0_7.5rem] text-sm'} data-testid={`${testId}-name`}>{name}</span>
      {pending
        ? <Loading className="min-w-0 flex-[1_1_18rem]" data-testid={`${testId}-placeholder`}><Bar width="70%" className="h-4" /></Loading>
        : (
          <div className="min-w-0 flex-[1_1_18rem] leading-relaxed">
            <span data-testid={`${testId}-text`}>{text}</span>
            {figure?.pending
              ? <Loading className="ms-2 inline-flex w-24 align-middle" data-testid={`${testId}-figure-placeholder`}>
                <Bar width="100%" className="h-4" />
              </Loading>
              : figure?.text && <span data-testid={`${testId}-figure`}>{` · ${figure.text}`}</span>}
            {note && <span className="text-muted-foreground mt-1 block text-sm" data-testid={`${testId}-note`}>{note}</span>}
          </div>
        )}
      {action}
    </li>
  )
}

function Ready({ sections, recap, pending, figures, notes, onOpen, mainland, quizHref, reserve, startAt }: CheckSectionProps) {
  const { t } = useTranslation(SPONSOR)
  const rows = sections.filter((section) => recap[section.key] || pending?.[section.key])
  return (
    // The ready state (its intro is now the 「检查并提交」 ⓘ): the rows, the notes and the reserve.
    <div className="flex flex-col gap-5" data-testid="publication-ready">
      <ul className="divide-border flex flex-col divide-y" aria-label={t('publishing.sections.check')}
        data-testid="check-recap">
        {rows.map((section) => (
          <CheckRow key={section.key} name={section.title} text={recap[section.key] ?? ''} testId="check-recap-row"
            section={section.key} pending={!!pending?.[section.key]} figure={figures?.[section.key]}
            note={notes?.[section.key]}
            action={
              <Button type="button" variant="link" size="sm" className="h-auto p-0 font-semibold"
                aria-label={t('pubCheck.changeNamed', { section: section.title })} data-testid="check-change"
                onClick={() => onOpen(section.key)}>
                {t('pubCheck.change')}
              </Button>
            } />
        ))}
      </ul>
      {mainland && (
        <Alert variant="warning" role="note" data-testid="check-reminders">
          <AlertTitle>{t('pubCheck.reminders', { count: 1 })}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <span data-testid="check-reminder">{t('pubCheck.mainland')}</span>
            {quizHref && (
              <Button asChild variant="outline" size="sm">
                <Link to={quizHref} data-testid="check-reminder-link">{t('pubCheck.toQuiz')}</Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      <Reserve {...reserve} />
      <After startAt={startAt} />
    </div>
  )
}

/** 「提交时从你的账户留出」: the reward in Kudos from the save, the platform's fees from its funds check. */
function Reserve({ method, maxSpend, maxReward, maxWinners, feesLine, billable, publicationId, revision }: CheckReserve) {
  const { t } = useTranslation(SPONSOR)
  const funds = useQuery({
    queryKey: fundsCheckQuery(publicationId, revision),
    queryFn: () => readFundsCheck(publicationId!),
    enabled: publicationId !== null,
    retry: false,
  })
  const rows: { key: string; text: string; amount: string | null }[] = []
  if (method === 'PLATFORM' && maxSpend !== null && Number(maxSpend) > 0) {
    rows.push({ key: 'reward', amount: formatKudos(maxSpend),
      text: maxWinners !== null && maxReward !== null
        ? t('pubCheck.reserveReward', { reward: formatKudos(maxReward), count: maxWinners })
        : t('pubCheck.reserveRewardBudget') })
  }
  const items = funds.data?.items ?? []
  for (const item of items) {
    if (item.purpose !== 'AUDIENCE' && item.amount <= 0) continue
    rows.push({ key: item.purpose, amount: formatKudos(item.amount),
      text: item.purpose === 'AUDIENCE' && feesLine ? feesLine : t(`publishing.funds.purpose.${item.purpose}`) })
  }
  if (billable && feesLine && !items.some((item) => item.purpose === 'AUDIENCE') && !funds.isPending) {
    rows.push({ key: 'AUDIENCE', text: feesLine, amount: formatKudos(0) })
  }
  const yours = method === 'OFFLINE_REDEEM' ? 'pubCheck.reservePrizeStore' : method === 'DIGITAL_PRIZE'
    ? 'pubCheck.reservePrizeDigital' : method === 'SPONSOR_CASH' ? 'pubCheck.reserveCash' : null
  if (yours) rows.push({ key: 'yours', text: t(yours), amount: '—' })
  const loading = publicationId !== null && funds.isPending
  return (
    <section className="bg-muted/40 flex flex-col gap-1.5 rounded-xl border px-4 py-3.5" data-testid="check-reserve"
      aria-labelledby="check-reserve-title">
      <h3 id="check-reserve-title" className="font-semibold">{t('pubCheck.reserveTitle')}</h3>
      {loading
        ? <Loading data-testid="check-reserve-placeholder"><Bar width="60%" className="h-4" /></Loading>
        : rows.length === 0
          ? <p className="text-sm" data-testid="check-reserve-none">{t('pubCheck.reserveNone')}</p>
          : rows.map((row) => (
            <div key={row.key} className="flex flex-wrap items-baseline gap-x-4 gap-y-1" data-testid="check-reserve-row"
              data-kind={row.key}>
              <span className="min-w-0 flex-[1_1_16rem] text-sm leading-relaxed">{row.text}</span>
              {row.amount && <span className="font-semibold tabular-nums">{row.amount}</span>}
            </div>
          ))}
    </section>
  )
}

/** 「提交以后」: the rules that hold once submitted. */
function After({ startAt }: { startAt: string | null }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const start = startAt ? new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric', hour: '2-digit',
    minute: '2-digit', hour12: false }).format(new Date(startAt)) : null
  const lines = [start ? t('pubCheck.afterReviewAt', { start }) : t('pubCheck.afterReview'), t('pubCheck.afterFrozen'),
    t('pubCheck.afterLate')]
  return (
    <section className="flex flex-col gap-1.5" data-testid="check-after" aria-labelledby="check-after-title">
      <h3 id="check-after-title" className="font-semibold">{t('pubCheck.afterTitle')}</h3>
      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm leading-relaxed">
        {lines.map((line) => <li key={line} data-testid="check-after-line">{line}</li>)}
      </ul>
    </section>
  )
}

/** An outline item's key, so a problem is told which item it belongs to. */
const itemKey = (item: MissingItem) => item.kind === 'section' ? `s:${item.section}`
  : item.kind === 'quizField' ? `q:${item.field}` : `t:${item.language}.${item.field}`

/**
 * 「还差 N 项才能提交」: one row per item the outline lists (board S11c: N is the same in both places, 时间 being one row
 * 「还没设开始和截止」), each with 「去设」; a row with several problems says each of them.
 */
function NotReady({ problems, sections, onOpen }: CheckSectionProps) {
  const { t } = useTranslation(SPONSOR)
  const words = useProblemWords()
  const titleOf = (key: DraftSection) => sections.find((section) => section.key === key)?.title
    ?? t(`publishing.sections.${key}`)
  const nameOf = (item: MissingItem, section: DraftSection) => {
    if (item.kind !== 'translation') return titleOf(section)
    const language = t(`publishing.missing.languages.${item.language}`, { defaultValue: item.language })
    return t(`publishing.missing.${item.field === 'name' ? 'nameIn' : 'textIn'}`, { language })
  }
  const textOf = (item: MissingItem, own: readonly CheckProblem[]) => {
    if (item.kind === 'section' && item.section === 'time') {
      const start = own.some((problem) => problem.field === 'startAt')
      const end = own.some((problem) => problem.field === 'endAt')
      const rest = own.filter((problem) => problem.field !== 'startAt' && problem.field !== 'endAt').map(words)
      const unset = start && end ? t('pubCheck.timeUnsetBoth') : start ? t('pubCheck.timeUnsetStart')
        : end ? t('pubCheck.timeUnsetEnd') : null
      return [...(unset ? [unset] : []), ...rest].join(' ')
    }
    return [...new Set(own.map(words))].join(' ')
  }
  const items = missingItems(problems)
  return (
    <>
      <p className="text-warning font-semibold" data-testid="check-todo-count">
        {t('pubCheck.todo', { count: items.length })}
      </p>
      <ul className="divide-border flex flex-col divide-y" data-testid="publication-problems">
        {items.map((item) => {
          const key = itemKey(item)
          const own = problems.filter((problem) => missingItems([problem]).some((each) => itemKey(each) === key))
          const section = item.kind === 'section' ? item.section : sectionOfField(own[0]?.field ?? null)
          const name = nameOf(item, section)
          return (
            <CheckRow key={key} name={name} text={textOf(item, own)} testId="check-todo-row" section={section} tone="todo"
              action={
                <Button type="button" variant="outline" size="sm" data-testid="check-go-set"
                  aria-label={t('pubCheck.goSetNamed', { section: name })} onClick={() => onOpen(section)}>
                  {t('pubCheck.goSet')}
                </Button>
              } />
          )
        })}
      </ul>
    </>
  )
}
