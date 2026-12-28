import { Button, cn, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label,
  notify, Skeleton } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ASSETS_QUERY, readMyAssets, saveAsset, type Asset } from '../../assets/api'
import { ASSET_STATS_QUERY, readAssetStats } from '../../assets/usage'
import { suits } from '../../assets/suits'
import { formatDuration, parseDuration } from '../../content/duration'
import { SPONSOR } from '../../messages'
import { contentLanguageOf } from '../../qb/api'
import { fieldProblem, problemText } from '../../qb/problems'
import { isShorts } from '../../qb/video'
import { PillRadios } from '../AudienceConditions'
import { clock, type DraftVideo } from './api'
import './messages'

/** The still block standing for a video (no pictures are fetched from the video's site): its shape and its length. */
export function VideoThumb({ vertical, durationSec, className }: { vertical: boolean; durationSec: number | null
  className?: string }) {
  return (
    <span aria-hidden data-shape={vertical ? 'vertical' : 'horizontal'}
      className={cn('bg-[var(--qb-cover-blank)] relative block shrink-0 overflow-hidden rounded-lg',
        vertical ? 'h-[4.75rem] w-11' : 'h-11 w-20', className)}>
      {durationSec != null && (
        <span className="bg-foreground/80 text-background absolute right-1 bottom-1 rounded px-1 text-[0.6875rem] font-bold
          tabular-nums">{clock(durationSec)}</span>
      )}
    </span>
  )
}

/**
 * Q127 (boards V2, V2c): the draft's one video. It comes from the library (`VIDEO_LINK` assets, place
 * `PUBLICATION_VIDEO`): chosen among those there, or pasted as a link that is first saved to the library
 * (`QB_ASSET_SAVE`, the library's own fields) and then used. The server copies it into the draft on the next save.
 */
