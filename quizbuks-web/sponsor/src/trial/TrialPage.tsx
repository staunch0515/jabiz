import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, cn, RadioGroup, RadioGroupItem, Skeleton } from '@jabiz/ui'
import { Check, X } from 'lucide-react'
import { SPONSOR } from '../messages'
import { publicQuery } from '../qb/legal'
import { QB } from '../qb/messages'
import { BECOME_SPONSOR_PATH } from '../apply/GatePage'
import { hrefOf } from '../qb/router'

/** The public template of the trials that went out (backend `qb.public.prospect-trial`, Q48c). */
export const TRIAL_TEMPLATE = 'qb.public.prospect-trial'
/** The trial page's address: `/try/<key>`, the random key of the prospecting mail's link. */
export const TRIAL_PREFIX = '/try/'

/** The key of a trial page's address; null for any other page. */
export function trialKeyOf(path: string): string | null {
  if (!path.startsWith(TRIAL_PREFIX)) return null
  const key = path.slice(TRIAL_PREFIX.length)
  return /^[0-9a-f]{48}$/.test(key) ? key : null
}

interface TrialOption { text: string; correct: boolean }
interface Trial { title: string; intro: string | null; questions: { stem: string; options: TrialOption[] }[] }
interface TrialRow {
  trialKey: string
  company: string | null
  language: string | null
  trial: string | null
  /** Q119h: the site the questions came from, and the operator that prepared the trial. */
  domain: string | null
  operatorName: string | null
  operatorDefault: boolean | null
  /** Q124: the operator's push code in use (none: the platform's way, no code). */
  pushCode: string | null
}

export interface TrialData {
  company: string | null
  language: string | null
  domain: string | null
  operatorName: string | null
  operatorDefault: boolean
  pushCode: string | null
  trial: Trial
}

async function readTrial(key: string): Promise<TrialData | null> {
  const row = (await publicQuery<TrialRow>(TRIAL_TEMPLATE, { key }, 1))[0]
  if (!row?.trial) return null
  return { company: row.company, language: row.language, domain: row.domain, operatorName: row.operatorName,
    operatorDefault: row.operatorDefault === true,
    pushCode: row.pushCode && /^[0-9A-Z]{1,16}$/.test(row.pushCode) ? row.pushCode : null, trial: JSON.parse(row.trial) as Trial }
}

/** S4's progress: a short bar a question, filled up to the one shown. */
function Progress({ at, total }: { at: number; total: number }) {
  return (
    <span aria-hidden className="flex gap-1.5" data-testid="trial-progress">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn('h-1.5 w-7 rounded-full', i <= at ? 'bg-primary' : 'bg-border')} />
      ))}
    </span>
  )
}

/**
 * Where S4's sign-up leads (Q124 decisions 2 and 6): the App's page of becoming a Sponsor by the operator's push code
 * (`/r/<code>`, the short link the operator prints), else S5g with the platform's QR code (no code); with the trial's key, which the
 * gate quiz's attempt keeps, so that on applying the questions wait as a quiz. Nothing is kept in this browser.
 */
export function trialSignUpLink(trialKey: string | undefined, data: TrialData | undefined): string {
  const src = trialKey && data ? `?src=${trialKey}` : ''
  // Without a code, board S5g of this site: the platform's QR code, carrying the key.
  return data?.pushCode ? `/r/${data.pushCode}${src}` : hrefOf(`${BECOME_SPONSOR_PATH}${src}`)
}

