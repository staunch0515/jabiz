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
    <section aria-labelledby="s37-certificates-title" className="flex flex-col gap-2.5" data-testid="s37-certificates">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="s37-certificates-title" className="font-desk-serif text-[22px] leading-7 font-bold">
          {t('s36.certificates')}
        </h2>
        <p className="text-muted-foreground text-sm" data-testid="s37-certificates-hint">{t('s36.certificatesHint')}</p>
      </div>
      {certificates.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="s37-certificates-loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="bg-card flex flex-col gap-2 rounded-xl border px-[18px] py-4">
              <Skeleton className="h-[15px] w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      ) : certificates.isError ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-[18px] py-3.5"
          data-testid="s37-certificates-error">
          <span className="text-muted-foreground flex-1">{t('s36.failed')}</span>
          <Button variant="outline" onClick={() => void certificates.refetch()}>{t('s36.retry')}</Button>
        </div>
      ) : certificates.data.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-[18px] py-4" data-testid="certificates-none">
          {t('s36.certificatesNone')}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
    onSuccess: () => refresh(),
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
    <li className="bg-qb-reward/10 border-qb-reward/40 flex min-w-0 flex-col gap-2 rounded-xl border px-4 py-3.5"
      data-testid="certificate-item" data-certificate={c.certificateId} data-revoked={revoked}>
      <p className="flex min-w-0 items-start gap-2 text-[15px] leading-5 font-bold">
        <span aria-hidden className="text-qb-reward-foreground">★</span>
        <span className="min-w-0 break-words" data-testid="certificate-name">{certificateTitle(c, language, tQb)}</span>
      </p>
      <p className="text-muted-foreground text-sm" data-testid="certificate-from">
        {nodeName(c, language)
          ? t('s36.fromNode', { issuer: c.issuerName ?? brandName(language), node: nodeName(c, language) })
          : t('s36.from', { issuer: c.issuerName ?? brandName(language), date: monthDay(c.litAt, language) })}
      </p>
      <p className="text-sm" data-testid="certificate-share-state">
        {revoked
          ? <Badge variant="destructive" data-testid="certificate-revoked">{t('s36.revoked')}</Badge>
          : c.shared ? t('s36.sharing') : t('s36.notSharing')}
      </p>
      <div className="flex flex-wrap gap-2">
        {canDownload(c) && (
          <Button size="sm" className="rounded-full bg-foreground text-background hover:bg-foreground/90" disabled={download.isPending}
            onClick={() => download.mutate()} data-testid="certificate-download">{t('s36.download')}</Button>
        )}
        {!revoked && (
          <Button className="rounded-full" size="sm" variant="outline" disabled={share.isPending} onClick={() => share.mutate(!c.shared)}
            data-testid="certificate-share" data-shared={c.shared}>
            {c.shared ? t('s36.stopShare') : t('s36.share')}
          </Button>
        )}
        {!revoked && c.shared && (
          <Button className="rounded-full" size="sm" variant="ghost" onClick={() => void copy()} data-testid="certificate-copy">
            {t('s36.copyLink')}
          </Button>
        )}
      </div>
      {showLink && <p className="text-xs break-all" data-testid="certificate-link">{link}</p>}
    </li>
  )
}
