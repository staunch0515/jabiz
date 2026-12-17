import {
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  notify,
  PageState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, FolderInput, Gift, Image as ImageIcon, Link2, Music, Play, Plus, TriangleAlert, Type, Video } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { formProblem, ProblemList } from '../content/editing'
import { EmptyState } from '../EmptyState'
import { SPONSOR } from '../messages'
import { readMySponsorPage } from '../page/api'
import { SPONSOR_PAGE_QUERY } from '../page/SponsorPageEditor'
import type { ContentLanguage } from '../qb/api'
import { FileImage } from '../qb/FileImage'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { videoHost, videoSiteName } from '../qb/video'
import { textIn } from '../qb/text'
import { FilterChips, shortDate } from '../rows/RowList'
import { CATALOG_QUERY, latestShares, MY_SHARED_QUERY, readCatalog, readMySharedVideos, standing,
  withdrawSharedVideo, type MySharedVideo } from '../sharedvideos/api'
import { ShareVideoDialog } from '../sharedvideos/Sharing'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { PROVIDED_QUERY, readProvidedUses } from '../videouses/api'
import { VideoUsesProvided } from '../videouses/VideoUsesProvided'
import {
  ASSET_TABS,
  ASSETS_PATH,
  ASSETS_QUERY,
  ASSET_USES_PREFIX,
  assetUsesQuery,
  collectAssets,
  deleteAsset,
  matches,
  readAssetUses,
  readCandidates,
  readMyAssets,
  saveAsset,
  TAB_KINDS,
  useAssetKindLabel,
  useTextUsageLabel,
  useUseTargetLabel,
  type Asset,
  type AssetKind,
  type AssetTab,
  type AssetUse,
  type Candidate,
  type CollectOutput,
} from './api'
import { AssetDialog } from './AssetDialog'
import { ASSET_LIMITS } from './ids'
import { clock, noteOf, placePath, spokenDuration, titleLanguages, usesOf } from './library'
import './libraryMessages'
import './messages'
import { ASSET_STATS_QUERY, formatBytes, readAssetStats, readUsage, USAGE_QUERY, type AssetStats } from './usage'
import { Bar, Loading, RowsPlaceholder } from '../shell/Placeholder'
import { InfoTip, tipFreeAutoFocus } from '../infotip/InfoTip'

const ALL = '*'

/** The view's address: `/company/library` for all, then `/media`, `/text`, `/prizes` and `/shared` (Q119i, S29). */
export const assetTabPath = (tab: AssetTab) => tab === 'all' ? ASSETS_PATH
  : `${ASSETS_PATH}/${tab === 'prize' ? 'prizes' : tab}`

/** The view of a path of the library; null for a path that is none of them. */
export function tabOf(path: string): AssetTab | null {
  return ASSET_TABS.find((tab) => assetTabPath(tab) === path.replace(/\/+$/, '')) ?? null
}

const KIND_ICONS: Record<AssetKind, typeof Video> = { IMAGE: ImageIcon, PDF: FileText, AUDIO: Music, VIDEO_LINK: Video,
  LINK: Link2, ARTICLE: FileText, TEXT: Type, PRIZE: Gift }

/**
 * The asset library as board S29 draws it (Q119i): a row of views with their counts, a search and a tag, one asset a
 * row (what it is, where it is used, what needs doing, when it changed) and on the right the chosen asset: its
 * preview, tags, title languages, every place it is used (older copies marked, linked to replace them), its sharing
 * with other Sponsors and its ledger, delete and edit. The last view is the catalog of the videos others share.
 * Above the free storage, one line says so (F-C2); "Collect from my content" and the global "+ New" (`?new=1`) stay.
 */
