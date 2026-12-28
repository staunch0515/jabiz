import { Alert, AlertDescription, Button, cn, Skeleton, notify } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { problemText } from '../qb/problems'
import { readWallet, WALLET_QUERY } from '../wallet/api'
import { BILLS_QUERY, downloadStatement, monthOf, PAID_QUERIES, payMonth, readBillMonths, type BillMonth } from './bills'
import { formatYen } from './format'
import { giftText } from './gift'
import './messages'
import { InfoTip } from '../infotip/InfoTip'

/**
 * "2026-11" as the board writes it: "11 月", with the year when it is not this year's ("2026 年 12 月"); English names
 * the month ("Dec 2026").
 */
function useMonthLabel() {
  const { t, i18n } = useTranslation(SPONSOR)
  return (period: string, today: Date) => {
    const [year, month] = period.split('-').map(Number)
    if (!year || !month) return period
    const monthName = new Date(year, month - 1, 1).toLocaleString(i18n.language, { month: 'short' })
    return year === today.getFullYear()
      ? t('money.bills.month', { month, monthName })
      : t('money.bills.monthWithYear', { month, monthName, year })
  }
}

/** What a month billed (board S28: "平台费：配送费 1,100 · 按条件计费 100", bare numbers: the unit is the total's): its kinds, largest first. */
export function whatOf(month: BillMonth, t: (key: string, options?: Record<string, unknown>) => string,
  lang: string): string {
  if (month.kinds.length === 0) return t('money.bills.whatPlain')
  const known = ['MONTHLY', 'MANUAL', 'AUDIENCE', 'DISTRIBUTION', 'EXPOSURE', 'AI']
  const parts = month.kinds.map(({ kind, total }) =>
    `${known.includes(kind) ? t(`money.bills.kinds.${kind}`) : t('money.bills.kinds.MANUAL')} `
      + Math.round(total).toLocaleString(lang))
  return t('money.bills.what', { parts: parts.join(' · ') })
}

/**
 * Board S28 「账单」: a section of 资金 · 账户, one row per month before this one (the month, what it billed, the total,
 * paid automatically / paid / still owed, the PDF). The PDF is the month's statement, issued by the server once and
 * then always the archived bytes. A month still owed can be paid here (`QB_FEE_INVOICE_PAY` for its open invoices).
 */
