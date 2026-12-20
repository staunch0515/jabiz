import { Button, cn, notify } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import '../pages/account/messages'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { BLOCKS_QUERY, readBlocks, refreshAfterBlocking, removeBlock, type BlockRow } from './api'
import { SponsorPicture } from '../qb/view/SponsorPicture'

/**
 * Everything the taker blocked (F-S8; board ㉛, Q121f), newest first: the first character, the name and what it is (a
 * quiz, every round of a quiz, a Sponsor, a video provider), each unblocked on its own. A blocked quiz links to its page, which
 * says it is blocked.
 */
export function BlockList({ labelledBy }: { labelledBy?: string } = {}) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const blocks = useQuery({ queryKey: BLOCKS_QUERY, queryFn: readBlocks })
  const unblock = useMutation({
    mutationFn: (blockId: string) => removeBlock(blockId),
    onSuccess: () => {
      notify.success(t('blocks.undone'))
      return refreshAfterBlocking(queryClient)
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const name = (row: BlockRow) => row.name ?? t('blocks.gone')
  return (
    <div className="flex flex-col" data-testid="block-list">
      {blocks.isPending ? (
        // One line, the empty list's own (most have blocked nothing); rows that come grow the list downwards (2026-12-20).
        <Loading data-testid="block-list-loading">
          <div className="py-2.5 text-[15px]"><Bone.Line width={30} /></div>
        </Loading>
      ) : blocks.isError ? (
        <div className="flex flex-col items-start gap-2 py-2" role="alert">
          <p className="text-destructive text-sm">{problemText(blocks.error)}</p>
          <Button variant="outline" size="sm" onClick={() => void blocks.refetch()}>{tQb('retry')}</Button>
        </div>
      ) : blocks.data.length === 0 ? (
        <p className="text-muted-foreground py-2.5 text-[15px]" data-testid="block-list-empty">{t('set.blocks.empty')}</p>
      ) : (
        <ul className="flex flex-col" aria-labelledby={labelledBy}>
          {blocks.data.map((row) => {
            const someone = row.kind === 'SPONSOR' || row.kind === 'PROVIDER'
            // A whole quiz (every round) says so after its name (board ㉛: "（全部期）"); its kind is just "quiz".
            const label = row.kind === 'QUIZ' ? `${name(row)}${t('blocks.allRounds')}` : name(row)
            const title = row.kind === 'PUBLICATION' && row.publicationId
              ? <Link to={`/p/${row.publicationId}`} className="block truncate" data-testid="block-list-name">{label}</Link>
              : <span className="truncate" data-testid="block-list-name">{label}</span>
            return (
              <li key={row.blockId} className="-mx-4 flex items-center gap-3 px-4 py-2.5"
                data-testid="block-list-item" data-kind={row.kind} data-object={row.objectId}>
                {/* The first character on a plain ground: round for a Sponsor or a provider, square for a quiz; a
                    Sponsor's is their picture's initial, the official Sponsor's as any other's. */}
                {row.kind === 'SPONSOR' ? (
                  <SponsorPicture avatar={null} name={name(row)} initialTestId="block-list-initial"
                    className="text-[15px] font-semibold" />
                ) : (
                  <span aria-hidden data-testid="block-list-initial"
                    className={cn('flex size-10 shrink-0 items-center justify-center text-[15px] font-semibold',
                      someone ? 'bg-primary text-primary-foreground rounded-full' : 'bg-muted-foreground text-background rounded-[10px]')}>
                    {Array.from(name(row))[0]}
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="text-[15px] font-bold">{title}</span>
                  <span className="text-muted-foreground text-[13px]" data-testid="block-list-kind">{t(`blocks.kinds.${row.kind}`)}</span>
                </span>
                <Button size="sm" variant="outline" disabled={unblock.isPending} data-testid="block-list-unblock"
                  className="h-8 rounded-full px-3.5 font-bold"
                  aria-label={t('blocks.unblockOf', { name: name(row) })} onClick={() => unblock.mutate(row.blockId)}>
                  {t('set.blocks.unblock')}
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
