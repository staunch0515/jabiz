import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  MarkdownView,
  notify,
  PageState,
} from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Eye } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { navigate } from '../qb/router'
import { cloneQuiz, readVersion, readVersions, type VersionRow } from './api'
import { ContentImage } from './ContentImage'
import { MaterialContent, useKindLabel } from './MaterialsPanel'
import { useScoredBadge } from './QuestionsPanel'
import { quizPath, QUIZZES_QUERY, versionsQuery } from './paths'
import { Loading, RowsPlaceholder, TitlePlaceholder } from '../shell/Placeholder'
import { versionNo } from '../publishing/naming'
import { shortDate } from '../rows/RowList'

/** One version's whole content, read only, as it was saved (correct options marked). */
export function VersionView({ versionId }: { versionId: string }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const kindLabel = useKindLabel()
  const scoredBadge = useScoredBadge()
  const version = useQuery({ queryKey: [...QUIZZES_QUERY, 'version', versionId], queryFn: () => readVersion(versionId),
    staleTime: Infinity })
  if (version.isPending) {
    return (
      <Loading data-testid="version-placeholder">
        <TitlePlaceholder />
        <RowsPlaceholder rows={4} />
      </Loading>
    )
  }
  if (version.isError || !version.data) return <PageState kind="error" description={tQb('failed')} />
  const { content } = version.data
  return (
    <div className="flex flex-col gap-5" data-testid="version-content">
      <div className="flex flex-col gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          <span data-testid="version-title">{content.title}</span>
          {content.kind === 'SURVEY' && <Badge variant="secondary">{t('quizzes.kinds.SURVEY')}</Badge>}
        </h3>
        <p className="text-muted-foreground text-sm">
          {content.timeLimitSec == null ? t('versions.noTimeLimit')
            : t('versions.timeLimit', { seconds: content.timeLimitSec.toLocaleString() })}
        </p>
        {content.cover && <ContentImage fileId={content.cover} width={160} />}
        {content.intro && <MarkdownView text={content.intro} />}
      </div>
      {content.materials.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby={`${versionId}-materials`}>
          <h4 id={`${versionId}-materials`} className="font-medium">{t('editor.tabs.materials')}</h4>
          <ol className="flex flex-col gap-3">
            {content.materials.map((material) => (
              <li key={material.no} className="flex flex-col gap-2 rounded-md border p-3">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {material.title ? t('materials.numberTitled', { number: material.no, title: material.title })
                      : t('materials.number', { number: material.no })}
                  </span>
                  <Badge variant="outline">{kindLabel(material.kind)}</Badge>
                </p>
                {material.description && <p className="text-muted-foreground text-sm">{material.description}</p>}
                <MaterialContent material={material} />
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="flex flex-col gap-3" aria-labelledby={`${versionId}-questions`}>
        <h4 id={`${versionId}-questions`} className="font-medium">{t('editor.tabs.questions')}</h4>
        <ol className="flex flex-col gap-3">
          {content.questions.map((question) => (
            <li key={question.no} className="flex flex-col gap-2 rounded-md border p-3" data-testid="version-question">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{t('questions.number', { number: question.no })}</span>
                <Badge variant="outline">
                  {/* A survey's question (Q12): one or several options, no points or correct ones; a scored one is a
                      single or multiple choice by its correct options (D-Q5-2). */}
                  {question.selection ? t(`questions.selections.${question.selection}`)
                    : scoredBadge(question.options.filter((o) => o.correct).length, question.points)}
                </Badge>
              </p>
              <p className="whitespace-pre-wrap">{question.stem}</p>
              {question.image && <ContentImage fileId={question.image} width={160} />}
              <ol className="flex flex-col gap-1 text-sm">
                {question.options.map((option) => (
                  <li key={option.no} className="flex items-center gap-2" data-correct={option.correct}>
                    {option.correct
                      ? <Check aria-hidden className="text-success size-4 shrink-0" />
                      : <span aria-hidden className="size-4 shrink-0" />}
                    <span>{option.no}.</span>
                    <span>{option.text ?? t('questions.imageOnly')}</span>
                    {option.correct && <span className="sr-only">{t('questions.correctMark')}</span>}
                    {option.image && <ContentImage fileId={option.image} width={64} />}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

/**
 * The quiz's versions (M-27), newest first: each saved once and never changed by later edits. A version can be
 * viewed, or copied into a new draft (M-28, "restore": the quiz itself keeps its draft). P29 (S9-1): one row per
 * version in the boards' words, 「第 3 版（11月25日）」, the day without the time; no table/card switch.
 */
export function VersionsPanel({ quizId, stale }: { quizId: string; stale: boolean }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const lang = i18n.language
  const queryClient = useQueryClient()
  const versions = useQuery({ queryKey: versionsQuery(quizId), queryFn: () => readVersions(quizId) })
  const [viewing, setViewing] = useState<VersionRow | null>(null)
  const day = (iso: string) => shortDate(new Date(iso), lang)

  if (versions.isError) {
    return <PageState kind="error" description={tQb('failed')}
      action={<Button variant="outline" onClick={() => void versions.refetch()}>{tQb('retry')}</Button>} />
  }
  return (
    <div className="flex flex-col gap-4" data-testid="versions-panel">
      <p className="text-muted-foreground text-sm">{t('versions.hint')}</p>
      {versions.isPending
        ? <Loading data-testid="versions-placeholder"><RowsPlaceholder rows={2} /></Loading>
        : versions.data.length === 0
          ? <p className="text-muted-foreground text-sm" data-testid="versions-none">{t('versions.none')}</p>
          : (
            <ul aria-label={t('versions.table')} className="bg-card divide-y rounded-xl border" data-testid="versions-list">
              {versions.data.map((row) => {
                const n = versionNo(row.label)
                return (
                  <li key={row.versionId} data-testid="version-row" data-label={row.label}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-medium" data-testid="version-name">
                        {t('versions.name', { n, date: day(row.versionedAt) })}</span>
                      <span className="text-muted-foreground text-[13px]" data-testid="version-facts">
                        {[row.title,
                          <span key="languages" data-testid="version-languages">
                            {row.languages.map((l) => tQb(`languages.${l}`)).join(' · ')}</span>,
                          t('versions.questionCount', { count: row.questionCount }),
                          t('versions.fullScoreOf', { score: row.fullScore.toLocaleString(lang) })]
                          .flatMap((part, i) => (i === 0 ? [part] : [' · ', part]))}
                      </span>
                    </span>
                    <span className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" size="sm" data-testid="version-view"
                        aria-label={t('versions.view', { n })} onClick={() => setViewing(row)}>
                        <Eye aria-hidden />
                        {t('versions.viewShort')}
                      </Button>
                      <ConfirmDialog title={t('versions.copyTitle', { n })}
                        description={t('versions.copyText')} confirmLabel={t('versions.copy')} cancelLabel={t('common.cancel')}
                        onConfirm={() => cloneQuiz(quizId, row.versionNo).then(
                          async (output) => {
                            notify.success(t('versions.copied', { n }))
                            await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
                            navigate(quizPath(output.quizId))
                          },
                          (error: unknown) => {
                            notify.error(problemText(error))
                            throw error
                          },
                        )}
                        trigger={
                          <Button variant="outline" size="sm" disabled={stale} data-testid="version-copy"
                            aria-label={t('versions.copyNamed', { n })}>
                            <Copy aria-hidden />
                            {t('versions.copy')}
                          </Button>
                        } />
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
      <Dialog open={viewing !== null} onOpenChange={(open) => {
        if (!open) setViewing(null)
      }}>
        <DialogContent className="sm:max-w-3xl" data-testid="version-dialog">
          <DialogHeader>
            <DialogTitle>{viewing ? t('versions.viewTitle', { n: versionNo(viewing.label) }) : ''}</DialogTitle>
            <DialogDescription>
              {viewing ? t('versions.viewHint', { date: day(viewing.versionedAt) }) : ''}
            </DialogDescription>
          </DialogHeader>
          {viewing && <VersionView versionId={viewing.versionId} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
