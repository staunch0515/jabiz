import { ApiError, useAuth } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  cn,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  useIsMobile,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, MessageCircleQuestion } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AiNoticeSection, consoleLanguage, useAiNotice } from '../ai/AiQuestionsPanel'
import { AI_CREDIT_PATH, AI_CREDIT_STANDING_QUERY, readAiCreditStanding } from '../aicredit/api'
import { QUIZZES_PATH } from '../content/paths'
import { SPONSOR } from '../messages'
import { NEW_PUBLICATION, publicationPath } from '../publishing/paths'
import { formatKudos } from '../qb/kudos'
import { legalPath } from '../qb/legal'
import { Link, navigate } from '../qb/router'
import { MAP_PATH, NEW_PARAM } from '../shell/paths'
import {
  askConsult,
  readConsultMessages,
  readLatestConsult,
  waiting,
  type ConsultArea,
  type ConsultMessage,
  type ConsultTurn,
} from './api'
import { ANSWER_LENGTH, CONSULT_CODE, CONSULT_PERMISSION } from './ids'
import './messages'

export const CONSULT_QUERY = ['qb', 'consult'] as const
const latestQuery = [...CONSULT_QUERY, 'latest'] as const
const messagesQuery = (consultId: string) => [...CONSULT_QUERY, 'messages', consultId] as const

/** How often the drawer reads again while the AI answers. */
const POLL_MS = 2500

/** The answers to the platform's opening question (`ConsultMessages.SPONSOR_OPENING`, the same six in each language). */
export const OPENING_OPTIONS = {
  zh: ['让更多人来店里', '推新品', '老客多回来几次', '合格的人少', '员工培训', '其他（在下面写）'],
  ja: ['もっと来店してほしい', '新商品を広めたい', '常連にもっと来てほしい', '合格する人が少ない', 'スタッフの研修', 'その他（下に書く）'],
  en: ['More people visiting the shop', 'Launching a new product', 'Regulars coming back more', 'Few people pass',
    'Staff training', 'Something else (write below)'],
} as const

/** The "do it" of a plan's step (board SAI ③): the areas with a page to start from. */
const GO: Partial<Record<ConsultArea, string>> = {
  PUBLICATION: publicationPath(NEW_PUBLICATION),
  QUIZ: `${QUIZZES_PATH}?${NEW_PARAM}=1`,
  SKILLS: MAP_PATH,
}

/**
 * The header's "AI 咨询" (board SAI: between "＋ 新建" and "?", on every page) and its drawer: 420 wide at the right, the
 * whole screen on a phone (SAI-m). Only the Sponsor's own members hold `qb.ai-consult.use`; clerks see nothing.
 */
export function ConsultEntry({ sponsorName }: { sponsorName?: string | null }) {
  const { t } = useTranslation(SPONSOR)
  const { permissions } = useAuth()
  const mobile = useIsMobile()
  const [open, setOpen] = useState(false)
  if (!permissions.has(CONSULT_PERMISSION)) return null
  return (
    <>
      <Button type="button" variant="outline" className={cn('text-[0.9375rem]', mobile ? 'size-[38px]' : 'h-10 px-4')}
        size={mobile ? 'icon' : 'default'} aria-label={mobile ? t('consult.open') : undefined}
        data-testid="consult-open" onClick={() => setOpen(true)}>
        {mobile ? <MessageCircleQuestion aria-hidden /> : t('consult.open')}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[420px]"
          data-testid="consult-drawer">
          {open && <ConsultBody sponsorName={sponsorName} onClose={() => setOpen(false)} />}
        </SheetContent>
      </Sheet>
    </>
  )
}

