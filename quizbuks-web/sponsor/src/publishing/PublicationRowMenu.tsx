import { ConfirmDialog, DropdownMenuItem, notify } from '@jabiz/ui'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { previewOfPublication } from '../preview/paths'
import { problemText } from '../qb/problems'
import { navigate } from '../qb/router'
import { RowMenu } from '../rows/RowList'
import { actionsOf, deletePublication, isStale, readPublication, type Publication, type PublicationRow } from './api'
import { PUBLICATIONS_QUERY } from './paths'
import { CopyDialog, useExportSettings } from './PublicationTransfer'

/**
 * Q119p (S10): a publication row's 「···」, with what the draft page's head no longer shows (S11 has 「提交审核」 alone):
 * the preview, a copy, the settings' export and, for a draft, delete (asked first). A copy and a delete read the
 * publication first (the copy dialog shows its policy, the delete sends its revision).
 */
export function PublicationRowMenu({ row }: { row: PublicationRow }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const exporting = useExportSettings(row.publicationId)
  const [copying, setCopying] = useState<Publication | null>(null)
  const [deleting, setDeleting] = useState(false)
  const can = actionsOf(row.status)

  const read = async () => {
    const detail = await readPublication(row.publicationId)
    if (!detail) throw new Error('not found')
    return detail.publication
  }
  const copy = () => read().then(setCopying, (error: unknown) => notify.error(problemText(error)))
  const remove = async () => {
    try {
      const publication = await read()
      await deletePublication(row.publicationId, publication.revision)
      notify.success(t('publishing.actions.deleted'))
      await queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY })
    } catch (error) {
      notify.error(isStale(error) ? t('publishing.stale.title') : problemText(error))
      throw error
    }
  }

  return (
    <>
      <RowMenu name={row.name} testId="publication-menu">
        <DropdownMenuItem data-testid="publication-menu-preview"
          onSelect={() => navigate(previewOfPublication(row.publicationId))}>
          {t('preview.open')}
        </DropdownMenuItem>
        {can.copy && (
          <DropdownMenuItem data-testid="publication-menu-copy" onSelect={() => void copy()}>
            {t('publishing.actions.copy')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem data-testid="publication-menu-export" disabled={exporting.isPending}
          onSelect={() => exporting.mutate()}>
          {t('publishing.transfer.export')}
        </DropdownMenuItem>
        {can.delete && (
          <DropdownMenuItem data-testid="publication-menu-delete" onSelect={() => setDeleting(true)}>
            {t('publishing.actions.delete')}
          </DropdownMenuItem>
        )}
      </RowMenu>
      {copying && <CopyDialog publication={copying} open onOpenChange={(open) => { if (!open) setCopying(null) }} />}
      <ConfirmDialog destructive open={deleting} onOpenChange={setDeleting}
        title={t('publishing.actions.deleteTitle')} description={t('publishing.actions.deleteText')}
        confirmLabel={t('publishing.actions.delete')} cancelLabel={t('common.cancel')} onConfirm={remove} />
    </>
  )
}
