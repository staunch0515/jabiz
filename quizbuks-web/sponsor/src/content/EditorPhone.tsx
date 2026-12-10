import { cn, MarkdownView } from '@jabiz/ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import type { ContentLanguage } from '../qb/api'
import { draftIn } from '../preview/model'
import type { Draft } from './api'
import { Thumbnail } from './ContentImage'
import { languageName, optionLetter } from './editorSummary'
import type { ShownQuestion } from './QuestionsPanel'
import './editorMessages'

/**
 * The phone of the right column (board S9: a dark frame, 280 px wide): what Takers see in the Taker app.
 */
export function Phone({ titleId, title, language, testId, caption, children }: { titleId: string; title: string
  language: ContentLanguage; testId: string
  /** S9t: a line under the phone ("跟着左边的英文变；…"). */
  caption?: ReactNode
  children: ReactNode }) {
  return (
    <aside aria-labelledby={titleId} data-testid={testId} data-language={language}
      className="flex flex-col items-center gap-3 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
      <h2 id={titleId} className="text-muted-foreground self-stretch text-center text-sm font-semibold">{title}</h2>
      <div className="bg-background border-qb-device-frame flex w-full max-w-[17.5rem] flex-col overflow-hidden rounded-[1.875rem]
        border-8" lang={language}>
        {children}
      </div>
      {caption && (
        <p className="text-muted-foreground text-center text-sm leading-relaxed" data-testid="phone-caption">{caption}</p>
      )}
    </aside>
  )
}

/**
 * The question open, as Takers see it while answering (Q119o, board S9's right column): on a phone, its place of how
 * many, the time limit, its text and options, "下一题".
 */
export function QuestionPhone({ shown, total, timeLimitSec, language, titleName, caption, missing, buttonInLanguage }: {
  shown: ShownQuestion; total: number
  timeLimitSec: number | null; language: ContentLanguage
  /** S9t: the language as the title names it ("（English）"); its name in the page's language by default. */
  titleName?: string
  caption?: ReactNode
  /** S9t: what a text not translated yet shows ("还没译"), muted. */
  missing?: string
  /** S9t: the button in the language shown ("Next"), as a Taker answering in it sees it. */
  buttonInLanguage?: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const clock = timeLimitSec && timeLimitSec > 0
    ? `${Math.floor(timeLimitSec / 60)}:${String(timeLimitSec % 60).padStart(2, '0')}` : null
  return (
    <Phone titleId="question-phone-title" testId="editor-question-phone" language={language}
      title={t('quizEditor.phone.title', { no: shown.no, language: titleName ?? languageName(t, language) })}
      caption={caption}>
      <div className="text-muted-foreground flex items-center justify-between border-b px-3.5 pt-3.5 pb-2 text-xs font-semibold">
        <span data-testid="phone-progress">{shown.no} / {total}</span>
        {clock && <span data-testid="phone-clock">{clock}</span>}
      </div>
      <p className={cn('p-3.5 font-semibold', !shown.stem && 'text-muted-foreground')} data-testid="phone-stem">
        {shown.stem || missing}
      </p>
      {/* Plain rows with a thin line and a circle, as the Taker app draws options (S9, as S14's phone). */}
      <ul className="flex flex-col">
        {shown.options.map((option, index) => (
          <li key={index} className="flex items-center gap-2.5 border-t px-3.5 py-3 text-sm" data-testid="phone-option">
            <span aria-hidden className="border-muted-foreground/60 size-4 shrink-0 rounded-full border-2" />
            <span className={option.text ? undefined : 'text-muted-foreground'}>
              {optionLetter(index)}{'\u3000'}{option.text || missing}
            </span>
          </li>
        ))}
      </ul>
      <div className="border-t px-3.5 pt-3 pb-4">
        <span className="bg-primary text-primary-foreground block rounded-full py-2 text-center text-sm font-semibold">
          {t('quizEditor.phone.next', buttonInLanguage ? { lng: language } : undefined)}
        </span>
      </div>
    </Phone>
  )
}

/**
 * What Takers see of the quiz on its start page, in the language shown (S-2, the editor's right column while no
 * question is open): on the same phone, the cover, the title and the introduction rendered from its Markdown (never
 * its marks; raw HTML dropped), three lines as the start page shows before "展开全文".
 */
export function TakerSees({ draft, language }: { draft: Draft; language: Draft['quiz']['language'] }) {
  const { t } = useTranslation(SPONSOR)
  const shown = draftIn(draft, language)
  return (
    <Phone titleId="taker-sees-title-label" testId="editor-taker-sees" language={language}
      title={t('quizEditor.phone.start', { language: languageName(t, language) })}>
      {shown.quiz.cover && <Thumbnail fileId={shown.quiz.cover} width={480} className="aspect-video w-full" />}
      <div className="flex flex-col gap-1.5 p-3.5">
        <p className="font-semibold" data-testid="taker-sees-title">{shown.quiz.title}</p>
        {shown.quiz.intro && (
          <div className="text-muted-foreground line-clamp-3 text-sm" data-testid="taker-sees-intro">
            <MarkdownView text={shown.quiz.intro} lang={language} />
          </div>
        )}
      </div>
      <div className="px-3.5 pt-1 pb-4">
        <span className="bg-primary text-primary-foreground block rounded-full py-2 text-center text-sm font-semibold">
          {t('quizEditor.phone.startButton')}
        </span>
      </div>
    </Phone>
  )
}
