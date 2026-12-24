import { FilePreview, MarkdownView, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton,
  useFileUrl } from '@jabiz/ui'
import { ChevronDown, ChevronRight, ExternalLink, FileText, Headphones, Images, Link2, Newspaper, Video, type LucideIcon }
  from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { QBVIEW } from './messages'
import { CONTENT_IMAGE_VARIANTS } from '../ids'
import { isShorts, trackable, videoKind, videoPlayer } from '../video'
import { isVertical } from '../videoShape'
import { useVideoFailed } from '../videoFailures'
import { VideoPlayer } from './VideoPlayer'
import type { Material, MaterialKind } from '../play'

const IMAGE_FIELD = { image: true, variants: [...CONTENT_IMAGE_VARIANTS] }
const FILE_FIELD = { image: false }

/** The icon of each kind of material in the list (Q34). */
export const MATERIAL_ICONS: Record<MaterialKind, LucideIcon> = {
  ARTICLE: Newspaper,
  LINK: Link2,
  VIDEO_LINK: Video,
  PDF: FileText,
  IMAGES: Images,
  AUDIO: Headphones,
}

/** An audio material, fetched with the session and played from an object URL (released when it goes). */
function Audio({ fileId, title }: { fileId: string; title: string }) {
  const { t } = useTranslation(QBVIEW)
  const { url, failed } = useFileUrl(fileId, undefined)
  if (failed) return <p className="text-muted-foreground text-sm">{t('detail.fileFailed')}</p>
  // The player's place in grey while the file is fetched (no spinner).
  if (!url) {
    return <Skeleton role="img" aria-label={t('detail.loadingFile')} data-testid="audio-placeholder"
      className="h-[54px] w-full rounded-full motion-reduce:animate-none" />
  }
  return <audio controls preload="metadata" src={url} aria-label={title} className="w-full" />
}

/** A link's address when it is a web page's (http or https); anything else is not followed. */
export function safeLink(url: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

/**
 * A link of a material: always to another site, opened in a new tab (a video the App cannot show, Q-3, Q19). `row`: the
 * whole width with its content centred, for a video that does not play here, drawn in the video's rounded frame (the
 * text inline would sit against the frame's left edge, under its corner).
 */
function OutLink({ url, label, row = false }: { url: string; label: string; row?: boolean }) {
  const { t } = useTranslation(QBVIEW)
  const safe = safeLink(url)
  if (!safe) return null
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" data-testid="material-link"
      className={row
        ? 'text-primary hover:bg-accent/50 focus-visible:ring-ring/50 flex min-h-11 w-full items-center justify-center gap-1 px-4 py-2 text-center text-[15px] font-semibold outline-none focus-visible:ring-[3px]'
        : 'text-primary inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4'}>
      {label}
      <ExternalLink aria-hidden className="size-3.5" />
      <span className="sr-only">{t('detail.newTab')}</span>
    </a>
  )
}