function ConsultBody({ sponsorName, onClose }: { sponsorName?: string | null; onClose: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const client = useQueryClient()
  const language = consoleLanguage(i18n.language)
  const [fresh, setFresh] = useState(false)
  const [text, setText] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [refusal, setRefusal] = useState<{ code: string; detail: string } | null>(null)
  const notice = useAiNotice(true)
  const standing = useQuery({ queryKey: AI_CREDIT_STANDING_QUERY, queryFn: readAiCreditStanding })
  const latest = useQuery({ queryKey: latestQuery, queryFn: readLatestConsult, enabled: !fresh })
  const consultId = fresh ? null : latest.data?.consultId ?? null
  const messages = useQuery({
    queryKey: messagesQuery(consultId ?? ''),
    queryFn: () => readConsultMessages(consultId!),
    enabled: consultId !== null,
    refetchInterval: (query) => (waiting(query.state.data) ? POLL_MS : false),
  })
  const list = consultId ? messages.data ?? [] : []
  const busy = waiting(list)
  const last = list.at(-1)
  const failed = last?.role === 'PERSON' && last.state === 'FAILED'
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }) }, [list.length, busy])
  // An answer ended: the credit moved.
  const answered = list.filter((m) => m.role === 'AI').length
  useEffect(() => { void client.invalidateQueries({ queryKey: AI_CREDIT_STANDING_QUERY }) }, [answered, client])

  const mustAgree = notice.data?.mustAccept === true
  const ask = useMutation({
    mutationFn: (input: { answer?: string; retry?: boolean }) => askConsult({
      consultId, ...input, language,
      aiNoticeVersionNo: mustAgree && agreed ? notice.data?.versionNo ?? null : null,
    }),
    onMutate: () => setRefusal(null),
    onSuccess: async (output) => {
      setText('')
      setFresh(false)
      client.setQueryData(latestQuery, { consultId: output.consultId, language, answers: 0, status: 'OPEN' })
      await client.invalidateQueries({ queryKey: CONSULT_QUERY })
      if (mustAgree) await client.invalidateQueries({ queryKey: ['qb', 'ai', 'notice'] })
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        const violation = error.violations[0]
        setRefusal({ code: violation?.ruleCode ?? String(error.problem.code ?? ''), detail: violation?.message ?? error.message })
      } else {
        setRefusal({ code: '', detail: t('consult.loadFailed') })
      }
    },
  })
  const blocked = busy || failed || ask.isPending || (mustAgree && !agreed)
  const answer = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed || blocked) return
    ask.mutate({ answer: trimmed.slice(0, ANSWER_LENGTH) })
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    answer(text)
  }
  const go = (path: string) => {
    onClose()
    navigate(path)
  }
  const short = refusal?.code === CONSULT_CODE.creditShort
  const tooLong = refusal?.code === CONSULT_CODE.tooLong
  const lastAi = [...list].reverse().find((m) => m.role === 'AI')
  const options = (seq: number, turn: ConsultTurn | null) => (lastAi ? lastAi.seq === seq : seq === 1)
    && !busy && !failed && !ask.isPending && turn?.kind !== 'PLAN'
  const opening = OPENING_OPTIONS[language]

  return (
    <>
      <SheetHeader className="flex-row items-center gap-3 border-b px-4 py-3 pr-12">
        <SheetTitle className="text-[0.9375rem] font-bold">{t('consult.title')}</SheetTitle>
        <SheetDescription className="sr-only">{t('consult.notice')}</SheetDescription>
        {standing.data?.feeOn && (
          <span className="text-muted-foreground ml-auto flex items-center gap-2 text-[13px]" data-testid="consult-credit">
            {t('consult.credit', { amount: formatKudos(standing.data.remaining) })}
            <Link to={AI_CREDIT_PATH} onNavigate={onClose}
              className="text-primary font-medium underline-offset-4 hover:underline">{t('consult.buy')}</Link>
          </span>
        )}
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4" data-testid="consult-thread" aria-live="polite">
        {consultId && messages.isError && <p role="alert" className="text-destructive text-sm">{t('consult.loadFailed')}</p>}
        {!fresh && latest.isPending ? <ThreadLoading /> : (
          <>
            {/* The platform's opening (stored as seq 1), in the page's words with the Sponsor's name (board SAI-s ①). */}
            <section className="flex flex-col gap-3" data-testid="consult-opening">
              <p className="text-sm leading-relaxed">
                {sponsorName ? t('consult.intro', { name: sponsorName }) : t('consult.introNoName')}
              </p>
              <p className="text-[0.9375rem] font-bold">{t('consult.firstQuestion')}</p>
              <OptionRows options={opening} active={options(1, null)} onPick={answer}
                picked={list.find((m) => m.seq === 2)?.text ?? null} />
            </section>
            {list.filter((m) => m.seq > 1).map((message, index, rest) => message.role === 'PERSON'
              ? <PersonBubble key={message.messageId} text={message.text ?? ''} />
              : <AiTurn key={message.messageId} turn={message.turn} active={options(message.seq, message.turn)}
                  onPick={answer} picked={rest[index + 1]?.role === 'PERSON' ? rest[index + 1]!.text : null}
                  used={usedBefore(list, message)} onGo={go} />)}
            {busy && <ThreadLoading label={t('consult.thinking')} />}
            {failed && (
              <Alert data-testid="consult-failed">
                <AlertTitle>{t('consult.failed.title')}</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-2">
                  <span>{t('consult.failed.text')}</span>
                  <Button type="button" size="sm" disabled={ask.isPending} data-testid="consult-retry"
                    onClick={() => ask.mutate({ retry: true })}>{t('consult.failed.retry')}</Button>
                </AlertDescription>
              </Alert>
            )}
            {short && (
              <Alert data-testid="consult-short">
                <AlertTitle>{t('consult.short.title')}</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-2">
                  <span>{refusal.detail} {t('consult.short.after')}</span>
                  <Button asChild size="sm"><Link to={AI_CREDIT_PATH} onNavigate={onClose}>{t('consult.buy')}</Link></Button>
                </AlertDescription>
              </Alert>
            )}
            {tooLong && (
              <Alert data-testid="consult-too-long">
                <AlertDescription className="flex flex-col items-start gap-2">
                  <span>{t('consult.tooLong')}</span>
                  <Button type="button" size="sm" variant="outline" data-testid="consult-new"
                    onClick={() => { setRefusal(null); setFresh(true) }}>{t('consult.newConsult')}</Button>
                </AlertDescription>
              </Alert>
            )}
            {refusal && !short && !tooLong && (
              <p role="alert" className="text-destructive text-sm" data-testid="consult-refused">{refusal.detail}</p>
            )}
          </>
        )}
        <div ref={end} />
      </div>

      <div className="flex flex-col gap-2 border-t px-4 py-3">
        {mustAgree && (
          <>
            <p className="text-muted-foreground text-[13px]">{t('consult.agree')}</p>
            <AiNoticeSection notice={notice} agreed={agreed} onAgreed={setAgreed} />
          </>
        )}
        <form className="flex items-center gap-2" onSubmit={submit}>
          <label htmlFor={`${id}-answer`} className="sr-only">{list.length > 1 ? t('consult.follow') : t('consult.own')}</label>
          <Input id={`${id}-answer`} value={text} onChange={(event) => setText(event.target.value)}
            placeholder={list.length > 1 ? t('consult.follow') : t('consult.own')} maxLength={ANSWER_LENGTH}
            className="h-10 flex-1" data-testid="consult-input" />
          <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label={t('consult.send')}
            disabled={blocked || !text.trim()} data-testid="consult-send">
            <ArrowUp aria-hidden />
          </Button>
        </form>
        <p className="text-muted-foreground text-xs leading-relaxed" data-testid="consult-notice">
          {t('consult.notice')}{' '}
          <Link to={legalPath('AI_NOTICE')} onNavigate={onClose} className="underline underline-offset-2">
            {t('consult.noticeLink')}</Link>
          {' · '}
          <Link to={legalPath('PRIVACY')} onNavigate={onClose} className="underline underline-offset-2">
            {t('consult.privacyLink')}</Link>
        </p>
      </div>
    </>
  )
}

