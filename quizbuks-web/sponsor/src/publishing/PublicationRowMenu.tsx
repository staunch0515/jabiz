import { Button, ConfirmDialog, DropdownMenuItem, notify } from '@jabiz/ui'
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
import { LinkQrDialog } from './LinkQrDialog'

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
  const [qr, setQr] = useState(false)
  const linkOnly = hasLinkQr(row)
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
        {linkOnly && (
          // S10q (PUB-LINK-ONLY): the row's 「二维码」 again.
          <DropdownMenuItem data-testid="publication-menu-qr" onSelect={() => setQr(true)}>
            {t('rows.publication.qr')}
          </DropdownMenuItem>
        )}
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
      {linkOnly && <LinkQrDialog publicationId={row.publicationId} open={qr} onOpenChange={setQr} />}
      {copying && <CopyDialog publication={copying} open onOpenChange={(open) => { if (!open) setCopying(null) }} />}
      <ConfirmDialog destructive open={deleting} onOpenChange={setDeleting}
        title={t('publishing.actions.deleteTitle')} description={t('publishing.actions.deleteText')}
        confirmLabel={t('publishing.actions.delete')} cancelLabel={t('common.cancel')} onConfirm={remove} />
    </>
  )
}

/**
 * S10q (PUB-LINK-ONLY): a row's 「二维码」, only on a publication only by QR code or link; it opens S10qr. The list keeps
 * its column on every row (`PublicationRowItem`'s `qr`), so nothing moves.
 */
export function PublicationQrButton({ row }: { row: PublicationRow }) {
  const { t } = useTranslation(SPONSOR)
  const [open, setOpen] = useState(false)
  if (!hasLinkQr(row)) return null
  return (
    <>
      <Button type="button" variant="outline" className="relative z-10 h-10 rounded-full px-4 font-bold"
        data-testid="publication-qr" onClick={() => setOpen(true)}>{t('rows.publication.qr')}</Button>
      <LinkQrDialog publicationId={row.publicationId} open={open} onOpenChange={setOpen} />
    </>
  )
}

/**
 * Whether a row has S10qr: only by QR code or link, and past review (a draft's or one in review's link opens nothing
 * yet; an ended one's shows it ended, as the board says).
 */
export function hasLinkQr(row: Pick<PublicationRow, 'placement' | 'status'>): boolean {
  return row.placement === 'LINK_ONLY' && row.status !== 'DRAFT' && row.status !== 'PENDING_REVIEW'
}