/** S4's dark card beside the question: publish a quiz like this one, and who prepared the trial. */
function SignUpCard({ trialKey, data }: { trialKey?: string; data?: TrialData }) {
  const { t } = useTranslation(SPONSOR)
  // P28 (S4-2): without a trial (gone, or not read), the same panel says it in general and signs up without its key.
  const signUp = trialSignUpLink(trialKey, data)
  const count = data?.trial.questions.length ?? 0
  return (
    <aside aria-labelledby="trial-cta-title" data-testid="trial-cta"
      className="flex flex-[1_1_320px] flex-col gap-3 rounded-2xl bg-[var(--entry-panel,var(--primary))] p-6
        text-[var(--entry-panel-foreground,var(--primary-foreground))]">
      <h2 id="trial-cta-title" className="text-xl font-extrabold">{t('trial.ctaTitle')}</h2>
      <p className="text-[0.9375rem] leading-relaxed">{data ? t('trial.cta', { count }) : t('trial.ctaGeneric')}</p>
      <Button asChild className="rounded-full bg-[var(--entry-panel-foreground,var(--primary-foreground))]
        text-[var(--entry-panel,var(--primary))] hover:opacity-90">
        <a href={signUp} data-testid="trial-signup">{t('trial.signUp')}</a>
      </Button>
      {data?.operatorName && (
        <p className="text-[0.8125rem] leading-relaxed opacity-80" data-testid="trial-operator">
          {data.operatorDefault ? t('trial.byPlatform')
            : t('trial.byOperator', { operator: data.operatorName })}
        </p>
      )}
    </aside>
  )
}

/**
 * The trial quiz a prospecting mail invites a business to (Q48c; Q119h, board S4): made from its own site, answered
 * here without an account one question at a time and checked in the page (nothing is sent or kept), then the score
 * and each answer (a state the board leaves out). Beside it, the invitation to sign up as a Sponsor: the App's page of
 * becoming one by the operator's push code (else this site's page of the platform's code, S5g), with the trial's key (`?src=`), so the platform can tell which mail brought
 * it and, on applying, keeps the questions as a quiz draft.
 */
