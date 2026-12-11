import {
  Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, notify,
} from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChartColumn, Copy, Download, Ellipsis, Eye, Link2, Network, Pause, Play, QrCode, ReceiptText, Trash2, Undo2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { problemText } from '../qb/problems'
import { navigate } from '../qb/router'
import {
  actionsOf,
  deletePublication,
  isStale,
  pausePublication,
  resumePublication,
  withdrawPublication,
  type Publication,
} from './api'
import { PUBLICATIONS_PATH, PUBLICATIONS_QUERY, shareLink } from './paths'
import { readVersion } from '../content/api'
import { PublicationQrDialog } from './PublicationQrDialog'
import { CopyDialog, useExportSettings } from './PublicationTransfer'
import { analyticsPath } from '../analytics/api'
import { previewOfPublication } from '../preview/paths'
import { transactionsOf } from '../transactions/api'
import { treePathOf } from '../tree/api'

/**
 * The language of the publication's quiz (Q59b), which its links carry: its version's. Null while it is read, or
 * when the quiz was removed (the link then carries none).
 */
export function usePublicationLanguage(versionId: string | null): string | null {
  const version = useQuery({ queryKey: ['qb', 'quiz-version', versionId], queryFn: () => readVersion(versionId!),
    enabled: versionId !== null, staleTime: Infinity })
  return version.data?.language ?? null
}

/** Copies the share link, or says it when the browser does not let the page copy. */
async function copyShareLink(publicationId: string, language: string | null,
  t: (key: string, options?: Record<string, unknown>) => string) {
  const link = shareLink(publicationId, language)
  try {
    await navigator.clipboard.writeText(link)
    notify.success(t('publishing.actions.shareCopied', { link }))
  } catch {
    notify.info(t('publishing.actions.shareFailed', { link }))
  }
}

/**
 * What can be done with a publication in its state, each asked first (M-35, M-36): withdraw from review, pause,
 * resume, copy, delete a draft. After a change the page reads the publication again; a page out of date is told
 * (`onStale`) rather than shown the refusal.
 */