export function BillsSection({ focus = false }: { focus?: boolean }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const today = new Date()
  const before = monthOf(today)
  const monthLabel = useMonthLabel()
  const queryClient = useQueryClient()
  const ref = useRef<HTMLElement>(null)
  const months = useQuery({ queryKey: [...BILLS_QUERY, before], queryFn: () => readBillMonths(before) })
  // Board S24 (1797070605-2d77): "paid by themselves" and 「已付 · 自动」 only while automatic payment is on
  // (`qb.fee.auto-pay.enabled`, the wallet's `autoPay`); otherwise a paid month is simply 「已付」.
  const autoPay = useQuery({ queryKey: [...WALLET_QUERY, 'summary'], queryFn: readWallet }).data?.autoPay === true
  const download = useMutation({
    mutationFn: (period: string) => downloadStatement(period, lang),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BILLS_QUERY }),
    onError: (error) => notify.error(problemText(error)),
  })
  const pay = useMutation({
    mutationFn: (period: string) => payMonth(period),
    onSuccess: () => Promise.all(PAID_QUERIES.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
    onError: (error) => notify.error(problemText(error)),
  })
  // The money area's 「账单」 opens this page at this section (board S25–28: the view is the anchor #bills).
  useEffect(() => {
    if (focus) ref.current?.scrollIntoView({ block: 'start' })
  }, [focus])
  const rows = months.data ?? []
  return (
    <section ref={ref} id="bills" aria-labelledby="money-bills-title" data-testid="money-bills"
      className="bg-card scroll-mt-4 overflow-hidden rounded-2xl border">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-5 py-4">
        <h2 className="flex flex-1 items-center text-lg font-extrabold">
          <span id="money-bills-title">{t('money.bills.title')}</span>
          {/* S0i: when the bills come and how they are paid, behind an ⓘ after the title. */}
          <InfoTip label={t('money.bills.title')} testId="money-bills-hint">
            {t(autoPay ? 'money.bills.hintAutoPay' : 'money.bills.hint')}</InfoTip>
        </h2>
      </div>
      {months.isPending ? (
        // As "no bills yet" (2026-12-20: three grey lines gave way to one): its words hold the block's size, also
        // where they wrap on a narrow screen, under the grey bar; months that come grow it.
        <div className="relative px-5 py-4 text-sm" aria-hidden data-testid="money-bills-loading">
          <p className="invisible">{t('money.bills.none')}</p>
          <span className="absolute inset-x-5 top-4 flex h-[1lh] items-center"><Skeleton className="h-3.5 w-1/3" /></span>
        </div>
      ) : months.isError ? (
        <Alert variant="destructive" className="m-4 w-auto" data-testid="money-bills-failed">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t('money.ledger.failed')}
            <Button size="sm" variant="outline" onClick={() => void months.refetch()}>{t('money.ledger.retry')}</Button>
          </AlertDescription>
        </Alert>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground px-5 py-4 text-sm" data-testid="money-bills-none">{t('money.bills.none')}</p>
      ) : (
        <ul className="divide-y">
          {rows.map((month) => (
            // A phone: the month and the amount, then what it is for, then the state and the PDF.
            <li key={month.period} data-testid="money-bill" data-period={month.period} data-state={month.state}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-5 py-3.5 md:flex md:flex-wrap md:gap-x-5 md:gap-y-2">
              <span className="col-start-1 row-start-1 font-bold md:flex-[0_0_7.5rem]" data-testid="money-bill-month">
                {monthLabel(month.period, today)}</span>
              <span className="col-span-2 row-start-2 min-w-0 text-sm md:flex-[1_1_17rem]">
                <span className="block" data-testid="money-bill-what">{whatOf(month, t, lang)}</span>
                {/* F-M16: the amount at the right is what the month lists; this line always follows it (a month
                    without gift credit reads 0), so every row has the same two lines. */}
                <span className="text-muted-foreground block tabular-nums" data-testid="money-bill-gift">
                  {giftText(month.giftDeducted, month.total, t, (value) => Math.round(value).toLocaleString(lang))}</span>
              </span>
              <span className="col-start-2 row-start-1 text-end font-bold tabular-nums md:flex-[0_0_7.5rem]"
                data-testid="money-bill-amount">{formatYen(month.total, lang)}</span>
              <span className={cn('col-start-1 row-start-3 flex flex-wrap items-center gap-2 text-sm font-bold md:flex-[0_0_7.5rem]',
                month.state === 'UNPAID' ? 'text-warning' : 'text-primary')} data-testid="money-bill-state">
                {month.state === 'UNPAID'
                  ? t('money.bills.unpaid', { amount: formatYen(month.owed, lang) })
                  : t(`money.bills.states.${month.state === 'PAID_AUTO' && !autoPay ? 'PAID' : month.state}`)}
              </span>
              {/* Fixed widths for the state (120px, as the board) and the buttons, so the totals stay in one column whether or not 付清 is shown. */}
              <span className="col-start-2 row-start-3 flex items-center justify-end gap-1 md:flex-[0_0_8rem]">
                {month.state === 'UNPAID' && month.openInvoices > 0 && (
                  <Button size="sm" className="rounded-full" disabled={pay.isPending}
                    aria-busy={pay.isPending && pay.variables === month.period ? true : undefined}
                    data-testid="money-bill-pay" onClick={() => pay.mutate(month.period)}>
                    {t('money.bills.pay')}
                    <span className="sr-only">: {monthLabel(month.period, today)}</span>
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="text-primary rounded-full font-bold"
                  disabled={download.isPending}
                  aria-busy={download.isPending && download.variables === month.period ? true : undefined}
                  data-testid="money-bill-pdf" onClick={() => download.mutate(month.period)}>
                  {t('money.bills.pdf')}
                  <span className="sr-only">: {monthLabel(month.period, today)}</span>
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
