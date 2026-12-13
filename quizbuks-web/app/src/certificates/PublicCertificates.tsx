import { issuerShown } from '../qb/sponsorShown'
import { useOptionalAuth } from '@jabiz/client'
import { Button, cn, EnvironmentBadge, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, Check, ChevronRight, Clock, ShieldCheck, X } from 'lucide-react'
import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'
import { BrandMark } from '../qb/Illustrations'
import { formatDay, pickText, type I18nText } from '../qb/legal'
import { Bone, Loading } from '../frame/Placeholder'
import { initialBackground } from '../avatar/colour'
import { CertificateIcon } from '../frame/icons'
import { FileImage } from '../qb/FileImage'
import { CoverPlaceholder } from '../qb/Illustrations'
import { sitePath } from '../share/site/paths'
import '../share/site/messages'
import {
  nameOf,
  readEarnedHow,
  readTakerPage,
  readTakerProfile,
  readTakerSkills,
  readVerifiedCertificate,
  stateOf,
  verifyPath,
  type CertificateState,
  type EarnedHow,
  type PublicCertificate,
  type TakerSkill,
  type VerifiedCertificate,
} from './api'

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

/** The path of a taker's public certification page. */
export function takerPagePath(handle: string): string {
  return `/u/${encodeURIComponent(handle)}`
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

interface StateIconProps { className?: string; strokeWidth?: number }

/** ㊻c's mark: a chain link across its diagonal, struck through (the board's own drawing, not lucide's Link2Off). */
function LinkOff({ className, strokeWidth = 2 }: StateIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round"
      strokeLinejoin="round" className={className} data-testid="verify-link-off">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M4 4l16 16" />
    </svg>
  )
}

