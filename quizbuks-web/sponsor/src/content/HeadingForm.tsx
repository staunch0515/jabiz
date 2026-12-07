import { Button, Input, Label, Switch } from '@jabiz/ui'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useId, useState, type FormEvent, type MutableRefObject, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { fieldProblem } from '../qb/problems'
import { saveQuiz, type Quiz } from './api'
import { FileField, formProblem, MarkdownField, ProblemList, textOrNull, useEditing, wholeOrNull } from './editing'
import { LIMITS } from './limits'
import { QuizLanguageField } from './QuizLanguageField'
import type { ContentLanguage } from '../qb/api'
import { useAssetCopy, withAssets } from '../assets/copy'
import { LibraryActions } from '../assets/LibraryActions'

const FIELDS = ['title', 'intro', 'cover', 'timeLimitSec'] as const

/**
 * Saves the open heading when it was changed, before the editor opens another section (S-2): resolves whether the
 * section may close (false: the save was refused and the form shows why).
 */
export type LeaveHeading = () => Promise<boolean>

/**
 * The quiz's heading (M-21, M-22): title, language (Q59a), introduction (Markdown), cover image, time limit and (F-S7, a scored
 * quiz only) whether the questions are shuffled, saved together with `QB_QUIZ_SAVE`. A draft may be incomplete; only the title
 * is required. S-2 (board S9): no button of its own to save: "收起" saves it when changed and closes it, and so does
 * opening another section (`leaveRef`); what Takers see is the phone on the right, not a line under each field. The
 * quiz's other languages are the last row (`languages`).
 */
