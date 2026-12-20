import { cn, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, MessageCircleQuestion } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import {
  CUSTOM_QUERIES,
  hasAnswer,
  questionsPath,
  readAnsweredSponsors,
  readAskingSponsor,
} from '../qb/customItems'
import { Bone, Loading } from '../frame/Placeholder'
import { FileImage } from '../qb/FileImage'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'
import './messages'
import '../pages/account/messages'
import { promptOf, usePromptCards } from './prompts'

/** A row across the column that is one link: an icon, two lines, the chevron (no loose text links). */
function EntryRow({ to, icon, title, hint, testId }: { to: string; icon: React.ReactNode; title: string; hint: string;
  testId: string }) {
  return (
    <Link to={to} data-testid={testId}
      className="hover:bg-accent/60 -mx-4 flex min-h-14 items-center gap-3 border-y px-4 py-3">
      <span className="text-primary flex shrink-0">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] leading-5 font-semibold">{title}</span>
        <span className="text-muted-foreground text-[13px] leading-4">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
    </Link>
  )
}

/** A Sponsor's avatar in a row (40 px, the prototype's rows of Sponsors), a muted circle without one. */
function SponsorAvatar({ avatar }: { avatar: string | null }) {
  return avatar
    ? <FileImage fileId={avatar} variant="w128" alt="" className="size-10 rounded-full object-cover" />
    : <span aria-hidden className="bg-muted size-10 rounded-full" />
}

/**
 * The home's line (①+): only while a publication open now is missed for want of answers to its Sponsor's custom
 * items, the one ending first; it leads to their questions.
 */
export function HomePrompt({ country }: { country: string | null }) {
  const { t } = useTranslation(APP)
  const cards = usePromptCards(country)
  const prompt = cards.data ? promptOf(cards.data) : null
  // The number is that of the page it opens: the Sponsor's questions asked now and not answered yet.
  const asking = useQuery({ queryKey: prompt ? CUSTOM_QUERIES.sponsor(prompt.ref) : CUSTOM_QUERIES.all,
    queryFn: () => readAskingSponsor(prompt!.ref), enabled: !!prompt, retry: false })
  if (!prompt || !asking.data) return null
  const open = asking.data.items.filter((item) => item.active && !hasAnswer(item)).length
  if (open === 0) return null
  const company = asking.data.company || prompt.company || t('questions.someSponsor')
  return (
    <EntryRow to={questionsPath(prompt.ref)} testId="home-prompt"
      icon={<SponsorAvatar avatar={asking.data.avatar} />}
      title={t('questions.prompt', { count: open, company })} hint={t('questions.promptHint')} />
  )
}

/** The Sponsor's page's row (signed in, while they have active items): answer them, or see the answers given. */
export function SponsorQuestionsRow({ handle }: { handle: string }) {
  const { t } = useTranslation(APP)
  const ref = { handle }
  const asking = useQuery({ queryKey: CUSTOM_QUERIES.sponsor(ref), queryFn: () => readAskingSponsor(ref), retry: false })
  const items = (asking.data?.items ?? []).filter((item) => item.active)
  if (items.length === 0) return null
  const open = items.filter((item) => !hasAnswer(item)).length
  return (
    <EntryRow to={questionsPath(ref)} testId="sponsor-questions"
      icon={<MessageCircleQuestion aria-hidden className="size-6" />}
      title={open > 0 ? t('questions.sponsorRow', { count: open }) : t('questions.sponsorRowAnswered')}
      hint={t('questions.sponsorRowHint')} />
  )
}

/** The profile's "Answers for Sponsors": each Sponsor answered, a row to their questions. */
export function AnsweredSponsors({ compact = false }: {
  /** Board ㉗b (Q121f): a part of the profile, its heading as the profile's fields' (15 px bold), its hint 14 px. */
  compact?: boolean
} = {}) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const sponsors = useQuery({ queryKey: CUSTOM_QUERIES.sponsors, queryFn: readAnsweredSponsors })
  return (
    <section className={cn('flex flex-col', compact ? 'gap-1.5' : 'gap-3')} aria-labelledby="answered-sponsors-title"
      data-testid="answered-sponsors">
      <h2 id="answered-sponsors-title" className={compact ? 'text-[15px] font-bold' : 'text-[20px] leading-6 font-extrabold'}>
        {t('questions.answeredTitle')}
      </h2>
      <p className={cn('text-muted-foreground', compact ? 'pb-2 text-sm leading-relaxed' : 'text-[15px] leading-5')}>
        {compact ? t('set.profile.answersHint') : t('questions.answeredHint')}
      </p>
      {/* Grey rows of the list's own height, not a spinner (⑦d; 2026-12-20: the spinner's box was another size). */}
      {sponsors.isPending ? (
        <Loading data-testid="answered-sponsors-loading" className="-mx-4 border-y">
          <div className="flex min-h-14 items-center gap-3 px-4 py-3">
            <Bone.Circle className="size-10" />
            <span className="flex min-w-0 flex-1 flex-col">
              <Bone.Line width={45} className="text-[15px] leading-5" />
              <Bone.Line width={65} className="text-[13px] leading-4" />
            </span>
          </div>
        </Loading>
      )
        : sponsors.isError ? <PageState kind="error" description={tQb('failed')} />
        : sponsors.data.length === 0
          ? <p className="text-muted-foreground text-sm" data-testid="answered-sponsors-empty">{t('questions.answeredEmpty')}</p>
          : (
            <ul className="-mx-4 flex flex-col divide-y border-y">
              {sponsors.data.map((sponsor, i) => {
                // Only those still asked count; a row with answers to stopped questions only says so.
                const left = sponsor.ref && sponsor.answered > 0 ? Math.max(0, sponsor.active - sponsor.answered) : 0
                const body = (
                  <>
                    <SponsorAvatar avatar={sponsor.avatar} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[15px] leading-5 font-semibold">{sponsor.company}</span>
                      {/* Grey when nothing is left to answer, orange while some of their questions are not. */}
                      <span className={cn('text-[13px] leading-4', left > 0 ? 'text-warning' : 'text-muted-foreground')}
                        data-testid="answered-sponsor-state">
                        {!sponsor.ref ? t('questions.unreachable')
                          : sponsor.active === 0 || sponsor.answered === 0 ? t('questions.answeredKept')
                          : left > 0 ? t('questions.answeredSome', { answered: sponsor.answered, count: left })
                          : t('questions.answeredAll', { count: sponsor.answered })}
                      </span>
                    </span>
                  </>
                )
                return (
                  <li key={i}>
                    {sponsor.ref ? (
                      <Link to={questionsPath(sponsor.ref)} data-testid="answered-sponsor"
                        className="hover:bg-accent/60 flex min-h-14 items-center gap-3 px-4 py-3">
                        {body}
                        <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
                      </Link>
                    ) : <div className="flex min-h-14 items-center gap-3 px-4 py-3" data-testid="answered-sponsor">{body}</div>}
                  </li>
                )
              })}
            </ul>
          )}
    </section>
  )
}