/** The pill of a certificate's state (㊻: 有效 green, 已撤销 red, 已过期 and 链接已关闭 grey). */
const STATE_LOOK: Record<CertificateState, { icon: ComponentType<StateIconProps>; tone: string }> = {
  VALID: { icon: Check, tone: 'bg-primary/10 text-primary' },
  REVOKED: { icon: X, tone: 'bg-destructive/10 text-destructive' },
  EXPIRED: { icon: Clock, tone: 'bg-muted text-muted-foreground' },
  DISABLED: { icon: LinkOff, tone: 'bg-muted text-muted-foreground' },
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
      {/* The 32-character number on one line at a phone's 390 (㊻b; at 13px its last character wrapped alone); a
          narrower screen still breaks it rather than overflowing. */}
      <dd className={mono ? 'font-mono text-[12px] tracking-[-0.01em] break-all' : undefined} data-testid={testId}>
        {children}
      </dd>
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
          <h1 className="mt-7 text-[26px] leading-[normal] font-extrabold">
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
  // T1 ⑮d (BadgePublic, BadgePublicIn): a valid achievement's page; Q77's certifications and the other states stay ㊻'s.
  if (state === 'VALID' && (c.source === 'NODE' || c.source === 'RECORD')) {
    return <BadgePage verifyKey={verifyKey} certificate={c} />
  }
  const { icon: Icon, tone } = STATE_LOOK[state]
  const day = (value: string | null) => formatDay(value, language)
  return (
    <VerifyFrame>
      <article className="flex flex-1 flex-col" aria-labelledby="verify-title" data-testid="verify-page" data-state={state}>
        {/* ㊻: the title and the name at the font's own line height, as the boards draw them (no line-height set). */}
        <h1 id="verify-title" className="mt-7 text-[26px] leading-[normal] font-extrabold">{t('certificates.verify.title')}</h1>
        <div className="mt-6 flex items-center gap-3">
          <span aria-hidden className={cn('flex size-[52px] shrink-0 items-center justify-center rounded-full', tone)}>
            <Icon className="size-7" strokeWidth={2.4} />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-[20px] leading-[normal] font-extrabold" data-testid="verify-certification">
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
              {c.issuerName && <Detail label={t('certificates.verify.issuer')} testId="verify-issuer">{issuerShown(c.issuerName, language)}</Detail>}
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

const TEXT = (value: I18nText | null, language: string) => (value ? pickText(value, language).text : '')

/**
 * T1 ⑮d (boards BadgePublic, signed out, and BadgePublicIn, signed in): one achievement of somebody's, at its check
 * link: the gold badge and its name, the holder's name and day, who issues it, how it is earned (a node of a map and
 * the quiz lighting it, or the record rule), the record line, and at the bottom the way to earn it too. Nothing of the
 * holder beyond the certificate's own: the lit nodes and the holder's skills wait for the requester's decision on
 * public profiles (T1 PR C, point 1). No row with ←: back is the gesture.
 */
function BadgePage({ verifyKey, certificate: c }: { verifyKey: string; certificate: VerifiedCertificate }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const signedIn = !!useOptionalAuth()?.signedIn
  const how = useQuery({ queryKey: ['qb', 'verify-earned', verifyKey, language],
    queryFn: () => readEarnedHow(verifyKey, language) })
  const earned: EarnedHow | null = how.data ?? null
  const name = nameOf(c, tQb)
  const holder = c.holderName ?? ''
  const issuer = issuerShown(c.issuerName, language) ?? ''
  const node = TEXT(earned?.nodeName ?? null, language)
  const map = TEXT(earned?.treeName ?? null, language)
  const quiz = earned?.publicationName ?? null
  const rule = earned?.recordRule ?? null
  const ruleItems = rule ? (['finished', 'passed', 'perfect', 'averagePercent', 'kudos'] as const)
    .filter((item) => rule[item] != null).map((item) => t(`site.system.rule.${item}`, { n: rule[item], count: Number(rule[item]) }))
    .join(t('site.system.and')) : ''
  return (
    <main className="bg-background mx-auto flex min-h-dvh w-full max-w-md flex-col pb-28" data-testid="badge-page"
      data-signed-in={signedIn}>
      <EnvironmentBadge />
      <header className="from-qb-reward/15 to-background flex flex-col items-center gap-2.5 bg-gradient-to-b px-4 pt-9
        pb-[18px] text-center">
        <span className="bg-qb-reward/15 border-qb-reward text-qb-reward-foreground flex size-[104px] items-center
          justify-center rounded-full border-[3px] shadow-lg" aria-hidden data-testid="badge-medal">
          <CertificateIcon className="size-[52px]" />
        </span>
        <h1 className="mt-1 text-[24px] font-extrabold" data-testid="badge-name">{name}</h1>
        {/* The name as issued on the certificate, with its initial only: never the holder's photo or current name. */}
        <div className="flex items-center gap-2" data-testid="badge-holder-line">
          <span aria-hidden data-testid="badge-holder-initial" className={cn(initialBackground(holder), 'text-qb-avatar-foreground flex size-[22px]',
            'items-center justify-center rounded-full text-[11px] font-bold')}>{Array.from(holder)[0] ?? ''}</span>
          <span className="text-muted-foreground text-[14px]" data-testid="badge-holder">
            {t('certificates.badge.gotOn', { name: holder, date: formatDay(c.heldFrom, language) })}</span>
        </div>
      </header>
      {issuer && <BadgeIssuer issuer={issuer} logo={earned?.issuerLogo ?? null} handle={earned?.issuerHandle ?? null} />}
      {(node || ruleItems) && (
        <section className="flex flex-col gap-1.5 px-4 pt-4" data-testid="badge-how">
          <h2 className="text-[15px] font-extrabold">{t('certificates.detail.how')}</h2>
          {node ? (
            <>
              <span className="text-[15px] leading-[1.6]" data-testid="badge-how-node">
                {t('certificates.gotten.lit', { map, node })}</span>
              {quiz && (
                <span className="text-muted-foreground text-[13px] leading-normal" data-testid="badge-how-quiz">
                  {t('certificates.badge.nodePass', { node, quiz })}</span>
              )}
            </>
          ) : (
            <span className="text-[15px] leading-[1.6]" data-testid="badge-how-rule">
              {t('site.system.how.rule', { company: issuer, items: ruleItems })}</span>
          )}
        </section>
      )}
      <section className="bg-muted mx-4 mt-5 flex items-center gap-3 rounded-[12px] px-3.5 py-3" data-testid="badge-record">
        <ShieldCheck aria-hidden className="text-primary size-[22px] shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[14px] font-bold">{t('certificates.badge.recorded')}</span>
          <span className="text-muted-foreground text-[13px]">{t('certificates.badge.proof')}</span>
        </span>
      </section>
      {signedIn
        ? earned?.publicationId && <ChallengeBar earned={earned} />
        : <JoinBar quiz={quiz} next={earned?.publicationId ? `/p/${encodeURIComponent(earned.publicationId)}`
          : verifyPath(verifyKey)} />}
    </main>
  )
}

/** "<issuer> · 颁发这个成就": to the issuer's page when it has a published one. */
function BadgeIssuer({ issuer, logo, handle }: { issuer: string; logo: string | null; handle: string | null }) {
  const { t } = useTranslation(APP)
  const body = (
    <>
      <span aria-hidden className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center
        overflow-hidden rounded-full text-[16px] font-semibold">
        {logo ? <FileImage fileId={logo} variant="w256" alt="" publicFile className="size-full object-cover"
          fallback={Array.from(issuer)[0]} />
          : Array.from(issuer)[0]}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold">{issuer}</span>
        <span className="text-muted-foreground text-[13px]">{t('certificates.detail.issuer')}</span>
      </span>
    </>
  )
  const classes = 'text-foreground border-border mx-4 flex items-center gap-3 border-y py-3 no-underline'
  return handle ? (
    <Link to={sitePath(handle, 'system')} className={classes} data-testid="badge-issuer">
      {body}
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  ) : <div className={classes} data-testid="badge-issuer">{body}</div>
}

const BAR = 'bg-background border-border fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-md items-center gap-3 border-t px-4 pt-3 pb-[calc(22px+env(safe-area-inset-bottom))]'
const BAR_BUTTON = 'bg-foreground text-background hover:bg-foreground/90 h-[42px] shrink-0 rounded-full px-[18px] text-[15px] font-bold'

/** Signed out: the brand, "你也能得到这个成就", the quiz to pass, and signing in to answer it. */
function JoinBar({ quiz, next }: { quiz: string | null; next: string }) {
  const { t } = useTranslation(APP)
  return (
    <div className={BAR} data-testid="badge-join">
      <BrandMark className="size-10 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-bold">{t('certificates.badge.youToo')}</span>
        {quiz && <span className="text-muted-foreground truncate text-[13px]">{t('certificates.badge.passIt', { quiz })}</span>}
      </span>
      <Button asChild className={BAR_BUTTON}>
        <Link to={`/login?next=${encodeURIComponent(next)}`} data-testid="badge-join-button">
          {t('certificates.badge.challenge')}</Link>
      </Button>
    </div>
  )
}

/** ⑮b (v265), signed out: the brand, what the app is for, and "我也来挑战" to signing in and back here. */
function TakerJoinBar({ next }: { next: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  return (
    <div className={BAR} data-testid="taker-join" data-slot="join-bar">
      <BrandMark className="size-10 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-bold">{tQb('brand')}</span>
        <span className="text-muted-foreground truncate text-[13px]">{t('public.joinLine')}</span>
      </span>
      <Button asChild className={BAR_BUTTON}>
        <Link to={`/login?next=${encodeURIComponent(next)}`} data-testid="taker-join-button">
          {t('certificates.badge.challenge')}</Link>
      </Button>
    </div>
  )
}

/** Signed in: the quiz lighting it, its cover, and "挑战" to its page. */
function ChallengeBar({ earned }: { earned: EarnedHow }) {
  const { t } = useTranslation(APP)
  const id = earned.publicationId!
  return (
    <div className={BAR} data-testid="badge-challenge">
      <span className="bg-muted relative h-10 w-14 shrink-0 overflow-hidden rounded-[8px]" aria-hidden>
        {earned.cover ? <FileImage fileId={earned.cover} variant="w256" alt="" publicFile
          className="absolute inset-0 size-full object-cover" />
          : <CoverPlaceholder seed={id} className="absolute inset-0 size-full" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-bold" data-testid="badge-challenge-quiz">{earned.publicationName}</span>
        <span className="text-muted-foreground text-[13px]">{t('certificates.badge.passToGet')}</span>
      </span>
      <Button asChild className={BAR_BUTTON}>
        <Link to={`/p/${encodeURIComponent(id)}`} data-testid="badge-challenge-button">{t('certificates.badge.go')}</Link>
      </Button>
    </div>
  )
}

/**
 * A taker's public certification page (Q77, D-Q77-5): the certificates they issued that are valid now, each leading
 * to its verify page. Off or unknown, the same "not available".
 */
export function TakerPage({ handle, signedIn = false }: { handle: string; signedIn?: boolean }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  useNoIndex()
  // D-Q77-5b (board ⑮b): the head decides whether the page exists (off or unknown: none); the skills and the
  // achievements (the shared certificates, as before) are blocks of it.
  const head = useQuery({ queryKey: ['qb', 'taker-page', handle, 'head'], queryFn: () => readTakerProfile(handle) })
  const skills = useQuery({ queryKey: ['qb', 'taker-page', handle, 'skills'], queryFn: () => readTakerSkills(handle),
    enabled: !!head.data })
  const badges = useQuery({ queryKey: ['qb', 'taker-page', handle], queryFn: () => readTakerPage(handle),
    enabled: !!head.data })
  if (head.isPending || (head.data && (skills.isPending || badges.isPending))) return <TakerPagePlaceholder />
  if (head.isError || skills.isError || badges.isError) return <PageState kind="error" description={tQb('failed')} />
  if (!head.data) {
    return <PageState kind="notFound" titleAs="h1" title={t('certificates.takerPage.notFound')}
      description={t('certificates.takerPage.notFoundHint')} action={<HomeLink />} />
  }
  const profile = head.data
  const trees = skills.data ?? []
  const held = badges.data ?? []
  const lit = trees.reduce((sum, tree) => sum + tree.litNodes, 0)
  const joined = joinedMonth(profile.joinedAt, language)
  return (
    <article className="flex flex-col" aria-labelledby="taker-page-title" data-testid="taker-page">
      {/* ⑮b: a band of 120 px across the page, the initial 88 px over its foot (no photo, D-Q77-5b). */}
      <div aria-hidden className="from-primary/25 to-primary/5 -mx-4 -mt-4 h-[120px] bg-gradient-to-br" />
      {/* The colour from the page's name: the public page has no user id, and the name is as stable. */}
      <span aria-hidden data-testid="taker-page-initial"
        className={cn(initialBackground(profile.handle), 'text-qb-avatar-foreground border-background relative -mt-11 flex size-[88px] items-center justify-center rounded-full border-4 text-[34px] font-bold')}>
        {initialOf(profile.displayName)}
      </span>
      <div className="mt-2.5 flex flex-col gap-1">
        <h1 id="taker-page-title" className="text-2xl font-extrabold" data-testid="taker-page-name">{profile.displayName}</h1>
        {joined && <span className="text-muted-foreground text-sm" data-testid="taker-page-joined">
          {t('certificates.takerPage.joined', { month: joined })}</span>}
      </div>
      {/* Three numbers that are not links (v232); none when all are 0 (⑦c rule 4: another's page leaves out what is empty). */}
      {(profile.passed > 0 || lit > 0 || held.length > 0) && (
        <dl className="border-muted mt-3.5 grid grid-cols-3 rounded-[16px] border" data-testid="taker-page-numbers">
          {[
            ['passed', profile.passed, t('certificates.takerPage.passed')],
            ['lit', lit, t('certificates.takerPage.lit')],
            ['achievements', held.length, t('certificates.takerPage.achievements')],
          ].map(([key, value, label], i) => (
            <div key={key} className={cn('flex flex-col-reverse items-center gap-0.5 px-1 py-3', i > 0 && 'border-muted border-l')}
              data-testid={`taker-page-number-${key}`}>
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="text-xl font-extrabold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {trees.length > 0 && <TakerSkills trees={trees} lit={lit} />}
      {held.length > 0 && <TakerAchievements held={held} />}
      {/* ⑮b2 (v265): no loose "go to the app" link; signed out, the bar of ⑮b, "我也来挑战" to signing in. */}
      {!signedIn && <TakerJoinBar next={takerPagePath(handle)} />}
    </article>
  )
}

/** The first letter of a name, as the avatars without a picture show it. */
function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?'
}

/** "2026年6月", "June 2026": the month the profile was made in. */
function joinedMonth(time: string, language: string): string | null {
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(language, { year: 'numeric', month: 'long' }).format(date)
}

/** How many skills and achievements show before "还有 N 个…" (⑮b: three rows, two lines of four). */
const SKILLS_SHOWN = 3
const ACHIEVEMENTS_SHOWN = 8

/** The button under a block that shows the rest in place (⑮b: an outline pill across the column, 44 px). */
function MoreButton({ label, onClick, testId }: { label: string; onClick: () => void; testId: string }) {
  return (
    <Button type="button" variant="outline" onClick={onClick} data-testid={testId}
      className="border-input h-11 w-full rounded-full bg-transparent text-[15px] font-bold">{label}</Button>
  )
}

/** ⑮b's skills: each graph with a node lit, a ring of how much, "茶山 18/32" and who drew it; the most lit first. */
function TakerSkills({ trees, lit }: { trees: readonly TakerSkill[]; lit: number }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [all, setAll] = useState(false)
  const shown = all ? trees : trees.slice(0, SKILLS_SHOWN)
  return (
    <section aria-labelledby="taker-page-skills" className="flex flex-col gap-2.5 pt-6" data-testid="taker-page-skills">
      <div className="flex items-baseline gap-2">
        <h2 id="taker-page-skills" className="text-[17px] font-extrabold">{t('certificates.takerPage.skills')}</h2>
        <span className="text-muted-foreground text-[13px]">
          {t('certificates.takerPage.skillsLine', { lit, trees: trees.length })}</span>
      </div>
      <ul className="flex flex-col">
        {shown.map((tree) => {
          const share = tree.nodes > 0 ? Math.min(1, tree.litNodes / tree.nodes) : 0
          return (
            <li key={tree.treeId} className="flex items-center gap-3 py-1" data-testid={`taker-skill-${tree.treeId}`}>
              <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full"
                style={{ background: `conic-gradient(var(--primary) ${Math.round(share * 360)}deg, var(--muted) 0)` }}>
                <span className={cn('bg-background text-primary flex size-[34px] items-center justify-center rounded-full font-extrabold',
                  share >= 0.995 ? 'text-[10px] tracking-tight' : 'text-xs')}>
                  {Math.round(share * 100)}%</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-base font-bold">
                  {t('certificates.takerPage.skill', { name: tree.name ? pickText(tree.name, language).text : '',
                    lit: tree.litNodes, all: tree.nodes })}</span>
                <span className="text-muted-foreground truncate text-[13px]">
                  {tree.ownerKind === 'PLATFORM' ? tQb('brand') : issuerShown(tree.sponsorCompany ?? '', language)}</span>
              </span>
            </li>
          )
        })}
      </ul>
      {!all && trees.length > SKILLS_SHOWN && (
        <MoreButton label={t('certificates.takerPage.moreSkills', { count: trees.length - SKILLS_SHOWN })}
          onClick={() => setAll(true)} testId="taker-page-more-skills" />
      )}
    </section>
  )
}

/** ⑮b's achievements: four a line, all gold (v234), each to its verify page; the newest first. */
function TakerAchievements({ held }: { held: readonly PublicCertificate[] }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [all, setAll] = useState(false)
  const shown = all ? held : held.slice(0, ACHIEVEMENTS_SHOWN)
  return (
    <section aria-labelledby="taker-page-achievements" className="flex flex-col gap-3 pt-6"
      data-testid="taker-page-achievements">
      <div className="flex items-baseline gap-2">
        <h2 id="taker-page-achievements" className="text-[17px] font-extrabold">
          {t('certificates.takerPage.achievements')}</h2>
        <span className="text-muted-foreground text-[13px]">
          {t('certificates.takerPage.achievementsCount', { count: held.length })}</span>
      </div>
      <ul className="grid grid-cols-4 gap-2">
        {shown.map((c) => (
          <li key={c.verifyKey}>
            <Link to={verifyPath(c.verifyKey)} data-testid={`taker-page-${c.certification ?? c.verifyKey}`}
              className="flex flex-col items-center gap-1.5 text-center">
              <span aria-hidden className="bg-qb-reward/15 border-qb-reward text-qb-reward-foreground flex size-16 items-center justify-center rounded-full border-2">
                <Award className="size-[30px]" strokeWidth={1.8} />
              </span>
              <span className="line-clamp-2 text-[13px] leading-[1.3] font-semibold">{nameOf(c, tQb)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!all && held.length > ACHIEVEMENTS_SHOWN && (
        <MoreButton label={t('certificates.takerPage.moreAchievements', { count: held.length - ACHIEVEMENTS_SHOWN })}
          onClick={() => setAll(true)} testId="taker-page-more-achievements" />
      )}
    </section>
  )
}

/** While the page loads (⑦d): grey shapes where the band, the initial, the name and the numbers will be. */
function TakerPagePlaceholder() {
  return (
    <Loading className="flex flex-col" data-testid="taker-page-loading">
      <div className="bg-muted -mx-4 -mt-4 h-[120px]" />
      <Bone.Circle className="border-background -mt-11 size-[88px] border-4" />
      <Bone.Bar title width={45} className="mt-3" />
      <Bone.Bar width={30} className="mt-2" />
      <Bone.Bar className="mt-4 h-[72px] rounded-2xl" />
    </Loading>
  )
}
