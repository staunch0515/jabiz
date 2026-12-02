import { Button, Card, CardContent, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useTrend } from '../analytics/hooks'
import { SPONSOR } from '../messages'
import { searchPublications } from '../publishing/api'
import { PUBLICATIONS_PATH, PUBLICATIONS_QUERY } from '../publishing/paths'
import { formatKudos } from '../qb/kudos'
import { Link } from '../qb/router'
import { PublicationRowItem } from '../rows/PublicationRow'
import { RowList, RowsLoading } from '../rows/RowList'
import { useShellState } from '../shell/context'
import { BILLS_PATH, MONEY_PATH } from '../shell/paths'
import { readWallet, WALLET_QUERY } from '../wallet/api'
import '../rows/messages'

/** The most running publications the home lists; the publications' page has them all. */
const LIVE_ON_HOME = 10

/**
 * The running publications (Q119a, S7): one row each, the soonest end first, with what was answered and passed, what
 * is left of the prizes or budget and when it ends; each leads to its page.
 */
export function LivePublications({ now }: { now: Date }) {
  const { t } = useTranslation(SPONSOR)
  const live = useQuery({
    queryKey: [...PUBLICATIONS_QUERY, 'home-live'],
    queryFn: () => searchPublications({ statuses: ['LIVE', 'PAUSED', 'FUNDS_SHORT'], offset: 0, limit: LIVE_ON_HOME,
      // The soonest end first, on the server: a page sorted by hand could leave out one ending today.
      sorts: [{ field: 'endAt', asc: true }] }),
  })
  const title = t('rows.home.live')
  const rows = live.data?.items ?? []
  return (
    <section aria-labelledby="home-live-title" className="flex flex-col gap-2" data-testid="home-live">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id="home-live-title" className="text-lg font-semibold">{title}</h2>
        {live.data && <span className="text-muted-foreground text-sm">{live.data.total?.toLocaleString()}</span>}
        {/* A button, not a loose text link in the corner (the requester, 2026-11). */}
        <Button asChild variant="outline" size="sm" className="ms-auto rounded-full">
          <Link to={PUBLICATIONS_PATH} data-testid="home-live-all">{t('rows.home.allPublications')}</Link>
        </Button>
      </div>
      {live.isPending ? <RowsLoading rows={2} label={title} />
        : rows.length === 0
          ? <p className="text-muted-foreground bg-card rounded-2xl border px-5 py-4 text-sm" data-testid="home-live-none">
            {t('rows.home.liveNone')}
          </p>
          : (
            <RowList label={title}>
              {rows.map((row) => <PublicationRowItem key={row.publicationId} publication={row} now={now} />)}
            </RowList>
          )}
    </section>
  )
}

function Figure({ value, label, testId }: { value: string | undefined; label: string; testId: string }) {
  return (
    <div className="flex flex-col gap-0.5" data-testid={testId}>
      {value === undefined
        ? <Skeleton className="h-7 w-16" />
        : <span className="text-2xl font-semibold tabular-nums">{value}</span>}
      <span className="text-muted-foreground text-sm">{label}</span>
    </div>
  )
}

/** The last seven days (Q119a, S7): answers, passes and the Kudos paid as rewards (`qb.sponsor.trend-totals`). */
export function WeekCard() {
  const { t, i18n } = useTranslation(SPONSOR)
  const trend = useTrend('DAYS_7', null)
  const totals = trend.data?.totals
  // Not read (no permission, an error): no card rather than placeholders that never fill.
  if (trend.isError) return null
  return (
    <Card className="flex-[1_1_28rem] rounded-2xl" data-testid="home-week">
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{t('rows.home.week')}</h2>
        <div className="grid grid-cols-3 gap-3">
          <Figure testId="home-week-answered" label={t('rows.home.weekAnswered')}
            value={totals?.completions.toLocaleString(i18n.language)} />
          <Figure testId="home-week-passed" label={t('rows.home.weekPassed')}
            value={totals?.passes.toLocaleString(i18n.language)} />
          <Figure testId="home-week-paid" label={t('rows.home.weekPaid')}
            value={totals ? formatKudos(totals.spent) : undefined} />
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * The money in one card (Q119a, S7: the home keeps one line of each): the platform fee account, the Kudos wallet
 * (only for a Sponsor who may pay in Kudos), the unpaid invoices, and the way to the money area.
 */
export function MoneyCard() {
  const { t } = useTranslation(SPONSOR)
  const { kudos } = useShellState()
  const wallet = useQuery({ queryKey: [...WALLET_QUERY, 'summary'], queryFn: readWallet })
  const w = wallet.data
  // The wallet is the finance permission's: not read, no card rather than placeholders that never fill.
  if (wallet.isError) return null
  const line = (label: string, value: string | undefined, testId: string) => (
    <div className="flex items-baseline gap-2" data-testid={testId}>
      <span className="flex-1">{label}</span>
      {value === undefined ? <Skeleton className="h-5 w-24" /> : <span className="text-lg font-semibold tabular-nums">{value}</span>}
    </div>
  )
  return (
    <Card className="flex-[1_1_22rem] rounded-2xl" data-testid="home-money">
      <CardContent className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('rows.home.money')}</h2>
        {line(t('rows.home.feeAccount'), w ? formatKudos(w.cashBalance) : undefined, 'home-money-fee')}
        {kudos && line(t('rows.home.wallet'), w ? formatKudos(Math.max(0, w.balance - w.held)) : undefined, 'home-money-wallet')}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {w && (w.unpaidCount > 0
            ? <Button asChild variant="outline" size="sm" className="rounded-full">
              <Link to={BILLS_PATH} data-testid="home-money-invoices">
                {t('rows.home.invoicesOpen', { count: w.unpaidCount, amount: formatKudos(w.unpaidTotal) })}
              </Link>
            </Button>
            : <span className="text-muted-foreground flex-1" data-testid="home-money-invoices">{t('rows.home.invoicesNone')}</span>)}
          <Button asChild variant="outline" size="sm" className="ms-auto rounded-full">
            <Link to={MONEY_PATH} data-testid="home-money-open">{t('rows.home.openMoney')}</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
