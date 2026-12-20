import { keepResetAddress, listIdentities, listPasskeys, listSessions, useAuth } from '@jabiz/client'
import { Button, cn, oidcProviderName, useEntryPasskeys, useOidcProviders } from '@jabiz/ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadMore } from '../../frame/LoadMore'
import { OUTLINE_PILL } from '../../share/site/style'
import { TitleLead } from '../../frame/PageLead'
import { Bone, Loading } from '../../frame/Placeholder'
import { APP } from '../../messages'
import { readMySignIns, type SignInRow } from '../../qb/api'
import { joinList } from '../../qb/lists'
import { QB } from '../../qb/messages'
import { Link } from '../../qb/router'
import { securityPath } from '../accountPaths'
import './messages'
import { outcomeTone, readMfaStatus, sessionDevice, signInDevice, signInWhat, whenShort } from './security'
import { LinkRow } from './SettingsRow'

/** The query of the latest sign-ins, by how many. */
export const SIGN_INS_QUERY = ['qb', 'sign-ins'] as const

/** The page that mails the link to set (or reset) the password (㉞e); open to a signed-in taker too. */
export const PASSWORD_RESET = '/password-reset'

const DOT = { done: 'bg-primary', waiting: 'bg-warning', refused: 'bg-destructive' } as const

/** One sign-in: the dot by its outcome, what it was, and when and on what (㉙). */
export function SignInLine({ row }: { row: SignInRow }) {
  const { t, i18n } = useTranslation(APP)
  const tone = outcomeTone(row.outcome)
  return (
    <li className="-mx-4 flex items-center gap-3 px-4 py-2.5" data-testid="sign-in" data-outcome={tone}>
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', DOT[tone])} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-[15px]" data-testid="sign-in-what">{signInWhat(t, row.outcome, row.factor)}</span>
        <span className="text-muted-foreground text-[13px]" data-testid="sign-in-where">
          {whenShort(t, row.attemptTime, i18n.language)} · {signInDevice(t, row.userAgent)}
        </span>
      </span>
    </li>
  )
}

/**
 * Sign-in and security (board ㉙; Q121f): a row per thing, each showing where it stands and leading to its own page
 * (`SecurityRowPage`), then the latest three sign-ins and the way to all of them. Passkeys only where the entry takes
 * them (D71); the other accounts only where the entry offers a provider or one is linked. An account that never set a
 * password (signed up by a mailed link or another account) has none to change: its row says so in the main colour and
 * leads straight to the page that mails the link to set one (board ㉙b, ㉞e), the address already filled in.
 */
