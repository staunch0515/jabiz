import {
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  FilePreview,
  Input,
  Label,
  MarkdownView,
  notify,
  RadioGroup,
  RadioGroupItem,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import { useCallback, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import type { ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import { ShownAt } from './ShownAt'
import { fieldProblem, problemText } from '../qb/problems'
import {
  contentFieldOf,
  deleteMaterial,
  MATERIAL_KINDS,
  moved,
  readMaterialKinds,
  reorderMaterials,
  safeHttpUrl,
  saveMaterial,
  type Material,
  type MaterialInput,
  type MaterialKind,
} from './api'
import {
  failedRemoval,
  FileField,
  formProblem,
  MarkdownField,
  newKey,
  ProblemList,
  textOrNull,
  useEditing,
} from './editing'
import { ContentImage } from './ContentImage'
import { formatDuration, parseDuration } from './duration'
import { VideoDurationProbe } from './VideoDurationProbe'
import { isShorts, trackable, videoKind, videoPlayer } from '../qb/video'
import { VideoPlayer } from '../qb/view/VideoPlayer'
import { isShortVideoLink, resolveVideoLink } from './api'
import { DOCUMENT_FIELD, LIMITS } from './limits'
import { useMoveFocus } from './moving'
import type { Asset, AssetKind, AssetContent } from '../assets/api'
import { useAssetCopy } from '../assets/copy'
import { LibraryActions, type StoredContent } from '../assets/LibraryActions'
import { materialKindOf } from '../assets/suits'

/** What of a material the library copies (F-C1): its kind, texts and content, compared before naming the asset. */
function copiedShape(input: Pick<MaterialInput, 'kind' | 'title' | 'description' | 'body' | 'url' | 'pdf' | 'audio'
  | 'images' | 'durationSec'>) {
  return { kind: input.kind, title: input.title, description: input.description, body: input.body ?? null,
    url: input.url ?? null, pdf: input.pdf ?? null, audio: input.audio ?? null,
    images: (input.images ?? []).map((i) => i.image), durationSec: input.durationSec ?? null }
}

/** A material's content as an asset of the library ("Save to the library"); none while it has none to keep. */
function storedOf(input: MaterialInput, language: ContentLanguage): StoredContent | null {
  const name = input.title ?? ''
  const of = (kind: AssetKind, content: Partial<AssetContent>): StoredContent | null =>
    name.trim() === '' ? null : { kind, name, description: input.description, language, content }
  switch (input.kind) {
    case 'ARTICLE':
      return input.body ? of('ARTICLE', { body: input.body }) : null
    case 'LINK':
      return input.url ? of('LINK', { url: input.url }) : null
    case 'VIDEO_LINK':
      return input.url ? of('VIDEO_LINK', { url: input.url, durationSec: input.durationSec ?? null }) : null
    case 'PDF':
      return input.pdf ? of('PDF', { pdf: input.pdf }) : null
    case 'AUDIO':
      return input.audio ? of('AUDIO', { audio: input.audio }) : null
    case 'IMAGES':
      // One image is an image asset; a set of several is not one asset.
      return input.images?.length === 1 ? of('IMAGE', { image: input.images[0].image }) : null
  }
}

/** The labels of the material kinds, from the server's dictionary (the code until it answered). */
export function useKindLabel() {
  const kinds = useQuery({ queryKey: ['qb', 'dict', 'material-kind'], queryFn: readMaterialKinds, staleTime: Infinity })
  return (code: string) => kinds.data?.find((item) => item.code === code)?.label ?? code
}

/**
 * A material's link as the Sponsor reads it in the editor: the address as plain text, never a loose link in the row (the
 * Taker app opens it; S9). Only http(s) is shown as an address at all.
 */
export function ExternalAnchor({ url }: { url: string | null }) {
  const href = safeHttpUrl(url)
  if (!url) return null
  return <span className="text-muted-foreground text-sm break-all" data-testid="material-url">{href ?? url}</span>
}

interface ImageDraft {
  key: string
  imageId: string | null
  image: string
  caption: string
}

const FIELDS = ['kind', 'title', 'description', 'body', 'url', 'pdf', 'audio', 'images', 'watchToAnswer', 'durationSec',
  'vertical'] as const

/**
 * One reference material (M-23) with its content, saved with `QB_MATERIAL_SAVE`: a Markdown article, a link, a
 * video link, a PDF, an image group with captions (the text alternatives) or an audio file. The kind is chosen once;
 * only its content field is sent.
 */
export function MaterialDialog({ material, number, open, onOpenChange, variant, language }: {
  material: Material | null
  number: number
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The quiz's language: an asset saved from the material is in it (F-C1). */
  language?: ContentLanguage
  /**
   * Q73a: the material of another language standing for `base` (of its kind; the video to watch is the base's
   * choice, so it has no such box).
   */
  variant?: { base: Material; language: ContentLanguage }
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const editing = useEditing()
  const kindLabel = useKindLabel()
  const id = useId()
  const [kind, setKind] = useState<MaterialKind>(material?.kind ?? variant?.base.kind ?? 'ARTICLE')
  const [title, setTitle] = useState(material?.title ?? '')
  const [description, setDescription] = useState(material?.description ?? '')
  const [body, setBody] = useState(material?.body ?? '')
  const [url, setUrl] = useState(material?.url ?? '')
  const [watch, setWatch] = useState(material?.watchToAnswer ?? false)
  // F-S10: a vertical video, ticked by the sponsor; a YouTube Shorts link is one anyway (said, and ticked for them).
  const [vertical, setVertical] = useState(material?.vertical ?? false)
  const shorts = isShorts(url)
  // Q99: a video the App plays whose player cannot say how much was watched.
  const shownPlayer = videoPlayer(url)
  const untrackable = shownPlayer !== null && !trackable(shownPlayer)
  // F-S15: a video file is previewed for real: whether it opened and its length was read (by its address).
  const shownKind = videoKind(shownPlayer)
  const [fileState, setFileState] = useState<{ player: string; state: 'read' | 'failed' } | null>(null)
  const fileFailed = shownKind === 'file' && fileState?.player === shownPlayer && fileState.state === 'failed'
  const fileRead = shownKind === 'file' && fileState?.player === shownPlayer && fileState.state === 'read'
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  // Q99b: a short link (b23.tv) is turned into the video's full address as soon as it is typed or pasted.
  const resolving = useMutation({
    mutationFn: resolveVideoLink,
    onSuccess: (full, short) => setUrl((current) => (current.trim() === short.trim() ? full : current)),
  })
  const changeUrl = (value: string) => {
    setUrl(value)
    resolving.reset()
    if (kind === 'VIDEO_LINK' && isShortVideoLink(value)) resolving.mutate(value)
  }
  // Q75: the video's duration as typed (m:ss or seconds); read from the player's preview until the sponsor types.
  const [duration, setDuration] = useState(material?.durationSec != null ? formatDuration(material.durationSec) : '')
  const [durationTyped, setDurationTyped] = useState(material?.durationSec != null)
  const [durationFromPlayer, setDurationFromPlayer] = useState(false)
  const [durationProblem, setDurationProblem] = useState<string | null>(null)
  const onDuration = useCallback((seconds: number) => {
    setDuration((current) => (durationTyped && current !== '' ? current : formatDuration(seconds)))
    setDurationFromPlayer(true)
  }, [durationTyped])
  // F-S15: the file's length read, or the file not opening, by the preview.
  const onFileDuration = useCallback((seconds: number) => {
    if (shownPlayer) setFileState({ player: shownPlayer, state: 'read' })
    setFileProblem(null)
    onDuration(seconds)
  }, [onDuration, shownPlayer])
  // 2026-12-24: a video file's own shape, read by the same preview, ticks or unticks "vertical" (frozen on the card at
  // going live, F-S10), so that an upright file is never laid out across; the sponsor sees it ticked.
  const [shapeRead, setShapeRead] = useState<string | null>(null)
  const onFileShape = useCallback((upright: boolean) => {
    if (!shownPlayer) return
    setVertical(upright)
    setShapeRead(shownPlayer)
  }, [shownPlayer])
  const onFileFailed = useCallback(() => {
    if (shownPlayer) setFileState({ player: shownPlayer, state: 'failed' })
  }, [shownPlayer])
  const [pdf, setPdf] = useState<string | null>(material?.pdf ?? null)
  const [audio, setAudio] = useState<string | null>(material?.audio ?? null)
  const [images, setImages] = useState<ImageDraft[]>(() => (material?.images ?? []).map((i) => ({
    key: i.imageId, imageId: i.imageId, image: i.image, caption: i.caption ?? '' })))
  const imagesRef = useRef<HTMLOListElement>(null)
  // F-C1: a base material chosen from Media & texts names the asset with its save while unchanged.
  const copy = useAssetCopy<ReturnType<typeof copiedShape>>()
  const pick = (asset: Asset) => {
    const next = materialKindOf(asset.kind) ?? kind
    const image = asset.image ? [{ key: newKey(), imageId: null, image: asset.image, caption: '' }] : []
    setKind(next)
    setTitle(asset.name)
    setDescription(asset.description ?? '')
    setBody(asset.body ?? '')
    setUrl(asset.url ?? '')
    setDuration(asset.durationSec != null ? formatDuration(asset.durationSec) : '')
    setDurationTyped(asset.durationSec != null)
    setPdf(asset.pdf)
    setAudio(asset.audio)
    if (next === 'IMAGES') setImages(image)
    const field = contentFieldOf(next)
    copy.chose(asset.assetId, copiedShape({ kind: next, title: asset.name, description: asset.description,
      body: field === 'body' ? asset.body : undefined, url: field === 'url' ? asset.url : undefined,
      pdf: field === 'pdf' ? asset.pdf : undefined, audio: field === 'audio' ? asset.audio : undefined,
      images: field === 'images' ? image.map((i) => ({ image: i.image, caption: null })) : undefined,
      durationSec: next === 'VIDEO_LINK' ? asset.durationSec : undefined }))
  }

  const input = (): MaterialInput => {
    const base: MaterialInput = {
      quizId: editing.quizId,
      materialId: material?.materialId ?? null,
      kind,
      title: textOrNull(title),
      description: textOrNull(description),
      baseRevision: editing.revision(),
      ...(variant ? { variantOf: variant.base.materialId, language: variant.language } : {}),
    }
    switch (contentFieldOf(kind)) {
      case 'body':
        return { ...base, body: textOrNull(body) }
      case 'url':
        return { ...base, url: url.trim() === '' ? null : url.trim(),
          ...(kind === 'VIDEO_LINK' && !variant ? { watchToAnswer: watch, durationSec: parseDuration(duration),
            // F-S10: sent only when ticked (none is not vertical; a Shorts link is vertical without it).
            ...(vertical && !shorts ? { vertical: true } : {}) } : {}) }
      case 'pdf':
        return { ...base, pdf }
      case 'audio':
        return { ...base, audio }
      case 'images':
        return { ...base, images: images.map((i) => ({ imageId: i.imageId, image: i.image, caption: textOrNull(i.caption) })) }
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const typed = input()
      const assetId = variant ? null : copy.idFor(copiedShape(typed))
      return saveMaterial(assetId ? { ...typed, assetId } : typed)
    },
    onSuccess: async (output) => {
      copy.saved()
      onOpenChange(false)
      notify.success(t('materials.saved', { number }))
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    // Q75: a duration typed but unreadable is not sent as nothing: it is pointed out first.
    if (kind === 'VIDEO_LINK' && !variant && duration.trim() !== '' && parseDuration(duration) == null) {
      setDurationProblem(t('materials.durationInvalid'))
      return
    }
    setDurationProblem(null)
    // F-S15: a video file is the video to watch only once the preview read its length (it opens, it is a video).
    if (kind === 'VIDEO_LINK' && !variant && watch && shownKind === 'file' && !fileRead) {
      setFileProblem(t('materials.fileDurationNeeded'))
      return
    }
    setFileProblem(null)
    save.mutate()
  }
  const problem = (field: string) => fieldProblem(save.error, field)
  const focusCaption = (index: number) => requestAnimationFrame(() =>
    imagesRef.current?.querySelectorAll<HTMLInputElement>('input[data-caption]')[index]?.focus())
  const changeImage = (key: string, patch: Partial<ImageDraft>) =>
    setImages((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)))

  const field = contentFieldOf(kind)
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!save.isPending) onOpenChange(next)
    }}>
      <DialogContent className="sm:max-w-2xl" data-testid="material-dialog">
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {variant ? t('translations.materialTitle', { number, language: tQb(`languages.${variant.language}`) })
                : material ? t('materials.editTitle', { number }) : t('materials.newTitle', { number })}
            </DialogTitle>
            <DialogDescription>
              {variant ? t('translations.materialHint') : t('materials.dialogHint')}
            </DialogDescription>
          </DialogHeader>
          {material || variant
            ? <p className="text-sm">{t('materials.kindValue', { kind: kindLabel(kind) })}</p>
            : (
              <div className="flex flex-col gap-2">
                <span id={`${id}-kind`} className="text-sm font-medium">{t('materials.kind')}</span>
                <RadioGroup aria-labelledby={`${id}-kind`} value={kind} className="grid-cols-2 sm:grid-cols-3"
                  data-testid="material-kind" onValueChange={(value) => setKind(value as MaterialKind)}>
                  {MATERIAL_KINDS.map((code) => (
                    <div key={code} className="flex items-center gap-2">
                      <RadioGroupItem id={`${id}-kind-${code}`} value={code} data-testid={`material-kind-${code}`} />
                      <Label htmlFor={`${id}-kind-${code}`}>{kindLabel(code)}</Label>
                    </div>
                  ))}
                </RadioGroup>
                <p className="text-muted-foreground text-sm">{t('materials.kindHint')}</p>
              </div>
            )}
          {!variant && (
            <LibraryActions target="MATERIAL" testId="material-library" disabled={editing.stale}
              materialKind={material ? material.kind : null} materialKinds={material ? undefined : MATERIAL_KINDS}
              onPick={pick} store={storedOf(input(), language ?? 'ja')}
              onStored={(assetId) => copy.chose(assetId, copiedShape(input()))} />
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-title`}>{t('materials.title')}</Label>
            <Input id={`${id}-title`} value={title} maxLength={LIMITS.materialTitle} autoComplete="off"
              aria-invalid={problem('title') ? true : undefined}
              aria-describedby={problem('title') ? `${id}-title-error` : undefined}
              data-testid="material-title" onChange={(event) => setTitle(event.target.value)} />
            {problem('title') && <p id={`${id}-title-error`} className="text-destructive text-sm">{problem('title')}</p>}
            <ShownAt field="materialTitle" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-description`}>{t('materials.description')}</Label>
            <Textarea id={`${id}-description`} value={description} rows={2} maxLength={LIMITS.materialDescription}
              aria-invalid={problem('description') ? true : undefined}
              aria-describedby={problem('description') ? `${id}-description-error` : undefined}
              data-testid="material-description" onChange={(event) => setDescription(event.target.value)} />
            {problem('description') && (
              <p id={`${id}-description-error`} className="text-destructive text-sm">{problem('description')}</p>
            )}
            <ShownAt field="materialDescription" />
          </div>
          {field === 'body' && (
            <div className="flex flex-col gap-2">
              <MarkdownField label={t('materials.body')} value={body} onChange={setBody} maxLength={LIMITS.materialBody}
                rows={10} error={problem('body')} testId="material-body" />
              <ShownAt field="materialBody" />
            </div>
          )}
          {field === 'url' && (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-url`}>{kind === 'VIDEO_LINK' ? t('materials.videoUrl') : t('materials.url')}</Label>
              <Input id={`${id}-url`} type="url" inputMode="url" value={url} maxLength={LIMITS.url} autoComplete="off"
                aria-invalid={problem('url') ? true : undefined}
                aria-describedby={[`${id}-url-hint`, problem('url') ? `${id}-url-error` : ''].join(' ').trim()}
                data-testid="material-url" onChange={(event) => changeUrl(event.target.value)} />
              <p id={`${id}-url-hint`} className="text-muted-foreground text-sm">
                {kind === 'VIDEO_LINK' ? t('materials.videoUrlHint') : t('materials.urlHint')}
              </p>
              {/* Q99b: whether the App plays the address, said as it is typed. */}
              {kind === 'VIDEO_LINK' && url.trim() !== '' && (
                <p role="status" data-testid="material-url-status" className={resolving.isError
                  || (!shownPlayer && !resolving.isPending) ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}>
                  {resolving.isPending ? t('materials.shortResolving')
                    : resolving.isError ? (problemText(resolving.error) || t('materials.shortFailed'))
                      : shownPlayer ? (resolving.isSuccess ? t('materials.shortResolved') : t('materials.videoPlays'))
                        : t('materials.videoNotPlayable')}
                </p>
              )}
              {problem('url') && <p id={`${id}-url-error`} className="text-destructive text-sm">{problem('url')}</p>}
              {/* F-S15: a video file and a page of another site are previewed for real, as the App will show them. */}
              {kind === 'VIDEO_LINK' && shownPlayer && shownKind === 'file' && (
                <div className="flex flex-col gap-1" data-testid="material-file-preview">
                  <span className="text-sm font-medium">{t('materials.filePreview')}</span>
                  <VideoDurationProbe player={shownPlayer} title={t('materials.filePreview')}
                    onDuration={onFileDuration} onFailed={onFileFailed} onShape={onFileShape} />
                  {fileFailed && (
                    <p role="alert" className="text-destructive text-sm" data-testid="material-file-unplayable">
                      {t('materials.fileUnplayable')}</p>
                  )}
                </div>
              )}
              {kind === 'VIDEO_LINK' && shownPlayer && shownKind === 'page' && (
                <div className="flex flex-col gap-1" data-testid="material-page-preview">
                  <span className="text-sm font-medium">{t('materials.pagePreview')}</span>
                  <VideoPlayer player={shownPlayer} title={t('materials.pagePreview')}
                    className="bg-muted aspect-video w-full max-w-xs overflow-hidden rounded-md border" />
                  <p className="text-muted-foreground text-sm" data-testid="material-page-hint">
                    {t('materials.pageEmbedHint')}</p>
                </div>
              )}
              {kind === 'VIDEO_LINK' && !variant && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    {/* Q99 (D-Q99-2): only a player that says where it is can be the one to watch; unticking stays
                        possible. */}
                    <Checkbox id={`${id}-watch`} checked={watch} data-testid="material-watch"
                      disabled={untrackable && !watch}
                      aria-describedby={[`${id}-watch-hint`, untrackable ? `${id}-watch-unavailable` : '',
                        problem('watchToAnswer') ? `${id}-watch-error` : ''].filter(Boolean).join(' ')}
                      onCheckedChange={(checked) => setWatch(checked === true)} />
                    <Label htmlFor={`${id}-watch`}>{t('materials.watchToAnswer')}</Label>
                  </div>
                  <p id={`${id}-watch-hint`} className="text-muted-foreground text-sm">{t('materials.watchHint')}</p>
                  {untrackable && (
                    <p id={`${id}-watch-unavailable`} className="text-muted-foreground text-sm"
                      data-testid="material-watch-unavailable">{t('materials.watchUnavailable')}</p>
                  )}
                  {problem('watchToAnswer') && (
                    <p id={`${id}-watch-error`} className="text-destructive text-sm">{problem('watchToAnswer')}</p>
                  )}
                  {fileProblem && watch && (
                    <p role="alert" className="text-destructive text-sm" data-testid="material-file-duration-needed">
                      {fileProblem}</p>
                  )}
                </div>
              )}
              {kind === 'VIDEO_LINK' && !variant && (
                // F-S10: a vertical video goes into the App's shelf of short videos (a Shorts link always does).
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Checkbox id={`${id}-vertical`} checked={vertical || shorts} disabled={shorts}
                      data-testid="material-vertical" aria-describedby={`${id}-vertical-hint`}
                      onCheckedChange={(checked) => setVertical(checked === true)} />
                    <Label htmlFor={`${id}-vertical`}>{t('materials.vertical')}</Label>
                  </div>
                  <p id={`${id}-vertical-hint`} className="text-muted-foreground text-sm" data-testid="material-vertical-hint">
                    {shorts ? t('materials.verticalShorts')
                      : shapeRead && shapeRead === shownPlayer ? t('materials.verticalFromFile') : t('materials.verticalHint')}
                  </p>
                  {problem('vertical') && <p className="text-destructive text-sm">{problem('vertical')}</p>}
                </div>
              )}
              {kind === 'VIDEO_LINK' && !variant && (
                // Q75 (D-Q75-5): the duration, read from the player's preview when the video is the one to watch.
                <div className="flex flex-col gap-2" data-testid="material-duration-field">
                  {watch && shownPlayer && !untrackable && shownKind !== 'file' && (
                    <VideoDurationProbe player={shownPlayer} title={t('materials.durationPreview')}
                      onDuration={onDuration} />
                  )}
                  <Label htmlFor={`${id}-duration`}>{t('materials.duration')}</Label>
                  <Input id={`${id}-duration`} value={duration} inputMode="numeric" autoComplete="off" placeholder="2:30"
                    className="max-w-32" maxLength={8}
                    aria-invalid={durationProblem || problem('durationSec') ? true : undefined}
                    aria-describedby={[`${id}-duration-hint`, durationProblem || problem('durationSec') ? `${id}-duration-error` : '']
                      .join(' ').trim()}
                    data-testid="material-duration"
                    onChange={(event) => {
                      setDuration(event.target.value)
                      setDurationTyped(true)
                      setDurationProblem(null)
                    }} />
                  <p id={`${id}-duration-hint`} className="text-muted-foreground text-sm">
                    {t('materials.durationHint')}
                    {durationFromPlayer && !durationTyped && <> {t('materials.durationFromPlayer')}</>}
                  </p>
                  {(durationProblem || problem('durationSec')) && (
                    <p id={`${id}-duration-error`} className="text-destructive text-sm" data-testid="material-duration-error">
                      {durationProblem ?? problem('durationSec')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          {field === 'pdf' && (
            <FileField kind="pdf" label={t('materials.pdf')}
              uploadLabel={pdf ? t('materials.replacePdf') : t('materials.uploadPdf')}
              value={pdf} onChange={setPdf} error={problem('pdf')} testId="material-pdf" />
          )}
          {field === 'audio' && (
            <FileField kind="audio" label={t('materials.audio')}
              uploadLabel={audio ? t('materials.replaceAudio') : t('materials.uploadAudio')}
              value={audio} onChange={setAudio} error={problem('audio')} testId="material-audio" />
          )}
          {field === 'images' && (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-medium">{t('materials.images')}</legend>
              <p className="text-muted-foreground text-sm">{t('materials.imagesHint', { max: LIMITS.images })}</p>
              <ol ref={imagesRef} className="flex flex-col gap-3">
                {images.map((image, index) => (
                  <li key={image.key} className="flex flex-col gap-2 rounded-md border p-3" data-testid="material-image">
                    <ContentImage fileId={image.image} width={160} />
                    <Label htmlFor={`${id}-${image.key}-caption`}>{t('materials.caption', { number: index + 1 })}</Label>
                    <Input id={`${id}-${image.key}-caption`} value={image.caption} maxLength={LIMITS.caption}
                      autoComplete="off" data-caption data-testid="material-image-caption"
                      onChange={(event) => changeImage(image.key, { caption: event.target.value })} />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={index === 0}
                        aria-label={t('materials.imageUp', { number: index + 1 })}
                        onClick={() => {
                          setImages((list) => moved(list, index, -1))
                          focusCaption(index - 1)
                        }}>
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button type="button" variant="outline" size="sm" disabled={index === images.length - 1}
                        aria-label={t('materials.imageDown', { number: index + 1 })}
                        onClick={() => {
                          setImages((list) => moved(list, index, 1))
                          focusCaption(index + 1)
                        }}>
                        <ArrowDown aria-hidden />
                      </Button>
                      <Button type="button" variant="outline" size="sm"
                        aria-label={t('materials.imageRemove', { number: index + 1 })}
                        onClick={() => {
                          setImages((list) => list.filter((i) => i.key !== image.key))
                          focusCaption(Math.max(0, index - 1))
                        }}>
                        <X aria-hidden />
                        {t('editor.remove')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
              {images.length < LIMITS.images && (
                <FileField kind="image" label={t('materials.addImage')} uploadLabel={t('materials.uploadImage')}
                  value={null} testId="material-image-add" error={problem('images')}
                  onChange={(fileId) => {
                    if (fileId) setImages((list) => [...list, { key: newKey(), imageId: null, image: fileId, caption: '' }])
                    focusCaption(images.length)
                  }} />
              )}
            </fieldset>
          )}
          <ProblemList problems={formProblem(save.error, FIELDS)} testId="material-error" />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending || editing.stale} aria-busy={save.isPending || undefined}
              data-testid="material-save">
              {t('materials.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** What a material holds, as takers will see it: the article rendered, the link, the file, the images. */
export function MaterialContent({ material }: { material: Pick<Material, 'kind' | 'body' | 'url' | 'pdf' | 'audio'>
  & { images: { image: string; caption: string | null }[] } }) {
  const { t } = useTranslation(SPONSOR)
  switch (contentFieldOf(material.kind)) {
    case 'body':
      return material.body
        ? (
          <details className="text-sm">
            <summary className="cursor-pointer">{t('materials.showText')}</summary>
            <div className="mt-2"><MarkdownView text={material.body} /></div>
          </details>
        )
        : <p className="text-muted-foreground text-sm">{t('materials.noContent')}</p>
    case 'url':
      return material.url ? <ExternalAnchor url={material.url} />
        : <p className="text-muted-foreground text-sm">{t('materials.noContent')}</p>
    case 'pdf':
      return material.pdf ? <FilePreview fileId={material.pdf} field={DOCUMENT_FIELD} width={160} />
        : <p className="text-muted-foreground text-sm">{t('materials.noContent')}</p>
    case 'audio':
      return material.audio ? <FilePreview fileId={material.audio} field={DOCUMENT_FIELD} width={160} />
        : <p className="text-muted-foreground text-sm">{t('materials.noContent')}</p>
    case 'images':
      return material.images.length === 0
        ? <p className="text-muted-foreground text-sm">{t('materials.noContent')}</p>
        : (
          <ul className="flex flex-wrap gap-3">
            {material.images.map((image, index) => (
              <li key={`${image.image}-${index}`} className="flex flex-col gap-1 text-sm">
                <ContentImage fileId={image.image} width={96} />
                <span className="text-muted-foreground max-w-40 truncate">
                  {image.caption ?? t('materials.noCaption')}
                </span>
              </li>
            ))}
          </ul>
        )
  }
}

/** The reference materials of the quiz in their order (M-23): added, changed, moved and deleted. */
export function MaterialsPanel({ materials, language }: {
  materials: Material[]
  /** The quiz's language (an asset saved from a material is in it, F-C1). */
  language?: ContentLanguage
}) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const kindLabel = useKindLabel()
  const [editingMaterial, setEditingMaterial] = useState<{ material: Material | null; number: number } | null>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const [deleting, setDeleting] = useState<{ material: Material; number: number } | null>(null)

  const reorder = useMutation({
    mutationFn: ({ ids }: { ids: string[]; id: string; to: number; by: -1 | 1 }) =>
      reorderMaterials(editing.quizId, ids, editing.revision()),
    onSuccess: async (output, { id, to, by }) => {
      await editing.edited(output)
      afterMove(id, by, t('materials.moved', { number: to + 1 }))
    },
    onError: editing.failed,
  })
  const { announcement, moved: afterMove } = useMoveFocus(reorder.isPending)
  const remove = (material: Material, number: number) =>
    deleteMaterial(editing.quizId, material.materialId, editing.revision()).then(
      async (output) => {
        notify.success(t('materials.deleted', { number }))
        await editing.edited(output)
      },
      (error: unknown) => failedRemoval(editing, error),
    )
  const move = (index: number, by: -1 | 1) => {
    const ids = moved(materials.map((m) => m.materialId), index, by)
    reorder.mutate({ ids, id: materials[index].materialId, to: index + by, by })
  }

  return (
    <div className="flex flex-col gap-4" data-testid="materials-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{t('materials.hint', { max: LIMITS.materials })}</p>
        <Button ref={addRef} disabled={materials.length >= LIMITS.materials || editing.stale}
          data-testid="material-add" onClick={() => setEditingMaterial({ material: null, number: materials.length + 1 })}>
          <Plus aria-hidden />
          {t('materials.add')}
        </Button>
      </div>
      <p role="status" className="sr-only">{announcement}</p>
      <ProblemList problems={formProblem(reorder.error, [])} />
      {materials.length === 0
        ? <p className="text-muted-foreground text-sm" data-testid="materials-empty">{t('materials.none')}</p>
        : (
          <ol className="flex flex-col gap-3">
            {materials.map((material, index) => (
              <li key={material.materialId} data-testid="material" data-material={material.materialId}
                data-kind={material.kind}>
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="font-medium">
                        {material.title ? t('materials.numberTitled', { number: index + 1, title: material.title })
                          : t('materials.number', { number: index + 1 })}
                      </h2>
                      <Badge variant="outline">{kindLabel(material.kind)}</Badge>
                      {material.watchToAnswer && (
                        <Badge variant="secondary" data-testid="material-watch-badge">{t('materials.watchBadge')}</Badge>
                      )}
                      {material.kind === 'VIDEO_LINK' && (material.vertical || isShorts(material.url)) && (
                        <Badge variant="outline" data-testid="material-vertical-badge">{t('materials.verticalBadge')}</Badge>
                      )}
                      {material.kind === 'VIDEO_LINK' && material.durationSec != null && (
                        <Badge variant="outline" data-testid="material-duration-badge">
                          {t('materials.durationBadge', { duration: formatDuration(material.durationSec) })}
                        </Badge>
                      )}
                    </div>
                    {material.description && <p className="text-muted-foreground text-sm">{material.description}</p>}
                    <MaterialContent material={material} />
                    {/* 改 and 「···」 (上移、下移、删除), as the questions' rows (S9). */}
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" className="rounded-full" disabled={editing.stale}
                        data-testid="material-edit" aria-label={t('materials.edit', { number: index + 1 })}
                        onClick={() => setEditingMaterial({ material, number: index + 1 })}>
                        {t('quizEditor.edit')}
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" disabled={editing.stale || reorder.isPending}
                            aria-label={t('materials.more', { number: index + 1 })} data-testid="material-more">
                            <MoreHorizontal aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem disabled={index === 0} data-move={`${material.materialId}:-1`}
                            data-testid="material-up" onSelect={() => move(index, -1)}>
                            <ArrowUp aria-hidden />
                            {t('materials.moveUp')}
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={index === materials.length - 1}
                            data-move={`${material.materialId}:1`} data-testid="material-down"
                            onSelect={() => move(index, 1)}>
                            <ArrowDown aria-hidden />
                            {t('materials.moveDown')}
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" data-testid="material-delete"
                            onSelect={() => setDeleting({ material, number: index + 1 })}>
                            <Trash2 aria-hidden />
                            {t('editor.delete')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        )}
      <ConfirmDialog destructive open={deleting !== null} onOpenChange={(next) => !next && setDeleting(null)}
        title={deleting ? t('materials.deleteTitle', { number: deleting.number }) : ''}
        description={t('materials.deleteText')} confirmLabel={t('editor.delete')} cancelLabel={t('common.cancel')}
        returnFocus={() => addRef.current}
        onConfirm={() => (deleting ? remove(deleting.material, deleting.number) : undefined)} />
      {editingMaterial && (
        <MaterialDialog key={editingMaterial.material?.materialId ?? 'new'} material={editingMaterial.material}
          number={editingMaterial.number} language={language} open onOpenChange={(open) => {
            if (!open) setEditingMaterial(null)
          }} />
      )}
    </div>
  )
}