export default function TrialPage({ trialKey }: { trialKey: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const trial = useQuery({ queryKey: ['qb', 'trial', trialKey], queryFn: () => readTrial(trialKey), retry: false })
  const [chosen, setChosen] = useState<Record<number, number>>({})
  const [at, setAt] = useState(0)
  const [checked, setChecked] = useState(false)
  if (trial.isPending) {
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-3 px-4 pt-9 md:px-7" data-testid="trial-loading">
        <Skeleton className="h-4 w-72" />
        <Skeleton className="h-9 w-3/4" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    )
  }
  const frame = 'mx-auto flex w-full max-w-[1100px] flex-col gap-5.5 px-4 pt-9 pb-14 md:px-7'
  // P28 (S4-2, ⑦d): a trial that could not be read, or is gone, says what happened, then the board's own way on
  // (「想发布这样的知识问答？」 + 「注册成为发起方」).
  if (trial.isError) {
    return (
      <div className={frame} data-testid="trial-failed">
        <div className="flex flex-wrap items-start gap-6">
          {/* P28 (⑦d): said as the other loading errors are (「没能…」 with 重试), not in the danger colour. */}
          <div role="alert" className="flex flex-[999_1_540px] flex-wrap items-center justify-between gap-3">
            <span className="text-muted-foreground text-sm">{t('trial.failed')}</span>
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => void trial.refetch()}>
              {tQb('retry')}</Button>
          </div>
          <SignUpCard />
        </div>
      </div>
    )
  }
  if (!trial.data) {
    return (
      <div className={frame} data-testid="trial-missing">
        <div className="flex flex-wrap items-start gap-6">
          <section aria-labelledby="trial-missing-title" className="flex flex-[999_1_540px] flex-col gap-2">
            <h1 id="trial-missing-title" className="text-3xl leading-tight font-extrabold"
              data-slot="page-title">{t('trial.missingTitle')}</h1>
            <p className="text-base leading-relaxed">{t('trial.missingBody')}</p>
          </section>
          <SignUpCard />
        </div>
      </div>
    )
  }
  const data = trial.data
  const { trial: quiz, company, language, domain } = data
  const total = quiz.questions.length
  const right = quiz.questions.filter((q, i) => q.options[chosen[i]]?.correct).length
  const question = quiz.questions[at]
  const last = at === total - 1
  const mine = chosen[at]
  return (
    <div className={frame} data-testid="trial-page">
      <header className="flex flex-col gap-2">
        {company && (
          <p className="text-muted-foreground text-sm" data-testid="trial-made-for">
            {domain ? t('trial.madeForSite', { company, domain }) : t('trial.madeFor', { company })}
          </p>
        )}
        <h1 className="text-[2.125rem] leading-tight font-extrabold" data-slot="page-title">{t('trial.title')}</h1>
        <p className="text-base leading-relaxed">{t('trial.intro', { count: total, minutes: Math.max(1, Math.ceil(total / 3)) })}</p>
      </header>
      <div className="flex flex-wrap items-start gap-6">
        {checked ? (
          <section aria-labelledby="trial-score" data-testid="trial-result" lang={language ?? undefined}
            className="bg-card flex flex-[999_1_540px] flex-col gap-4 rounded-2xl border p-6.5">
            <h2 id="trial-score" className="text-[1.375rem] font-extrabold" role="status" data-testid="trial-score"
              lang={i18n.language}>{t('trial.score', { right, total })}</h2>
            <ol className="flex flex-col border-t">
              {quiz.questions.map((q, qi) => {
                const ok = q.options[chosen[qi]]?.correct === true
                const answer = q.options.find((option) => option.correct)
                return (
                  <li key={qi} className="flex items-start gap-3 border-b px-3 py-3.5" data-testid="trial-feedback">
                    {ok ? <Check aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
                      : <X aria-hidden className="text-destructive mt-0.5 size-5 shrink-0" />}
                    <span className="flex flex-col gap-1">
                      <span className="font-bold">{q.stem}</span>
                      <span className="text-muted-foreground text-sm" lang={i18n.language}>
                        {ok ? t('trial.right') : t('trial.wrong', { answer: answer?.text ?? '' })}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ol>
            <div className="flex justify-end">
              <Button variant="outline" className="rounded-full" data-testid="trial-again" onClick={() => {
                setChosen({})
                setAt(0)
                setChecked(false)
              }}>{t('trial.again')}</Button>
            </div>
          </section>
        ) : (
          <section aria-labelledby="trial-stem" data-testid="trial-question"
            className="bg-card flex flex-[999_1_540px] flex-col gap-4 rounded-2xl border p-6.5">
            <div className="flex items-center gap-2.5">
              <span className="text-muted-foreground flex-1 text-sm" data-testid="trial-position">
                {t('trial.question', { n: at + 1, total })}
              </span>
              <Progress at={at} total={total} />
            </div>
            <h2 id="trial-stem" className="text-[1.375rem] leading-normal font-extrabold" lang={language ?? undefined}>
              {question.stem}
            </h2>
            <RadioGroup aria-labelledby="trial-stem" value={mine == null ? '' : String(mine)}
              onValueChange={(value) => setChosen((current) => ({ ...current, [at]: Number(value) }))}>
              <ul className="flex flex-col border-t" lang={language ?? undefined}>
                {question.options.map((option, oi) => {
                  const id = `trial-q${at}-o${oi}`
                  const on = mine === oi
                  return (
                    <li key={oi} className="border-b">
                      {/* As the Takers' options (board ⑧): a full-width row, the whole row light green when chosen. */}
                      <label htmlFor={id} data-testid="trial-option" data-checked={on || undefined}
                        className={cn('flex cursor-pointer items-center gap-3 px-3 py-3.5 text-base',
                          on ? 'bg-accent font-bold' : 'hover:bg-accent/60')}>
                        <RadioGroupItem id={id} value={String(oi)}
                          className="data-[state=checked]:border-primary size-5 border-2 [&_svg]:size-2.5" />
                        <span>{option.text}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </RadioGroup>
            <div className="flex justify-end">
              <Button className="rounded-full" disabled={mine == null} data-testid={last ? 'trial-check' : 'trial-next'}
                onClick={() => (last ? setChecked(true) : setAt(at + 1))}>
                {last ? t('trial.check') : t('trial.next')}
              </Button>
            </div>
          </section>
        )}
        <SignUpCard trialKey={trialKey} data={data} />
      </div>
    </div>
  )
}