export function AssetsPage({ tab, adding = false }: { tab: AssetTab; adding?: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const queryClient = useQueryClient()
  const assets = useQuery({ queryKey: ASSETS_QUERY, queryFn: readMyAssets })
  const stats = useQuery({ queryKey: ASSET_STATS_QUERY, queryFn: readAssetStats })
  const usage = useQuery({ queryKey: USAGE_QUERY, queryFn: readUsage })
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage })
  const [search, setSearch] = useState('')
  const [sharedSearch, setSharedSearch] = useState('')
  const [tag, setTag] = useState<string>(ALL)
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Asset | 'new' | null>(adding ? 'new' : null)
  const [collecting, setCollecting] = useState(false)
  const panel = useRef<HTMLElement>(null)
  // The panel's 用在 N 处 too: a changed asset turns its places "older" (every asset's, by the key's prefix).
  const refresh = () => Promise.all([ASSETS_QUERY, ASSET_STATS_QUERY, USAGE_QUERY, ASSET_USES_PREFIX]
    .map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(() => undefined)

  const all = assets.data ?? []
  const libraryEmpty = tab !== 'shared' && assets.data !== undefined && all.length === 0
  const count = (view: AssetTab) => all.filter((asset) => TAB_KINDS[view].includes(asset.kind)).length
  const inView = all.filter((asset) => TAB_KINDS[tab].includes(asset.kind))
  const tags = [...new Set(inView.flatMap((asset) => asset.tags))].sort((a, b) => a.localeCompare(b))
  const shownTag = tag !== ALL && tags.includes(tag) ? tag : ALL
  // Newest change first, as the footer says.
  const rows = inView.filter((asset) => (shownTag === ALL || asset.tags.includes(shownTag)) && matches(asset, search))
    .sort((a, b) => b.editedAt.localeCompare(a.editedAt))
  const chosen = rows.find((asset) => asset.assetId === chosenId) ?? (chosenId === null ? rows[0] : undefined)
  const pageLanguages = (page.data?.languages ?? []) as ContentLanguage[]
  const choose = (asset: Asset) => {
    setChosenId(asset.assetId)
    // On a phone the panel is under the list: bring it into view.
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panel.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }))
    }
  }

  // While the library loads the chips say no count (not "0").
  const views = ASSET_TABS.map((view) => ({ key: view,
    label: view === 'shared' ? t('assets.library.views.shared')
      : t(`assets.library.views.${view}`, { count: assets.data ? count(view) : '' as unknown as number }).trim() }))

  return (
    <section className="flex flex-col gap-4" data-testid="assets-page">
      <AreaPageHeader title={t('assets.library.title')} description={t('assets.library.intro')}
        // Board S29: 收进来 then 新建, both at the head's right, at every width (no floating button at 390).
        actions={(
          <>
            <Button variant="outline" className="rounded-full" data-testid="asset-collect" onClick={() => setCollecting(true)}>
              <FolderInput aria-hidden />{t('assets.library.collect')}
            </Button>
            <Button className="rounded-full" data-testid="asset-add" onClick={() => setEditing('new')}>
              <Plus aria-hidden />{t('assets.library.add')}
            </Button>
          </>
        )} />
      {usage.data?.overFree && (
        <p role="status" data-testid="usage-banner"
          className="bg-card text-foreground border-l-primary flex items-start gap-2 rounded-lg border border-l-4 px-4 py-2 text-sm">
          <TriangleAlert className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
          {t('assets.library.overFree', { used: formatBytes(usage.data.storageBytes),
            free: formatBytes(usage.data.freeBytes) })}
        </p>
      )}
      {/* Board S29: the search pill and 全部标签 at the right end of the chip row; the shared videos' view keeps the
          same pill (they carry no tags, so no 全部标签 there). */}
      {/* S8e: an empty library has no chips, no search and no 全部标签; the head's two buttons stay. */}
      {!libraryEmpty && <div className="flex flex-wrap items-center gap-2" data-testid="assets-chip-row">
        <nav aria-label={t('assets.library.views.label')} className="min-w-0">
          <FilterChips chips={views} value={tab} testId="assets-view"
            onChange={(view) => navigate(assetTabPath(view))} />
        </nav>
        <div className="ms-auto flex flex-wrap items-center gap-2" role="search" aria-label={t('assets.library.search')}>
          <Label htmlFor={`${id}-search`} className="sr-only">{t('assets.library.search')}</Label>
          <Input id={`${id}-search`} type="search" value={tab === 'shared' ? sharedSearch : search} autoComplete="off"
            className="h-[38px] w-60 px-3.5 !text-sm" placeholder={t('assets.library.searchPlaceholder')}
            data-testid={tab === 'shared' ? 'shared-search' : 'assets-search'}
            onChange={(event) => (tab === 'shared' ? setSharedSearch : setSearch)(event.target.value)} />
          {tab !== 'shared' && (
            <>
              <Label htmlFor={`${id}-tag`} className="sr-only">{t('assets.library.tag')}</Label>
              <Select value={shownTag} onValueChange={setTag}>
                <SelectTrigger id={`${id}-tag`} className="w-40 rounded-full px-4" data-testid="assets-tag"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t('assets.library.allTags')}</SelectItem>
                  {tags.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                </SelectContent>
              </Select>
            </>
          )}
        </div>
      </div>}
      {tab === 'shared' ? <SharedCatalog q={sharedSearch} /> : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]" data-testid={`assets-tab-content-${tab}`}>
          <div className="flex min-w-0 flex-col gap-3">
            {assets.isPending && <ListLoading label={t('assets.library.list')} />}
            {assets.isError && <PageState kind="error" description={t('assets.library.failed')}
              action={<Button variant="outline" onClick={() => void assets.refetch()}>{tQb('retry')}</Button>} />}
            {assets.data && (rows.length === 0
              ? (all.length === 0
                ? <EmptyState testId="assets-empty" title={t('assets.library.empty')}
                  description={t('assets.library.emptyText')}
                  action={{ label: t('assets.library.upload'), onClick: () => setEditing('new'), testId: 'assets-empty-new' }} />
                : <EmptyState testId="assets-none" title={t('assets.library.none')} action={{ quiet: true,
                  label: t('assets.library.clearFilters'), testId: 'assets-clear-filters', onClick: () => {
                    setSearch('')
                    setTag(ALL)
                  } }} />)
              : (
                <>
                  <ul aria-label={t('assets.library.list')} data-testid="assets-list"
                    className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-2xl border">
                    {rows.map((asset) => (
                      <AssetRow key={asset.assetId} asset={asset} stats={stats.data?.get(asset.assetId)}
                        pageLanguages={pageLanguages} chosen={chosen?.assetId === asset.assetId}
                        onChoose={() => choose(asset)} />
                    ))}
                  </ul>
                  <p className="text-muted-foreground text-sm" data-testid="assets-count">
                    {t('assets.library.footer', { count: rows.length })}
                  </p>
                </>
              ))}
          </div>
          <aside ref={panel} aria-label={chosen?.name} className="lg:sticky lg:top-4" data-testid="asset-panel-slot">
            {chosen && <AssetPanel key={chosen.assetId} asset={chosen} stats={stats.data?.get(chosen.assetId)}
              onEdit={() => setEditing(chosen)} onDeleted={refresh} />}
          </aside>
        </div>
      )}
      {editing && (
        <AssetDialog key={editing === 'new' ? 'new' : editing.assetId} asset={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            notify.success(t('assets.saved'))
            await refresh()
          }} />
      )}
      {collecting && <CollectDialog onClose={() => setCollecting(false)} onCollected={refresh} />}
    </section>
  )
}

