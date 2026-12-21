import { issuerShown } from '../qb/sponsorShown'
import { Button, cn, notify, Switch } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, FileDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { BackButton } from '../frame/BackButton'
import { useClaimHead } from '../frame/Header'
import { CertificateIcon } from '../frame/icons'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { mapPath } from '../maps/paths'
import { APP } from '../messages'
import {
  canDownload,
  downloadCertificate,
  readCertificates,
  setShared,
  TAKER_CERTIFICATES,
  type Certificate,
} from '../qb/certificates'
import { pickText, type I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { appUrl, readHeldAchievements, verifyPath, type HeldAchievement } from './api'
import { recordRuleText } from './recordRule'

/** `qb.app.achievements`' source of an achievement got by its rule on the answers. */
const SOURCE_RECORD = 'RECORD'
import { ACHIEVEMENTS_QUERY, CERTIFICATIONS_QUERY, monthDay, shownAddress } from './CertificatesPart'
import { sitePath } from '../share/site/paths'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { QB_OUTLINE_ON_NOTE } from '../qb/outline'
import { ROW_SWITCH } from '../pages/account/rowSwitch'

/** ⑲c's address: one of the caller's achievements, by its certificate. */
export function certificateDetailPath(certificateId: string): string {
  return `/account/certificates/${encodeURIComponent(certificateId)}`
}

/** 复制 / 改地址 / 分享 in the grey link box: white on it in light, unfilled in dark (QB_OUTLINE_ON_NOTE). */
const LINK_PILL = cn(QB_OUTLINE_ON_NOTE, 'h-8 shrink-0 rounded-full px-3.5 text-[14px] font-bold')

const text = (value: I18nText | null, language: string) => (value ? pickText(value, language).text : '')

/**
 * Q123b (board ⑲c): one achievement of the caller's, where a ⑲ row leads: the medal, who issues it, how it was earned
 * (to the map), then its certificate: the PDF (issued on the first download), the check link's switch, and while it
 * is on the link with "复制" and "分享". No row with ←: back is the gesture.
 */
export function CertificateDetailPage({ certificateId }: { certificateId: string }) {
  useClaimHead()
  return (
    <div className="relative flex flex-1 flex-col" data-testid="certificate-detail-page">
      {/* Board ⑦e2 (v292): ← in the avatar's slot, over the page's top (no bar of its own), loading or not. */}
      <span className="absolute top-[calc((var(--x-header)-var(--x-avatar))/2-1rem)] left-[calc(var(--x-side)-1rem)] z-10">
        <BackButton />
      </span>
      <CertificateDetailBody certificateId={certificateId} />
    </div>
  )
}

function CertificateDetailBody({ certificateId }: { certificateId: string }) {
  const { t, i18n } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const held = useQuery({ queryKey: [...ACHIEVEMENTS_QUERY, 'held'], queryFn: readHeldAchievements })
  const certificates = useQuery({ queryKey: CERTIFICATIONS_QUERY,
    queryFn: () => readCertificates(TAKER_CERTIFICATES) })
  if (held.isPending || certificates.isPending) {
    return <Loading className="px-4 pt-14" data-testid="certificate-detail-loading"><RowPlaceholder count={4} /></Loading>
  }
  if (held.isError || certificates.isError) {
    return (
      <div className="mt-10 flex items-center gap-3 px-1 py-3" role="alert" data-testid="certificate-detail-failed">
        <span className="text-muted-foreground min-w-0 flex-1 text-[14px]">
          {t('certificates.failed')} {problemText(held.error ?? certificates.error)}</span>
        <Button variant="outline" size="sm" className="rounded-full"
          onClick={() => { void held.refetch(); void certificates.refetch() }}>{tQb('retry')}</Button>
      </div>
    )
  }
  const row = held.data.find((item) => item.certificateId === certificateId)
  const certificate = certificates.data.find((item) => item.certificateId === certificateId)
  if (!row || !certificate) {
    return <EmptyState className="px-6" title={t('certificates.detail.missing')} data-testid="certificate-detail-missing" />
  }
  return <Detail row={row} certificate={certificate} language={i18n.language} />
}

function Detail({ row, certificate, language }: { row: HeldAchievement; certificate: Certificate; language: string }) {
  const { t } = useTranslation(APP)
  const name = text(row.name, language)
  const map = text(row.treeName, language)
  const node = text(row.nodeName, language)
  const issuer = issuerShown(row.issuerName, language) ?? ''
  return (
    <article className="-mx-4 -mt-4 flex flex-1 flex-col" aria-labelledby="certificate-detail-title"
      data-testid="certificate-detail">
      <header className="from-qb-reward/15 to-background flex flex-col items-center gap-2 bg-gradient-to-b px-4 pt-7 pb-3.5
        text-center">
        <span className="bg-qb-reward/15 border-qb-reward text-qb-reward-foreground flex size-[88px] items-center
          justify-center rounded-full border-[3px] shadow-lg" aria-hidden>
          <CertificateIcon className="size-11" />
        </span>
        <h1 id="certificate-detail-title" className="mt-1 text-[24px] font-extrabold" data-testid="certificate-detail-name">
          {name}</h1>
        <span className="text-muted-foreground text-[14px]" data-testid="certificate-detail-when">
          {t('certificates.detail.gotOn', { date: monthDay(row.heldAt, language) })}</span>
      </header>
      {issuer && <IssuerRow row={row} issuer={issuer} />}
      {row.source === SOURCE_RECORD ? (
        // An achievement on the answers (BadgePublic's wording): no map lit, so the row leads nowhere.
        <div data-testid="certificate-detail-how" className="border-border mx-4 flex flex-col gap-[3px] border-b py-3">
          <span className="text-muted-foreground text-[13px] font-bold">{t('certificates.detail.how')}</span>
          <span className="text-[15px] font-bold" data-testid="certificate-detail-rule">
            {row.recordRule ? recordRuleText(row.recordRule, issuer, t) : ''}</span>
        </div>
      ) : (
        <FrameLink to={mapPath(row.treeId)} data-testid="certificate-detail-how"
          className="text-foreground border-border mx-4 flex items-center gap-3 border-b py-3 no-underline">
          <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="text-muted-foreground text-[13px] font-bold">{t('certificates.detail.how')}</span>
            <span className="text-[15px] font-bold">{t('certificates.gotten.lit', { map, node })}</span>
            {row.publicationName && (
              <span className="text-muted-foreground text-[13px]">
                {t('certificates.detail.passToLight', { quiz: row.publicationName })}</span>
            )}
          </span>
          <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
        </FrameLink>
      )}
      <h2 className="text-muted-foreground px-4 pt-[18px] pb-1 text-[13px] font-bold">
        {t('certificates.detail.certificate')}</h2>
      <PdfRow certificate={certificate} language={language} />
      <CheckLink certificate={certificate} />
      <p className="text-muted-foreground mt-auto px-4 pt-8 pb-2 text-[12px] leading-relaxed"
        data-testid="certificate-detail-footer">
        {t('certificates.detail.footer', { number: certificate.verifyKey })}</p>
    </article>
  )
}

/** "<issuer> · 颁发这个成就": to the issuer's page once published (until then the row leads nowhere). */
function IssuerRow({ row, issuer }: { row: HeldAchievement; issuer: string }) {
  const { t } = useTranslation(APP)
  const body = (
    <>
      {/* v277 ⑲c ㊸c: the issuer's round picture (else its initial), the official Sponsor's as any other's. */}
      <SponsorPicture avatar={row.issuerAvatar} name={issuer} className="text-[16px] font-semibold" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold">{issuer}</span>
        <span className="text-muted-foreground text-[13px]">{t('certificates.detail.issuer')}</span>
      </span>
    </>
  )
  const classes = 'text-foreground border-border mx-4 flex items-center gap-3 border-y py-3 no-underline'
  return row.issuerHandle ? (
    <FrameLink to={sitePath(row.issuerHandle, 'system')} className={classes} data-testid="certificate-detail-issuer">
      {body}
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </FrameLink>
  ) : (
    <div className={classes} data-testid="certificate-detail-issuer">{body}</div>
  )
}

/** "下载证书（PDF）": the PDF as issued; a node's is issued by the first download. */
function PdfRow({ certificate, language }: { certificate: Certificate; language: string }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const download = useMutation({
    mutationFn: () => downloadCertificate(TAKER_CERTIFICATES, certificate, language),
    onSuccess: (issued) => {
      if (issued) void queryClient.invalidateQueries({ queryKey: CERTIFICATIONS_QUERY })
    },
    onError: (error) => notify.error(`${t('certificates.detail.pdfFailed')} ${problemText(error)}`),
  })
  if (!canDownload(certificate)) return null
  return (
    <button type="button" disabled={download.isPending} onClick={() => download.mutate()}
      data-testid="certificate-download"
      className="text-foreground border-border mx-4 flex items-center gap-3 border-b bg-transparent py-3 text-left
        disabled:opacity-60">
      <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-[10px]"
        aria-hidden><FileDown className="size-[22px]" /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold">{t('certificates.detail.pdf')}</span>
        <span className="text-muted-foreground text-[13px]">{t('certificates.detail.pdfHint')}</span>
      </span>
    </button>
  )
}

/** "核实链接": the switch (on: whoever has the link can check it; off: the link and the PDF's QR say it is off). */
function CheckLink({ certificate }: { certificate: Certificate }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const [shown, setShown] = useState<boolean | null>(null)
  const on = shown ?? certificate.shared
  const save = useMutation({
    mutationFn: (shared: boolean) => setShared(TAKER_CERTIFICATES, certificate.certificateId, shared),
    onMutate: (shared) => setShown(shared),
    onSuccess: (output) => {
      queryClient.setQueryData<Certificate[]>(CERTIFICATIONS_QUERY, (before) => before?.map((item) =>
        item.certificateId === output.certificateId ? { ...item, shared: output.shared } : item))
      setShown(null)
    },
    onError: (error) => {
      setShown(null)
      notify.error(problemText(error))
    },
  })
  const url = appUrl(verifyPath(certificate.verifyKey))
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('certificates.copied'))
    } catch {
      notify.error(t('certificates.copyFailed'))
    }
  }
  const share = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    await copyLink()
  }
  return (
    <section className="flex flex-col" data-testid="certificate-link">
      <div className="mx-4 flex items-center gap-3 pt-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id="certificate-link-title" className="text-[15px] font-bold">{t('certificates.detail.link')}</span>
          <span className="text-muted-foreground text-[13px] leading-normal" data-testid="certificate-link-hint">
            {t(on ? 'certificates.detail.linkOn' : 'certificates.detail.linkOff')}</span>
        </span>
        <Switch checked={on} disabled={save.isPending || certificate.revokedAt != null}
          onCheckedChange={(checked) => save.mutate(checked)} aria-labelledby="certificate-link-title" className={ROW_SWITCH}
          data-testid="certificate-share" />
      </div>
      {on && (
        <div className="bg-muted mx-4 mt-2.5 flex items-center gap-2 rounded-[12px] px-3 py-2.5" data-testid="certificate-link-box">
          <span className="min-w-0 flex-1 truncate text-[14px] select-all" data-testid="certificate-link-url">
            {shownAddress(url)}</span>
          <Button variant="outline" size="sm" className={LINK_PILL}
            data-testid="certificate-copy" onClick={() => void copyLink()}>{t('certificates.detail.copy')}</Button>
          <Button variant="outline" size="sm" className={LINK_PILL}
            data-testid="certificate-share-link" onClick={() => void share()}>{t('certificates.detail.share')}</Button>
        </div>
      )}
    </section>
  )
}
