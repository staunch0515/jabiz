import { i18n, useAuth } from '@jabiz/client'
import { Alert, AlertDescription, Button, cn, PageState, Sheet, SheetContent, SheetDescription, SheetTitle } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, Loader } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { CustomItemQuestion } from '../qb/CustomItemQuestion'
import {
  answered,
  answersOf,
  answerText,
  clearCustomAnswers,
  CUSTOM_QUERIES,
  hasAnswer,
  readAskingSponsor,
  saveCustomAnswers,
  textIn,
  type AskingSponsor,
  type CustomAnswer,
  type SponsorRef,
} from '../qb/customItems'
import { useClaimHead, useHideNav } from '../frame/Header'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { SheetHandle, SHEET_CLASS } from '../report/ReportSheet'
import { OUTLINE_PILL } from '../share/site/style'
import { FileImage } from '../qb/FileImage'
import { Link } from '../qb/router'
import { ANSWERS_QUERY } from '../pages/ProfileDetails'
import { problemText } from '../qb/problems'
import './messages'
import { needing, opensOf, PROMPTS_QUERY, usePromptCards, useSponsorCards } from './prompts'

/**
 * A Sponsor's questions (Q119d ㉑+, docs/quizbuks/plans/impl/Q119d.md §3.3): their custom items, answered once and
 * only used to decide which of their quizzes the taker can see and take on. Each says how many quizzes open now need
 * it (the home's prompts); at the bottom, clearing every answer and saving. Reached from the home's line, the
 * Sponsor's page and the profile's "Answers for Sponsors"; never asked at the start of an attempt.
 */
export function QuestionsPage({ sponsor, country }: { sponsor: SponsorRef; country: string | null }) {
  const { t } = useTranslation(APP)
  // The Sponsor's row is the page's head (the prototype): no bar of the frame's, no ‹, above it.
  useClaimHead()
  // A sub page with its buttons pinned at the bottom (the boards ㉑+ ㉑+b): no bottom menu over them (T4c).
  useHideNav()
  const asking = useQuery({ queryKey: CUSTOM_QUERIES.sponsor(sponsor), queryFn: () => readAskingSponsor(sponsor) })
  const company = asking.data?.company || t('questions.someSponsor')
  // Kept here: a save or a clear reads the questions again, which starts the form again.
  const [done, setDone] = useState<Done>(null)
  return (
    // As tall as the screen at least, so that the buttons sit at its bottom on a short form too (the boards).
    <section className="flex min-h-[calc(100dvh-2rem)] flex-col gap-4" aria-labelledby="questions-title"
      data-testid="questions-page">
      {/* ⑦d: grey rows of the page's shape while it loads, not a spinner in the middle (T4c). */}
      {asking.isPending ? <Loading><RowPlaceholder /></Loading>
        : asking.isError ? <PageState kind="error" description={t('questions.failed')} />
        : asking.data.items.length === 0 ? <PageState kind="empty" description={t('questions.none')}
          data-testid="questions-none" />
        : (
          <>
            <AskingHead asking={asking.data} company={company} />
            {/* A new read (after clearing) starts the form again from what the server holds. */}
            <QuestionsForm key={asking.dataUpdatedAt} sponsor={sponsor} asking={asking.data} company={company}
              country={country} done={done} setDone={setDone} />
          </>
        )}
    </section>
  )
}

/**
 * The page's head (㉑+, the prototype of 2026-12-03): the Sponsor as the header of their own pages has them (52 px
 * avatar, the full name in 19 px) and how many things they would like to know; the whole block leads to their page
 * when they have one. No ‹ on this page (the prototype).
 */