/** Grey rows in place of the list while it loads. */
function ListLoading({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} role="status" data-testid="assets-loading"
      className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-2xl border">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <Skeleton className="size-11 rounded-lg" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="hidden h-4 w-20 sm:block" />
        </div>
      ))}
    </div>
  )
}

/**
 * What an asset is in a few words: "视频 6:20", "图片 1600×900", "PDF 2.1 MB", "文字 · 用途：奖品说明", "奖品卡片 · 到店兑换".
 * P29 (S29-2): a video link is 视频 (the server's dictionary says 视频链接); S29-1: an image gives its pixels.
 */
export function useKindDetail() {
  const { t } = useTranslation(SPONSOR)
  const kindName = useLibraryKindName()
  const usageLabel = useTextUsageLabel()
  return (asset: Asset, stats: AssetStats | undefined) => {
    const kind = kindName(asset.kind)
    if (asset.kind === 'VIDEO_LINK' && asset.durationSec != null) {
      return t('assets.library.kindDetail', { kind, detail: clock(asset.durationSec) })
    }
    if (asset.kind === 'IMAGE' && stats?.imageWidth && stats.imageHeight) {
      return t('assets.library.kindDetail', { kind, detail: `${stats.imageWidth}×${stats.imageHeight}` })
    }
    if ((asset.kind === 'IMAGE' || asset.kind === 'PDF' || asset.kind === 'AUDIO') && stats && stats.fileBytes > 0) {
      return t('assets.library.kindDetail', { kind, detail: formatBytes(stats.fileBytes) })
    }
    if (asset.kind === 'TEXT' && asset.usage) return t('assets.library.textUsage', { kind, usage: usageLabel(asset.usage) })
    if (asset.kind === 'PRIZE' && asset.prizeMethod) {
      return t('assets.library.prizeMethod', { kind, method: t(`assets.library.prizeMethods.${asset.prizeMethod}`) })
    }
    return kind
  }
}

/** P29 (S29-2): the library's word for a kind, 视频 for a video link (S29); the server's label for the others. */
function useLibraryKindName() {
  const { t } = useTranslation(SPONSOR)
  const kindLabel = useAssetKindLabel()
  return (kind: AssetKind) => (kind === 'VIDEO_LINK' ? t('assets.library.videoKind') : kindLabel(kind))
}

