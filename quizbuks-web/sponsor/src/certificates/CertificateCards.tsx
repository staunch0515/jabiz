import { issuerShown } from '../qb/sponsorShown'
import { i18n } from '@jabiz/client'
import { Badge, Button, notify, Skeleton } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import '../challenges/s36Messages'
import { SPONSOR } from '../messages'
import { BRAND } from '../qb/brand'
import {
  canDownload,
  certificateTitle,
  downloadCertificate,
  isRevoked,
  readCertificates,
  setShared,
  SPONSOR_CERTIFICATES,
  type Certificate,
} from '../qb/certificates'
import { pickText, type I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { certificateVerifyLink } from './paths'

/**
 * The name of the node a certificate came from, in the page's language: the Sponsor's list gives it (board S37's
 * "点亮「…」"); the shared type of `qb/` does not name it, as the App's list has none.
 */
function nodeName(c: Certificate, language: string): string {
  const names = (c as Certificate & { nodeNames?: I18nText | null }).nodeNames
  return names ? pickText(names, language).text.trim() : ''
}

export const CERTIFICATES_QUERY = ['qb', 'sponsor-certificates'] as const

/** "9月5日" / "September 5": a day of the year in the interface's language. */
export function monthDay(iso: string | null | undefined, language: string = i18n.language): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric' }).format(date)
}

function brandName(language: string): string {
  const base = language.slice(0, 2)
  return BRAND.names[base === 'zh' || base === 'ja' ? base : 'en']
}

/**
 * The card "成就与证书" of board S37 (Q119g): the Sponsor's certificates as yellow cards, three to a row on a wide
 * screen, each with its name, who issued it and when it was lit, whether its link is shared, the PDF (issued on the
 * first download, the stored one after) and the switch of its sharing (`QB_SPONSOR_CERTIFICATE_SHARE_SET`).
 */
export function CertificateCards() {
  const { t } = useTranslation(SPONSOR)
  const certificates = useQuery({ queryKey: CERTIFICATES_QUERY, queryFn: () => readCertificates(SPONSOR_CERTIFICATES) })
  return (
    // Board S36: the title and its hint inside the card, the certificates under them.
    <section aria-labelledby="s37-certificates-title" className="bg-card flex flex-col gap-0 rounded-2xl border pb-5"
      data-testid="s37-certificates">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 px-5 py-4">
        <h2 id="s37-certificates-title" className="flex-1 text-lg font-extrabold">
          {t('s36.certificates')}
        </h2>
        <p className="text-muted-foreground text-sm" data-testid="s37-certificates-hint">{t('s36.certificatesHint')}</p>
      </div>
      {certificates.isPending ? (
        <div className="grid gap-3 px-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="s37-certificates-loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="bg-card flex flex-col gap-2 rounded-xl border px-[18px] py-4">
              <Skeleton className="h-[15px] w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      ) : certificates.isError ? (
        <div role="status" className="mx-5 flex items-center gap-3.5 rounded-xl border px-[18px] py-3.5"
          data-testid="s37-certificates-error">
          <span className="text-muted-foreground flex-1">{t('s36.failed')}</span>
          <Button variant="outline" onClick={() => void certificates.refetch()}>{t('s36.retry')}</Button>
        </div>
      ) : certificates.data.length === 0 ? (
        <p className="text-muted-foreground px-5" data-testid="certificates-none">
          {t('s36.certificatesNone')}
        </p>
      ) : (
        <ul className="grid gap-3.5 px-5 sm:grid-cols-2 lg:grid-cols-3">
          {certificates.data.map((c) => <CertificateCard key={c.certificateId} c={c} />)}
        </ul>
      )}
    </section>
  )
}

function CertificateCard({ c }: { c: Certificate }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: CERTIFICATES_QUERY })
  const language = i18n.language
  const download = useMutation({
    mutationFn: () => downloadCertificate(SPONSOR_CERTIFICATES, c, language),
    onSuccess: (issued) => { if (issued) void refresh() },
    onError: (error) => notify.error(problemText(error)),
  })
  const share = useMutation({
    mutationFn: (shared: boolean) => setShared(SPONSOR_CERTIFICATES, c.certificateId, shared),
    // Q119v (board S36 draws 下载 PDF and 分享 / 停止分享 only): turning sharing on copies the link (shows it if the
    // clipboard refuses), in place of a separate 复制链接 button.
    onSuccess: async (_, shared) => {
      await refresh()
      if (shared) await copy()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const [showLink, setShowLink] = useState(false)
  const revoked = isRevoked(c)
  const link = certificateVerifyLink(c.verifyKey)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      notify.success(t('s36.copied'))
    } catch {
      notify.error(t('s36.copyFailed'))
      setShowLink(true)
    }
  }
  return (
    <li className="bg-qb-desk-medal border-qb-desk-medal-border flex min-w-0 flex-col gap-1.5 rounded-[14px] border p-4"
      data-testid="certificate-item" data-certificate={c.certificateId} data-revoked={revoked}>
      <p className="flex min-w-0 items-start gap-2 text-[15px] leading-5 font-bold">
        <span aria-hidden className="text-qb-desk-medal-foreground">★</span>
        <span className="min-w-0 break-words" data-testid="certificate-name">{certificateTitle(c, language, tQb)}</span>
      </p>
      <p className="text-qb-desk-medal-foreground text-[13px]" data-testid="certificate-from">
        {nodeName(c, language)
          ? t('s36.fromNode', { issuer: issuerShown(c.issuerName, language) ?? brandName(language), node: nodeName(c, language) })
          : t('s36.from', { issuer: issuerShown(c.issuerName, language) ?? brandName(language), date: monthDay(c.litAt, language) })}
      </p>
      <p className="text-qb-desk-medal-foreground text-[13px]" data-testid="certificate-share-state">
        {revoked
          ? <Badge variant="destructive" data-testid="certificate-revoked">{t('s36.revoked')}</Badge>
          : c.shared ? t('s36.sharing') : t('s36.notSharing')}
      </p>
      <div className="flex flex-wrap gap-2">
        {canDownload(c) && (
          <Button size="sm" variant="outline" className="h-[34px] rounded-full px-3.5 text-[13px]" disabled={download.isPending}
            onClick={() => download.mutate()} data-testid="certificate-download">{t('s36.download')}</Button>
        )}
        {!revoked && (
          <Button className="rounded-full" size="sm" variant="outline" disabled={share.isPending} onClick={() => share.mutate(!c.shared)}
            data-testid="certificate-share" data-shared={c.shared}>
            {c.shared ? t('s36.stopShare') : t('s36.share')}
          </Button>
        )}
      </div>
      {showLink && <p className="text-xs break-all" data-testid="certificate-link">{link}</p>}
    </li>
  )
}