function AskingHead({ asking, company }: { asking: AskingSponsor; company: string }) {
  const { t } = useTranslation(APP)
  const count = asking.items.filter((item) => item.active).length
  const body = (
    <>
      {asking.avatar
        ? <FileImage fileId={asking.avatar} variant="w128" alt="" className="size-13 shrink-0 rounded-full object-cover" />
        // No picture: the name's first character on the brand's colour (㉑+'s head, as ㉒'s).
        : <span aria-hidden className="bg-primary text-primary-foreground flex size-13 shrink-0 items-center justify-center rounded-full text-[20px] font-bold">
          {company.trim().charAt(0).toUpperCase()}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <h1 id="questions-title" data-slot="page-title" tabIndex={-1}
          className="truncate text-[19px] leading-6 font-bold outline-none">{company}</h1>
        <span className="text-muted-foreground text-[15px] leading-5" data-testid="questions-asking">
          {t('questions.asking', { count })}</span>
      </span>
    </>
  )
  return asking.handle
    ? <Link to={`/s/${encodeURIComponent(asking.handle)}`} data-testid="questions-sponsor"
      className="hover:bg-accent/60 -mx-4 flex items-center gap-3 px-4 py-2">{body}</Link>
    : <div className="flex items-center gap-3 py-2" data-testid="questions-sponsor">{body}</div>
}

/** ㉑+'s main button: black, round, across the column (the boards). */
const MAIN = 'bg-foreground text-background hover:bg-foreground/90 h-12 w-full rounded-full text-[16px] font-bold'

/** What the last save or clear did: a save says how many more quizzes it opened. */
type Done = { saved: number } | 'cleared' | null

function QuestionsForm({ sponsor, asking, company, country, done, setDone }: { sponsor: SponsorRef;
  asking: AskingSponsor; company: string; country: string | null; done: Done; setDone: (done: Done) => void }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const language = i18n.language
  const [values, setValues] = useState<Record<string, CustomAnswer>>(() => answersOf(asking.items))
  const [clearing, setClearing] = useState(false)
  const prompts = usePromptCards(country)
  // The quizzes shown now that ask for this Sponsor's items: what a save adds to, and what a clear would hide.
  const cards = useSponsorCards(asking.company ? { company: asking.company, handle: asking.handle } : null, country)
  // Saving needs a verified address, as the profile's details do (the processes say `requiresVerifiedEmail`).
  const { emailVerified } = useAuth()
  const hadAnswers = asking.items.some(hasAnswer)
  // Asked now; a disabled item comes only when answered, shown read-only so that its answer can still be cleared.
  const asked = asking.items.filter((item) => item.active)
  const kept = asking.items.filter((item) => !item.active)

  // What the answers decide follows them: the home, its prompts, the publications' pages and the profile's lists.
  const refresh = () => Promise.all([['qb', 'feed'], PROMPTS_QUERY, ['qb', 'publication'], CUSTOM_QUERIES.all,
    ANSWERS_QUERY].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  const keys = asking.items.map((item) => item.key)
  const save = useMutation({
    mutationFn: async () => {
      // The quizzes the answers open are those shown after the save and not before (read just around it).
      const before = asking.company ? new Set(needing(await cards.read(), keys)) : null
      await saveCustomAnswers(sponsor, asked.map((item) => values[item.key]))
      if (!before) return 0
      return needing(await cards.read(), keys).filter((id) => !before.has(id)).length
    },
    onSuccess: async (saved) => {
      setDone({ saved })
      await refresh()
    },
  })
  const clear = useMutation({
    mutationFn: () => clearCustomAnswers(sponsor),
    onSuccess: async () => {
      setDone('cleared')
      await refresh()
    },
  })
  const missing = asked.filter((item) => !answered(values[item.key])).length
  // ㉑+b: coming back to answers already saved shows them saved, as right after saving, until one is changed.
  const [changed, setChanged] = useState(false)
  const shown: Done = done ?? (hadAnswers && !changed ? { saved: 0 } : null)
  // What clearing would hide now: the quizzes shown that ask for one of the items answered.
  const hidden = cards.data ? needing(cards.data, asking.items.filter(hasAnswer).map((item) => item.key)).length : null
  const problem = save.error ?? clear.error

  return (
    <div className="flex flex-1 flex-col gap-6" data-testid="questions-form">
      <p className="text-muted-foreground text-[15px] leading-5">{t('questions.intro', { company })}</p>
      {/* The questions run across the column, as the quiz's options do. */}
      <div className="-mx-4 flex flex-col gap-8">
        {asked.map((item) => {
          const opens = prompts.data ? opensOf(prompts.data, item.key) : 0
          return (
            <CustomItemQuestion key={item.key} item={item} value={values[item.key]} language={language}
              onChange={(answer) => {
                setDone(null)
                setChanged(true)
                setValues((current) => ({ ...current, [item.key]: answer }))
              }}
              note={opens > 0 && !answered(values[item.key]) && (
                // ㉑+: a small green line with ✻ (the board's eight-ray mark) under the question.
                <p className="text-primary flex items-center gap-1 text-[13px] leading-4 font-bold" data-testid="questions-opens">
                  <Loader aria-hidden strokeWidth={2.4} className="size-3.5 shrink-0" />
                  {t('questions.opens', { count: opens })}
                </p>
              )} />
          )
        })}
      </div>
      {kept.length > 0 && (
        <section aria-labelledby="questions-kept-title" className="flex flex-col gap-2" data-testid="questions-kept">
          <h2 id="questions-kept-title" className="text-[15px] leading-5 font-semibold">{t('questions.keptTitle')}</h2>
          <p className="text-muted-foreground text-[13px] leading-4">{t('questions.keptHint', { company })}</p>
          <ul className="-mx-4 flex flex-col divide-y border-y">
            {kept.map((item) => (
              <li key={item.key} className="flex flex-col gap-1 px-4 py-3" data-testid="questions-kept-item">
                <span className="text-[15px] leading-5">{textIn(item.question, language)}</span>
                <span className="text-muted-foreground text-[13px] leading-4">{answerText(item, language)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Pinned at the bottom of the screen (the boards), above nothing: the page has no bottom menu. */}
      <div className="bg-background sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),1.375rem)]">
        {!emailVerified && (
          <p className="text-muted-foreground text-sm" data-testid="questions-verify">{t('questions.verifyFirst')}</p>
        )}
        {problem && (
          <Alert variant="destructive" data-testid="questions-error">
            <AlertDescription>{problemText(problem)}</AlertDescription>
          </Alert>
        )}
        <p className="text-center text-[13px] leading-5" role="status" data-testid="questions-state">
          {/* ㉑+b: 「✓ 已保存」 in the brand's green, with 「· 多了 N 个…」 when the save opened quizzes. */}
          {shown ? <span className="text-primary inline-flex items-center gap-1.5 font-medium" data-testid="questions-saved">
            <CircleCheck aria-hidden className="size-4 shrink-0" />
            {shown === 'cleared' ? t('questions.cleared')
              : shown.saved > 0 ? t('questions.savedOpened', { count: shown.saved }) : t('questions.saved')}</span>
            : missing > 0 ? <span className="text-muted-foreground">{t('questions.unanswered', { count: missing })}</span>
            : null}
        </p>
        {/* One under another (the prototype): the main button across the column, clearing under it. */}
        {shown && shown !== 'cleared'
          ? <Button asChild size="lg" className={MAIN}>
            <Link to="/" data-testid="questions-home">{t('questions.goHome')}</Link>
          </Button>
          : asked.length > 0 && <Button type="button" size="lg" className={MAIN}
            disabled={save.isPending || !emailVerified || missing === asked.length}
            onClick={() => { setDone(null); setChanged(false); save.mutate() }} data-testid="questions-save">
            {t('questions.save')}
          </Button>}
        {hadAnswers && (
          <Button type="button" variant="outline" className={cn(OUTLINE_PILL, 'w-full')}
            disabled={clear.isPending || !emailVerified}
            onClick={() => setClearing(true)} data-testid="questions-clear">{t('questions.clear')}</Button>
        )}
      </div>
      {/* ㉑+c: a sheet from the bottom with its handle, the red 清掉 over 保留, both round (T4c). */}
      <Sheet open={clearing} onOpenChange={setClearing}>
        <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="questions-clear-sheet">
          <SheetHandle />
          <SheetTitle className="text-[20px] leading-[1.35] font-extrabold">{t('questions.clearTitle', { company })}</SheetTitle>
          <SheetDescription className="text-muted-foreground mt-3 text-[15px] leading-[1.6]">
            {hidden == null ? t('questions.clearText')
              : hidden === 0 ? t('questions.clearTextNone') : t('questions.clearTextCount', { count: hidden })}
          </SheetDescription>
          <div className="mt-[18px] flex flex-col gap-3">
            <Button type="button" variant="destructive" className="h-12 rounded-full text-[16px] font-bold"
              data-testid="questions-clear-confirm"
              onClick={() => { setClearing(false); setDone(null); setChanged(false); clear.mutate() }}>
              {t('questions.clearConfirm')}</Button>
            <Button type="button" variant="outline" className={cn(OUTLINE_PILL, 'h-12 text-[16px]')}
              data-testid="questions-clear-keep" onClick={() => setClearing(false)}>{t('questions.keep')}</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