export function HeadingForm({ quiz, onClose, leaveRef, languages }: { quiz: Quiz; onClose: () => void
  leaveRef: MutableRefObject<LeaveHeading | null>; languages?: ReactNode }) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const id = useId()
  const [title, setTitle] = useState(quiz.title)
  const [intro, setIntro] = useState(quiz.intro ?? '')
  const [cover, setCover] = useState<string | null>(quiz.cover)
  // A cover the quiz got elsewhere (read again after another edit) is shown here; the other fields keep their edits.
  const [readCover, setReadCover] = useState<string | null>(quiz.cover)
  if (quiz.cover !== readCover) {
    setReadCover(quiz.cover)
    setCover(quiz.cover)
  }
  const [timeLimit, setTimeLimit] = useState(quiz.timeLimitSec == null ? '' : String(quiz.timeLimitSec))
  const [language, setLanguage] = useState<ContentLanguage>(quiz.language)
  const [shuffle, setShuffle] = useState(quiz.shuffleQuestions)
  const survey = quiz.kind === 'SURVEY'
  const [local, setLocal] = useState<string | null>(null)
  // F-C1: the cover and the introduction chosen from Media & texts (or saved to it) name their asset with the
  // next save while unchanged.
  const coverCopy = useAssetCopy<string | null>()
  const introCopy = useAssetCopy<string>()

  const save = useMutation({
    mutationFn: () => saveQuiz({
      quizId: quiz.quizId,
      title: title.trim(),
      intro: textOrNull(intro),
      cover,
      timeLimitSec: wholeOrNull(timeLimit),
      language,
      // F-S7: a survey is never shuffled, so it sends nothing.
      ...(survey ? {} : { shuffleQuestions: shuffle }),
      baseRevision: editing.revision(),
      // Only a copy says so: other saves send what they always did.
      ...withAssets({ coverAssetId: coverCopy.idFor(cover), introAssetId: introCopy.idFor(intro) }),
    }),
    onSuccess: async (output) => {
      coverCopy.saved()
      introCopy.saved()
      await editing.edited(output)
    },
    onError: editing.failed,
  })

  const changed = title !== quiz.title || intro !== (quiz.intro ?? '') || cover !== quiz.cover
    || timeLimit !== (quiz.timeLimitSec == null ? '' : String(quiz.timeLimitSec)) || language !== quiz.language
    || (!survey && shuffle !== quiz.shuffleQuestions)
    || coverCopy.idFor(cover) != null || introCopy.idFor(intro) != null

  // Saves when changed; true when the section may close. Out of date, nothing can be saved: it closes as it is (a
  // reload starts the form again anyway).
  const saveIfChanged = async (): Promise<boolean> => {
    if (!changed || editing.stale) return true
    if (timeLimit.trim() !== '' && wholeOrNull(timeLimit) === null) {
      setLocal(t('editor.wholeNumber'))
      return false
    }
    setLocal(null)
    try {
      await save.mutateAsync()
      return true
    } catch {
      return false
    }
  }
  // The editor asks before it opens another section; the latest values each render.
  useEffect(() => {
    leaveRef.current = saveIfChanged
    return () => {
      if (leaveRef.current === saveIfChanged) leaveRef.current = null
    }
  })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await saveIfChanged()) onClose()
  }

  const problem = (field: string) => fieldProblem(save.error, field)
  const timeProblem = local ?? problem('timeLimitSec')
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex max-w-2xl flex-col gap-5"
      data-testid="heading-form">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`}>{t('editor.quizTitle')}</Label>
        <Input id={`${id}-title`} value={title} required maxLength={LIMITS.title} autoComplete="off"
          aria-invalid={problem('title') ? true : undefined}
          aria-describedby={problem('title') ? `${id}-title-error` : undefined}
          data-testid="heading-title" onChange={(event) => setTitle(event.target.value)} />
        {problem('title') && <p id={`${id}-title-error`} className="text-destructive text-sm">{problem('title')}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <MarkdownField label={t('editor.intro')} value={intro} onChange={setIntro} maxLength={LIMITS.intro}
          error={problem('intro')} testId="heading-intro" />
        <LibraryActions target="QUIZ_INTRO" disabled={editing.stale} testId="heading-intro-library"
          onPick={(asset) => {
            setIntro(asset.body ?? '')
            introCopy.chose(asset.assetId, asset.body ?? '')
          }}
          store={intro.trim() ? { kind: 'TEXT', name: title.trim() || t('editor.intro'), language,
            content: { body: intro, usage: 'QUIZ_INTRO' } } : null}
          onStored={(assetId) => introCopy.chose(assetId, intro)} />
      </div>
      <div className="flex flex-col gap-2">
        <FileField kind="image" label={t('editor.cover')} uploadLabel={cover ? t('editor.replaceCover') : t('editor.uploadCover')}
          value={cover} onChange={setCover} error={problem('cover')} testId="heading-cover" />
        <LibraryActions target="QUIZ_COVER" disabled={editing.stale} testId="heading-cover-library"
          onPick={(asset) => {
            setCover(asset.image)
            coverCopy.chose(asset.assetId, asset.image)
          }}
          store={cover ? { kind: 'IMAGE', name: title.trim() || t('editor.cover'), language, content: { image: cover } }
            : null}
          onStored={(assetId) => coverCopy.chose(assetId, cover)} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-time`}>{t('editor.timeLimit')}</Label>
        <Input id={`${id}-time`} type="number" inputMode="numeric" className="w-40" value={timeLimit}
          min={LIMITS.minTimeLimitSec} max={LIMITS.maxTimeLimitSec} step={1}
          aria-invalid={timeProblem ? true : undefined}
          aria-describedby={[`${id}-time-hint`, timeProblem ? `${id}-time-error` : ''].join(' ').trim()}
          data-testid="heading-time-limit" onChange={(event) => setTimeLimit(event.target.value)} />
        <p id={`${id}-time-hint`} className="text-muted-foreground text-sm">
          {t('editor.timeLimitHint', { min: LIMITS.minTimeLimitSec, max: LIMITS.maxTimeLimitSec.toLocaleString() })}
        </p>
        {timeProblem && <p id={`${id}-time-error`} className="text-destructive text-sm">{timeProblem}</p>}
      </div>
      {!survey && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <Switch id={`${id}-shuffle`} checked={shuffle} aria-describedby={`${id}-shuffle-hint`}
              data-testid="heading-shuffle" onCheckedChange={setShuffle} />
            <Label htmlFor={`${id}-shuffle`}>{t('editor.shuffleQuestions')}</Label>
          </div>
          <p id={`${id}-shuffle-hint`} className="text-muted-foreground text-sm">{t('editor.shuffleQuestionsHint')}</p>
        </div>
      )}
      {/* S-2: the languages in one row, the base language's select and the others' boxes. */}
      <div className="flex flex-col gap-2" data-testid="heading-languages">
        <QuizLanguageField value={language} locked={quiz.translationLanguages.length > 0} onChange={setLanguage}
          testId="heading-language" inline />
        {languages}
      </div>
      <ProblemList problems={formProblem(save.error, FIELDS)} testId="heading-error" />
      <div className="flex justify-end">
        <Button type="submit" variant="outline" disabled={save.isPending || editing.stale}
          aria-busy={save.isPending || undefined} data-testid="heading-save">
          {t('editor.closeHeading')}
        </Button>
      </div>
    </form>
  )
}