function Thumb({ asset, large = false }: { asset: Asset; large?: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const Icon = KIND_ICONS[asset.kind]
  const box = large ? 'aspect-video w-full rounded-xl' : 'size-11 shrink-0 rounded-lg'
  if (asset.kind === 'IMAGE' && asset.image) {
    return <FileImage fileId={asset.image} variant="w256" alt="" className={`${box} bg-muted object-cover`} />
  }
  return (
    <span className={`${box} bg-muted text-muted-foreground flex items-center justify-center`} aria-hidden={!large}
      data-testid={large ? 'asset-preview-none' : undefined}>
      {asset.kind === 'VIDEO_LINK' ? <Play className={large ? 'size-8' : 'size-4'} aria-hidden />
        : <Icon className={large ? 'size-8' : 'size-4'} aria-hidden />}
      {large && asset.kind !== 'VIDEO_LINK' && <span className="sr-only">{t('assets.library.panel.noPreview')}</span>}
    </span>
  )
}

function UsesLabel({ asset, stats }: { asset: Asset; stats: AssetStats | undefined }) {
  const { t } = useTranslation(SPONSOR)
  const uses = usesOf(asset, stats)
  return uses.key === 'unused' ? t('assets.library.unused') : t(`assets.library.${uses.key}`, { count: uses.count })
}

function AssetRow({ asset, stats, pageLanguages, chosen, onChoose }: { asset: Asset; stats: AssetStats | undefined;
  pageLanguages: readonly ContentLanguage[]; chosen: boolean; onChoose: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const kindDetail = useKindDetail()
  const note = noteOf(asset, stats, pageLanguages)
  const uses = usesOf(asset, stats)
  return (
    <li data-testid="asset-row" data-id={asset.assetId} data-kind={asset.kind}>
      <button type="button" aria-pressed={chosen} onClick={onChoose}
        className={`hover:bg-accent/60 grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3
          text-left md:grid-cols-[auto_minmax(0,1fr)_13rem_5.5rem] ${chosen ? 'bg-accent' : ''}`}>
        <Thumb asset={asset} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium" data-testid="asset-name-cell">{asset.name}</span>
          <span className="text-muted-foreground truncate text-xs" data-testid="asset-kind-detail">
            {kindDetail(asset, stats)}
            {/* Board S29: the tags follow on the same line, "视频 6:20 · 茶山 · 临沧". */}
            <span data-testid="asset-tags">{asset.tags.length > 0 && ` · ${asset.tags.join(' · ')}`}</span>
          </span>
        </span>
        {/* Board S29: the note (「1 处用的是旧的」) stacks under 「用在 N 处」 in one column. */}
        <span className="col-span-2 col-start-2 flex min-w-0 flex-col gap-0.5 md:col-span-1 md:col-start-auto"
          data-testid="asset-uses">
          <span className={`text-sm ${uses.key === 'unused' ? 'text-muted-foreground' : ''}`} data-testid="asset-uses-count">
            <UsesLabel asset={asset} stats={stats} />
          </span>
          {note && (
            <span className="text-warning text-[0.8125rem] font-bold md:truncate" data-testid="asset-note">
              {note.key === 'staleNote' ? t('assets.library.staleNote', { count: note.count })
                : t('assets.library.untranslated', { languages: note.languages.map((l) => tQb(`languages.${l}`)).join('、') })}
            </span>
          )}
        </span>
        <span className="text-muted-foreground hidden text-right text-sm md:block" data-testid="asset-edited">
          {shortDate(new Date(asset.editedAt), i18n.language)}
        </span>
      </button>
    </li>
  )
}

/** The chosen asset, as the right of board S29 draws it. */
function AssetPanel({ asset, stats, onEdit, onDeleted }: { asset: Asset; stats: AssetStats | undefined;
  onEdit: () => void; onDeleted: () => Promise<void> }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const kindDetail = useKindDetail()
  const kindName = useLibraryKindName()
  const site = asset.kind === 'VIDEO_LINK' || asset.kind === 'LINK' ? videoSiteName(asset.url) : null
  // Board S29: "视频 · 6 分 20 秒 · YouTube" for a video; what the row says otherwise, then the site of a link.
  const meta = asset.kind === 'VIDEO_LINK'
    ? [kindName(asset.kind), asset.durationSec != null ? spokenDuration(asset.durationSec, t) : null, site]
    : [kindDetail(asset, stats), site]
  const remove = useMutation({
    mutationFn: () => deleteAsset(asset.assetId, asset.revision),
    onSuccess: async () => {
      notify.success(t('assets.deleted'))
      await onDeleted()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  return (
    <div className="bg-card flex flex-col gap-4 rounded-2xl border p-4" data-testid="asset-panel" data-id={asset.assetId}>
      <Thumb asset={asset} large />
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-extrabold" data-testid="asset-panel-name">{asset.name}</h2>
        <p className="text-muted-foreground text-sm" data-testid="asset-panel-kind">
          {meta.filter(Boolean).join(' · ')}
        </p>
      </div>
      <TagEditor asset={asset} />
      <p className="text-muted-foreground text-sm" data-testid="asset-panel-languages">
        {t('assets.library.panel.titlesIn', { languages: titleLanguages(asset).map((l) => tQb(`languages.${l}`)).join(' · ') })}
      </p>
      <PlacesList asset={asset} />
      {asset.kind === 'VIDEO_LINK' && <ShareBox asset={asset} />}
      <div className="flex justify-end gap-2 border-t pt-3">
        <ConfirmDialog destructive title={t('assets.library.panel.deleteTitle')}
          description={t('assets.library.panel.deleteText')}
          confirmLabel={t('assets.library.panel.delete')} cancelLabel={t('assets.library.panel.cancel')}
          onConfirm={() => remove.mutate()}
          trigger={<Button variant="outline" className="border-qb-outline text-warning rounded-full" disabled={remove.isPending}
            data-testid="asset-delete">
            {t('assets.library.panel.delete')}</Button>} />
        <Button className="rounded-full" data-testid="asset-edit" onClick={onEdit}>{t('assets.library.panel.edit')}</Button>
      </div>
    </div>
  )
}

/** The asset's tags, and "＋ 标签" to add one where it is (saved at once with the asset's revision). */
function TagEditor({ asset }: { asset: Asset }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [value, setValue] = useState('')
  const add = useMutation({
    mutationFn: (tag: string) => saveAsset({ ...asset, translations: undefined, tags: [...asset.tags, tag],
      baseRevision: asset.revision }),
    onSuccess: async () => {
      notify.success(t('assets.library.panel.tagAdded'))
      setAdding(false)
      setValue('')
      await queryClient.invalidateQueries({ queryKey: ASSETS_QUERY })
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const tag = value.trim()
    if (tag === '' || asset.tags.includes(tag)) {
      setAdding(false)
      return
    }
    add.mutate(tag)
  }
  return (
    <div className="flex flex-col gap-2" data-testid="asset-panel-tags">
      <div className="flex flex-wrap items-center gap-2">
        {asset.tags.map((tag) => (
          <span key={tag} className="bg-muted rounded-full px-2.5 py-0.5 text-xs">{tag}</span>
        ))}
        {!adding && (
          <Button type="button" variant="outline" size="sm" className="h-6 rounded-full px-2.5 text-xs"
            data-testid="asset-tag-add" onClick={() => setAdding(true)}>
            {t('assets.library.panel.addTag')}
          </Button>
        )}
      </div>
      {adding && (
        <form className="flex items-center gap-2" onSubmit={submit}>
          <Label htmlFor={`${id}-tag`} className="sr-only">{t('assets.library.panel.tagNew')}</Label>
          <Input id={`${id}-tag`} value={value} autoFocus className="h-8" maxLength={ASSET_LIMITS.tagLength}
            data-testid="asset-tag-input" onChange={(event) => setValue(event.target.value)} />
          <Button type="submit" size="sm" className="rounded-full" disabled={add.isPending} data-testid="asset-tag-save">
            {t('assets.library.panel.tagSave')}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
            {t('assets.library.panel.tagCancel')}
          </Button>
        </form>
      )}
      <ProblemList problems={formProblem(add.error, [])} testId="asset-tag-error" />
    </div>
  )
}

/** Every place the asset was copied to: the quiz (draft or not) or the publication (and its state), new or older. */
function PlacesList({ asset }: { asset: Asset }) {
  const { t } = useTranslation(SPONSOR)
  const uses = useQuery({ queryKey: assetUsesQuery(asset.assetId), queryFn: () => readAssetUses(asset.assetId) })
  const title = (use: AssetUse) => {
    const name = use.targetName
    if (use.publicationId) {
      return t('assets.library.panel.publication', { name, status: use.publicationStatus
        ? t(`assets.library.publicationStatus.${use.publicationStatus}`, { defaultValue: use.publicationStatus }) : '' })
    }
    if (!name) return t('assets.library.panel.removedQuiz')
    return use.quizStatus === 'DRAFT' ? t('assets.library.panel.quizDraft', { name })
      : t('assets.library.panel.quiz', { name })
  }
  return (
    <section className="flex flex-col gap-2" aria-labelledby={`uses-${asset.assetId}`} data-testid="asset-uses">
      <h3 className="flex items-center text-sm font-bold">
        <span id={`uses-${asset.assetId}`}>{uses.data && uses.data.length === 0 ? t('assets.library.panel.unused')
          : t('assets.library.panel.usedIn', { count: uses.data?.length ?? 0 })}</span>
        {/* S0i: how a use is a copy, behind an ⓘ after 「用在 N 处」. */}
        {uses.data && uses.data.length > 0 && (
          <InfoTip label={t('assets.library.panel.usedIn', { count: uses.data.length })} testId="asset-uses-footnote">
            {t('assets.library.panel.footnote')}</InfoTip>
        )}
      </h3>
      {uses.isPending && <div aria-busy="true" className="flex flex-col gap-2">
        <Skeleton className="h-4 w-4/5" /><Skeleton className="h-4 w-3/5" /></div>}
      {uses.isError && <p className="text-destructive text-sm" role="alert">{problemText(uses.error)}</p>}
      {uses.data && uses.data.length > 0 && (
        <ul className="divide-border flex flex-col divide-y rounded-lg border text-sm">
          {uses.data.map((use) => {
            const to = placePath(use)
            return (
              <li key={use.useId} className="flex items-start justify-between gap-3 px-3 py-2" data-testid="asset-use"
                data-stale={String(use.stale)}>
                <span className="min-w-0">{title(use)}</span>
                {use.stale
                  ? (to ? <Link to={to} className="text-warning shrink-0 underline-offset-4 hover:underline"
                    data-testid="asset-use-stale">{t('assets.library.panel.stale')}</Link>
                    : <span className="text-warning shrink-0" data-testid="asset-use-stale">{t('assets.library.panel.stale')}</span>)
                  : (to ? <Link to={to} className="text-muted-foreground shrink-0 underline-offset-4 hover:underline">
                    {t('assets.library.panel.current')}</Link>
                    : <span className="text-muted-foreground shrink-0">{t('assets.library.panel.current')}</span>)}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** "共享给其他发起方": how the latest share stands, with "看台账" (the entries and the withdrawal), or "共享". */
function ShareBox({ asset }: { asset: Asset }) {
  const { t } = useTranslation(SPONSOR)
  const shares = useQuery({ queryKey: MY_SHARED_QUERY, queryFn: readMySharedVideos })
  const ledger = useQuery({ queryKey: PROVIDED_QUERY, queryFn: () => readProvidedUses() })
  const [sharing, setSharing] = useState(false)
  const [open, setOpen] = useState(false)
  const latest = useMemo(() => latestShares(shares.data ?? []).get(asset.assetId), [shares.data, asset.assetId])
  const mine = useMemo(() => (shares.data ?? []).filter((share) => share.assetId === asset.assetId)
    .map((share) => share.sharedVideoId), [shares.data, asset.assetId])
  const waiting = (ledger.data ?? []).filter((row) => row.sharedVideoId != null && mine.includes(row.sharedVideoId)
    && row.use?.status === 'SUBMITTED').length
  const stands = latest != null && standing(latest.status)
  // Why the latest share was sent back or taken down: the Sponsor reads it here (and in the inbox).
  const reason = latest?.status === 'TAKEN_DOWN' ? latest.takedownReason
    : latest?.status === 'REJECTED' ? latest.rejectReason : null
  return (
    <section className="bg-muted/50 flex flex-col gap-2 rounded-lg p-3" data-testid="asset-share-box">
      <h3 className="text-sm font-bold">{t('assets.library.panel.share')}</h3>
      {shares.isPending ? <Skeleton className="h-4 w-3/4" /> : (
        <p className="text-muted-foreground text-sm" data-testid="shared-video-status"
          data-status={latest?.status ?? 'NONE'}>
          {stands ? t('assets.library.panel.shareStanding', { status: latest.status === 'APPROVED'
            ? t('assets.library.panel.shared') : t(`sharedVideos.status.${latest.status}`),
            uses: latest.usesRunning, waiting }) : t('assets.library.panel.shareNone')}
        </p>
      )}
      {reason && (
        <p className="text-sm" data-testid="shared-video-reason">{t('assets.library.panel.shareReason', { reason })}</p>
      )}
      <div>
        {stands ? (
          <Button variant="outline" size="sm" className="rounded-full" data-testid="asset-ledger" onClick={() => setOpen(true)}>
            {t('assets.library.panel.ledger')}
          </Button>
        ) : shares.data && (
          <Button variant="outline" size="sm" className="rounded-full" data-testid="asset-share" onClick={() => setSharing(true)}>
            {t('assets.library.panel.shareButton')}
          </Button>
        )}
      </div>
      {sharing && <ShareVideoDialog asset={asset} onClose={() => setSharing(false)} onShared={() => setSharing(false)} />}
      {open && latest && <LedgerDialog asset={asset} share={latest} sharedVideoIds={mine} onClose={() => setOpen(false)} />}
    </section>
  )
}

/** The video's ledger entries (F-S14) and its withdrawal (F-S12), in one dialog from the panel. */
function LedgerDialog({ asset, share, sharedVideoIds, onClose }: { asset: Asset; share: MySharedVideo;
  sharedVideoIds: readonly string[]; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const withdraw = useMutation({
    mutationFn: () => withdrawSharedVideo(share.sharedVideoId),
    onSuccess: async () => {
      notify.success(t('sharedVideos.withdrawn'))
      await Promise.all([MY_SHARED_QUERY, CATALOG_QUERY].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
      onClose()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent onOpenAutoFocus={tipFreeAutoFocus} className="sm:max-w-3xl" data-testid="asset-ledger-dialog">
        <DialogHeader>
          <DialogTitle>{t('assets.library.panel.ledgerTitle', { name: asset.name })}</DialogTitle>
          <DialogDescription>
            {t(`sharedVideos.status.${share.status}`)}
          </DialogDescription>
        </DialogHeader>
        <VideoUsesProvided sharedVideoIds={sharedVideoIds} />
        <DialogFooter>
          <ConfirmDialog destructive title={t('sharedVideos.withdrawTitle')} description={t('sharedVideos.withdrawText')}
            confirmLabel={t('sharedVideos.withdraw')} cancelLabel={t('assets.library.panel.cancel')}
            onConfirm={() => withdraw.mutate()}
            trigger={<Button variant="ghost" disabled={withdraw.isPending} data-testid="shared-video-withdraw">
              {t('sharedVideos.withdraw')}</Button>} />
          <Button variant="outline" onClick={onClose}>{t('assets.library.panel.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** "别人共享的视频": the catalog of approved videos others share (F-S12), picked in a draft publication. */
function SharedCatalog({ q }: { q: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(q), 300)
    return () => clearTimeout(timer)
  }, [q])
  const catalog = useQuery({ queryKey: [...CATALOG_QUERY, query], queryFn: () => readCatalog({ q: query }) })
  return (
    <section className="flex flex-col gap-3" data-testid="assets-tab-content-shared">
      <p className="text-muted-foreground text-sm">{t('assets.library.shared.intro')}</p>
      {catalog.isPending && <ListLoading label={t('assets.library.views.shared')} />}
      {catalog.isError && <p className="text-destructive text-sm" role="alert">{problemText(catalog.error)}</p>}
      {catalog.data && (catalog.data.length === 0
        ? <EmptyState testId="shared-empty" title={t('assets.library.shared.empty')}
          description={t('assets.library.shared.emptyText')} />
        : (
          <ul className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-2xl border"
            data-testid="shared-list">
            {catalog.data.map((video) => (
              <li key={video.sharedVideoId} className="flex items-center gap-4 px-4 py-3" data-testid="shared-row">
                <span className="bg-muted text-muted-foreground flex size-11 shrink-0 items-center justify-center rounded-md"
                  aria-hidden><Play className="size-4" /></span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{textIn(video.titles, i18n.language, video.original)}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {[clock(video.durationSec), videoHost(video.url),
                      video.providerCompany ? t('assets.library.shared.by', { company: video.providerCompany }) : null]
                      .filter(Boolean).join(' · ')}
                  </span>
                </span>
                {video.approvedAt && <span className="text-muted-foreground hidden text-sm md:block">
                  {shortDate(new Date(video.approvedAt), i18n.language)}</span>}
              </li>
            ))}
          </ul>
        ))}
    </section>
  )
}

/**
 * "Collect from my content" (F-C1): the candidates of `qb.sponsor.asset-candidates` (read when opened, once each),
 * ticked one by one or all, collected with `QB_ASSET_COLLECT`; the counts of those added and of those skipped as
 * already in the library follow.
 */
export function CollectDialog({ onClose, onCollected }: { onClose: () => void; onCollected: () => Promise<void> }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const kindLabel = useAssetKindLabel()
  const targetLabel = useUseTargetLabel()
  const candidates = useQuery({ queryKey: ['qb', 'asset-candidates'], queryFn: readCandidates, gcTime: 0 })
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<CollectOutput | null>(null)
  const list = candidates.data ?? []
  const collect = useMutation({
    mutationFn: () => collectAssets(list.filter((c) => chosen.has(c.candidateKey)),
      (candidate: Candidate) => targetLabel(candidate.sourceKind)),
    // The refresh is not awaited: the mutation would stay pending while the library is read again, and a dialog
    // that already says what was added would ignore Escape and Close until then.
    onSuccess: (output) => {
      setDone(output)
      setChosen(new Set())
      void onCollected()
    },
  })
  const all = list.length > 0 && chosen.size === list.length
  return (
    <Dialog open onOpenChange={(open) => !open && !collect.isPending && onClose()}>
      <DialogContent onOpenAutoFocus={tipFreeAutoFocus} className="sm:max-w-2xl" data-testid="asset-collect-dialog">
        <DialogHeader>
          <DialogTitle>{t('assets.collectDialog.title')}</DialogTitle>
          <DialogDescription>{t('assets.collectDialog.intro')}</DialogDescription>
        </DialogHeader>
        {done && (
          <p role="status" className="text-success text-sm" data-testid="asset-collect-done">
            {t('assets.collectDialog.done', { created: done.created.length, skipped: done.skipped.length })}
          </p>
        )}
        {candidates.isPending && (
          <Loading data-testid="asset-collect-placeholder"><Bar width="10rem" /><RowsPlaceholder rows={4} picture /></Loading>
        )}
        {candidates.isError && <p className="text-destructive text-sm" role="alert">{problemText(candidates.error)}</p>}
        {candidates.data && !done && (list.length === 0
          ? <p className="text-muted-foreground text-sm" data-testid="asset-collect-none">{t('assets.collectDialog.none')}</p>
          : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox id={`${id}-all`} checked={all ? true : chosen.size > 0 ? 'indeterminate' : false}
                  data-testid="asset-collect-all"
                  onCheckedChange={(checked) => setChosen(checked === true
                    ? new Set(list.map((c) => c.candidateKey)) : new Set())} />
                <Label htmlFor={`${id}-all`}>{t('assets.collectDialog.selectAll')}</Label>
                <span className="text-muted-foreground text-sm" aria-live="polite">
                  {t('assets.collectDialog.selected', { count: chosen.size })}
                </span>
              </div>
              {list.length >= ASSET_LIMITS.maxCollect && (
                <p className="text-muted-foreground text-sm">{t('assets.collectDialog.more', { max: ASSET_LIMITS.maxCollect })}</p>
              )}
              <ul className="flex flex-col gap-2">
                {list.map((candidate) => {
                  const key = `${id}-${candidate.candidateKey}`
                  return (
                    <li key={candidate.candidateKey} className="flex items-start gap-2 rounded-md border p-2"
                      data-testid="asset-candidate">
                      <Checkbox id={key} checked={chosen.has(candidate.candidateKey)} className="mt-0.5"
                        data-testid="asset-candidate-check"
                        onCheckedChange={(checked) => setChosen((current) => {
                          const next = new Set(current)
                          if (checked === true) next.add(candidate.candidateKey)
                          else next.delete(candidate.candidateKey)
                          return next
                        })} />
                      <Label htmlFor={key} className="flex min-w-0 flex-col items-start gap-0.5 font-normal">
                        <span className="font-medium">{candidate.name ?? targetLabel(candidate.sourceKind)}</span>
                        <span className="text-muted-foreground text-xs">
                          {kindLabel(candidate.kind as AssetKind)} · {t('assets.collectDialog.from', { place: targetLabel(candidate.sourceKind) })}
                        </span>
                        {candidate.body && <span className="text-muted-foreground line-clamp-2 text-xs">{candidate.body}</span>}
                        {candidate.url && <span className="text-muted-foreground text-xs break-all">{candidate.url}</span>}
                      </Label>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        <ProblemList problems={formProblem(collect.error, [])} testId="asset-collect-error" />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={collect.isPending} onClick={onClose}>
            {done ? t('assets.uses.close') : t('assets.cancel')}
          </Button>
          {!done && (
            <Button type="button" disabled={chosen.size === 0 || collect.isPending} aria-busy={collect.isPending || undefined}
              data-testid="asset-collect-run" onClick={() => collect.mutate()}>
              {t('assets.collectDialog.run')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
