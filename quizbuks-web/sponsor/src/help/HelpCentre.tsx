import { LANGUAGE_NAMES, languages, useOptionalAuth, type Language } from '@jabiz/client'
import { Button, cn, Input, MarkdownView, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { BrandMark } from '../qb/Illustrations'
import { chooseLanguage } from '../qb/language'
import { legalPath, pickText, readFaq, readLegal, type FaqEntry, type LegalKind } from '../qb/legal'
import { QB } from '../qb/messages'
import { Link, navigate } from '../qb/router'
import './centreMessages'

/** The help's groups in the board's order (S3); the terms are the last, a group of their own. */
export const HELP_GROUPS = ['START', 'QUIZZES', 'PUBLISH', 'SKILLS', 'TAKERS', 'MONEY', 'COMPANY'] as const
export type HelpGroup = (typeof HELP_GROUPS)[number]

/**
 * The group of a question's category: the Sponsors' seven categories are the groups themselves (Q119h); the older
 * categories go to the group that took them over, so the published questions need no move (the content managers
 * recategorise them at leisure). An unknown category is a question before you start.
 */
export function groupOf(category: string): HelpGroup {
  if ((HELP_GROUPS as readonly string[]).includes(category)) return category as HelpGroup
  switch (category) {
    case 'PUBLISHING': return 'PUBLISH'
    case 'BILLING': return 'MONEY'
    case 'ACCOUNT': return 'COMPANY'
    default: return 'START'
  }
}

/** The texts the help lists under "Terms and policies" (S3: the Sponsors' terms, the privacy policy, the commerce notice). */
const TERMS: readonly LegalKind[] = ['TERMS_SPONSOR', 'PRIVACY', 'COMMERCE_NOTICE']

function useSettled(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}

function Question({ entry }: { entry: FaqEntry }) {
  const { i18n: { language } } = useTranslation(QB)
  const question = pickText(entry.question, language)
  const answer = pickText(entry.answer, language)
  return (
    <details className="group border-t" data-testid="faq-entry">
      <summary className="focus-visible:ring-ring/50 flex cursor-pointer list-none items-center justify-between gap-2
        px-5 py-3.5 text-[0.9375rem] font-bold outline-none focus-visible:ring-[3px] focus-visible:ring-inset">
        <span lang={question.lang}>{question.text}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-3.5 text-[0.9375rem] leading-relaxed" data-testid="faq-answer">
        <MarkdownView text={answer.text} lang={answer.lang} />
      </div>
    </details>
  )
}

/** One row of "Terms and policies": the text's name, its version in effect with its date, and the way to read it. */
function TermsRow({ kind }: { kind: LegalKind }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const legal = useQuery({ queryKey: ['qb', 'legal', kind], queryFn: () => readLegal(kind) })
  const date = (at: string) => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(new Date(at))
  const row = legal.data
  return (
    <Link to={legalPath(kind)} data-testid={`help-terms-${kind}`}
      className="hover:bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-5 py-3.5">
      <span className="flex-1 text-[0.9375rem] font-bold sm:min-w-60">{tQb(`legal.kinds.${kind}`)}</span>
      {/* S3 at 390: the title and "read all" on one row, the version and date under them. */}
      <span className="text-muted-foreground order-last basis-full text-sm sm:order-none sm:w-56 sm:basis-auto"
        data-testid={`help-terms-version-${kind}`}>
        {legal.isPending ? <Skeleton className="h-4 w-40" />
          : row?.versionNo && row.effectiveAt ? t(kind === 'COMMERCE_NOTICE' ? 'helpCentre.updated' : 'helpCentre.version',
            { n: row.versionNo, date: date(row.effectiveAt) })
            : row?.upcomingVersionNo && row.upcomingEffectiveAt
              ? t('helpCentre.upcoming', { n: row.upcomingVersionNo, date: date(row.upcomingEffectiveAt) }) : null}
      </span>
      <span className="text-primary text-sm font-bold">{t('helpCentre.readAll')}</span>
    </Link>
  )
}

/** The languages side by side (S3's header, as the entry pages'). */
export function LanguageLinks() {
  const { t, i18n } = useTranslation(SPONSOR)
  return (
    <div role="group" aria-label={t('helpCentre.languages')} className="flex shrink-0 gap-0.5 text-[0.8125rem]"
      data-testid="public-languages">
      {languages.map((lang) => {
        const current = lang === i18n.language
        return (
          <button key={lang} type="button" lang={lang} aria-pressed={current}
            onClick={() => void chooseLanguage(lang as Language)}
            className={cn('focus-visible:ring-ring/50 rounded-md px-2 py-1 outline-none focus-visible:ring-[3px]',
              current ? 'font-extrabold' : 'text-muted-foreground hover:text-foreground')}>
            {LANGUAGE_NAMES[lang]}
          </button>
        )
      })}
    </div>
  )
}

/** S3's header before signing in: the Sponsor app's name, the languages, signing in and signing up. */
export function PublicHeader({ signUp = true }: { signUp?: boolean }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <header className="bg-card border-b">
      {/* One row at every width, as the board's (S3, S4): on a phone the app's name is read out only, the mark stays. */}
      <div className="mx-auto flex min-h-16 max-w-[1360px] flex-nowrap items-center gap-x-2 px-4 py-2 sm:gap-x-4 md:px-7"
        data-testid="public-header-row">
        <span className="mr-auto inline-flex min-w-0 items-center gap-2" data-testid="wordmark">
          <BrandMark className="size-7 shrink-0" />
          <span className="max-sm:sr-only truncate text-[0.9375rem] tracking-tight">
            <span className="font-extrabold">{t('shell.wordmark.product')}</span>{' '}
            <span className="font-medium opacity-75">{t('shell.wordmark.role')}</span></span>
        </span>
        <LanguageLinks />
        <Link to="/login" className="shrink-0 text-[0.9375rem] font-bold" data-testid="public-back">{t('helpCentre.signIn')}</Link>
        {signUp && (
          <Button className="shrink-0 rounded-full max-sm:h-9 max-sm:px-3" onClick={() => navigate('/signup')}
            data-testid="public-sign-up">
            {t('helpCentre.signUp')}
          </Button>
        )}
      </div>
    </header>
  )
}

