import { useOptionalAuth } from '@jabiz/client'
import { Button, cn, Input, MarkdownView, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, CircleHelp, MessageSquare, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { BackButton } from '../frame/BackButton'
import { useClaimHead } from '../frame/Header'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { HELP_THREAD_PARAM } from '../qb/help'
import { HelpChat } from '../qb/HelpChat'
import { HELP } from '../qb/ids'
import { FAQ_CATEGORIES, pickText, readFaq, readSupportEmail, type FaqEntry } from '../qb/legal'
import { QB } from '../qb/messages'
import { OUTLINE_PILL } from '../share/site/style'
import { navigate, Redirect, useLocation } from '../qb/router'
import { askedFrom, faqPath, HELP_ASK_PATH, HELP_DRAFT_PARAM, helpThreadPath } from './pages'

/*
 * The Taker's help (board ㊲ Help, v118; Q122b): the title with its icon, a search, "Ask the AI" as a whole row, the
 * published questions in one list of rows (the categories' order, no category headings), and "Still stuck? Email us"
 * as a button across the row. A question opens its own page (`/help/q/<faq>`), the AI its own (`/help/ask`): neither
 * is drawn on the board, the plan says so. The Sponsor app keeps `qb/HelpPage` (folded questions by category).
 */

/** Waits until typing pauses before searching (one request per pause, not per key). */
function useSettled(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}

/** The questions for the app, a search or all of them: the answer page reads the same list (one request). */
function useFaq(q: string) {
  return useQuery({ queryKey: ['qb', 'faq', 'APP', q], queryFn: () => readFaq('APP', q) })
}

/** The questions in the categories' order (those of an unknown category last), each category in the server's order. */
export function inCategoryOrder(entries: readonly FaqEntry[]): FaqEntry[] {
  const order = FAQ_CATEGORIES.APP
  const rank = (category: string) => (order.indexOf(category) < 0 ? order.length : order.indexOf(category))
  return entries.map((entry, i) => ({ entry, i }))
    .sort((a, b) => rank(a.entry.category) - rank(b.entry.category) || a.i - b.i)
    .map(({ entry }) => entry)
}

/** A row across the page leading on: its text, a ›; 52 px at least (㊲). */
const ROW = 'border-border text-foreground -mx-4 flex min-h-[52px] items-center gap-3 border-b px-4 py-3 no-underline '
  + 'hover:bg-muted/50 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px] focus-visible:ring-inset'

/** ㊲'s "Ask the AI" card: a rounded box with a thin outline, 14 px in from the page's edges. */
const CARD = 'border-qb-outline text-foreground mx-[-2px] flex items-center gap-3 rounded-[16px] border p-3.5 no-underline '
  + 'hover:bg-muted/50 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]'

/** "Ask the AI": a signed-in Taker who may use it opens the conversation; signed out, signing in leads there. */
function AskRow() {
  const { t } = useTranslation(APP)
  const auth = useOptionalAuth()
  if (auth?.signedIn && !auth.permissions.has(HELP.use)) return null
  const to = askPath(!!auth?.signedIn)
  return (
    <FrameLink to={to} className={CARD} data-testid="help-ask-row">
      <span className="bg-accent flex size-10 shrink-0 items-center justify-center rounded-full">
        <MessageSquare aria-hidden className="text-primary size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base leading-5 font-bold">{t('takerHelp.ask')}</span>
        <span className="text-muted-foreground text-[13px] leading-4" data-testid="help-ask-hint">{t('takerHelp.askHint')}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
    </FrameLink>
  )
}

/** Where "Ask the AI" leads: the conversation (with words to start from), signing in first when signed out. */
function askPath(signedIn: boolean, words?: string): string {
  const to = words ? `${HELP_ASK_PATH}?${HELP_DRAFT_PARAM}=${encodeURIComponent(words)}` : HELP_ASK_PATH
  return signedIn ? to : `/login?next=${encodeURIComponent(to)}`
}

/** "Ask the AI" under a search that found nothing (⑦c ㊲): the mail button's look, the search's words carried over. */
function AskButton({ words }: { words: string }) {
  const { t } = useTranslation(APP)
  const auth = useOptionalAuth()
  if (auth?.signedIn && !auth.permissions.has(HELP.use)) return null
  return (
    <div className="mt-2 flex">
      <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'w-full')}>
        <FrameLink to={askPath(!!auth?.signedIn, words)} data-testid="help-empty-ask">{t('takerHelp.ask')}</FrameLink>
      </Button>
    </div>
  )
}

