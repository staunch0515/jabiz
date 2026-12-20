import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input, notify } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { download } from '../content/transfer'
import { parseStoredNames } from '../page/companyNames'
import { useMySponsor } from '../profile/api'
import { contentLanguageOf, type ContentLanguage } from '../qb/api'
import { textIn } from '../qb/text'
import { BrandMark } from '../qb/BrandMark'
import { BRAND } from '../qb/brand'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { readPublication, type Publication } from './api'
import { PillRadios } from './AudienceConditions'
import { publicationQuery, shareLink } from './paths'
import { qrFileName, qrImageUrl, qrPng } from './qr'

export type Paper = 'A4' | 'A5'
export const PAPERS: readonly Paper[] = ['A4', 'A5']

/** S10qr: how long 「已复制」 stays on the copy button. */
export const COPIED_MS = 2000

/** The languages a poster can be printed in: those the publication offers, else its base (the Sponsor's). */
export function posterLanguages(publication: Pick<Publication, 'languages'>, sponsorLanguage: string | null | undefined,
  uiLanguage: string): ContentLanguage[] {
  return publication.languages.length > 0 ? [...publication.languages]
    : [contentLanguageOf(sponsorLanguage ?? uiLanguage)]
}

/**
 * The publication's names by language: the one it is written in (its first language, else the base given) and its
 * translations, for `textIn` (the reader's, else as written).
 */
export function publicationNames(publication: Pick<Publication, 'name' | 'translations' | 'languages'>,
  base: ContentLanguage): Record<string, string> {
  const names: Record<string, string> = { [publication.languages[0] ?? base]: publication.name }
  for (const [language, texts] of Object.entries(publication.translations)) {
    if (texts?.name?.trim()) names[language] = texts.name
  }
  return names
}

/**
 * S10qr (PUB-LINK-ONLY): the QR code of a publication only by QR code or link, from a row's 「二维码」, its 「···」 or
 * the head of its page. The code is drawn in the browser from the share link (the same link and start page as every
 * publication's: an ended one shows as ended). 「下载（PNG）」 saves the code alone; 「打印」 prints the S10qp poster in
 * the paper and language chosen.
 */