export function PublicationActions({ publication, revision, disabled, onStale }: {
  publication: Publication
  /** The revision the page last saw (a draft's delete sends it). */
  revision: number
  disabled?: boolean
  onStale: () => void
}) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [copying, setCopying] = useState(false)
  const [showingQr, setShowingQr] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const can = actionsOf(publication.status, publication.pausedBy, publication.endReason)
  const id = publication.publicationId
  const exporting = useExportSettings(id)
  // Q73b: the links carry the publication's main language when it offers several of its version's.
  const versionLanguage = usePublicationLanguage(publication.versionId)
  const language = publication.languages[0] ?? versionLanguage
  const shareable = publication.status === 'LIVE' || publication.status === 'SCHEDULED'

  /** Runs a change; afterwards the lists and this page read again. A failure keeps the confirmation open. */
  const change = (run: () => Promise<unknown>, done: string, after?: () => void) => run().then(
    async () => {
      notify.success(done)
      after?.()
      await queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY })
    },
    (error: unknown) => {
      if (isStale(error)) {
        onStale()
        return
      }
      notify.error(problemText(error))
      throw error
    },
  )

  return (
    // S-4 (board S12): the head's buttons — 「分享与二维码」, the state's change (暂停 / 恢复 / 撤回), and the rest in 「···」.
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('publishing.actions.label')}>
      {shareable && (
        <Button variant="outline" className="h-11 px-5" data-testid="publication-qr" onClick={() => setShowingQr(true)}>
          <QrCode aria-hidden />
          {t('publishing.actions.shareQr')}
        </Button>
      )}
      {can.withdraw && (
        <ConfirmDialog title={t('publishing.actions.withdrawTitle')} description={t('publishing.actions.withdrawText')}
          confirmLabel={t('publishing.actions.withdraw')} cancelLabel={t('common.cancel')}
          onConfirm={() => change(() => withdrawPublication(id), t('publishing.actions.withdrawn'))}
          trigger={
            <Button variant="outline" className="h-11 px-5" disabled={disabled} data-testid="publication-withdraw">
              <Undo2 aria-hidden />
              {t('publishing.actions.withdraw')}
            </Button>
          } />
      )}
      {can.pause && (
        <ConfirmDialog title={t('publishing.actions.pauseTitle')} description={t('publishing.actions.pauseText')}
          confirmLabel={t('publishing.actions.pause')} cancelLabel={t('common.cancel')}
          onConfirm={() => change(() => pausePublication(id), t('publishing.actions.paused'))}
          trigger={
            <Button variant="outline" className="h-11 px-5" disabled={disabled} data-testid="publication-pause">
              <Pause aria-hidden />
              {t('publishing.actions.pause')}
            </Button>
          } />
      )}
      {can.resume && (
        <ConfirmDialog title={t('publishing.actions.resumeTitle')} description={t('publishing.actions.resumeText')}
          confirmLabel={t('publishing.actions.resume')} cancelLabel={t('common.cancel')}
          onConfirm={() => change(() => resumePublication(id), t('publishing.actions.resumed'))}
          trigger={
            <Button variant="outline" className="h-11 px-5" disabled={disabled} data-testid="publication-resume">
              <Play aria-hidden />
              {t('publishing.actions.resume')}
            </Button>
          } />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="size-11 rounded-full" aria-label={t('publishing.actions.more')}
            data-testid="publication-more">
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem data-testid="preview-open" onSelect={() => navigate(previewOfPublication(id))}>
            <Eye aria-hidden />{t('preview.open')}
          </DropdownMenuItem>
          {shareable && (
            <DropdownMenuItem data-testid="publication-share" onSelect={() => void copyShareLink(id, language, t)}>
              <Link2 aria-hidden />{t('publishing.actions.share')}
            </DropdownMenuItem>
          )}
          {can.copy && (
            <DropdownMenuItem data-testid="publication-copy" disabled={disabled} onSelect={() => setCopying(true)}>
              <Copy aria-hidden />{t('publishing.actions.copyNew')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem data-testid="publication-export" disabled={exporting.isPending}
            onSelect={() => exporting.mutate()}>
            <Download aria-hidden />{t('publishing.transfer.export')}
          </DropdownMenuItem>
          {publication.status !== 'PENDING_REVIEW' && (
            <>
              <DropdownMenuItem data-testid="publication-analytics-link" onSelect={() => navigate(analyticsPath(id))}>
                <ChartColumn aria-hidden />{t('analytics.publication.link')}
              </DropdownMenuItem>
              <DropdownMenuItem data-testid="publication-transactions" onSelect={() => navigate(transactionsOf(id))}>
                <ReceiptText aria-hidden />{t('transactions.publicationLink')}
              </DropdownMenuItem>
              {publication.treeNodeId && (
                <DropdownMenuItem data-testid="publication-tree"
                  onSelect={() => navigate(treePathOf(publication.treeNodeId!))}>
                  <Network aria-hidden />{t('tree.onTree')}
                </DropdownMenuItem>
              )}
            </>
          )}
          {can.delete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem data-testid="publication-delete" variant="destructive" disabled={disabled}
                onSelect={() => setDeleting(true)}>
                <Trash2 aria-hidden />{t('publishing.actions.delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog destructive open={deleting} onOpenChange={setDeleting} title={t('publishing.actions.deleteTitle')}
        description={t('publishing.actions.deleteText')} confirmLabel={t('publishing.actions.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => change(() => deletePublication(id, revision), t('publishing.actions.deleted'),
          () => navigate(PUBLICATIONS_PATH))} />
      {copying && <CopyDialog publication={publication} open onOpenChange={setCopying} />}
      {showingQr && (
        <PublicationQrDialog publicationId={id} language={language} languages={publication.languages}
          names={Object.fromEntries(Object.entries(publication.translations).map(([l, texts]) => [l, texts?.name]))}
          name={publication.name} open
          onOpenChange={setShowingQr} />
      )}
    </div>
  )
}