/** The one content a material's kind has, as it is read in full (the sheet; an in-page video). */
function MaterialContent({ material, title }: { material: Material; title: string }) {
  const { t } = useTranslation(QBVIEW)
  const m = material
  const failed = useVideoFailed(m.kind === 'VIDEO_LINK' ? videoPlayer(m.url) : null)
  return (
    <>
      {m.kind === 'ARTICLE' && m.body && <MarkdownView text={m.body} />}
      {m.kind === 'LINK' && m.url && <OutLink url={m.url} label={t('detail.openLink')} />}
      {m.kind === 'VIDEO_LINK' && m.url && (videoPlayer(m.url) && !failed
        // Q19: a video the app plays plays in the page (F-S15: any https address); any other link, or a video file
        // that failed to play, opens on its own site.
        // 2026-12-24: in its own shape (a file's metadata, read before the page's first paint; a Shorts link upright).
        ? <VideoPlayer player={videoPlayer(m.url)!} title={title} vertical={isVertical(videoPlayer(m.url), isShorts(m.url))} />
        : <OutLink url={m.url} label={t('detail.watchVideo')} row />)}
      {m.kind === 'PDF' && m.pdf && <FilePreview fileId={m.pdf} field={FILE_FIELD} width={0} />}
      {m.kind === 'AUDIO' && m.audio && <Audio fileId={m.audio} title={title} />}
      {m.kind === 'IMAGES' && m.images.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {m.images.map((image) => (
            <figure key={image.no} className="flex flex-col gap-1">
              <FilePreview fileId={image.image} field={IMAGE_FIELD} width={180} />
              {image.caption && <figcaption className="text-muted-foreground text-xs">{image.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
    </>
  )
}

/** Whether a material has something to read in full; one without (an empty article) is only its row. */
function hasContent(m: Material): boolean {
  switch (m.kind) {
    case 'ARTICLE': return !!m.body
    case 'LINK': case 'VIDEO_LINK': return !!safeLink(m.url)
    case 'PDF': return !!m.pdf
    case 'AUDIO': return !!m.audio
    case 'IMAGES': return m.images.length > 0
    default: return false
  }
}

/**
 * The video leading the start page (Q63), as the card's (`PublicationEditing.cardVideo`): the one watching which is
 * enough to answer, else the first video the App plays; with its player. F-S12: `cardVideo` is the card's player; when
 * it is the shared video the publication picked (`cardShared`; no material: `material` is null), it leads the page as
 * it played on the card (Q65: the home's player carries on here). Otherwise the card's video is the author's language's
 * material: in another language shown the materials carry that language's own video of it, which leads instead (the
 * same rule picks it), so the page never plays the author's version above and the translation's below (2026-12-16).
 * `card`: the lead is the card's video, perhaps in the language shown (its vertical flag holds for it).
 * `cardShared` unknown (an older server): as before, a card video that is none of the materials' is the shared one.
 */
export function leadVideo(materials: Material[], cardVideo: string | null = null, cardShared?: boolean):
  { material: Material | null; player: string; card: boolean } | null {
  const playerOf = (m: Material) => (m.kind === 'VIDEO_LINK' ? videoPlayer(m.url) : null)
  if (cardVideo && cardShared !== false && !materials.some((m) => playerOf(m) === cardVideo)) {
    return { material: null, player: cardVideo, card: true }
  }
  // F-S15: a page of another site (which may refuse to be framed) only when there is nothing else, as on the card.
  const material = materials.find((m) => m.watchToAnswer && trackable(playerOf(m)))
    ?? materials.find((m) => playerOf(m) && videoKind(playerOf(m)) !== 'page') ?? materials.find((m) => playerOf(m))
  if (!material) return null
  const player = playerOf(material)!
  return { material, player, card: player === cardVideo || (cardShared === false && !!cardVideo) }
}

/**
 * Every video a publication's page plays (its card's and its materials'), for reading their shapes before the page's
 * first paint (`videoShape`'s `useShapesReady`).
 */
export function videoPlayersOf(materials: readonly Material[], cardVideo: string | null = null): string[] {
  const players = materials.map((m) => (m.kind === 'VIDEO_LINK' ? videoPlayer(m.url) : null))
  return [cardVideo, ...players].filter((player): player is string => !!player)
}

/** How many of the materials that are not videos show before "N more" (board ②: one). */
export const MATERIALS_SHOWN = 1

/**
 * The reference materials of the publication's version (U-21; Q34; Q121b, board ②): every video the app can play, in
 * the page (16:9, 16 px corners) with its title under it; then the other materials, each a row with its kind's icon
 * (40 px), its title and its kind (and description) on one line, and ›; only the first of them shows, the rest under a
 * full-width "N more materials" button. A row opens the material in full on a sheet over the whole screen (a link goes
 * straight to its site in a new tab), so the page stays short. Markdown without raw HTML (`MarkdownView`); files
 * fetched with the session.
 */
export function Materials({ materials: all, exclude }: { materials: Material[]
  /** Q63: the material already shown at the top of the page (its video), left out here. */
  exclude?: number }) {
  const materials = exclude === undefined ? all : all.filter((m) => m.no !== exclude)
  const { t } = useTranslation(QBVIEW)
  // The material shown stays while the sheet slides away, so it does not empty before it is gone.
  const [shown, setShown] = useState<Material | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [unfolded, setUnfolded] = useState(false)
  const show = (m: Material) => {
    setShown(m)
    setSheetOpen(true)
  }
  if (materials.length === 0) return null
  const kindName = (m: Material) => t(`detail.kinds.${m.kind}`, { defaultValue: t('detail.material') })
  const titleOf = (m: Material) => m.title ?? kindName(m)
  const playable = (m: Material) => m.kind === 'VIDEO_LINK' && !!m.url && !!videoPlayer(m.url)
  const videos = materials.filter(playable)
  const rows = materials.filter((m) => !playable(m))
  const listed = unfolded ? rows : rows.slice(0, MATERIALS_SHOWN)
  const folded = rows.length - listed.length
  return (
    <div className="flex flex-col gap-3" data-testid="materials">
      {videos.map((m) => (
        <div key={m.no} className="flex flex-col gap-2" data-testid="material" data-kind={m.kind}>
          <div className="border-qb-outline overflow-hidden rounded-[16px] border [&_iframe]:rounded-[16px]">
            <MaterialContent material={m} title={titleOf(m)} />
          </div>
          <p className="text-[15px] leading-5 font-semibold" data-testid="material-title">{titleOf(m)}</p>
          {m.description && <p className="text-muted-foreground text-[13px] whitespace-pre-line">{m.description}</p>}
        </div>
      ))}
      {listed.length > 0 && (
        <ul className="flex flex-col">
          {listed.map((m) => {
            const Icon = MATERIAL_ICONS[m.kind] ?? FileText
            const title = titleOf(m)
            // A link without more to say goes straight to its site; one with a description opens the sheet first, so
            // the description can be read in full there (the row shows one line of it).
            const link = (m.kind === 'LINK' || m.kind === 'VIDEO_LINK') && !m.description ? safeLink(m.url) : null
            const inner = (
              <>
                <span aria-hidden className="bg-muted text-primary flex size-10 shrink-0 items-center justify-center rounded-[12px]">
                  <Icon className="size-5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] leading-5 font-semibold" data-testid="material-title">{title}</span>
                  <span className="text-muted-foreground truncate text-[13px] leading-[18px]" data-testid="material-meta">
                    {kindName(m)}
                    {m.description && <span data-testid="material-description"> · {m.description}</span>}
                  </span>
                </span>
                {link
                  ? <ExternalLink aria-hidden className="text-muted-foreground size-4 shrink-0" />
                  : <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />}
              </>
            )
            const row = 'hover:bg-accent/50 focus-visible:ring-ring/50 -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2 text-left outline-none focus-visible:ring-[3px]'
            return (
              <li key={m.no} data-testid="material" data-kind={m.kind}>
                {link ? (
                  <a href={link} target="_blank" rel="noopener noreferrer" className={row} data-testid="material-link">
                    {inner}
                    <span className="sr-only">{t('detail.newTab')}</span>
                  </a>
                ) : hasContent(m) || m.description ? (
                  <button type="button" className={row} onClick={() => show(m)} data-testid="material-open"
                    aria-haspopup="dialog">
                    {inner}
                  </button>
                ) : (
                  <div className={row}>{inner}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {folded > 0 && (
        <MoreButton onClick={() => setUnfolded(true)} testId="materials-more">
          {t('start.moreMaterials', { count: folded })}
        </MoreButton>
      )}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        {/* The header with the close button stays; only the content under it scrolls (a long article or PDF). */}
        <SheetContent side="bottom" className="mx-auto flex h-[100dvh] max-w-md flex-col gap-0 overflow-hidden"
          data-testid="material-sheet">
          {shown && (
            <>
              <SheetHeader className="bg-muted shrink-0 border-b pr-12">
                <SheetTitle>{titleOf(shown)}</SheetTitle>
                {shown.description
                  ? <SheetDescription className="whitespace-pre-line">{shown.description}</SheetDescription>
                  : <SheetDescription className="sr-only">{kindName(shown)}</SheetDescription>}
              </SheetHeader>
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4" data-testid="material-content">
                <MaterialContent material={shown} title={titleOf(shown)} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** Board ②'s full-width outlined pill under a folded list ("还有 N 个资料 ⌄", "还有 N 件商品 ⌄"). */
export function MoreButton({ onClick, testId, children }: { onClick: () => void; testId: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-expanded={false}
      className="border-qb-outline hover:bg-accent/60 focus-visible:ring-ring flex h-11 w-full items-center justify-center gap-1 rounded-full border text-[15px] font-semibold outline-none focus-visible:ring-2">
      {children}
      <ChevronDown aria-hidden className="size-4" />
    </button>
  )
}