export function LinkQrDialog({ publicationId, open, onOpenChange }: {
  publicationId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const link = shareLink(publicationId)
  const detail = useQuery({ queryKey: publicationQuery(publicationId), queryFn: () => readPublication(publicationId),
    enabled: open })
  const sponsor = useMySponsor().data
  const image = useQuery({ queryKey: ['publication-qr', link], queryFn: () => qrImageUrl(link), staleTime: Infinity,
    enabled: open })
  const publication = detail.data?.publication ?? null
  const languages = publication ? posterLanguages(publication, sponsor?.language, i18n.language) : []
  const ui = contentLanguageOf(i18n.language)
  const [chosen, setChosen] = useState<ContentLanguage | null>(null)
  const language = chosen && languages.includes(chosen) ? chosen : languages.includes(ui) ? ui : languages[0] ?? ui
  const [paper, setPaper] = useState<Paper>('A4')
  const [copied, setCopied] = useState(false)
  const [printing, setPrinting] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const base = languages[0] ?? ui
  const names = publication ? publicationNames(publication, base) : {}
  const posterName = (lng: ContentLanguage) => textIn(names, lng, publication?.languages[0] ?? base)
  const name = publication ? posterName(ui) : ''
  const company = sponsor?.company ?? ''
  const companyFor = (lng: ContentLanguage) => parseStoredNames(sponsor?.companyTranslations)[lng]?.text?.trim() || company

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS)
    } catch {
      notify.error(t('publishing.linkQr.copyFailed'))
    }
  }
  const save = async () => {
    try {
      const blob = await qrPng(link)
      download({ blob, name: qrFileName(name || publicationId, 'QR', 'png'), size: blob.size })
    } catch {
      notify.error(t('publishing.linkQr.failed'))
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[640px]" showCloseButton={false}
          data-testid="link-qr-dialog">
          <div className="flex items-center justify-between gap-4">
            <DialogTitle className="text-xl font-extrabold">{t('publishing.linkQr.title')}</DialogTitle>
            <Button type="button" variant="outline" data-testid="link-qr-close" onClick={() => onOpenChange(false)}>
              {t('publishing.linkQr.close')}</Button>
          </div>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div className="mx-auto shrink-0 rounded-xl border p-3 sm:mx-0">
              {image.data
                // The image carries its own light ground: it stays scannable in the dark appearance.
                ? <img src={image.data} alt={t('publishing.linkQr.alt', { name })} width={264} height={264}
                  className="size-[264px] max-w-full" data-testid="link-qr-image" />
                : image.isError
                  ? <p role="alert" className="text-destructive flex size-[264px] items-center text-sm"
                    data-testid="link-qr-failed">{t('publishing.linkQr.failed')}</p>
                  : <div className="bg-muted size-[264px] animate-pulse rounded-md" aria-hidden />}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-lg font-extrabold" data-testid="link-qr-name">
                {name || <span className="invisible">{t('publishing.linkQr.title')}</span>}</p>
              <span className="flex items-center gap-2 text-sm font-semibold">
                <SponsorPicture avatar={sponsor?.avatar} name={company} size={32} />
                <span data-testid="link-qr-sponsor">{company}</span>
              </span>
              <DialogDescription className="text-foreground text-sm leading-relaxed">
                {t('publishing.linkQr.note')}</DialogDescription>
              <Badge variant="outline" className="bg-qb-reward/25 text-qb-reward-foreground dark:text-foreground w-fit border-transparent">
                {t('rows.publication.linkOnly')}</Badge>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-link`} className="sr-only">{t('publishing.linkQr.link')}</label>
            <Input id={`${id}-link`} readOnly value={link} className="min-w-0 flex-1" data-testid="link-qr-link"
              onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" variant="outline" className="w-32 shrink-0" aria-live="polite"
              data-testid="link-qr-copy" data-copied={copied} onClick={() => void copy()}>
              {copied ? t('publishing.linkQr.copied') : t('publishing.linkQr.copy')}</Button>
          </div>
          <div className="flex flex-col gap-3 border-t pt-4">
            <h3 className="text-base font-extrabold">{t('publishing.linkQr.poster')}</h3>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <span className="flex items-center gap-3">
                <span className="text-sm font-semibold" id={`${id}-paper`}>{t('publishing.linkQr.paper')}</span>
                <PillRadios label={t('publishing.linkQr.paper')} value={paper} testId="link-qr-paper"
                  options={PAPERS.map((value) => ({ value, label: t(`publishing.linkQr.papers.${value}`) }))}
                  onChange={setPaper} />
              </span>
              <span className="flex items-center gap-3">
                <span className="text-sm font-semibold">{t('publishing.linkQr.language')}</span>
                <PillRadios label={t('publishing.linkQr.language')} value={language} testId="link-qr-language"
                  options={languages.map((value) => ({ value, label: t(`publishing.linkQr.languageNames.${value}`) }))}
                  onChange={(value) => setChosen(value)} />
              </span>
            </div>
            <p className="text-muted-foreground text-sm">{t('publishing.linkQr.languagesNote')}</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" data-testid="link-qr-png" onClick={() => void save()}>
              {t('publishing.linkQr.download')}</Button>
            <Button type="button" data-testid="link-qr-print" disabled={!publication || !image.data}
              onClick={() => setPrinting(true)}>{t('publishing.linkQr.print')}</Button>
          </div>
        </DialogContent>
      </Dialog>
      {printing && publication && image.data && (
        <PrintPoster paper={paper} onDone={() => setPrinting(false)}>
          <LinkPoster language={language} name={posterName(language)} sponsorName={companyFor(language)}
            avatar={sponsor?.avatar ?? null} qr={image.data} />
        </PrintPoster>
      )}
    </>
  )
}

/**
 * S10qp: the poster, A4 portrait in one language: the Sponsor (round picture and name), the publication's name, the
 * code, 「扫码挑战，合格得奖励」 and how to scan, and at the foot the platform's square mark and name. No address and
 * no prize details (the start page has them).
 */
export function LinkPoster({ language, name, sponsorName, avatar, qr }: {
  language: ContentLanguage
  name: string
  sponsorName: string
  avatar: string | null
  qr: string
}) {
  const { t } = useTranslation(SPONSOR)
  const brand = BRAND.names[language]
  return (
    <div lang={language} data-testid="link-poster" data-language={language}
      className="bg-background text-foreground flex h-[297mm] w-[210mm] flex-col items-center px-[20mm] pt-[22mm] pb-[16mm] text-center">
      <span className="flex items-center gap-[3mm] text-[6mm] font-bold" data-testid="link-poster-sponsor">
        <SponsorPicture avatar={avatar} name={sponsorName} size={40} className="size-[12mm]! text-[5mm]!"
          imageTestId={avatar ? 'link-poster-avatar' : undefined} />
        {sponsorName}
      </span>
      <h1 className="mt-[10mm] text-[11mm] leading-tight font-extrabold text-balance [word-break:keep-all]"
        data-testid="link-poster-name">{name}</h1>
      <div className="mt-[10mm] rounded-[8mm] border-[0.6mm] p-[4mm]">
        <img src={qr} alt="" className="size-[120mm]" />
      </div>
      <p className="text-primary mt-[10mm] text-[8.5mm] leading-snug font-extrabold text-balance [word-break:keep-all]"
        data-testid="link-poster-line">{t('publishing.linkQr.posterLine', { lng: language })}</p>
      <p className="text-muted-foreground mt-[3mm] text-[5mm]" data-testid="link-poster-hint">
        {t('publishing.linkQr.posterHint', { lng: language, brand })}</p>
      <span className="flex-1" />
      <span className="flex items-center gap-[3mm] text-[6mm] font-bold" data-testid="link-poster-brand">
        <BrandMark className="size-[10mm]" />{brand}
      </span>
    </div>
  )
}

/**
 * Prints its child alone through the browser, then calls `onDone`: the page's other parts are hidden for print
 * (`desk.css`, `qb-printing`), the paper is the page's size, and the light look is used whatever the screen's (paper is
 * white). A5 is the A4 poster scaled down.
 */
function PrintPoster({ paper, onDone, children }: { paper: Paper; onDone: () => void; children: ReactNode }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone }, [onDone])
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = document.documentElement
    const dark = root.classList.contains('dark')
    const page = document.createElement('style')
    document.head.appendChild(page)
    page.sheet?.insertRule(`@page { size: ${paper} portrait; margin: 0 }`)
    document.body.classList.add('qb-printing')
    if (dark) root.classList.remove('dark')
    let finished = false
    const restore = () => {
      if (finished) return
      finished = true
      document.body.classList.remove('qb-printing')
      if (dark) root.classList.add('dark')
      page.remove()
    }
    const finish = () => {
      const was = finished
      restore()
      if (!was) done.current()
    }
    window.addEventListener('afterprint', finish)
    // Print once the poster's pictures are in (the Sponsor's is read with the session), at most after PRINT_WAIT_MS.
    const started = Date.now()
    let timer = 0
    const tryPrint = () => {
      const images = [...(box.current?.querySelectorAll('img') ?? [])]
      const ready = images.every((image) => image.complete)
        && !box.current?.querySelector('[data-loading="true"]')
      if (!ready && Date.now() - started < PRINT_WAIT_MS) {
        timer = window.setTimeout(tryPrint, 100)
        return
      }
      window.print()
      // Browsers whose print() returns only once done may send no afterprint.
      timer = window.setTimeout(finish, 0)
    }
    timer = window.setTimeout(tryPrint, 100)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', finish)
      restore()
    }
  }, [paper])
  const scale = paper === 'A5' ? 148 / 210 : 1
  return createPortal(
    <div ref={box} className="qb-print-only" data-testid="link-poster-print" data-paper={paper}>
      {/* A millimetre short of the paper: a box exactly the page's height spills a blank second page. */}
      <div style={{ width: `${210 * scale}mm`, height: `${297 * scale - 1}mm`, overflow: 'hidden' }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
      </div>
    </div>,
    document.body)
}

/** The longest the print waits for the poster's pictures. */
const PRINT_WAIT_MS = 3000