/**
 * The help and the texts (Q119h, board S3): the sections on the left (each a jump to its card), the search, a card a
 * group of the published questions, the terms and policies with their versions, and, signed out, where the questions
 * are once signed in. Readable without signing in (public templates `qb.public.faq`, `qb.public.legal`).
 */
export function HelpCentre() {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const signedIn = !!useOptionalAuth()?.signedIn
  const [search, setSearch] = useState('')
  const q = useSettled(search.trim())
  const faq = useQuery({ queryKey: ['qb', 'faq', 'SPONSOR', q], queryFn: () => readFaq('SPONSOR', q) })
  const groups = new Map<HelpGroup, FaqEntry[]>()
  for (const entry of faq.data ?? []) {
    const group = groupOf(entry.category)
    groups.set(group, [...(groups.get(group) ?? []), entry])
  }
  const shown = HELP_GROUPS.filter((group) => groups.has(group))
  const toc = [...HELP_GROUPS, 'TERMS'] as const
  const [current, setCurrent] = useState<string>('START')

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-start gap-6 px-4 pt-7 pb-14 md:px-7" data-testid="help">
      <nav aria-label={t('helpCentre.sections')} // S3: at 390 the contents wrap above the questions; from md they are the left column.
        className="flex w-full flex-wrap gap-1 md:w-60 md:shrink-0 md:flex-col md:flex-nowrap md:gap-0.5"
        data-testid="help-toc">
        {toc.map((key) => (
          <a key={key} href={`#help-${key}`} aria-current={current === key ? 'true' : undefined}
            onClick={() => setCurrent(key)}
            className={cn('rounded-[10px] px-3 py-2 text-sm',
              current === key ? 'bg-muted font-extrabold' : 'hover:bg-muted/60 font-medium')}>
            {t(`helpCentre.groups.${key}`)}
          </a>
        ))}
      </nav>
      <div className="flex min-w-0 flex-[999_1_640px] flex-col gap-4.5">
        <h1 className="text-[2rem] font-extrabold" id="help-title" data-slot="page-title">{t('helpCentre.title')}</h1>
        <div role="search">
          <Input id={`${id}-search`} type="search" value={search} maxLength={100} aria-label={t('helpCentre.search')}
            placeholder={t('helpCentre.placeholder')} data-testid="help-search" data-shape="box"
            className="h-11 px-4.5" onChange={(event) => setSearch(event.target.value)} />
        </div>
        {faq.isPending && (
          <div className="bg-card flex flex-col gap-3 rounded-2xl border p-5" data-testid="help-loading">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        )}
        {faq.isSuccess && shown.length === 0 && (
          <p className="text-muted-foreground text-sm" data-testid="help-empty">
            {q ? t('helpCentre.empty') : t('helpCentre.none')}
          </p>
        )}
        {shown.map((group) => (
          <section key={group} id={`help-${group}`} aria-labelledby={`${id}-${group}`}
            className="bg-card scroll-mt-4 overflow-hidden rounded-2xl border" data-testid={`help-group-${group}`}>
            <h2 id={`${id}-${group}`} className="px-5 pt-4 pb-2 text-lg font-extrabold">{t(`helpCentre.groups.${group}`)}</h2>
            {groups.get(group)!.map((entry) => <Question key={entry.faqId} entry={entry} />)}
          </section>
        ))}
        <section id="help-TERMS" aria-labelledby={`${id}-terms`}
          className="bg-card scroll-mt-4 overflow-hidden rounded-2xl border" data-testid="help-terms">
          <h2 id={`${id}-terms`} className="px-5 pt-4 pb-2 text-lg font-extrabold">{t('helpCentre.groups.TERMS')}</h2>
          {TERMS.map((kind) => <TermsRow key={kind} kind={kind} />)}
        </section>
        {!signedIn && (
          <p className="text-muted-foreground text-[0.8125rem] leading-relaxed" data-testid="help-signed-out-note">
            {t('helpCentre.signedOutNote')}
          </p>
        )}
      </div>
    </div>
  )
}
