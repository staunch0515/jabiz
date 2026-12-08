import { i18n } from '@jabiz/client'
import { Alert, AlertDescription, cn } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, Landmark } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { problemText } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import {
  BANK_EDIT_PATH,
  BANK_QUERY,
  bankLine,
  PAYOUT_PATH,
  readBankSettings,
  setPayoutMethod,
  usableFrom,
  WALLET_QUERY,
  type BankAccount,
  type BankSettings,
  type PayoutMethod,
} from './api'
import './messages'

/*
 * How the taker is paid (boards ⑰b, and ⑰d right after a change; docs/quizbuks/plans/Q13-bank-transfer.md §3.3):
 * a payout to the bank account they ask for each time, or Stripe's daily transfer; then their Japanese bank account
 * (the number as the server masks it) and the way to change it (⑰c). While a changed account is in its cooling-off
 * period, the page says from which day it can be paid to and leaves the choice and the change out (⑰d).
 * The server decides everything again; choosing Stripe opens Stripe's page, where its account is set up.
 */

/** Bank first (⑰b), Stripe second. */
const METHODS: PayoutMethod[] = ['BANK', 'STRIPE']

/** "12月6日": the day a cooling-off period ends, as ⑰d writes it. */
export function coolingDay(at: Date): string {
  return new Intl.DateTimeFormat(i18n.language, { month: 'long', day: 'numeric' }).format(at)
}

export function BankPage() {
  const { t } = useTranslation(APP)
  const settings = useQuery({ queryKey: BANK_QUERY, queryFn: readBankSettings })
  // The time the page was opened: whether the account is still cooling off is about then (the server decides later).
  const [openedAt] = useState(() => Date.now())
  const data = settings.data
  const from = data ? usableFrom(data) : null
  const cooling = !!data?.enabled && data.method === 'BANK' && from !== null && from.getTime() > openedAt
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="bank-title" data-testid="bank"
      data-state={cooling ? 'cooling' : undefined}>
      <TitleLead icon={Landmark} id="bank-title" title={t('bank.title')} />
      {settings.isPending && (
        <Loading className="mt-4 gap-3"><Bone.Bar width={40} /><Bone.Bar width={90} /><Bone.Bar width={90} /></Loading>
      )}
      {settings.isError && (
        <Alert variant="destructive" className="mt-3"><AlertDescription>{problemText(settings.error)}</AlertDescription></Alert>
      )}
      {data && !data.enabled && (
        <Alert className="mt-3" data-testid="bank-off"><AlertDescription>{t('bank.off')}</AlertDescription></Alert>
      )}
      {data?.enabled && cooling && from && (
        <>
          <div role="status" data-testid="bank-cooling"
            className="bg-qb-reward/15 mt-2 flex items-start gap-2.5 rounded-[12px] px-3.5 py-3">
            <Clock aria-hidden className="text-qb-reward-foreground mt-px size-5 shrink-0" />
            <span className="text-[15px] leading-relaxed">
              {t('bank.cooling.before')}<b>{coolingDay(from)}</b>{t('bank.cooling.after')}
            </span>
          </div>
          {data.account && <AccountRows account={data.account} />}
          <p className="text-muted-foreground pt-3 text-[13px] leading-relaxed" data-testid="bank-not-you">
            {t('bank.cooling.notYou')}
          </p>
        </>
      )}
      {data?.enabled && !cooling && (
        <>
          <MethodChoice settings={data} />
          {data.account && <AccountRows account={data.account} />}
          <Link to={BANK_EDIT_PATH} data-testid="bank-account-edit"
            className="border-qb-outline text-foreground mt-4 flex h-12 items-center justify-center rounded-full border text-[15px] font-bold">
            {data.account ? t('bank.account.change') : t('bank.account.add')}
          </Link>
          <p className="text-muted-foreground pt-3 text-[13px] leading-relaxed">{t('bank.account.note')}</p>
        </>
      )}
    </section>
  )
}

/** A small heading over a group, as ⑰b draws them. */
function GroupTitle({ id, children, first = false }: { id?: string; children: ReactNode; first?: boolean }) {
  return (
    <h2 id={id} className={cn('text-muted-foreground pb-1.5 text-[13px] font-bold', first ? 'pt-3' : 'pt-5')}>{children}</h2>
  )
}

/**
 * ⑰b's two ways of being paid, as rows of a radio group: the bank (with no account yet, choosing it opens ⑰c first),
 * or Stripe (chosen, it opens Stripe's page, where its account is set up).
 */
function MethodChoice({ settings }: { settings: BankSettings }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const change = useMutation({
    mutationFn: setPayoutMethod,
    onSuccess: (_, method) => {
      void queryClient.invalidateQueries({ queryKey: WALLET_QUERY })
      if (method === 'STRIPE') navigate(PAYOUT_PATH)
    },
  })
  const choose = (method: PayoutMethod) => {
    if (change.isPending) return
    if (method === 'BANK' && !settings.account) navigate(BANK_EDIT_PATH)
    else if (method === settings.method) {
      if (method === 'STRIPE') navigate(PAYOUT_PATH)
    } else change.mutate(method)
  }
  return (
    <>
      <GroupTitle id="bank-method-title" first>{t('bank.method.title')}</GroupTitle>
      <div role="radiogroup" aria-labelledby="bank-method-title" data-testid="bank-method"
        className="border-border -mx-4 border-t">
        {METHODS.map((method) => {
          const checked = settings.method === method
          return (
            <button key={method} type="button" role="radio" aria-checked={checked} data-testid={`bank-method-${method}`}
              disabled={change.isPending} onClick={() => choose(method)}
              className={cn('border-border flex w-full items-start gap-3 border-b px-4 py-[13px] text-left',
                checked ? 'bg-accent' : 'hover:bg-accent/60')}>
              <span aria-hidden className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                checked ? 'border-primary' : 'border-muted-foreground')}>
                {checked && <span className="bg-primary size-2.5 rounded-full" />}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className={cn('text-base', checked && 'font-bold')}>{t(`bank.method.${method}`)}</span>
                <span className="text-muted-foreground text-[13px] leading-normal">{t(`bank.method.${method}Hint`)}</span>
              </span>
            </button>
          )
        })}
      </div>
      {change.isError && (
        <Alert variant="destructive" className="mt-3" data-testid="bank-method-problem">
          <AlertDescription>{problemText(change.error)}</AlertDescription>
        </Alert>
      )}
    </>
  )
}

/** ⑰b's account: the bank and branch, the kind and the masked number, the holder. */
export function AccountRows({ account }: { account: BankAccount }) {
  const { t } = useTranslation(APP)
  const rows: [string, string, string][] = [
    ['bank', t('bank.account.bank'), bankLine(account)],
    ['number', t('bank.account.number'), `${t(`bank.types.${account.accountType}`)} ${account.accountNumber}`],
    ['holder', t('bank.account.holder'), account.accountHolder],
  ]
  return (
    <>
      <GroupTitle>{t('bank.account.title')}</GroupTitle>
      <dl className="text-[15px]" data-testid="bank-account-saved">
        {rows.map(([key, label, value]) => (
          <div key={key} className="border-border flex items-center gap-3 border-b py-3" data-testid={`bank-row-${key}`}>
            <dt className="text-muted-foreground w-20 shrink-0">{label}</dt>
            <dd className="min-w-0 flex-1 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
