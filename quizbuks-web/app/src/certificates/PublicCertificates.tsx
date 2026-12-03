import { formatDate } from '@jabiz/client'
import { Button, cn, EnvironmentBadge, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, Check, Clock, Link2Off, X, type LucideIcon } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { SOURCE_NODE } from '../qb/certificates'
import { Link } from '../qb/router'
import { BrandMark } from '../qb/Illustrations'
import { formatDay } from '../qb/legal'
import { Bone, Loading } from '../frame/Placeholder'
import { nameOf, readTakerPage, readVerifiedCertificate, stateOf, verifyPath, type CertificateState } from './api'

const VERIFY_PAGE = /^\/verify\/([^/]+)$/
const TAKER_PAGE = /^\/u\/([^/]+)$/

function decoded(match: RegExpExecArray | null): string | null {
  if (!match) return null
  try {
    return decodeURIComponent(match[1]).toLowerCase()
  } catch {
    return null
  }
}

/** The key of a verify page's path (`/verify/<key>`), lowercase, or null for any other path. */
export function verifyKeyOf(path: string): string | null {
  return decoded(VERIFY_PAGE.exec(path))
}

/** The name of a public certification page's path (`/u/<name>`), lowercase, or null for any other path. */
export function takerHandleOf(path: string): string | null {
  return decoded(TAKER_PAGE.exec(path))
}

/**
 * Asks search engines not to index the page while it is shown (D-Q77-5: a name made public is not to be found by
 * searching it).
 */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])
}

function HomeLink() {
  const { t } = useTranslation(APP)
  return <Link to="/" className="text-primary text-sm underline" data-testid="certificates-home">{t('certificates.home')}</Link>
}

/** The pill of a certificate's state (㊻: 有效 green, 已撤销 red, 已过期 and 链接已关闭 grey). */
const STATE_LOOK: Record<CertificateState, { icon: LucideIcon; tone: string }> = {
  VALID: { icon: Check, tone: 'bg-primary/10 text-primary' },
  REVOKED: { icon: X, tone: 'bg-destructive/10 text-destructive' },
  EXPIRED: { icon: Clock, tone: 'bg-muted text-muted-foreground' },
  DISABLED: { icon: Link2Off, tone: 'bg-muted text-muted-foreground' },
}

/**
 * The verify page's own frame (㊻): the brand's mark and name at the top, nothing else around the page (no bar, no
 * links under it; back is the system's gesture, signed in or not).
 */
function VerifyFrame({ children }: { children: ReactNode }) {
  const { t: tQb } = useTranslation(QB)
  return (
    <main className="bg-background mx-auto flex min-h-dvh w-full max-w-md flex-col px-6" data-testid="verify-frame">
      <EnvironmentBadge />
      <div className="mt-12 flex items-center gap-2.5" data-testid="verify-brand">
        <BrandMark className="size-10 shrink-0" />
        <span className="text-lg font-extrabold">{tQb('brand')}</span>
      </div>
      {children}
    </main>
  )
}

/** A row of the certificate's details. */
function Detail({ label, testId, mono = false, children }: { label: string; testId: string; mono?: boolean;
  children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? 'font-mono text-[13px] break-all' : undefined} data-testid={testId}>{children}</dd>
    </>
  )
}

/**
 * A certificate's verify page (Q77, D-Q77-4; F-S5b; boards ㊻ ㊻b ㊻c ㊻d, Q122c), for anybody with its key: what it is,
 * its state, its issuer, the name on it, the day it was lit (a node's) or its validity (Q77's, valid or expired), the
 * day it was revoked, its number. One its holder turned the link off says only that. Nothing else of the holder; an
 * unknown key (or an erased account's certificate) finds nothing. The page is cached for up to a minute, so a
 * revocation or a switched-off link can show that late.
 */
