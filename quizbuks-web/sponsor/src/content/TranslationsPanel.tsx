import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Label,
  notify,
} from '@jabiz/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AiJob } from '../ai/api'
import { useAiTranslationJob } from '../ai/AiTranslatePanel'
import { SPONSOR } from '../messages'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import {
  deleteMaterial,
  readTranslationProgress,
  saveTranslations,
  setLanguages,
  type Draft,
  type Material,
  type TranslationEntry,
} from './api'
import { ContentImage } from './ContentImage'
import { FileField, formProblem, ProblemList, useEditing } from './editing'
import { hashesOf, incompleteMaterials, materialComplete, variantOf, type Hashes, type SourceText } from './languages'
import { MaterialDialog, useKindLabel } from './MaterialsPanel'
import { QUIZZES_QUERY } from './paths'

/** The base texts' hashes, computed once the texts are known (Web Crypto is asynchronous). */
export function useHashes(texts: SourceText[]): Hashes | null {
  const [hashes, setHashes] = useState<Hashes | null>(null)
  const joined = texts.map((s) => s.text ?? '').join('\u0000')
  useEffect(() => {
    let live = true
    void hashesOf(texts.map((s) => s.text)).then((h) => live && setHashes(h))
    return () => {
      live = false
    }
    // The texts by their content: a new array of the same texts needs no new hashes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined])
  return hashes
}

/**
 * Which of the platform's languages the quiz has besides its base; a language taken away loses its translations. S-2:
 * one line of the heading's languages row ("其他语言" and a box for each), not a box with a paragraph of its own.
 */
function LanguagesForm({ draft }: { draft: Draft }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const editing = useEditing()
  const base = draft.quiz.language
  const present = draft.quiz.translationLanguages
  const change = useMutation({
    mutationFn: (languages: ContentLanguage[]) => setLanguages(editing.quizId, languages, editing.revision()),
    onSuccess: async (output) => {
      notify.success(t('translations.languagesSaved'))
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  const others = CONTENT_LANGUAGES.filter((l) => l !== base)
  return (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="translation-languages">
      <legend className="float-left mr-3 text-sm font-medium">{t('translations.languages')}</legend>
      <div className="flex flex-wrap items-center gap-4">
        {others.map((language) => {
          const on = present.includes(language)
          const checkbox = (
            <div className="flex items-center gap-2">
              <Checkbox id={`translation-language-${language}`} checked={on}
                disabled={change.isPending || editing.stale} data-testid={`translation-language-${language}`}
                onCheckedChange={(checked) => {
                  if (checked === true && !on) change.mutate([...present, language])
                }} />
              <Label htmlFor={`translation-language-${language}`} className="font-normal">
                {tQb(`languages.${language}`)}
              </Label>
            </div>
          )
          if (!on) return <div key={language}>{checkbox}</div>
          return (
            <div key={language} className="flex items-center gap-2">
              {checkbox}
              <ConfirmDialog destructive title={t('translations.removeTitle', { language: tQb(`languages.${language}`) })}
                description={t('translations.removeText')} confirmLabel={t('translations.remove')}
                cancelLabel={t('common.cancel')}
                onConfirm={() => change.mutateAsync(present.filter((l) => l !== language)).then(() => undefined)}
                trigger={
                  <Button type="button" variant="ghost" size="sm" disabled={change.isPending || editing.stale}
                    aria-label={t('translations.removeTitle', { language: tQb(`languages.${language}`) })}
                    data-testid={`translation-language-remove-${language}`}>
                    <Trash2 aria-hidden />
                  </Button>
                } />
            </div>
          )
        })}
      </div>
      <ProblemList problems={formProblem(change.error, [])} />
    </fieldset>
  )
}

/** One image of the quiz in a language: the base's, and the language's own in its place if it has one. */
export interface ImageRow {
  key: string
  base: string | null
  own: string | null
  what: string
}

/** Images in one language, each the base's unless the language has its own (Q98b: the quiz's cover too). */
export function ImagesList({ language, images }: { language: ContentLanguage; images: ImageRow[] }) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const save = useMutation({
    mutationFn: (entry: TranslationEntry) => saveTranslations(editing.quizId, language, [entry],
      editing.revision()),
    onSuccess: async (output) => {
      notify.success(t('translations.imageSaved'))
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  return (
    <>
      <ol className="flex flex-col gap-3">
        {images.map((image) => (
          <li key={image.key} className="flex flex-wrap items-start gap-4 rounded-md border p-3"
            data-testid="translation-image" data-key={image.key}>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{image.what}</span>
              {image.base ? <ContentImage fileId={image.base} width={120} />
                : <span className="text-muted-foreground text-xs">{t('translations.noBaseCover')}</span>}
            </div>
            <FileField kind="image" label={t('translations.ownImage')}
              uploadLabel={image.own ? t('translations.replaceImage') : t('translations.uploadImage')}
              value={image.own} disabled={save.isPending || editing.stale}
              testId="translation-image-file" onChange={(fileId) => save.mutate({ key: image.key, image: fileId })} />
          </li>
        ))}
      </ol>
      <ProblemList problems={formProblem(save.error, [])} />
    </>
  )
}

/** The base materials and, for each, the language's own material or the base's shown in its place. */
function MaterialsSection({ draft, language }: { draft: Draft; language: ContentLanguage }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const editing = useEditing()
  const kindLabel = useKindLabel()
  const id = useId()
  const [open, setOpen] = useState<{ base: Material; own: Material | null; number: number } | null>(null)
  const remove = (own: Material) => deleteMaterial(editing.quizId, own.materialId, editing.revision()).then(
    async (output) => {
      notify.success(t('translations.materialRemoved'))
      await editing.edited(output)
    },
    (error: unknown) => {
      editing.failed(error)
      throw error
    },
  )
  if (draft.materials.length === 0) return null
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`${id}-title`} data-testid="translation-materials">
      <h3 id={`${id}-title`} className="text-base font-semibold">{t('translations.materials')}</h3>
      <p className="text-muted-foreground text-sm">
        {t('translations.materialsHint', { base: tQb(`languages.${draft.quiz.language}`) })}
      </p>
      <ol className="flex flex-col gap-2">
        {draft.materials.map((base, index) => {
          const own = variantOf(draft, base, language)
          return (
            <li key={base.materialId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
              data-testid="translation-material" data-own={own ? 'yes' : 'no'}>
              <span className="flex flex-col gap-1">
                <span className="text-sm font-medium">
                  {t('translations.materialRow', { number: index + 1, kind: kindLabel(base.kind) })}
                  {' · '}{own?.title ?? base.title}
                </span>
                <span className="text-muted-foreground flex items-center gap-2 text-xs">
                  {own
                    ? t('translations.ownMaterial')
                    : t('translations.baseMaterial', { base: tQb(`languages.${draft.quiz.language}`) })}
                  {own && !materialComplete(own) && (
                    <Badge variant="outline">{t('translations.materialIncomplete')}</Badge>
                  )}
                </span>
              </span>
              <span className="flex gap-2">
                <Button variant="outline" size="sm" disabled={editing.stale} data-testid="translation-material-edit"
                  onClick={() => setOpen({ base, own: own ?? null, number: index + 1 })}>
                  {own ? <Pencil aria-hidden /> : <Plus aria-hidden />}
                  {own ? t('translations.editMaterial') : t('translations.addMaterial')}
                </Button>
                {own && (
                  <ConfirmDialog destructive title={t('translations.removeMaterialTitle', { number: index + 1 })}
                    description={t('translations.removeMaterialText')} confirmLabel={t('translations.remove')}
                    cancelLabel={t('common.cancel')} onConfirm={() => remove(own).then(() => undefined)}
                    trigger={
                      <Button variant="outline" size="sm" disabled={editing.stale}
                        aria-label={t('translations.removeMaterialTitle', { number: index + 1 })}
                        data-testid="translation-material-remove">
                        <Trash2 aria-hidden />
                      </Button>
                    } />
                )}
              </span>
            </li>
          )
        })}
      </ol>
      {open && (
        <MaterialDialog material={open.own} number={open.number} open onOpenChange={(next) => !next && setOpen(null)}
          variant={{ base: open.base, language }} />
      )}
    </section>
  )
}

/** F-S6c: per other language of the quiz, its texts missing, out of date and done, counted by the server. */
export function useTranslationProgress(draft: Draft) {
  return useQuery({ queryKey: [...QUIZZES_QUERY, 'translation-progress', draft.quiz.quizId],
    queryFn: () => readTranslationProgress(draft.quiz.quizId), enabled: draft.quiz.translationLanguages.length > 0 })
}

/**
 * Q119b: what each of the quiz's other languages still lacks, for the editor's language switch: its texts missing or
 * out of date (counted by the server over the whole quiz, F-S6c) and its materials not complete (from the draft);
 * absent while not counted.
 */
export function useLanguagesLeft(draft: Draft): Partial<Record<ContentLanguage, number>> {
  const languages = draft.quiz.translationLanguages
  const progress = useTranslationProgress(draft)
  return useMemo(() => {
    const left: Partial<Record<ContentLanguage, number>> = {}
    if (!progress.data) return left
    for (const language of languages) {
      const counted = progress.data.find((p) => p.language === language)
      left[language] = (counted ? counted.missing + counted.stale : 0) + incompleteMaterials(draft, language).length
    }
    return left
  }, [progress.data, languages, draft])
}

/** The AI's translation of the quiz into the language shown, when one is ready to use (Q73d-1). */
export function useReadyJob(quizId: string, language: ContentLanguage): AiJob | null {
  const job = useAiTranslationJob(quizId).data ?? null
  return job?.status === 'READY' && job.language === language ? job : null
}

/** Q119b: the materials in another language (the materials' section while that language is shown). */
export function MaterialsInLanguage({ draft, language }: { draft: Draft; language: ContentLanguage }) {
  return <MaterialsSection draft={draft} language={language} />
}

export { LanguagesForm }
