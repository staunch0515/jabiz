import { ApiError, i18n, useAuth } from '@jabiz/client'
import { Alert, AlertDescription, Button } from '@jabiz/ui'
import { MutationCache, QueryCache, QueryClient, useMutation, useQuery, useQueryClient }
  from '@tanstack/react-query'
import { ChevronRight, FileText, MailWarning, Shield } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CODE } from './ids'
import { acceptConsents, formatDay, LEGAL_ORIGINAL, legalPath, pickText, readMyConsents, type ConsentState,
  type LegalKind } from './legal'
import { QB } from './messages'
import { consentRequired, problemText } from './problems'
import { LegalSheet } from './LegalPage'
import { hrefOf } from './router'
import { QB_OUTLINE } from './outline'

/** The query of the caller's standing with the texts, which the pages that record consent refresh. */
export const CONSENTS_QUERY = ['qb', 'consents'] as const

/**
 * After a refusal for consent (`QB_CONSENT_REQUIRED`: a new version took effect since the standing was read), reads
 * the standing again so that the prompt comes up at once (review M3). For calls made outside React Query; the query
 * client of {@link newQbQueryClient} does it for every query and mutation.
 */
export function noticeConsentProblem(queryClient: QueryClient, error: unknown) {
  if (consentRequired(error)) void queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
}

/**
 * The query client of the SPAs: no retries, no refetch on focus, any refusal for consent noticed, and every query read
 * again when the interface language changes.
 */
export function newQbQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    queryCache: new QueryCache({ onError: (error) => noticeConsentProblem(client, error) }),
    mutationCache: new MutationCache({ onError: (error) => noticeConsentProblem(client, error) }),
  })
  // Templates answer in the request's language (:__language, 2026-12-14): another language reads everything again.
  i18n.on('languageChanged', () => { void client.invalidateQueries() })
  return client
}

/** The caller's standing with the kinds; refreshed now and then (a new version may take effect meanwhile). */
export function useMyConsents(kinds: readonly LegalKind[], enabled = true) {
  return useQuery({
    queryKey: [...CONSENTS_QUERY, ...kinds],
    queryFn: () => readMyConsents(kinds),
    enabled,
    refetchInterval: 15 * 60_000,
  })
}

/**
 * A link to a text that shows it over the page (`LegalSheet`): the prompt and the forms stay as they are, and nothing
 * opens another window, which in an installed app has no way back but closing it. A click with a modifier (a new tab,
 * a new window) still opens the text's page; with a version, that version (the one the user is asked to accept, review
 * L6), else the one in effect.
 */
export function LegalLink({ kind, versionNo, children, className = 'text-primary underline', testId }: {
  kind: LegalKind
  versionNo?: number
  children?: ReactNode
  /** The link's look: a whole row in the consent prompt (㊺c), else underlined text. */
  className?: string
  testId?: string
}) {
  const { t } = useTranslation(QB)
  const [open, setOpen] = useState(false)
  const href = hrefOf(legalPath(kind)) + (versionNo ? `?v=${versionNo}` : '')
  return (
    <>
      <a href={href} className={className} aria-haspopup="dialog"
        data-testid={testId ?? `legal-link-${kind}`}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          setOpen(true)
        }}>
        {children ?? t(`legal.kinds.${kind}`)}
      </a>
      <LegalSheet kind={kind} versionNo={versionNo} open={open} onOpenChange={setOpen} />
    </>
  )
}

/**
 * The full-screen prompt after signing in (docs/quizbuks/plans/Q7-messages-legal.md, D-Q7-5, Q7-2): while the caller
 * must accept a version of their texts, the pages are replaced by it: what changed, links to the full texts, "accept
 * and continue" (`QB_CONSENT_ACCEPT`) or sign out. The server refuses money and contract actions meanwhile whatever
 * the page shows; a caller whose address is not verified cannot accept (nothing they do writes), so they get a notice
 * above the pages instead. Without a version in effect, or when the standing cannot be read, the pages show.
 */
export function ConsentGate({ kinds, children, onSignOut, enabled = true }: {
  kinds: readonly LegalKind[]
  children: ReactNode
  onSignOut: () => void
  /** Off (the pages as they are) before the caller has anything to accept again: no profile or application yet. */
  enabled?: boolean
}) {
  const { emailVerified } = useAuth()
  const consents = useMyConsents(kinds, enabled)
  const due = enabled ? (consents.data ?? []).filter((row) => row.mustAccept) : []
  if (due.length === 0) return <>{children}</>
  if (!emailVerified) return <><UnverifiedNotice />{children}</>
  return <ConsentPrompt due={due} onSignOut={onSignOut} />
}