/** One question as a row; its answer is on its own page. */
function QuestionRow({ entry }: { entry: FaqEntry }) {
  const { i18n: { language } } = useTranslation(QB)
  const question = pickText(entry.question, language)
  return (
    <FrameLink to={faqPath(entry.faqId)} className={ROW} data-testid="faq-entry">
      <span lang={question.lang} className="min-w-0 flex-1 text-[15px] leading-5">{question.text}</span>
      <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
    </FrameLink>
  )
}

/**
 * "Still stuck? Email us": signed in, a mail to the support address (none set, no button); signed out, signing in
 * first (the address is for signed-in users only, Q7-8), back to the help.
 */
function MailButton() {
  const { t } = useTranslation(APP)
  const auth = useOptionalAuth()
  const signedIn = !!auth?.signedIn
  const email = useQuery({ queryKey: ['qb', 'support'], queryFn: readSupportEmail, enabled: signedIn,
    staleTime: 5 * 60_000 })
  // While the address is read, the button's place in grey (2026-12-20: it came in under the questions late).
  if (signedIn && email.isPending) {
    return <Skeleton aria-hidden className="h-11 w-full rounded-full motion-reduce:animate-none" data-testid="help-mail-loading" />
  }
  if (signedIn && !email.data) return null
  const classes = cn(OUTLINE_PILL, 'w-full')
  return (
    <Button asChild variant="outline" className={classes}>
      {signedIn
        ? <a href={`mailto:${email.data}`} data-testid="help-mail">{t('takerHelp.mail')}</a>
        : <FrameLink to={`/login?next=${encodeURIComponent('/help')}`} data-testid="help-mail">{t('takerHelp.mail')}</FrameLink>}
    </Button>
  )
}

/** The grey rows while the questions are on the way. */
function QuestionsLoading() {
  return (
    <Loading>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="border-border -mx-4 flex min-h-[52px] items-center border-b px-4" data-testid="row-placeholder">
          <Bone.Bar width={70} />
        </div>
      ))}
    </Loading>
  )
}

/** The help page (㊲), signed in in the app's frame and signed out in the public pages' frame. */
export function TakerHelpPage() {
  const { t } = useTranslation(QB)
  const { t: tApp } = useTranslation(APP)
  const [search, setSearch] = useState('')
  const q = useSettled(search.trim())
  const faq = useFaq(q)
  const entries = faq.data ? inCategoryOrder(faq.data) : []
  return (
    <section className="flex flex-col" aria-labelledby="help-title" data-testid="help">
      <TitleLead icon={CircleHelp} id="help-title" title={t('help.title')} />
      <div role="search" className="relative mt-1 mb-3.5">
        <Search aria-hidden className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2" />
        <Input type="search" value={search} maxLength={100} aria-label={t('help.search')} placeholder={t('help.search')}
          className="bg-muted h-11 rounded-full border-0 pl-10 text-[15px]" data-testid="help-search"
          onChange={(event) => setSearch(event.target.value)} />
      </div>
      <AskRow />
      <h2 className="text-muted-foreground pt-5 pb-1 text-[13px] font-bold" id="help-faq" data-testid="help-faq-title">
        {tApp('takerHelp.faq')}
      </h2>
      <div aria-labelledby="help-faq" role="list" className="flex flex-col">
        {faq.isPending && <QuestionsLoading />}
        {entries.map((entry) => <div role="listitem" key={entry.faqId}><QuestionRow entry={entry} /></div>)}
      </div>
      {faq.isError && (
        <EmptyState description={t('failed')} data-testid="help-error"
          action={{ label: t('retry'), onClick: () => void faq.refetch() }} />
      )}
      {/* An empty block of the page says so in one line under its heading, at the same left edge (⑦c rule 1, as ⑮'s
          "no skills yet"): not the centred empty state of a whole page, which stood apart from its heading. */}
      {faq.isSuccess && entries.length === 0 && (
        <p className="text-muted-foreground py-2 text-[15px] leading-6" data-testid="help-empty">
          {q ? tApp('takerHelp.noMatch') : t('help.none')}
        </p>
      )}
      {/* ⑦c's ㊲ row: a search with nothing found offers "Ask the AI" across the row, the words carried over. */}
      {faq.isSuccess && entries.length === 0 && q && <AskButton words={q} />}
      <div className="mt-6 flex">
        <MailButton />
      </div>
    </section>
  )
}

