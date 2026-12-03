import { i18n, useAuth } from '@jabiz/client'
import { Alert, AlertDescription, Button, ConfirmDialog, PageState } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AreaHeader } from '../frame/AreaHeader'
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
import { ANSWERS_QUERY } from '../pages/ProfileDetails'
import { problemText } from '../qb/problems'
import './messages'
import { opensOf, PROMPTS_QUERY, usePromptCards } from './prompts'

/**
 * A Sponsor's questions (Q119d ㉑+, docs/quizbuks/plans/impl/Q119d.md §3.3): their custom items, answered once and
 * only used to decide which of their quizzes the taker can see and take on. Each says how many quizzes open now need
 * it (the home's prompts); at the bottom, clearing every answer and saving. Reached from the home's line, the
 * Sponsor's page and the profile's "Answers for Sponsors"; never asked at the start of an attempt.
 */
export function QuestionsPage({ sponsor, country }: { sponsor: SponsorRef; country: string | null }) {
  const { t } = useTranslation(APP)
  const asking = useQuery({ queryKey: CUSTOM_QUERIES.sponsor(sponsor), queryFn: () => readAskingSponsor(sponsor) })
  const company = asking.data?.company || t('questions.someSponsor')
  // Kept here: a save or a clear reads the questions again, which starts the form again.
  const [done, setDone] = useState<Done>(null)
  return (
    <section className="flex flex-col gap-4" aria-labelledby="questions-title" data-testid="questions-page">
      <AreaHeader area="home" id="questions-title" title={t('questions.title', { company })} />
      {asking.isPending ? <PageState kind="loading" description={t('questions.loading')} />
        : asking.isError ? <PageState kind="error" description={t('questions.failed')} />
        : asking.data.items.length === 0 ? <PageState kind="empty" description={t('questions.none')}
          data-testid="questions-none" />
        // A new read (after clearing) starts the form again from what the server holds.
        : <QuestionsForm key={asking.dataUpdatedAt} sponsor={sponsor} asking={asking.data} company={company}
          country={country} done={done} setDone={setDone} />}
    </section>
  )
}

type Done = 'saved' | 'cleared' | null

function QuestionsForm({ sponsor, asking, company, country, done, setDone }: { sponsor: SponsorRef;
  asking: AskingSponsor; company: string; country: string | null; done: Done; setDone: (done: Done) => void }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const language = i18n.language
  const [values, setValues] = useState<Record<string, CustomAnswer>>(() => answersOf(asking.items))
  const [clearing, setClearing] = useState(false)
  const prompts = usePromptCards(country)
  // Saving needs a verified address, as the profile's details do (the processes say `requiresVerifiedEmail`).
  const { emailVerified } = useAuth()
  const hadAnswers = asking.items.some(hasAnswer)
  // Asked now; a disabled item comes only when answered, shown read-only so that its answer can still be cleared.
  const asked = asking.items.filter((item) => item.active)
  const kept = asking.items.filter((item) => !item.active)

  // What the answers decide follows them: the home, its prompts, the publications' pages and the profile's lists.
  const refresh = () => Promise.all([['qb', 'feed'], PROMPTS_QUERY, ['qb', 'publication'], CUSTOM_QUERIES.all,
    ANSWERS_QUERY].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  const save = useMutation({
    mutationFn: () => saveCustomAnswers(sponsor, asked.map((item) => values[item.key])),
    onSuccess: async () => {
      setDone('saved')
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
  const problem = save.error ?? clear.error

  return (
    <div className="flex flex-col gap-6" data-testid="questions-form">
      <p className="text-muted-foreground text-[15px] leading-5">{t('questions.intro', { company })}</p>
      {/* The questions run across the column, as the quiz's options do. */}
      <div className="-mx-4 flex flex-col gap-8">
        {asked.map((item) => {
          const opens = prompts.data ? opensOf(prompts.data, item.key) : 0
          return (
            <CustomItemQuestion key={item.key} item={item} value={values[item.key]} language={language}
              onChange={(answer) => {
                setDone(null)
                setValues((current) => ({ ...current, [item.key]: answer }))
              }}
              note={opens > 0 && !answered(values[item.key]) && (
                <p className="text-primary text-[13px] leading-4 font-medium" data-testid="questions-opens">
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
      <div className="flex flex-col gap-3 border-t pt-4">
        {!emailVerified && (
          <p className="text-muted-foreground text-sm" data-testid="questions-verify">{t('questions.verifyFirst')}</p>
        )}
        {problem && (
          <Alert variant="destructive" data-testid="questions-error">
            <AlertDescription>{problemText(problem)}</AlertDescription>
          </Alert>
        )}
        <p className="text-sm" role="status" data-testid="questions-state">
          {done ? <span className="flex items-center gap-2"><CircleCheck aria-hidden className="size-4" />
            {t(done === 'saved' ? 'questions.saved' : 'questions.cleared')}</span>
            : missing > 0 ? <span className="text-muted-foreground">{t('questions.unanswered', { count: missing })}</span>
            : null}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {hadAnswers
            ? <Button type="button" variant="outline" disabled={clear.isPending || !emailVerified} onClick={() => setClearing(true)}
              data-testid="questions-clear">{t('questions.clear')}</Button>
            : <span />}
          {asked.length > 0 ? <Button type="button" disabled={save.isPending || !emailVerified || missing === asked.length}
            onClick={() => { setDone(null); save.mutate() }} data-testid="questions-save">
            {t('questions.save')}
          </Button> : <span />}
        </div>
      </div>
      <ConfirmDialog open={clearing} onOpenChange={setClearing} title={t('questions.clearTitle', { company })}
        description={t('questions.clearText')} cancelLabel={t('questions.keep')} confirmLabel={t('questions.clearConfirm')}
        onConfirm={() => { setDone(null); clear.mutate() }} />
    </div>
  )
}