function UnverifiedNotice() {
  const { t } = useTranslation(QB)
  return (
    <Alert variant="warning" data-testid="consent-unverified">
      <MailWarning aria-hidden />
      <AlertDescription className="text-current">{t('consent.unverified')}</AlertDescription>
    </Alert>
  )
}

function ConsentPrompt({ due, onSignOut }: { due: ConsentState[]; onSignOut: () => void }) {
  const { t, i18n: { language } } = useTranslation(QB)
  const { signOut } = useAuth()
  const queryClient = useQueryClient()
  const id = useId()
  // The button is the agreement (㊺c, v204: no box to tick): it accepts the versions the prompt shows at the click.
  // When the server names newer ones (one took effect meanwhile), the prompt shows them and says so, and the user
  // agrees again with another click (review M2).
  const accept = useMutation({
    mutationFn: (items: { kind: LegalKind; versionNo: number }[]) => acceptConsents(items),
    onSettled: () => queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY }),
  })
  const outdated = accept.error instanceof ApiError
    && accept.error.violations.some((v) => v.ruleCode === CODE.termsOutdated)
  const latest = due.reduce((at, row) => (row.effectiveAt > at ? row.effectiveAt : at), due[0].effectiveAt)
  const changes = due.map((row) => ({ row, summary: pickText(row.changeSummary, language, LEGAL_ORIGINAL) }))
    .filter(({ summary }) => summary.text)
  return (
    <main className="bg-background min-h-dvh" aria-labelledby={`${id}-title`} data-testid="consent-gate">
      <div className={'mx-auto flex w-full max-w-xl flex-col px-4 pt-5 '
        + 'pb-[calc(152px+env(safe-area-inset-bottom))]'}>
        <h1 id={`${id}-title`} className="flex items-center gap-2.5 text-[26px] leading-tight font-extrabold">
          <Shield aria-hidden className="text-primary size-[26px] shrink-0" />
          {t('consent.title')}
        </h1>
        <p className="pt-2 text-base leading-relaxed" data-testid="consent-intro">
          {t('consent.intro', { date: formatDay(latest, language, { shortWhenAhead: true }) })}
        </p>
        {changes.length > 0 && (
          <div className="bg-muted mt-4 flex flex-col gap-1.5 rounded-xl p-3.5" data-testid="consent-changes">
            <span className="text-muted-foreground text-[13px] font-bold">{t('consent.changes')}</span>
            <ul className="list-disc pl-5 text-[15px] leading-relaxed">
              {changes.map(({ row, summary }) => (
                <li key={row.kind} lang={summary.lang}>
                  {t('consent.change', { name: t(`legal.kinds.${row.kind}`), summary: summary.text })}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="border-border mt-4 flex flex-col border-t">
          {due.map((row) => (
            <li key={row.kind} className="border-border border-b" data-testid={`consent-item-${row.kind}`}>
              <LegalLink kind={row.kind} versionNo={row.versionNo} className="flex items-center gap-3 py-3.5">
                <FileText aria-hidden className="text-muted-foreground size-5 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-bold">
                    {t('consent.row', { name: t(`legal.kinds.${row.kind}`), n: row.versionNo })}
                  </span>
                  <span className="text-muted-foreground text-[13px]">
                    {t('legal.effectiveSince', { date: formatDay(row.effectiveAt, language, { shortWhenAhead: true }) })}
                  </span>
                </span>
                <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
              </LegalLink>
            </li>
          ))}
        </ul>
        {accept.isError && (
          <Alert variant="destructive" className="mt-4" data-testid="consent-error">
            <AlertDescription>{outdated ? t('consent.outdated') : problemText(accept.error)}</AlertDescription>
          </Alert>
        )}
      </div>
      <div className="bg-background fixed inset-x-0 bottom-0">
        <div className={'mx-auto flex w-full max-w-xl flex-col gap-2.5 px-4 pt-2 '
          + 'pb-[max(22px,env(safe-area-inset-bottom))]'}>
          <Button disabled={accept.isPending} aria-busy={accept.isPending || undefined} data-testid="consent-accept"
            className="bg-foreground text-background hover:bg-foreground/90 h-[52px] rounded-full text-[17px] font-bold"
            onClick={() => accept.mutate(due.map((row) => ({ kind: row.kind, versionNo: row.versionNo })))}>
            {t('consent.accept')}
          </Button>
          <Button variant="outline" data-testid="consent-sign-out"
            className={`${QB_OUTLINE} h-12 rounded-full text-[15px] font-bold`}
            onClick={() => void signOut().then(onSignOut)}>
            {t('signOut')}
          </Button>
        </div>
      </div>
    </main>
  )
}