export function SecurityPart() {
  const { t, i18n: { language } } = useTranslation(APP)
  const { email, passwordSet } = useAuth()
  const passkeysOffered = useEntryPasskeys()
  const providers = useOidcProviders()
  const mfa = useQuery({ queryKey: ['qb', 'mfa'], queryFn: readMfaStatus })
  const passkeys = useQuery({ queryKey: ['qb', 'passkeys'], queryFn: listPasskeys, enabled: passkeysOffered })
  const identities = useQuery({ queryKey: ['qb', 'identities'], queryFn: listIdentities })
  const sessions = useQuery({ queryKey: ['qb', 'sessions'], queryFn: listSessions })
  const signIns = useQuery({ queryKey: [...SIGN_INS_QUERY, 3], queryFn: () => readMySignIns(3) })
  const loading = t('set.security.loading')

  const mfaHint = !mfa.data ? loading
    : mfa.data.enrolled ? t('set.security.mfaOn', { count: mfa.data.recoveryCodesLeft ?? 0 }) : t('set.security.mfaOff')
  const passkeyHint = !passkeys.data ? loading
    : passkeys.data.length === 0 ? t('set.security.passkeysNone')
      : t('set.security.passkeysCount', { count: passkeys.data.length, name: passkeys.data[0]!.name ?? '' })
  const linked = identities.data ?? []
  const identityHint = !identities.data ? loading
    // P12 (board ㉙): the brands — Google、Facebook、LINE — not the sign-in buttons' words the labels are.
    : linked.length > 0 ? joinList(linked.map((each) => oidcProviderName(each) ?? each.provider ?? ''), language)
      : providers.length > 0
        ? t('set.security.identitiesNone',
          { names: joinList(providers.map((each) => oidcProviderName(each) ?? each.id ?? ''), language) })
        : t('set.security.identitiesNoneNoProvider')
  const current = sessions.data?.sessions?.find((each) => each.current)
  const sessionHint = !sessions.data ? loading
    : t('set.security.sessionsCount', {
      count: sessions.data.sessions?.length ?? 0,
      device: current ? sessionDevice(t, current.device) : t('set.security.thisDevice'),
    })

  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-security-page">
      <TitleLead icon={ShieldCheck} id="account-part-title" title={t('set.security.title')} />
      <nav aria-labelledby="account-part-title" className="flex flex-col" data-testid="security-rows">
        <LinkRow ruled to={securityPath('email')} testId="security-email" title={t('set.security.email')} hint={email} />
        {passwordSet ? (
          <LinkRow ruled to={securityPath('password')} testId="security-password" title={t('set.security.password')}
            hint={t('set.security.passwordChange')} state="set" />
        ) : (
          <LinkRow ruled to={PASSWORD_RESET} testId="security-password" title={t('set.security.password')}
            hint={t('set.security.passwordNone')} hintTone="primary" state="none"
            onNavigate={() => { if (email) keepResetAddress(email) }} />
        )}
        <LinkRow ruled to={securityPath('mfa')} testId="security-mfa" title={t('set.security.mfa')} hint={mfaHint}
          hintTone={mfa.data?.enrolled ? 'primary' : 'muted'} />
        {passkeysOffered && (
          <LinkRow ruled to={securityPath('passkeys')} testId="security-passkeys" title={t('set.security.passkeys')}
            hint={passkeyHint} />
        )}
        {(providers.length > 0 || linked.length > 0) && (
          <LinkRow ruled to={securityPath('identities')} testId="security-identities"
            title={t('set.security.identities')} hint={identityHint} />
        )}
        <LinkRow ruled to={securityPath('sessions')} testId="security-sessions" title={t('set.security.sessions')}
          hint={sessionHint} />
      </nav>
      <h2 className="text-muted-foreground pt-[18px] pb-1.5 text-[13px] font-bold" id="security-latest">
        {t('set.security.latest')}
      </h2>
      <SignInList rows={signIns.data} pending={signIns.isPending} failed={signIns.isError} count={3}
        labelledBy="security-latest" />
      {/* P12: an outline in dark too (OUTLINE_PILL), as board ㉙ draws it. */}
      <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'mt-2 h-12')}>
        <Link to={securityPath('sign-ins')} data-testid="security-all-sign-ins">{t('set.security.all')}</Link>
      </Button>
    </section>
  )
}

function SignInList({ rows, pending, failed, count, labelledBy }: {
  rows: SignInRow[] | undefined
  pending: boolean
  failed: boolean
  count: number
  labelledBy: string
}) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  if (pending) {
    // Each placeholder line is a sign-in line's own height (2026-12-20: the button under them moved 6 px).
    return (
      <Loading data-testid="sign-ins-loading">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="-mx-4 flex items-center gap-3 px-4 py-2.5" data-testid="sign-in-placeholder">
            <Bone.Circle className="size-2.5" />
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <Bone.Line width={40} className="text-[15px]" />
              <Bone.Line width={60} className="text-[13px]" />
            </span>
          </div>
        ))}
      </Loading>
    )
  }
  if (failed || !rows) return <p className="text-destructive py-2 text-sm" role="alert">{tQb('failed')}</p>
  if (rows.length === 0) return <p className="text-muted-foreground py-2 text-sm" data-testid="sign-ins-none">{t('set.security.none')}</p>
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col" data-testid="sign-ins">
      {rows.map((row) => <SignInLine key={row.loginRecordId} row={row} />)}
    </ul>
  )
}

const PAGE = 20

/** All the sign-ins (㉙'s "All sign-ins"): twenty at a time, newest first. */
export function AllSignIns() {
  const [limit, setLimit] = useState(PAGE)
  const signIns = useQuery({
    queryKey: [...SIGN_INS_QUERY, limit],
    queryFn: () => readMySignIns(limit),
    placeholderData: keepPreviousData,
  })
  const rows = signIns.data
  return (
    <div className="flex flex-col" data-testid="all-sign-ins">
      <SignInList rows={rows} pending={signIns.isPending} failed={signIns.isError && !rows} count={6}
        labelledBy="account-part-title" />
      {rows && (
        <LoadMore hasMore={rows.length >= limit} loading={signIns.isFetching} error={signIns.isError}
          cause={signIns.error} onMore={() => setLimit((n) => n + PAGE)} onRetry={() => void signIns.refetch()} />
      )}
    </div>
  )
}