/** What the answer before this AI turn cost (the job's fee is on the person's message that asked it). */
function usedBefore(list: readonly ConsultMessage[], message: ConsultMessage): number | null {
  const asked = list.find((m) => m.seq === message.seq - 1)
  return asked?.role === 'PERSON' && asked.feeYen != null ? asked.feeYen : null
}

/** Board ⑦d: gray placeholders while the AI answers, never a spinner. */
function ThreadLoading({ label }: { label?: string }) {
  return (
    <div className="flex flex-col gap-2" data-testid="consult-loading" role="status" aria-label={label}>
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-9/12" />
      <Skeleton className="h-4 w-7/12" />
    </div>
  )
}

/** The options as full-width rows with thin lines (the quiz options' look); the one picked stays marked. */
function OptionRows({ options, active, onPick, picked }: {
  options: readonly string[]
  active: boolean
  onPick: (option: string) => void
  picked: string | null
}) {
  if (options.length === 0) return null
  return (
    <ul className="flex flex-col divide-y border-y" data-testid="consult-options">
      {options.map((option) => (
        <li key={option}>
          <button type="button" disabled={!active} onClick={() => onPick(option)}
            className={cn('w-full px-1 py-2.5 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              active && 'hover:bg-accent', picked === option && 'bg-accent font-medium',
              !active && picked !== option && 'text-muted-foreground')}
            aria-pressed={picked === option}>
            {option}
          </button>
        </li>
      ))}
    </ul>
  )
}