export function VideoField({ video, name, disabled, problem, onPick }: {
  video: DraftVideo | null
  /** The draft's title, shown beside the video. */
  name: string | null
  disabled?: boolean
  problem?: string
  onPick: (asset: Asset) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const [picking, setPicking] = useState(false)
  const vertical = video ? video.vertical ?? isShorts(video.url) : false
  return (
    <div className="flex flex-col gap-2">
      <div className="bg-muted/40 flex min-h-[6.25rem] items-center gap-4 rounded-xl border px-4 py-3" data-testid="video-chosen"
        data-chosen={video ? 'true' : 'false'}>
        {video ? <VideoThumb vertical={vertical} durationSec={video.durationSec} />
          : <span aria-hidden className="bg-muted block h-[4.75rem] w-11 shrink-0 rounded-lg" />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-bold" data-testid="video-chosen-name">
            {video ? name ?? t('videoPub.video.untitled') : t('videoPub.video.none')}</span>
          <span className="text-muted-foreground text-sm" data-testid="video-chosen-sub">
            {video ? [t(`videoPub.shapes.${vertical ? 'vertical' : 'horizontal'}`), clock(video.durationSec),
              t('videoPub.video.fromLibrary')].filter(Boolean).join(' · ') : t('videoPub.video.noneHint')}
          </span>
        </span>
        <Button type="button" variant="outline" disabled={disabled} data-testid="video-pick"
          onClick={() => setPicking(true)}>
          {t(video ? 'videoPub.video.swap' : 'videoPub.video.pick')}
        </Button>
      </div>
      {problem && <p className="text-destructive text-sm" role="alert">{problem}</p>}
      {picking && <PickDialog current={video?.assetId ?? null} onClose={() => setPicking(false)} onPick={onPick} />}
    </div>
  )
}

type Tab = 'library' | 'paste'

/** Board V2c: 「选视频」 — the library's videos one to a row, or a pasted link saved to the library first. */
function PickDialog({ current, onClose, onPick }: { current: string | null; onClose: () => void
  onPick: (asset: Asset) => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('library')
  const assets = useQuery({ queryKey: ASSETS_QUERY, queryFn: readMyAssets })
  const stats = useQuery({ queryKey: ASSET_STATS_QUERY, queryFn: readAssetStats })
  const videos = (assets.data ?? []).filter((asset) => suits('PUBLICATION_VIDEO', asset.kind, asset.usage))
  const [chosen, setChosen] = useState<string | null>(current)
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [duration, setDuration] = useState('')
  const badDuration = duration.trim() !== '' && parseDuration(duration) == null
  const store = useMutation({
    mutationFn: async () => {
      const saved = await saveAsset({ assetId: null, kind: 'VIDEO_LINK', name: name.trim(), description: null,
        language: contentLanguageOf(i18n.language), tags: [], baseRevision: null, url: url.trim(),
        durationSec: parseDuration(duration) })
      const all = await queryClient.fetchQuery({ queryKey: ASSETS_QUERY, queryFn: readMyAssets, staleTime: 0 })
      return all.find((asset) => asset.assetId === saved.assetId) ?? null
    },
    onSuccess: (asset) => {
      if (!asset) return
      notify.success(t('videoPub.video.stored'))
      onPick(asset)
      onClose()
    },
  })
  const picked = videos.find((asset) => asset.assetId === chosen) ?? null
  const use = () => {
    if (tab === 'paste') {
      if (!badDuration) store.mutate()
      return
    }
    if (!picked) return
    onPick(picked)
    onClose()
  }
  const problemOf = (field: string) => fieldProblem(store.error, field)
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-2xl" data-testid="video-picker">
        <DialogHeader>
          <DialogTitle>{t('videoPub.video.dialogTitle')}</DialogTitle>
          <DialogDescription className="sr-only">{t('videoPub.video.noneHint')}</DialogDescription>
        </DialogHeader>
        <PillRadios label={t('videoPub.video.source')} value={tab} testId="video-picker-tab"
          options={[{ value: 'library', label: t('videoPub.video.tabLibrary') },
            { value: 'paste', label: t('videoPub.video.tabPaste') }]} onChange={setTab} />
        {/* The two tabs share one box of one height, so changing tab moves nothing. */}
        <div className="min-h-[19rem]">
          {tab === 'library' ? (
            assets.isPending ? (
              <div className="flex flex-col gap-2" aria-busy="true">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[4.5rem] w-full" />)}
              </div>
            ) : assets.isError ? <p className="text-destructive text-sm" role="alert">{problemText(assets.error)}</p>
              : videos.length === 0 ? (
                <p className="text-muted-foreground text-sm" data-testid="video-picker-none">{t('videoPub.video.libraryEmpty')}</p>
              ) : (
                <ul role="radiogroup" aria-label={t('videoPub.video.libraryList')} data-testid="video-picker-list"
                  className="divide-border flex max-h-[22rem] flex-col divide-y overflow-y-auto rounded-xl border">
                  {videos.map((asset) => {
                    const on = asset.assetId === chosen
                    // The shape its file said when the link was saved, else the rule of a site's player.
                    const vertical = asset.vertical ?? isShorts(asset.url)
                    const uses = stats.data?.get(asset.assetId)?.uses
                    return (
                      <li key={asset.assetId}>
                        <button type="button" role="radio" aria-checked={on} data-testid="video-picker-item"
                          data-id={asset.assetId} onClick={() => setChosen(asset.assetId)}
                          className={cn('focus-visible:ring-ring flex min-h-[4.5rem] w-full items-center gap-4 px-4 py-3 '
                            + 'text-left outline-none focus-visible:ring-2 focus-visible:ring-inset',
                          on ? 'bg-primary/10' : 'hover:bg-accent/40')}>
                          <span aria-hidden className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                            on ? 'border-primary' : 'border-muted-foreground/50')}>
                            {on && <span className="bg-primary size-2.5 rounded-full" />}
                          </span>
                          <span className="flex w-20 shrink-0 justify-center">
                            <VideoThumb vertical={vertical} durationSec={asset.durationSec}
                              className={vertical ? 'h-16 w-9' : undefined} />
                          </span>
                          <span className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate font-bold">{asset.name}</span>
                            <span className="text-muted-foreground text-sm">
                              {[t(`videoPub.shapes.${vertical ? 'vertical' : 'horizontal'}`), clock(asset.durationSec),
                                uses === undefined ? null : t('videoPub.video.usedIn', { n: uses })]
                                .filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )
          ) : (
            <div className="flex flex-col gap-4" data-testid="video-picker-paste">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-url`}>{t('videoPub.video.link')}</Label>
                <Input id={`${id}-url`} type="url" inputMode="url" value={url} autoComplete="off" className="h-11"
                  placeholder={t('videoPub.video.linkPlaceholder')} data-testid="video-link"
                  aria-describedby={`${id}-url-hint`} onChange={(event) => setUrl(event.target.value)} />
                {problemOf('url') && <p className="text-destructive text-sm">{problemOf('url')}</p>}
                <p id={`${id}-url-hint`} className="text-muted-foreground text-sm">{t('videoPub.video.linkHint')}</p>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${id}-name`}>{t('videoPub.video.linkName')}</Label>
                  <Input id={`${id}-name`} value={name} autoComplete="off" maxLength={100} data-testid="video-link-name"
                    onChange={(event) => setName(event.target.value)} />
                  {problemOf('name') && <p className="text-destructive text-sm">{problemOf('name')}</p>}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${id}-duration`}>{t('videoPub.video.duration')}</Label>
                  <Input id={`${id}-duration`} value={duration} inputMode="numeric" autoComplete="off" maxLength={8}
                    placeholder={formatDuration(48)} aria-invalid={badDuration || undefined}
                    data-testid="video-link-duration" onChange={(event) => setDuration(event.target.value)} />
                </div>
              </div>
              {/* One line whatever it says. */}
              <p className="text-destructive min-h-5 text-sm" role={store.isError || badDuration ? 'alert' : undefined}>
                {badDuration ? t('videoPub.video.durationInvalid')
                  : store.isError && !problemOf('url') && !problemOf('name') ? problemText(store.error) : ''}
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="button" data-testid="video-picker-use" onClick={use}
            disabled={store.isPending || (tab === 'library' ? !picked : url.trim() === '' || name.trim() === '')}>
            {t(tab === 'paste' ? 'videoPub.video.store' : 'videoPub.video.use')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