export function VerifyPage({ verifyKey }: { verifyKey: string }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  useNoIndex()
  const certificate = useQuery({ queryKey: ['qb', 'verify', verifyKey], queryFn: () => readVerifiedCertificate(verifyKey) })
  if (certificate.isPending) {
    return (
      <VerifyFrame>
        <Loading className="mt-7 gap-4">
          <Bone.Bar title width={40} />
          <div className="flex items-center gap-3"><Bone.Circle className="size-[52px]" /><Bone.Bar title width={50} /></div>
          <Bone.Bar width={80} /><Bone.Bar width={70} /><Bone.Bar width={75} />
        </Loading>
      </VerifyFrame>
    )
  }
  if (certificate.isError || !certificate.data) {
    const failed = certificate.isError
    return (
      <VerifyFrame>
        <section className="flex flex-col" data-testid={failed ? 'verify-error' : 'verify-not-found'}>
          <h1 className="mt-7 text-[26px] leading-tight font-extrabold">
            {failed ? t('certificates.verify.title') : t('certificates.verify.notFound')}
          </h1>
          <p className="mt-2.5 text-base leading-relaxed">
            {failed ? t('certificates.verify.failed') : t('certificates.verify.notFoundHint')}
          </p>
          {failed ? (
            <Button className="mt-7 h-12 rounded-full text-base font-bold" data-testid="verify-retry"
              onClick={() => void certificate.refetch()}>{tQb('retry')}</Button>
          ) : (
            <Button asChild className="bg-foreground text-background hover:bg-foreground/90 mt-7 h-12 rounded-full text-base font-bold">
              <Link to="/" data-testid="verify-home">{t('certificates.verify.home')}</Link>
            </Button>
          )}
        </section>
      </VerifyFrame>
    )
  }
  const c = certificate.data
  const state = stateOf(c)
  const { icon: Icon, tone } = STATE_LOOK[state]
  const day = (value: string | null) => formatDay(value, language)
  return (
    <VerifyFrame>
      <article className="flex flex-1 flex-col" aria-labelledby="verify-title" data-testid="verify-page" data-state={state}>
        <h1 id="verify-title" className="mt-7 text-[26px] leading-tight font-extrabold">{t('certificates.verify.title')}</h1>
        <div className="mt-6 flex items-center gap-3">
          <span aria-hidden className={cn('flex size-[52px] shrink-0 items-center justify-center rounded-full', tone)}>
            <Icon className="size-7" strokeWidth={2.4} />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-[20px] leading-tight font-extrabold" data-testid="verify-certification">
              {state === 'DISABLED' ? t('certificates.verify.disabledTitle') : nameOf(c, tQb)}
            </span>
            <span className={cn('inline-flex h-6 items-center self-start rounded-full px-2.5 text-[13px] font-bold', tone)}
              data-testid="verify-state">{t(`certificates.verify.states.${state}`)}</span>
          </span>
        </div>
        {state === 'DISABLED' ? (
          <p className="mt-2.5 text-base leading-relaxed" data-testid="verify-disabled">{t('certificates.verify.disabled')}</p>
        ) : (
          <>
            <dl className="mt-[18px] grid grid-cols-[84px_1fr] gap-x-3 gap-y-3 text-[15px]" data-testid="verify-details">
              {c.issuerName && <Detail label={t('certificates.verify.issuer')} testId="verify-issuer">{c.issuerName}</Detail>}
              <Detail label={t('certificates.verify.holder')} testId="verify-holder">{c.holderName}</Detail>
              {/* A node's certificate has no end: the day it was lit. Q77's has one: its validity (the main session,
                  2026-12-03), valid or expired. */}
              {c.validUntil == null ? (
                <Detail label={t('certificates.verify.lit')} testId="verify-lit">{day(c.heldFrom)}</Detail>
              ) : (
                <Detail label={t('certificates.verify.valid')} testId="verify-held">
                  {t('certificates.period', { from: day(c.heldFrom), until: day(c.validUntil) })}
                </Detail>
              )}
              {c.revokedAt && (
                <Detail label={t('certificates.verify.revokedAt')} testId="verify-revoked-at">{day(c.revokedAt)}</Detail>
              )}
              <Detail label={t('certificates.verify.number')} testId="verify-number" mono>{verifyKey}</Detail>
            </dl>
            <p className="text-muted-foreground mt-auto mb-6 pt-8 text-[13px] leading-relaxed" data-testid="verify-hint">
              {t('certificates.verify.hint')}
            </p>
          </>
        )}
      </article>
    </VerifyFrame>
  )
}

/**
 * A taker's public certification page (Q77, D-Q77-5): the certificates they issued that are valid now, each leading
 * to its verify page. Off or unknown, the same "not available".
 */
export function TakerPage({ handle }: { handle: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  useNoIndex()
  const page = useQuery({ queryKey: ['qb', 'taker-page', handle], queryFn: () => readTakerPage(handle) })
  if (page.isPending) return <PageState kind="loading" />
  if (page.isError) return <PageState kind="error" description={tQb('failed')} />
  if (page.data.length === 0) {
    return <PageState kind="notFound" titleAs="h1" title={t('certificates.takerPage.notFound')}
      description={t('certificates.takerPage.notFoundHint')} action={<HomeLink />} />
  }
  const name = page.data[0].holderName
  return (
    <article className="flex flex-col gap-4" aria-labelledby="taker-page-title" data-testid="taker-page">
      <div className="flex flex-col gap-1">
        <h1 id="taker-page-title" className="text-xl font-semibold" data-testid="taker-page-name">{name}</h1>
        <p className="text-muted-foreground text-sm">{t('certificates.takerPage.subtitle')}</p>
      </div>
      {/* Q113 X2 (2026-11-28): rows across the column between dividers, no box. */}
      <ul className="divide-border border-border -mx-4 flex flex-col divide-y border-y">
        {page.data.map((c) => (
          <li key={c.verifyKey}>
            <Link to={verifyPath(c.verifyKey)} data-testid={`taker-page-${c.certification ?? c.verifyKey}`}
              className="hover:bg-accent/60 flex items-start gap-2 px-4 py-3 text-[15px] leading-5">
              <span aria-hidden className="bg-qb-reward/15 text-qb-reward-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
                <Award className="size-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="font-bold">{nameOf(c, tQb)}</span>
                {c.issuerName && (
                  <span className="text-muted-foreground">{tQb('certification.issuedBy', { sponsor: c.issuerName })}</span>
                )}
                <span className="text-muted-foreground">
                  {c.validUntil
                    ? t('certificates.period', { from: formatDate(c.heldFrom), until: formatDate(c.validUntil) })
                    : t('certificates.takerPage.litOn', { date: formatDate(c.heldFrom) })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <HomeLink />
    </article>
  )
}