function PersonBubble({ text }: { text: string }) {
  return (
    <p className="bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap"
      data-testid="consult-person">{text}</p>
  )
}

function AiTurn({ turn, active, onPick, picked, used, onGo }: {
  turn: ConsultTurn | null
  active: boolean
  onPick: (option: string) => void
  picked: string | null
  used: number | null
  onGo: (path: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  if (!turn) return null
  return (
    <section className="flex flex-col gap-3" data-testid={turn.kind === 'PLAN' ? 'consult-plan' : 'consult-question'}>
      {turn.notAvailable && <p className="text-muted-foreground text-sm">{turn.notAvailable}</p>}
      <p className={cn('whitespace-pre-wrap', turn.kind === 'QUESTION' ? 'text-[0.9375rem] font-bold' : 'text-sm leading-relaxed')}>
        {turn.text}</p>
      {turn.kind === 'QUESTION'
        ? <OptionRows options={turn.options} active={active} onPick={onPick} picked={picked} />
        : <PlanCard turn={turn} onGo={onGo} />}
      {used != null && (
        <p className="text-muted-foreground text-xs" data-testid="consult-used">
          {t('consult.used', { amount: formatKudos(used) })}</p>
      )}
    </section>
  )
}

function PlanCard({ turn, onGo }: { turn: ConsultTurn; onGo: (path: string) => void }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col gap-3 rounded-2xl border p-4">
      <p className="flex items-baseline gap-2">
        <span className="font-bold">{t('consult.plan.title')}</span>
        <span className="text-muted-foreground text-xs">{t('consult.plan.scope')}</span>
      </p>
      {turn.cases.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-xs font-medium">{t('consult.plan.cases')}</h3>
          <p className="text-sm" data-testid="consult-cases">{turn.cases.join(' · ')}</p>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="text-muted-foreground text-xs font-medium">{t('consult.plan.steps')}</h3>
        <ul className="flex flex-col divide-y">
          {turn.steps.map((step, index) => {
            const path = GO[step.area]
            return (
              <li key={index} className="flex flex-col gap-1.5 py-2.5" data-testid={`consult-step-${step.area}`}>
                <span className="text-xs font-bold">{t(`consult.areas.${step.area}`)}</span>
                <span className="text-sm">{step.text}</span>
                {path && (
                  <Button type="button" size="sm" variant="outline" className="self-start"
                    data-testid={`consult-go-${step.area}`} onClick={() => onGo(path)}>
                    {t(`consult.go.${step.area}`)}</Button>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      <div className="flex flex-col gap-1 border-t pt-3">
        <h3 className="text-muted-foreground text-xs font-medium">{t('consult.plan.fees')}</h3>
        <p className="text-sm" data-testid="consult-fees">{t('consult.plan.feesText')}</p>
      </div>
    </div>
  )
}
