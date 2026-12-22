import { ApiError, useAuth } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Button,
  cn,
  Input,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  useIsMobile,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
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
  markVisitorSponsor,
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
 * The header's "AI 咨询" (board SAI: between "＋ 新建" and "?", on every page) and its drawer: 420 wide at the right.
 * Only the Sponsor's own members hold `qb.ai-consult.use`; clerks see nothing. Not on a phone: the requester withdrew
 * board SAI-m on 2026-12-21 (sponsor pages have no phone version; on a phone a sponsor only sees how publications are
 * answered and pauses them, a scope that must not grow).
 */
export function ConsultEntry({ sponsorName }: { sponsorName?: string | null }) {
  const { t } = useTranslation(SPONSOR)
  const { permissions } = useAuth()
  const mobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const canConsult = permissions.has(CONSULT_PERMISSION)
  // Board B12's ✓: the rounds this browser had on the business site before signing in, sent once (no answer shown).
  useEffect(() => {
    if (canConsult) markVisitorSponsor().catch(() => { /* tried again next time */ })
  }, [canConsult])
  if (!canConsult || mobile) return null
  return (
    <>
      {/* Board SAI: the sparkle and 「AI 咨询」; while the drawer is open the button shows as chosen (green). */}
      {/* Board SAI-h rule 5: always with its words; the sparkle alone (its name for screen readers and as a title)
          only where the header measured that nothing else gives the room (shell/headerFit.ts, `tight`). */}
      <Button type="button" variant="outline" aria-expanded={open}
        className={cn('h-10 gap-1.5 px-3.5 text-[0.9375rem] group-data-[fit=tight]/head:px-2.5',
          open && 'border-primary bg-qb-desk-choice text-primary hover:bg-qb-desk-choice hover:text-primary')}
        aria-label={t('consult.open')} title={t('consult.open')}
        data-testid="consult-open" onClick={() => setOpen(true)}>
        <AiSparkle className="size-4" />
        <span aria-hidden data-testid="consult-open-words" className="group-data-[fit=tight]/head:hidden">{t('consult.open')}</span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        {/* Under the page's header, which stays in view (board SAI, desk.css). */}
        <SheetContent side="right" showCloseButton={false} data-consult="under-header"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-[420px]" data-testid="consult-drawer">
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
  // SAI-s: 「也可以自己写」 while a question waits, 「接着问…」 once the plan is given.
  const planned = list.some((m) => m.turn?.kind === 'PLAN')
  const placeholder = planned ? t('consult.follow') : t('consult.own')

  return (
    <>
      {/* Board SAI: the title, under it the credit's chip (orange when it is short, ④) and 「买额度」; a round ×. */}
      <SheetHeader className="flex-row items-center gap-2.5 border-b px-4 py-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <SheetTitle className="text-[17px] font-extrabold">{t('consult.title')}</SheetTitle>
          <SheetDescription className="sr-only">{t('consult.notice')}</SheetDescription>
          {standing.data?.feeOn && (
            <span className="flex flex-wrap items-center gap-2 text-[13px]" data-testid="consult-credit"
              data-short={short || undefined}>
              <span className={cn('inline-flex h-[26px] items-center rounded-full px-2.5 font-bold',
                short ? 'bg-qb-desk-caution text-qb-desk-caution-foreground' : 'bg-qb-desk-ok text-qb-desk-ok-foreground')}
                data-testid="consult-credit-chip">
                {t('consult.credit', { amount: formatKudos(standing.data.remaining) })}</span>
              <Link to={AI_CREDIT_PATH} onNavigate={onClose}
                className="text-primary font-bold underline-offset-4 hover:underline">{t('consult.buy')}</Link>
            </span>
          )}
        </div>
        <SheetClose asChild>
          <Button type="button" variant="outline" size="icon" className="size-[38px] shrink-0 rounded-full"
            aria-label={t('consult.close')} data-testid="consult-close"><X aria-hidden /></Button>
        </SheetClose>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4" data-testid="consult-thread" aria-live="polite">
        {consultId && messages.isError && <p role="alert" className="text-destructive text-sm">{t('consult.loadFailed')}</p>}
        {!fresh && latest.isPending ? <ThreadLoading /> : (
          <>
            {/* The platform's opening (stored as seq 1), in the page's words with the Sponsor's name (board SAI-s ①). */}
            <div className="flex flex-col gap-4" data-testid="consult-opening">
              <AiSays>
                <p className="text-[15px] leading-relaxed">
                  {sponsorName ? t('consult.intro', { name: sponsorName }) : t('consult.introNoName')}
                </p>
              </AiSays>
              <AiSays>
                <p className="text-[15px] font-bold">{t('consult.firstQuestion')}</p>
                <OptionRows options={opening} active={options(1, null)} onPick={answer}
                  picked={list.find((m) => m.seq === 2)?.text ?? null} label={t('consult.firstQuestion')} />
              </AiSays>
            </div>
            {list.filter((m) => m.seq > 1).map((message, index, rest) => message.role === 'PERSON'
              ? <PersonBubble key={message.messageId} text={message.text ?? ''} />
              : <AiTurn key={message.messageId} turn={message.turn} active={options(message.seq, message.turn)}
                  onPick={answer} picked={rest[index + 1]?.role === 'PERSON' ? rest[index + 1]!.text : null}
                  used={usedBefore(list, message)} onGo={go} />)}
            {busy && <AiSays><ThreadLoading label={t('consult.thinking')} /></AiSays>}
            {/* SAI-s ⑤ and ④: the AI's warm card, its words in bold first. */}
            {failed && (
              <AiSays>
                <WarmCard testId="consult-failed" title={t('consult.failed.title')} text={t('consult.failed.text')}>
                  <Button type="button" variant="outline" size="sm" className="h-9 bg-card" disabled={ask.isPending}
                    data-testid="consult-retry" onClick={() => ask.mutate({ retry: true })}>{t('consult.failed.retry')}</Button>
                </WarmCard>
              </AiSays>
            )}
            {short && (
              <AiSays>
                <WarmCard testId="consult-short" title={t('consult.short.title')}
                  text={`${shortFigures(refusal.detail, t)}${t('consult.short.after')}`}>
                  <Button asChild size="sm" className="h-9"><Link to={AI_CREDIT_PATH} onNavigate={onClose}>{t('consult.buy')}</Link></Button>
                </WarmCard>
              </AiSays>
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
          <label htmlFor={`${id}-answer`} className="sr-only">{placeholder}</label>
          <Input id={`${id}-answer`} value={text} onChange={(event) => setText(event.target.value)}
            placeholder={placeholder} maxLength={ANSWER_LENGTH}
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

/** The AI's sparkle (boards SAI, B11): the header's button, and the mark left of everything the AI says. */
export function AiSparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden className={className}>
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  )
}

/** What the AI says: the sparkle in its rounded square on the left, the words beside it (board SAI-s). */
function AiSays({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="flex items-start gap-2.5" data-testid={testId}>
      <span aria-hidden data-testid="consult-ai-mark"
        className="bg-qb-desk-ai text-qb-desk-ai-foreground flex size-[30px] shrink-0 items-center justify-center rounded-[9px]">
        <AiSparkle className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">{children}</div>
    </div>
  )
}

/** SAI-s ④ ⑤: the warm card, its first words bold, then what to do. */
function WarmCard({ testId, title, text, children }: { testId: string; title: string; text: string; children: ReactNode }) {
  return (
    <div role="alert" data-testid={testId}
      className="bg-qb-desk-caution text-qb-desk-caution-foreground flex flex-col items-start gap-2.5 rounded-xl px-3.5 py-3">
      <span className="text-[15px] leading-relaxed"><b>{title}</b>{text}</span>
      {children}
    </div>
  )
}

/**
 * The options as full-width rows with thin lines and radio circles (the quiz options' look, SAI-s); the one picked is
 * light green with a filled circle.
 */
function OptionRows({ options, active, onPick, picked, label }: {
  options: readonly string[]
  active: boolean
  onPick: (option: string) => void
  picked: string | null
  label: string
}) {
  if (options.length === 0) return null
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col border-b" data-testid="consult-options">
      {options.map((option) => {
        const chosen = picked === option
        return (
          <button key={option} type="button" role="radio" aria-checked={chosen} disabled={!active}
            onClick={() => onPick(option)} data-testid="consult-option"
            className={cn('flex min-h-11 w-full items-center gap-3 border-t py-2 pr-1 pl-2 text-left text-[15px] outline-none',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default',
              chosen ? 'bg-qb-desk-choice font-bold' : 'font-medium', active && !chosen && 'hover:bg-qb-desk-choice/60',
              !active && !chosen && 'text-muted-foreground')}>
            <span aria-hidden className={cn('flex size-[18px] shrink-0 items-center justify-center rounded-full border-2',
              chosen ? 'border-primary' : 'border-input')}>
              {chosen && <span className="bg-primary size-2 rounded-full" />}
            </span>
            {option}
          </button>
        )
      })}
    </div>
  )
}

function PersonBubble({ text }: { text: string }) {
  return (
    <p className="bg-primary text-primary-foreground ml-auto max-w-[82%] rounded-[14px] rounded-br-[4px] px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap"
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
    <AiSays testId={turn.kind === 'PLAN' ? 'consult-plan' : 'consult-question'}>
      {turn.notAvailable && <p className="text-muted-foreground text-[15px] leading-relaxed">{turn.notAvailable}</p>}
      <p className={cn('whitespace-pre-wrap', turn.kind === 'QUESTION' ? 'text-[15px] font-bold' : 'text-[15px] leading-relaxed')}>
        {turn.text}</p>
      {turn.kind === 'QUESTION'
        ? <OptionRows options={turn.options} active={active} onPick={onPick} picked={picked} label={turn.text} />
        : <PlanCard turn={turn} onGo={onGo} />}
      {used != null && (
        <p className="text-muted-foreground text-xs" data-testid="consult-used">
          {t('consult.used', { amount: formatKudos(used) })}</p>
      )}
    </AiSays>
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
                {/* SAI-s ③: the area in grey, inline before what to do. */}
                <span className="text-sm leading-relaxed">
                  <span className="text-muted-foreground">{t(`consult.areas.${step.area}`)}</span>{' '}{step.text}</span>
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

/**
 * Board SAI-s ④: the card says the server's figures (what this request may cost, what is left) and then the page's
 * own words; 「买额度」 is the button, so the server's 「请先购买 AI 额度」 is not repeated. The platform's problem gives a
 * violation's field, code and message only, so the figures are the two numbers of the server's message (needed, then
 * available, in each language's text of QB_AI_CREDIT_SHORT); without exactly two the server's text is all there is.
 */
export function shortFigures(detail: string,
  t: (key: string, values?: Record<string, unknown>) => string): string {
  const numbers = detail.match(/\d[\d,]*/g)
  if (numbers?.length !== 2) return `${detail} `
  const [needed, available] = numbers.map((n) => Number(n.replaceAll(',', '')))
  return t('consult.short.figures', { needed: formatKudos(needed!), available: formatKudos(available!) })
}