/**
 * "Ask the AI" on a page of its own (`/help/ask`; the inbox's links add `?thread=`). The page's name sent with a
 * question is the page the Taker came from (`pages.ts`). Signed out, signing in leads back here.
 */
export function HelpAskPage() {
  const { t } = useTranslation(APP)
  const auth = useOptionalAuth()
  const { path, search } = useLocation()
  if (!auth?.signedIn) return <Redirect to={`/login?next=${encodeURIComponent(path + search)}`} />
  if (!auth.permissions.has(HELP.use)) return <Redirect to="/help" />
  const params = new URLSearchParams(search)
  const threadId = params.get(HELP_THREAD_PARAM)
  // A search that found nothing hands its words over (⑦c ㊲): in the box, not asked until sent.
  const draft = params.get(HELP_DRAFT_PARAM)?.slice(0, 200) ?? undefined
  return (
    <section className="flex flex-col gap-4" aria-labelledby="help-ask-title" data-testid="help-ask">
      <TitleLead id="help-ask-title" title={t('takerHelp.ask')} note={t('takerHelp.askHint')} />
      <HelpChat entry="app" page={askedFrom()} threadId={threadId} draft={draft}
        onThreadChange={(next) => navigate(next ? helpThreadPath(next) : HELP_ASK_PATH, { replace: true })} />
    </section>
  )
}

/** A question's own page: the question as the title (wrapping, not cut), its answer under it (Markdown, no raw HTML). */
export function FaqAnswerPage({ faqId }: { faqId: string }) {
  useClaimHead()
  const { t, i18n: { language } } = useTranslation(QB)
  const { t: tApp } = useTranslation(APP)
  const faq = useFaq('')
  const entry = faq.data?.find((row) => row.faqId === faqId)
  if (faq.isPending) {
    return (
      <Loading>
        <div className="flex flex-col gap-3 pt-2"><Bone.Bar width={80} title /><Bone.Bar width={95} /><Bone.Bar width={60} /></div>
      </Loading>
    )
  }
  if (faq.isError) {
    return <EmptyState titleAs="h1" description={t('failed')} data-testid="faq-error"
      action={{ label: t('retry'), onClick: () => void faq.refetch() }} />
  }
  if (!entry) {
    return <EmptyState titleAs="h1" title={tApp('takerHelp.notFound')} description={tApp('takerHelp.notFoundHint')}
      data-testid="faq-missing" action={{ label: tApp('takerHelp.backToHelp'), to: '/help' }} />
  }
  const question = pickText(entry.question, language)
  const answer = pickText(entry.answer, language)
  return (
    <article className="flex flex-col gap-3" aria-labelledby="faq-title" data-testid="faq-page">
      {/* Board ⑦e2 (v292): ← at the left of the first row, centred on the title's first line. */}
      <div className="flex items-start gap-2 pt-1">
        <span className="flex h-7 shrink-0 items-center"><BackButton /></span>
        <h1 id="faq-title" data-slot="page-title" tabIndex={-1} lang={question.lang}
          className="min-w-0 flex-1 text-[22px] leading-7 font-extrabold outline-none">{question.text}</h1>
      </div>
      <div className="text-[15px] leading-6" data-testid="faq-answer">
        <MarkdownView text={answer.text} lang={answer.lang} />
      </div>
    </article>
  )
}
